import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useRevealKeyboardFocus } from '../useRevealKeyboardFocus';

describe('useRevealKeyboardFocus', () => {
    let button: HTMLButtonElement;
    let scroll: ReturnType<typeof vi.fn<(arg?: boolean | ScrollIntoViewOptions) => void>>;

    beforeEach(() => {
        button = document.createElement('button');
        document.body.appendChild(button);
        scroll = vi.fn<(arg?: boolean | ScrollIntoViewOptions) => void>();
        button.scrollIntoView = scroll;
    });

    afterEach(() => {
        button.remove();
    });

    it('reveals an element focused from the keyboard with the smallest scroll', () => {
        renderHook(() => useRevealKeyboardFocus());
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
        button.focus();
        expect(scroll).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest' });
    });

    it('leaves pointer focus alone so a click never scrolls the page', () => {
        renderHook(() => useRevealKeyboardFocus());
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
        document.dispatchEvent(new Event('pointerdown'));
        button.focus();
        expect(scroll).not.toHaveBeenCalled();
    });

    it('stops listening once unmounted', () => {
        const { unmount } = renderHook(() => useRevealKeyboardFocus());
        unmount();
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
        button.focus();
        expect(scroll).not.toHaveBeenCalled();
    });
});
