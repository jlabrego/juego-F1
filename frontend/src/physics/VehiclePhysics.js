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
        const accel     = this.keys.w || this.keys.ArrowUp;
        const braking   = this.keys.s || this.keys.ArrowDown;
        const turnLeft  = this.keys.a || this.keys.ArrowLeft;
        const turnRight = this.keys.d || this.keys.ArrowRight;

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

                // Throttled debug logs
                if (typeof this.debugLogCount === 'undefined') this.debugLogCount = 0;
                this.debugLogCount++;
                if (this.debugLogCount % 60 === 0) {
                    let segmentInfo = "N/A";
                    if (this.collisionSystem && this.collisionSystem.samples) {
                        let minDist = Infinity;
                        let bestIdx = -1;
                        for (let i = 0; i < this.collisionSystem.samples.length; i++) {
                            const dist = this.car.mesh.position.distanceTo(this.collisionSystem.samples[i].pos);
                            if (dist < minDist) {
                                minDist = dist;
                                bestIdx = i;
                            }
                        }
                        if (bestIdx !== -1) {
                            segmentInfo = `Sample #${bestIdx} (t: ${this.collisionSystem.samples[bestIdx].t.toFixed(3)})`;
                        }
                    }
                    console.log(`[Raycast Debug] Hit Mesh: "${bestObj.name}", Hit Point: [${this.car.mesh.position.x.toFixed(2)}, ${bestY.toFixed(2)}, ${this.car.mesh.position.z.toFixed(2)}], Dist: ${bestDist.toFixed(2)}m, Segment: ${segmentInfo}`);
                }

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
            this.resetToTrack();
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

        // ── Gear & Speed State Machine ──
        if (this.gear === 'R') {
            this.throttle = 0;
            this.brake    = braking ? 100 : 0;

            if (braking) {
                // Accelerate backwards (speed increases)
                this.speed += this.reverseAcceleration * accelModifier * dt;
                this.speed = Math.min(this.speed, this.maxReverseSpeed * maxSpeedModifier);
            } else if (accel) {
                // Forward input acts as a brake when reversing
                this.speed -= this.brakingForce * dt;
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
            this.throttle = accel ? 100 : 0;
            this.brake    = braking ? 100 : 0;

            if (this.speed <= 0.15 && braking) {
                // Engage reverse if holding down brake when stopped
                this.gear = 'R';
                this.speed = 0;
            } else {
                // Standard forward physics
                if (accel)   this.speed += this.acceleration * accelModifier * dt;
                if (braking) this.speed -= this.brakingForce * dt;

                // Drag (air resistance increases with speed²)
                this.speed -= this.drag * dragModifier * this.speed * this.speed * dt * 0.05;
                // Linear drag floor
                if (!accel && !braking) this.speed -= 3 * dt;

                this.speed = Math.max(0, Math.min(this.speed, this.maxSpeed * maxSpeedModifier));
            }
        }

        // ── Steering (Inverted in Reverse) ──
        const steeringInput = turnLeft ? 1 : (turnRight ? -1 : 0);
        this.steering = steeringInput;

        if (this.speed > 0.5) {
            // Turn capability decreases exponentially at high speed (understeer)
            const speedRatio = this.speed / this.maxSpeed;
            const turnRatio  = this.steeringSensitivity * Math.exp(-speedRatio * 1.55);
            
            // Invert steering rotation direction when reversing to feel natural
            const dirSign = (this.gear === 'R') ? -1 : 1;
            this.car.mesh.rotation.y += turnRatio * steeringInput * dirSign;
        }

        // ── RPM & Gears ──
        if (this.gear === 'R') {
            // Reverse gear RPM simulation
            this.rpm = 1000 + (this.speed / this.maxReverseSpeed) * 4500;
        } else if (this.speed === 0) {
            this.gear = 'N';
            this.rpm  = accel ? 6000 + Math.random() * 1000 : 800;
        } else {
            this.gear = Math.max(1, Math.ceil((this.speed / this.maxSpeed) * 8));
            const speedInGear = this.speed % (this.maxSpeed / 8);
            this.rpm = 2000 + (speedInGear / (this.maxSpeed / 8)) * 10000;
        }

        // ── Movement & Drift (Lateral Slip) ──
        const ry = this.car.mesh.rotation.y;
        let targetDir = new THREE.Vector3(-Math.sin(ry), 0, -Math.cos(ry));
        if (this.gear === 'R') {
            targetDir.negate(); // Move backwards
        }

        if (!this.moveDir) {
            this.moveDir = targetDir.clone();
        }

        // Grip decreases at high speed to allow lateral drift (understeer)
        const speedRatio = this.speed / this.maxSpeed;
        const grip = Math.max(0.08, (1.0 - speedRatio * 0.75) * gripModifier);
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

            const ry = this.car.mesh.rotation.y;

            // Resolve up to 3 iterations for multi-contact stability (corners, angles)
            for (let iter = 0; iter < 3; iter++) {
                let deepestCollision = null;

                for (const sphere of spheres) {
                    const sphereOffset = new THREE.Vector3(0, 0, sphere.offsetZ).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry);
                    const sphereWorldPos = predictedPos.clone().add(sphereOffset);

                    const sphereBox = new THREE.Box3().setFromCenterAndSize(
                        sphereWorldPos,
                        new THREE.Vector3(sphere.radius * 2, sphere.radius * 2, sphere.radius * 2)
                    );

                    for (const tri of this.wallTriangles) {
                        if (tri.box.intersectsBox(sphereBox)) {
                            const tempPt = new THREE.Vector3();
                            getClosestPointOnTriangle(sphereWorldPos, tri.a, tri.b, tri.c, tempPt);

                            // Horizontal checks on XZ plane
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
                    // Push predictedPos back along normal to resolve overlap
                    predictedPos.addScaledVector(deepestCollision.normal, deepestCollision.depth);
                    collNormal = deepestCollision.normal;
                    collDepth = deepestCollision.depth;
                } else {
                    break;
                }
            }
        }

        // Apply sliding deflection and impact-based speed loss
        if (collNormal) {
            const vInto = velocity.dot(collNormal);
            if (vInto < 0) {
                // Remove component pointing into the wall normal to allow sliding
                const vSlide = new THREE.Vector3().subVectors(velocity, collNormal.clone().multiplyScalar(vInto));
                
                // Reduce speed proportional to angle/intensity of impact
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

        // Commit final corrected position
        this.car.mesh.position.copy(predictedPos);

        // Align car height to road surface using raycasting or spline fallback
        if (groundedY !== null) {
            this.car.mesh.position.y = groundedY + 0.15;
        } else {
            this.car.mesh.position.y = roadP.y + 0.15;
        }
        
        // Lap progress tracking
        const distDelta = (this.gear === 'R') ? -this.speed * dt : this.speed * dt;
        this.distanceTraveled = Math.max(0.0, this.distanceTraveled + distDelta);

        // ── Stuck Detection ──
        const tryingToMove = accel || braking;
        const isVelocityZero = this.speed < 0.15;
        if (tryingToMove && isVelocityZero) {
            this.stuckTimer += dt;
            if (this.stuckTimer > 3.0) {
                this.isStuck = true;
            }
        } else {
            this.stuckTimer = 0;
            this.isStuck = false;
        }

        // ── Collision Detection & Resolution ──────────────────
        this.lastCollision = null;
        if (this.collisionSystem) {
            const col = this.collisionSystem.checkCollision(this.car.mesh.position);
            if (col.collided) {
                const oldPos = this.car.mesh.position.clone();
                // Resolve penetration immediately by pushing the car away from the wall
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

                // Compute normal vs heading alignment
                const heading = this.moveDir.clone();
                const normal = col.normal;
                const cosTheta = -heading.dot(normal); // positive if moving into wall

                let intensity = 'scrape';
                if (cosTheta > 0.65) {
                    intensity = 'hard';
                    this.speed *= 0.03; // stop almost completely
                    // Reflected bounce vector
                    this.moveDir.reflect(normal).multiplyScalar(0.08);
                } else if (cosTheta > 0.22) {
                    intensity = 'medium';
                    this.speed *= 0.35; // significant speed drop
                    // Partial bounce
                    this.moveDir.reflect(normal).multiplyScalar(0.25);
                } else {
                    intensity = 'scrape';
                    this.speed *= 0.92; // friction scraping
                    // Slide along normal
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
    resetToTrack() {
        if (this.spawnPosition) {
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

    // Returns lap progress information based on total track length.
    // totalLen – length of the circuit (meters)
    // Returns: { currentLap, totalLaps, progress } where progress is fraction of current lap (0‑1).
    getLapInfo(totalLen) {
        const totalDist = this.distanceTraveled;
        const currentLap = Math.floor(totalDist / totalLen) + 1;
        const lapDist = totalDist % totalLen;
        const progress = lapDist / totalLen;
        return { currentLap, totalLaps: this.totalLaps, progress };
    }
}
