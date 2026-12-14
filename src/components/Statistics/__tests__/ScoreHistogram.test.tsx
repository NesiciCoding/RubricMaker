import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import ScoreHistogram from '../ScoreHistogram';
import { buildHistogramData } from '../../../utils/scoreHistogram';

// ResponsiveContainer uses ResizeObserver and reports 0-size in jsdom; mock it
// to render children directly with a fixed size so Recharts renders the SVG.
vi.mock('recharts', async (importOriginal) => {
    const mod = await importOriginal<typeof import('recharts')>();
    return {
        ...mod,
        ResponsiveContainer: ({ children }: { children: React.ReactElement<{ width?: number; height?: number }> }) =>
            React.cloneElement(children, { width: 600, height: 400 }),
        Tooltip: ({ formatter }: { formatter?: (v: unknown) => unknown }) => (
            <div data-testid="tooltip">
                {formatter ? String(formatter(1)) : ''}
                {formatter ? String(formatter(2)) : ''}
                {formatter ? String(formatter('nope')) : ''}
            </div>
        ),
    };
});

describe('buildHistogramData', () => {
    it('returns 10 buckets for any non-empty input', () => {
        const data = buildHistogramData([10, 55, 90]);
        expect(data).toHaveLength(10);
    });

    it('returns 10 buckets for an empty input', () => {
        const data = buildHistogramData([]);
        expect(data).toHaveLength(10);
        expect(data.every((b) => b.count === 0)).toBe(true);
    });

    it('places score 55 into the 50–60 bucket (index 5)', () => {
        const data = buildHistogramData([55]);
        expect(data[5].range).toBe('50–60');
        expect(data[5].count).toBe(1);
        expect(data.filter((b) => b.count > 0)).toHaveLength(1);
    });

    it('places score 0 into the 0–10 bucket', () => {
        const data = buildHistogramData([0]);
        expect(data[0].count).toBe(1);
    });

    it('places score 100 into the 90–100 bucket (clamped to index 9)', () => {
        const data = buildHistogramData([100]);
        expect(data[9].count).toBe(1);
    });

    it('places score 90 into the 90–100 bucket', () => {
        const data = buildHistogramData([90]);
        expect(data[9].count).toBe(1);
    });

    it('correctly counts multiple scores across different buckets', () => {
        const data = buildHistogramData([5, 15, 25, 35, 45, 55, 65, 75, 85, 95]);
        expect(data.every((b) => b.count === 1)).toBe(true);
    });

    it('correctly counts multiple scores in the same bucket', () => {
        const data = buildHistogramData([70, 72, 78, 79]);
        expect(data[7].count).toBe(4);
    });
});

describe('ScoreHistogram component', () => {
    it('renders a "No scores" message when scores array is empty', () => {
        render(<ScoreHistogram scores={[]} />);
        expect(screen.getByText(/no scores/i)).toBeTruthy();
    });

    it('renders without crashing when given valid scores', () => {
        const { container } = render(<ScoreHistogram scores={[20, 55, 80, 90]} />);
        expect(container.firstChild).toBeTruthy();
    });

    it('renders a chart container (recharts svg) when scores are present', () => {
        const { container } = render(<ScoreHistogram scores={[30, 60, 90]} />);
        // Recharts renders an SVG
        expect(container.querySelector('svg')).toBeTruthy();
    });

    it('formats the tooltip with student counts and percentages', () => {
        render(<ScoreHistogram scores={[30, 60, 90]} />);
        const out = screen.getByTestId('tooltip').textContent ?? '';
        // 1 student → singular; 2 students → plural; non-number count → 0
        expect(out).toContain('1 student');
        expect(out).toContain('2 students');
        expect(out).toContain('0 student');
        expect(out).toContain('Count');
    });
});
