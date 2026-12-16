import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Joyride, STATUS } from 'react-joyride';
import type { EventData, Locale, Step } from 'react-joyride';
import { usePageTour } from '../../hooks/usePageTour';
import { usePageTourRegistry } from '../../context/TourContext';

const TOUR_OPTIONS = {
    showProgress: true,
    buttons: ['back', 'skip', 'primary'] as ('back' | 'skip' | 'primary')[],
    primaryColor: 'var(--accent)',
    backgroundColor: 'var(--bg-elevated)',
    textColor: 'var(--text)',
    arrowColor: 'var(--bg-elevated)',
    overlayColor: 'rgba(0, 0, 0, 0.6)',
    zIndex: 1000,
};

const REQUEST_START_DELAY_MS = 350;

// Joyride's shift middleware only clamps the cross axis by default; tall cards on small screens
// then place the tooltip above the viewport. Clamp both axes so the tooltip stays on screen.
const FLOATING_OPTIONS = {
    shiftOptions: {
        padding: 10,
        crossAxis: true,
        boundary: typeof document === 'undefined' ? undefined : document.body,
    },
};

interface PageTourProps {
    steps: Step[];
    run: boolean;
    onFinish: () => void;
    onEvent?: (data: EventData) => void;
    onStartRequest?: () => void;
    /** Stable tour id used by the docs tour directory to start this page's tour after navigation. */
    tourId?: string;
    /** Per-page steps use Joyride's auto placement; the main tour keeps explicit sidebar placements on desktop. */
    autoPlacement?: boolean;
}

export default function PageTour({
    steps,
    run,
    onFinish,
    onEvent,
    onStartRequest,
    tourId,
    autoPlacement = true,
}: PageTourProps) {
    const { t } = useTranslation();
    const rawSteps = usePageTour(steps, run, autoPlacement);
    // A prepare action can update page state (tabs, filters) and rebuild the passed steps.
    // Keep the step list that the tour started with so Joyride does not skip a prepared step.
    const [frozenSteps, setFrozenSteps] = useState<Step[] | null>(null);
    useEffect(() => {
        if (run && frozenSteps === null) {
            setFrozenSteps(rawSteps);
        } else if (!run && frozenSteps !== null) {
            setFrozenSteps(null);
        }
    }, [run, rawSteps, frozenSteps]);
    const filtered = run ? (frozenSteps ?? rawSteps) : [];
    const emptyFallback = useMemo<Step>(
        () => ({
            target: 'body',
            title: t('tour.empty_title'),
            content: t('tour.empty_content'),
            placement: 'center',
            skipBeacon: true,
        }),
        [t]
    );
    const available = run && filtered.length === 0 ? [emptyFallback] : filtered;
    const { registerPageTour, pendingTourId, clearTourRequest } = usePageTourRegistry();
    // Joyride fills {current} and {total} itself; i18next leaves single braces alone.
    const locale = useMemo<Locale>(
        () => ({
            back: t('tour.back'),
            close: t('tour.close'),
            last: t('tour.last'),
            next: t('tour.next'),
            nextWithProgress: t('tour.next_with_progress'),
            open: t('tour.open'),
            skip: t('tour.skip'),
        }),
        [t]
    );

    const startRef = useRef(onStartRequest);

    useEffect(() => {
        startRef.current = onStartRequest;
    });
    const registrable = onStartRequest !== undefined;

    useEffect(() => {
        if (!registrable) return;
        return registerPageTour(() => startRef.current?.(), tourId);
    }, [registrable, registerPageTour, tourId]);

    useEffect(() => {
        if (!tourId || pendingTourId !== tourId) return;
        const timer = setTimeout(() => {
            clearTourRequest();
            startRef.current?.();
        }, REQUEST_START_DELAY_MS);
        return () => clearTimeout(timer);
    }, [tourId, pendingTourId, clearTourRequest]);

    const handleEvent = useMemo(
        () => (data: EventData) => {
            onEvent?.(data);
            if (data.status === STATUS.FINISHED || data.status === STATUS.SKIPPED) onFinish();
        },
        [onEvent, onFinish]
    );

    return (
        <Joyride
            steps={available}
            run={run}
            continuous
            onEvent={handleEvent}
            options={TOUR_OPTIONS}
            floatingOptions={FLOATING_OPTIONS}
            locale={locale}
            styles={{
                tooltipContainer: { textAlign: 'left' },
                // Joyride labels its primary button with `backgroundColor`, which painted the tour's
                // background colour on the accent fill (6.36:1 light, 5.85:1 dark) instead of the
                // accent's own label that clears AAA (#533).
                buttonPrimary: { background: 'var(--accent)', color: 'var(--accent-fg)' },
            }}
        />
    );
}
