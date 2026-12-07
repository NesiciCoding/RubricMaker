import type { ImageLabelMode, ImageLabelRect, ImageLabelZone } from '../types';
import { nanoid } from './nanoid';

/** Smallest zone side, in percent of the image; a smaller drag is treated as a click. */
export const MIN_ZONE_PERCENT = 3;

const round = (value: number) => Math.round(value * 10) / 10;

/** Keeps a rectangle inside the image and at least the minimum size, rounded to a tenth of a percent. */
export function clampRect(rect: ImageLabelRect): ImageLabelRect {
    const w = Math.min(100, Math.max(MIN_ZONE_PERCENT, rect.w));
    const h = Math.min(100, Math.max(MIN_ZONE_PERCENT, rect.h));
    const x = Math.min(100 - w, Math.max(0, rect.x));
    const y = Math.min(100 - h, Math.max(0, rect.y));
    return { x: round(x), y: round(y), w: round(w), h: round(h) };
}

/** The rectangle spanned by a drag from one point to another (both in percent), or null when too small to be a zone. */
export function rectFromDrag(from: { x: number; y: number }, to: { x: number; y: number }): ImageLabelRect | null {
    const x = Math.max(0, Math.min(from.x, to.x));
    const y = Math.max(0, Math.min(from.y, to.y));
    const w = Math.min(100, Math.max(from.x, to.x)) - x;
    const h = Math.min(100, Math.max(from.y, to.y)) - y;
    if (w < MIN_ZONE_PERCENT || h < MIN_ZONE_PERCENT) return null;
    return clampRect({ x, y, w, h });
}

export function moveRect(rect: ImageLabelRect, dx: number, dy: number): ImageLabelRect {
    return clampRect({ ...rect, x: rect.x + dx, y: rect.y + dy });
}

/** Resizes from the bottom-right corner, never past the image's edge. */
export function resizeRect(rect: ImageLabelRect, dw: number, dh: number): ImageLabelRect {
    return clampRect({
        ...rect,
        w: Math.min(100 - rect.x, rect.w + dw),
        h: Math.min(100 - rect.y, rect.h + dh),
    });
}

/** A pointer position over an element, in percent of its size. */
export function pointInPercent(clientX: number, clientY: number, box: DOMRect): { x: number; y: number } {
    if (box.width <= 0 || box.height <= 0) return { x: 0, y: 0 };
    return {
        x: Math.min(100, Math.max(0, ((clientX - box.left) / box.width) * 100)),
        y: Math.min(100, Math.max(0, ((clientY - box.top) / box.height) * 100)),
    };
}

/** A new zone in the middle of the image, for adding one without a pointer. */
export function centredZone(id: string): ImageLabelZone {
    return { id, rect: { x: 40, y: 40, w: 20, h: 15 }, correctLabel: '', altText: '' };
}

/** Pairs of zones whose rectangles overlap, by index; a student cannot tell which one a click meant. */
export function overlappingZones(zones: ImageLabelZone[]): [number, number][] {
    const pairs: [number, number][] = [];
    for (let i = 0; i < zones.length; i++) {
        for (let j = i + 1; j < zones.length; j++) {
            const a = zones[i].rect;
            const b = zones[j].rect;
            if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) pairs.push([i, j]);
        }
    }
    return pairs;
}

/** Zones from an untrusted file: a rectangle of numbers is required and kept on the image; ids are made fresh when missing or repeated. */
export function importImageLabelZones(raw: unknown): ImageLabelZone[] | undefined {
    if (!Array.isArray(raw)) return undefined;
    const seen = new Set<string>();
    const zones = raw.flatMap((entry): ImageLabelZone[] => {
        if (!entry || typeof entry !== 'object') return [];
        const record = entry as Record<string, unknown>;
        const rect = record.rect as Record<string, unknown> | undefined;
        if (!rect || typeof rect !== 'object') return [];
        const [x, y, w, h] = (['x', 'y', 'w', 'h'] as const).map((key) => rect[key]);
        if (![x, y, w, h].every((n) => typeof n === 'number' && Number.isFinite(n))) return [];
        const id = typeof record.id === 'string' && record.id && !seen.has(record.id) ? record.id : nanoid();
        seen.add(id);
        const text = (value: unknown) => (typeof value === 'string' ? value : undefined);
        const correctLabel = text(record.correctLabel);
        const altText = text(record.altText);
        return [
            {
                id,
                rect: clampRect({ x: x as number, y: y as number, w: w as number, h: h as number }),
                ...(correctLabel !== undefined ? { correctLabel } : {}),
                ...(altText !== undefined ? { altText } : {}),
                ...(record.isTarget === true ? { isTarget: true } : {}),
            },
        ];
    });
    return zones.length > 0 ? zones : undefined;
}

export function importImageLabelMode(raw: unknown): ImageLabelMode | undefined {
    return raw === 'labels' || raw === 'hotspot' ? raw : undefined;
}
