import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, waitFor } from '@testing-library/react';
import type { EventData, Step } from 'react-joyride';
import PageTour from './PageTour';
import i18n, { i18nReady } from '../../i18n';
import { TourProvider, usePageTourRegistry } from '../../context/TourContext';

const joyride = vi.hoisted(() => ({
    props: null as null | {
        steps: Step[];
        run: boolean;
        onEvent: (d: EventData) => void;
        locale?: Record<string, unknown>;
        floatingOptions?: { shiftOptions?: { crossAxis?: boolean } };
    },
}));

vi.mock('react-joyride', () => ({
    Joyride: (props: {
        steps: Step[];
        run: boolean;
        onEvent: (d: EventData) => void;
        locale?: Record<string, unknown>;
        floatingOptions?: { shiftOptions?: { crossAxis?: boolean } };
    }) => {
        joyride.props = props;
        return (
            <div
                data-testid="joyride"
                data-run={String(props.run)}
                data-steps={props.steps.length}
                data-shift-cross={String(props.floatingOptions?.shiftOptions?.crossAxis)}
            />
        );
    },
    STATUS: { FINISHED: 'finished', SKIPPED: 'skipped' },
}));

const steps: Step[] = [
    { target: '[data-tour="present"]', content: 'a', placement: 'right' },
    { target: '[data-tour="missing"]', content: 'b', placement: 'top' },
    { target: 'body', content: 'c', placement: 'center' },
];

function stubViewport(mobile: boolean) {
    window.matchMedia = ((q: string) => ({
        matches: mobile && q.includes('768px'),
        media: q,
    })) as typeof window.matchMedia;
}

describe('PageTour', () => {
    beforeEach(() => {
        joyride.props = null;
        document.body.insertAdjacentHTML('beforeend', '<div data-tour="present"></div>');
        stubViewport(false);
    });
    afterEach(() => {
        document.body.innerHTML = '';
    });

    it('drops steps whose target is missing or hidden when the tour starts', () => {
        document.body.insertAdjacentHTML('beforeend', '<div data-tour="hidden" style="display: none"></div>');
        const withHidden: Step[] = [...steps, { target: '[data-tour="hidden"]', content: 'd', placement: 'top' }];
        render(<PageTour steps={withHidden} run onFinish={() => {}} />);
        expect(screen.getByTestId('joyride')).toHaveAttribute('data-steps', '2');
    });

    it('clamps tooltips on both axes so tall targets stay on screen', () => {
        render(<PageTour steps={steps} run onFinish={() => {}} />);
        expect(screen.getByTestId('joyride')).toHaveAttribute('data-shift-cross', 'true');
    });

    it('keeps the starting step list while the tour is running', () => {
        const { rerender } = render(<PageTour steps={steps} run onFinish={() => {}} />);
        expect(screen.getByTestId('joyride')).toHaveAttribute('data-steps', '2');
        rerender(
            <PageTour
                steps={[{ target: '[data-tour="present"]', content: 'changed', placement: 'top' }]}
                run
                onFinish={() => {}}
            />
        );
        expect(screen.getByTestId('joyride')).toHaveAttribute('data-steps', '2');
    });

    it('keeps prepared steps whose target appears after a before hook', () => {
        const prepared: Step[] = [
            { target: '[data-tour="later"]', content: 'x', placement: 'top', before: async () => {} },
        ];
        render(<PageTour steps={prepared} run onFinish={() => {}} />);
        expect(screen.getByTestId('joyride')).toHaveAttribute('data-steps', '1');
    });

    it('shows a fallback step when no target is visible', () => {
        render(<PageTour steps={[steps[1]]} run onFinish={() => {}} />);
        expect(screen.getByTestId('joyride')).toHaveAttribute('data-steps', '1');
        expect(joyride.props!.steps[0].target).toBe('body');
        expect(String(joyride.props!.steps[0].title)).toBeTruthy();
    });

    it('uses auto placement for page tours (except center) and honours autoPlacement={false} on desktop', () => {
        const { unmount } = render(<PageTour steps={steps} run onFinish={() => {}} />);
        expect(joyride.props!.steps.map((s) => s.placement)).toEqual(['auto', 'center']);
        unmount();
        render(<PageTour steps={steps} run onFinish={() => {}} autoPlacement={false} />);
        expect(joyride.props!.steps.map((s) => s.placement)).toEqual(['right', 'center']);
    });

    it('forces auto placement on mobile even when autoPlacement is false', () => {
        stubViewport(true);
        render(<PageTour steps={steps} run onFinish={() => {}} autoPlacement={false} />);
        expect(joyride.props!.steps.map((s) => s.placement)).toEqual(['auto', 'center']);
    });

    it('calls onFinish for finished and skipped, not for other statuses', () => {
        const onFinish = vi.fn();
        render(<PageTour steps={steps} run onFinish={onFinish} />);
        act(() => joyride.props!.onEvent({ status: 'running' } as EventData));
        expect(onFinish).not.toHaveBeenCalled();
        act(() => joyride.props!.onEvent({ status: 'finished' } as EventData));
        act(() => joyride.props!.onEvent({ status: 'skipped' } as EventData));
        expect(onFinish).toHaveBeenCalledTimes(2);
    });

    it('registers a start request that the sidebar can trigger via the tour context', () => {
        const onStart = vi.fn();
        function Trigger() {
            const { hasPageTour, startPageTour } = usePageTourRegistry();
            return (
                <button onClick={startPageTour} data-has={String(hasPageTour)}>
                    go
                </button>
            );
        }
        const { unmount } = render(
            <TourProvider>
                <PageTour steps={steps} run={false} onFinish={() => {}} onStartRequest={onStart} />
                <Trigger />
            </TourProvider>
        );
        const btn = screen.getByText('go');
        expect(btn).toHaveAttribute('data-has', 'true');
        act(() => btn.click());
        expect(onStart).toHaveBeenCalledTimes(1);
        unmount();
    });

    it('starts a page tour when the tour directory requests its id', async () => {
        const onStart = vi.fn();
        function Trigger() {
            const { requestTour } = usePageTourRegistry();
            return <button onClick={() => requestTour('rubrics')}>request</button>;
        }
        render(
            <TourProvider>
                <PageTour steps={steps} run={false} onFinish={() => {}} onStartRequest={onStart} tourId="rubrics" />
                <Trigger />
            </TourProvider>
        );
        act(() => screen.getByText('request').click());
        await waitFor(() => expect(onStart).toHaveBeenCalledTimes(1), { timeout: 1000 });
    });

    it('does not register when no onStartRequest is given', () => {
        render(
            <TourProvider>
                <PageTour steps={steps} run={false} onFinish={() => {}} />
            </TourProvider>
        );
        expect(screen.getByTestId('joyride')).toHaveAttribute('data-run', 'false');
    });

    // #615: Joyride's buttons were always English ('Last', 'Next (1 of 5)').
    it('labels the tour buttons in the interface language', async () => {
        await i18nReady;
        await i18n.changeLanguage('en');
        render(<PageTour steps={steps} run onFinish={() => {}} />);
        expect(joyride.props!.locale).toEqual({
            back: 'Back',
            close: 'Close',
            last: 'Done',
            next: 'Next',
            nextWithProgress: 'Next ({current} of {total})',
            open: 'Open the tour step',
            skip: 'Skip tour',
        });
    });
});
