import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { TestQuestion } from '../../../types';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, params?: Record<string, string>) => (params ? `${key} ${JSON.stringify(params)}` : key),
        i18n: { language: 'en' },
    }),
}));

import MarkingPointsFields from '../MarkingPointsFields';
import TranslationFields from '../TranslationFields';
import ParadigmTableEditor from '../ParadigmTableEditor';
import PartSourcesNote from '../../Grammar/PartSourcesNote';
import { getGrammarItemById } from '../../../data/grammarStandards';

const PAST = 'gr-past-simple-irregular';
const PERFECT = 'gr-present-perfect-simple';
const pastLabel = getGrammarItemById(PAST)!.labelEn;

const marking: TestQuestion = {
    id: 'mp',
    type: 'marking-points',
    prompt: 'Reasons',
    points: 2,
    linkedGrammarItemIds: [PAST, PERFECT],
    markingPoints: [
        { id: 'energy', accept: ['energy'] },
        { id: 'sugar', label: 'Sugar', accept: ['sugar'] },
    ],
};

describe('part grammar tags in the editors', () => {
    it('tags a marking point with one of the question’s grammar links', () => {
        const update = vi.fn();
        render(<MarkingPointsFields question={marking} update={update} partialCreditToggle={null} />);
        const select = screen.getByLabelText('tests.part_grammar_select {"part":"Sugar"}');
        expect(Array.from((select as HTMLSelectElement).options).map((o) => o.text)).toContain(pastLabel);
        fireEvent.change(select, { target: { value: PAST } });
        expect(update.mock.calls[0][0].markingPoints[1]).toMatchObject({ id: 'sugar', grammarItemId: PAST });
    });

    it('asks for grammar links first when the question has none', () => {
        render(
            <MarkingPointsFields
                question={{ ...marking, linkedGrammarItemIds: undefined }}
                update={vi.fn()}
                partialCreditToggle={null}
            />
        );
        expect(screen.getByText('tests.part_grammar_no_links')).toBeInTheDocument();
        expect(screen.queryByRole('combobox', { name: /part_grammar_select/ })).toBeNull();
    });

    it('keeps a tag that lost its link visible and clearable', () => {
        const update = vi.fn();
        const stale = {
            ...marking,
            linkedGrammarItemIds: [PERFECT],
            markingPoints: [{ id: 'sugar', label: 'Sugar', accept: ['sugar'], grammarItemId: PAST }],
        };
        render(<MarkingPointsFields question={stale} update={update} partialCreditToggle={null} />);
        const select = screen.getByLabelText('tests.part_grammar_select {"part":"Sugar"}') as HTMLSelectElement;
        expect(select.value).toBe(PAST);
        fireEvent.change(select, { target: { value: '' } });
        expect(update.mock.calls[0][0].markingPoints[0].grammarItemId).toBeUndefined();
    });

    it('tags a translation chunk by position', () => {
        const update = vi.fn();
        const question: TestQuestion = {
            id: 'tr',
            type: 'translation',
            prompt: 'Translate',
            points: 3,
            linkedGrammarItemIds: [PERFECT],
            expectedAnswers: ['I // have read // the book'],
        };
        const { rerender } = render(
            <TranslationFields question={question} update={update} partialCreditToggle={null} />
        );
        fireEvent.change(screen.getByLabelText('tests.part_grammar_select {"part":"have read"}'), {
            target: { value: PERFECT },
        });
        expect(update).toHaveBeenLastCalledWith({ translationChunkGrammarIds: ['', PERFECT, ''] });

        rerender(
            <TranslationFields
                question={{ ...question, translationChunkGrammarIds: ['', PERFECT, ''] }}
                update={update}
                partialCreditToggle={null}
            />
        );
        fireEvent.change(screen.getByLabelText('tests.part_grammar_select {"part":"have read"}'), {
            target: { value: '' },
        });
        expect(update).toHaveBeenLastCalledWith({ translationChunkGrammarIds: undefined });
    });

    it('tags a paradigm column', () => {
        const update = vi.fn();
        const question: TestQuestion = {
            id: 'p',
            type: 'paradigm-table',
            prompt: 'Forms',
            points: 2,
            linkedGrammarItemIds: [PAST],
            paradigmColumns: [
                { id: 'inf', label: 'Infinitive' },
                { id: 'past', label: 'Past simple' },
            ],
            paradigmRows: [{ id: 'go', cells: { inf: { given: 'go' }, past: { accept: ['went'] } } }],
        };
        render(<ParadigmTableEditor question={question} update={update} partialCreditToggle={null} />);
        fireEvent.change(screen.getByLabelText('tests.part_grammar_select {"part":"Past simple"}'), {
            target: { value: PAST },
        });
        expect(update.mock.calls[0][0].paradigmColumns[1]).toEqual({
            id: 'past',
            label: 'Past simple',
            grammarItemId: PAST,
        });
    });
});

describe('PartSourcesNote', () => {
    it('lists the parts behind a count, and nothing without them', () => {
        const { container, rerender } = render(
            <PartSourcesNote
                sources={[
                    { kind: 'paradigm-column', label: 'Past simple' },
                    { kind: 'marking-point', label: 'Sugar' },
                ]}
            />
        );
        expect(container.textContent).toContain('grammarOverview.part_sources');
        expect(container.textContent).toContain('grammarOverview.part_source_paradigm');
        rerender(<PartSourcesNote sources={[]} />);
        expect(container.querySelector('[data-part-sources]')).toBeNull();
    });
});
