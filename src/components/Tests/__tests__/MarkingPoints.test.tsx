import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { TestQuestion } from '../../../types';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: Record<string, unknown>) => (opts ? `${key} ${Object.values(opts).join(' ')}` : key),
    }),
}));

import MarkingPointsFields from '../MarkingPointsFields';
import MarkingPointsAnswer from '../MarkingPointsAnswer';
import QueueAnswer from '../QueueAnswer';
import StudentAnswerSurface from '../StudentAnswerSurface';
import { markingPhrasePartId } from '../../../utils/answerKeyParts';

const question = {
    id: 'mp',
    type: 'marking-points',
    points: 2,
    prompt: 'Give two reasons why the Romans built roads.',
    contentLanguage: 'en',
    markingMax: 2,
    markingPoints: [
        { id: 'army', accept: ['soldiers', 'army'], label: 'Army' },
        { id: 'trade', accept: ['trade'] },
        { id: 'control', accept: ['control'] },
    ],
} as TestQuestion;

const response = 'The soldiers could march fast. Merchants sold their goods.';

describe('MarkingPointsFields', () => {
    const renderFields = (q: TestQuestion = question) => {
        const update = vi.fn();
        render(<MarkingPointsFields question={q} update={update} partialCreditToggle={null} />);
        return update;
    };

    it('stores the phrasings of a point split on |, and its name', () => {
        const update = renderFields();
        fireEvent.change(screen.getByLabelText('tests.marking_point_phrasings_aria 2'), {
            target: { value: 'trade | goods |  ' },
        });
        expect(update).toHaveBeenLastCalledWith({
            markingPoints: [
                question.markingPoints![0],
                { id: 'trade', accept: ['trade', 'goods'] },
                question.markingPoints![2],
            ],
        });
        fireEvent.change(screen.getByLabelText('tests.marking_point_label_aria 3'), { target: { value: 'Rule' } });
        expect(update.mock.lastCall?.[0].markingPoints[2]).toEqual({
            id: 'control',
            accept: ['control'],
            label: 'Rule',
        });
    });

    it('adds and removes points, and sets how many count', () => {
        const update = renderFields();
        fireEvent.click(screen.getByRole('button', { name: /tests.marking_point_add/ }));
        expect(update.mock.lastCall?.[0].markingPoints).toHaveLength(4);
        fireEvent.click(screen.getByRole('button', { name: 'tests.marking_point_remove 1' }));
        expect(update.mock.lastCall?.[0].markingPoints.map((p: { id: string }) => p.id)).toEqual(['trade', 'control']);
        fireEvent.change(screen.getByLabelText('tests.marking_max_label'), { target: { value: '1' } });
        expect(update).toHaveBeenLastCalledWith({ markingMax: 1 });
        fireEvent.change(screen.getByLabelText('tests.marking_max_label'), { target: { value: '' } });
        expect(update).toHaveBeenLastCalledWith({ markingMax: undefined });
        expect(screen.getByText('tests.marking_max_summary 2 3')).toBeInTheDocument();
    });
});

describe('MarkingPointsAnswer', () => {
    it('highlights each found point in the answer and lists every point', () => {
        render(<MarkingPointsAnswer question={question} response={response} />);
        const mark = document.querySelector('mark[data-marking-point="army"]');
        expect(mark?.textContent).toContain('soldiers');
        const items = within(screen.getByRole('list', { name: 'tests.results.marking_points_label' })).getAllByRole(
            'listitem'
        );
        expect(items.map((li) => li.getAttribute('data-point-found'))).toEqual(['true', 'false', 'false']);
        expect(items[0]).toHaveTextContent('1. Army');
        expect(items[1]).toHaveTextContent('2. trade');
        expect(screen.queryByRole('button')).toBeNull();
    });

    it('flags a point found after a negation', () => {
        render(<MarkingPointsAnswer question={question} response="It was not for the army." />);
        expect(screen.getByText('tests.results.point_negated')).toBeInTheDocument();
    });

    it('sends the words selected in the answer with a missed point, and the point alone otherwise', () => {
        const onPartClick = vi.fn();
        render(<QueueAnswer question={question} response={response} onPartClick={onPartClick} />);
        const answer = screen.getByText(/Merchants sold their goods/);
        const textNode = Array.from(answer.childNodes).find((n) => n.textContent?.includes('Merchants'))!;
        const start = textNode.textContent!.indexOf('sold');
        const range = document.createRange();
        range.setStart(textNode, start);
        range.setEnd(textNode, start + 'sold their goods'.length);
        window.getSelection()!.removeAllRanges();
        window.getSelection()!.addRange(range);
        fireEvent.click(screen.getByRole('button', { name: /2\. trade/ }));
        expect(onPartClick).toHaveBeenLastCalledWith(markingPhrasePartId('trade', 'sold their goods'), 0);

        window.getSelection()!.removeAllRanges();
        fireEvent.click(screen.getByRole('button', { name: /3\. control/ }));
        expect(onPartClick).toHaveBeenLastCalledWith('control', 0);
        fireEvent.click(screen.getByRole('button', { name: /1\. Army/ }));
        expect(onPartClick).toHaveBeenLastCalledWith('army', 1);
    });

    it("shows the teacher's credit for a point instead of the auto-score", () => {
        render(
            <QueueAnswer
                question={question}
                response={response}
                partCredits={{ [markingPhrasePartId('trade', 'sold their goods')]: 0.5, army: 0 }}
                onPartClick={vi.fn()}
            />
        );
        expect(screen.getByRole('button', { name: /2\. trade/ })).toHaveAttribute('data-gap-verdict', 'partial');
        expect(screen.getByRole('button', { name: /1\. Army/ })).toHaveAttribute('data-gap-verdict', 'wrong');
    });
});

describe('marking-points student surface', () => {
    it('gives the student a plain writing box', () => {
        const onChange = vi.fn();
        render(<StudentAnswerSurface question={question} value="" onChange={onChange} />);
        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Soldiers.' } });
        expect(onChange).toHaveBeenCalledWith('Soldiers.');
    });
});
