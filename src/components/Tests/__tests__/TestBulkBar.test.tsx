import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import TestBulkBar from '../TestBulkBar';

function renderBar(overrides: Partial<React.ComponentProps<typeof TestBulkBar>> = {}) {
    const handlers = {
        onDuplicate: vi.fn(),
        onMoveTo: vi.fn(),
        onRemove: vi.fn(),
        onSetPoints: vi.fn(),
        onSetLanguage: vi.fn(),
        onCopyFromOpen: vi.fn(),
        onClear: vi.fn(),
    };
    render(
        <TestBulkBar
            count={3}
            hidden={0}
            withIssues={0}
            sections={[{ id: 's1', title: 'Reading', content: '' }]}
            sourceLabel="question 2"
            {...handlers}
            {...overrides}
        />
    );
    return handlers;
}

describe('TestBulkBar', () => {
    it('names the count and runs duplicate, delete and clear', () => {
        const h = renderBar();
        expect(screen.getByTestId('bulk-count')).toHaveTextContent('tests.bulk_selected');
        fireEvent.click(screen.getByTestId('bulk-duplicate'));
        fireEvent.click(screen.getByTestId('bulk-delete'));
        fireEvent.click(screen.getByTestId('bulk-clear'));
        expect(h.onDuplicate).toHaveBeenCalled();
        expect(h.onRemove).toHaveBeenCalled();
        expect(h.onClear).toHaveBeenCalled();
    });

    it('reports hidden and problem questions instead of skipping them', () => {
        renderBar({ hidden: 2, withIssues: 1 });
        const notes = screen.getByTestId('bulk-notes');
        expect(notes).toHaveTextContent('tests.bulk_hidden');
        expect(notes).toHaveTextContent('tests.bulk_issues');
    });

    it('shows no note when nothing is hidden or flagged', () => {
        renderBar();
        expect(screen.queryByTestId('bulk-notes')).toBeNull();
    });

    it('moves to a section or out of every section, ignoring the placeholder', () => {
        const h = renderBar();
        const select = screen.getByTestId('bulk-move');
        fireEvent.change(select, { target: { value: 's1' } });
        fireEvent.change(select, { target: { value: '__none__' } });
        fireEvent.change(select, { target: { value: '' } });
        expect(h.onMoveTo.mock.calls).toEqual([['s1'], [undefined]]);
    });

    it('applies a valid points value once and clears the field; rejects empty and negative values', () => {
        const h = renderBar();
        const apply = screen.getByTestId('bulk-points-apply');
        const input = screen.getByTestId('bulk-points');
        expect(apply).toBeDisabled();
        fireEvent.change(input, { target: { value: '-1' } });
        expect(apply).toBeDisabled();
        fireEvent.change(input, { target: { value: '2.5' } });
        fireEvent.click(apply);
        expect(h.onSetPoints).toHaveBeenCalledWith(2.5);
        expect(input).toHaveValue(null);
    });

    it('sets a language, or resets it to inherit', () => {
        const h = renderBar();
        const select = screen.getByTestId('bulk-language');
        fireEvent.change(select, { target: { value: 'nl' } });
        fireEvent.change(select, { target: { value: '' } });
        expect(h.onSetLanguage.mock.calls).toEqual([['nl'], [undefined]]);
    });

    it('copies only the ticked fields from the open question', () => {
        const h = renderBar();
        const apply = screen.getByTestId('bulk-copy-apply');
        expect(apply).toBeDisabled();
        fireEvent.click(screen.getByLabelText('tests.bulk_copy_standards'));
        fireEvent.click(screen.getByLabelText('tests.bulk_copy_language'));
        fireEvent.click(apply);
        expect(h.onCopyFromOpen).toHaveBeenCalledWith(['standards', 'language']);
        expect(apply).toBeDisabled();
    });

    it('offers no copy section without an open question', () => {
        renderBar({ sourceLabel: null });
        expect(screen.queryByTestId('bulk-copy-apply')).toBeNull();
    });
});
