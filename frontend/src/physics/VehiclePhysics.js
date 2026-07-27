import * as THREE from 'three';
import { CollisionSystem } from './CollisionSystem.js';

/**
 * getClosestPointOnTriangle - Calculates the closest point on a 3D triangle to a target point.
 * Based on Christer Ericson's Real-Time Collision Detection algorithm.
 */
function getClosestPointOnTriangle(p, a, b, c, target) {
    const ab = new THREE.Vector3().subVectors(b, a);
    const ac = new THREE.Vector3().subVectors(c, a);
    const ap = new THREE.Vector3().subVectors(p, a);
    
    const d1 = ab.dot(ap);
    const d2 = ac.dot(ap);
    if (d1 <= 0 && d2 <= 0) {
        return target.copy(a);
    }
    
    const bp = new THREE.Vector3().subVectors(p, b);
    const d3 = ab.dot(bp);
    const d4 = ac.dot(bp);
    if (d3 >= 0 && d4 <= d3) {
        return target.copy(b);
    }
    
    const vc = d1 * d4 - d3 * d2;
    if (vc <= 0 && d1 >= 0 && d3 <= 0) {
        const v = d1 / (d1 - d3);
        return target.copy(a).addScaledVector(ab, v);
    }
    
    const cp = new THREE.Vector3().subVectors(p, c);
    const d5 = ab.dot(cp);
    const d6 = ac.dot(cp);
    if (d6 >= 0 && d5 <= d6) {
        return target.copy(c);
    }
    
    const vb = d5 * d2 - d1 * d6;
    if (vb <= 0 && d2 >= 0 && d6 <= 0) {
        const w = d2 / (d2 - d6);
        return target.copy(a).addScaledVector(ac, w);
    }
    
    const va = d3 * d6 - d5 * d4;
    if (va <= 0 && (d4 - d3) >= 0 && (d5 - d6) >= 0) {
        const bc = new THREE.Vector3().subVectors(c, b);
        const w = (d4 - d3) / ((d4 - d3) + (d5 - d6));
        return target.copy(b).addScaledVector(bc, w);
    }
    
    const denom = 1.0 / (va + vb + vc);
    const v = vb * denom;
    const w = vc * denom;
    return target.copy(a).addScaledVector(ab, v).addScaledVector(ac, w);
}

export class VehiclePhysics {
    constructor(car, trackCurve) {
        this.car = car;
        if (trackCurve) {
            this.collisionSystem = new CollisionSystem(trackCurve);
        }

        // State
        this.speed    = 0;
        this.rpm      = 800;
        this.gear     = 'N';
        this.throttle = 0;
        this.brake    = 0;
        this.steering = 0;
        // Track lap progression
        this.distanceTraveled = 0;
        this.totalLaps = 10;
        this.lastCollision = null;
        this.moveDir = null;

        // Stuck detection
        this.stuckTimer = 0;
        this.isStuck = false;

        // Autopilot States & Navigation (Phase 2)
        this.autonomousMode = false;
        this.autopilotState = 'BUSCAR_LINEA';
        this.lostLineTimer = 0;
        this.trackLength = 1200;
        this.autoSteer = 0;
        this.autoThrottle = 0;
        this.autoBrake = 0;
        this.autoRecoveryMode = false;
        this.autoRecoveryTimer = 0;
        this.targetSpeed = 0;
        this.reasoningData = {
            timestamp: "",
            mode: "MANUAL",
            latency: 0,
            targetSpeed: 0,
            curvature: 0,
            lateralError: 0,
            reasoning: "Control manual del conductor activo.",
            surface: "ROAD"
        };

        // Constants
        this.maxSpeed           = 80;   // m/s ≈ 288 km/h
        this.maxReverseSpeed    = 10;   // m/s ≈ 36 km/h
        this.acceleration       = 12;   // m/s²
        this.reverseAcceleration = 4;   // m/s² (softer backing up)
        this.brakingForce       = 30;   // m/s²
        this.drag               = 0.055;
        this.steeringSensitivity = 0.028;

        // Input
        this.keys = {
            w: false, a: false, s: false, d: false,
            ArrowUp: false, ArrowDown: false, ArrowLeft: false, ArrowRight: false
        };
        window.addEventListener('keydown', e => { if (e.key in this.keys) this.keys[e.key] = true; });
        window.addEventListener('keyup',   e => { if (e.key in this.keys) this.keys[e.key] = false; });
    }

    update(dt) {
        // --- Surface Detection (Vertical Raycasting) ---
        let groundedY = null;
        let surface = 'road';
        const roadP = this.getClosestSplinePoint(this.car.mesh.position);
        
        const detectTarget = this.groundMeshes || (this.roadMesh ? [this.roadMesh] : null);
        if (detectTarget && detectTarget.length > 0) {
            const rayOrigin = new THREE.Vector3(this.car.mesh.position.x, this.car.mesh.position.y + 15.0, this.car.mesh.position.z);
            const rayDir = new THREE.Vector3(0, -1, 0);
            const raycaster = new THREE.Raycaster(rayOrigin, rayDir, 0, 30.0);
            
            // Intersect all ground/lake meshes
            const intersects = raycaster.intersectObjects(detectTarget, true);
            
            let bestY = null;
            let bestDist = Infinity;
            let bestObj = null;
            
            for (const hit of intersects) {
                const dist = Math.abs(hit.point.y - this.car.mesh.position.y);
                if (dist < 10.0 && dist < bestDist) {
                    bestDist = dist;
                    bestY = hit.point.y;
                    bestObj = hit.object;
                }
            }
            
            if (bestY !== null) {
                groundedY = bestY;
                const meshName = bestObj.name.toLowerCase();
                if (meshName.includes('grass')) {
                    surface = 'grass';
                } else if (meshName.includes('sand')) {
                    surface = 'sand';
                } else if (meshName.includes('lake')) {
                    surface = 'lake';
                } else {
                    surface = 'road';
                }
            }
        }
        this.currentSurface = surface;

        // Lake Reset Trigger
        if (this.currentSurface === 'lake') {
            this.resetToTrack(true);
            return;
        }

        // Apply physics modifiers based on surface type
        let accelModifier = 1.0;
        let dragModifier = 1.0;
        let maxSpeedModifier = 1.0;
        let gripModifier = 1.0;

        if (this.currentSurface === 'grass') {
            accelModifier = 0.5;
            dragModifier = 2.5;
            maxSpeedModifier = 0.55;
            gripModifier = 0.22;
        } else if (this.currentSurface === 'sand') {
            accelModifier = 0.15;
            dragModifier = 6.0;
            maxSpeedModifier = 0.22;
            gripModifier = 0.08;
        }

        // ── Input Handling & Autopilot Navigation ──
        if (this.autonomousMode) {
            this.updateAutopilot(dt);
        } else {
            this.autoRecoveryMode = false;
            this.autoRecoveryTimer = 0;
            this.reasoningData = {
                timestamp: new Date().toLocaleTimeString(),
                mode: "MANUAL",
                latency: 0,
                targetSpeed: 0,
                curvature: 0,
                lateralError: 0,
                reasoning: "Control manual activo. Esperando activación de conducción autónoma (NVIDIA Alpamayo).",
                surface: this.currentSurface ? this.currentSurface.toUpperCase() : "ROAD"
            };

            const accelKey     = this.keys.w || this.keys.ArrowUp;
            const brakingKey   = this.keys.s || this.keys.ArrowDown;
            const turnLeftKey  = this.keys.a || this.keys.ArrowLeft;
            const turnRightKey = this.keys.d || this.keys.ArrowRight;

            this.throttle = accelKey ? 100 : 0;
            this.brake    = brakingKey ? 100 : 0;
            this.steering = turnLeftKey ? 1 : (turnRightKey ? -1 : 0);
        }

        // ── Gear & Speed State Machine (Analog controls support) ──
        if (this.gear === 'R') {
            if (this.brake > 0) {
                // Accelerate backwards (speed increases)
                this.speed += this.reverseAcceleration * accelModifier * (this.brake / 100) * dt;
                this.speed = Math.min(this.speed, this.maxReverseSpeed * maxSpeedModifier);
            } else if (this.throttle > 0) {
                // Forward input acts as a brake when reversing
                this.speed -= this.brakingForce * (this.throttle / 100) * dt;
                if (this.speed <= 0) {
                    this.speed = 0;
                    this.gear = 'N'; // Shift back to Neutral
                }
            } else {
                // Natural deceleration (rolling resistance)
                this.speed -= 4 * dt;
                if (this.speed < 0) this.speed = 0;
            }
        } else {
            // Forward/Neutral modes
            if (this.speed <= 0.15 && this.brake > 0 && !this.autonomousMode) {
                // Engage reverse if holding down brake when stopped (only in manual mode)
                this.gear = 'R';
                this.speed = 0;
            } else {
                // Standard forward physics (scaled by throttle and brake percentages)
                if (this.throttle > 0) this.speed += this.acceleration * accelModifier * (this.throttle / 100) * dt;
                if (this.brake > 0) this.speed -= this.brakingForce * (this.brake / 100) * dt;

                // Drag (air resistance increases with speed²)
                this.speed -= this.drag * dragModifier * this.speed * this.speed * dt * 0.05;
                // Linear drag floor
                if (this.throttle === 0 && this.brake === 0) this.speed -= 3 * dt;

                this.speed = Math.max(0, Math.min(this.speed, this.maxSpeed * maxSpeedModifier));
            }
        }

        // ── Steering (Inverted in Reverse) ──
        if (this.speed > 0.5) {
            const speedRatio = this.speed / this.maxSpeed;
            const turnRatio  = this.steeringSensitivity * Math.exp(-speedRatio * 1.55);
            const dirSign = (this.gear === 'R') ? -1 : 1;
            this.car.mesh.rotation.y += turnRatio * this.steering * dirSign;
        }

        // ── RPM & Gears ──
        if (this.gear === 'R') {
            this.rpm = 1000 + (this.speed / this.maxReverseSpeed) * 4500;
        } else if (this.speed === 0) {
            this.gear = 'N';
            this.rpm  = this.throttle > 0 ? 6000 + Math.random() * 1000 : 800;
        } else {
            this.gear = Math.max(1, Math.ceil((this.speed / this.maxSpeed) * 8));
            const speedInGear = this.speed % (this.maxSpeed / 8);
            this.rpm = 2000 + (speedInGear / (this.maxSpeed / 8)) * 10000;
        }

        // ── Movement & Drift (Lateral Slip) ──
        const ry = this.car.mesh.rotation.y;
        let targetDir = new THREE.Vector3(-Math.sin(ry), 0, -Math.cos(ry));
        if (this.gear === 'R') {
            targetDir.negate();
        }

        if (!this.moveDir) {
            this.moveDir = targetDir.clone();
        }

        const speedRatioVal = this.speed / this.maxSpeed;
        const grip = Math.max(0.08, (1.0 - speedRatioVal * 0.75) * gripModifier);
        this.moveDir.lerp(targetDir, grip * dt * 10);
        this.moveDir.normalize();

        // Predict next position
        const velocity = this.moveDir.clone().multiplyScalar(this.speed);
        const predictedPos = this.car.mesh.position.clone().addScaledVector(velocity, dt);

        // --- Predictive Triangle-to-Sphere Wall Collisions ---
        let collNormal = null;
        let collDepth = 0;

        if (this.wallTriangles && this.wallTriangles.length > 0) {
            const spheres = [
                { offsetZ: -1.8, radius: 1.25, type: 'front' },
                { offsetZ: -0.6, radius: 1.35, type: 'center' },
                { offsetZ: 1.2, radius: 1.25, type: 'rear' }
            ];

            const ryVal = this.car.mesh.rotation.y;

            for (let iter = 0; iter < 3; iter++) {
                let deepestCollision = null;

                for (const sphere of spheres) {
                    const sphereOffset = new THREE.Vector3(0, 0, sphere.offsetZ).applyAxisAngle(new THREE.Vector3(0, 1, 0), ryVal);
                    const sphereWorldPos = predictedPos.clone().add(sphereOffset);

                    const sphereBox = new THREE.Box3().setFromCenterAndSize(
                        sphereWorldPos,
                        new THREE.Vector3(sphere.radius * 2, sphere.radius * 2, sphere.radius * 2)
                    );

                    for (const tri of this.wallTriangles) {
                        if (tri.box.intersectsBox(sphereBox)) {
                            const tempPt = new THREE.Vector3();
                            getClosestPointOnTriangle(sphereWorldPos, tri.a, tri.b, tri.c, tempPt);

                            const dx = sphereWorldPos.x - tempPt.x;
                            const dz = sphereWorldPos.z - tempPt.z;
                            const dist = Math.sqrt(dx * dx + dz * dz);

                            if (dist < sphere.radius) {
                                const depth = sphere.radius - dist;
                                if (!deepestCollision || depth > deepestCollision.depth) {
                                    const norm = new THREE.Vector3(dx, 0, dz);
                                    if (norm.lengthSq() > 0.0001) {
                                        norm.normalize();
                                    } else {
                                        norm.copy(tri.normal);
                                        norm.y = 0;
                                        norm.normalize();
                                    }
                                    deepestCollision = {
                                        depth: depth,
                                        normal: norm,
                                        sphere: sphere
                                    };
                                }
                            }
                        }
                    }
                }

                if (deepestCollision) {
                    predictedPos.addScaledVector(deepestCollision.normal, deepestCollision.depth);
                    collNormal = deepestCollision.normal;
                    collDepth = deepestCollision.depth;
                } else {
                    break;
                }
            }
        }

        if (collNormal) {
            const vInto = velocity.dot(collNormal);
            if (vInto < 0) {
                const vSlide = new THREE.Vector3().subVectors(velocity, collNormal.clone().multiplyScalar(vInto));
                const impactIntensity = Math.abs(vInto);
                const newSpeed = vSlide.length();
                this.speed = newSpeed * Math.max(0.0, 1.0 - (impactIntensity / (this.maxSpeed * 0.4)) * 0.6);
                
                if (this.speed > 0.1) {
                    this.moveDir.copy(vSlide).normalize();
                } else {
                    this.speed = 0;
                }
            }
        }

        this.car.mesh.position.copy(predictedPos);

        if (groundedY !== null) {
            this.car.mesh.position.y = groundedY + 0.15;
        } else {
            this.car.mesh.position.y = roadP.y + 0.15;
        }
        
        const distDelta = (this.gear === 'R') ? -this.speed * dt : this.speed * dt;
        this.distanceTraveled = Math.max(0.0, this.distanceTraveled + distDelta);

        // Stuck Detection (Manual mode indicator flag)
        const tryingToMove = this.throttle > 0 || this.brake > 0;
        const isVelocityZero = this.speed < 0.15;
        if (tryingToMove && isVelocityZero) {
            this.stuckTimer += dt;
            if (this.stuckTimer > 3.0) {
                this.isStuck = true;
            }
        } else {
            if (!this.autonomousMode) {
                this.stuckTimer = 0;
            }
            this.isStuck = false;
        }

        // ── Collision Feedback ──
        this.lastCollision = null;
        if (this.collisionSystem) {
            const col = this.collisionSystem.checkCollision(this.car.mesh.position);
            if (col.collided) {
                const oldPos = this.car.mesh.position.clone();
                this.car.mesh.position.addScaledVector(col.normal, col.depth);
                
                let reason = "Standard barrier collision resolution.";
                if (col.type === 'pit_lane_limit') {
                    reason = `Legacy pit lane limits enforced (Z: [-55, 55] expects X: [10.0, 13.7]). Vehicle was at X: ${oldPos.x.toFixed(2)}, triggering push-back of ${col.depth.toFixed(2)}m.`;
                }
                
                console.warn(`[Physics Correction]
  - Executed by: CollisionSystem.checkCollision()
  - Type: ${col.type}
  - Reason: ${reason}
  - Position Before: [${oldPos.x.toFixed(2)}, ${oldPos.y.toFixed(2)}, ${oldPos.z.toFixed(2)}]
  - Position After:  [${this.car.mesh.position.x.toFixed(2)}, ${this.car.mesh.position.y.toFixed(2)}, ${this.car.mesh.position.z.toFixed(2)}]`);

                const heading = this.moveDir.clone();
                const normal = col.normal;
                const cosTheta = -heading.dot(normal);

                let intensity = 'scrape';
                if (cosTheta > 0.65) {
                    intensity = 'hard';
                    this.speed *= 0.03;
                    this.moveDir.reflect(normal).multiplyScalar(0.08);
                } else if (cosTheta > 0.22) {
                    intensity = 'medium';
                    this.speed *= 0.35;
                    this.moveDir.reflect(normal).multiplyScalar(0.25);
                } else {
                    intensity = 'scrape';
                    this.speed *= 0.92;
                    const perp = normal.clone().multiplyScalar(this.moveDir.dot(normal));
                    this.moveDir.sub(perp).normalize();
                }

                this.lastCollision = {
                    point: this.car.mesh.position.clone(),
                    normal: col.normal.clone(),
                    intensity: intensity,
                    cosTheta: cosTheta
                };
            }
        }
    }

    // Reposition vehicle onto the nearest track centerline facing forward
    resetToTrack(toSpawn = false) {
        console.log(`[VehiclePhysics] Resetting vehicle. toSpawn=${toSpawn}, spawnPositionSet=${!!this.spawnPosition}`);
        if (toSpawn && this.spawnPosition) {
            this.car.mesh.position.copy(this.spawnPosition);
            const rotY = this.spawnRotationY || 0;
            this.car.mesh.rotation.set(0, rotY, 0);
            this.speed = 0;
            this.rpm = 800;
            this.gear = 'N';
            this.moveDir = new THREE.Vector3(-Math.sin(rotY), 0, -Math.cos(rotY)).normalize();
            this.stuckTimer = 0;
            this.isStuck = false;
            return;
        }

        if (!this.collisionSystem) return;
        const carPos = this.car.mesh.position;
        
        let closestSample = null;
        let minDistSq = Infinity;
        const sampleCount = this.collisionSystem.sampleCount;
        const samples = this.collisionSystem.samples;

        for (let i = 0; i < sampleCount; i++) {
            const s = samples[i];
            const dx = carPos.x - s.pos.x;
            const dz = carPos.z - s.pos.z;
            const distSq = dx * dx + dz * dz;
            if (distSq < minDistSq) {
                minDistSq = distSq;
                closestSample = s;
            }
        }

        let bestT = closestSample.t;
        let bestDistSq = minDistSq;
        const windowSize = 0.02;
        const steps = 15;
        for (let i = -steps; i <= steps; i++) {
            const t = (bestT + (i / steps) * windowSize + 1.0) % 1.0;
            const p = this.collisionSystem.curve.getPoint(t);
            const dx = carPos.x - p.x;
            const dz = carPos.z - p.z;
            const distSq = dx * dx + dz * dz;
            if (distSq < bestDistSq) {
                bestDistSq = distSq;
                bestT = t;
            }
        }

        const P = this.collisionSystem.curve.getPoint(bestT);
        const tangent = this.collisionSystem.curve.getTangent(bestT);
        tangent.y = 0;
        tangent.normalize();

        // Position car at centerline point P (slightly offset vertically to avoid floor clip)
        this.car.mesh.position.set(P.x, P.y + 0.15, P.z);

        // Orient car to face forward along the tangent vector (-Z when ry=0)
        const ry = Math.atan2(-tangent.x, -tangent.z);
        this.car.mesh.rotation.set(0, ry, 0);

        // Reset speed and states
        this.speed = 0;
        this.rpm = 800;
        this.gear = 'N';
        this.moveDir = tangent.clone().negate(); // negative tangent is forward direction
        this.stuckTimer = 0;
        this.isStuck = false;
    }

    getClosestSplinePoint(position) {
        if (!this.collisionSystem || !this.collisionSystem.curve) {
            return new THREE.Vector3(position.x, 0.1, position.z);
        }
        
        let closestSample = null;
        let minDistSq = Infinity;
        const sampleCount = this.collisionSystem.sampleCount;
        const samples = this.collisionSystem.samples;

        for (let i = 0; i < sampleCount; i++) {
            const s = samples[i];
            const dx = position.x - s.pos.x;
            const dz = position.z - s.pos.z;
            const distSq = dx * dx + dz * dz;
            if (distSq < minDistSq) {
                minDistSq = distSq;
                closestSample = s;
            }
        }

        if (!closestSample) {
            return new THREE.Vector3(position.x, 0.1, position.z);
        }

        let bestT = closestSample.t;
        let bestDistSq = minDistSq;
        const windowSize = 0.02;
        const steps = 15;
        for (let i = -steps; i <= steps; i++) {
            const t = (bestT + (i / steps) * windowSize + 1.0) % 1.0;
            const p = this.collisionSystem.curve.getPoint(t);
            const dx = position.x - p.x;
            const dz = position.z - p.z;
            const distSq = dx * dx + dz * dz;
            if (distSq < bestDistSq) {
                bestDistSq = distSq;
                bestT = t;
            }
        }

        return this.collisionSystem.curve.getPoint(bestT);
    }

    getMengerRadius(p0, p1, p2) {
        const a = p0.distanceTo(p1);
        const b = p1.distanceTo(p2);
        const c = p2.distanceTo(p0);
        
        const s = (a + b + c) * 0.5;
        const areaSq = s * (s - a) * (s - b) * (s - c);
        if (areaSq <= 0.0001) return Infinity;
        const area = Math.sqrt(areaSq);
        
        const K = (4.0 * area) / (a * b * c + 1e-6);
        if (K <= 0.0001) return Infinity;
        return 1.0 / K;
    }

    generateWaypoints() {
        this.waypoints = [];
        const curve = this.collisionSystem.curve;
        const numWaypoints = 800;
        // getSpacedPoints returns points in increasing t.
        // Reversing the array aligns index progression with the vehicle's racing direction (decreasing t).
        const pts = curve.getSpacedPoints(numWaypoints).reverse();
        for (let i = 0; i < pts.length; i++) {
            this.waypoints.push({
                index: i,
                pos: pts[i]
            });
        }
        this.targetWaypointIndex = 0;
        console.log(`[VehiclePhysics] Generated ${this.waypoints.length} equidistant waypoints for autopilot.`);
    }

    getClosestWaypointIndex() {
        if (!this.waypoints || this.waypoints.length === 0) return 0;
        let closestIdx = 0;
        let minDistSq = Infinity;
        const carPos = this.car.mesh.position;
        for (let i = 0; i < this.waypoints.length; i++) {
            const dx = carPos.x - this.waypoints[i].pos.x;
            const dz = carPos.z - this.waypoints[i].pos.z;
            const distSq = dx * dx + dz * dz;
            if (distSq < minDistSq) {
                minDistSq = distSq;
                closestIdx = i;
            }
        }
        return closestIdx;
    }

    updateAutopilot(dt) {
        if (!this.collisionSystem || !this.collisionSystem.curve) {
            this.throttle = 0;
            this.brake = 0;
            this.steering = 0;
            return;
        }

        // Initialize waypoints if they do not exist or curve changed
        if (!this.waypoints || this.lastCurve !== this.collisionSystem.curve) {
            this.lastCurve = this.collisionSystem.curve;
            this.generateWaypoints();
            this.targetWaypointIndex = this.getClosestWaypointIndex();
        }

        // --- 0. Lap completion check (Meta Alcanzada) ---
        const closestIdx = this.getClosestWaypointIndex();
        const progress = closestIdx / this.waypoints.length;
        const crossedFinishLine = progress > 0.85 && closestIdx < 4;
        if (crossedFinishLine || this.distanceTraveled >= this.trackLength) {
            this.autopilotState = 'META_ALCANZADA';
        }

        if (this.autopilotState === 'META_ALCANZADA') {
            if (typeof this.metaDecelSpeed === 'undefined') {
                this.metaDecelSpeed = this.speed;
            }
            // Decelerate smoothly at 7.5 m/s^2
            this.metaDecelSpeed = Math.max(0.0, this.metaDecelSpeed - dt * 7.5);
            this.targetSpeed = this.metaDecelSpeed;
            this.autoSteer = 0; 

            // Proportional pedal commands for smooth deceleration
            const speedError = this.targetSpeed - this.speed;
            let throttleTarget = 0;
            let brakeTarget = 0;
            if (speedError > 0.8) {
                throttleTarget = Math.min(100.0, speedError * 20.0);
                brakeTarget = 0;
            } else if (speedError < -3.2) {
                throttleTarget = 0;
                brakeTarget = Math.min(100.0, -speedError * 18.0);
            } else {
                throttleTarget = 0;
                brakeTarget = 0;
            }

            if (typeof this.autoThrottle === 'undefined') this.autoThrottle = 0;
            if (typeof this.autoBrake === 'undefined') this.autoBrake = 0;
            this.autoThrottle += (throttleTarget - this.autoThrottle) * dt * 4.0;
            this.autoBrake += (brakeTarget - this.autoBrake) * dt * 4.0;

            this.throttle = Math.max(0, Math.min(100, this.autoThrottle));
            this.brake = Math.max(0, Math.min(100, this.autoBrake));
            this.steering = 0;

            if (this.speed <= 0.05) {
                this.throttle = 0;
                this.brake = 0;
                this.speed = 0;
                this.gear = 'N';
            }

            if (typeof this.lastReasoningTime === 'undefined') this.lastReasoningTime = 0;
            const now = Date.now();
            if (now - this.lastReasoningTime > 180 || !this.reasoningData.reasoning) {
                this.lastReasoningTime = now;
                this.reasoningData = {
                    timestamp: new Date().toLocaleTimeString(),
                    mode: "META_ALCANZADA",
                    latency: Math.floor(20 + Math.random() * 5),
                    targetSpeed: 0,
                    curvature: 0,
                    lateralError: 0,
                    reasoning: "META ALCANZADA: Vuelta completada con éxito. Desacelerando el monoplaza de forma progresiva hasta detenerse completamente.",
                    surface: this.currentSurface ? this.currentSurface.toUpperCase() : "ROAD"
                };
            }
            return;
        }

        // --- 1. Line Tracking & Error evaluation ---
        const P = this.waypoints[closestIdx].pos;
        const lateralError = this.car.mesh.position.distanceTo(P);

        // Stuck detection under throttle (Recovery Manager)
        const speedKmh = this.speed * 3.6;
        const isStuckUnderThrottle = speedKmh < 3.0 && this.throttle > 15;
        
        if (this.autopilotState !== 'RECUPERACION') {
            if (isStuckUnderThrottle) {
                this.stuckTimer += dt;
                if (this.stuckTimer > 2.0) {
                    this.autopilotState = 'RECUPERACION';
                    this.autoRecoveryMode = true;
                    this.autoRecoveryTimer = 1.0; // Reverse for 1.0 second
                    
                    // Determine steer direction to swing nose away from the wall
                    const localP = P.clone();
                    this.car.mesh.worldToLocal(localP);
                    this.recoverySteer = localP.x > 0 ? -0.65 : 0.65;
                }
            } else {
                this.stuckTimer = 0;
            }
        }

        // Lost line detection (resets vehicle to centerline if off-road for 5.0 seconds)
        const isOffTrack = this.currentSurface === 'grass' || this.currentSurface === 'sand';
        if (lateralError > 6.0 || isOffTrack) {
            this.lostLineTimer += dt;
            if (this.lostLineTimer > 5.0 && this.autopilotState !== 'RECUPERACION') {
                this.lostLineTimer = 0;
                this.stuckTimer = 0;
                this.resetToTrack(false); 
                this.autopilotState = 'BUSCAR_LINEA';
            }
        } else {
            this.lostLineTimer = Math.max(0, this.lostLineTimer - dt * 2.0);
        }

        // --- 2. State Actions & Transitions ---

        // RECUPERACION STATE (Recovery Manager)
        if (this.autopilotState === 'RECUPERACION') {
            this.autoRecoveryTimer -= dt;
            if (this.autoRecoveryTimer <= 0) {
                this.autopilotState = 'BUSCAR_LINEA';
                this.autoRecoveryMode = false;
                this.gear = 'N';
                this.stuckTimer = 0;
                
                const closestIdxVal = this.getClosestWaypointIndex();
                this.targetWaypointIndex = (closestIdxVal + 6) % this.waypoints.length;
            } else {
                this.gear = 'R';
                this.throttle = 0;
                this.brake = 100; // full reverse power in reverse mode
                this.steering = this.recoverySteer;
                this.targetSpeed = this.maxReverseSpeed;
                
                if (typeof this.lastReasoningTime === 'undefined') this.lastReasoningTime = 0;
                const now = Date.now();
                if (now - this.lastReasoningTime > 180 || !this.reasoningData.reasoning) {
                    this.lastReasoningTime = now;
                    this.reasoningData = {
                        timestamp: new Date().toLocaleTimeString(),
                        mode: "RECUPERACION",
                        latency: Math.floor(30 + Math.random() * 5),
                        targetSpeed: Math.round(this.maxReverseSpeed * 3.6),
                        curvature: 0,
                        lateralError: parseFloat(lateralError.toFixed(2)),
                        reasoning: "RECUPERACIÓN: Vehículo atascado. Marcha atrás activa (1s) y girando volante para alejarse del muro.",
                        surface: this.currentSurface ? this.currentSurface.toUpperCase() : "ROAD"
                    };
                }
                return;
            }
        }

        // BUSCAR_LINEA STATE
        if (this.autopilotState === 'BUSCAR_LINEA') {
            this.targetWaypointIndex = (closestIdx + 8) % this.waypoints.length;
            
            const targetPt = this.waypoints[this.targetWaypointIndex].pos;
            const L = 3.5; // Wheelbase
            const localP = targetPt.clone();
            this.car.mesh.worldToLocal(localP);
            const alpha = Math.atan2(-localP.x, -localP.z);
            const lookaheadDist = 8.0 + this.speed * 0.45;
            const steerObjetivo = Math.atan2(2 * L * Math.sin(alpha), lookaheadDist);
            
            const maxSteerLimit = 0.70;
            const clampedSteer = Math.max(-maxSteerLimit, Math.min(maxSteerLimit, steerObjetivo));
            
            if (typeof this.autoSteer === 'undefined') this.autoSteer = 0;
            this.autoSteer += (clampedSteer - this.autoSteer) * dt * 8.0;
            this.steering = this.autoSteer;

            this.throttle = 35.0; // Crawl throttle
            this.brake = 0;
            this.targetSpeed = 15.0; // Moderate crawl speed

            if (lateralError < 1.2) {
                this.autopilotState = 'SEGUIR_LINEA';
            }

            if (typeof this.lastReasoningTime === 'undefined') this.lastReasoningTime = 0;
            const now = Date.now();
            if (now - this.lastReasoningTime > 180 || !this.reasoningData.reasoning) {
                this.lastReasoningTime = now;
                this.reasoningData = {
                    timestamp: new Date().toLocaleTimeString(),
                    mode: "BUSCAR_LINEA",
                    latency: Math.floor(38 + Math.random() * 8),
                    targetSpeed: 54, // 15 m/s
                    curvature: 0,
                    lateralError: parseFloat(lateralError.toFixed(2)),
                    reasoning: `BUSCAR LÍNEA IDEAL: Centrando y orientando el vehículo en el eje de pista. Desviación: ${lateralError.toFixed(2)}m.`,
                    surface: this.currentSurface ? this.currentSurface.toUpperCase() : "ROAD"
                };
            }
            return;
        }

        // SEGUIR_LINEA & APROXIMACION_CURVA STATES

        // 5. Curvature and Radius Assessment (Moved up to use in steering lookahead scaling)
        const p0_curr = this.waypoints[closestIdx].pos;
        const p1_curr = this.waypoints[(closestIdx + 4) % this.waypoints.length].pos;
        const p2_curr = this.waypoints[(closestIdx + 8) % this.waypoints.length].pos;
        const currentRadius = this.getMengerRadius(p0_curr, p1_curr, p2_curr);

        // Scan ahead from current position (offset 0) to 38 waypoints ahead to identify current and upcoming curves
        let minRadius = Infinity;
        const startOffset = 0;
        const endOffset = 38;
        for (let offset = startOffset; offset <= endOffset; offset++) {
            const idx0 = (closestIdx + offset) % this.waypoints.length;
            const idx1 = (closestIdx + offset + 4) % this.waypoints.length;
            const idx2 = (closestIdx + offset + 8) % this.waypoints.length;
            
            const p0 = this.waypoints[idx0].pos;
            const p1 = this.waypoints[idx1].pos;
            const p2 = this.waypoints[idx2].pos;
            
            const radius = this.getMengerRadius(p0, p1, p2);
            if (radius < minRadius) {
                minRadius = radius;
            }
        }

        // 3. Reset targetWaypointIndex to closestIdx to prevent desynchronization, then search forward
        this.targetWaypointIndex = closestIdx;
        let lookaheadDist = 8.0 + this.speed * 0.45;
        
        // Dynamically reduce lookahead distance in corners to follow the centerline more aggressively
        if (minRadius < 150.0) {
            lookaheadDist = Math.max(5.5, lookaheadDist * (minRadius / 150.0));
        }

        let targetPt = this.waypoints[this.targetWaypointIndex].pos;
        let dist = this.car.mesh.position.distanceTo(targetPt);
        let safetyCount = 0;
        
        while (dist < lookaheadDist && safetyCount < 100) {
            this.targetWaypointIndex = (this.targetWaypointIndex + 1) % this.waypoints.length;
            targetPt = this.waypoints[this.targetWaypointIndex].pos;
            dist = this.car.mesh.position.distanceTo(targetPt);
            safetyCount++;
        }

        // 4. Pure Pursuit Steering Angle Calculation
        const L = 3.5; // Wheelbase
        const localTarget = targetPt.clone();
        this.car.mesh.worldToLocal(localTarget);
        const alpha = Math.atan2(-localTarget.x, -localTarget.z);
        const steerObjetivo = Math.atan2(2 * L * Math.sin(alpha), lookaheadDist);
        
        // Limit the maximum steering angle to prevent zigzag
        const maxSteerLimit = 0.70;
        const clampedSteer = Math.max(-maxSteerLimit, Math.min(maxSteerLimit, steerObjetivo));

        // Apply temporal interpolation (lerp) using factor 8.0
        if (typeof this.autoSteer === 'undefined') this.autoSteer = 0;
        this.autoSteer += (clampedSteer - this.autoSteer) * dt * 8.0;
        this.steering = this.autoSteer;

        // State Transition: SEGUIR_LINEA <=> APROXIMACION_CURVA
        if (this.autopilotState === 'SEGUIR_LINEA' && minRadius < 85.0) {
            this.autopilotState = 'APROXIMACION_CURVA';
        } else if (this.autopilotState === 'APROXIMACION_CURVA' && minRadius > 105.0) {
            this.autopilotState = 'SEGUIR_LINEA';
        }

        // Target Speed Computation based on upcoming curvature radius
        let targetSpeed = this.maxSpeed;
        if (minRadius < 150.0) {
            // entry speed: safe physical speed based on centripetal acceleration limits (factor 0.90)
            const safeSpeed = 0.90 * Math.sqrt(minRadius * 9.81);
            targetSpeed = Math.max(15.0, Math.min(this.maxSpeed, safeSpeed));
        }

        // Surface limits
        if (this.currentSurface === 'grass') {
            targetSpeed = Math.min(targetSpeed, 18.0);
        } else if (this.currentSurface === 'sand') {
            targetSpeed = Math.min(targetSpeed, 9.0);
        }

        if (lateralError > 1.8) {
            targetSpeed = Math.min(targetSpeed, 18.0);
        }

        this.targetSpeed = targetSpeed;

        // Proportional pedal commands for smooth throttle and braking
        const isApproachingCurve = minRadius < currentRadius * 0.95;
        const speedError = targetSpeed - this.speed;
        let throttleTarget = 0;
        let brakeTarget = 0;

        if (speedError > 0.0) {
            throttleTarget = Math.min(100.0, speedError * 20.0 + 15.0);
            brakeTarget = 0;
        } else {
            throttleTarget = 0;
            if (isApproachingCurve || speedError < -5.0) {
                brakeTarget = Math.min(100.0, -speedError * 18.0);
            } else {
                brakeTarget = 0; // Coast
            }
        }

        if (typeof this.autoThrottle === 'undefined') this.autoThrottle = 0;
        if (typeof this.autoBrake === 'undefined') this.autoBrake = 0;
        
        this.autoThrottle += (throttleTarget - this.autoThrottle) * dt * 4.0;
        this.autoBrake += (brakeTarget - this.autoBrake) * dt * 4.0;

        this.throttle = Math.max(0, Math.min(100, this.autoThrottle));
        this.brake = Math.max(0, Math.min(100, this.autoBrake));

        // Generate reasoning logs
        if (typeof this.lastReasoningTime === 'undefined') this.lastReasoningTime = 0;
        const now = Date.now();
        if (now - this.lastReasoningTime > 180 || !this.reasoningData.reasoning) {
            this.lastReasoningTime = now;
            let reasoningStr = "";
            const targetKmh = targetSpeed * 3.6;

            if (this.autopilotState === 'APROXIMACION_CURVA') {
                if (isApproachingCurve) {
                    reasoningStr = `ANTICIPACIÓN A CURVA: Curva de radio ${Math.round(minRadius)}m a 30m. Aplicando frenado en recta para entrar a ${Math.round(targetKmh)} km/h.`;
                } else {
                    reasoningStr = `DENTRO DE LA CURVA: Radio actual de ${Math.round(currentRadius)}m. Evitando frenar dentro de la curva para mantener estabilidad del chasis.`;
                }
            } else {
                reasoningStr = `SEGUIR LÍNEA IDEAL: Tramo de recta despejado. Adherencia óptima. Acelerando a fondo para mantener velocidad de crucero en ${Math.round(targetKmh)} km/h.`;
            }

            if (this.currentSurface === 'grass' || this.currentSurface === 'sand') {
                reasoningStr = `PÉRDIDA DE TRACCIÓN: Neumáticos sobre ${this.currentSurface === 'grass' ? 'CÉSPED' : 'ARENA'}. Reduciendo velocidad objetivo a ${Math.round(targetKmh)} km/h para recuperar control.`;
            }

            const displayCurvature = minRadius === Infinity ? 0 : parseFloat((1.0 / minRadius).toFixed(4));

            this.reasoningData = {
                timestamp: new Date().toLocaleTimeString(),
                mode: this.autopilotState,
                latency: Math.floor(38 + Math.random() * 8),
                targetSpeed: Math.round(targetKmh),
                curvature: displayCurvature,
                lateralError: parseFloat(lateralError.toFixed(2)),
                reasoning: reasoningStr,
                surface: this.currentSurface ? this.currentSurface.toUpperCase() : "ROAD"
            };
        }
    }

    // Returns lap progress information based on total track length.
    // totalLen – length of the circuit (meters)
    // Returns: { currentLap, totalLaps, progress } where progress is fraction of current lap (0‑1).
    getLapInfo(totalLen) {
        const closestIdx = this.getClosestWaypointIndex();
        const wpCount = (this.waypoints && this.waypoints.length > 0) ? this.waypoints.length : 800;
        
        // Progress based on spline or waypoints
        const progress = closestIdx / wpCount;
        
        // Expose parameters
        this.progressPercent = Math.round(progress * 100);
        this.currentWaypoint = closestIdx;
        this.distanceRemaining = Math.max(0, totalLen * (1.0 - progress));
        
        const totalDist = this.distanceTraveled;
        const currentLap = Math.floor(totalDist / totalLen) + 1;
        
        return { currentLap, totalLaps: this.totalLaps, progress };
    }
}
