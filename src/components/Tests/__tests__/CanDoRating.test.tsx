import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { LinkedCefrDescriptor, StudentTest, Test, TestQuestion } from '../../../types';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: Record<string, unknown>) => (opts ? `${key} ${Object.values(opts).join(' ')}` : key),
        i18n: { language: 'en' },
    }),
}));

import CanDoRatingAnswer from '../CanDoRatingAnswer';
import CanDoFields from '../CanDoFields';
import CanDoCalibrationTable from '../CanDoCalibrationTable';

const descriptor = (id: string): LinkedCefrDescriptor => ({
    descriptorId: id,
    level: 'B1',
    skill: 'reading',
    descriptionEn: `I can ${id}`,
    descriptionNl: `Ik kan ${id}`,
});

const question: TestQuestion = {
    id: 'rate',
    type: 'can-do-rating',
    prompt: 'How sure are you?',
    points: 0,
    canDoDescriptors: [descriptor('skim'), descriptor('infer')],
};

describe('CanDoRatingAnswer', () => {
    it('stores the chosen level per statement as JSON, keeping the other ratings', () => {
        const onChange = vi.fn();
        render(<CanDoRatingAnswer question={question} value='{"skim":2}' onChange={onChange} />);
        const infer = screen.getByRole('group', { name: /I can infer/ });
        fireEvent.click(within(infer).getByRole('radio', { name: 'selfAssess.level_usually' }));
        expect(JSON.parse(onChange.mock.calls[0][0])).toEqual({ skim: 2, infer: 3 });
        const skim = screen.getByRole('group', { name: /I can skim/ });
        expect(
            within(skim)
                .getAllByRole('radio')
                .filter((r) => (r as HTMLInputElement).checked)
        ).toHaveLength(1);
    });

    it('says when the teacher chose no statements', () => {
        render(<CanDoRatingAnswer question={{ ...question, canDoDescriptors: [] }} value="" onChange={vi.fn()} />);
        expect(screen.getByText('tests.taking.can_do_empty')).toBeInTheDocument();
    });
});

describe('CanDoFields', () => {
    it('removes a statement', () => {
        const update = vi.fn();
        render(<CanDoFields question={question} update={update} />);
        fireEvent.click(screen.getByRole('button', { name: 'tests.can_do_remove I can skim' }));
        expect(update).toHaveBeenCalledWith({ canDoDescriptors: [descriptor('infer')] });
    });
});

describe('CanDoCalibrationTable', () => {
    const linked = (id: string, descriptorId: string): TestQuestion => ({
        id,
        type: 'short-answer',
        prompt: id,
        points: 2,
        expectedAnswer: 'yes',
        linkedCefrDescriptors: [descriptor(descriptorId)],
    });
    const test = { questions: [linked('q1', 'skim'), linked('q2', 'infer'), question] } as Test;
    const attempt: StudentTest = {
        id: 'st',
        testId: 't',
        studentId: 's',
        status: 'submitted',
        startedAt: '2026-01-01',
        answers: [
            { questionId: 'q1', response: 'no' },
            { questionId: 'q2', response: 'yes' },
            { questionId: 'rate', response: '{"skim":4,"infer":1}' },
        ],
    };

    it('shows each rating next to the linked performance and names the quadrant', () => {
        render(<CanDoCalibrationTable test={test} studentTest={attempt} />);
        const rows = screen.getAllByRole('row').slice(1);
        expect(rows.map((row) => row.getAttribute('data-quadrant'))).toEqual(['overconfident', 'underconfident']);
        expect(within(rows[0]).getByText('tests.results.can_do_quadrant_overconfident')).toBeInTheDocument();
    });

    it('renders nothing for a test without a can-do rating', () => {
        const { container } = render(
            <CanDoCalibrationTable test={{ questions: [linked('q1', 'skim')] }} studentTest={attempt} />
        );
        expect(container).toBeEmptyDOMElement();
    });
});
