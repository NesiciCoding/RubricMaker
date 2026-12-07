import { describe, expect, it } from 'vitest';
import {
    MIN_ZONE_PERCENT,
    centredZone,
    clampRect,
    importImageLabelMode,
    importImageLabelZones,
    moveRect,
    overlappingZones,
    pointInPercent,
    rectFromDrag,
    resizeRect,
} from './imageLabelZones';

describe('image-label zone geometry', () => {
    it('keeps a rectangle on the image and at least the minimum size', () => {
        expect(clampRect({ x: -5, y: 95, w: 1, h: 20 })).toEqual({ x: 0, y: 80, w: MIN_ZONE_PERCENT, h: 20 });
        expect(clampRect({ x: 10.123, y: 10, w: 200, h: 30 })).toEqual({ x: 0, y: 10, w: 100, h: 30 });
    });

    it('draws from a drag in either direction, and ignores a click', () => {
        expect(rectFromDrag({ x: 50, y: 60 }, { x: 20, y: 10 })).toEqual({ x: 20, y: 10, w: 30, h: 50 });
        expect(rectFromDrag({ x: 50, y: 50 }, { x: 51, y: 70 })).toBeNull();
    });

    it('moves inside the image and resizes from the corner without passing its edge', () => {
        const rect = { x: 70, y: 70, w: 20, h: 20 };
        expect(moveRect(rect, 30, -80)).toEqual({ x: 80, y: 0, w: 20, h: 20 });
        expect(resizeRect(rect, 50, -30)).toEqual({ x: 70, y: 70, w: 30, h: MIN_ZONE_PERCENT });
    });

    it('turns a pointer position into percent of the element', () => {
        const box = { left: 100, top: 50, width: 200, height: 100 } as DOMRect;
        expect(pointInPercent(150, 100, box)).toEqual({ x: 25, y: 50 });
        expect(pointInPercent(0, 500, box)).toEqual({ x: 0, y: 100 });
        expect(pointInPercent(1, 1, { left: 0, top: 0, width: 0, height: 0 } as DOMRect)).toEqual({ x: 0, y: 0 });
    });

    it('finds overlapping zones, but not ones that only touch', () => {
        const zone = (id: string, x: number, y: number) => ({ ...centredZone(id), rect: { x, y, w: 10, h: 10 } });
        expect(overlappingZones([zone('a', 0, 0), zone('b', 10, 0), zone('c', 5, 5)])).toEqual([
            [0, 2],
            [1, 2],
        ]);
    });
});

describe('image-label import', () => {
    it('keeps zones with a numeric rectangle, clamped, and makes repeated ids fresh', () => {
        const zones = importImageLabelZones([
            { id: 'a', rect: { x: 10, y: 10, w: 20, h: 20 }, correctLabel: 'roof', altText: 'top', isTarget: true },
            { id: 'a', rect: { x: 95, y: 0, w: 20, h: 20 } },
            { id: 'b', rect: { x: '1', y: 0, w: 1, h: 1 } },
            'junk',
        ]);
        expect(zones).toHaveLength(2);
        expect(zones?.[0]).toEqual({
            id: 'a',
            rect: { x: 10, y: 10, w: 20, h: 20 },
            correctLabel: 'roof',
            altText: 'top',
            isTarget: true,
        });
        expect(zones?.[1].id).not.toBe('a');
        expect(zones?.[1].rect).toEqual({ x: 80, y: 0, w: 20, h: 20 });
        expect(importImageLabelZones([])).toBeUndefined();
        expect(importImageLabelZones('x')).toBeUndefined();
    });

    it('accepts only the two modes', () => {
        expect(importImageLabelMode('hotspot')).toBe('hotspot');
        expect(importImageLabelMode('labels')).toBe('labels');
        expect(importImageLabelMode('drag')).toBeUndefined();
    });
});
