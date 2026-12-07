import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { TestQuestion } from '../../../types';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: Record<string, unknown>) => (opts ? `${key} ${Object.values(opts).join(' ')}` : key),
    }),
}));

import TranslationAnswer from '../TranslationAnswer';
import TranslationFields from '../TranslationFields';
import TranslationChunkList from '../TranslationChunkList';
import QueueAnswer from '../QueueAnswer';

const question = {
    id: 'tr',
    type: 'translation',
    points: 3,
    prompt: 'Translate.',
    translationSource: 'Ik heb gisteren het boek gelezen.',
    translationSourceLanguage: 'nl',
    expectedAnswers: ['I // [[read|finished]] the book // yesterday'],
} as TestQuestion;

describe('TranslationAnswer', () => {
    it('shows the source in its own language above a target-language box without spellcheck', () => {
        const onChange = vi.fn();
        render(<TranslationAnswer question={question} value="" onChange={onChange} lang="en" />);
        expect(screen.getByText('Ik heb gisteren het boek gelezen.').closest('[lang]')).toHaveAttribute('lang', 'nl');
        const box = screen.getByRole('textbox', { name: 'tests.taking.translation_answer_label' });
        expect(box).toHaveAttribute('lang', 'en');
        expect(box).toHaveAttribute('spellcheck', 'false');
        fireEvent.change(box, { target: { value: 'I read' } });
        expect(onChange).toHaveBeenCalledWith('I read');
    });
});

describe('TranslationFields', () => {
    const renderFields = (q: TestQuestion = question) => {
        const update = vi.fn();
        render(<TranslationFields question={q} update={update} partialCreditToggle={null} />);
        return update;
    };

    it('stores one accepted translation per line and counts the chunks', () => {
        const update = renderFields();
        expect(screen.getByText(/tests.translation_chunk_count 3/)).toBeInTheDocument();
        fireEvent.change(screen.getByLabelText('tests.translation_answers_label'), {
            target: { value: 'I // read the book // yesterday\n\nYesterday // I read the book\n' },
        });
        expect(update).toHaveBeenCalledWith({
            expectedAnswers: ['I // read the book // yesterday', 'Yesterday // I read the book'],
            expectedAnswer: undefined,
        });
    });

    it('sets the source, its language and whether chunks are ordered', () => {
        const update = renderFields();
        fireEvent.change(document.getElementById('translation-source-tr')!, { target: { value: 'Hallo' } });
        expect(update).toHaveBeenCalledWith({ translationSource: 'Hallo' });
        fireEvent.change(screen.getByLabelText('tests.translation_source_language_label'), { target: { value: '' } });
        expect(update).toHaveBeenCalledWith({ translationSourceLanguage: undefined });
        fireEvent.click(screen.getByRole('checkbox', { name: 'tests.translation_chunks_ordered_label' }));
        expect(update).toHaveBeenCalledWith({ chunksOrdered: false });
    });
});

describe('TranslationChunkList', () => {
    it('lists each chunk of the closest accepted answer as found or missing', () => {
        render(<TranslationChunkList question={question} response="I finished a book yesterday" />);
        const list = screen.getByRole('list', { name: 'tests.results.translation_chunks_label' });
        const items = within(list).getAllByRole('listitem');
        expect(items.map((li) => li.getAttribute('data-chunk-found'))).toEqual(['true', 'false', 'true']);
        expect(items[1]).toHaveTextContent('tests.results.chunk_missing read the book / finished the book');
    });

    it('lets the teacher accept the words for a missing chunk', () => {
        const onPartClick = vi.fn();
        const response = 'I have finished the novel yesterday';
        const { rerender } = render(<QueueAnswer question={question} response={response} onPartClick={onPartClick} />);
        const button = screen.getByRole('button', { name: 'have finished the novel' });
        fireEvent.click(button);
        expect(onPartClick).toHaveBeenCalledWith('0:1', 0);
        rerender(
            <QueueAnswer question={question} response={response} partCredits={{ '0:1': 1 }} onPartClick={onPartClick} />
        );
        expect(screen.getByRole('button', { name: 'have finished the novel' })).toHaveAttribute(
            'data-gap-verdict',
            'correct'
        );
        expect(screen.getAllByRole('listitem').every((li) => li.dataset.chunkFound === 'true')).toBe(true);
    });

    it('is what the grading queue shows for a translation answer', () => {
        render(<QueueAnswer question={question} response="I read the book yesterday" />);
        expect(screen.getAllByRole('listitem').every((li) => li.dataset.chunkFound === 'true')).toBe(true);
    });
});
