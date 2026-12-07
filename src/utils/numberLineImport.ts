import { nanoid } from './nanoid';
import type { NumberLineBand, NumberLineScale, NumberLineTarget } from '../types';

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** A scale from a file: kept only when both ends are numbers, with a positive step and well-formed labels. */
export function importNumberLine(raw: unknown): NumberLineScale | undefined {
    if (!raw || typeof raw !== 'object') return undefined;
    const record = raw as Record<string, unknown>;
    if (!finite(record.min) || !finite(record.max)) return undefined;
    const labels = Array.isArray(record.labels)
        ? record.labels.flatMap((entry) => {
              if (!entry || typeof entry !== 'object') return [];
              const label = entry as Record<string, unknown>;
              return finite(label.at) && typeof label.text === 'string' ? [{ at: label.at, text: label.text }] : [];
          })
        : [];
    return {
        min: record.min,
        max: record.max,
        ...(finite(record.step) && record.step > 0 ? { step: record.step } : {}),
        ...(labels.length > 0 ? { labels } : {}),
    };
}

/** Markers from a file: a missing or repeated id gets a fresh one, so no two markers share an answer slot. */
export function importNumberLineTargets(raw: unknown): NumberLineTarget[] | undefined {
    if (!Array.isArray(raw)) return undefined;
    const seen = new Set<string>();
    const targets = raw.flatMap((entry): NumberLineTarget[] => {
        if (!entry || typeof entry !== 'object') return [];
        const record = entry as Record<string, unknown>;
        const id = typeof record.id === 'string' && record.id && !seen.has(record.id) ? record.id : nanoid();
        seen.add(id);
        return [
            {
                id,
                ...(typeof record.label === 'string' && record.label.trim() ? { label: record.label } : {}),
                ...(finite(record.value) ? { value: record.value } : {}),
            },
        ];
    });
    return targets.length > 0 ? targets : undefined;
}

/** Credit bands from a file: a width of at least 0 percent and a credit between 0 and 1. */
export function importNumberLineBands(raw: unknown): NumberLineBand[] | undefined {
    if (!Array.isArray(raw)) return undefined;
    const bands = raw.flatMap((entry): NumberLineBand[] => {
        if (!entry || typeof entry !== 'object') return [];
        const record = entry as Record<string, unknown>;
        if (!finite(record.withinPct) || !finite(record.credit) || record.withinPct < 0) return [];
        return [{ withinPct: record.withinPct, credit: Math.min(1, Math.max(0, record.credit)) }];
    });
    return bands.length > 0 ? bands : undefined;
}
