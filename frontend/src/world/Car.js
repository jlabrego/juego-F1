import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * Procedural F1-inspired single-seater.
 * Car "forward" = -Z direction (nose toward -Z when rotation.y = 0).
 * Cockpit is at local Y≈0.85, Z≈-0.4
 * Chase offset is applied from behind (+Z local).
 */
export class Car {
    constructor(scene) {
        this.mesh = new THREE.Group();
        this.proceduralGroup = new THREE.Group();
        this.mesh.add(this.proceduralGroup);

        // ── Materials ─────────────────────────────────────────
        const body    = new THREE.MeshStandardMaterial({ color: 0xff1a1a, roughness: 0.25, metalness: 0.55 });
        const bodyDk  = new THREE.MeshStandardMaterial({ color: 0xcc0000, roughness: 0.3,  metalness: 0.5  });
        const carbon  = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.4,  metalness: 0.4  });
        const haloMat = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.3,  metalness: 0.85 });
        const tireMat = new THREE.MeshStandardMaterial({ color: 0x121212, roughness: 0.95              });
        const rimMat  = new THREE.MeshStandardMaterial({ color: 0x999999, roughness: 0.15, metalness: 0.95 });
        const white   = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4               });

        // ── Chassis / Monocoque ───────────────────────────────
        // Main body (wider in middle, tapers to nose)
        this._addBox(1.55, 0.28, 3.8, body, 0, 0.36, 0.2);

        // Belly / underfloor (slightly wider)
        this._addBox(1.65, 0.12, 4.0, carbon, 0, 0.18, 0.2);

        // Raised engine cover
        this._addBox(0.55, 0.35, 1.5, body, 0, 0.62, 0.9);

        // Airbox intake scoop
        const airbox = this._addBox(0.3, 0.25, 0.4, carbon, 0, 0.85, 0.3);
        airbox.hideInCockpit = true;

        // ── Sidepods ─────────────────────────────────────────
        for (const sx of [0.82, -0.82]) {
            // Main sidepod body
            this._addBox(0.38, 0.28, 2.2, body, sx, 0.26, 0.75);
            // Sidepod undercut (carbon)
            this._addBox(0.3, 0.12, 2.0, carbon, sx * 0.95, 0.1, 0.75);
        }

        // ── Cockpit ───────────────────────────────────────────
        const cockpitGeo = new THREE.BoxGeometry(0.62, 0.2, 0.95);
        const cockpit = new THREE.Mesh(cockpitGeo, carbon);
        cockpit.position.set(0, 0.52, -0.05);
        cockpit.hideInCockpit = true;
        this.proceduralGroup.add(cockpit);

        // Cockpit surround (a taller outline)
        const surround = this._addBox(0.72, 0.28, 1.0, bodyDk, 0, 0.46, -0.05);
        surround.hideInCockpit = true;

        // ── Halo ─────────────────────────────────────────────
        // Two side arms + bridge
        for (const sx of [0.25, -0.25]) {
            const arm = this._addBox(0.06, 0.45, 0.06, haloMat, sx, 0.87, 0.0);
            arm.hideInCockpit = true;
        }
        const bridge = this._addBox(0.06, 0.06, 0.55, haloMat, 0,    0.87, -0.35);
        bridge.hideInCockpit = true;
        
        // Front arch
        const haloArch = new THREE.Mesh(
            new THREE.TorusGeometry(0.28, 0.035, 8, 14, Math.PI),
            haloMat
        );
        haloArch.rotation.set(Math.PI / 2, 0, 0);
        haloArch.position.set(0, 0.87, -0.08);
        haloArch.hideInCockpit = true;
        this.proceduralGroup.add(haloArch);

        // ── Nose cone ─────────────────────────────────────────
        // Long tapered nose
        const noseGeo = new THREE.CylinderGeometry(0.06, 0.35, 1.4, 6);
        const nose = new THREE.Mesh(noseGeo, carbon);
        nose.rotation.z = Math.PI / 2;
        nose.position.set(0, 0.3, -2.75);
        this.proceduralGroup.add(nose);

        // ── Front Wing ────────────────────────────────────────
        // Main plane (low, wide)
        this._addBox(2.0, 0.045, 0.5, carbon, 0, 0.09, -3.4);
        // Upper flap 1
        this._addBox(1.85, 0.04, 0.28, body, 0, 0.14, -3.28);
        // Upper flap 2
        this._addBox(1.7,  0.04, 0.22, body, 0, 0.19, -3.17);
        // End plates
        for (const ex of [1.0, -1.0]) {
            this._addBox(0.055, 0.22, 0.55, carbon, ex, 0.13, -3.4);
        }

        // ── Rear Wing ─────────────────────────────────────────
        // Main plane
        this._addBox(1.55, 0.07, 0.42, body, 0, 1.05, 2.05);
        // DRS flap
        this._addBox(1.4,  0.05, 0.26, carbon, 0, 1.13, 1.92);
        // Rear wing end plates
        for (const ex of [0.78, -0.78]) {
            this._addBox(0.06, 0.42, 0.48, carbon, ex, 1.01, 2.05);
        }
        // Pylons
        for (const px of [0.22, -0.22]) {
            this._addBox(0.07, 0.55, 0.07, carbon, px, 0.77, 2.02);
        }

        // ── Rear diffuser ─────────────────────────────────────
        this._addBox(1.4, 0.25, 0.8, carbon, 0, 0.16, 1.8);

        // ── Wheels ────────────────────────────────────────────
        const wheelDefs = [
            { z: -2.0, x:  1.0, front: true  },
            { z: -2.0, x: -1.0, front: true  },
            { z:  1.5, x:  1.0, front: false },
            { z:  1.5, x: -1.0, front: false },
        ];

        this.wheels = [];
        wheelDefs.forEach(def => {
            const rFront = def.front;
            const tyreR  = rFront ? 0.30 : 0.34;
            const tyreW  = rFront ? 0.25 : 0.38;
            const rimR   = rFront ? 0.20 : 0.23;

            const wg = new THREE.Group();

            // Tyre
            const tyreMesh = new THREE.Mesh(new THREE.CylinderGeometry(tyreR, tyreR, tyreW, 24), tireMat);
            tyreMesh.rotation.z = Math.PI / 2;
            tyreMesh.castShadow = true;
            wg.add(tyreMesh);

            // Rim
            const rimMesh = new THREE.Mesh(new THREE.CylinderGeometry(rimR, rimR, tyreW + 0.02, 12), rimMat);
            rimMesh.rotation.z = Math.PI / 2;
            wg.add(rimMesh);

            // Hub logo (white circle on rim)
            const hubGeo = new THREE.CylinderGeometry(0.08, 0.08, tyreW + 0.04, 8);
            const hub = new THREE.Mesh(hubGeo, white);
            hub.rotation.z = Math.PI / 2;
            wg.add(hub);

            wg.position.set(def.x, tyreR, def.z);
            this.proceduralGroup.add(wg);
            this.wheels.push({ mesh: wg, front: def.front });
        });

        // ── Suspension arms ───────────────────────────────────
        wheelDefs.forEach(def => {
            // Upper arm
            const aLen = Math.abs(def.x) * 1.6;
            this._addBox(aLen, 0.04, 0.04, carbon, def.x * 0.55, 0.55, def.z);
            // Lower arm
            this._addBox(aLen, 0.04, 0.04, carbon, def.x * 0.55, 0.25, def.z);
        });

        // ── Camera targets ────────────────────────────────────
        this.cockpitTarget = new THREE.Object3D();
        this.cockpitTarget.position.set(0, 0.76, -0.78);
        this.mesh.add(this.cockpitTarget);

        // Chase camera anchor (behind the car = +Z in local)
        this.chaseAnchor = new THREE.Object3D();
        this.chaseAnchor.position.set(0, 1.4, 5.5);
        this.mesh.add(this.chaseAnchor);

        // ── Load 2024 Red Bull RB20 GLB ───────────────────────
        this.wheelLF = null;
        this.wheelRF = null;
        this.wheelRR = null;
        this.wheelLR = null;
        this.steerNode = null;

        const loader = new GLTFLoader();
        loader.load(
            'assets/models/2024-redbull-rb20/source/unpacked-redbull_rb20_lod_a.glb',
            (gltf) => {
                const model = gltf.scene;

                // Rotate 180 degrees around Y to align with the negative-Z forward heading
                model.rotation.y = Math.PI;
                model.position.set(0, 0, 0);
                model.scale.set(1.0, 1.0, 1.0);

                // Enable shadow casting and receiving on all meshes
                model.traverse((child) => {
                    if (child.isMesh) {
                        child.castShadow = true;
                        child.receiveShadow = true;

                        // Mark cockpit and halo meshes to be hidden in cockpit view
                        const nameLower = child.name.toLowerCase();
                        if (nameLower.includes('helmet') || 
                            nameLower.includes('driver')) {
                            child.hideInCockpit = true;
                        }
                    }
                });

                // Find wheels for spinning/steering animation and camera reference
                model.traverse((child) => {
                    if (child.name === 'WHEEL_LF_60') this.wheelLF = child;
                    if (child.name === 'WHEEL_RF_78') this.wheelRF = child;
                    if (child.name === 'WHEEL_RR_92') this.wheelRR = child;
                    if (child.name === 'WHEEL_LR_132') this.wheelLR = child;
                    if (child.name === 'STEER_HR_195') this.steerNode = child;
                });

                // Add visual model to vehicle mesh and hide the fallback procedural group
                this.mesh.add(model);
                this.proceduralGroup.visible = false;

                console.log('2024 Red Bull RB20 loaded successfully and procedural fallback hidden.');
            },
            undefined,
            (error) => {
                console.error('Error loading 2024 Red Bull RB20 model:', error);
            }
        );

        scene.add(this.mesh);
    }

    _addBox(w, h, d, mat, x, y, z) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
        m.position.set(x, y, z);
        m.castShadow = true;
        m.receiveShadow = true;
        this.proceduralGroup.add(m);
        return m;
    }

    /**
     * Called each frame to animate wheels and front steer.
     * @param {number} dt
     * @param {number} speed  m/s
     * @param {number} steer  -1..1
     */
    update(dt, speed, steer) {
        this.wheels.forEach(w => {
            // Rolling: negative rotation because of cylinder orientation
            w.mesh.rotation.z -= speed * dt * 2.8;
            // Front wheel steering
            if (w.front) w.mesh.rotation.y = steer * 0.3;
        });

        // Roll and steer the 2024 Red Bull RB20 wheels
        // The wheels spin around local X-axis. Front wheels steer around local Y-axis.
        const spinDelta = speed * dt * 8.0; // speed to spin angular velocity factor
        if (this.wheelLF) {
            this.wheelLF.rotation.x += spinDelta;
            this.wheelLF.rotation.y = steer * -0.35;
        }
        if (this.wheelRF) {
            this.wheelRF.rotation.x += spinDelta;
            this.wheelRF.rotation.y = steer * -0.35;
        }
        if (this.wheelRR) {
            this.wheelRR.rotation.x += spinDelta;
        }
        if (this.wheelLR) {
            this.wheelLR.rotation.x += spinDelta;
        }
    }
}
