import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { TestQuestion } from '../../../types';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, params?: Record<string, unknown>) => (params ? `${key} ${JSON.stringify(params)}` : key),
        i18n: { language: 'en' },
    }),
}));

import VocabChecklistAnswer from '../VocabChecklistAnswer';
import VocabChecklistFields from '../VocabChecklistFields';
import VocabProfileTable from '../VocabProfileTable';

const question: TestQuestion = {
    id: 'q',
    type: 'vocab-checklist',
    prompt: 'Do you know these words?',
    points: 2,
    vocabChecklistItems: [
        { id: 'k', word: 'kitchen', band: 'A1' },
        { id: 'j', word: 'journey', band: 'A2' },
        { id: 'p', word: 'blorth', pseudo: true },
    ],
};

describe('VocabChecklistAnswer', () => {
    it('stores a yes or no per word and counts the answered words', () => {
        const onChange = vi.fn();
        const { container } = render(
            <VocabChecklistAnswer question={question} value='{"k":true}' onChange={onChange} />
        );
        expect(screen.getByText('tests.taking.vocab_progress {"answered":1,"total":3}')).toBeInTheDocument();
        const groups = screen.getAllByRole('group');
        expect(groups).toHaveLength(3);
        expect(screen.getByRole('group', { name: 'blorth' })).toBeInTheDocument();
        const blorthNo = container.querySelectorAll('[data-vocab-word="p"] input')[1];
        fireEvent.click(blorthNo);
        expect(JSON.parse(onChange.mock.calls[0][0])).toEqual({ k: true, p: false });
        expect(container.textContent).not.toMatch(/pseudo|A1/);
    });
});

describe('VocabProfileTable', () => {
    it('shows the corrected estimate per band and marks false alarms', () => {
        const { container } = render(
            <VocabProfileTable question={question} response='{"k":true,"j":false,"p":true}' showWords />
        );
        expect(container.querySelectorAll('[data-vocab-band]')).toHaveLength(2);
        expect(container.querySelector('[data-vocab-band="A1"]')?.textContent).toContain('0%');
        expect(container.querySelector('[data-vocab-word-result="false_alarm"]')?.textContent).toContain('blorth');
        expect(container.querySelector('[data-vocab-doubt="false-alarms"]')).not.toBeNull();
    });

    it('says when the list cannot correct for guessing', () => {
        render(
            <VocabProfileTable
                question={{ ...question, vocabChecklistItems: question.vocabChecklistItems!.slice(0, 2) }}
                response='{"k":true}'
            />
        );
        expect(screen.getByText('tests.results.vocab_no_pseudowords')).toBeInTheDocument();
    });
});

describe('VocabChecklistFields', () => {
    it('edits real words with their bands, keeping the ids of words that stay', () => {
        const update = vi.fn();
        render(<VocabChecklistFields question={question} update={update} />);
        const real = screen.getByLabelText('tests.vocab_real_label {"number":2}');
        expect((real as HTMLTextAreaElement).value).toBe('kitchen | A1\njourney | A2');
        fireEvent.change(real, { target: { value: 'kitchen | A1\nladder | B1' } });
        const items = update.mock.calls[0][0].vocabChecklistItems;
        expect(items).toHaveLength(3);
        expect(items.find((i: { word: string }) => i.word === 'kitchen').id).toBe('k');
        expect(items.find((i: { word: string }) => i.word === 'blorth')).toEqual({
            id: 'p',
            word: 'blorth',
            pseudo: true,
        });
    });

    it('builds a list from the CEFR word index', async () => {
        const update = vi.fn();
        render(<VocabChecklistFields question={{ ...question, vocabChecklistItems: [] }} update={update} />);
        fireEvent.click(screen.getByRole('button', { name: 'tests.vocab_generate' }));
        await waitFor(() => expect(update).toHaveBeenCalled());
        const items = update.mock.calls[0][0].vocabChecklistItems as { pseudo?: boolean; band?: string }[];
        expect(items.filter((i) => !i.pseudo)).toHaveLength(40);
        expect(items.filter((i) => i.pseudo).length).toBeGreaterThan(15);
    });

    it('sets the false-alarm limit as a share', () => {
        const update = vi.fn();
        render(<VocabChecklistFields question={question} update={update} />);
        fireEvent.change(screen.getByLabelText(/tests.vocab_false_alarm_limit_label/), { target: { value: '30' } });
        expect(update).toHaveBeenLastCalledWith({ vocabFalseAlarmLimit: 0.3 });
    });
});
