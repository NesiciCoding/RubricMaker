import { useMemo } from 'react';
import type { Step } from 'react-joyride';

const MOBILE_QUERY = '(max-width: 768px)';

export function isMobileViewport(): boolean {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia(MOBILE_QUERY).matches
        : false;
}

export function isElementVisible(element: HTMLElement): boolean {
    let current: HTMLElement | null = element;
    while (current) {
        if (current === document.body) break;
        const { display, visibility } = getComputedStyle(current);
        if (display === 'none' || visibility === 'hidden' || current.hidden) return false;
        current = current.parentElement;
    }
    return true;
}

/**
 * Steps with a `before` hook can make their target appear (tab switches).
 * Other steps whose target is missing or hidden would stall the tour and are dropped.
 */
export function selectAvailableSteps(steps: Step[], autoPlacement: boolean): Step[] {
    return steps
        .filter((step) => {
            if (step.before) return true;
            if (typeof step.target !== 'string') return true;
            const element = document.querySelector<HTMLElement>(step.target);
            return element !== null && isElementVisible(element);
        })
        .map((step) =>
            autoPlacement && step.placement && step.placement !== 'center' ? { ...step, placement: 'auto' } : step
        );
}

export function usePageTour(steps: Step[], run: boolean, autoPlacement = true): Step[] {
    return useMemo(
        () => (run ? selectAvailableSteps(steps, autoPlacement || isMobileViewport()) : []),
        [run, steps, autoPlacement]
    );
}
