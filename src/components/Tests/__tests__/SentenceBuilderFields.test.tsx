import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { TestQuestion } from '../../../types';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: Record<string, unknown>) => (opts ? `${key} ${JSON.stringify(opts)}` : key),
    }),
}));

import SentenceBuilderFields from '../SentenceBuilderFields';

const base = { id: 'q1', prompt: '', type: 'sentence-builder', points: 1 } as TestQuestion;

describe('SentenceBuilderFields', () => {
    it('lets the teacher type a second sentence on a new line', () => {
        const update = vi.fn();
        render(<SentenceBuilderFields question={{ ...base, sentenceTargets: ['I go home'] }} update={update} />);
        fireEvent.click(screen.getByRole('button', { name: 'tests.edit_as_text' }));
        const box = screen.getByRole('textbox') as HTMLTextAreaElement;
        fireEvent.change(box, { target: { value: 'I go home\n' } });
        expect(box.value).toBe('I go home\n');
        fireEvent.change(box, { target: { value: 'I go home\nHome I go' } });
        expect(update).toHaveBeenLastCalledWith({ sentenceTargets: ['I go home', 'Home I go'] });
    });

    it('warns when an alternative uses different words than the first sentence', () => {
        render(
            <SentenceBuilderFields
                question={{ ...base, sentenceTargets: ['I go home', 'Home I go', 'I walk home'] }}
                update={vi.fn()}
            />
        );
        expect(screen.getByRole('alert')).toHaveTextContent('"lines":"3"');
    });

    it('edits the target sentence and alternatives as cards, and previews the tiles', () => {
        const update = vi.fn();
        render(<SentenceBuilderFields question={{ ...base, sentenceTargets: ['I go home'] }} update={update} />);
        expect(screen.getByLabelText('tests.builder_tiles_label')).toHaveTextContent('Igohome');
        fireEvent.click(screen.getByRole('button', { name: /tests.builder_add_alternative/ }));
        const alt = screen.getByLabelText(/tests.builder_alternative/);
        fireEvent.change(alt, { target: { value: 'Home I go' } });
        expect(update).toHaveBeenLastCalledWith({ sentenceTargets: ['I go home', 'Home I go'] });
        fireEvent.click(screen.getByRole('button', { name: /tests.builder_remove_alternative/ }));
        expect(update).toHaveBeenLastCalledWith({ sentenceTargets: ['I go home'] });
    });

    it('joins neighbouring tiles into a group and splits it again', () => {
        const update = vi.fn();
        const { rerender } = render(
            <SentenceBuilderFields
                question={{ ...base, sentenceTargets: ['I went to school', 'To school I went'] }}
                update={update}
            />
        );
        fireEvent.click(screen.getByRole('button', { name: /tests.builder_join_tiles .*"left":"went"/ }));
        expect(update).toHaveBeenLastCalledWith({ sentenceTargets: ['I [went to] school', 'To school I went'] });

        rerender(
            <SentenceBuilderFields
                question={{ ...base, sentenceTargets: ['I [went to] school', 'To school I went'] }}
                update={update}
            />
        );
        expect(screen.getByLabelText('tests.builder_target_sentence')).toHaveValue('I [went to] school');
        expect(screen.getByRole('alert')).toHaveTextContent('"lines":"2"');
        fireEvent.click(screen.getByRole('button', { name: /tests.builder_split_tile .*"tile":"went to"/ }));
        expect(update).toHaveBeenLastCalledWith({ sentenceTargets: ['I went to school', 'To school I went'] });
    });

    it('warns about a bracket without its partner', () => {
        render(
            <SentenceBuilderFields
                question={{ ...base, sentenceTargets: ['She [has been waiting'] }}
                update={vi.fn()}
            />
        );
        expect(screen.getByRole('alert')).toHaveTextContent('tests.builder_unbalanced_brackets');
    });

    it('switches to letter tiles: one tile per letter, no word groups, and variant spellings may leave tiles over', () => {
        const update = vi.fn();
        const { rerender } = render(
            <SentenceBuilderFields question={{ ...base, sentenceTargets: ['colour'] }} update={update} />
        );
        fireEvent.change(screen.getByLabelText('tests.builder_unit_label'), { target: { value: 'letter' } });
        expect(update).toHaveBeenLastCalledWith({ builderUnit: 'letter' });

        rerender(
            <SentenceBuilderFields
                question={{ ...base, builderUnit: 'letter', sentenceTargets: ['colour', 'color', 'culler'] }}
                update={update}
            />
        );
        expect(screen.getByLabelText('tests.builder_tiles_label')).toHaveTextContent('colour');
        expect(screen.getByLabelText('tests.builder_tiles_label').querySelectorAll('.te-chip')).toHaveLength(6);
        expect(screen.queryByRole('button', { name: /tests.builder_join_tiles/ })).not.toBeInTheDocument();
        expect(screen.getByText('tests.builder_unit_letter_hint')).toBeInTheDocument();
        // "color" only drops a tile; "culler" needs a second l and an e the tiles don't have.
        expect(screen.getByRole('alert')).toHaveTextContent('tests.builder_alt_spelling_mismatch {"lines":"3"}');

        fireEvent.change(screen.getByLabelText('tests.builder_unit_label'), { target: { value: 'word' } });
        expect(update).toHaveBeenLastCalledWith({ builderUnit: undefined });
    });
});
