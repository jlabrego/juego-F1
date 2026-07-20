import * as THREE from 'three';

export class Engine {
    constructor(containerId) {
        this.container = document.getElementById(containerId);

        this.scene = new THREE.Scene();

        // Camera: fills the parent container
        let width = this.container.clientWidth;
        let height = this.container.clientHeight;
        if (!width || !height) {
            width = Math.max(300, window.innerWidth * 0.38);
            height = Math.max(200, window.innerHeight * 0.42);
        }
        this.camera = new THREE.PerspectiveCamera(65, width / height, 0.1, 2500);

        this.renderer = new THREE.WebGLRenderer({ antialias: true });
        this.renderer.setSize(width, height);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1.1;
        this.container.appendChild(this.renderer.domElement);

        // Lighting
        const ambient = new THREE.AmbientLight(0xffffff, 0.55);
        this.scene.add(ambient);

        const sun = new THREE.DirectionalLight(0xfff5e0, 1.2);
        sun.position.set(80, 120, 60);
        sun.castShadow = true;
        sun.shadow.mapSize.set(2048, 2048);
        sun.shadow.camera.near = 0.5;
        sun.shadow.camera.far = 500;
        sun.shadow.camera.left = -150;
        sun.shadow.camera.right = 150;
        sun.shadow.camera.top = 150;
        sun.shadow.camera.bottom = -150;
        this.scene.add(sun);

        // Hemisphere light for sky/ground color
        const hemi = new THREE.HemisphereLight(0x87ceeb, 0x3e7a35, 0.4);
        this.scene.add(hemi);

        window.addEventListener('resize', this._onResize.bind(this));

        // Trigger delayed resize to guarantee container coordinates are evaluated after CSS layout paints
        setTimeout(() => this._onResize(), 150);
    }

    _onResize() {
        const width = this.container.clientWidth || Math.max(300, window.innerWidth * 0.38);
        const height = this.container.clientHeight || Math.max(200, window.innerHeight * 0.42);
        this.camera.aspect = width / height;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(width, height);
    }

    render() {
        this.renderer.render(this.scene, this.camera);
    }
}
