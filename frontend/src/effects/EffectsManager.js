// src/effects/EffectsManager.js
import * as THREE from 'three';

class AudioEngine {
    constructor() {
        this.ctx = null;
        this.lastScrapeTime = 0;
    }

    init() {
        if (this.ctx) return;
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (AudioContext) {
            this.ctx = new AudioContext();
        }
    }

    playCrash(intensity) {
        this.init();
        if (!this.ctx) return;
        if (this.ctx.state === 'suspended') {
            this.ctx.resume();
        }

        const duration = intensity === 'hard' ? 0.6 : 0.35;
        const volume = intensity === 'hard' ? 0.75 : 0.35;

        const bufferSize = this.ctx.sampleRate * duration;
        const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
            data[i] = Math.random() * 2 - 1;
        }

        const noise = this.ctx.createBufferSource();
        noise.buffer = buffer;

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(intensity === 'hard' ? 190 : 300, this.ctx.currentTime);
        filter.Q.setValueAtTime(1.8, this.ctx.currentTime);

        const gainNode = this.ctx.createGain();
        gainNode.gain.setValueAtTime(volume, this.ctx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);

        noise.connect(filter);
        filter.connect(gainNode);
        gainNode.connect(this.ctx.destination);

        noise.start();
    }

    playScrape() {
        this.init();
        if (!this.ctx) return;
        if (this.ctx.state === 'suspended') {
            this.ctx.resume();
        }

        const now = this.ctx.currentTime;
        if (now - this.lastScrapeTime < 0.08) return;
        this.lastScrapeTime = now;

        const duration = 0.08;
        const bufferSize = this.ctx.sampleRate * duration;
        const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
            data[i] = Math.random() * 2 - 1;
        }

        const noise = this.ctx.createBufferSource();
        noise.buffer = buffer;

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(600, this.ctx.currentTime);
        filter.Q.setValueAtTime(4.5, this.ctx.currentTime);

        const gainNode = this.ctx.createGain();
        gainNode.gain.setValueAtTime(0.08, this.ctx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);

        noise.connect(filter);
        filter.connect(gainNode);
        gainNode.connect(this.ctx.destination);

        noise.start();
    }
}

class SparkEmitter {
    constructor(scene) {
        this.scene = scene;
        this.maxSparks = 200;
        this.particles = [];

        this.geometry = new THREE.BufferGeometry();
        this.positions = new Float32Array(this.maxSparks * 3);
        this.colors = new Float32Array(this.maxSparks * 3);

        this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
        this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));

        this.material = new THREE.PointsMaterial({
            size: 0.35,
            vertexColors: true,
            blending: THREE.AdditiveBlending,
            transparent: true,
            depthWrite: false
        });

        this.points = new THREE.Points(this.geometry, this.material);
        this.scene.add(this.points);
    }

    emit(position, normal, intensity) {
        const count = intensity === 'hard' ? 55 : (intensity === 'medium' ? 25 : 6);
        const speed = intensity === 'hard' ? 11 : (intensity === 'medium' ? 7 : 3.5);

        for (let i = 0; i < count; i++) {
            let p = this.particles.find(x => !x.active);
            if (!p) {
                if (this.particles.length < this.maxSparks) {
                    p = { active: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), life: 0, maxLife: 0 };
                    this.particles.push(p);
                } else {
                    p = this.particles.reduce((oldest, current) => current.life < oldest.life ? current : oldest);
                }
            }

            p.active = true;
            p.pos.copy(position);
            p.pos.x += (Math.random() - 0.5) * 0.15;
            p.pos.y += (Math.random() - 0.5) * 0.08;
            p.pos.z += (Math.random() - 0.5) * 0.15;

            const spread = new THREE.Vector3(
                (Math.random() - 0.5) * 0.82,
                Math.random() * 0.5 + 0.15,
                (Math.random() - 0.5) * 0.82
            );
            p.vel.copy(normal).multiplyScalar(0.35).add(spread).normalize().multiplyScalar(Math.random() * speed + 1);
            p.life = 1.0;
            p.maxLife = Math.random() * 0.35 + 0.15;
        }
    }

    update(dt) {
        const posAttr = this.geometry.attributes.position;
        const colAttr = this.geometry.attributes.color;

        for (let i = 0; i < this.maxSparks; i++) {
            const p = this.particles[i];
            if (p && p.active) {
                p.life -= dt / p.maxLife;
                if (p.life <= 0) {
                    p.active = false;
                    posAttr.setXYZ(i, 99999, 99999, 99999);
                } else {
                    p.vel.y -= 9.8 * dt; // gravity
                    p.pos.addScaledVector(p.vel, dt);
                    posAttr.setXYZ(i, p.pos.x, p.pos.y, p.pos.z);

                    const r = p.life > 0.4 ? 1.0 : p.life * 2.5;
                    const g = Math.max(0, p.life - 0.25) * 1.1;
                    const b = Math.max(0, p.life - 0.55) * 0.7;
                    colAttr.setXYZ(i, r, g, b);
                }
            } else {
                posAttr.setXYZ(i, 99999, 99999, 99999);
            }
        }

        posAttr.needsUpdate = true;
        colAttr.needsUpdate = true;
    }
}

export class EffectsManager {
    constructor(scene) {
        this.scene = scene;
        this.sparks = new SparkEmitter(scene);
        this.audio = new AudioEngine();

        this.shakeTime = 0;
        this.maxShakeTime = 0;
        this.shakeIntensity = 0;
        this.cameraOffset = new THREE.Vector3();
    }

    triggerCollision(collision) {
        const { point, normal, intensity } = collision;

        if (intensity === 'scrape') {
            this.audio.playScrape();
        } else {
            this.audio.playCrash(intensity);
        }

        this.sparks.emit(point, normal, intensity);

        if (intensity === 'hard') {
            this.triggerCameraShake(0.38, 0.42);
        } else if (intensity === 'medium') {
            this.triggerCameraShake(0.22, 0.18);
        } else if (intensity === 'scrape') {
            this.triggerCameraShake(0.04, 0.04);
        }
    }

    triggerCameraShake(duration, intensity) {
        this.shakeTime = duration;
        this.maxShakeTime = duration;
        this.shakeIntensity = intensity;
    }

    update(dt) {
        this.sparks.update(dt);

        if (this.shakeTime > 0) {
            this.shakeTime -= dt;
            const factor = this.shakeTime / this.maxShakeTime;
            const currentIntensity = this.shakeIntensity * factor;
            this.cameraOffset.set(
                (Math.random() - 0.5) * currentIntensity,
                (Math.random() - 0.5) * currentIntensity,
                (Math.random() - 0.5) * currentIntensity
            );
        } else {
            this.cameraOffset.set(0, 0, 0);
        }
    }
}
