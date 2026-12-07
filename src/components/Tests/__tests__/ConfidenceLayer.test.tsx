import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Test, TestQuestion } from '../../../types';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: Record<string, unknown>) => (opts ? `${key} ${Object.values(opts).join(' ')}` : key),
        i18n: { language: 'en' },
    }),
}));

import { CbmRulesCard, ConfidencePicker } from '../ConfidencePicker';
import ConfidenceResultsCard from '../ConfidenceResultsCard';

describe('ConfidencePicker', () => {
    it('is a labelled radio group that reports the chosen level', () => {
        const onChange = vi.fn();
        render(<ConfidencePicker questionId="q1" mode="report" value={2} onChange={onChange} />);
        const group = screen.getByRole('group', { name: 'tests.taking.confidence_legend' });
        const radios = within(group).getAllByRole('radio');
        expect(radios).toHaveLength(3);
        expect(radios[1]).toBeChecked();
        fireEvent.click(within(group).getByRole('radio', { name: 'tests.taking.confidence_3' }));
        expect(onChange).toHaveBeenCalledWith(3);
        expect(screen.queryByText(/confidence_marks/)).not.toBeInTheDocument();
    });

    it('shows what each level is worth under certainty-based marking', () => {
        render(<ConfidencePicker questionId="q1" mode="cbm" value={undefined} onChange={vi.fn()} />);
        expect(screen.getByText('tests.taking.confidence_marks +3 −6')).toBeInTheDocument();
        expect(screen.getByText('tests.taking.confidence_marks +1 0')).toBeInTheDocument();
    });
});

describe('CbmRulesCard', () => {
    it('lays out the marks for every level', () => {
        render(<CbmRulesCard />);
        const rows = within(screen.getByTestId('cbm-rules')).getAllByRole('row').slice(1);
        expect(rows.map((row) => row.textContent)).toEqual([
            'tests.taking.confidence_1+10',
            'tests.taking.confidence_2+2−2',
            'tests.taking.confidence_3+3−6',
        ]);
    });
});

describe('ConfidenceResultsCard', () => {
    const mc = (id: string): TestQuestion => ({
        id,
        type: 'multiple-choice',
        prompt: id,
        points: 1,
        options: [
            { id: 'a', text: 'A', isCorrect: true },
            { id: 'b', text: 'B', isCorrect: false },
        ],
    });
    const test = { questions: [mc('q1'), mc('q2'), mc('q3')], confidenceMode: 'report' } as Test;

    it('counts answers per quadrant and reads the calibration per level', () => {
        render(
            <ConfidenceResultsCard
                test={test}
                studentTest={{
                    answers: [
                        { questionId: 'q1', response: 'a', confidence: 3 },
                        { questionId: 'q2', response: 'b', confidence: 3 },
                        { questionId: 'q3', response: 'a', confidence: 1 },
                    ],
                }}
            />
        );
        const card = screen.getByTestId('confidence-results');
        const count = (q: string) => card.querySelector(`[data-quadrant="${q}"]`)!.firstChild!.textContent;
        expect(count('sure-right')).toBe('1');
        expect(count('sure-wrong')).toBe('1');
        expect(count('unsure-right')).toBe('1');
        expect(count('unsure-wrong')).toBe('0');
        const readings = [...card.querySelectorAll('tbody tr')].map((row) => row.getAttribute('data-reading'));
        expect(readings).toEqual(['under', null, 'over']);
    });

    it('renders nothing when the test asks no certainty', () => {
        const { container } = render(
            <ConfidenceResultsCard
                test={{ ...test, confidenceMode: undefined }}
                studentTest={{ answers: [{ questionId: 'q1', response: 'a', confidence: 3 }] }}
            />
        );
        expect(container).toBeEmptyDOMElement();
    });
});
