// Run with Node 22+: node tests/fourier.mjs
import * as math from '../assets/js/fourier/math.js';
import { sampleExpression } from '../assets/js/fourier/expr.js';
import { FourierModel } from '../assets/js/fourier/model.js';
import { FourierAudio } from '../assets/js/fourier/audio.js';
import { magnitudeToPosition, positionToMagnitude, formatPhasePi, logMagnitudeGrid, snapPhasePosition } from '../assets/js/fourier/view.js';
import { captureSnapshot, restoreSnapshot, validateSnapshot, encodeSnapshot, decodeSnapshot } from '../assets/js/fourier/share.js';

const results = [];
function test(name, run) {
    run();
    results.push(name);
}
function assert(condition, message) {
    if (!condition) throw new Error(message);
}
function close(actual, expected, tolerance = 1e-8) {
    assert(Math.abs(actual - expected) < tolerance, `${actual} does not equal ${expected}`);
}
function sameSamples(actual, expected, tolerance = 1e-8) {
    assert(actual.length === expected.length, 'Sample lengths differ');
    actual.forEach((value, index) => close(value, expected[index], tolerance));
}

test('Phase snaps within four percent of every quarter-cycle grid line', () => {
    for (const line of [0, 0.25, 0.5, 0.75, 1]) {
        for (const offset of [-0.039, 0, 0.039]) {
            const position = Math.max(0, Math.min(1, line + offset));
            close(snapPhasePosition(position), line);
        }
        for (const offset of [-0.041, 0.041]) {
            const position = line + offset;
            if (position >= 0 && position <= 1) close(snapPhasePosition(position), position);
        }
    }
});

test('Log magnitude maps decades to equal spacing and preserves zero', () => {
    close(magnitudeToPosition(1, true), 1);
    close(magnitudeToPosition(0.1, true), 2 / 3);
    close(magnitudeToPosition(0.01, true), 1 / 3);
    close(magnitudeToPosition(0, true), 0);
    close(positionToMagnitude(0, true), 0);
    for (const magnitude of [0.005, 0.01, 0.1, 0.7, 1]) {
        close(positionToMagnitude(magnitudeToPosition(magnitude, true), true), magnitude);
        close(magnitudeToPosition(magnitude, false), magnitude);
    }
});

test('Phase display uses fractions and multiples of π', () => {
    assert(formatPhasePi(0) === '0', 'Zero phase');
    assert(formatPhasePi(Math.PI / 2) === 'π/2', 'Quarter cycle');
    assert(formatPhasePi(Math.PI) === 'π', 'Half cycle');
    assert(formatPhasePi(3 * Math.PI / 2) === '3π/2', 'Three-quarter cycle');
    assert(formatPhasePi(2 * Math.PI) === '2π', 'Full cycle');
    assert(formatPhasePi(0.123).endsWith('π'), 'Arbitrary phase should use π');
});

test('Log grid places major decades and logarithmic minor divisions correctly', () => {
    const lines = logMagnitudeGrid();
    const major = lines.filter(line => line.major);
    assert(major.length === 2, 'Expected two interior decade lines');
    close(major[0].position, 1 / 3);
    close(major[1].position, 2 / 3);
    const positions = lines.map(line => line.position);
    for (const amplitude of [0.002, 0.009, 0.02, 0.09, 0.2, 0.9]) {
        assert(positions.some(p => Math.abs(p - magnitudeToPosition(amplitude, true)) < 1e-10), 'Missing minor division');
    }
    assert(lines.length === 26, 'Expected decade subdivisions across three decades');
});

test('Sine analysis and synthesis preserve amplitude and phase', () => {
    const samples = Float64Array.from({ length: math.SAMPLE_COUNT }, (_, n) =>
        0.2 + 0.7 * Math.cos(math.TWO_PI * 7 * n / math.SAMPLE_COUNT + 1.2));
    const coefficients = math.analyze(samples);
    close(coefficients[0].amp, 0.2);
    close(coefficients[7].amp, 0.7);
    close(coefficients[7].phase, 1.2);
    sameSamples(math.synthesize(coefficients, 40), samples);
});

test('Frequency and sample-rate limits never allow aliased analysis bins', () => {
    close(math.harmonicLimit(20), 511);
    close(math.harmonicLimit(440), 45);
    close(math.harmonicLimit(20000, 32000), 0);
    close(math.harmonicLimit(1000, 32000), 15);
    const coefficients = math.analyze(Float64Array.from({ length: 1024 }, (_, n) => Math.sin(math.TWO_PI * 24 * n / 1024)));
    close(coefficients[24].amp, 1);
    assert(coefficients.length === 512 && !coefficients[1000], 'Aliased harmonic was analyzed');
});

test('Increasing K reveals drawn harmonics; frequency changes retain manual edits', () => {
    const model = new FourierModel();
    model.setHarmonics(1);
    model.setDrawing(math.preset('square'));
    const fundamental = model.coefficients[1].amp;
    assert(fundamental > 1.27, 'Square fundamental was clipped to slider range');
    const first = model.preview();
    model.setHarmonics(7);
    assert(model.coefficients[3].amp > 0.42, 'New harmonics were lost');
    assert(model.preview().some((value, n) => Math.abs(value - first[n]) > 0.1), 'Preview did not update');
    model.editCoefficient(3, { amp: 0.234, phase: 1.4 });
    model.setFrequency(880);
    close(model.coefficients[3].amp, 0.234);
    close(model.coefficients[3].phase, 1.4);
    model.setHarmonics(1);
    model.setHarmonics(7);
    close(model.coefficients[3].amp, 0.234);
});

test('Triangle has zero period endpoints and quarter-period extrema', () => {
    const samples = math.preset('triangle');
    close(samples[0], 0);
    close(samples[256], 1);
    close(samples[512], 0);
    close(samples[768], -1);
    // The plot closes [0,T) by repeating the first sample at T.
    close(samples[math.SAMPLE_COUNT % samples.length], 0);
    assert(Math.abs(samples[1023]) < 0.004, 'Triangle is discontinuous at the seam');
});

test('Square and saw presets fit unit amplitude including Gibbs ringing', () => {
    for (const name of ['square', 'saw']) {
        const model = new FourierModel();
        const original = math.analyze(math.preset(name));
        model.setPreset(name);
        close(Math.max(...model.preview().map(Math.abs)), 1);
        assert(Math.max(...model.drawing.map(Math.abs)) < 1, 'Preset should leave room for ringing');
        assert(model.normalizationReason(0.04) === null, 'Preset should not warn about overshoot');
        for (let k = 1; k <= model.harmonics; k++) close(model.coefficients[k].phase, original[k].phase);
        for (const harmonics of [1, 3, 9, 45]) {
            model.setHarmonics(harmonics);
            model.setPreset(name);
            close(model.waveformPeak(), 1);
            assert(model.normalizationReason(0.04) === null, 'Preset should fit at the selected harmonic count');
        }
    }
});

test('Derivative and integral have correct time scaling, sign, and DC handling', () => {
    const model = new FourierModel();
    model.setPreset('sine');
    model.editCoefficient(0, { amp: 0.5 });
    model.filter('derivative');
    close(model.coefficients[0].amp, 0);
    close(model.coefficients[1].amp, math.TWO_PI * 440);
    close(model.coefficients[1].phase, 0);
    model.filter('integral');
    sameSamples(model.preview(), math.preset('sine'));
    model.filter('integral');
    close(model.coefficients[1].amp, 1 / (math.TWO_PI * 440));
    close(model.coefficients[1].phase, Math.PI);
    const filtered = model.preview();
    close(filtered[0], -1 / (math.TWO_PI * 440));
});

test('Filtering discards excluded harmonics so increasing K cannot revive unfiltered terms', () => {
    const model = new FourierModel();
    model.setPreset('square');
    model.setHarmonics(1);
    model.filter('derivative');
    model.setHarmonics(9);
    close(model.coefficients[3].amp, 0);
});

test('Filters keep the phase of zero-amplitude harmonics at zero', () => {
    for (const kind of ['derivative', 'integral']) {
        const model = new FourierModel();
        model.setPreset('sine');
        model.filter(kind);
        model.coefficients.slice(2).forEach(c => {
            close(c.amp, 0);
            close(c.phase, 0);
        });
    }
});

test('A LaTeX sine over one period matches the sine preset', () => {
    const sources = [
        String.raw`\sin(2\pi t/T_0)`,
        String.raw`\sin(2\pi t/T_{0})`,
        String.raw`$\sin(2\pi t/T_0)$`,
        String.raw`\sin\left(2\pi t/T_0\right)`,
        String.raw`\sin\left(2\pi\frac{t}{T_0}\right)`,
        String.raw`\sin(2\pi f_0 t)`,
        String.raw`\sin(\omega_0 t)`,
        String.raw`\sin(\omega t)`,
        'sin(2*pi*t/T_0)',
        'sin(2*pi*t/T0)',
        'sin(2πt/T₀)'
    ];
    for (const hz of [20, 440, 20000]) {
        for (const source of sources) {
            sameSamples(sampleExpression(source, 1 / hz), math.preset('sine'), 1e-9);
        }
    }
});

test('More complicated LaTeX is sampled on the same time base', () => {
    const period = 1 / 440;
    const count = math.SAMPLE_COUNT;
    const half = sampleExpression(String.raw`\frac{1}{2}\sin(2\pi t/T_0)`, period);
    const powered = sampleExpression(String.raw`\sin^2(2\pi t/T_0)`, period);
    const damped = sampleExpression(String.raw`\mathrm{e}^{-t/T_0}\sin(2\pi t/T_0)`, period);
    const parabola = sampleExpression(String.raw`\frac{t}{T_0}\left(1-\frac{t}{T_0}\right)`, period);
    for (let n = 0; n < count; n++) {
        const x = n / count;
        close(half[n], 0.5 * Math.sin(math.TWO_PI * x), 1e-9);
        close(powered[n], Math.sin(math.TWO_PI * x) ** 2, 1e-9);
        close(damped[n], Math.exp(-x) * Math.sin(math.TWO_PI * x), 1e-9);
        close(parabola[n], x * (1 - x), 1e-9);
    }
    sameSamples(sampleExpression(String.raw`\begin{cases} 1 & 0 \le t < T_0/2 \\ -1 & \text{otherwise} \end{cases}`, period), math.preset('square'));
    close(sampleExpression(String.raw`\ln(e)`, period)[0], 1, 1e-12);
    close(sampleExpression(String.raw`\log_{10}(10)`, period)[0], 1, 1e-12);
    close(sampleExpression(String.raw`\frac12`, period)[0], 0.5, 1e-12);
    close(sampleExpression('-t^2', period)[count / 2], -((period / 2) ** 2), 1e-12);
    close(sampleExpression('(-t)^2', period)[count / 2], (period / 2) ** 2, 1e-12);
});

test('Indicator intervals follow open, closed, and half-open brackets', () => {
    const period = 1 / 100;
    const count = math.SAMPLE_COUNT;
    const half = count / 2;
    const sample = (source, index) => sampleExpression(source, period)[index];
    const closed = String.raw`I_{[0, T_0/2]}(t)`;
    const open = String.raw`I_{(0, T_0/2)}(t)`;
    const rightOpen = String.raw`I_{[0, T_0/2)}(t)`;
    const leftOpen = String.raw`I_{(0, T_0/2]}(t)`;
    close(sample(closed, 0), 1);
    close(sample(closed, half), 1);
    close(sample(closed, half + 1), 0);
    close(sample(open, 0), 0);
    close(sample(open, 1), 1);
    close(sample(open, half - 1), 1);
    close(sample(open, half), 0);
    close(sample(rightOpen, 0), 1);
    close(sample(rightOpen, half - 1), 1);
    close(sample(rightOpen, half), 0);
    close(sample(leftOpen, 0), 0);
    close(sample(leftOpen, half), 1);
    close(sample(leftOpen, half + 1), 0);
    sameSamples(sampleExpression(String.raw`2I_{[0, T_0/2)}(t)-1`, period), math.preset('square'));
    for (const source of [
        String.raw`\mathrm{I}_{[0, T_0/2)}(t)`,
        String.raw`\mathbf{1}_{[0, T_0/2)}(t)`,
        String.raw`1_{[0, T_0/2)}(t)`,
        String.raw`I_{\left[0, T_0/2\right)}(t)`,
        String.raw`I_{[0; T_0/2)}(t)`
    ]) sameSamples(sampleExpression(source, period), sampleExpression(rightOpen, period));
    sameSamples(sampleExpression(String.raw`I_{[0, 1/2]}(t/T_0)`, period), sampleExpression(closed, period));
    const pulse = sampleExpression(String.raw`I_{[T_0/4, 3 T_0/4]}(t)`, period);
    close(pulse[0], 0);
    close(pulse[count / 4], 1);
    close(pulse[count / 2], 1);
    close(pulse[3 * count / 4], 1);
    close(pulse[3 * count / 4 + 1], 0);
    sampleExpression(String.raw`I_{[T_0, 2 T_0]}(t)`, period).forEach(value => close(value, 0));
    let rejected = false;
    try { sampleExpression(String.raw`I_{[0]}(t)`, period); } catch { rejected = true; }
    assert(rejected, 'An interval needs two endpoints');
    rejected = false;
    try { sampleExpression(String.raw`I_{[0, 1]}(t, t)`, period); } catch { rejected = true; }
    assert(rejected, 'The indicator accepted two arguments');
});

test('Sums and the imaginary unit j produce real waveforms', () => {
    const period = 1 / 440;
    const count = math.SAMPLE_COUNT;
    sameSamples(sampleExpression(String.raw`\sum_{k=1}^{1} \sin(2\pi k t/T_0)`, period), math.preset('sine'), 1e-9);
    const partial = sampleExpression(String.raw`\sum_{k=1}^{3} \sin(2\pi k t/T_0)/k`, period);
    for (let n = 0; n < count; n++) {
        let expected = 0;
        for (let k = 1; k <= 3; k++) expected += Math.sin(math.TWO_PI * k * n / count) / k;
        close(partial[n], expected, 1e-9);
    }
    sameSamples(sampleExpression(String.raw`\Im(\exp(j 2\pi t/T_0))`, period), math.preset('sine'), 1e-8);
    const cosine = sampleExpression(String.raw`\Re(\exp(j 2\pi t/T_0))`, period);
    for (let n = 0; n < count; n++) close(cosine[n], Math.cos(math.TWO_PI * n / count), 1e-8);
    sameSamples(
        sampleExpression(String.raw`(\exp(j 2\pi t/T_0)+\exp(-j 2\pi t/T_0))/2`, period),
        cosine,
        1e-8
    );
    sampleExpression('j*j', period).forEach(value => close(value, -1, 1e-12));
    sampleExpression(String.raw`\sum_{k=-2}^{2} k`, period).forEach(value => close(value, 0));
    sampleExpression(String.raw`\sum_{n=1}^{3} \sum_{k=1}^{n} k`, period).forEach(value => close(value, 10));
    sampleExpression('sum_{k=1}^{3} k', period).forEach(value => close(value, 6));
    sampleExpression(String.raw`\mathrm{j}*\mathrm{j}`, period).forEach(value => close(value, -1, 1e-12));
    let rejected = false;
    try { sampleExpression(String.raw`\exp(j 2\pi t/T_0)`, period); } catch (error) {
        rejected = error.message.includes('complex');
    }
    assert(rejected, 'A complex waveform was accepted');
    rejected = false;
    try { sampleExpression(String.raw`\sum_{k=1}^{20000} 1`, period); } catch { rejected = true; }
    assert(rejected, 'An enormous sum was accepted');
    rejected = false;
    try { sampleExpression(String.raw`\sum_{k=1}^{2} 1+k`, period); } catch { rejected = true; }
    assert(rejected, 'The sum index was visible outside the sum');
});

test('Juxtaposed products and singular sum terms have finite limits', () => {
    const period = 1 / 440;
    const count = math.SAMPLE_COUNT;
    const expression = String.raw`\Im(\sum_{k=-10}^{10}\frac{1}{k}e^{-jk2\omega_0 t})`;
    const values = sampleExpression(expression, period);
    for (let n = 0; n < count; n += 17) {
        const phi = 4 * Math.PI * n / count;
        let expected = -phi;
        for (let k = 1; k <= 10; k++) expected += -2 * Math.sin(k * phi) / k;
        close(values[n], expected, 1e-6);
    }
    const bare = sampleExpression(String.raw`\sum_{k=-10}^{10}\frac{1}{k}e^{-jk2\omega_0 t}`, period);
    for (let n = 0; n < count; n += 17) close(bare[n], values[n], 1e-6);
    sampleExpression(String.raw`\sum_{k=0}^{0}\frac{\sin(k)}{k}`, period).forEach(value => close(value, 1, 1e-6));
    close(sampleExpression(String.raw`\sin(t)/t`, period)[0], 1, 1e-6);
    sampleExpression(String.raw`\sum_{k=1}^{1}\Im(jk2)`, period).forEach(value => close(value, 2, 1e-12));
});

test('Sinc midpoint limits scale with the period and undefined values are reported correctly', () => {
    const expression = String.raw`\sin(\pi\omega_0 (t-T_0/2))/(\pi\omega_0 (t-T_0/2))`;
    for (const period of [1, 1 / 440, 1 / 20000]) {
        const samples = sampleExpression(expression, period);
        close(samples[samples.length / 2], 1, 1e-6);
        close(samples[samples.length / 4], Math.sin(Math.PI ** 2 / 2) / (Math.PI ** 2 / 2), 1e-8);
    }
    for (const expression of ['1/t^2', String.raw`\sqrt{-1}`]) {
        let message = '';
        try { sampleExpression(expression, 1 / 440); } catch (error) { message = error.message; }
        assert(message.includes('undefined'), `Expected undefined error for ${expression}, got: ${message}`);
    }
});

test('A non-periodic expression is truncated at the period and repeated from the start', () => {
    const period = 1 / 100;
    const count = math.SAMPLE_COUNT;
    const ramp = sampleExpression('t', period);
    close(ramp[0], 0);
    close(ramp[count - 1], period * (count - 1) / count);
    assert(ramp[count - 1] < period, 'Sampled the endpoint t = T_0');
    sampleExpression(String.raw`\lfloor t/T_0 \rfloor`, period).forEach(value => close(value, 0));
    const decay = sampleExpression(String.raw`\exp(-t/T_0)`, period);
    close(decay[0], 1);
    close(decay[count - 1], Math.exp(-(count - 1) / count), 1e-12);
    assert(decay[0] !== decay[count - 1], 'Truncation did not leave a periodic seam');
});

test('Invalid LaTeX and undefined samples are rejected without changing a waveform', () => {
    const model = new FourierModel();
    model.setPreset('triangle');
    const before = Float64Array.from(model.drawing);
    const failures = [
        String.raw`\alpha(t)`,
        String.raw`\sin(2\pi x/T_0)`,
        String.raw`\sin(2\pi t/T_0`,
        '1/t^2',
        '',
        String.raw`\begin{matrix} 1 \end{matrix}`
    ];
    for (const source of failures) {
        let rejected = false;
        try { model.setExpression(source); } catch { rejected = true; }
        assert(rejected, `Accepted ${source}`);
        sameSamples(model.drawing, before);
    }
    let message = '';
    try { sampleExpression('1/t^2', 0.01); } catch (error) { message = error.message; }
    assert(message.includes('t = 0'), message);
    close(sampleExpression('1/t', 0.01)[0], 0, 1e-8);
});

test('Applying an expression uses the current period and does not resample later', () => {
    const model = new FourierModel();
    model.setFrequency(100);
    model.setExpression('t');
    close(model.drawing[0], 0);
    close(model.drawing[1023], (1 / 100) * 1023 / 1024);
    model.setFrequency(200);
    close(model.drawing[1023], (1 / 100) * 1023 / 1024);
    model.setExpression(String.raw`\sin(2\pi t/T_0)`);
    sameSamples(model.drawing, math.preset('sine'), 1e-9);
    assert(model.hasWaveform, 'An expression should create a waveform');
    assert(!model.autoNormalize(0.04), 'A unit sine should not be rescaled');
});

test('Drawing hint state follows waveform creation and clearing', () => {
    const model = new FourierModel();
    assert(!model.hasWaveform, 'New editor should show the hint');
    model.normalize();
    assert(!model.hasWaveform, 'Normalizing silence should keep the hint');
    model.beginDrawing();
    assert(model.hasWaveform, 'A stroke should hide the hint');
    model.clear();
    assert(!model.hasWaveform, 'Clear should restore the hint');
    model.setPreset('sine');
    assert(model.hasWaveform, 'A preset should hide the hint');
});

test('Normalization checks leave tiny integrated coefficients untouched until applied', () => {
    const model = new FourierModel();
    model.setPreset('sine');
    model.filter('integral');
    const before = model.preview();
    const phase = model.coefficients[1].phase;
    assert(model.normalizationReason(0.04) === 'too-small', 'Integrated sine needs normalization');
    sameSamples(model.preview(), before);
    close(model.coefficients[1].amp, 1 / (math.TWO_PI * 440));
    model.normalizePeak();
    close(Math.max(...model.preview().map(Math.abs)), 1);
    close(model.coefficients[1].phase, phase);
    assert(model.normalizationReason(0.04) === null, 'Normalized waveform should be within range');
});

test('Peak normalization preserves DC and drawing shape; silence stays unchanged', () => {
    const model = new FourierModel();
    assert(model.normalizationReason(0.04) === null, 'Silence should not prompt');
    const samples = Float64Array.from({ length: 1024 }, (_, n) =>
        0.002 + 0.008 * Math.sin(math.TWO_PI * n / 1024));
    model.setDrawing(samples);
    assert(model.normalizationReason(0.04) === 'too-small', 'Tiny drawing should prompt');
    sameSamples(model.drawing, samples);
    model.normalizePeak();
    close(model.coefficients[0].amp, 0.2);
    close(model.coefficients[1].amp, 0.8);
    sameSamples(model.drawing, samples.map(value => value / 0.01));
    sameSamples(model.preview(), model.drawing);
    model.clear();
    assert(model.normalizationReason(0.04) === null, 'Cleared waveform should not prompt');
});

test('Normalization checks detect oversized filters and reconstruction overshoot without changing values', () => {
    const model = new FourierModel();
    model.setPreset('sine');
    model.filter('derivative');
    const phase = model.coefficients[1].phase;
    assert(model.normalizationReason(0.04) === 'out-of-bounds', 'Large derivative should prompt');
    close(model.coefficients[1].amp, math.TWO_PI * 440);
    model.normalizePeak();
    close(Math.max(...model.preview().map(Math.abs)), 1);
    close(model.coefficients[1].phase, phase);
    assert(model.normalizationReason(0.04) === null, 'Prompt should disappear');
    model.setDrawing(math.preset('square'));
    const before = model.preview();
    const peak = Math.max(...before.map(Math.abs));
    assert(peak > 1, 'Square reconstruction should have overshoot');
    assert(model.normalizationReason(0.04) === 'out-of-bounds', 'Overshoot should prompt');
    sameSamples(model.preview(), before);
    model.normalizePeak();
    sameSamples(model.preview(), before.map(value => value / peak));
    close(Math.max(...model.preview().map(Math.abs)), 1);
    assert(model.normalizationReason(0.04) === null, 'Normalization should be stable');
});

test('Automatic normalization handles completed filters, small edits, and silence', () => {
    const model = new FourierModel();
    assert(!model.autoNormalize(0.04), 'Silence should stay unchanged');
    for (const kind of ['derivative', 'integral']) {
        model.setPreset('sine');
        model.filter(kind);
        const phase = model.coefficients[1].phase;
        assert(model.autoNormalize(0.04), 'Filter result should normalize');
        close(model.waveformPeak(), 1);
        close(model.coefficients[1].phase, phase);
        assert(!model.autoNormalize(0.04), 'Normalization should be stable');
    }
    model.editCoefficient(1, { amp: 0.01 });
    close(model.coefficients[1].amp, 0.01);
    assert(model.autoNormalize(0.04), 'Completed small edit should normalize');
    close(model.waveformPeak(), 1);
    model.clear();
    assert(!model.autoNormalize(0.04), 'Clear should remain silent');
});

test('Normalize handles silence, DC-only signals, drawings, and large filtered coefficients', () => {
    const model = new FourierModel();
    model.normalize();
    sameSamples(model.preview(), new Float64Array(1024));
    model.editCoefficient(0, { amp: 5 });
    model.normalize();
    sameSamples(model.preview(), new Float64Array(1024));
    model.setPreset('square');
    model.normalize();
    close(Math.max(...model.drawing), 1);
    model.filter('derivative');
    model.normalize();
    close(Math.max(...model.preview().map(Math.abs)), 1);
    model.coefficients.forEach(c => assert(Number.isFinite(c.amp), 'Nonfinite normalization result'));
});

test('Audio uses the same K as preview; volume updates do not rebuild the wave', () => {
    const audio = new FourierAudio();
    close(audio.volume, 0.5);
    const model = new FourierModel();
    model.setPreset('square');
    let waveCount = 0;
    let lastReal;
    let lastImag;
    let oscillator;
    let gain;
    function parameter() {
        return { value: 0, setValueAtTime(v) { this.value = v; }, linearRampToValueAtTime(v) { this.value = v; },
            setTargetAtTime(v) { this.value = v; }, cancelScheduledValues() {} };
    }
    audio.context = {
        currentTime: 0, destination: {},
        createPeriodicWave(real, imag) { waveCount++; lastReal = real; lastImag = imag; return {}; },
        createOscillator() {
            oscillator = { frequency: parameter(), setPeriodicWave() {}, start() {}, stop() {}, disconnect() {}, connect(node) { return node; } };
            return oscillator;
        },
        createGain() { gain = { gain: parameter(), connect() {}, disconnect() {} }; return gain; }
    };
    model.setHarmonics(9);
    audio.start(model);
    assert(lastReal.length === 10, 'Incorrect playback harmonic count');
    close(lastImag[1], -model.coefficients[1].amp * Math.sin(model.coefficients[1].phase), 1e-7);
    close(lastReal[0], 0);
    const before = waveCount;
    audio.setVolume(0.2);
    close(gain.gain.value, 0.2);
    assert(waveCount === before, 'Volume rebuilt the periodic wave');
    model.setHarmonics(1);
    audio.update(model);
    assert(lastReal.length === 2, 'Hidden harmonics remained in playback');
    audio.stop();
    assert(!audio.playing, 'Playback did not stop');
    oscillator.onended();
});

function sharedFixture() {
    const model = new FourierModel();
    model.setFrequency(20);
    model.setHarmonics(450);
    model.setDrawing(Float64Array.from({ length: 1024 }, (_, n) =>
        0.1 + 0.7 * Math.sin(math.TWO_PI * n / 1024) + 0.05 * Math.cos(math.TWO_PI * 7 * n / 1024)));
    model.editCoefficient(400, { amp: 0.0001234567890123456, phase: Math.PI / 7 });
    model.editCoefficient(2, { phase: 0 });
    model.editCoefficient(7, { phase: 0 });
    model.setFrequency(293.137123456789);
    model.setHarmonics(17);
    return { model, view: {
        volume: 0.37, logMagnitude: true, magnitudeScale: 1.5, dcMax: 1,
        inspectedHarmonic: 5, phaseEnds: [2, 7], spectrumScroll: 120, pageScroll: 25
    } };
}

test('Sharing restores full-precision drawings, hidden coefficients, controls, and view state', () => {
    const { model, view } = sharedFixture();
    const state = captureSnapshot(model, view);
    const restored = new FourierModel();
    const restoredView = restoreSnapshot(restored, state);
    assert(JSON.stringify(captureSnapshot(restored, restoredView)) === JSON.stringify(state), 'Shared state changed');
    sameSamples(restored.preview(), model.preview(), 1e-14);
    close(restored.coefficients[400].amp, model.coefficients[400].amp, 1e-18);
    model.drawing[0] = 99;
    model.coefficients[400].amp = 42;
    assert(state.model.drawing[0] !== 99 && state.model.coefficients[400][0] !== 42, 'Snapshot mutated after capture');
});

test('Sharing also preserves an active drawing and an empty editor', () => {
    for (const presetName of [null, 'triangle']) {
        const { view } = sharedFixture();
        view.phaseEnds = [];
        view.inspectedHarmonic = null;
        const source = new FourierModel();
        if (presetName) source.setPreset(presetName);
        const state = captureSnapshot(source, view);
        const target = new FourierModel();
        restoreSnapshot(target, state);
        assert(target.showDrawing === source.showDrawing && target.hasWaveform === source.hasWaveform, 'Drawing visibility changed');
        sameSamples(target.drawing, source.drawing, 1e-14);
    }
});

test('Invalid shared state is rejected before modifying the editor', () => {
    const { model, view } = sharedFixture();
    const state = captureSnapshot(model, view);
    const target = new FourierModel();
    const before = JSON.stringify(captureSnapshot(target, { ...view, phaseEnds: [] }));
    const invalidStates = [
        { ...state, version: 99 },
        { ...state, model: { ...state.model, frequency: -1 } },
        { ...state, model: { ...state.model, drawing: [0] } },
        { ...state, model: { ...state.model, coefficients: [[0, 0]] } },
        { ...state, view: { ...state.view, volume: Infinity } }
    ];
    for (const invalid of invalidStates) {
        let rejected = false;
        try { restoreSnapshot(target, invalid); } catch { rejected = true; }
        assert(rejected, 'Invalid state was accepted');
        assert(JSON.stringify(captureSnapshot(target, { ...view, phaseEnds: [] })) === before, 'Failed restore changed editor');
    }
    validateSnapshot(state);
});

for (const compress of [false, true]) {
    const { model, view } = sharedFixture();
    const state = captureSnapshot(model, view);
    const token = await encodeSnapshot(state, compress);
    const decoded = await decodeSnapshot(token);
    assert(JSON.stringify(decoded) === JSON.stringify(state), 'URL encoding changed precision or state');
    assert(/^[A-Za-z0-9_.-]+$/.test(token), 'Token contains unsafe URL characters');
    results.push(`${compress ? 'Compressed' : 'Uncompressed'} share links round-trip without data loss`);
}

{
    const { model, view } = sharedFixture();
    const formula = String.raw`\sin(2\pi t/T_0)+I_{[0,T_0/2)}(t)`;
    const state = captureSnapshot(model, view, formula);
    assert(state.formula === formula, 'Formula was dropped from the snapshot');
    const decoded = await decodeSnapshot(await encodeSnapshot(state));
    assert(decoded.formula === formula, 'Formula did not survive the share link');
    const legacy = { ...state };
    delete legacy.formula;
    assert(validateSnapshot(legacy).formula === null, 'Older links should load without a formula');
    let rejected = false;
    try { validateSnapshot({ ...state, formula: { toString() { return 'nope'; } } }); } catch { rejected = true; }
    assert(rejected, 'Non-string formula was accepted');
    results.push('Share links restore entered formulas and still open older links');
}

for (const token of ['v9.unsupported', 'j1.invalid', 'z1.bm90LWRlZmxhdGU']) {
    let rejected = false;
    try { await decodeSnapshot(token); } catch { rejected = true; }
    assert(rejected, 'Malformed share link was accepted');
}
results.push('Malformed share links fail safely');

console.log(`${results.length} Fourier regression checks passed.`);
