// src/audio/AudioSynthesizer.js
/**
 * AudioSynthesizer – generates real-time synthesized racing game sounds
 * (engine pitch/roar, tire squeal, wind noise) using browser Web Audio API.
 * Zero external assets required.
 */
export class AudioSynthesizer {
    constructor() {
        this.ctx = null;
        this.started = false;

        // Nodes
        this.engineOsc1 = null;
        this.engineOsc2 = null;
        this.engineGain = null;
        this.engineFilter = null;

        this.squealOsc = null;
        this.squealGain = null;

        this.windSource = null;
        this.windGain = null;
        this.windFilter = null;
    }

    init() {
        if (this.ctx) return;
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (!AudioContext) return;
        this.ctx = new AudioContext();
    }

    start() {
        this.init();
        if (!this.ctx || this.started) return;
        this.started = true;

        // Resume AudioContext on any keyboard interaction
        if (this.ctx.state === 'suspended') {
            const resumeCtx = () => {
                if (this.ctx && this.ctx.state === 'suspended') {
                    this.ctx.resume();
                }
            };
            window.addEventListener('keydown', resumeCtx, { once: true });
            window.addEventListener('mousedown', resumeCtx, { once: true });
        }

        const now = this.ctx.currentTime;

        // 1. ENGINE SYNTH
        // Osc 1: Sawtooth for raw high-rpm engine rasp
        this.engineOsc1 = this.ctx.createOscillator();
        this.engineOsc1.type = 'sawtooth';
        
        // Osc 2: Triangle at half frequency (octave below) for low-end exhaust rumble
        this.engineOsc2 = this.ctx.createOscillator();
        this.engineOsc2.type = 'triangle';
        
        // Lowpass filter to shape the tone and make it throatier
        this.engineFilter = this.ctx.createBiquadFilter();
        this.engineFilter.type = 'lowpass';
        this.engineFilter.Q.setValueAtTime(2.5, now);

        this.engineGain = this.ctx.createGain();
        this.engineGain.gain.setValueAtTime(0.0, now);

        this.engineOsc1.connect(this.engineFilter);
        this.engineOsc2.connect(this.engineFilter);
        this.engineFilter.connect(this.engineGain);
        this.engineGain.connect(this.ctx.destination);

        this.engineOsc1.start(now);
        this.engineOsc2.start(now);

        // 2. TIRE SQUEAL SYNTH
        this.squealOsc = this.ctx.createOscillator();
        this.squealOsc.type = 'sine';
        this.squealOsc.frequency.setValueAtTime(850, now);

        this.squealGain = this.ctx.createGain();
        this.squealGain.gain.setValueAtTime(0.0, now);

        this.squealOsc.connect(this.squealGain);
        this.squealGain.connect(this.ctx.destination);
        this.squealOsc.start(now);

        // 3. WIND NOISE SYNTH
        // Generate a 2-second white noise buffer
        const bufferSize = this.ctx.sampleRate * 2;
        const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
            data[i] = Math.random() * 2 - 1;
        }

        this.windSource = this.ctx.createBufferSource();
        this.windSource.buffer = buffer;
        this.windSource.loop = true;

        this.windFilter = this.ctx.createBiquadFilter();
        this.windFilter.type = 'bandpass';
        this.windFilter.Q.setValueAtTime(1.0, now);

        this.windGain = this.ctx.createGain();
        this.windGain.gain.setValueAtTime(0.0, now);

        this.windSource.connect(this.windFilter);
        this.windFilter.connect(this.windGain);
        this.windGain.connect(this.ctx.destination);
        
        this.windSource.start(now);
    }

    /**
     * Update synthesizer parameters based on physics states.
     * @param {number} rpm
     * @param {number} speed m/s
     * @param {number} throttle 0..100
     * @param {number} driftFactor 0..1 (intensity of lateral slip)
     */
    update(rpm, speed, throttle, driftFactor) {
        if (!this.started) {
            this.start();
            return;
        }
        if (this.ctx.state === 'suspended') return;

        const now = this.ctx.currentTime;

        // ── Engine ──
        // Scale pitch dynamically with RPM
        const baseFreq = 42 + (rpm / 12000) * 175;
        this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.05);
        this.engineOsc2.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.05);

        // Shape lowpass filter to open up at high throttle/RPM
        const cutoff = 280 + (rpm / 12000) * 1100 + (throttle / 100) * 600;
        this.engineFilter.frequency.setTargetAtTime(cutoff, now, 0.05);

        // Adjust gain based on RPM and throttle
        const engineVol = 0.05 + (rpm / 12000) * 0.12 + (throttle / 100) * 0.07;
        this.engineGain.gain.setTargetAtTime(engineVol, now, 0.05);

        // ── Tire Squeal ──
        // Play squeal only when drifting or sliding past grip limit
        const squealVol = Math.min(0.18, driftFactor * 0.38);
        this.squealGain.gain.setTargetAtTime(squealVol, now, 0.06);

        // Modulate frequency to sound like sliding rubber scraping
        const squealFreq = 820 + driftFactor * 220 + Math.sin(now * 60) * 25;
        this.squealOsc.frequency.setTargetAtTime(squealFreq, now, 0.04);

        // ── Wind Noise ──
        // Scales volume and filter width with vehicle velocity
        const speedRatio = speed / 80.0; // maxSpeed = 80
        const windVol = Math.min(0.15, speedRatio * 0.15);
        this.windGain.gain.setTargetAtTime(windVol, now, 0.1);

        const windCutoff = 120 + speedRatio * 420;
        this.windFilter.frequency.setTargetAtTime(windCutoff, now, 0.15);
    }
}
