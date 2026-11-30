export class FourierAudio {
    constructor() {
        this.context = null;
        this.oscillator = null;
        this.gain = null;
        this.volume = 0.5;
    }

    get playing() {
        return this.oscillator !== null;
    }

    async prepare() {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (!AudioContext) throw new Error('Audio playback is not supported by this browser.');
        if (!this.context) this.context = new AudioContext();
        await this.context.resume();
        if (this.context.state !== 'running') throw new Error('Audio is suspended. Press Play to try again.');
        return this.context.sampleRate;
    }

    makeWave(model) {
        const real = new Float32Array(Math.max(2, model.harmonics + 1));
        const imag = new Float32Array(real.length);
        // Web Audio ignores the DC coefficient; the preview still displays it.
        for (let k = 1; k <= model.harmonics; k++) {
            const { amp, phase } = model.coefficients[k];
            real[k] = amp * Math.cos(phase);
            imag[k] = -amp * Math.sin(phase);
        }
        // Default peak normalization keeps derivative filters from clipping audio.
        return this.context.createPeriodicWave(real, imag);
    }

    start(model) {
        this.stop();
        const wave = this.makeWave(model);
        const oscillator = this.context.createOscillator();
        const gain = this.context.createGain();
        oscillator.setPeriodicWave(wave);
        oscillator.frequency.value = model.frequency;
        gain.gain.setValueAtTime(0, this.context.currentTime);
        gain.gain.linearRampToValueAtTime(this.volume, this.context.currentTime + 0.015);
        oscillator.connect(gain).connect(this.context.destination);
        oscillator.start();
        this.oscillator = oscillator;
        this.gain = gain;
    }

    update(model) {
        if (!this.playing) return;
        this.oscillator.setPeriodicWave(this.makeWave(model));
        this.oscillator.frequency.setTargetAtTime(model.frequency, this.context.currentTime, 0.01);
    }

    setVolume(value) {
        this.volume = value;
        if (this.gain) this.gain.gain.setTargetAtTime(value, this.context.currentTime, 0.01);
    }

    stop() {
        if (!this.oscillator) return;
        const oscillator = this.oscillator;
        const gain = this.gain;
        const now = this.context.currentTime;
        gain.gain.cancelScheduledValues(now);
        gain.gain.setTargetAtTime(0, now, 0.005);
        oscillator.stop(now + 0.03);
        oscillator.onended = () => {
            oscillator.disconnect();
            gain.disconnect();
        };
        this.oscillator = null;
        this.gain = null;
    }
}
