import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import ChartDataTable from '../ChartDataTable';

describe('ChartDataTable', () => {
    it('gives the chart a named, visually hidden table with row and column headers', () => {
        render(
            <ChartDataTable
                caption="Per-criterion average"
                columns={['Criterion', 'Average']}
                rows={[
                    ['Content', '72%'],
                    ['Grammar', 64],
                ]}
            />
        );
        const table = screen.getByRole('table', { name: 'Per-criterion average' });
        expect(table).toHaveClass('sr-only');
        expect(
            within(table)
                .getAllByRole('columnheader')
                .map((th) => th.textContent)
        ).toEqual(['Criterion', 'Average']);
        expect(within(table).getByRole('rowheader', { name: 'Grammar' })).toBeInTheDocument();
        expect(within(table).getByRole('cell', { name: '64' })).toBeInTheDocument();
    });

    it('shows a dash for a missing value instead of an empty cell', () => {
        render(<ChartDataTable caption="Trend" columns={['Assessment', 'Class A']} rows={[['Essay 1', null]]} />);
        expect(screen.getByRole('cell', { name: '—' })).toBeInTheDocument();
    });
});
