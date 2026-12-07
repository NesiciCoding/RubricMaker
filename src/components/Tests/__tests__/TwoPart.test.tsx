import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { TestQuestion } from '../../../types';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: Record<string, unknown>) => (opts ? `${key} ${Object.values(opts).join(' ')}` : key),
        i18n: { language: 'en' },
    }),
}));

import TwoPartAnswer from '../TwoPartAnswer';
import TwoPartFields from '../TwoPartFields';
import QueueAnswer from '../QueueAnswer';

const question: TestQuestion = {
    id: 'q',
    type: 'two-part',
    prompt: 'Tom sat alone.',
    points: 2,
    twoPart: {
        a: {
            prompt: 'How does Tom feel?',
            options: [
                { id: 'sad', text: 'Lonely', isCorrect: true },
                { id: 'glad', text: 'Cheerful', isCorrect: false },
            ],
        },
        b: {
            prompt: 'Which line shows it?',
            mode: 'evidence',
            hotTextPassage: '[[Tom sat alone.]] [[The bus was red.]]',
            hotTextCorrectIndices: [0],
        },
    },
};

describe('TwoPartAnswer', () => {
    it('shows both parts as labelled steps and keeps the other part when one changes', () => {
        const onChange = vi.fn();
        render(<TwoPartAnswer question={question} value='{"b":[1]}' onChange={onChange} />);
        const partA = screen.getByRole('group', { name: 'tests.taking.two_part_a' });
        expect(within(partA).getByText('How does Tom feel?')).toBeInTheDocument();
        fireEvent.click(within(partA).getByText('Lonely'));
        expect(JSON.parse(onChange.mock.calls[0][0])).toEqual({ a: 'sad', b: [1] });
        const partB = screen.getByRole('group', { name: 'tests.taking.two_part_b' });
        expect(within(partB).getByText('The bus was red.')).toBeInTheDocument();
    });
});

describe('TwoPartFields', () => {
    it('switches part B to evidence and marks every sentence of the passage', () => {
        const update = vi.fn();
        const reason: TestQuestion = {
            ...question,
            twoPart: { ...question.twoPart!, b: { prompt: 'Why?', mode: 'reason', options: [] } },
        };
        const { rerender } = render(<TwoPartFields question={reason} update={update} />);
        fireEvent.change(screen.getByLabelText('tests.two_part_mode'), { target: { value: 'evidence' } });
        expect(update.mock.calls[0][0].twoPart.b.mode).toBe('evidence');

        const plain: TestQuestion = {
            ...question,
            twoPart: { ...question.twoPart!, b: { prompt: 'Why?', mode: 'evidence', hotTextPassage: 'One. Two.' } },
        };
        rerender(<TwoPartFields question={plain} update={update} />);
        fireEvent.click(screen.getByText('tests.two_part_mark_sentences'));
        expect(update.mock.calls.at(-1)![0].twoPart.b.hotTextPassage).toBe('[[One.]] [[Two.]]');
    });

    it('stores the part A share and hides it for all-or-nothing scoring', () => {
        const update = vi.fn();
        const { rerender } = render(<TwoPartFields question={question} update={update} />);
        fireEvent.change(screen.getByLabelText('tests.two_part_weight'), { target: { value: '25' } });
        expect(update.mock.calls[0][0].twoPart.partAWeight).toBe(0.25);
        expect(screen.getByText('tests.two_part_scoring_dependent_help')).toBeInTheDocument();
        rerender(
            <TwoPartFields
                question={{ ...question, twoPart: { ...question.twoPart!, scoring: 'all-or-nothing' } }}
                update={update}
            />
        );
        expect(screen.queryByLabelText('tests.two_part_weight')).not.toBeInTheDocument();
        expect(screen.getByText('tests.two_part_scoring_all_help')).toBeInTheDocument();
    });
});

describe('QueueAnswer two-part', () => {
    it('marks each part right or wrong on its own', () => {
        const { container } = render(<QueueAnswer question={question} response='{"a":"sad","b":[1]}' />);
        expect(container.querySelector('[data-two-part-verdict="correct"]')).toHaveTextContent('Lonely');
        expect(container.querySelector('[data-two-part-verdict="wrong"]')).toHaveTextContent('The bus was red.');
    });

    it('shows the model answer of both parts without a response', () => {
        const { container } = render(<QueueAnswer question={question} />);
        expect(container).toHaveTextContent('Lonely');
        expect(container).toHaveTextContent('Tom sat alone.');
        expect(container.querySelector('[data-two-part-verdict]')).toBeNull();
    });
});
