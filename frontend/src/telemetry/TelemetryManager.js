export class TelemetryManager {
    constructor(physics) {
        this.physics = physics;

        this.elSpeed    = document.getElementById('telemetry-speed');
        this.elSpeedArc = document.getElementById('speed-arc');
        this.elRpmNum   = document.getElementById('telemetry-rpm-text');
        this.elRpmFill  = document.getElementById('rpm-fill');
        this.elGear     = document.getElementById('telemetry-gear');
        this.elThrottle = document.getElementById('throttle-fill');
        this.elBrake    = document.getElementById('brake-fill');
        this.elThrottlePct = document.getElementById('throttle-pct');
        this.elBrakePct    = document.getElementById('brake-pct');
        this.elSteering = document.getElementById('steering-needle');
        this.elWs       = document.getElementById('ws-status');
        this.elFuel     = document.getElementById('telemetry-fuel');

        this.ws = null;
        this.connected = false;
        this.lastGear = null;
        this.displayedSpeed = 0;
        this.fuel = 61.7; // starting fuel in liters

        this._connect();
    }

    _connect() {
        try {
            this.ws = new WebSocket('ws://localhost:8081/ws');
            this.ws.onopen  = () => {
                this.connected = true;
                this.elWs.textContent = '⬤ Live';
                this.elWs.className = 'ws-badge conn';
            };
            this.ws.onclose = () => {
                this.connected = false;
                this.elWs.textContent = '⬤ Disc';
                this.elWs.className = 'ws-badge disc';
                setTimeout(() => this._connect(), 3000);
            };
            this.ws.onerror = () => {};
        } catch(_) {}
    }

    update() {
        const p         = this.physics;
        const speedKmh  = Math.floor(p.speed * 3.6);
        const rpmFloor  = Math.floor(p.rpm);
        const MAX_RPM   = 12000;
        const MAX_SPD   = p.maxSpeed * 3.6;

        // RPM bar & redline flashing (> 10800 RPM)
        this.elRpmFill.style.width = `${Math.min(rpmFloor / MAX_RPM * 100, 100)}%`;
        this.elRpmNum.textContent  = rpmFloor;
        if (rpmFloor > 10800) {
            const flash = Math.floor(Date.now() / 45) % 2 === 0;
            this.elRpmFill.style.background = flash ? '#ff0000' : '#ffffff';
        } else {
            this.elRpmFill.style.background = ''; // reset to CSS default gradient
        }

        // Speed arc (dasharray 125.6) and numeric interpolation
        const spOff = 125.6 * (1 - Math.min(speedKmh / MAX_SPD, 1));
        this.elSpeedArc.style.strokeDashoffset = spOff;
        
        this.displayedSpeed += (speedKmh - this.displayedSpeed) * 0.22;
        this.elSpeed.textContent = Math.round(this.displayedSpeed);

        // Gear shift pop animation
        if (p.gear !== this.lastGear) {
            this.lastGear = p.gear;
            this.elGear.textContent = p.gear;
            this.elGear.classList.remove('gear-change-anim');
            void this.elGear.offsetWidth; // trigger reflow to restart CSS animation
            this.elGear.classList.add('gear-change-anim');
        }

        // Pedals
        this.elThrottle.style.height = `${p.throttle}%`;
        this.elBrake.style.height    = `${p.brake}%`;
        if (this.elThrottlePct) this.elThrottlePct.textContent = `${Math.round(p.throttle)}%`;
        if (this.elBrakePct) this.elBrakePct.textContent = `${Math.round(p.brake)}%`;

        // Steering needle — rotate around SVG point 50,50
        const ang = 90 + p.steering * 90;
        this.elSteering.setAttribute('transform', `rotate(${ang} 50 50)`);

        // Fuel decrease simulation (based on speed & throttle application)
        const fuelUsage = (p.speed * 0.05 + (p.throttle / 100) * 0.1) * 0.00015;
        this.fuel = Math.max(0.0, this.fuel - fuelUsage);
        if (this.elFuel) {
            this.elFuel.textContent = this.fuel.toFixed(2);
        }

        // --- Centralized Lap & Session Telemetry Calculation ---
        const trackLength = (p.collisionSystem && p.collisionSystem.curve) ? p.collisionSystem.curve.getLength() : 5554;
        const totalDist = p.distanceTraveled;
        const currentLap = Math.floor(totalDist / trackLength) + 1;

        if (!this.lapStartTime) {
            this.lapStartTime = Date.now();
            this.currentLapNumber = 1;
            this.lapTimes = [];
            this.bestLapTime = null;
            this.fuelAtLapStart = this.fuel;
            this.fuelPerLap = 3.90;
        }

        this.currentLapTime = (Date.now() - this.lapStartTime) / 1000;

        // Detect reset/teleport
        if (currentLap < this.currentLapNumber) {
            this.currentLapNumber = currentLap;
            this.lapStartTime = Date.now();
            this.currentLapTime = 0;
            this.fuelAtLapStart = this.fuel;
        } else if (currentLap > this.currentLapNumber) {
            // Lap completed!
            const completedTime = this.currentLapTime;
            this.lapTimes.push(completedTime);
            if (this.bestLapTime === null || completedTime < this.bestLapTime) {
                this.bestLapTime = completedTime;
            }
            this.fuelPerLap = Math.max(0.1, this.fuelAtLapStart - this.fuel);
            this.fuelAtLapStart = this.fuel;
            this.lapStartTime = Date.now();
            this.currentLapNumber = currentLap;
            this.currentLapTime = 0;
        }

        const estLapsRemaining = this.fuelPerLap > 0 ? (this.fuel / this.fuelPerLap) : 0;
        const progress = (p.currentWaypoint || 0) / ((p.collisionSystem && p.collisionSystem.sampleCount) || 800);

        // WebSocket send
        if (this.connected && this.ws.readyState === WebSocket.OPEN) {
            const cm = p.car.mesh;
            this.ws.send(JSON.stringify({
                timestamp: Date.now(),
                speed: speedKmh,
                rpm: rpmFloor,
                gear: p.gear,
                throttle: Math.round(p.throttle),
                brake: Math.round(p.brake),
                steering: p.steering,
                posX: cm.position.x,
                posY: cm.position.y,
                posZ: cm.position.z,
                rotY: cm.rotation.y,
                // Autopilot telemetry parameters for Phase 2
                autopilotActive: p.autonomousMode ? 1 : 0,
                autopilotMode: p.reasoningData ? p.reasoningData.mode : "MANUAL",
                autopilotLatency: p.reasoningData ? p.reasoningData.latency : 0,
                autopilotReasoning: p.reasoningData ? p.reasoningData.reasoning : "",
                progressPercent: p.progressPercent || 0,
                currentWaypoint: p.currentWaypoint || 0,
                distanceRemaining: p.distanceRemaining || 0,
                // Extended telemetry for dashboard
                currentLap: this.currentLapNumber,
                totalLaps: p.totalLaps || 10,
                distanceTraveled: p.distanceTraveled,
                currentLapTime: this.currentLapTime,
                bestLapTime: this.bestLapTime,
                lapTimes: this.lapTimes,
                fuel: this.fuel,
                fuelPerLap: this.fuelPerLap,
                estLapsRemaining: estLapsRemaining,
                trackName: "Abu Dhabi GP"
            }));
        }
    }
}
