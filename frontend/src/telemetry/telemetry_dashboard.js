// frontend/src/telemetry/telemetry_dashboard.js
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// --- UI Widgets ---
const elGear = document.getElementById('telemetry-gear');
const elSpeed = document.getElementById('telemetry-speed');
const elRpm = document.getElementById('telemetry-rpm');
const elThrottleBar = document.getElementById('throttle-bar-inner');
const elBrakeBar = document.getElementById('brake-bar-inner');
const elThrottlePct = document.getElementById('throttle-pct');
const elBrakePct = document.getElementById('brake-pct');
const elSteeringIndicator = document.getElementById('steering-indicator');

const elFuel = document.getElementById('telemetry-fuel');
const elFuelPerLap = document.getElementById('telemetry-fuel-per-lap');
const elEstRange = document.getElementById('telemetry-est-range');

const elLap = document.getElementById('telemetry-lap');
const elProgress = document.getElementById('telemetry-progress');
const elDist = document.getElementById('telemetry-dist');
const elLapList = document.getElementById('lap-list');

const elTrackName = document.getElementById('session-track');
const elSessionTime = document.getElementById('session-time');
const elWsStatus = document.getElementById('ws-status');

// --- Session States ---
let ws = null;
let sessionSeconds = 3600; // 60 minutes countdown
let bestLapTime = null;
let lastLapCount = 0;

// Countdown Timer
setInterval(() => {
    if (sessionSeconds > 0) {
        sessionSeconds--;
        const mins = Math.floor(sessionSeconds / 60);
        const secs = sessionSeconds % 60;
        elSessionTime.textContent = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
}, 1000);

// Helper formats
function formatTime(seconds) {
    if (seconds === null || isNaN(seconds) || seconds === undefined) return "N/A";
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    const ms = Math.floor((seconds % 1) * 1000);
    return `${mins}:${secs.toString().padStart(2, '0')}.${ms.toString().padStart(3, '0')}`;
}

function formatDelta(delta) {
    if (delta === null || isNaN(delta) || delta === undefined) return "";
    const sign = delta >= 0 ? "+" : "-";
    return `${sign}${Math.abs(delta).toFixed(3)}s`;
}

// --- Chart.js Initialization ---
const chartConfigs = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: { legend: { display: false } },
    scales: {
        x: { display: false },
        y: {
            grid: { color: 'rgba(255, 255, 255, 0.05)' },
            ticks: { color: '#8b9bb4', font: { size: 9 } }
        }
    },
    elements: {
        point: { radius: 0 },
        line: { tension: 0.1, borderWidth: 1.5 }
    }
};

const charts = {};
const chartHistoryLimit = 60; // 30 seconds of history at 2Hz

function createChart(canvasId, lineColor, label, min, max) {
    const ctx = document.getElementById(canvasId).getContext('2d');
    const config = JSON.parse(JSON.stringify(chartConfigs));
    if (min !== undefined && max !== undefined) {
        config.scales.y.min = min;
        config.scales.y.max = max;
    }
    return new Chart(ctx, {
        type: 'line',
        data: {
            labels: Array(chartHistoryLimit).fill(''),
            datasets: [{
                label: label,
                data: Array(chartHistoryLimit).fill(0),
                borderColor: lineColor,
                backgroundColor: lineColor + '11',
                fill: true
            }]
        },
        options: config
    });
}

// Create individual charts
charts.speed = createChart('chart-speed', '#00d2ff', 'Speed', 0, 320);
charts.rpm = createChart('chart-rpm', '#ff3030', 'RPM', 0, 13000);
charts.steering = createChart('chart-steering', '#ffd000', 'Steering', -1, 1);
charts.fuel = createChart('chart-fuel', '#00ff88', 'Fuel', 0, 62);
charts.gforce = createChart('chart-gforce', '#a020f0', 'G-Forces', 0, 5);

// Dual dataset chart for Pedals (Throttle & Brake)
const pedalCtx = document.getElementById('chart-pedals').getContext('2d');
charts.pedals = new Chart(pedalCtx, {
    type: 'line',
    data: {
        labels: Array(chartHistoryLimit).fill(''),
        datasets: [
            {
                label: 'Throttle',
                data: Array(chartHistoryLimit).fill(0),
                borderColor: '#00ff88',
                backgroundColor: 'rgba(0, 255, 136, 0.05)',
                fill: true
            },
            {
                label: 'Brake',
                data: Array(chartHistoryLimit).fill(0),
                borderColor: '#ff3838',
                backgroundColor: 'rgba(255, 56, 56, 0.05)',
                fill: true
            }
        ]
    },
    options: {
        ...chartConfigs,
        scales: {
            x: { display: false },
            y: { min: 0, max: 100, grid: { color: 'rgba(255, 255, 255, 0.05)' }, ticks: { color: '#8b9bb4', font: { size: 9 } } }
        }
    }
});

// Throttled chart data updates (5Hz)
let lastChartUpdate = 0;
function updateCharts(payload, latG) {
    const now = Date.now();
    if (now - lastChartUpdate < 200) return; // 5Hz throttling
    lastChartUpdate = now;

    const pushData = (chart, value, datasetIdx = 0) => {
        const data = chart.data.datasets[datasetIdx].data;
        data.push(value);
        if (data.length > chartHistoryLimit) data.shift();
    };

    pushData(charts.speed, payload.speed);
    pushData(charts.rpm, payload.rpm);
    pushData(charts.steering, payload.steering);
    pushData(charts.fuel, payload.fuel);
    pushData(charts.gforce, latG);
    
    pushData(charts.pedals, payload.throttle, 0);
    pushData(charts.pedals, payload.brake, 1);

    Object.values(charts).forEach(c => c.update('none'));
}

// --- Three.js Live Feed Camera Setup ---
let scene, camera, renderer, carModel;
const loader = new GLTFLoader();

function initThree() {
    const container = document.getElementById('live-camera-container');
    if (!container) return;

    const width = container.clientWidth;
    const height = container.clientHeight;

    scene = new THREE.Scene();
    scene.background = new THREE.Color('#0b0c10');

    camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 2000);
    camera.position.set(0, 30, 50);

    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    // Lights
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.45);
    scene.add(ambientLight);

    const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
    dirLight.position.set(100, 150, 50);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 1024;
    dirLight.shadow.mapSize.height = 1024;
    scene.add(dirLight);

    // Load Yas Marina Circuit
    loader.load(
        'assets/models/yas-marina-circuit-abu-dhabi-2021-layout/source/abudhabi_compressed.glb',
        (gltf) => {
            const trackModel = gltf.scene;
            
            // Subtract same centerOffset used in Environment.js
            const box = new THREE.Box3().setFromObject(trackModel);
            const center = new THREE.Vector3();
            box.getCenter(center);
            trackModel.position.sub(center);
            trackModel.updateMatrixWorld(true);

            scene.add(trackModel);
            console.log('[Live Feed ThreeJS] Track model loaded successfully.');
        },
        undefined,
        (err) => console.error('[Live Feed ThreeJS] Error loading track:', err)
    );

    // Load RB20 Car Model
    loader.load(
        'assets/models/2024-redbull-rb20/source/unpacked-redbull_rb20_lod_a.glb',
        (gltf) => {
            carModel = gltf.scene;
            carModel.rotation.y = Math.PI; // 180 degrees model correction
            carModel.scale.set(1.0, 1.0, 1.0);
            scene.add(carModel);
            console.log('[Live Feed ThreeJS] F1 RB20 model loaded successfully.');
        },
        undefined,
        (err) => console.error('[Live Feed ThreeJS] Error loading car:', err)
    );

    // Resize handler
    window.addEventListener('resize', () => {
        const w = container.clientWidth;
        const h = container.clientHeight;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
    });

    animateThree();
}

function animateThree() {
    requestAnimationFrame(animateThree);
    if (renderer && scene && camera) {
        renderer.render(scene, camera);
    }
}

// Drive car in Three.js and follow with smooth broadcast camera
const camOffset = new THREE.Vector3(-22, 9, 22);
const tempCarPos = new THREE.Vector3();

function updateCarThree(payload) {
    if (!carModel) return;
    carModel.position.set(payload.posX, payload.posY, payload.posZ);
    carModel.rotation.set(0, payload.rotY, 0);

    // Smooth TV Broadcast/Chase Camera tracking
    tempCarPos.set(payload.posX, payload.posY, payload.posZ);
    const targetCamPos = tempCarPos.clone().add(camOffset.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), payload.rotY));
    
    camera.position.lerp(targetCamPos, 0.06);
    camera.lookAt(tempCarPos);
}

// --- WebSocket Subscriptions ---
let prevSpeed = 0;
let prevRotY = 0;
let prevTime = 0;

function connectWS() {
    ws = new WebSocket('ws://localhost:8081/ws');

    ws.onopen = () => {
        elWsStatus.textContent = '⬤ Active';
        elWsStatus.className = 'ws-badge conn';
        console.log('[Telemetry WS] Connected to Broker.');
    };

    ws.onclose = () => {
        elWsStatus.textContent = '⬤ Disconnected';
        elWsStatus.className = 'ws-badge disc';
        setTimeout(connectWS, 2000);
    };

    ws.onmessage = (event) => {
        const payload = JSON.parse(event.data);
        if (payload.log) return; // skip text logs

        // 1. Update Numerical Widgets
        elGear.textContent = payload.gear || 'N';
        elSpeed.textContent = payload.speed;
        elRpm.textContent = payload.rpm;
        
        elThrottleBar.style.width = `${payload.throttle}%`;
        elBrakeBar.style.width = `${payload.brake}%`;
        elThrottlePct.textContent = `${payload.throttle}%`;
        elBrakePct.textContent = `${payload.brake}%`;

        // Steering needle position (-1 to 1 => left/right percentage)
        const steerPercent = 50 + payload.steering * 50;
        elSteeringIndicator.style.left = `${steerPercent}%`;

        elFuel.textContent = `${payload.fuel.toFixed(2)} L`;
        elFuelPerLap.textContent = `${payload.fuelPerLap.toFixed(2)} L`;
        elEstRange.textContent = payload.estLapsRemaining.toFixed(1);

        elLap.textContent = payload.currentLap;
        elProgress.textContent = `${payload.progressPercent}%`;
        
        const distKm = payload.distanceTraveled / 1000;
        elDist.textContent = `${distKm.toFixed(2)} km`;
        elTrackName.textContent = payload.trackName || "Abu Dhabi GP";

        // 2. Track Delta and Lap Table Updates
        if (payload.lapTimes && payload.lapTimes.length !== lastLapCount) {
            lastLapCount = payload.lapTimes.length;
            renderLapList(payload.lapTimes, payload.bestLapTime);
        }

        // 3. Dynamic G-Force Calculation (estimations)
        const now = payload.timestamp;
        const dt = prevTime > 0 ? (now - prevTime) / 1000 : 0.016;
        prevTime = now;

        // Yaw velocity estimation
        const diffRotY = payload.rotY - prevRotY;
        const wrappedDiff = Math.atan2(Math.sin(diffRotY), Math.cos(diffRotY));
        const yawVelocity = wrappedDiff / dt;
        prevRotY = payload.rotY;

        // Lat G-Force = v * omega / g
        const speedMps = payload.speed / 3.6;
        const latGVal = Math.min(5.0, Math.abs(speedMps * yawVelocity) / 9.81);

        // 4. Update Three.js Live Feed and Charts
        updateCarThree(payload);
        updateCharts(payload, latGVal);
    };
}

function renderLapList(lapTimes, bestTime) {
    if (!lapTimes || lapTimes.length === 0) {
        elLapList.innerHTML = `
            <div class="lap-row" style="background: transparent; border: none; justify-content: center; color: var(--text-secondary);">
                No complete laps recorded
            </div>`;
        return;
    }

    elLapList.innerHTML = '';
    lapTimes.forEach((time, index) => {
        const isPB = time === bestTime;
        const row = document.createElement('div');
        row.className = `lap-row ${isPB ? 'personal-best' : ''}`;
        
        // Calculate delta to PB
        let deltaHtml = '';
        if (index > 0 && bestTime !== null) {
            const delta = time - bestTime;
            const classDelta = delta <= 0 ? 'delta-minus' : 'delta-plus';
            deltaHtml = `<span class="lap-delta ${classDelta}">${formatDelta(delta)}</span>`;
        } else if (isPB) {
            deltaHtml = `<span class="lap-delta delta-minus" style="font-weight: 800;">PB</span>`;
        }

        row.innerHTML = `
            <span class="lap-number">Lap ${index + 1}</span>
            <span class="lap-time">${formatTime(time)}</span>
            ${deltaHtml}
        `;
        elLapList.appendChild(row);
    });
}

// --- Launch ---
initThree();
connectWS();
