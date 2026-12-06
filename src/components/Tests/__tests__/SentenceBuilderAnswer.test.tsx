import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { TestQuestion } from '../../../types';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: Record<string, unknown>) => (opts ? `${key} ${Object.values(opts).join(' ')}` : key),
    }),
}));

import SentenceBuilderAnswer from '../SentenceBuilderAnswer';

const spelling = {
    id: 'q1',
    prompt: 'Spell it.',
    type: 'sentence-builder',
    points: 1,
    builderUnit: 'letter',
    sentenceTiles: ['t', 'e', 'l', 't', 'r', 'e'],
} as TestQuestion;

describe('SentenceBuilderAnswer with letter tiles', () => {
    it('names every tile as a letter, so a screen reader says "letter t"', () => {
        render(<SentenceBuilderAnswer question={spelling} value="" onChange={vi.fn()} />);
        expect(screen.getByRole('group', { name: 'tests.taking.word_builder_tiles' })).toBeInTheDocument();
        expect(screen.getAllByRole('button', { name: 'tests.taking.letter_tile t' })).toHaveLength(2);
    });

    it('places repeated letters by text and takes a placed letter back', () => {
        const onChange = vi.fn();
        const { rerender } = render(<SentenceBuilderAnswer question={spelling} value="" onChange={onChange} />);
        fireEvent.click(screen.getAllByRole('button', { name: 'tests.taking.letter_tile t' })[0]);
        expect(onChange).toHaveBeenLastCalledWith('["t"]');

        rerender(<SentenceBuilderAnswer question={spelling} value='["t"]' onChange={onChange} />);
        const ts = screen.getAllByRole('button', { name: 'tests.taking.letter_tile t' }) as HTMLButtonElement[];
        expect(ts.filter((b) => b.disabled)).toHaveLength(1);
        fireEvent.click(screen.getByRole('button', { name: 'tests.taking.letter_tile_remove t' }));
        expect(onChange).toHaveBeenLastCalledWith('');
    });

    it('keeps the word-tile labels for an ordinary sentence builder', () => {
        render(
            <SentenceBuilderAnswer
                question={{ ...spelling, builderUnit: undefined, sentenceTiles: ['I', 'go'] }}
                value='["go"]'
                onChange={vi.fn()}
            />
        );
        expect(screen.getByRole('group', { name: 'tests.taking.sentence_builder_tiles' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'I' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'tests.taking.sentence_builder_remove go' })).toBeInTheDocument();
    });
});
