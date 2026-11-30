// Run with Node 22+: node tests/fourier.mjs
import * as math from '../assets/js/fourier/math.js';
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

for (const token of ['v9.unsupported', 'j1.invalid', 'z1.bm90LWRlZmxhdGU']) {
    let rejected = false;
    try { await decodeSnapshot(token); } catch { rejected = true; }
    assert(rejected, 'Malformed share link was accepted');
}
results.push('Malformed share links fail safely');

console.log(`${results.length} Fourier regression checks passed.`);
