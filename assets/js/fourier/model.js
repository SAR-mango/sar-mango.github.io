import { analyze, harmonicLimit, preset, SAMPLE_COUNT, synthesize, filterCoefficients } from './math.js';
import { sampleExpression } from './expr.js';

export class FourierModel {
    constructor() {
        this.frequency = 440;
        this.sampleRate = 44100;
        this.harmonics = harmonicLimit(this.frequency);
        this.drawing = new Float64Array(SAMPLE_COUNT);
        this.coefficients = analyze(this.drawing);
        this.showDrawing = true;
        this.hasWaveform = false;
    }

    get limit() {
        return harmonicLimit(this.frequency, this.sampleRate);
    }

    setFrequency(value) {
        this.frequency = Math.max(20, Math.min(20000, value));
        this.setHarmonics(this.harmonics);
    }

    setHarmonics(value) {
        this.harmonics = Math.max(0, Math.min(this.limit, Math.floor(value)));
    }

    setDrawing(samples) {
        this.drawing = samples;
        // Keep the full analysis so increasing K immediately reveals new terms.
        this.coefficients = analyze(samples);
        this.showDrawing = true;
        this.hasWaveform = true;
    }

    clear() {
        this.setDrawing(new Float64Array(SAMPLE_COUNT));
        this.hasWaveform = false;
    }

    setPreset(name) {
        this.setDrawing(preset(name));
        if (name === 'square' || name === 'saw') this.normalizePeak();
    }

    setExpression(source) {
        this.setDrawing(sampleExpression(source, 1 / this.frequency));
    }

    editCoefficient(k, patch) {
        this.coefficients[k] = { ...this.coefficients[k], ...patch };
        this.showDrawing = false;
        this.hasWaveform = true;
    }

    preview() {
        return synthesize(this.coefficients, this.harmonics);
    }

    beginDrawing() {
        if (!this.showDrawing) this.drawing = this.preview();
        this.showDrawing = true;
        this.hasWaveform = true;
    }

    normalize() {
        const hadWaveform = this.hasWaveform;
        if (this.showDrawing) {
            const mean = this.drawing.reduce((sum, x) => sum + x, 0) / SAMPLE_COUNT;
            const centered = this.drawing.map(x => x - mean);
            const peak = Math.max(...centered.map(Math.abs));
            this.setDrawing(centered.map(x => peak > 1e-12 ? x / peak : 0));
        } else {
            const withoutDC = this.coefficients.map((c, k) => k === 0 ? { amp: 0, phase: 0 } : c);
            const samples = synthesize(withoutDC, this.harmonics);
            const peak = Math.max(...samples.map(Math.abs));
            this.coefficients = withoutDC.map(c => ({ ...c, amp: peak > 1e-12 ? c.amp / peak : 0 }));
        }
        this.hasWaveform = hadWaveform;
    }

    waveformPeak() {
        let peak = Math.max(...this.preview().map(Math.abs));
        if (this.showDrawing) peak = Math.max(peak, ...this.drawing.map(Math.abs));
        return peak;
    }

    normalizationReason(minPeak, maxPeak = 1) {
        const peak = this.waveformPeak();
        if (peak <= 1e-12) return null;
        if (peak < minPeak) return 'too-small';
        if (peak > maxPeak + 1e-12) return 'out-of-bounds';
        return null;
    }

    normalizePeak(maxPeak = 1) {
        const peak = this.waveformPeak();
        if (peak <= 1e-12) return;
        // Scale the whole waveform, including DC and hidden harmonics.
        const scale = maxPeak / peak;
        this.coefficients = this.coefficients.map(c => ({ ...c, amp: c.amp * scale }));
        if (this.showDrawing) this.drawing = this.drawing.map(value => value * scale);
    }

    autoNormalize(minPeak, maxPeak = 1) {
        if (this.normalizationReason(minPeak, maxPeak) === null) return false;
        this.normalizePeak(maxPeak);
        return true;
    }

    filter(kind) {
        const next = filterCoefficients(this.coefficients, this.harmonics, this.frequency, kind);
        if (next.some(c => !Number.isFinite(c.amp))) throw new Error('Normalize the waveform before applying another filter.');
        this.coefficients = next;
        this.showDrawing = false;
    }
}
