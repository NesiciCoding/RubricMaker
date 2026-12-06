import { useEffect } from 'react';

/**
 * Chromium scrolls a Tab-focused element into view only when none of it is showing, so a control
 * half-cut by an `overflow: auto` strip, table or list (the topbar actions, chip rows, the export
 * roster) stayed partly hidden while focused — WCAG 2.4.11 Focus Not Obscured. After keyboard
 * navigation this reveals the whole element in every scroller, the smallest scroll that does it,
 * and `scroll-margin` on `:focus-visible` leaves room for the ring. Pointer focus is left alone so
 * a click never makes the page jump.
 *
 * Mount once, near the app root.
 */
export function useRevealKeyboardFocus(): void {
    useEffect(() => {
        let fromKeyboard = false;
        const onKeyDown = () => {
            fromKeyboard = true;
        };
        const onPointerDown = () => {
            fromKeyboard = false;
        };
        const onFocusIn = (event: FocusEvent) => {
            const target = event.target;
            if (!fromKeyboard || !(target instanceof HTMLElement) || target === document.body) return;
            target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
        };
        document.addEventListener('keydown', onKeyDown, true);
        document.addEventListener('pointerdown', onPointerDown, true);
        document.addEventListener('focusin', onFocusIn);
        return () => {
            document.removeEventListener('keydown', onKeyDown, true);
            document.removeEventListener('pointerdown', onPointerDown, true);
            document.removeEventListener('focusin', onFocusIn);
        };
    }, []);
}
