import * as THREE from 'three';
import { Engine } from './core/Engine.js';
import { TrackMap } from './trackmap/TrackMap.js';
import { LapProgress } from './ui/LapProgress.js';
import { Environment } from './world/Environment.js';
import { Car } from './world/Car.js';
import { VehiclePhysics } from './physics/VehiclePhysics.js';
import { TelemetryManager } from './telemetry/TelemetryManager.js';
import { EffectsManager } from './effects/EffectsManager.js';
import { AudioSynthesizer } from './audio/AudioSynthesizer.js';

// ── Bootstrap ─────────────────────────────────────────────────
const engine    = new Engine('app');
const env       = new Environment(engine.scene);
const car       = new Car(engine.scene);
const physics   = new VehiclePhysics(car, env.getTrackCurve());
const telemetry = new TelemetryManager(physics);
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

// ── Camera ────────────────────────────────────────────────────
let cameraMode = 'cockpit';   // Locked to cockpit view
const clock = new THREE.Clock();

const COCKPIT_LOOK_AHEAD = new THREE.Vector3(0, 0.54, -8.0);

window.addEventListener('keydown', e => {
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
        // Teleport to the starting grid position (raw spawnPosition)
        if (!env.centerOffset) return;
        const targetX = 140.134 - env.centerOffset.x;
        const targetY = 11.0 - env.centerOffset.y; // slightly above road to prevent floor clip
        const targetZ = 169.031 - env.centerOffset.z;
        const targetYaw = -Math.PI / 2; // facing -X (heading left, towards the gantry)
        
        car.mesh.position.set(targetX, targetY, targetZ);
        car.mesh.rotation.set(0, targetYaw, 0);
        
        physics.speed = 0;
        physics.distanceTraveled = 0;
        physics.moveDir = new THREE.Vector3(-Math.sin(targetYaw), 0, -Math.cos(targetYaw)).normalize();
        physics.stuckTimer = 0;
        physics.isStuck = false;
        
        console.log(`[Teleport] Vehicle moved to starting grid slot: (${targetX.toFixed(2)}, ${targetY.toFixed(2)}, ${targetZ.toFixed(2)})`);
    }
});

// ── Main loop ─────────────────────────────────────────────────
function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);

    physics.update(dt);
    car.update(dt, physics.speed, physics.steering);
    telemetry.update();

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
    lapProgress.update(lapInfo.currentLap, lapInfo.totalLaps, lapInfo.progress);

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

    engine.render();
}

animate();
