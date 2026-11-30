export const LOG_FLOOR_DB = -60;

export function snapPhasePosition(position) {
    const nearest = Math.round(position * 4) / 4;
    // Snap within four percent of the slider travel on either side of a line.
    return Math.abs(position - nearest) < 0.04 ? nearest : position;
}

export function magnitudeToPosition(magnitude, logarithmic) {
    if (!logarithmic) return magnitude;
    if (magnitude <= 0) return 0;
    return Math.max(0, Math.min(1, 1 - 20 * Math.log10(magnitude) / LOG_FLOOR_DB));
}

export function positionToMagnitude(position, logarithmic) {
    if (!logarithmic || position <= 0) return position;
    return 10 ** ((1 - position) * LOG_FLOOR_DB / 20);
}

export function logMagnitudeGrid() {
    const lines = [];
    for (let decade = LOG_FLOOR_DB / 20; decade < 0; decade++) {
        for (let multiple = 1; multiple <= 9; multiple++) {
            const magnitude = multiple * 10 ** decade;
            if (magnitude <= 10 ** (LOG_FLOOR_DB / 20)) continue;
            lines.push({ position: magnitudeToPosition(magnitude, true), major: multiple === 1 });
        }
    }
    return lines;
}

export function formatPhasePi(phase) {
    const multiple = phase / Math.PI;
    if (Math.abs(multiple) < 1e-8) return '0';
    for (let denominator = 1; denominator <= 16; denominator++) {
        const numerator = Math.round(multiple * denominator);
        if (numerator === 0 || Math.abs(numerator / denominator - multiple) > 1e-6) continue;
        const coefficient = numerator === 1 ? '' : String(numerator);
        return `${coefficient}π${denominator === 1 ? '' : `/${denominator}`}`;
    }
    return `${Number(multiple.toPrecision(4))}π`;
}
