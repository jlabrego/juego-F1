import * as THREE from 'three';
import { Engine } from './core/Engine.js';
import { TrackMap } from './trackmap/TrackMap.js';
import { LapProgress } from './ui/LapProgress.js';
import { Environment } from './world/Environment.js';
import { Car } from './world/Car.js';
import { VehiclePhysics } from './physics/VehiclePhysics.js';
import { TelemetryManager } from './telemetry/TelemetryManager.js';
import { AutopilotDashboard } from './telemetry/AutopilotDashboard.js';
import { EffectsManager } from './effects/EffectsManager.js';
import { AudioSynthesizer } from './audio/AudioSynthesizer.js';

// ── Bootstrap ─────────────────────────────────────────────────
const engine    = new Engine('app');
const env       = new Environment(engine.scene);
const car       = new Car(engine.scene);
const physics   = new VehiclePhysics(car, env.getTrackCurve());
const telemetry = new TelemetryManager(physics);
const autopilotDashboard = new AutopilotDashboard(physics);

// Redirect console logs to the Go backend WebSocket for debugging
const originalLog = console.log;
const originalWarn = console.warn;
const originalError = console.error;
const sendLogToWs = (type, args) => {
    try {
        const msg = Array.from(args).map(arg => typeof arg === 'object' ? JSON.stringify(arg) : String(arg)).join(' ');
        if (typeof telemetry !== 'undefined' && telemetry && telemetry.ws && telemetry.ws.readyState === WebSocket.OPEN) {
            telemetry.ws.send(JSON.stringify({ log: `[${type}] ${msg}` }));
        }
    } catch (_) {}
};
console.log = function() { originalLog.apply(console, arguments); sendLogToWs('LOG', arguments); };
console.warn = function() { originalWarn.apply(console, arguments); sendLogToWs('WARN', arguments); };
console.error = function() { originalError.apply(console, arguments); sendLogToWs('ERROR', arguments); };

// UI components for minimap and lap progress
const trackMap = new TrackMap(document.getElementById('trackmap-container'), env.getTrackCurve());
const lapProgress = new LapProgress(document.getElementById('lap-progress'));
// Effects manager (sparks, shake, sound)
const effects = new EffectsManager(engine.scene);
// Audio engine
const audio = new AudioSynthesizer();

// Start car facing forward on the main straight (toward -Z)
car.mesh.rotation.y = 0;
car.mesh.position.set(0, 0, 0);   // Temporary origin position, will be overridden once the GLB loads
// Register systems with environment for dynamic track updates!
env.registerSystems(physics, trackMap, car);

// Bird's-eye camera for HUD panel (Tactical Map)
const birdsEyeCamera = new THREE.OrthographicCamera(-650, 650, 430, -430, 1, 3000);
birdsEyeCamera.layers.enable(1); // Enable rendering of Layer 1 objects (car marker)

let birdsEyeBaseZoom = 650; // default base half-frustum size (650m)
let birdsEyeZoom = 650;

// Initialize independent renderer for the tactical map HUD card
let birdsEyeRenderer = null;
const birdsEyeContainer = document.getElementById('birds-eye-container');
if (birdsEyeContainer) {
    birdsEyeRenderer = new THREE.WebGLRenderer({ antialias: true });
    birdsEyeRenderer.setSize(180, 180);
    birdsEyeRenderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    birdsEyeRenderer.toneMapping = THREE.ACESFilmicToneMapping;
    birdsEyeRenderer.toneMappingExposure = 1.1;
    birdsEyeContainer.appendChild(birdsEyeRenderer.domElement);
}

// Bright red tactical map marker for the car (Layer 1 only, so cockpit view stays clean!)
const markerGeo = new THREE.ConeGeometry(25, 80, 4); // 25m width, 80m length
markerGeo.rotateX(Math.PI / 2); // align pointing forward
const markerMat = new THREE.MeshBasicMaterial({ color: 0xff3b30, depthTest: false });
const carMarker = new THREE.Mesh(markerGeo, markerMat);
carMarker.layers.set(1);
carMarker.renderOrder = 999;
engine.scene.add(carMarker);

// Enable Layer 2 (skybox) on the main cockpit camera
engine.camera.layers.enable(2);

// Temporary CameraHelper to visualize the birdsEyeCamera frustum in the main viewport
const birdsEyeHelper = new THREE.CameraHelper(birdsEyeCamera);
engine.scene.add(birdsEyeHelper);

// ── Autonomous Driving Mode Toggle ────────────────────────────
function setAutonomousMode(enabled) {
    physics.autonomousMode = enabled;
    if (enabled) {
        physics.autopilotState = 'BUSCAR_LINEA';
        physics.distanceTraveled = 0;
    }
    
    const btnManual = document.getElementById('btn-manual');
    const btnAutopilot = document.getElementById('btn-autopilot');
    const manualDb = document.getElementById('manual-dashboard');
    const autoDb = document.getElementById('autopilot-dashboard');

    if (enabled) {
        if (btnManual) btnManual.classList.remove('active');
        if (btnAutopilot) btnAutopilot.classList.add('active');
        if (manualDb) manualDb.classList.add('hidden');
        if (autoDb) autoDb.classList.remove('hidden');
    } else {
        if (btnManual) btnManual.classList.add('active');
        if (btnAutopilot) btnAutopilot.classList.remove('active');
        if (manualDb) manualDb.classList.remove('hidden');
        if (autoDb) autoDb.classList.add('hidden');
    }
    console.log(`[System Mode] Switched to ${enabled ? 'AUTOPILOT' : 'MANUAL'}`);
}

// Click handlers for UI tabs
document.getElementById('btn-manual')?.addEventListener('click', () => setAutonomousMode(false));
document.getElementById('btn-autopilot')?.addEventListener('click', () => setAutonomousMode(true));

// ── Camera ────────────────────────────────────────────────────
let cameraMode = 'cockpit';   // Locked to cockpit view
const clock = new THREE.Clock();

const COCKPIT_LOOK_AHEAD = new THREE.Vector3(0, 0.54, -8.0);

window.addEventListener('keydown', e => {
    if (e.key === 'q' || e.key === 'Q') {
        setAutonomousMode(!physics.autonomousMode);
    }
    if (e.key === 'r' || e.key === 'R') {
        physics.resetToTrack();
    }
    if (e.key === 'p' || e.key === 'P') {
        if (!env.centerOffset) return;
        const rawX = car.mesh.position.x + env.centerOffset.x;
        const rawY = car.mesh.position.y + env.centerOffset.y;
        const rawZ = car.mesh.position.z + env.centerOffset.z;
        const yaw = car.mesh.rotation.y;
        console.log(`\n=== CURRENT VEHICLE POSITION (RAW) ===\nCopy & paste this into trackWaypoints.js:\n\nspawnPosition: { x: ${rawX.toFixed(2)}, y: ${rawY.toFixed(2)}, z: ${rawZ.toFixed(2)} },\nspawnRotationY: ${yaw.toFixed(4)}\n======================================\n`);
    }
    if (e.key === 't' || e.key === 'T') {
        // Teleport to the dynamically resolved starting grid position
        if (physics.spawnPosition) {
            car.mesh.position.copy(physics.spawnPosition);
            const rotY = physics.spawnRotationY || 0;
            car.mesh.rotation.set(0, rotY, 0);
            
            physics.speed = 0;
            physics.distanceTraveled = 0;
            physics.moveDir = new THREE.Vector3(-Math.sin(rotY), 0, -Math.cos(rotY)).normalize();
            physics.stuckTimer = 0;
            physics.isStuck = false;
            
            console.log(`[Teleport] Vehicle moved to centered starting grid slot: (${physics.spawnPosition.x.toFixed(2)}, ${physics.spawnPosition.y.toFixed(2)}, ${physics.spawnPosition.z.toFixed(2)})`);
        }
    }
    if (e.key === 'PageUp') {
        birdsEyeBaseZoom = Math.max(150, birdsEyeBaseZoom - 50);
        console.log(`[Tactical Map] Base Zoom In. Base frustum d = ${birdsEyeBaseZoom}m`);
    }
    if (e.key === 'PageDown') {
        birdsEyeBaseZoom = Math.min(1500, birdsEyeBaseZoom + 50);
        console.log(`[Tactical Map] Base Zoom Out. Base frustum d = ${birdsEyeBaseZoom}m`);
    }
});

// ── Main loop ─────────────────────────────────────────────────
function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);

    physics.update(dt);
    car.update(dt, physics.speed, physics.steering);
    telemetry.update();
    autopilotDashboard.update();

    // Toggle stuck vehicle warning banner
    const elStuck = document.getElementById('stuck-overlay');
    if (elStuck) {
        if (physics.isStuck) {
            elStuck.classList.remove('hidden');
        } else {
            elStuck.classList.add('hidden');
        }
    }

    // Trigger visual/audio feedback if a collision occurred
    if (physics.lastCollision) {
        effects.triggerCollision(physics.lastCollision);
    }
    effects.update(dt);

    const carPos  = car.mesh.position;
    const carQuat = car.mesh.quaternion;
    const ry = car.mesh.rotation.y;

    // Calculate tyre slip drift factor (angle between vehicle chassis heading and actual movement direction)
    const headingDir = new THREE.Vector3(-Math.sin(ry), 0, -Math.cos(ry));
    const driftDot = physics.moveDir ? physics.moveDir.dot(headingDir) : 1.0;
    const driftFactor = Math.max(0.0, 1.0 - driftDot) * 12.0; // scale up sensitivity for tire squeal

    // Update audio engine
    audio.update(physics.rpm, physics.speed, physics.throttle, driftFactor);

    // Update UI overlays
    const lapInfo = physics.getLapInfo(env.getTrackLength());
    trackMap.update(carPos, lapInfo, ry);
    lapProgress.update(lapInfo.currentLap, lapInfo.totalLaps, lapInfo.progress, physics.currentWaypoint, physics.distanceRemaining);

    // Hide parts of the car that block the cockpit view
    car.mesh.traverse(child => {
        if (child.isMesh && child.hideInCockpit) {
            child.visible = false;
        }
    });

    // Cockpit: rigid attach inside the car, dynamically aligned to the steering wheel node
    const finalCamPos = new THREE.Vector3();
    if (car.steerNode) {
        const steerWorldPos = new THREE.Vector3();
        car.steerNode.getWorldPosition(steerWorldPos);
        
        const steerWorldQuat = new THREE.Quaternion();
        car.steerNode.getWorldQuaternion(steerWorldQuat);
        
        // Calibrated local offset in steering wheel node's coordinate space:
        // - local Y of the steering wheel points backward (+Z of the car). Offset by +0.193 (19.3 cm behind the wheel).
        // - local Z of the steering wheel points downward (-Y of the car). Offset by -0.196 (19.6 cm above the wheel).
        const localOffset = new THREE.Vector3(0, 0.193, -0.196);
        const worldOffset = localOffset.clone().applyQuaternion(steerWorldQuat);
        finalCamPos.copy(steerWorldPos).add(worldOffset);
    } else {
        // Fallback to cockpitTarget while loading
        const cockpitWorld = car.cockpitTarget.getWorldPosition(new THREE.Vector3());
        finalCamPos.copy(cockpitWorld);
    }
    finalCamPos.add(effects.cameraOffset);

    // High-speed air resistance/engine micro-vibrations (above 180 km/h ≈ 50 m/s)
    if (physics.speed > 50.0) {
        const highSpeedRatio = (physics.speed - 50.0) / (physics.maxSpeed - 50.0);
        const intensity = highSpeedRatio * 0.015;
        finalCamPos.x += (Math.random() - 0.5) * intensity;
        finalCamPos.y += (Math.random() - 0.5) * intensity;
        finalCamPos.z += (Math.random() - 0.5) * intensity;
    }

    engine.camera.position.copy(finalCamPos);

    // Apply pitch & roll rotation of the chassis to the camera's up vector
    const carUp = new THREE.Vector3(0, 1, 0).applyQuaternion(carQuat);
    engine.camera.up.copy(carUp);

    // Look forward ahead of the cockpit
    const fwdWorld = COCKPIT_LOOK_AHEAD.clone().applyQuaternion(carQuat).add(carPos);
    engine.camera.lookAt(fwdWorld);

    // Speed-dependent FOV expansion: 55 deg (slow) -> 65 deg (top speed)
    const speedRatio = physics.speed / physics.maxSpeed;
    const targetFov = 55.0 + speedRatio * 10.0;
    engine.camera.fov = THREE.MathUtils.lerp(engine.camera.fov, targetFov, 0.05);
    engine.camera.updateProjectionMatrix();

    // Real-time debug coordinate logging (throttled to every 30 frames)
    if (typeof window.frameCount === 'undefined') {
        window.frameCount = 0;
    }
    window.frameCount++;
    if (window.frameCount % 30 === 0 && env.centerOffset) {
        const rawX = carPos.x + env.centerOffset.x;
        const rawY = carPos.y + env.centerOffset.y;
        const rawZ = carPos.z + env.centerOffset.z;
        console.log(`[Pos Debug] X: ${rawX.toFixed(2)}, Y: ${rawY.toFixed(2)}, Z: ${rawZ.toFixed(2)}, Yaw: ${ry.toFixed(3)} rad`);
    }

    // Update tactical map marker position and orientation
    carMarker.position.copy(carPos);
    carMarker.position.y = carPos.y + 15.0; // Float above the road mesh to stay visible
    carMarker.rotation.copy(car.mesh.rotation);

    // Auto-calculate base zoom from actual road size once loaded
    if (env.trackSize && !window.birdsEyeBaseZoomSet) {
        const maxDim = Math.max(env.trackSize.x, env.trackSize.z);
        birdsEyeBaseZoom = maxDim * 0.35; // Show ~70% of the circuit layout
        birdsEyeZoom = birdsEyeBaseZoom;
        window.birdsEyeBaseZoomSet = true;
        console.log(`[Tactical Map] Auto-calculated base frustum d = ${birdsEyeBaseZoom.toFixed(1)}m from road size ${maxDim.toFixed(1)}m`);
    }

    // Update bird's-eye view camera position and target (completely vertical cenital view)
    birdsEyeCamera.position.set(carPos.x, carPos.y + 300.0, carPos.z); // Center exactly on the car's horizontal position
    birdsEyeCamera.rotation.set(-Math.PI / 2, 0, 0); // Flat, looking straight down, North pointing up (-Z)

    // Update camera helper to visualize frustum in main viewport
    if (birdsEyeHelper) {
        birdsEyeHelper.update();
    }

    // Log tactical camera coordinates and lookAt targets to console
    if (window.frameCount % 60 === 0) {
        console.log(`[Tactical Map Debug] Cam Pos: [${birdsEyeCamera.position.x.toFixed(1)}, ${birdsEyeCamera.position.y.toFixed(1)}, ${birdsEyeCamera.position.z.toFixed(1)}], LookAt Target: [${carPos.x.toFixed(1)}, ${carPos.y.toFixed(1)}, ${carPos.z.toFixed(1)}], Frustum Size (d): ${birdsEyeZoom.toFixed(1)}m`);
    }

    // Smooth dynamic zoom: camera zooms out when driving fast, and zooms in slightly when driving slow
    const targetZoom = birdsEyeBaseZoom + (physics.speed / physics.maxSpeed) * 350;
    birdsEyeZoom = THREE.MathUtils.lerp(birdsEyeZoom, targetZoom, 0.05);

    // Render main cockpit view
    engine.renderer.render(engine.scene, engine.camera);

    // Render independent tactical map view inside its own canvas
    if (birdsEyeRenderer) {
        const aspect = 1.0; // Card is square 180x180
        const d = birdsEyeZoom; // Dynamic orthographic zoom factor (frustum size)
        birdsEyeCamera.left = -d * aspect;
        birdsEyeCamera.right = d * aspect;
        birdsEyeCamera.top = d;
        birdsEyeCamera.bottom = -d;
        birdsEyeCamera.updateProjectionMatrix();
        
        birdsEyeRenderer.render(engine.scene, birdsEyeCamera);
    }
}

animate();
