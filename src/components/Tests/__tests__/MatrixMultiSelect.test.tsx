import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { TestQuestion } from '../../../types';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));

import MatrixAnswer from '../MatrixAnswer';
import MatrixEditor from '../MatrixEditor';
import { withMatrixMultiSelect } from '../../../utils/matrixMultiSelect';

const grid: TestQuestion = {
    id: 'q',
    type: 'matrix',
    prompt: 'Tick every verb that goes with the noun.',
    points: 2,
    matrixMultiSelect: true,
    matrixColumns: [
        { id: 'make', text: 'make' },
        { id: 'take', text: 'take' },
    ],
    matrixRows: [
        { id: 'd', text: 'a decision', correctColumnId: 'make', correctColumnIds: ['make', 'take'] },
        { id: 'n', text: 'a sneeze', correctColumnId: 'make', correctColumnIds: [] },
    ],
};

describe('MatrixAnswer multi-select', () => {
    it('offers a checkbox per cell and stores every ticked column of a row', () => {
        const onChange = vi.fn();
        const { rerender } = render(<MatrixAnswer question={grid} value='{"d":["make"]}' onChange={onChange} />);
        expect(screen.getAllByRole('checkbox')).toHaveLength(4);
        expect(screen.getByLabelText('a decision — make')).toBeChecked();
        fireEvent.click(screen.getByLabelText('a decision — take'));
        expect(JSON.parse(onChange.mock.calls[0][0])).toEqual({ d: ['make', 'take'] });

        rerender(<MatrixAnswer question={grid} value='{"d":["make"]}' onChange={onChange} />);
        fireEvent.click(screen.getByLabelText('a decision — make'));
        expect(onChange).toHaveBeenLastCalledWith('');
    });

    it('keeps one radio per row for a single-select grid', () => {
        render(<MatrixAnswer question={{ ...grid, matrixMultiSelect: undefined }} value="" onChange={vi.fn()} />);
        expect(screen.getAllByRole('radio')).toHaveLength(4);
    });
});

describe('MatrixEditor multi-select', () => {
    it('keys each row with checkboxes and offers per-row scoring', () => {
        const update = vi.fn();
        render(<MatrixEditor question={grid} update={update} partialCreditToggle={null} />);
        const [decision] = screen.getAllByRole('group', { name: 'tests.matrix_row_answers_label' });
        const take = decision.querySelectorAll('input[type="checkbox"]')[1];
        fireEvent.click(take);
        expect(update.mock.calls[0][0].matrixRows[0].correctColumnIds).toEqual(['make']);
        fireEvent.change(screen.getByLabelText('tests.matrix_scoring_label'), { target: { value: 'per-row' } });
        expect(update).toHaveBeenLastCalledWith({ matrixScoring: 'per-row' });
    });

    it('switches a single-select grid over, carrying each row’s answer', () => {
        const update = vi.fn();
        const single: TestQuestion = {
            ...grid,
            matrixMultiSelect: undefined,
            matrixRows: [{ id: 'd', text: 'a decision', correctColumnId: 'take' }],
        };
        render(<MatrixEditor question={single} update={update} partialCreditToggle={null} />);
        fireEvent.click(screen.getByLabelText('tests.matrix_multi_select'));
        expect(update.mock.calls[0][0]).toMatchObject({
            matrixMultiSelect: true,
            matrixRows: [{ id: 'd', correctColumnId: 'take', correctColumnIds: ['take'] }],
        });
    });
});

describe('withMatrixMultiSelect', () => {
    it('turns back into one answer per row from the first listed column', () => {
        const patch = withMatrixMultiSelect({ ...grid, matrixScoring: 'per-row' }, false);
        expect(patch).toEqual({
            matrixMultiSelect: undefined,
            matrixScoring: undefined,
            matrixRows: [
                { id: 'd', text: 'a decision', correctColumnId: 'make' },
                { id: 'n', text: 'a sneeze', correctColumnId: 'make' },
            ],
        });
    });
});
