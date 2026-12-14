import { describe, it, expect, vi } from 'vitest';
import { capturePointer } from './pointerCapture';

describe('capturePointer', () => {
    it('captures the pointer on the element', () => {
        const el = document.createElement('div');
        const spy = vi.fn();
        el.setPointerCapture = spy;
        capturePointer(el, 7);
        expect(spy).toHaveBeenCalledWith(7);
    });

    it('swallows the NotFoundError thrown for a pointer that is no longer active', () => {
        const el = document.createElement('div');
        el.setPointerCapture = () => {
            throw new DOMException('No active pointer with the given id', 'NotFoundError');
        };
        expect(() => capturePointer(el, 1)).not.toThrow();
    });

    it('ignores a missing element', () => {
        expect(() => capturePointer(null, 1)).not.toThrow();
    });
});
