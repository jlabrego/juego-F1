import * as THREE from 'three';

export class AutopilotDashboard {
    constructor(physics) {
        this.physics = physics;

        // Stat widgets
        this.elState      = document.getElementById('gf-ai-state');
        this.elLatency    = document.getElementById('gf-ai-latency');
        this.elTarget     = document.getElementById('gf-ai-target');
        this.elSurface    = document.getElementById('gf-ai-surface');
        this.elDeviation  = document.getElementById('gf-ai-deviation');

        // Charts
        this.canvas       = document.getElementById('grafana-chart');
        this.ctx          = this.canvas ? this.canvas.getContext('2d') : null;
        this.history      = [];
        this.maxHistory   = 100;

        // Console
        this.elConsole    = document.getElementById('gf-reasoning-console');
        this.lastReasoningText = "";

        // Actuators
        this.elThrottleBar  = document.getElementById('gf-throttle-bar');
        this.elThrottleTxt  = document.getElementById('gf-throttle-txt');
        this.elBrakeBar     = document.getElementById('gf-brake-bar');
        this.elBrakeTxt     = document.getElementById('gf-brake-txt');
        this.elSteerTxt     = document.getElementById('gf-steer-txt');
        this.elSteerNeedle  = document.getElementById('gf-steer-needle');

        // State parameters
        this.elCurvatureVal = document.getElementById('gf-curvature-val');
        this.elSpeedVal     = document.getElementById('gf-speed-val');
        this.elRpmVal       = document.getElementById('gf-rpm-val');
        this.elGearVal      = document.getElementById('gf-gear-val');

        this._setupCanvas();
    }

    _setupCanvas() {
        if (!this.canvas) return;
        const dpr = window.devicePixelRatio || 1;
        const rect = this.canvas.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return;
        this.canvas.width = Math.floor(rect.width * dpr);
        this.canvas.height = Math.floor(rect.height * dpr);
        if (this.ctx) {
            this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }
    }

    update() {
        const p = this.physics;
        if (!p.autonomousMode) return;

        const rd = p.reasoningData;
        const speedKmh = Math.round(p.speed * 3.6);
        const rpmFloor = Math.floor(p.rpm);

        // 1. Update stats row
        if (this.elState) {
            const stateNames = {
                'BUSCAR_LINEA': 'BUSCAR LÍNEA',
                'SEGUIR_LINEA': 'SEGUIR LÍNEA',
                'APROXIMACION_CURVA': 'CURVA',
                'RECUPERACION': 'RECUPERACIÓN',
                'META_ALCANZADA': 'META ALCANZADA'
            };
            const stateClasses = {
                'BUSCAR_LINEA': 'grafana-stat-val text-yellow glow-yellow',
                'SEGUIR_LINEA': 'grafana-stat-val text-green glow-green',
                'APROXIMACION_CURVA': 'grafana-stat-val text-orange glow-orange',
                'RECUPERACION': 'grafana-stat-val text-red glow-red',
                'META_ALCANZADA': 'grafana-stat-val text-blue glow-blue'
            };
            this.elState.textContent = stateNames[p.autopilotState] || p.autopilotState;
            this.elState.className = stateClasses[p.autopilotState] || 'grafana-stat-val text-green glow-green';
        }
        if (this.elLatency && rd.latency) this.elLatency.innerHTML = `${rd.latency} <small>ms</small>`;
        if (this.elTarget && rd.targetSpeed !== undefined) this.elTarget.innerHTML = `${rd.targetSpeed} <small>km/h</small>`;
        if (this.elSurface && rd.surface) this.elSurface.textContent = rd.surface;
        if (this.elDeviation && rd.lateralError !== undefined) this.elDeviation.innerHTML = `${rd.lateralError.toFixed(2)} <small>m</small>`;

        // 2. Update actuators
        if (this.elThrottleBar) this.elThrottleBar.style.width = `${p.throttle}%`;
        if (this.elThrottleTxt) this.elThrottleTxt.textContent = `${Math.round(p.throttle)}%`;
        if (this.elBrakeBar) this.elBrakeBar.style.width = `${p.brake}%`;
        if (this.elBrakeTxt) this.elBrakeTxt.textContent = `${Math.round(p.brake)}%`;
        if (this.elSteerTxt) this.elSteerTxt.textContent = p.steering.toFixed(2);
        
        if (this.elSteerNeedle) {
            // rotate needle between -45deg and 45deg
            const angle = p.steering * 45;
            this.elSteerNeedle.style.transform = `rotate(${angle}deg)`;
        }

        // 3. Update state panel
        if (this.elCurvatureVal && rd.curvature !== undefined) this.elCurvatureVal.innerHTML = `${rd.curvature.toFixed(3)} <small>rad</small>`;
        if (this.elSpeedVal) this.elSpeedVal.innerHTML = `${speedKmh} <small>km/h</small>`;
        if (this.elRpmVal) this.elRpmVal.innerHTML = `${rpmFloor} <small>RPM</small>`;
        if (this.elGearVal) this.elGearVal.textContent = p.gear;

        // 4. Update Reasoning console
        if (rd.reasoning && rd.reasoning !== this.lastReasoningText) {
            this.lastReasoningText = rd.reasoning;
            this._logToConsole(rd);
        }

        // 5. Update Time Series history
        this._updateHistory(speedKmh, rd.targetSpeed, p.steering);
        this._drawChart();
    }

    _logToConsole(rd) {
        if (!this.elConsole) return;

        const time = rd.timestamp || new Date().toLocaleTimeString();
        let logsHTML = "";

        const stateNames = {
            'BUSCAR_LINEA': 'BUSCAR LÍNEA',
            'SEGUIR_LINEA': 'SEGUIR LÍNEA',
            'APROXIMACION_CURVA': 'CURVA',
            'RECUPERACION': 'RECUPERACIÓN',
            'META_ALCANZADA': 'META ALCANZADA'
        };
        const modeText = stateNames[rd.mode] || rd.mode;
        const surfaceText = rd.surface || "ROAD";
        const curvatureVal = rd.curvature !== undefined ? rd.curvature.toFixed(3) : "0.000";
        const latErrText = rd.lateralError !== undefined ? rd.lateralError.toFixed(2) : "0.00";

        // Line 1: Perception Vector
        logsHTML += `<div class="console-log-line perception">
            <span class="log-time">[${time}]</span>
            <span class="log-tag tag-perception">[PERCEPT]</span>
            Filtro de Entorno: Estado=${modeText} | Pista=${surfaceText} | Desv. Lateral=${latErrText}m | Curvatura=${curvatureVal} rad
        </div>`;

        // Line 2: Chain of Thought Reasoning
        logsHTML += `<div class="console-log-line reasoning">
            <span class="log-time">[${time}]</span>
            <span class="log-tag tag-reasoning">[REASON]</span>
            Alpamayo VLA: ${rd.reasoning}
        </div>`;

        // Line 3: Actuator Commands
        const actionText = this.physics.gear === 'R' 
            ? `Marcha Atrás | Acel: ${Math.round(this.physics.brake)}% (Invertido) | Volante: ${this.physics.steering.toFixed(2)}`
            : `Throttle: ${Math.round(this.physics.throttle)}% | Brake: ${Math.round(this.physics.brake)}% | Volante: ${this.physics.steering.toFixed(2)}`;

        logsHTML += `<div class="console-log-line actuate">
            <span class="log-time">[${time}]</span>
            <span class="log-tag tag-actuate">[ACTUATE]</span>
            Comandos enviados: ${actionText}
        </div>`;

        // Append to console
        const wrapper = document.createElement('div');
        wrapper.innerHTML = logsHTML;
        this.elConsole.appendChild(wrapper);

        // Keep last 60 elements to avoid overflow
        while (this.elConsole.children.length > 60) {
            this.elConsole.removeChild(this.elConsole.firstChild);
        }

        // Auto scroll to bottom
        this.elConsole.scrollTop = this.elConsole.scrollHeight;
    }

    _updateHistory(speed, targetSpeed, steering) {
        this.history.push({ speed, targetSpeed, steering });
        if (this.history.length > this.maxHistory) {
            this.history.shift();
        }
    }

    _drawChart() {
        if (!this.ctx || !this.canvas) return;

        const rect = this.canvas.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return;

        const dpr = window.devicePixelRatio || 1;
        const targetWidth = Math.floor(rect.width * dpr);
        const targetHeight = Math.floor(rect.height * dpr);

        if (this.canvas.width !== targetWidth || this.canvas.height !== targetHeight) {
            this._setupCanvas();
        }

        const w = rect.width;
        const h = rect.height;

        // Clear
        this.ctx.clearRect(0, 0, w, h);

        // Draw background grid lines
        this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
        this.ctx.lineWidth = 1;
        
        // vertical grid lines
        const numGridX = 10;
        for (let i = 0; i <= numGridX; i++) {
            const x = (w / numGridX) * i;
            this.ctx.beginPath();
            this.ctx.moveTo(x, 0);
            this.ctx.lineTo(x, h);
            this.ctx.stroke();
        }

        // horizontal grid lines (separators)
        const halfH = h / 2;
        
        // speed horizontal lines
        const numGridY = 4;
        for (let i = 0; i <= numGridY; i++) {
            const y = (halfH / numGridY) * i;
            this.ctx.beginPath();
            this.ctx.moveTo(0, y);
            this.ctx.lineTo(w, y);
            this.ctx.stroke();
        }

        // steer horizontal lines
        for (let i = 0; i <= numGridY; i++) {
            const y = halfH + (halfH / numGridY) * i;
            this.ctx.beginPath();
            this.ctx.moveTo(0, y);
            this.ctx.lineTo(w, y);
            this.ctx.stroke();
        }

        // Draw split line
        this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
        this.ctx.lineWidth = 1.5;
        this.ctx.beginPath();
        this.ctx.moveTo(0, halfH);
        this.ctx.lineTo(w, halfH);
        this.ctx.stroke();

        // Draw labels
        this.ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
        this.ctx.font = '8px monospace';
        this.ctx.textAlign = 'left';
        this.ctx.textBaseline = 'top';

        // Upper Section: Speed
        this.ctx.fillText('VELOCIDAD Y OBJETIVO (km/h)', 8, 4);
        this.ctx.fillText('300', w - 24, 6);
        this.ctx.fillText('150', w - 24, halfH / 2 - 4);
        this.ctx.fillText('0', w - 18, halfH - 12);

        // Lower Section: Steer
        this.ctx.fillText('ÁNGULO DE DIRECCIÓN (-1 a +1)', 8, halfH + 4);
        this.ctx.fillText('+1.0 (IZQ)', w - 50, halfH + 6);
        this.ctx.fillText('0.0 (CEN)', w - 50, halfH + halfH / 2 - 4);
        this.ctx.fillText('-1.0 (DER)', w - 50, h - 12);

        if (this.history.length < 2) return;

        const startX = 0;
        const endX = w;
        const stepX = w / (this.maxHistory - 1);

        // Let's plot Speed & Target Speed
        const maxValSpeed = 300;
        const scaleSpeedY = halfH / maxValSpeed;

        // Draw Target Speed Line (Dashed Orange)
        this.ctx.strokeStyle = '#ff9500';
        this.ctx.lineWidth = 1.5;
        this.ctx.setLineDash([4, 4]);
        this.ctx.beginPath();
        for (let i = 0; i < this.history.length; i++) {
            const x = i * stepX;
            const y = halfH - Math.min(this.history[i].targetSpeed, maxValSpeed) * scaleSpeedY;
            if (i === 0) this.ctx.moveTo(x, y);
            else this.ctx.lineTo(x, y);
        }
        this.ctx.stroke();
        this.ctx.setLineDash([]); // Reset dash

        // Draw Speed Line (Solid Green)
        this.ctx.strokeStyle = '#29a64a';
        this.ctx.lineWidth = 2.0;
        this.ctx.beginPath();
        for (let i = 0; i < this.history.length; i++) {
            const x = i * stepX;
            const y = halfH - Math.min(this.history[i].speed, maxValSpeed) * scaleSpeedY;
            if (i === 0) this.ctx.moveTo(x, y);
            else this.ctx.lineTo(x, y);
        }
        this.ctx.stroke();

        // Draw Steering Line (Solid Blue)
        const scaleSteerY = halfH / 2.0; // scale -1..1 to -halfH/2..halfH/2
        const midSteerY = halfH + halfH / 2;

        this.ctx.strokeStyle = '#52a3ff';
        this.ctx.lineWidth = 1.8;
        this.ctx.beginPath();
        for (let i = 0; i < this.history.length; i++) {
            const x = i * stepX;
            const steerVal = this.history[i].steering; 
            const y = midSteerY - steerVal * scaleSteerY; // subtracting makes positive values go up
            if (i === 0) this.ctx.moveTo(x, y);
            else this.ctx.lineTo(x, y);
        }
        this.ctx.stroke();
    }
}
