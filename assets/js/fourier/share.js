import { SAMPLE_COUNT, MAX_HARMONICS, TWO_PI, harmonicLimit } from './math.js';

const MAX_STATE_BYTES = 1024 * 1024;
const MAX_LINK_LENGTH = 256 * 1024;

function valid(condition) {
    if (!condition) throw new Error('This plot link is invalid or unsupported.');
}

function finite(value, min = -Infinity, max = Infinity) {
    return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

export function validateSnapshot(state) {
    valid(state && state.version === 1 && state.model && state.view);
    const m = state.model;
    const v = state.view;
    valid(finite(m.frequency, 20, 20000) && finite(m.sampleRate, 1, 768000));
    valid(Number.isInteger(m.harmonics) && m.harmonics >= 0 && m.harmonics <= harmonicLimit(m.frequency, m.sampleRate));
    valid(typeof m.showDrawing === 'boolean' && typeof m.hasWaveform === 'boolean');
    valid(Array.isArray(m.drawing) && m.drawing.length === SAMPLE_COUNT && m.drawing.every(x => finite(x)));
    valid(Array.isArray(m.coefficients) && m.coefficients.length === MAX_HARMONICS + 1);
    valid(m.coefficients.every((c, k) => Array.isArray(c) && c.length === 2
        && finite(c[0], k === 0 ? -Infinity : 0) && finite(c[1], 0, TWO_PI)));
    valid(finite(v.volume, 0, 1) && typeof v.logMagnitude === 'boolean');
    valid(finite(v.magnitudeScale, 1) && finite(v.dcMax, 1));
    valid(v.inspectedHarmonic === null || (Number.isInteger(v.inspectedHarmonic)
        && v.inspectedHarmonic >= 0 && v.inspectedHarmonic <= m.harmonics));
    valid(finite(v.spectrumScroll, 0) && finite(v.pageScroll, 0));
    valid(Array.isArray(v.phaseEnds) && v.phaseEnds.length <= m.harmonics
        && v.phaseEnds.every(k => Number.isInteger(k) && k >= 1 && k <= m.harmonics));
    const formula = state.formula == null ? null : state.formula;
    valid(formula === null || (typeof formula === 'string' && formula.length <= 4000));
    // Copy only known fields; never assign untrusted URL objects to the model.
    return {
        version: 1,
        formula,
        model: {
            frequency: m.frequency, sampleRate: m.sampleRate, harmonics: m.harmonics,
            showDrawing: m.showDrawing, hasWaveform: m.hasWaveform,
            drawing: m.drawing.slice(), coefficients: m.coefficients.map(c => c.slice())
        },
        view: {
            volume: v.volume, logMagnitude: v.logMagnitude,
            magnitudeScale: v.magnitudeScale, dcMax: v.dcMax,
            inspectedHarmonic: v.inspectedHarmonic, phaseEnds: v.phaseEnds.slice(),
            spectrumScroll: v.spectrumScroll, pageScroll: v.pageScroll
        }
    };
}

export function captureSnapshot(model, view, formula = null) {
    return validateSnapshot({
        version: 1,
        formula,
        model: {
            frequency: model.frequency, sampleRate: model.sampleRate, harmonics: model.harmonics,
            showDrawing: model.showDrawing, hasWaveform: model.hasWaveform,
            drawing: Array.from(model.drawing),
            coefficients: model.coefficients.map(c => [c.amp, c.phase])
        },
        view
    });
}

export function restoreSnapshot(model, snapshot) {
    const state = validateSnapshot(snapshot);
    const m = state.model;
    model.frequency = m.frequency;
    model.sampleRate = m.sampleRate;
    model.harmonics = m.harmonics;
    model.showDrawing = m.showDrawing;
    model.hasWaveform = m.hasWaveform;
    model.drawing = Float64Array.from(m.drawing);
    model.coefficients = m.coefficients.map(([amp, phase]) => ({ amp, phase }));
    return state.view;
}

function base64url(bytes) {
    let binary = '';
    for (let i = 0; i < bytes.length; i += 32768) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
    }
    return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

async function readBounded(stream) {
    const reader = stream.getReader();
    const chunks = [];
    let length = 0;
    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            length += value.length;
            valid(length <= MAX_STATE_BYTES);
            chunks.push(value);
        }
    } catch (error) {
        await reader.cancel().catch(() => {});
        throw error;
    } finally { reader.releaseLock(); }
    const output = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) { output.set(chunk, offset); offset += chunk.length; }
    return output;
}

export async function encodeSnapshot(snapshot, compress = true) {
    const bytes = new TextEncoder().encode(JSON.stringify(validateSnapshot(snapshot)));
    valid(bytes.length <= MAX_STATE_BYTES);
    if (compress && typeof CompressionStream !== 'undefined') {
        const compressed = await readBounded(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate')));
        return `z1.${base64url(compressed)}`;
    }
    return `j1.${base64url(bytes)}`;
}

export async function decodeSnapshot(token) {
    valid(typeof token === 'string' && token.length <= MAX_LINK_LENGTH);
    const match = /^(z1|j1)\.([A-Za-z0-9_-]+)$/.exec(token);
    valid(match);
    const base64 = match[2].replaceAll('-', '+').replaceAll('_', '/');
    let bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
    if (match[1] === 'z1') {
        valid(typeof DecompressionStream !== 'undefined');
        bytes = await readBounded(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate')));
    }
    valid(bytes.length <= MAX_STATE_BYTES);
    return validateSnapshot(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)));
}
