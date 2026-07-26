// src/physics/CollisionSystem.js
import * as THREE from 'three';

/**
 * CollisionSystem – handles 2D (XZ plane) collision detection and resolution
 * for the vehicle against barriers, the pit wall, and trees.
 */
export class CollisionSystem {
    /**
     * @param {THREE.CatmullRomCurve3} trackCurve
     */
    constructor(trackCurve) {
        this.curve = trackCurve;
        this.inPitLane = false;

        // Pre-sample points along the curve for fast closest-point lookup
        this.sampleCount = 250;
        this.samples = [];
        for (let i = 0; i < this.sampleCount; i++) {
            const t = i / this.sampleCount;
            this.samples.push({
                t: t,
                pos: this.curve.getPoint(t)
            });
        }

        // Tree positions from Environment.js for circle-based collisions
        this.trees = [
            [-45, 50], [-50, 20], [-48, -10], [-45, -40],
            [70, -125], [80, -105],
            [45, -85], [55, -118], [40, -145],
            [115, -170], [160, -170], [200, -170],
            [265, -135], [270, -100], [265, -70],
            [230, -25], [200, 5],
            [160, 20], [120, 22], [80, 22],
        ].map(([x, z]) => new THREE.Vector3(x, 0, z));
    }

    updateCurve(newCurve) {
        this.curve = newCurve;
        this.trees = []; // Clear trees as we hide/remove procedural assets
        this.samples = [];
        for (let i = 0; i < this.sampleCount; i++) {
            const t = i / this.sampleCount;
            this.samples.push({
                t: t,
                pos: this.curve.getPoint(t)
            });
        }
    }

    /**
     * Checks if the car is colliding with any obstacle.
     * @param {THREE.Vector3} carPos
     * @returns {{collided: boolean, normal?: THREE.Vector3, depth?: number, type?: string}}
     */
    checkCollision(carPos) {
        // 1. Check tree collisions
        for (const tree of this.trees) {
            const dx = carPos.x - tree.x;
            const dz = carPos.z - tree.z;
            const dist = Math.sqrt(dx * dx + dz * dz);
            const limit = 2.2; // tree radius + car half-width
            if (dist < limit) {
                const normal = new THREE.Vector3(dx, 0, dz).normalize();
                return {
                    collided: true,
                    normal: normal,
                    depth: limit - dist,
                    type: 'tree'
                };
            }
        }

        // 2. Pit lane collision logic (disabled for the new track as it has no native pit lane system yet)
        this.inPitLane = false;

        // 3. Main track spline-based collision
        // Disabled for the new Racetrack.glb circuit to allow free driving on the road mesh
        return { collided: false };

        let closestSample = null;
        let minDistSq = Infinity;
        for (let i = 0; i < this.sampleCount; i++) {
            const s = this.samples[i];
            const dx = carPos.x - s.pos.x;
            const dz = carPos.z - s.pos.z;
            const distSq = dx * dx + dz * dz;
            if (distSq < minDistSq) {
                minDistSq = distSq;
                closestSample = s;
            }
        }

        // Refine closest parameter t locally
        let bestT = closestSample.t;
        let bestDistSq = minDistSq;
        const windowSize = 0.015;
        const steps = 8;
        for (let i = -steps; i <= steps; i++) {
            const t = (bestT + (i / steps) * windowSize + 1.0) % 1.0;
            const p = this.curve.getPoint(t);
            const dx = carPos.x - p.x;
            const dz = carPos.z - p.z;
            const distSq = dx * dx + dz * dz;
            if (distSq < bestDistSq) {
                bestDistSq = distSq;
                bestT = t;
            }
        }

        const P = this.curve.getPoint(bestT);
        const tangent = this.curve.getTangent(bestT);
        tangent.y = 0;
        tangent.normalize();

        // Vector from spline point P to car position
        const V = new THREE.Vector3(carPos.x - P.x, 0, carPos.z - P.z);

        // Left normal: (-tangent.z, 0, tangent.x)
        const L = new THREE.Vector3(-tangent.z, 0, tangent.x);

        // Project V onto L to get lateral offset from centerline
        const lateralOffset = V.dot(L);

        // Track limits: wall face is at 8.25m. With car half-width 1.2m and buffer, limit is 7.0m.
        const limit = 7.0;

        if (lateralOffset > limit) {
            // Collision with left barrier
            return {
                collided: true,
                normal: L.clone().negate(), // normal points away from the wall (inwards)
                depth: lateralOffset - limit,
                type: 'wall'
            };
        } else if (lateralOffset < -limit) {
            // Collision with right barrier
            return {
                collided: true,
                normal: L.clone(), // normal points away from the wall (inwards)
                depth: -lateralOffset - limit,
                type: 'wall'
            };
        }

        return { collided: false };
    }
}
