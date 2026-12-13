import { SAMPLE_COUNT, TWO_PI, wrapPhase } from './math.js';
import { FourierModel } from './model.js';
import { FourierAudio } from './audio.js';
import { magnitudeToPosition, positionToMagnitude, formatPhasePi, logMagnitudeGrid, snapPhasePosition } from './view.js';
import { captureSnapshot, restoreSnapshot, encodeSnapshot, decodeSnapshot } from './share.js';

const model = new FourierModel();
const audio = new FourierAudio();
const byId = id => document.getElementById(id);
const canvas = byId('waveCanvas');
const context = canvas.getContext('2d');
const grid = byId('harmGrid');
const frequencyInput = byId('inpFreq');
const periodInput = byId('inpPeriod');
const formulaInput = byId('inpFormula');
const formulaStatus = byId('formulaStatus');
const formulaPanel = byId('formulaPanel');
const formulaPreview = byId('formulaPreview');
const formulaButton = byId('btnFormula');
const plotColumn = canvas.closest('.fs-plot-column');
const wavePlot = byId('wavePlot');
const waveResize = byId('waveResize');
const harmonicsInput = byId('inpKAnalyze');
const playButton = byId('btnToggle');
const audioStatus = byId('audioStatus');
const logMagnitude = byId('logMagnitude');
byId('fourierPlayground').style.setProperty('--fs-log-grid', logMagnitudeGrid().map(({ position, major }) =>
    `linear-gradient(${major ? '#b9b9b9, #b9b9b9' : '#e9e9e9, #e9e9e9'}) center ${(1 - position) * 100}% / 100% 1px no-repeat`).join(', '));
let sliders = [];
let magnitudeScale = 1;
let dcMax = 1;
const PLOT_MAX = 1;
const PLOT_PADDING = 24;
const WAVE_STROKE_WIDTH = 1.8;
let drawingPointer = null;
let lastPoint = null;
let pendingFrame = null;
let drawingDirty = false;
let startingAudio = false;
let inspectedHarmonic = null;
const activeSliders = new Set();
const activeNumberInputs = new Set();
const SLIDER_EDIT_KEYS = new Set(['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft', 'Home', 'End', 'PageUp', 'PageDown']);

function format(value) {
    return value !== 0 && (Math.abs(value) < 0.001 || Math.abs(value) >= 10000)
        ? value.toExponential(3) : Number(value.toPrecision(5)).toString();
}

function formatFrequency(hz) {
    const divisor = hz >= 1e6 ? 1e6 : hz >= 1000 ? 1000 : 1;
    const unit = divisor === 1e6 ? 'MHz' : divisor === 1000 ? 'kHz' : 'Hz';
    return `${Number((hz / divisor).toPrecision(5))} ${unit}`;
}

function reportAudioError(error) {
    audioStatus.textContent = error.message || 'Unable to update audio. Press Play to try again.';
    audio.stop();
    syncPlayButton();
}

function updateAudio() {
    try { audio.update(model); }
    catch (error) { reportAudioError(error); }
}

function syncPlayButton() {
    playButton.textContent = audio.playing ? 'Stop' : 'Play';
    playButton.setAttribute('aria-pressed', String(audio.playing));
}

function commitDrawing() {
    if (!drawingDirty) return;
    model.setDrawing(model.drawing);
    drawingDirty = false;
}

function draw() {
    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const pixelWidth = Math.max(1, Math.round(width * dpr));
    const pixelHeight = Math.max(1, Math.round(height * dpr));
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
    }
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, width, height);
    const preview = model.preview();
    const padding = PLOT_PADDING;
    const plotWidth = Math.max(1, width - padding * 2);
    const plotHeight = Math.max(1, height - padding * 2);
    // Extend only the drawn frame and clipping bounds by half a stroke.
    // Sample coordinates, pointer mapping, and normalization stay at ±1.
    const strokeHalf = WAVE_STROKE_WIDTH / 2;
    const axisTop = padding - strokeHalf;
    const axisBottom = height - padding + strokeHalf;
    const y = value => padding + (1 - value / PLOT_MAX) * plotHeight / 2;
    context.lineWidth = 1;
    context.strokeStyle = '#e5e5e5';
    for (let i = 0; i <= 8; i++) {
        const x = padding + i / 8 * plotWidth;
        context.beginPath();
        context.moveTo(x, axisTop);
        context.lineTo(x, axisBottom);
        context.stroke();
    }
    for (let i = 0; i <= 4; i++) {
        const py = i === 0 ? axisTop : i === 4 ? axisBottom : padding + i / 4 * plotHeight;
        context.beginPath();
        context.moveTo(padding, py);
        context.lineTo(width - padding, py);
        context.stroke();
    }
    context.strokeStyle = '#a6a6a6';
    context.beginPath();
    context.moveTo(padding, y(0));
    context.lineTo(width - padding, y(0));
    context.stroke();
    context.save();
    context.beginPath();
    context.rect(padding, axisTop, plotWidth, axisBottom - axisTop);
    context.clip();
    function trace(samples, color, dotted = false) {
        context.strokeStyle = color;
        context.lineWidth = WAVE_STROKE_WIDTH;
        context.lineCap = dotted ? 'round' : 'butt';
        context.setLineDash(dotted ? [0.1, 3.2] : []);
        context.beginPath();
        // N distinct samples span [0, T); repeat sample 0 only to close the plot.
        for (let n = 0; n <= SAMPLE_COUNT; n++) {
            const x = padding + n / SAMPLE_COUNT * plotWidth;
            const py = y(samples[n % SAMPLE_COUNT]);
            if (n === 0) context.moveTo(x, py);
            else context.lineTo(x, py);
        }
        context.stroke();
        context.setLineDash([]);
    }
    if (model.showDrawing) trace(model.drawing, '#26739a');
    trace(preview, '#800080', true);
    context.restore();
    byId('waveYMax').textContent = String(PLOT_MAX);
    byId('drawHint').hidden = model.hasWaveform;
}

function inspect(k) {
    inspectedHarmonic = k;
    const c = model.coefficients[k];
    const values = k === 0 ? ['k = 0 (DC)', '0 Hz', `Offset ${format(c.amp)}`, 'Phase n/a']
        : [`k = ${k}`, formatFrequency(k * model.frequency), `Magnitude ${format(c.amp)}`, `Phase ${formatPhasePi(wrapPhase(c.phase))}`];
    byId('coefficientReadout').replaceChildren(...values.map(value => {
        const field = document.createElement('span');
        field.textContent = value;
        return field;
    }));
}

function createSlider(k, kind, min, max) {
    const wrap = document.createElement('div');
    wrap.className = `fs-slider-wrap fs-${kind}${k === 0 && kind === 'magnitude' ? ' fs-dc-magnitude' : ''}`;
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = String(min);
    slider.max = String(max);
    slider.step = 'any';
    slider.setAttribute('aria-orientation', 'vertical');
    const dummy = k === 0 && kind === 'phase';
    slider.disabled = dummy;
    slider.setAttribute('aria-label', dummy ? 'DC phase (not applicable)' : k === 0 ? 'DC offset' : `Harmonic ${k} ${kind === 'phase' ? 'phase in radians' : 'magnitude'}`);
    slider.addEventListener('input', () => {
        commitDrawing();
        forgetFormula();
        const raw = Number(slider.value);
        // Keep the upper phase endpoint visually at 2π, even though it equals 0.
        const phaseEnd = kind === 'phase' && raw >= TWO_PI - 1e-10;
        slider.dataset.phaseEnd = String(phaseEnd);
        model.editCoefficient(k, kind === 'phase' ? { phase: phaseEnd ? 0 : wrapPhase(raw) }
            : { amp: k === 0 ? raw * dcMax : positionToMagnitude(raw, logMagnitude.checked) * magnitudeScale });
        render(false);
        inspect(k);
    });
    // Pointer capture and absolute positions prevent the native range control's
    // sideways-drag cancellation. Positions beyond the track clamp to its ends.
    let pointer = null;
    function setFromPointer(event) {
        const rect = slider.getBoundingClientRect();
        let fraction = Math.max(0, Math.min(1, (rect.bottom - 3.5 - event.clientY) / Math.max(1, rect.height - 7)));
        if (kind === 'phase') fraction = snapPhasePosition(fraction);
        let value = Number(slider.min) + fraction * (Number(slider.max) - Number(slider.min));
        if (k === 0 && kind === 'magnitude' && Math.abs(value) < 0.16) value = 0;
        slider.value = String(value);
        slider.dispatchEvent(new Event('input'));
    }
    slider.addEventListener('pointerdown', event => {
        if (dummy || !event.isPrimary || event.button !== 0 || pointer !== null) return;
        event.preventDefault();
        pointer = event.pointerId;
        activeSliders.add(slider);
        slider.focus({ preventScroll: true });
        slider.setPointerCapture(pointer);
        setFromPointer(event);
    });
    slider.addEventListener('pointermove', event => {
        if (event.pointerId === pointer) setFromPointer(event);
    });
    slider.addEventListener('pointerup', event => {
        if (event.pointerId !== pointer) return;
        setFromPointer(event);
        pointer = null;
        slider.releasePointerCapture(event.pointerId);
        finishSliderEdit();
    });
    function finishSliderEdit() {
        pointer = null;
        if (activeSliders.delete(slider)) render();
    }
    for (const event of ['pointercancel', 'lostpointercapture']) {
        slider.addEventListener(event, finishSliderEdit);
    }
    // step="any" preserves analyzed values; arrows provide precise adjustments.
    slider.addEventListener('keydown', event => {
        if (SLIDER_EDIT_KEYS.has(event.key)) activeSliders.add(slider);
        const direction = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[event.key];
        if (!direction) return;
        event.preventDefault();
        const step = (Number(slider.max) - Number(slider.min)) / (event.shiftKey ? 100 : 1000);
        slider.value = String(Math.max(Number(slider.min), Math.min(Number(slider.max), Number(slider.value) + direction * step)));
        slider.dispatchEvent(new Event('input'));
    });
    slider.addEventListener('keyup', event => {
        if (SLIDER_EDIT_KEYS.has(event.key)) finishSliderEdit();
    });
    slider.addEventListener('blur', finishSliderEdit);
    for (const event of ['focus', 'pointerenter']) slider.addEventListener(event, () => inspect(k));
    const dot = document.createElement('span');
    dot.className = 'fs-slider-dot';
    dot.setAttribute('aria-hidden', 'true');
    wrap.append(slider, dot);
    const lines = document.createElement('span');
    lines.className = 'fs-slider-grid';
    lines.setAttribute('aria-hidden', 'true');
    wrap.appendChild(lines);
    if (dummy) {
        for (const [fraction, text] of [[0, '0'], [0.25, 'π/2'], [0.5, 'π'], [0.75, '3π/2'], [1, '2π']]) {
            const tick = document.createElement('span');
            tick.className = 'fs-phase-tick';
            tick.style.setProperty('--tick-position', String(fraction));
            tick.textContent = text;
            wrap.appendChild(tick);
        }
    }
    return { wrap, slider, k, kind };
}

function buildSliders() {
    const fragment = document.createDocumentFragment();
    sliders = [];
    for (let k = 0; k <= model.harmonics; k++) {
        const column = document.createElement('div');
        column.className = 'fs-harmonic';
        const magnitude = createSlider(k, 'magnitude', k === 0 ? -1 : 0, 1);
        sliders.push(magnitude);
        const label = document.createElement('span');
        label.className = `fs-harmonic-label${k > 1 && k % 5 !== 0 ? ' fs-minor-label' : ''}`;
        label.textContent = String(k);
        column.append(magnitude.wrap, label);
        const phase = createSlider(k, 'phase', 0, TWO_PI);
        sliders.push(phase);
        column.appendChild(phase.wrap);
        fragment.appendChild(column);
    }
    grid.replaceChildren(fragment);
}

function syncSliders() {
    for (const { wrap, slider, k, kind } of sliders) {
        const coefficient = model.coefficients[k];
        const actual = kind === 'phase' ? wrapPhase(coefficient.phase) : coefficient.amp;
        const value = kind === 'phase' ? (slider.dataset.phaseEnd === 'true' && actual === 0 ? TWO_PI : actual)
            : k === 0 ? actual / dcMax : magnitudeToPosition(actual / magnitudeScale, logMagnitude.checked);
        slider.value = String(value);
        slider.title = k === 0 && kind === 'phase' ? 'DC has no phase'
            : `${k === 0 ? 'DC' : `k = ${k}, ${formatFrequency(k * model.frequency)}, ${kind}`}: ${kind === 'phase' ? formatPhasePi(actual) : format(actual)}`;
        slider.setAttribute('aria-valuetext', kind === 'phase' ? `${formatPhasePi(actual)} radians` : format(actual));
        const fraction = (value - Number(slider.min)) / (Number(slider.max) - Number(slider.min));
        wrap.style.setProperty('--slider-value', String(fraction));
        const baseline = k === 0 && kind === 'magnitude' ? 0.5 : 0;
        wrap.style.setProperty('--stem-bottom', String(Math.min(fraction, baseline)));
        wrap.style.setProperty('--stem-height', String(Math.abs(fraction - baseline)));
    }
}

function render(updateRanges = true, normalize = true) {
    // Keep coefficients and range scales stable for the whole gesture. The
    // release/key-up/change handlers render again to normalize completed edits.
    const editing = drawingPointer !== null || activeSliders.size > 0 || activeNumberInputs.size > 0;
    const plotHeight = Math.max(1, canvas.clientHeight - PLOT_PADDING * 2);
    const minPeak = 2 * WAVE_STROKE_WIDTH * (2 * PLOT_MAX / plotHeight);
    if (normalize && !editing && model.autoNormalize(minPeak, PLOT_MAX)) updateRanges = true;
    if (updateRanges) {
        const peak = Math.max(0, ...model.coefficients.slice(1, model.harmonics + 1).map(c => c.amp));
        magnitudeScale = Math.max(1, peak);
        dcMax = Math.max(1, Math.abs(model.coefficients[0].amp));
    }
    frequencyInput.value = format(model.frequency);
    periodInput.value = format(1000 / model.frequency);
    byId('btnPeriodUp').disabled = model.frequency <= 20;
    byId('btnPeriodDown').disabled = model.frequency >= 20000;
    harmonicsInput.value = String(model.harmonics);
    harmonicsInput.min = model.limit ? '1' : '0';
    harmonicsInput.max = String(model.limit);
    byId('maxHLabel').textContent = `(max ${model.limit})`;
    if (grid.children.length !== model.harmonics + 1) buildSliders();
    syncSliders();
    if (inspectedHarmonic !== null) {
        if (inspectedHarmonic <= model.harmonics) inspect(inspectedHarmonic);
        else {
            inspectedHarmonic = null;
            byId('coefficientReadout').replaceChildren();
        }
    }
    draw();
    updateAudio();
}

function scheduleDrawing() {
    drawingDirty = true;
    if (pendingFrame !== null) return;
    pendingFrame = requestAnimationFrame(() => {
        pendingFrame = null;
        commitDrawing();
        render();
    });
}

function point(event) {
    const rect = canvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (event.clientX - rect.left - canvas.clientLeft - PLOT_PADDING) / Math.max(1, canvas.clientWidth - PLOT_PADDING * 2)));
    const y = Math.max(0, Math.min(1, (event.clientY - rect.top - canvas.clientTop - PLOT_PADDING) / Math.max(1, canvas.clientHeight - PLOT_PADDING * 2)));
    return { index: Math.min(SAMPLE_COUNT - 1, Math.floor(x * SAMPLE_COUNT)), value: PLOT_MAX * (1 - 2 * y) };
}

function writePoint(next) {
    const previous = lastPoint || next;
    const start = Math.min(previous.index, next.index);
    const end = Math.max(previous.index, next.index);
    for (let i = start; i <= end; i++) {
        const t = previous.index === next.index ? 1 : (i - previous.index) / (next.index - previous.index);
        model.drawing[i] = previous.value + (next.value - previous.value) * t;
    }
    lastPoint = next;
    scheduleDrawing();
}

canvas.addEventListener('pointerdown', event => {
    if (drawingPointer !== null || !event.isPrimary || event.button !== 0) return;
    commitDrawing();
    forgetFormula();
    model.beginDrawing();
    drawingPointer = event.pointerId;
    lastPoint = null;
    canvas.setPointerCapture(event.pointerId);
    writePoint(point(event));
});
canvas.addEventListener('pointermove', event => {
    if (event.pointerId === drawingPointer) writePoint(point(event));
});
function endDrawing(event) {
    if (event.pointerId !== drawingPointer) return;
    if (event.type === 'pointerup') writePoint(point(event));
    drawingPointer = null;
    lastPoint = null;
    commitDrawing();
    render();
}
for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(event, endDrawing);

function wireNumber(input, apply, restore) {
    input.addEventListener('input', () => {
        const value = input.valueAsNumber;
        // Empty and intermediate edits should not change the current waveform.
        if (input.value === '' || !Number.isFinite(value) || !input.validity.valid) return;
        activeNumberInputs.add(input);
        const selection = input.value;
        commitDrawing();
        apply(value);
        render();
        input.value = selection;
    });
    input.addEventListener('change', () => {
        activeNumberInputs.delete(input);
        const value = input.valueAsNumber;
        if (Number.isFinite(value) && input.value !== '' && input.value !== restore()) {
            commitDrawing();
            apply(Math.max(Number(input.min), Math.min(Number(input.max), value)));
        }
        render();
        input.value = restore();
    });
    input.addEventListener('blur', () => {
        if (activeNumberInputs.delete(input)) render();
    });
}
wireNumber(frequencyInput, value => model.setFrequency(value), () => format(model.frequency));
wireNumber(periodInput, value => model.setFrequency(1000 / value), () => format(1000 / model.frequency));
wireNumber(harmonicsInput, value => model.setHarmonics(value), () => String(model.harmonics));

function adjustPeriod(direction) {
    commitDrawing();
    model.setFrequency(model.frequency - direction);
    render();
}

periodInput.addEventListener('keydown', event => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    activeNumberInputs.add(periodInput);
    adjustPeriod(event.key === 'ArrowUp' ? 1 : -1);
});
periodInput.addEventListener('keyup', event => {
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        if (activeNumberInputs.delete(periodInput)) render();
    }
});

for (const [id, direction] of [['btnPeriodUp', 1], ['btnPeriodDown', -1]]) {
    const button = byId(id);
    let pointer = null;
    let repeatTimer = null;
    function stop() {
        clearTimeout(repeatTimer);
        if (pointer === null) return;
        pointer = null;
        if (activeNumberInputs.delete(periodInput)) render();
    }
    function repeat() {
        if (pointer === null || button.disabled) { stop(); return; }
        adjustPeriod(direction);
        repeatTimer = setTimeout(repeat, 75);
    }
    button.addEventListener('pointerdown', event => {
        if (!event.isPrimary || event.button !== 0 || pointer !== null) return;
        event.preventDefault();
        pointer = event.pointerId;
        activeNumberInputs.add(periodInput);
        periodInput.focus({ preventScroll: true });
        button.setPointerCapture(pointer);
        adjustPeriod(direction);
        repeatTimer = setTimeout(repeat, 400);
    });
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) button.addEventListener(event, stop);
    window.addEventListener('blur', stop);
    // Keyboard/assistive activation produces a click without a pointer gesture.
    button.addEventListener('click', event => {
        if (event.detail === 0) adjustPeriod(direction);
    });
}

let formulaApplied = false;
let plotWidth = null;

function typeset(element, tex) {
    if (window.katex) {
        try {
            window.katex.render(tex, element, { throwOnError: true, displayMode: true });
            return;
        } catch { /* Keep the last readable math when the source is unfinished. */ }
    }
    if (!element.querySelector('.katex')) element.textContent = tex;
}

function syncFormulaChip() {
    const source = formulaInput.value.trim();
    formulaButton.setAttribute('aria-label', formulaApplied && source ? `Enter function..., currently ${source}` : 'Enter function...');
}

function renderFormulaPreview() {
    const source = formulaInput.value.trim();
    typeset(formulaPreview, source ? `f(t) = ${source}` : 'f(t) = \\cdots');
}

function setFormulaOpen(open) {
    formulaPanel.hidden = !open;
    formulaButton.setAttribute('aria-expanded', String(open));
    if (!open) return;
    renderFormulaPreview();
    formulaInput.focus();
}

function reportFormula(message) {
    formulaStatus.textContent = message;
    if (message) formulaInput.setAttribute('aria-invalid', 'true');
    else formulaInput.removeAttribute('aria-invalid');
}

function forgetFormula() {
    if (!formulaApplied) return;
    formulaApplied = false;
    syncFormulaChip();
}

function plotLimits() {
    const max = plotColumn.clientWidth;
    // ±1 fills the padded plot height. These semicircular lobes have a time
    // radius of T_0/4, one quarter of the period, and a normalized amplitude
    // radius of 1. Matching those pixel lengths means the data width is
    // twice the data height.
    const dataHeight = Math.max(1, canvas.clientHeight - PLOT_PADDING * 2);
    const borderX = canvas.offsetWidth - canvas.clientWidth;
    const semicircle = dataHeight * 2 + PLOT_PADDING * 2 + borderX;
    const min = Math.min(Math.round(semicircle), max);
    return { min, max };
}

function applyPlotWidth() {
    const { min, max } = plotLimits();
    if (!max) return;
    if (plotWidth !== null) {
        const width = Math.max(min, Math.min(max, plotWidth));
        if (width >= max - 1) plotWidth = null;
        else plotWidth = width;
    }
    const nextWidth = plotWidth === null ? '' : `${plotWidth}px`;
    if (wavePlot.style.width !== nextWidth) wavePlot.style.width = nextWidth;
    const current = plotWidth === null ? wavePlot.getBoundingClientRect().width : plotWidth;
    waveResize.setAttribute('aria-valuemin', String(Math.round(min)));
    waveResize.setAttribute('aria-valuemax', String(Math.round(max)));
    waveResize.setAttribute('aria-valuenow', String(Math.round(current)));
}

let resizePointer = null;
function resizeTo(clientX) {
    plotWidth = clientX - wavePlot.getBoundingClientRect().left;
    applyPlotWidth();
}
waveResize.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || resizePointer !== null) return;
    event.preventDefault();
    event.stopPropagation();
    resizePointer = event.pointerId;
    try { waveResize.setPointerCapture(resizePointer); } catch { /* Synthetic pointers have nothing to capture. */ }
    resizeTo(event.clientX);
});
window.addEventListener('pointermove', event => {
    if (event.pointerId === resizePointer) resizeTo(event.clientX);
});
function endResize(event) {
    if (event.pointerId !== resizePointer) return;
    resizePointer = null;
}
window.addEventListener('pointerup', endResize);
window.addEventListener('pointercancel', endResize);
waveResize.addEventListener('keydown', event => {
    const { min, max } = plotLimits();
    const current = plotWidth === null ? max : plotWidth;
    let next = null;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') next = current - 16;
    else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') next = current + 16;
    else if (event.key === 'Home') next = max;
    else if (event.key === 'End') next = min;
    else return;
    event.preventDefault();
    plotWidth = next;
    applyPlotWidth();
});

function editWaveform(action, options = {}) {
    commitDrawing();
    byId('filterStatus').textContent = '';
    if (!options.keepFormula) {
        reportFormula('');
        forgetFormula();
    }
    action();
    for (const { slider } of sliders) slider.dataset.phaseEnd = 'false';
    render();
}
document.querySelectorAll('[data-preset]').forEach(button => {
    button.addEventListener('click', () => editWaveform(() => model.setPreset(button.dataset.preset)));
});
formulaButton.addEventListener('click', () => setFormulaOpen(true));
byId('btnFormulaClose').addEventListener('click', () => {
    setFormulaOpen(false);
    formulaButton.focus();
});
formulaInput.addEventListener('input', () => {
    renderFormulaPreview();
    if (formulaInput.getAttribute('aria-invalid') === 'true') reportFormula('');
});
byId('formulaForm').addEventListener('submit', event => {
    event.preventDefault();
    const source = formulaInput.value.trim();
    if (!source) {
        reportFormula('Enter a function of t.');
        formulaInput.focus();
        return;
    }
    try {
        editWaveform(() => model.setExpression(source), { keepFormula: true });
        formulaApplied = true;
        reportFormula('');
        syncFormulaChip();
    } catch (error) {
        reportFormula(error.message);
    }
});
syncFormulaChip();
applyPlotWidth();
byId('btnClear').addEventListener('click', () => editWaveform(() => model.clear()));
for (const kind of ['derivative', 'integral']) {
    byId(kind === 'derivative' ? 'btnDerivative' : 'btnIntegral').addEventListener('click', () => {
        try {
            editWaveform(() => model.filter(kind));
        } catch (error) { byId('filterStatus').textContent = error.message; }
    });
}
const volumeInput = byId('inpVol');
volumeInput.addEventListener('input', () => {
    const volume = Number(volumeInput.value);
    audio.setVolume(volume);
    byId('volumeLabel').textContent = `${Math.round(volume * 100)}%`;
});
let volumePointer = null;
function setVolumeFromPointer(event) {
    const rect = volumeInput.getBoundingClientRect();
    let value = Math.max(0, Math.min(1, (event.clientX - rect.left - 8) / Math.max(1, rect.width - 16)));
    if (Math.abs(value - 0.5) <= 0.08) value = 0.5;
    volumeInput.value = String(value);
    volumeInput.dispatchEvent(new Event('input'));
}
volumeInput.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || volumePointer !== null) return;
    event.preventDefault();
    volumePointer = event.pointerId;
    volumeInput.focus({ preventScroll: true });
    volumeInput.setPointerCapture(volumePointer);
    setVolumeFromPointer(event);
});
volumeInput.addEventListener('pointermove', event => {
    if (event.pointerId === volumePointer) setVolumeFromPointer(event);
});
volumeInput.addEventListener('pointerup', event => {
    if (event.pointerId !== volumePointer) return;
    setVolumeFromPointer(event);
    volumePointer = null;
    volumeInput.releasePointerCapture(event.pointerId);
});
for (const event of ['pointercancel', 'lostpointercapture']) {
    volumeInput.addEventListener(event, () => { volumePointer = null; });
}
playButton.addEventListener('click', async () => {
    if (startingAudio) return;
    if (audio.playing) {
        audio.stop();
        syncPlayButton();
        return;
    }
    startingAudio = true;
    playButton.disabled = true;
    audioStatus.textContent = '';
    try {
        commitDrawing();
        model.sampleRate = await audio.prepare();
        model.setHarmonics(model.harmonics);
        render();
        audio.start(model);
        syncPlayButton();
    } catch (error) { reportAudioError(error); }
    finally {
        startingAudio = false;
        playButton.disabled = false;
    }
});

window.addEventListener('pagehide', () => audio.stop());
logMagnitude.addEventListener('change', () => {
    byId('fourierPlayground').classList.toggle('fs-log-magnitude', logMagnitude.checked);
    syncSliders();
});
function onPlotResize() {
    applyPlotWidth();
    draw();
}
window.addEventListener('resize', onPlotResize);
if (window.ResizeObserver) new ResizeObserver(onPlotResize).observe(canvas);

const shareButton = byId('btnShare');
let shareFeedbackTimer = null;
shareButton.setAttribute('aria-label', 'Share plot');

function snapshot() {
    const formula = formulaApplied ? formulaInput.value.trim() : '';
    return captureSnapshot(model, {
        volume: audio.volume,
        logMagnitude: logMagnitude.checked,
        magnitudeScale, dcMax, inspectedHarmonic,
        phaseEnds: sliders.filter(s => s.kind === 'phase' && s.slider.dataset.phaseEnd === 'true').map(s => s.k),
        spectrumScroll: document.querySelector('.fs-spectrum-scroll').scrollLeft,
        pageScroll: Math.max(0, window.scrollY)
    }, formula || null);
}

function applySharedFormula(formula) {
    formulaInput.value = formula || '';
    formulaApplied = Boolean(formula);
    reportFormula('');
    syncFormulaChip();
    renderFormulaPreview();
}

async function copyShareLink(linkPromise) {
    try {
        if (navigator.clipboard?.write && window.ClipboardItem) {
            // Start the clipboard request in the click gesture, while URL
            // compression runs, for browsers requiring transient activation.
            await navigator.clipboard.write([new ClipboardItem({
                'text/plain': linkPromise.then(link => new Blob([link], { type: 'text/plain' }))
            })]);
        } else if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(await linkPromise);
        } else { throw new Error('Clipboard unavailable'); }
        return true;
    } catch {
        const link = await linkPromise;
        byId('shareFallback').hidden = false;
        byId('shareLink').value = link;
        byId('shareLink').focus();
        byId('shareLink').select();
        try {
            if (document.execCommand('copy')) {
                byId('shareFallback').hidden = true;
                return true;
            }
        } catch { /* Keep the selected link available for manual copying. */ }
        return false;
    }
}

shareButton.addEventListener('click', async () => {
    clearTimeout(shareFeedbackTimer);
    byId('shareError').textContent = '';
    byId('shareFallback').hidden = true;
    shareButton.disabled = true;
    shareButton.textContent = 'Copying…';
    try {
        commitDrawing();
        render(false);
        // Capture synchronously; later edits cannot alter an in-flight share.
        const state = snapshot();
        const linkPromise = encodeSnapshot(state).then(token => {
            const url = new URL(window.location.href);
            url.hash = new URLSearchParams({ plot: token }).toString();
            return url.href;
        });
        const copied = await copyShareLink(linkPromise);
        shareButton.textContent = copied ? 'Copied!' : 'Share plot';
        byId('shareStatus').textContent = copied ? 'Plot link copied.' : 'Select and copy the plot link below.';
        shareFeedbackTimer = setTimeout(() => { shareButton.textContent = 'Share plot'; }, 2500);
    } catch {
        shareButton.textContent = 'Share plot';
        byId('shareError').textContent = 'Unable to create this plot link. Please try again.';
    } finally { shareButton.disabled = false; }
});

let loadRevision = 0;
async function loadSharedPlot() {
    const revision = ++loadRevision;
    const token = new URLSearchParams(window.location.hash.slice(1)).get('plot');
    if (!token) { byId('fourierPlayground').inert = false; render(); return; }
    const root = byId('fourierPlayground');
    root.inert = true;
    byId('shareError').textContent = '';
    try {
        const state = await decodeSnapshot(token);
        if (revision !== loadRevision) return;
        audio.stop();
        syncPlayButton();
        drawingPointer = null;
        drawingDirty = false;
        activeSliders.clear();
        activeNumberInputs.clear();
        if (pendingFrame !== null) cancelAnimationFrame(pendingFrame);
        pendingFrame = null;
        grid.replaceChildren();
        sliders = [];
        const view = restoreSnapshot(model, state);
        applySharedFormula(state.formula);
        magnitudeScale = view.magnitudeScale;
        dcMax = view.dcMax;
        inspectedHarmonic = view.inspectedHarmonic;
        logMagnitude.checked = view.logMagnitude;
        root.classList.toggle('fs-log-magnitude', view.logMagnitude);
        audio.setVolume(view.volume);
        volumeInput.value = String(view.volume);
        byId('volumeLabel').textContent = `${Math.round(view.volume * 100)}%`;
        byId('audioStatus').textContent = '';
        byId('filterStatus').textContent = '';
        // Preserve the snapshot exactly, even at a different viewport height.
        render(false, false);
        const phaseEnds = new Set(view.phaseEnds);
        for (const s of sliders) s.slider.dataset.phaseEnd = String(s.kind === 'phase' && phaseEnds.has(s.k));
        syncSliders();
        requestAnimationFrame(() => {
            if (revision !== loadRevision) return;
            document.querySelector('.fs-spectrum-scroll').scrollLeft = view.spectrumScroll;
            window.scrollTo(0, view.pageScroll);
        });
    } catch {
        if (revision !== loadRevision) return;
        byId('shareError').textContent = 'This plot link is invalid or unsupported.';
        render();
    } finally { if (revision === loadRevision) root.inert = false; }
}

window.addEventListener('hashchange', loadSharedPlot);
loadSharedPlot();
