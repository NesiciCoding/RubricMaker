import { fireEvent, render, screen, within } from '@testing-library/react';
import { axe } from 'jest-axe';
import { describe, expect, it, vi } from 'vitest';
import type { StudentTest, Test, TestQuestion } from '../../../types';

const { assessment } = vi.hoisted(() => ({ assessment: { studentTests: [] as StudentTest[] } }));

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: Record<string, unknown>) => (opts ? `${key} ${JSON.stringify(opts)}` : key),
        i18n: { language: 'en' },
    }),
}));
vi.mock('../../../context/AppContext', () => ({ useAssessment: () => assessment }));
vi.mock('../HelpPopover', () => ({ default: () => null }));

import RatingScaleAnswer from '../RatingScaleAnswer';
import RatingScaleFields from '../RatingScaleFields';
import RatingScaleSummaryPanel from '../RatingScaleSummaryPanel';

const survey: TestQuestion = {
    id: 'q',
    type: 'rating-scale',
    prompt: 'Speaking in class',
    points: 0,
    ratingScale: {
        points: 5,
        anchors: { low: 'Disagree', high: 'Agree', mid: 'Not sure' },
        statements: [
            { id: 'enjoy', text: 'I enjoy speaking.' },
            { id: 'nervous', text: 'I get nervous.', reverse: true },
        ],
        allowComment: true,
    },
};
const anonymous: TestQuestion = { ...survey, ratingScale: { ...survey.ratingScale!, anonymous: true } };
const answered = (response: string) =>
    ({
        id: 'st',
        testId: 't',
        studentId: 's',
        status: 'submitted',
        startedAt: '',
        answers: [{ questionId: 'q', response }],
    }) as StudentTest;

describe('RatingScaleAnswer', () => {
    it('gives each statement a labelled radio group with anchors and a comment box', async () => {
        const onChange = vi.fn();
        const { container } = render(
            <RatingScaleAnswer question={survey} value='{"ratings":{"enjoy":2}}' onChange={onChange} />
        );
        const enjoy = screen.getByRole('group', { name: /I enjoy speaking\./ });
        expect(within(enjoy).getAllByRole('radio')).toHaveLength(5);
        expect(within(enjoy).getByRole('radio', { name: /2/ })).toBeChecked();
        expect(within(enjoy).getByText('Not sure')).toBeInTheDocument();
        fireEvent.click(within(enjoy).getByRole('radio', { name: /5 Agree/ }));
        expect(onChange).toHaveBeenLastCalledWith('{"ratings":{"enjoy":5}}');
        fireEvent.change(within(enjoy).getByRole('textbox'), { target: { value: 'fun' } });
        expect(onChange).toHaveBeenLastCalledWith('{"ratings":{"enjoy":2},"comments":{"enjoy":"fun"}}');
        expect(screen.queryByText('tests.taking.rating_scale_anonymous')).toBeNull();
        const results = (await axe(container, { rules: { 'color-contrast': { enabled: false } } })) as unknown as {
            violations: { id: string }[];
        };
        expect(results.violations.map((v) => v.id)).toEqual([]);
    });

    it('tells the student when the questionnaire is anonymous, and handles an empty one', () => {
        const { unmount } = render(<RatingScaleAnswer question={anonymous} value="" onChange={vi.fn()} />);
        expect(screen.getByText('tests.taking.rating_scale_anonymous')).toBeInTheDocument();
        unmount();
        render(<RatingScaleAnswer question={{ ...survey, ratingScale: undefined }} value="" onChange={vi.fn()} />);
        expect(screen.getByText('tests.taking.rating_scale_empty')).toBeInTheDocument();
    });
});

describe('RatingScaleFields', () => {
    const setup = (question: TestQuestion) => {
        const update = vi.fn();
        render(<RatingScaleFields question={question} update={update} />);
        return update;
    };

    it('edits statements, reverse keying, the scale and its anchors', () => {
        const update = setup(survey);
        fireEvent.change(screen.getByRole('textbox', { name: /tests.rating_statement.*"number":1/ }), {
            target: { value: 'I like it.' },
        });
        expect(update.mock.lastCall![0].ratingScale.statements[0].text).toBe('I like it.');
        fireEvent.click(screen.getAllByRole('checkbox', { name: /tests.rating_reverse/ })[0]);
        expect(update.mock.lastCall![0].ratingScale.statements[0].reverse).toBe(true);
        fireEvent.click(screen.getByRole('button', { name: /tests.rating_remove_statement.*"number":2/ }));
        expect(update.mock.lastCall![0].ratingScale.statements).toHaveLength(1);
        fireEvent.click(screen.getByRole('button', { name: /tests.rating_add_statement/ }));
        expect(update.mock.lastCall![0].ratingScale.statements).toHaveLength(3);
        fireEvent.change(screen.getByLabelText('tests.rating_points_label'), { target: { value: '4' } });
        expect(update.mock.lastCall![0].ratingScale).toMatchObject({
            points: 4,
            anchors: { low: 'Disagree', high: 'Agree' },
        });
        expect(update.mock.lastCall![0].ratingScale.anchors.mid).toBeUndefined();
        fireEvent.change(screen.getByLabelText('tests.rating_anchor_high'), { target: { value: 'Yes' } });
        expect(update.mock.lastCall![0].ratingScale.anchors.high).toBe('Yes');
    });

    it('lets anonymity be switched on, and keeps it on once a student has answered', () => {
        assessment.studentTests = [];
        const update = setup(survey);
        fireEvent.click(screen.getByRole('checkbox', { name: 'tests.rating_anonymous' }));
        expect(update.mock.lastCall![0].ratingScale.anonymous).toBe(true);

        assessment.studentTests = [answered('{"ratings":{"enjoy":3}}')];
        setup(anonymous);
        const boxes = screen.getAllByRole('checkbox', { name: 'tests.rating_anonymous' });
        expect(boxes[1]).toBeDisabled();
        expect(screen.getByText('tests.rating_anonymous_locked')).toBeInTheDocument();
        assessment.studentTests = [];
    });
});

describe('RatingScaleSummaryPanel', () => {
    const testOf = (question: TestQuestion) => ({ id: 't', name: 'T', questions: [question] }) as Test;
    const many = (n: number) =>
        Array.from({ length: n }, (_, i) =>
            answered(`{"ratings":{"enjoy":${(i % 5) + 1},"nervous":5},"comments":{"enjoy":"c${i}"}}`)
        );

    it('shows counts and flipped averages per statement', () => {
        render(<RatingScaleSummaryPanel test={testOf(survey)} attempts={many(3)} />);
        const row = screen.getByRole('rowheader', { name: /I get nervous\./ }).closest('tr')!;
        expect(
            within(row)
                .getAllByRole('cell')
                .map((c) => c.textContent)
        ).toEqual(['0', '0', '0', '0', '3', '1.0']);
        expect(screen.getByText(/tests.rating_summary_comments/)).toBeInTheDocument();
    });

    it('shows nothing but the count for a small anonymous class', () => {
        render(<RatingScaleSummaryPanel test={testOf(anonymous)} attempts={many(4)} />);
        expect(screen.getByText(/tests.rating_summary_suppressed/)).toBeInTheDocument();
        expect(screen.queryByRole('table')).toBeNull();
        expect(screen.queryByText(/c0/)).toBeNull();
    });

    it('renders nothing for a test without questionnaires', () => {
        const { container } = render(
            <RatingScaleSummaryPanel test={testOf({ ...survey, type: 'open' })} attempts={many(5)} />
        );
        expect(container).toBeEmptyDOMElement();
    });
});
