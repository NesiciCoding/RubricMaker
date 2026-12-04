/** The status colours as text: the plain tokens are tuned for fills, the -text variants for contrast. */
export function asTextColor(color: string): string {
    return color.replace(/var\(--(red|yellow|green)\)/, 'var(--$1-text)');
}

export function ritColor(value: number | null): string {
    if (value === null) return 'var(--text-muted)';
    if (value < 0.2) return 'var(--red-text)';
    if (value < 0.3) return 'var(--yellow-text)';
    return 'var(--green-text)';
}

export function discriminationColor(value: number | null): string {
    if (value === null) return 'var(--text-muted)';
    if (value < 0.1) return 'var(--red)';
    if (value < 0.3) return 'var(--yellow)';
    return 'var(--green)';
}

/** p-value (difficulty): low = hard, high = easy; the extremes are the ones worth a second look. */
export function pValueColor(value: number | null): string {
    if (value === null) return 'var(--text-muted)';
    if (value < 0.3 || value > 0.9) return 'var(--red)';
    if (value < 0.5) return 'var(--yellow)';
    return 'var(--green)';
}
