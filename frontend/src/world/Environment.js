// src/world/Environment.js
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { TRACK_WAYPOINTS, TRACK_CONFIGS } from './trackWaypoints.js';

/**
 * APEX SILVERSTONE — Procedural F1-inspired circuit.
 * Designed with premium low-poly racetrack elements.
 * Features:
 *   - Continuous curve-aligned red/white kerbs (pianos)
 *   - Modern "The Wing" 2-story pit complex & VIP suites
 *   - FIA safety fences, tyre barriers (TecPro style)
 *   - Dynamic rubberized racing line & starting grid
 *   - Gravel runoff traps (escapatorias)
 *   - Low-poly tree variants (Deciduous, Pines, Birches)
 *   - Race Control tower, Medical Centre, hospitality buildings
 *   - Marshal posts, flags, safety cones, giant LED screens
 *   - Procedural sky clouds
 */
export class Environment {
    constructor(scene) {
        this.scene = scene;
        this.centerOffset = new THREE.Vector3(0, 0, 0);
        this._mats = {};

        this.proceduralAssets = {
            grandstands: [],
            pitComplex: [],
            trees: [],
            lights: []
        };

        this._buildSky();

        const { curve, totalLen } = this._buildTrack();
        this._curve    = curve;
        this._totalLen = totalLen;

        // Public accessors
        this.getTrackCurve = () => this._curve;
        this.getTrackLength = () => this._totalLen;

        // Load Red Bull Ring GLB and dynamically extract the driving spline
        this._loadRedBullRing();
    }

    _loadRealisticTextures() {
        const texLoader = new THREE.TextureLoader();
        const basePath = 'assets/models/shanghai/shanghai-international-circuit-2018-layout/textures/';
        
        const asphaltTex = texLoader.load(basePath + 'asphalt-new.png');
        asphaltTex.wrapS = THREE.RepeatWrapping;
        asphaltTex.wrapT = THREE.RepeatWrapping;
        asphaltTex.repeat.set(1, 12);
        
        const kerbTex = texLoader.load(basePath + 'sha_rumble_a_01_d_99.png');
        kerbTex.wrapS = THREE.RepeatWrapping;
        kerbTex.wrapT = THREE.RepeatWrapping;
        kerbTex.repeat.set(1, 8);
        
        const pitWallTex = texLoader.load(basePath + 'sha_barrier_pitwall_a_d_45.png');
        pitWallTex.wrapS = THREE.RepeatWrapping;
        pitWallTex.wrapT = THREE.RepeatWrapping;
        pitWallTex.repeat.set(1, 10);
        
        const armcoTex = texLoader.load(basePath + 'armco_grey_main_a_01_d_38.png');
        armcoTex.wrapS = THREE.RepeatWrapping;
        armcoTex.wrapT = THREE.RepeatWrapping;
        armcoTex.repeat.set(1, 6);

        const sponsorTex = texLoader.load(basePath + 'advert_side_a_d_56.png');
        sponsorTex.wrapS = THREE.RepeatWrapping;
        sponsorTex.wrapT = THREE.RepeatWrapping;
        sponsorTex.repeat.set(1, 1);

        this.trackAsphaltMat = new THREE.MeshStandardMaterial({ map: asphaltTex, roughness: 0.85, metalness: 0.1 });
        this.kerbMat = new THREE.MeshStandardMaterial({ map: kerbTex, roughness: 0.8 });
        this.pitWallMat = new THREE.MeshStandardMaterial({ map: pitWallTex, roughness: 0.85 });
        this.armcoMat = new THREE.MeshStandardMaterial({ map: armcoTex, roughness: 0.4, metalness: 0.8 });
        this.sponsorMat = new THREE.MeshStandardMaterial({ map: sponsorTex, roughness: 0.6 });
    }

    // ─── Material cache ───────────────────────────────────────
    _m(hex, rough = 0.85, metal = 0) {
        const k = `${hex}_${rough}_${metal}`;
        if (!this._mats[k])
            this._mats[k] = new THREE.MeshStandardMaterial({ color: hex, roughness: rough, metalness: metal });
        return this._mats[k];
    }

    _mesh(geo, mat, x, y, z, ry = 0, rx = 0, rz = 0) {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        m.rotation.set(rx, ry, rz);
        m.castShadow  = true;
        m.receiveShadow = true;
        this.scene.add(m);
        return m;
    }

    // ─── Sky & Clouds ─────────────────────────────────────────
    _buildSky() {
        this.scene.background = new THREE.Color(0x4a92d9);
        this.scene.fog = new THREE.FogExp2(0x86bce8, 0.0022);

        // Sky dome
        const dome = new THREE.Mesh(
            new THREE.SphereGeometry(800, 16, 10),
            new THREE.MeshBasicMaterial({ color: 0x4a92d9, side: THREE.BackSide })
        );
        this.scene.add(dome);

        // Soft procedural clouds
        const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, side: THREE.DoubleSide });
        for (let i = 0; i < 18; i++) {
            const cw = 45 + Math.random() * 55;
            const cl = 30 + Math.random() * 45;
            const cloud = new THREE.Mesh(new THREE.PlaneGeometry(cw, cl), cloudMat);
            cloud.position.set(
                (Math.random() - 0.5) * 800,
                160 + Math.random() * 40,
                (Math.random() - 0.5) * 800
            );
            cloud.rotation.x = Math.PI / 2;
            this.scene.add(cloud);
        }
    }

    // ─── Ground & Gravel Traps ─────────────────────────────────
    _buildGround() {
        // Grass base
        this._mesh(new THREE.PlaneGeometry(1600, 1600), this._m(0x4f8e35), 0, 0, 0, 0, -Math.PI / 2);
        
        // Grey run-off tarmac layer
        this._mesh(new THREE.PlaneGeometry(1600, 1600), this._m(0x808080, 0.95), 0, 0.01, 0, 0, -Math.PI / 2);

        // Add patches of different colored grass fields to break up monotony (inspired by aerial views)
        this._mesh(new THREE.PlaneGeometry(550, 400), this._m(0x447d2e), -280, 0.012, 120, 0, -Math.PI / 2);
        this._mesh(new THREE.PlaneGeometry(350, 450), this._m(0x52923b), 240, 0.012, -280, 0, -Math.PI / 2);
        this._mesh(new THREE.PlaneGeometry(450, 400), this._m(0x488331), -220, 0.012, -260, 0, -Math.PI / 2);

        // Green painted runoff strip along the Hamilton Straight (as seen in F1 reference images)
        const greenRunoffMat = this._m(0x008040, 0.9);
        this._mesh(new THREE.BoxGeometry(1.6, 0.082, 130), greenRunoffMat, -7.2, 0.041, -5.0);

        // Gravel Traps (Beige Runoffs behind high speed corners)
        const gravelMat = this._m(0xdfc59f, 0.98);
        
        // Copse Runoff Gravel
        this._mesh(new THREE.BoxGeometry(60, 0.05, 50), gravelMat, 65, 0.02, -125);
        // Becketts Runoff Gravel
        this._mesh(new THREE.BoxGeometry(75, 0.05, 55), gravelMat, 90, 0.02, -165);
        // Stowe Runoff Gravel
        this._mesh(new THREE.BoxGeometry(65, 0.05, 60), gravelMat, 290, 0.02, -155);
    }

    // ─── Track Layout (Spline) & Details ───────────────────────
    _buildTrack() {
        // Silverstone-inspired waypoints (flowing F1 style)
        const raw = [
            [   0,  55],
            [   0,   0],
            [   0, -68],
            [  18, -92],
            [  45, -114],
            [  74, -116], // Copse apex
            [  58, -100], // Maggotts entry
            [  82, -122], // Becketts
            [  60, -142], // Chapel entry
            [  94, -158], // Chapel exit
            [ 155, -158], // Wellington Straight
            [ 218, -155],
            [ 252, -143], // Stowe entry
            [ 264, -112], // Stowe exit
            [ 253,  -75], // Vale
            [ 228,  -38], // Club
            [ 188,  -10], // Luffield double-apex
            [ 148,    6], // Luffield exit
            [ 105,   15], // Woodcote sweep
            [  60,   16],
            [  20,    3], // Abbey
            [   0,  -15], // Farm
        ];

        const points3D = raw.map(([x, z]) => new THREE.Vector3(x, 0, z));
        const curve = new THREE.CatmullRomCurve3(points3D, true, 'catmullrom', 0.55);

        let totalLen = 0;
        const N = 360;
        for (let i = 0; i < N; i++) {
            const t0 = i / N;
            const t1 = (i + 1) / N;
            const p0 = curve.getPoint(t0);
            const p1 = curve.getPoint(t1);
            const dx = p1.x - p0.x;
            const dz = p1.z - p0.z;
            totalLen += Math.sqrt(dx * dx + dz * dz);
        }

        this.proceduralAssets.trackSegments = [];
        return { curve, totalLen };
    }

    // ─── Continuous Kerbs (Pianos) ────────────────────────────
    _buildKerbs(curve) {
        const red   = this._m(0xd3222a, 0.6);
        const white = this._m(0xfafafa, 0.6);
        const kW    = 1.1;
        const kH    = 0.06;
        const kL    = 1.5;

        // Defined curve sectors where F1-style kerbs are continuous
        const curveSectors = [
            { start: 0.09, end: 0.16, side: 'outer' }, // Copse
            { start: 0.18, end: 0.23, side: 'inner' }, // Maggotts
            { start: 0.24, end: 0.28, side: 'outer' }, // Becketts
            { start: 0.30, end: 0.35, side: 'inner' }, // Chapel
            { start: 0.54, end: 0.62, side: 'outer' }, // Stowe
            { start: 0.64, end: 0.70, side: 'inner' }, // Vale
            { start: 0.76, end: 0.85, side: 'outer' }, // Luffield/Club
            { start: 0.91, end: 0.96, side: 'inner' }  // Abbey
        ];

        curveSectors.forEach(sector => {
            const steps = Math.floor((sector.end - sector.start) * 450);
            for (let i = 0; i < steps; i++) {
                const t = sector.start + (i / steps) * (sector.end - sector.start);
                const pos = curve.getPoint(t);
                const tangent = curve.getTangent(t);
                const ang = Math.atan2(tangent.x, tangent.z);

                // Perpendicular vector
                const nx = tangent.z, nz = -tangent.x;
                const len = Math.sqrt(nx*nx + nz*nz);
                const ux = nx/len, uz = nz/len;

                // Outer or inner placement (lateral track limit is 6.5m from centerline)
                const sideMult = sector.side === 'outer' ? 1 : -1;
                const kx = pos.x + ux * 6.5 * sideMult;
                const kz = pos.z + uz * 6.5 * sideMult;

                const mat = this.kerbMat;
                const m = this._mesh(new THREE.BoxGeometry(kW, kH, kL), mat, kx, kH / 2 + 0.04, kz, ang);
                this.proceduralAssets.trackSegments.push(m);
            }
        });
    }

    // ─── Concrete Barriers & FIA Catch Fences ────────────────
    _buildBarriers(curve) {
        const concrete = this.pitWallMat;
        const redMat   = this.sponsorMat; // sponsor ads
        const whiteMat = this.armcoMat; // metal armco
        const bH = 0.9;
        const bW = 0.45;
        const bL = 2.6;
        const N = 260;

        this.proceduralAssets.rightBarriers = [];
        this.proceduralAssets.leftBarriers = [];
        this.proceduralAssets.fences = [];

        for (let i = 0; i < N; i++) {
            const t  = i / N;
            const p  = curve.getPoint(t);
            const tg = curve.getTangent(t);
            const nx = tg.z, nz = -tg.x;
            const len = Math.sqrt(nx*nx + nz*nz);
            const ux = nx/len, uz = nz/len;
            const ang = Math.atan2(tg.x, tg.z);

            // Barriers placed at 8.2m lateral offset
            const rx = p.x + ux * 8.2, rz = p.z + uz * 8.2;
            const lx = p.x - ux * 8.2, lz = p.z - uz * 8.2;

            // TecPro barrier segments at curves (apices), Concrete walls elsewhere
            const isCurve = (t > 0.08 && t < 0.40) || (t > 0.52 && t < 0.88);
            const matR = isCurve ? (i % 2 === 0 ? redMat : whiteMat) : concrete;
            const matL = isCurve ? (i % 2 === 0 ? whiteMat : redMat) : concrete;

            // Right barrier
            const rb = this._mesh(new THREE.BoxGeometry(bW, bH, bL), matR, rx, bH/2 + 0.02, rz, ang);
            rb.receiveShadow = true;
            rb.castShadow = true;
            rb.userData = { isCurve, rx, rz, ang, side: 'right' };
            this.proceduralAssets.rightBarriers.push(rb);

            // Left barrier
            const lb = this._mesh(new THREE.BoxGeometry(bW, bH, bL), matL, lx, bH/2 + 0.02, lz, ang);
            lb.receiveShadow = true;
            lb.castShadow = true;
            lb.userData = { isCurve, lx, lz, ang, side: 'left' };
            this.proceduralAssets.leftBarriers.push(lb);

            // FIA Catch Fences on top of concrete barriers (every 3rd segment to save performance)
            if (i % 3 === 0 && !isCurve) {
                const fencePostMat = this._m(0x3e3e3e, 0.5, 0.8);
                const catchFenceMat = new THREE.MeshStandardMaterial({
                    color: 0x181818,
                    roughness: 0.9,
                    transparent: true,
                    opacity: 0.35,
                    wireframe: true // Simulates fence wire mesh
                });

                // Right fence post & panel
                const rfp = this._mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.6), fencePostMat, rx, bH + 0.8, rz, ang);
                const rf = this._mesh(new THREE.BoxGeometry(0.01, 1.1, bL * 3.0), catchFenceMat, rx, bH + 1.1, rz, ang);
                rf.userData = { rx, rz, ang, side: 'right' };
                this.proceduralAssets.fences.push(rf);

                // Left fence post & panel
                const lfp = this._mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.6), fencePostMat, lx, bH + 0.8, lz, ang);
                const lf = this._mesh(new THREE.BoxGeometry(0.01, 1.1, bL * 3.0), catchFenceMat, lx, bH + 1.1, lz, ang);
                lf.userData = { lx, lz, ang, side: 'left' };
                this.proceduralAssets.fences.push(lf);
            }
        }
    }

    // ─── Grandstands & Spectators ──────────────────────────────
    _buildGrandstands() {
        const structuralSteel = this._m(0x505050, 0.6, 0.6);
        const seatStrips = this._m(0xd3222a);
        const spectatorBandMat = this._m(0x3c73bb); // Blue crowd fill
        const roofMat = this._m(0xfdfdfd, 0.4);

        const stands = [
            { x: -19, z:   0, len: 120, angle: 0 },         // Pit straight grandstand
            { x: 100, z: -174, len: 80,  angle: Math.PI/2 }, // Wellington Straight grandstand
            { x: 260, z:  -60, len: 70,  angle: Math.PI/1.25 } // Club grandstand
        ];

        stands.forEach(s => {
            const parts = [];
            for (let row = 0; row < 5; row++) {
                const rx = s.x - Math.cos(s.angle) * row * 3.2;
                const ry = row * 1.4;
                const rz = s.z - Math.sin(s.angle) * row * 3.2;

                // Steel structure platform
                parts.push(this._mesh(new THREE.BoxGeometry(s.len, 1.2, 2.8), structuralSteel, rx, ry + 0.6, rz, s.angle));
                
                // Red seating benches
                parts.push(this._mesh(new THREE.BoxGeometry(s.len, 0.15, 0.5), seatStrips, rx, ry + 1.2, rz - 0.8, s.angle));

                // Colored spectator bands (simulates crowds in distance)
                const crowdMat = row % 2 === 0 ? spectatorBandMat : this._m(0xe28f14);
                parts.push(this._mesh(new THREE.BoxGeometry(s.len - 4, 0.6, 0.8), crowdMat, rx, ry + 1.5, rz + 0.4, s.angle));
            }

            // Slanted canopy roof
            const rxRoof = s.x - Math.cos(s.angle) * 7.5;
            const rzRoof = s.z - Math.sin(s.angle) * 7.5;
            const roof = this._mesh(new THREE.BoxGeometry(s.len + 4, 0.25, 17.5), roofMat, rxRoof, 5 * 1.4 + 1.5, rzRoof, s.angle, -Math.PI / 18);

            this.proceduralAssets.grandstands.push({
                anchor: roof,
                parts: parts
            });
        });
    }

    // ─── "The Wing" F1 Pit Complex ────────────────────────────
    _buildPitComplex() {
        const whitePanels = this._m(0xf0f0f0, 0.35);
        const darkStructure = this._m(0x28282b, 0.4, 0.4);
        const glassSuites = this._m(0x8bc0e0, 0.15, 0.8);
        const pitFloor = this._m(0x55555d, 0.88);

        // Pit lane tarmac path (keep it)
        this._mesh(new THREE.BoxGeometry(9.0, 0.06, 110), pitFloor, 13.0, 0.03, 0);

        // Pit wall separators (concrete blocks)
        this._mesh(new THREE.BoxGeometry(0.3, 0.9, 110), this._m(0xd0d0d0), 8.7, 0.45, 0);

        const parts = [];
        // Modern 2-story F1 Wing Garages
        for (let i = 0; i < 5; i++) {
            const bz = -35 + i * 17.5;

            // Ground floor: Garages (white walls, dark frames)
            parts.push(this._mesh(new THREE.BoxGeometry(9.0, 3.8, 14.5), darkStructure, 19.5, 1.9, bz));
            parts.push(this._mesh(new THREE.BoxGeometry(8.5, 3.4, 14.0), whitePanels, 19.5, 1.9, bz));
            
            // Semi-transparent garage roller shutter doors (red/grey accents)
            parts.push(this._mesh(new THREE.BoxGeometry(0.1, 2.5, 9.0), this._m(0xcd2d35, 0.4), 15.1, 1.25, bz));

            // Upper floor: Glass Paddock Club VIP lounge suites
            parts.push(this._mesh(new THREE.BoxGeometry(8.0, 2.8, 13.5), glassSuites, 19.5, 3.8 + 1.4, bz));
            // Angled structural VIP canopy pillars
            parts.push(this._mesh(new THREE.CylinderGeometry(0.08, 0.08, 3.2), darkStructure, 15.5, 5.0, bz + 5.0, 0, 0, Math.PI / 10));
            parts.push(this._mesh(new THREE.CylinderGeometry(0.08, 0.08, 3.2), darkStructure, 15.5, 5.0, bz - 5.0, 0, 0, Math.PI / 10));
        }

        // Sponsor header running along the top header of garages (DHL yellow style)
        const sponsorHeaderMat = this._m(0xffcc00, 0.4);
        const headerMesh = this._mesh(new THREE.BoxGeometry(0.12, 0.5, 95), sponsorHeaderMat, 15.02, 3.2, 0);
        parts.push(headerMesh);

        // Futuristic zig-zag sloped roof canopy spanning the complex (Silverstone Wing silhouette)
        const wingRoofMat = this._m(0xffffff, 0.2);
        // We build 5 interlocking sloped panels corresponding to the garage sections
        const roofSectors = [
            { z: -35.0, y: 6.8, ry: 0, rx: 0.04 },  // Slope up
            { z: -17.5, y: 7.2, ry: 0, rx: -0.04 }, // Slope down
            { z: 0.0,   y: 6.8, ry: 0, rx: 0.04 },  // Slope up
            { z: 17.5,  y: 7.2, ry: 0, rx: -0.04 }, // Slope down
            { z: 35.0,  y: 7.4, ry: 0, rx: 0.05 }   // Slope up to end cap
        ];
        roofSectors.forEach(rs => {
            parts.push(this._mesh(new THREE.BoxGeometry(11.5, 0.35, 23.0), wingRoofMat, 18.5, rs.y, rs.z, 0, rs.rx, -Math.PI / 24));
        });

        // Triangular checkerboard end cap wall at Z = 47.5 (matches the Wing's iconic end piece)
        const endCapMat = this._m(0x1a1a1c, 0.45, 0.5);
        parts.push(this._mesh(new THREE.BoxGeometry(0.3, 7.8, 6.8), endCapMat, 15.6, 3.9, 47.5, 0, 0, -Math.PI/18));
        
        const checkMatW = this._m(0xefefef, 0.3);
        const checkMatB = this._m(0x151517, 0.9);
        for (let row = 0; row < 6; row++) {
            for (let col = 0; col < 3; col++) {
                const mat = (row + col) % 2 === 0 ? checkMatW : checkMatB;
                parts.push(this._mesh(new THREE.BoxGeometry(0.02, 1.25, 1.95), mat, 15.76, 0.8 + row * 1.3, 47.5 - 2.0 + col * 2.0, 0, 0, -Math.PI/18));
            }
        }

        this.proceduralAssets.pitComplex.push({
            anchor: headerMesh,
            parts: parts
        });
    }

    // ─── Start Gantry (Sponsor Arch) ─────────────────────────
    _buildStartGantry() {
        const steelTrussMat = this._m(0x404043, 0.4, 0.85);
        const sponsorMat    = this._m(0xcd1821, 0.4);

        // Truss post pillars (left & right)
        this._mesh(new THREE.BoxGeometry(0.4, 9.5, 0.4), steelTrussMat,  9.8, 4.75, -62);
        this._mesh(new THREE.BoxGeometry(0.4, 9.5, 0.4), steelTrussMat, -9.8, 4.75, -62);
        
        // Horizontal main truss beam
        this._mesh(new THREE.BoxGeometry(20.0, 0.6, 0.6), steelTrussMat, 0, 9.5, -62);
        
        // Large sponsor billboard
        this._mesh(new THREE.BoxGeometry(18.0, 1.8, 0.15), sponsorMat, 0, 8.25, -62);
        
        // Sub-elements representing track lighting rigs
        this._mesh(new THREE.BoxGeometry(2.5, 0.3, 0.3), this._m(0x111111), 0, 7.0, -62);
    }

    // ─── Extra Circuit Buildings (Low-poly F1 Hospitality) ───
    _buildBuildings() {
        const buildingWhite = this._m(0xefefef, 0.6);
        const glassMat      = this._m(0x5b8a99, 0.2, 0.7);
        const roofGrey      = this._m(0x3e3e40, 0.8);

        // Race Control Tower (Hexagonal structure at pit lane exit)
        const controlGeo = new THREE.CylinderGeometry(2.5, 3.2, 11.0, 6);
        this._mesh(controlGeo, buildingWhite, 23.5, 5.5, 45);
        // Glass wrap at top
        const controlGlassGeo = new THREE.CylinderGeometry(2.8, 2.8, 2.5, 6);
        this._mesh(controlGlassGeo, glassMat, 23.5, 9.5, 45);
        this._mesh(new THREE.CylinderGeometry(3.0, 3.0, 0.25, 6), roofGrey, 23.5, 10.8, 45);

        // Medical Centre (low rectangular brick structure near Turn 1)
        this._mesh(new THREE.BoxGeometry(11.0, 3.2, 16.0), buildingWhite, -25.0, 1.6, -55);
        this._mesh(new THREE.BoxGeometry(12.0, 0.2, 17.0), roofGrey, -25.0, 3.3, -55);

        // Team Hospitality Trailers / Paddock (behind garages)
        const teamColors = [0x004c8c, 0x0015ff, 0x00d2c4, 0x4f4f4f, 0x7c0000];
        for (let i = 0; i < 5; i++) {
            const tz = -32 + i * 16.0;
            // Hospitality unit box
            this._mesh(new THREE.BoxGeometry(7.0, 4.0, 10.0), this._m(teamColors[i], 0.35, 0.3), 32.0, 2.0, tz);
            // Glass entries
            this._mesh(new THREE.BoxGeometry(0.1, 3.5, 3.5), glassMat, 28.4, 1.75, tz);
        }
    }

    // ─── Atmosphere details (Screens, Lights, Marshal, Flags) ──
    _buildAtmosphereDetails() {
        const postMat    = this._m(0x5c5c60, 0.5, 0.6);
        const steelMat   = this._m(0x222222, 0.5, 0.7);
        const orangeMat  = this._m(0xee6600, 0.4);
        const screenMat  = this._m(0x0a1c2a, 0.2, 0.5);

        // 1. Giant LED Broadcast Screens
        const screenPlacements = [
            { x: 62,  z: -128, angle: Math.PI / 4 },
            { x: 232, z: -55,  angle: -Math.PI / 3 }
        ];
        screenPlacements.forEach(sp => {
            // Support pole
            this._mesh(new THREE.CylinderGeometry(0.18, 0.18, 9.0), postMat, sp.x, 4.5, sp.z);
            // LED Screen frame & panel
            this._mesh(new THREE.BoxGeometry(6.5, 3.8, 0.4), steelMat, sp.x, 8.5, sp.z, sp.angle);
            this._mesh(new THREE.BoxGeometry(6.2, 3.5, 0.1), screenMat, sp.x, 8.5, sp.z + 0.05, sp.angle);
        });

        // 2. High-speed Floodlight Towers
        const lightPlacements = [
            { x: -16, z:  48 },
            { x:  64, z: -85 },
            { x: 195, z: -172 },
            { x: 260, z: -90 },
            { x: 135, z:  18 }
        ];
        const lampMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
        lightPlacements.forEach(lp => {
            const parts = [];
            const post = this._mesh(new THREE.CylinderGeometry(0.1, 0.22, 16.0), postMat, lp.x, 8.0, lp.z);
            parts.push(post);
            // Lamp fixture panel
            parts.push(this._mesh(new THREE.BoxGeometry(2.2, 0.6, 1.2), steelMat, lp.x, 16.0, lp.z));
            // Glowing bulbs
            parts.push(this._mesh(new THREE.BoxGeometry(1.9, 0.1, 0.9), lampMat, lp.x, 15.65, lp.z));

            this.proceduralAssets.lights.push({
                anchor: post,
                parts: parts
            });
        });

        // 3. Marshal safety posts and flags (drabs of orange cabins)
        const marshalPlacements = [
            { x: 11,  z: -30,  ang: 0 },
            { x: 92,  z: -108, ang: Math.PI / 4 },
            { x: 260, z: -130, ang: -Math.PI / 3 }
        ];
        marshalPlacements.forEach(mp => {
            // Marshall Cabin
            this._mesh(new THREE.BoxGeometry(1.5, 2.2, 1.5), orangeMat, mp.x, 1.1, mp.z, mp.ang);
            // Flag staff
            this._mesh(new THREE.CylinderGeometry(0.02, 0.02, 3.2), postMat, mp.x + 0.5, 2.5, mp.z, mp.ang);
            // Green flag
            this._mesh(new THREE.BoxGeometry(0.01, 0.5, 0.8), this._m(0x289c38), mp.x + 0.5, 3.8, mp.z + 0.35, mp.ang);
        });

        // 4. Cones marking apices (rubber orange/white cones)
        const conePlacements = [
            { x: 73,  z: -115 },
            { x: 74,  z: -117 },
            { x: 81,  z: -121 },
            { x: 82,  z: -123 },
            { x: 252, z: -142 }
        ];
        conePlacements.forEach(cp => {
            this._mesh(new THREE.CylinderGeometry(0.01, 0.18, 0.5, 8), orangeMat, cp.x, 0.27, cp.z);
            this._mesh(new THREE.CylinderGeometry(0.01, 0.18, 0.1, 8), this._m(0xffffff), cp.x, 0.4, cp.z); // white stripe
        });
    }

    // ─── Procedural Trees (Low-Poly Deciduous, Pines, Birches) ──
    _buildTrees() {
        const trunkMat = this._m(0x5a3e20, 0.95);
        const leaf1    = this._m(0x2f7c32, 0.88); // Pine green
        const leaf2    = this._m(0x429646, 0.88); // Deciduous green
        const leaf3    = this._m(0x236025, 0.90); // Dark forest green
        const birchTrunk = this._m(0xdddddd, 0.8); // Slender white birch trunk

        const positions = [
            // Left of straight
            [-45, 50, 1], [-50, 20, 2], [-48, -10, 3], [-45, -40, 1],
            // Around Copse
            [68, -135, 2], [82, -105, 3],
            // Becketts area
            [48, -85, 1], [58, -118, 2], [42, -145, 3],
            // Hangar / Wellington
            [115, -172, 1], [160, -172, 2], [200, -172, 3],
            // Stowe
            [268, -135, 2], [274, -98, 3], [268, -68, 1],
            // Club / Vale
            [234, -20, 2], [202, 10, 3],
            // Abbey / Woodcote leg
            [160, 25, 1], [120, 26, 2], [80, 26, 3],
        ];

        positions.forEach(([x, z, type], i) => {
            const h = 5 + (i % 3) * 1.5;
            const parts = [];

            if (type === 1) {
                // Type 1: Pyramidal pine tree (layered cones)
                const trunk = this._mesh(new THREE.CylinderGeometry(0.18, 0.28, h * 0.4), trunkMat, x, h * 0.2, z);
                parts.push(trunk);
                parts.push(this._mesh(new THREE.CylinderGeometry(0.01, 1.9, h * 0.45, 6), leaf1, x, h * 0.45, z));
                parts.push(this._mesh(new THREE.CylinderGeometry(0.01, 1.4, h * 0.4, 6), leaf1, x, h * 0.72, z));
                parts.push(this._mesh(new THREE.CylinderGeometry(0.01, 0.9, h * 0.35, 6), leaf1, x, h * 0.94, z));
                
                this.proceduralAssets.trees.push({
                    anchor: trunk,
                    parts: parts
                });
            } else if (type === 2) {
                // Type 2: Round deciduous tree (overlapping leafy clusters)
                const trunk = this._mesh(new THREE.CylinderGeometry(0.24, 0.38, h * 0.5), trunkMat, x, h * 0.25, z);
                parts.push(trunk);
                parts.push(this._mesh(new THREE.BoxGeometry(2.4, 2.4, 2.4), leaf2, x, h * 0.65, z));
                parts.push(this._mesh(new THREE.BoxGeometry(1.8, 1.8, 1.8), leaf2, x + 0.4, h * 0.85, z + 0.2));
                parts.push(this._mesh(new THREE.BoxGeometry(1.8, 1.8, 1.8), leaf2, x - 0.4, h * 0.8, z - 0.3));

                this.proceduralAssets.trees.push({
                    anchor: trunk,
                    parts: parts
                });
            } else {
                // Type 3: Slender Birch (white bark, organic spherical canopy)
                const trunk = this._mesh(new THREE.CylinderGeometry(0.14, 0.2, h * 0.65), birchTrunk, x, h * 0.32, z);
                parts.push(trunk);
                parts.push(this._mesh(new THREE.SphereGeometry(1.6, 6, 6), leaf3, x, h * 0.72, z));
                parts.push(this._mesh(new THREE.SphereGeometry(1.1, 5, 5), leaf3, x - 0.3, h * 0.9, z + 0.3));

                this.proceduralAssets.trees.push({
                    anchor: trunk,
                    parts: parts
                });
            }
        });
    }

    registerSystems(physics, trackMap, car) {
        this.physics = physics;
        this.trackMap = trackMap;
        this.car = car;
        
        // If the Red Bull Ring track has already finished loading, trigger the update now!
        if (this.loadedCurve) {
            this._applyNewTrackCurve();
        }
    }

    _applyNewTrackCurve() {
        if (!this.loadedCurve) return;
        
        console.log("Applying new Red Bull Ring track curve and resetting car...");
        
        // Update physics collision spline
        this.physics.collisionSystem.updateCurve(this.loadedCurve);
        
        // Save track length to physics
        this.physics.trackLength = this.getTrackLength();
        
        // Update track minimap
        this.trackMap.updateCurve(this.loadedCurve);
        
        // Reposition car at the start line (first sorted waypoint)
        const startPoint = this.loadedCurve.getPoint(0.0);
        const tangent = this.loadedCurve.getTangent(0.0);
        
        this.car.mesh.position.copy(startPoint);
        this.car.mesh.position.y += 0.45; // slightly above road to prevent floor clip
        
        // Orient car to face forward along the tangent vector with 0 pitch/roll
        const yaw = Math.atan2(-tangent.x, -tangent.z);
        this.car.mesh.rotation.set(0, yaw, 0);
        
        // Reset speed, distance and set movement direction in physics
        this.physics.speed = 0;
        this.physics.distanceTraveled = 0;
        this.physics.moveDir = tangent.clone().negate(); // negative tangent is forward direction
    }

    _loadRedBullRing() {
        const loader = new GLTFLoader();
        loader.load(
            'assets/models/yas-marina-circuit-abu-dhabi-2021-layout/source/abudhabi_compressed.glb',
            (gltf) => {
                console.log('Racetrack GLB loaded successfully');
                const model = gltf.scene;

                // Native Y-up orientation - no rotation needed
                model.rotation.set(0, 0, 0);
                model.scale.set(1.0, 1.0, 1.0);
                model.updateMatrixWorld(true);

                // Compute bounding box and center the model
                const box = new THREE.Box3().setFromObject(model);
                const center = new THREE.Vector3();
                box.getCenter(center);
                model.position.sub(center);
                model.updateMatrixWorld(true);

                // Save centerOffset for debug position mapping
                this.centerOffset.copy(center);

                // Enable shadow casting and reception on all meshes
                model.traverse((child) => {
                    if (child.isMesh) {
                        child.castShadow = true;
                        child.receiveShadow = true;
                        child.frustumCulled = true;
                        if (child.material) {
                            child.material.roughness = 0.8;
                            child.material.metalness = 0.2;
                            if (child.material.map) {
                                child.material.map.anisotropy = 4;
                            }
                            // Move skybox/skydome to Layer 2 so it is hidden from the map camera
                            const matName = child.material.name.toLowerCase();
                            if (matName.includes('bka') || matName.includes('sky')) {
                                child.layers.set(2);
                            }
                        }
                    }
                });

                this.scene.add(model);

                // Locate the driveable road mesh and group meshes by surface type based on material names
                let roadMesh = null;
                const groundMeshes = [];
                const wallMeshes = [];

                model.traverse((child) => {
                    if (child.isMesh && child.material) {
                        const mats = Array.isArray(child.material) ? child.material : [child.material];
                        let isGround = false;
                        let isWall = false;
                        let isRoadA = false;
                        
                        for (let i = 0; i < mats.length; i++) {
                            const mat = mats[i];
                            if (mat && mat.name) {
                                const matName = mat.name.toLowerCase();
                                if (matName.includes('road') || matName.includes('asph') || matName.includes('grass') || matName.includes('sand') || matName.includes('grvl') || matName.includes('rmble') || matName.includes('rmbl')) {
                                    isGround = true;
                                }
                                if (matName.includes('wall') || matName.includes('barrier') || matName.includes('fence') || matName.includes('guardrail') || matName.includes('tyre') || matName.includes('kerb') || matName.includes('curb') || matName.includes('grdr')) {
                                    isWall = true;
                                }
                                if (matName === 'roada') {
                                    isRoadA = true;
                                }
                            }
                        }
                        
                        if (isGround) groundMeshes.push(child);
                        if (isWall) wallMeshes.push(child);
                        if (isRoadA) roadMesh = child;
                    }
                });

                if (roadMesh) {
                    console.log("Found road mesh:", roadMesh.name);
                    console.log(`Categorized ${groundMeshes.length} ground surfaces and ${wallMeshes.length} walls`);

                    this.trackSize = new THREE.Vector3();
                    this.trackCenter = new THREE.Vector3();
                    const roadBox = new THREE.Box3().setFromObject(roadMesh);
                    roadBox.getSize(this.trackSize);
                    roadBox.getCenter(this.trackCenter);
                    console.log(`[Track Bounds] Road Mesh size: X=${this.trackSize.x.toFixed(2)}, Z=${this.trackSize.z.toFixed(2)} Center: X=${this.trackCenter.x.toFixed(2)}, Z=${this.trackCenter.z.toFixed(2)}`);
                    
                    // Fallback reference point from the first vertex of the road mesh
                    const posAttr = roadMesh.geometry.attributes.position;
                    roadMesh.updateMatrixWorld(true);
                    const spawnV = new THREE.Vector3().fromBufferAttribute(posAttr, 0);
                    spawnV.applyMatrix4(roadMesh.matrixWorld);
                    
                    // Determine starting lights gantry (lights node) position
                    let lightsObj = null;
                    gltf.scene.traverse(child => {
                        if (child.name === "thu3") {
                            lightsObj = child;
                        }
                    });

                    const lightsPos = new THREE.Vector3();
                    if (lightsObj) {
                        lightsObj.getWorldPosition(lightsPos);
                    } else {
                        // Fallback to raw lights coordinate centered (Yas Marina start gantry)
                        lightsPos.set(-203.400 - center.x, 1.073 - center.y, -440.751 - center.z);
                    }

                    let roadCenterPos = new THREE.Vector3();
                    let spawnPosition = null;
                    let spawnRotationY = 0;
                    let roadDir = new THREE.Vector3();
                    let P_back = null;
                    let P_meta = null;

                    // Determine closest road point to lightsPos
                    let closestVertex = new THREE.Vector3();
                    let minDistanceSq = Infinity;
                    const tempV = new THREE.Vector3();
                    for (let i = 0; i < posAttr.count; i++) {
                        tempV.fromBufferAttribute(posAttr, i);
                        tempV.applyMatrix4(roadMesh.matrixWorld);
                        const distSq = tempV.distanceToSquared(lightsPos);
                        if (distSq < minDistanceSq) {
                            minDistanceSq = distSq;
                            closestVertex.copy(tempV);
                        }
                    }

                    // Scan centered around closestVertex to find road center and width
                    let hitsZClose = [];
                    let sumYZClose = 0;
                    for (let zOffset = -25; zOffset <= 25; zOffset += 0.2) {
                        const scanZ = closestVertex.z + zOffset;
                        const rayOrigin = new THREE.Vector3(closestVertex.x, closestVertex.y + 5.0, scanZ);
                        const rayDir = new THREE.Vector3(0, -1, 0);
                        const raycaster = new THREE.Raycaster(rayOrigin, rayDir, 0, 20.0);
                        const intersects = raycaster.intersectObject(roadMesh, true);
                        if (intersects.length > 0) {
                            hitsZClose.push(scanZ);
                            sumYZClose += intersects[0].point.y;
                        }
                    }

                    let hitsXClose = [];
                    let sumYXClose = 0;
                    for (let xOffset = -25; xOffset <= 25; xOffset += 0.2) {
                        const scanX = closestVertex.x + xOffset;
                        const rayOrigin = new THREE.Vector3(scanX, closestVertex.y + 5.0, closestVertex.z);
                        const rayDir = new THREE.Vector3(0, -1, 0);
                        const raycaster = new THREE.Raycaster(rayOrigin, rayDir, 0, 20.0);
                        const intersects = raycaster.intersectObject(roadMesh, true);
                        if (intersects.length > 0) {
                            hitsXClose.push(scanX);
                            sumYXClose += intersects[0].point.y;
                        }
                    }

                    const widthZ = hitsZClose.length > 0 ? (hitsZClose[hitsZClose.length - 1] - hitsZClose[0]) : Infinity;
                    const widthX = hitsXClose.length > 0 ? (hitsXClose[hitsXClose.length - 1] - hitsXClose[0]) : Infinity;

                    let isHorizontal = widthZ < widthX;
                    let spawnXCenter = closestVertex.x;
                    let spawnZCenter = closestVertex.z;

                    if (isHorizontal) {
                        // Road runs along X axis (Z is cross-section)
                        const zCenter = (hitsZClose[0] + hitsZClose[hitsZClose.length - 1]) / 2.0;
                        const yCenter = sumYZClose / hitsZClose.length;
                        P_meta = new THREE.Vector3(closestVertex.x, yCenter, zCenter);
                    } else {
                        // Road runs along Z axis (X is cross-section)
                        const xCenter = (hitsXClose[0] + hitsXClose[hitsXClose.length - 1]) / 2.0;
                        const yCenter = sumYXClose / hitsXClose.length;
                        P_meta = new THREE.Vector3(xCenter, yCenter, closestVertex.z);
                    }
                    roadCenterPos.copy(P_meta);

                    // Load waypoints manually from independent configuration
                    let waypoints = TRACK_WAYPOINTS["racetrack"];
                    if (!waypoints || waypoints.length === 0) {
                        // Fallback placeholder
                        waypoints = [
                            new THREE.Vector3(0 - center.x, spawnV.y, 150 - center.z),
                            new THREE.Vector3(200 - center.x, spawnV.y, 0 - center.z),
                            new THREE.Vector3(0 - center.x, spawnV.y, -150 - center.z),
                            new THREE.Vector3(-200 - center.x, spawnV.y, 0 - center.z)
                        ];
                    } else {
                        // Subtract full 3D center to align X, Y, Z with centered GLB
                        waypoints = waypoints.map(p => new THREE.Vector3(p.x - center.x, p.y - center.y, p.z - center.z));
                    }

                    // Force Waypoint 0 to be exactly at the scanned road center under the starting gantry
                    if (roadCenterPos && roadCenterPos.lengthSq() > 0) {
                        waypoints[0].copy(roadCenterPos);
                    }

                    // Resolve the race direction vector from the closest waypoint loop flow
                    let closestWpIdx = 0;
                    let minWpDistSq = Infinity;
                    for (let i = 0; i < waypoints.length; i++) {
                        const distSq = waypoints[i].distanceToSquared(P_meta);
                        if (distSq < minWpDistSq) {
                            minWpDistSq = distSq;
                            closestWpIdx = i;
                        }
                    }

                    const nextWpIdx = (closestWpIdx + 1) % waypoints.length;
                    const wpDir = new THREE.Vector3().subVectors(waypoints[nextWpIdx], waypoints[closestWpIdx]).normalize();

                    if (isHorizontal) {
                        // Determine the correct race direction (+X or -X) from track geometry.
                        // We trace the road straight in both directions from the starting gantry.
                        // Since Turn 1 is at the end of the long straight, the straight will extend
                        // significantly further in the downstream (race) direction than in the upstream direction.
                        let straightLengthPos = 0;
                        let straightLengthNeg = 0;
                        
                        // Scan in +X direction
                        for (let dist = 10; dist <= 400; dist += 10) {
                            const testPos = P_meta.clone().add(new THREE.Vector3(dist, 0, 0));
                            const ray = new THREE.Raycaster(new THREE.Vector3(testPos.x, P_meta.y + 5.0, P_meta.z), new THREE.Vector3(0, -1, 0), 0, 15.0);
                            const hits = ray.intersectObject(roadMesh, true);
                            if (hits.length > 0) {
                                straightLengthPos = dist;
                            } else {
                                break;
                            }
                        }
                        
                        // Scan in -X direction
                        for (let dist = 10; dist <= 400; dist += 10) {
                            const testPos = P_meta.clone().add(new THREE.Vector3(-dist, 0, 0));
                            const ray = new THREE.Raycaster(new THREE.Vector3(testPos.x, P_meta.y + 5.0, P_meta.z), new THREE.Vector3(0, -1, 0), 0, 15.0);
                            const hits = ray.intersectObject(roadMesh, true);
                            if (hits.length > 0) {
                                straightLengthNeg = dist;
                            } else {
                                break;
                            }
                        }
                        
                        console.log(`[Race Direction Geometry Check] Straight length to the right (+X): ${straightLengthPos}m, to the left (-X): ${straightLengthNeg}m`);
                        
                        const correctSign = straightLengthPos > straightLengthNeg ? 1.0 : -1.0;
                        roadDir.set(correctSign, 0, 0).normalize();
                    } else {
                        // Determine correct race direction (+Z or -Z) from track geometry for vertical straights
                        let straightLengthPos = 0;
                        let straightLengthNeg = 0;
                        
                        // Scan in +Z direction
                        for (let dist = 10; dist <= 400; dist += 10) {
                            const testPos = P_meta.clone().add(new THREE.Vector3(0, 0, dist));
                            const ray = new THREE.Raycaster(new THREE.Vector3(P_meta.x, P_meta.y + 5.0, testPos.z), new THREE.Vector3(0, -1, 0), 0, 15.0);
                            const hits = ray.intersectObject(roadMesh, true);
                            if (hits.length > 0) {
                                straightLengthPos = dist;
                            } else {
                                break;
                            }
                        }
                        
                        // Scan in -Z direction
                        for (let dist = 10; dist <= 400; dist += 10) {
                            const testPos = P_meta.clone().add(new THREE.Vector3(0, 0, -dist));
                            const ray = new THREE.Raycaster(new THREE.Vector3(P_meta.x, P_meta.y + 5.0, testPos.z), new THREE.Vector3(0, -1, 0), 0, 15.0);
                            const hits = ray.intersectObject(roadMesh, true);
                            if (hits.length > 0) {
                                straightLengthNeg = dist;
                            } else {
                                break;
                            }
                        }
                        
                        console.log(`[Race Direction Geometry Check] Straight length downwards (+Z): ${straightLengthPos}m, upwards (-Z): ${straightLengthNeg}m`);
                        
                        const correctSign = straightLengthPos > straightLengthNeg ? 1.0 : -1.0;
                        roadDir.set(0, 0, correctSign).normalize();
                    }

                    if (P_meta && roadDir.lengthSq() > 0) {
                        // 3. Retrocede 12.5 meters upstream (behind the gantry) along the roadDir vector
                        const spawnDistance = 12.5;
                        spawnPosition = P_meta.clone().addScaledVector(roadDir, -spawnDistance);
                        
                        // 4. Center spawn point horizontally on the track width
                        let spawnHits = [];
                        let spawnSumY = 0;

                        if (isHorizontal) {
                            for (let zOffset = -25; zOffset <= 25; zOffset += 0.2) {
                                const scanZ = spawnPosition.z + zOffset;
                                const rayOrigin = new THREE.Vector3(spawnPosition.x, P_meta.y + 5.0, scanZ);
                                const rayDir = new THREE.Vector3(0, -1, 0);
                                const raycaster = new THREE.Raycaster(rayOrigin, rayDir, 0, 35.0);
                                const intersects = raycaster.intersectObject(roadMesh, true);
                                if (intersects.length > 0) {
                                    spawnHits.push(scanZ);
                                    spawnSumY += intersects[0].point.y;
                                }
                            }
                            if (spawnHits.length > 0) {
                                spawnZCenter = (spawnHits[0] + spawnHits[spawnHits.length - 1]) / 2.0;
                                spawnPosition.z = spawnZCenter;
                                spawnPosition.y = (spawnSumY / spawnHits.length) + 0.45;
                            } else {
                                spawnPosition.y = roadCenterPos.y + 0.45;
                            }
                        } else {
                            for (let xOffset = -25; xOffset <= 25; xOffset += 0.2) {
                                const scanX = spawnPosition.x + xOffset;
                                const rayOrigin = new THREE.Vector3(scanX, P_meta.y + 5.0, spawnPosition.z);
                                const rayDir = new THREE.Vector3(0, -1, 0);
                                const raycaster = new THREE.Raycaster(rayOrigin, rayDir, 0, 35.0);
                                const intersects = raycaster.intersectObject(roadMesh, true);
                                if (intersects.length > 0) {
                                    spawnHits.push(scanX);
                                    spawnSumY += intersects[0].point.y;
                                }
                            }
                            if (spawnHits.length > 0) {
                                spawnXCenter = (spawnHits[0] + spawnHits[spawnHits.length - 1]) / 2.0;
                                spawnPosition.x = spawnXCenter;
                                spawnPosition.y = (spawnSumY / spawnHits.length) + 0.45;
                            } else {
                                spawnPosition.y = roadCenterPos.y + 0.45;
                            }
                        }

                        // 4.5. Centering Verification (Raycasts perpendicular to track direction)
                        const lateralAxis = isHorizontal ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
                        let leftLimit = 0;
                        let rightLimit = 0;

                        // Scan leftwards (perpendicular to road direction)
                        for (let offset = 0; offset < 25; offset += 0.05) {
                            const testPos = spawnPosition.clone().addScaledVector(lateralAxis, -offset);
                            const ray = new THREE.Raycaster(new THREE.Vector3(testPos.x, testPos.y + 5.0, testPos.z), new THREE.Vector3(0, -1, 0), 0, 15.0);
                            const hits = ray.intersectObject(roadMesh, true);
                            if (hits.length === 0) {
                                leftLimit = offset - 0.05;
                                break;
                            }
                        }

                        // Scan rightwards (perpendicular to road direction)
                        for (let offset = 0; offset < 25; offset += 0.05) {
                            const testPos = spawnPosition.clone().addScaledVector(lateralAxis, offset);
                            const ray = new THREE.Raycaster(new THREE.Vector3(testPos.x, testPos.y + 5.0, testPos.z), new THREE.Vector3(0, -1, 0), 0, 15.0);
                            const hits = ray.intersectObject(roadMesh, true);
                            if (hits.length === 0) {
                                rightLimit = offset - 0.05;
                                break;
                            }
                        }

                        console.log(`[Spawn Centering Verification] Left Edge distance: ${leftLimit.toFixed(3)}m, Right Edge distance: ${rightLimit.toFixed(3)}m`);

                        // If they are not approximately equal, adjust only the lateral position
                        if (Math.abs(leftLimit - rightLimit) > 0.01) {
                            const correction = (rightLimit - leftLimit) / 2.0;
                            spawnPosition.addScaledVector(lateralAxis, correction);
                            console.log(`[Spawn Centering Applied] Corrected lateral position by ${correction.toFixed(3)}m (new Z/X coordinate aligned to exact lane center)`);
                        }
                        
                        // 5. Calculate spawn rotation
                        spawnRotationY = Math.atan2(roadDir.x, roadDir.z);

                        // 6. Verification Suite
                        let verificationPassed = true;
                        let diagnosticMsg = "";

                        // Check 1: Belongs to road mesh
                        const roadRay = new THREE.Raycaster(
                            new THREE.Vector3(spawnPosition.x, spawnPosition.y + 5.0, spawnPosition.z),
                            new THREE.Vector3(0, -1, 0),
                            0,
                            10.0
                        );
                        const roadHits = roadRay.intersectObject(roadMesh, true);
                        if (roadHits.length === 0) {
                            verificationPassed = false;
                            diagnosticMsg += "\n- Check 1 Failed: Spawn position is not on the 'road' mesh.";
                        }

                        // Check 2: Centered on asphalt
                        if (spawnHits.length > 0) {
                            const offset = isHorizontal ? Math.abs(spawnPosition.z - spawnZCenter) : Math.abs(spawnPosition.x - spawnXCenter);
                            if (offset > 0.3) {
                                verificationPassed = false;
                                diagnosticMsg += `\n- Check 2 Failed: Spawn position is offset from road centerline by ${offset.toFixed(2)}m (expected < 0.3m).`;
                            }
                        } else {
                            verificationPassed = false;
                            diagnosticMsg += "\n- Check 2 Failed: Could not determine road width at spawn Z/X.";
                        }

                        // Check 3: No barrier ahead
                        const barrierRay = new THREE.Raycaster(
                            new THREE.Vector3(spawnPosition.x, spawnPosition.y, spawnPosition.z),
                            roadDir,
                            0,
                            10.0
                        );
                        const barrierHits = barrierRay.intersectObjects(wallMeshes, true);
                        if (barrierHits.length > 0) {
                            verificationPassed = false;
                            diagnosticMsg += `\n- Check 3 Failed: Barrier detected ${barrierHits[0].distance.toFixed(2)}m ahead of vehicle (Object: ${barrierHits[0].object.name}).`;
                        }

                        // Check 4: Heading direction is forward (aligns with spline flow)
                        const splineTangent = this.loadedCurve ? this.loadedCurve.getTangent(0.0) : new THREE.Vector3(0, 0, -1);
                        const forwardTangent = splineTangent.clone().negate();
                        const alignment = roadDir.dot(forwardTangent);
                        if (alignment < 0.5) {
                            console.warn(`[Spawn Verification Warning] Check 4: Heading vector does not align with spline flow (dot product: ${alignment.toFixed(3)}, expected > 0.5).`);
                        }

                        if (verificationPassed) {
                            console.log(`%c[Spawn Verification Passed] 
  - Position: [${spawnPosition.x.toFixed(3)}, ${spawnPosition.y.toFixed(3)}, ${spawnPosition.z.toFixed(3)}]
  - Rotation Yaw: ${spawnRotationY.toFixed(4)} rad
  - Forward Dir: [${roadDir.x.toFixed(3)}, ${roadDir.y.toFixed(3)}, ${roadDir.z.toFixed(3)}]`, "color: #00ff00");
                        } else {
                            console.error(`[Spawn Verification Failed] Diagnostic report:${diagnosticMsg}\nResetting to default fallback.`);
                            verificationPassed = false;
                        }

                        if (!verificationPassed) {
                            // Fallback
                            spawnPosition = spawnV.clone();
                            spawnPosition.y += 0.45;
                            spawnRotationY = 0;
                        }
                    } else {
                        // Fallback
                        spawnPosition = spawnV.clone();
                        spawnPosition.y += 0.45;
                        spawnRotationY = 0;
                    }

                    // --- DYNAMIC ROAD TRACER (Yas Marina Centerline Generation) ---
                    console.log("[Road Tracer] Starting dynamic road tracing from spawnPosition:", spawnPosition, "direction:", roadDir);
                    try {
                        const tracedWaypoints = [];
                        let currentP = spawnPosition.clone();
                        // Offset slightly above the road surface to prevent casting through the floor
                        currentP.y += 0.5;
                        
                        let currentD = roadDir.clone().negate().normalize();
                        const stepSize = 20.0; // 20 meters per step
                        const maxSteps = 500;
                        const lateralAxis = new THREE.Vector3(0, 1, 0); // up
                        
                        // Helper to find valid road mesh intersections from groundMeshes
                        const checkRoadHit = (raycaster) => {
                            const intersects = raycaster.intersectObjects(groundMeshes, true);
                            for (let i = 0; i < intersects.length; i++) {
                                const hit = intersects[i];
                                if (hit.object && hit.object.material) {
                                    const mats = Array.isArray(hit.object.material) ? hit.object.material : [hit.object.material];
                                    for (let j = 0; j < mats.length; j++) {
                                        const mat = mats[j];
                                        if (mat && mat.name) {
                                            const matName = mat.name.toLowerCase();
                                            if (matName.includes('road') || matName.includes('asph')) {
                                                return hit;
                                            }
                                        }
                                    }
                                }
                            }
                            return null;
                        };
                        
                        for (let step = 0; step < maxSteps; step++) {
                            tracedWaypoints.push(currentP.clone());
                            
                            // 1. Project a candidate next point forward
                            let nextP = currentP.clone().addScaledVector(currentD, stepSize);
                            
                            // 2. Obtain perpendicular direction in XZ plane
                            const lateral = new THREE.Vector3(-currentD.z, 0, currentD.x).normalize();
                            
                            // 3. Scan laterally to find road boundaries (using binary search for high accuracy)
                            let leftLimit = -1;
                            let rightLimit = -1;
                            
                            // Binary search left limit (7 iterations = ~0.11m precision)
                            let lowL = 0;
                            let highL = 15;
                            for (let iter = 0; iter < 7; iter++) {
                                const mid = (lowL + highL) / 2;
                                const testPos = nextP.clone().addScaledVector(lateral, -mid);
                                const ray = new THREE.Raycaster(new THREE.Vector3(testPos.x, testPos.y + 10.0, testPos.z), new THREE.Vector3(0, -1, 0), 0, 25.0);
                                if (checkRoadHit(ray)) {
                                    lowL = mid;
                                } else {
                                    highL = mid;
                                }
                            }
                            leftLimit = lowL;
                            
                            // Binary search right limit (7 iterations = ~0.11m precision)
                            let lowR = 0;
                            let highR = 15;
                            for (let iter = 0; iter < 7; iter++) {
                                const mid = (lowR + highR) / 2;
                                const testPos = nextP.clone().addScaledVector(lateral, mid);
                                const ray = new THREE.Raycaster(new THREE.Vector3(testPos.x, testPos.y + 10.0, testPos.z), new THREE.Vector3(0, -1, 0), 0, 25.0);
                                if (checkRoadHit(ray)) {
                                    lowR = mid;
                                } else {
                                    highR = mid;
                                }
                            }
                            rightLimit = lowR;
                            
                            // 4. Center laterally
                            if (leftLimit !== -1 && rightLimit !== -1 && leftLimit + rightLimit > 2.0) {
                                const correction = (rightLimit - leftLimit) / 2.0;
                                nextP.addScaledVector(lateral, correction);
                            } else {
                                // If scan failed (e.g., sharp corner where projection went off-road),
                                // search in a wide 360-degree sweep to find the road
                                let bestHitPos = null;
                                let bestDot = -2;
                                
                                for (let angle = -Math.PI / 2; angle <= Math.PI / 2; angle += 0.3) {
                                    const testD = currentD.clone().applyAxisAngle(lateralAxis, angle);
                                    const testPos = currentP.clone().addScaledVector(testD, stepSize);
                                    const ray = new THREE.Raycaster(new THREE.Vector3(testPos.x, testPos.y + 10.0, testPos.z), new THREE.Vector3(0, -1, 0), 0, 25.0);
                                    const hit = checkRoadHit(ray);
                                    if (hit) {
                                        const dot = testD.dot(currentD);
                                        if (dot > bestDot) {
                                            bestDot = dot;
                                            bestHitPos = hit.point.clone();
                                        }
                                    }
                                }
                                if (bestHitPos) {
                                    nextP.copy(bestHitPos);
                                } else {
                                    console.warn(`[Road Tracer] Trace lost road at step ${step}. Aborting trace.`);
                                    break;
                                }
                            }
                            
                            // 5. Project nextP onto road surface
                            const groundRay = new THREE.Raycaster(new THREE.Vector3(nextP.x, nextP.y + 10.0, nextP.z), new THREE.Vector3(0, -1, 0), 0, 25.0);
                            const groundHit = checkRoadHit(groundRay);
                            if (groundHit) {
                                nextP.y = groundHit.point.y;
                            }
                            
                            // 6. Update direction and current point
                            currentD.subVectors(nextP, currentP).normalize();
                            currentP.copy(nextP);
                            
                            // 7. Check for loop closure
                            if (step > 40) {
                                const distToStart = currentP.distanceTo(spawnPosition);
                                if (distToStart < 25.0) {
                                    console.log(`[Road Tracer] Loop closed at step ${step}! Total distance traced: ${(step * stepSize).toFixed(1)}m`);
                                    break;
                                }
                            }
                        }
                        
                        if (tracedWaypoints.length > 50) {
                            waypoints = tracedWaypoints;
                            console.log(`[Road Tracer] Successfully generated ${waypoints.length} dynamic waypoints for Yas Marina!`);
                        } else {
                            console.error(`[Road Tracer] Tracing failed (only generated ${tracedWaypoints.length} points). Keeping default waypoints.`);
                        }
                    } catch (traceError) {
                        console.error("[Road Tracer] Critical error in dynamic road tracer:", traceError);
                    }

                    // Ground all waypoints on the road/ground meshes to match the 3D track elevation profile
                    waypoints.forEach(wp => {
                        const rayOrigin = new THREE.Vector3(wp.x, 100.0, wp.z); // safe height offset in centered space
                        const rayDir = new THREE.Vector3(0, -1, 0);
                        const raycaster = new THREE.Raycaster(rayOrigin, rayDir, 0, 200.0);
                        const intersects = raycaster.intersectObjects(groundMeshes, true);
                        if (intersects.length > 0) {
                            wp.y = intersects[0].point.y;
                        } else {
                            wp.y = spawnPosition.y; // fallback to spawn position Y if raycast misses
                        }
                    });

                    // Extract world-space triangles from all wall meshes for high-fidelity collisions
                    const wallTriangles = [];
                    wallMeshes.forEach(mesh => {
                        if (mesh.geometry) {
                            const geom = mesh.geometry;
                            const posAttr = geom.attributes.position;
                            const indexAttr = geom.index;
                            
                            mesh.updateMatrixWorld(true);
                            const matrix = mesh.matrixWorld;
                            
                            if (indexAttr) {
                                for (let i = 0; i < indexAttr.count; i += 3) {
                                    const idx0 = indexAttr.getX(i);
                                    const idx1 = indexAttr.getX(i + 1);
                                    const idx2 = indexAttr.getX(i + 2);
                                    
                                    const a = new THREE.Vector3().fromBufferAttribute(posAttr, idx0).applyMatrix4(matrix);
                                    const b = new THREE.Vector3().fromBufferAttribute(posAttr, idx1).applyMatrix4(matrix);
                                    const c = new THREE.Vector3().fromBufferAttribute(posAttr, idx2).applyMatrix4(matrix);
                                    
                                    const box = new THREE.Box3().setFromPoints([a, b, c]);
                                    const normal = new THREE.Vector3().crossVectors(
                                        new THREE.Vector3().subVectors(b, a),
                                        new THREE.Vector3().subVectors(c, a)
                                    ).normalize();
                                    
                                    wallTriangles.push({ a, b, c, box, normal });
                                }
                            } else {
                                for (let i = 0; i < posAttr.count; i += 3) {
                                    const a = new THREE.Vector3().fromBufferAttribute(posAttr, i).applyMatrix4(matrix);
                                    const b = new THREE.Vector3().fromBufferAttribute(posAttr, i + 1).applyMatrix4(matrix);
                                    const c = new THREE.Vector3().fromBufferAttribute(posAttr, i + 2).applyMatrix4(matrix);
                                    
                                    const box = new THREE.Box3().setFromPoints([a, b, c]);
                                    const normal = new THREE.Vector3().crossVectors(
                                        new THREE.Vector3().subVectors(b, a),
                                        new THREE.Vector3().subVectors(c, a)
                                    ).normalize();
                                    
                                    wallTriangles.push({ a, b, c, box, normal });
                                }
                            }
                        }
                    });
                    console.log(`Extracted ${wallTriangles.length} wall triangles for high-fidelity collision detection`);

                    this.loadedCurve = new THREE.CatmullRomCurve3(waypoints, true);
                    this.loadedWaypoints = waypoints;
                    
                    if (this.physics) {
                        this.physics.roadMesh = roadMesh; // Keep legacy roadMesh reference
                        this.physics.groundMeshes = groundMeshes; // Pass all ground meshes for height/surface detection
                        this.physics.wallMeshes = wallMeshes;     // Pass all wall meshes for horizontal collisions
                        this.physics.wallTriangles = wallTriangles; // Pass wall triangles for high-fidelity collisions
                        this.physics.spawnPosition = spawnPosition.clone(); // Pass spawn position
                        this.physics.spawnRotationY = spawnRotationY;       // Pass spawn rotation
                        
                        this._applyNewTrackCurve();
                        
                        // Override car position/rotation to spawn exactly on the road surface
                        this.car.mesh.position.copy(spawnPosition);
                        this.car.mesh.rotation.set(0, spawnRotationY, 0);
                        
                        // Reset speed and directions
                        this.physics.speed = 0;
                        this.physics.distanceTraveled = 0;
                        this.physics.moveDir = new THREE.Vector3(-Math.sin(spawnRotationY), 0, -Math.cos(spawnRotationY)).normalize();
                    }
                } else {
                    console.error("Could not find 'road' mesh in GLB");
                }
            },
            (xhr) => {
                const percent = Math.floor((xhr.loaded / xhr.total) * 100);
                console.log(`Loading Racetrack GLB: ${percent}%`);
            },
            (error) => {
                console.error('Error loading Racetrack GLB model:', error);
            }
        );
    }
}
