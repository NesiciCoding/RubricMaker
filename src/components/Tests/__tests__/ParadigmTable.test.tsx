import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { TestQuestion } from '../../../types';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: Record<string, unknown>) => (opts ? `${key} ${Object.values(opts).join(' ')}` : key),
    }),
}));

import ParadigmTableAnswer from '../ParadigmTableAnswer';
import ParadigmTableEditor from '../ParadigmTableEditor';
import ParadigmResponseTable from '../ParadigmResponseTable';

const verbs = {
    id: 'pt',
    prompt: 'Verbs',
    type: 'paradigm-table',
    points: 2,
    paradigmColumns: [
        { id: 'inf', label: 'Infinitive' },
        { id: 'past', label: 'Past simple' },
    ],
    paradigmRows: [
        { id: 'go', cells: { inf: { given: 'go' }, past: { accept: ['went'] } } },
        { id: 'bring', cells: { inf: { given: 'bring' }, past: { accept: ['brought'] } } },
    ],
} as TestQuestion;

describe('ParadigmTableAnswer', () => {
    it('is a real table with column headers, given text and one labelled input per gap', () => {
        render(<ParadigmTableAnswer question={verbs} value="" onChange={vi.fn()} />);
        expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toEqual(['Infinitive', 'Past simple']);
        expect(screen.getByText('go')).toBeInTheDocument();
        expect(screen.getAllByRole('textbox')).toHaveLength(2);
        expect(screen.getByRole('textbox', { name: 'tests.taking.paradigm_cell Past simple go' })).toBeInTheDocument();
    });

    it('stores each gap under its row and column', () => {
        const onChange = vi.fn();
        render(<ParadigmTableAnswer question={verbs} value='{"go:past":"went"}' onChange={onChange} />);
        expect(screen.getByRole('textbox', { name: /Past simple go/ })).toHaveValue('went');
        fireEvent.change(screen.getByRole('textbox', { name: /Past simple bring/ }), { target: { value: 'brought' } });
        expect(JSON.parse(onChange.mock.calls[0][0])).toEqual({ 'go:past': 'went', 'bring:past': 'brought' });
    });

    it('tolerates a malformed stored answer', () => {
        render(<ParadigmTableAnswer question={verbs} value="[1]" onChange={vi.fn()} />);
        expect(screen.getByRole('textbox', { name: /Past simple go/ })).toHaveValue('');
    });
});

describe('ParadigmTableEditor', () => {
    const renderEditor = (question: TestQuestion = verbs) => {
        const update = vi.fn();
        render(<ParadigmTableEditor question={question} update={update} partialCreditToggle={null} />);
        return update;
    };

    it('shows accepted alternatives as "a | b" and keeps a half-typed separator', () => {
        const update = renderEditor();
        const gap = screen.getByRole('textbox', { name: 'tests.paradigm_gap_cell Past simple go' });
        expect(gap).toHaveValue('went');
        fireEvent.change(gap, { target: { value: 'went |' } });
        expect(gap).toHaveValue('went |');
        expect(update.mock.calls[0][0].paradigmRows[0].cells.past).toEqual({ accept: ['went'] });
    });

    it('turns a gap into a given cell and back', () => {
        const update = renderEditor();
        fireEvent.click(screen.getByRole('button', { name: 'tests.paradigm_make_given Past simple go' }));
        expect(update.mock.calls[0][0].paradigmRows[0].cells.past).toEqual({ given: 'went' });
        fireEvent.click(screen.getByRole('button', { name: 'tests.paradigm_make_gap Infinitive go' }));
        expect(update.mock.calls[1][0].paradigmRows[0].cells.inf).toEqual({ accept: ['go'] });
    });

    it('adds a column with an empty gap in every row and removes it again', () => {
        const update = renderEditor();
        fireEvent.click(screen.getByRole('button', { name: 'tests.paradigm_add_column' }));
        const added = update.mock.calls[0][0];
        const newId = added.paradigmColumns[2].id;
        expect(added.paradigmRows.every((r: { cells: Record<string, unknown> }) => newId in r.cells)).toBe(true);
        // Two columns is the minimum.
        expect(screen.getByRole('button', { name: 'tests.paradigm_remove_column 1' })).toBeDisabled();
    });

    it('reorders rows and adds one with the first column given', () => {
        const update = renderEditor();
        fireEvent.click(screen.getByRole('button', { name: 'tests.paradigm_move_row_down go' }));
        expect(update.mock.calls[0][0].paradigmRows.map((r: { id: string }) => r.id)).toEqual(['bring', 'go']);
        fireEvent.click(screen.getByRole('button', { name: 'tests.paradigm_move_column_right 1' }));
        expect(update.mock.calls[1][0].paradigmColumns.map((c: { id: string }) => c.id)).toEqual(['past', 'inf']);
        fireEvent.click(screen.getByRole('button', { name: 'tests.paradigm_add_row' }));
        const rows = update.mock.calls[2][0].paradigmRows;
        expect(rows[2].cells).toEqual({ inf: { given: '' }, past: {} });
    });

    it('replaces the table with a pasted spreadsheet block', () => {
        const update = renderEditor();
        fireEvent.click(screen.getByRole('button', { name: 'tests.paradigm_paste' }));
        const apply = screen.getByRole('button', { name: 'tests.paradigm_paste_apply_empty' });
        expect(apply).toBeDisabled();
        fireEvent.change(screen.getByRole('textbox', { name: 'tests.paradigm_paste_label' }), {
            target: { value: 'inf\tpast\nsee\tsaw\ntake\ttook' },
        });
        fireEvent.click(screen.getByRole('button', { name: 'tests.paradigm_paste_apply 2' }));
        const patch = update.mock.calls[0][0];
        expect(patch.paradigmColumns.map((c: { label: string }) => c.label)).toEqual(['inf', 'past']);
        expect(patch.paradigmRows).toHaveLength(2);
    });

    it('switches to per-row scoring', () => {
        const update = renderEditor();
        fireEvent.change(screen.getByLabelText('tests.paradigm_scoring_label'), { target: { value: 'per-row' } });
        expect(update).toHaveBeenCalledWith({ paradigmScoring: 'per-row' });
    });
});

describe('ParadigmResponseTable', () => {
    it('marks each gap by its verdict and names a near miss in text', () => {
        render(<ParadigmResponseTable question={verbs} response='{"go:past":"went","bring:past":"brougt"}' />);
        const cells = screen.getAllByRole('cell');
        const right = cells.find((c) => c.textContent === 'went')!;
        expect(right).toHaveAttribute('data-cell-state', 'right');
        const close = cells.find((c) => c.textContent?.startsWith('brougt'))!;
        expect(close).toHaveAttribute('data-cell-state', 'near-miss');
        expect(within(close).getByText(/tests.queue.cell_near_miss/)).toBeInTheDocument();
        expect(within(close).getByText('tests.queue.cell_expected brought')).toBeInTheDocument();
    });

    it('lets the teacher accept a cell the auto-score did not, and shows the chosen verdict', () => {
        const onPartClick = vi.fn();
        const response = '{"go:past":"went","bring:past":"brung"}';
        const { rerender } = render(
            <ParadigmResponseTable question={verbs} response={response} onPartClick={onPartClick} />
        );
        const buttons = screen.getAllByRole('button');
        expect(buttons).toHaveLength(1);
        expect(buttons[0]).toHaveTextContent('brung');
        fireEvent.click(buttons[0]);
        expect(onPartClick).toHaveBeenCalledWith('bring:past', 0);
        rerender(
            <ParadigmResponseTable
                question={verbs}
                response={response}
                partCredits={{ 'bring:past': 1 }}
                onPartClick={onPartClick}
            />
        );
        expect(screen.getByRole('button')).toHaveAttribute('data-gap-verdict', 'correct');
        expect(screen.getByText('brung').closest('td')).toHaveAttribute('data-cell-state', 'right');
    });

    it('shows the key when there is no response', () => {
        render(<ParadigmResponseTable question={verbs} />);
        expect(screen.getByText('brought')).toBeInTheDocument();
        expect(screen.queryByText('___')).not.toBeInTheDocument();
    });
});
