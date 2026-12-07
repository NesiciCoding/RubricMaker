import { numberLineTicks, scalePercent } from '../../utils/numberLineScale';
import type { NumberLineScale } from '../../types';

export interface ScaleMarker {
    key: string;
    value: number;
    /** Shown on the marker: the marker's number, or a check for the key. */
    text: string;
    tone?: 'answer' | 'key' | 'good' | 'bad';
    title?: string;
}

const TONES: Record<NonNullable<ScaleMarker['tone']>, { color: string; border: string }> = {
    answer: { color: 'var(--accent-fg)', border: 'var(--accent)' },
    key: { color: 'var(--text)', border: 'var(--text)' },
    good: { color: 'var(--green-text)', border: 'var(--green-text)' },
    bad: { color: 'var(--red-text)', border: 'var(--red-text)' },
};

/**
 * The line itself: its ends and labels as ticks, and markers above it. Purely visual — the values are
 * given in text beside it (the sliders, or the results table) — so it is hidden from assistive technology.
 */
export default function NumberLineScaleView({ scale, markers }: { scale: NumberLineScale; markers: ScaleMarker[] }) {
    const ticks = numberLineTicks(scale);
    return (
        <div aria-hidden="true" data-number-line style={{ position: 'relative', height: 64, margin: '0 12px' }}>
            <div
                style={{ position: 'absolute', left: 0, right: 0, top: 30, height: 2, background: 'var(--text-muted)' }}
            />
            {ticks.map((tick, i) => {
                const text = tick.text;
                return (
                    <div
                        key={`${tick.percent}-${i}`}
                        style={{
                            position: 'absolute',
                            left: `${tick.percent}%`,
                            top: 24,
                            transform: 'translateX(-50%)',
                        }}
                    >
                        <div style={{ width: 2, height: 14, margin: '0 auto', background: 'var(--text-muted)' }} />
                        <div className="text-xs text-muted" style={{ whiteSpace: 'nowrap', marginTop: 2 }}>
                            {text}
                        </div>
                    </div>
                );
            })}
            {markers.map((marker) => {
                const tone = TONES[marker.tone ?? 'answer'];
                const filled = (marker.tone ?? 'answer') === 'answer';
                return (
                    <div
                        key={marker.key}
                        data-marker={marker.key}
                        title={marker.title}
                        style={{
                            position: 'absolute',
                            left: `${scalePercent(marker.value, scale)}%`,
                            top: 0,
                            transform: 'translateX(-50%)',
                            minWidth: 22,
                            height: 22,
                            padding: '0 4px',
                            borderRadius: 11,
                            border: `2px solid ${tone.border}`,
                            background: filled ? 'var(--accent)' : 'var(--bg-elevated)',
                            color: tone.color,
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            boxSizing: 'border-box',
                        }}
                    >
                        {marker.text}
                    </div>
                );
            })}
        </div>
    );
}
