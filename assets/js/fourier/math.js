export const SAMPLE_COUNT = 1024;
// Exclude the sample Nyquist bin, whose amplitude convention is different.
export const MAX_HARMONICS = SAMPLE_COUNT / 2 - 1;
export const TWO_PI = 2 * Math.PI;

export function wrapPhase(phase) {
    return ((phase % TWO_PI) + TWO_PI) % TWO_PI;
}

export function harmonicLimit(frequency, sampleRate = 44100) {
    return Math.max(0, Math.min(MAX_HARMONICS,
        Math.floor(20000 / frequency), Math.ceil(sampleRate / (2 * frequency)) - 1));
}

// Trigonometric recurrence avoids evaluating sin/cos for every input sample.
export function analyze(samples) {
    const count = samples.length;
    const coefficients = [{ amp: samples.reduce((sum, x) => sum + x, 0) / count, phase: 0 }];
    for (let k = 1; k <= Math.min(MAX_HARMONICS, Math.floor((count - 1) / 2)); k++) {
        const angle = TWO_PI * k / count;
        const cosStep = Math.cos(angle);
        const sinStep = Math.sin(angle);
        let cos = 1;
        let sin = 0;
        let real = 0;
        let imag = 0;
        for (const value of samples) {
            real += value * cos;
            imag += value * sin;
            const nextCos = cos * cosStep - sin * sinStep;
            sin = sin * cosStep + cos * sinStep;
            cos = nextCos;
        }
        real *= 2 / count;
        imag *= 2 / count;
        const amp = Math.hypot(real, imag);
        coefficients.push(amp < 1e-10 ? { amp: 0, phase: 0 }
            : { amp, phase: wrapPhase(Math.atan2(-imag, real)) });
    }
    return coefficients;
}

export function synthesize(coefficients, maxK, count = SAMPLE_COUNT) {
    const samples = new Float64Array(count).fill(coefficients[0]?.amp || 0);
    for (let k = 1; k <= Math.min(maxK, coefficients.length - 1); k++) {
        const { amp, phase } = coefficients[k];
        if (!amp) continue;
        const step = TWO_PI * k / count;
        const cosStep = Math.cos(step);
        const sinStep = Math.sin(step);
        let cos = Math.cos(phase);
        let sin = Math.sin(phase);
        for (let n = 0; n < count; n++) {
            samples[n] += amp * cos;
            const nextCos = cos * cosStep - sin * sinStep;
            sin = sin * cosStep + cos * sinStep;
            cos = nextCos;
        }
    }
    return samples;
}

export function preset(name) {
    return Float64Array.from({ length: SAMPLE_COUNT }, (_, n) => {
        const t = n / SAMPLE_COUNT;
        switch (name) {
            case 'sine': return Math.sin(TWO_PI * t);
            case 'square': return t < 0.5 ? 1 : -1;
            case 'saw': return 2 * (t - Math.floor(t + 0.5));
            // A periodic triangle crossing zero at both ends of the period.
            case 'triangle': return 2 / Math.PI * Math.asin(Math.sin(TWO_PI * t));
            default: return 0;
        }
    });
}

export function filterCoefficients(coefficients, maxK, frequency, kind) {
    return coefficients.map((coefficient, k) => {
        // Discard hidden harmonics: the filter operates on the visible waveform.
        if (k === 0 || k > maxK || coefficient.amp === 0) return { amp: 0, phase: 0 };
        const omega = TWO_PI * k * frequency;
        return {
            amp: kind === 'derivative' ? coefficient.amp * omega : coefficient.amp / omega,
            phase: wrapPhase(coefficient.phase + (kind === 'derivative' ? Math.PI / 2 : -Math.PI / 2))
        };
    });
}
