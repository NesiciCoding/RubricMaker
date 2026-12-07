import { describe, expect, it } from 'vitest';
import '../i18n';
import type { StudentTest, Test, TestQuestion } from '../types';
import { autoGradeVerdict, isAutoScorable, isScoredType } from '../../supabase/functions/_shared/testScoring.ts';
import { sectionMaxPoints } from '../../supabase/functions/_shared/placementRouting.ts';
import { calcTestMaxPoints, scoreTestAnswer } from '../utils/testCalc';
import { answerReviewState, attemptNeedsReview } from '../utils/testAutoConfirm';
import { calcTestQuality } from '../utils/testQualityMetrics';
import { calcTestItemAnalysis } from '../utils/testSummaryAggregator';
import { testQualityChecks } from '../utils/testQualityChecks';
import { cellState } from '../utils/responseCells';
import { buildExamBookletHtml } from '../utils/testExamExportHtml';
import { DEFAULT_EXAM_EXPORT_OPTIONS } from '../utils/testExamContent';
import { scoreStudentTest } from '../utils/studentTestScore';

// Stands in for the first always-unscored type until it lands in TestQuestionType.
const SELF_RATING = 'can-do-rating' as TestQuestion['type'];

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
const reflection: TestQuestion = { id: 'r', type: 'open', prompt: 'How did it go?', points: 0 };
const rating: TestQuestion = { id: 'c', type: SELF_RATING, prompt: 'Rate yourself', points: 3 };

const testOf = (questions: TestQuestion[]): Test =>
    ({ id: 't', name: 'T', questions, requireSEB: false, shuffleQuestions: false, createdAt: '2026-01-01' }) as Test;

const attempt = (studentId: string, answers: Record<string, string>): StudentTest => ({
    id: `st-${studentId}`,
    testId: 't',
    studentId,
    status: 'submitted',
    startedAt: '2026-01-01',
    answers: Object.entries(answers).map(([questionId, response]) => ({ questionId, response })),
});

describe('isScoredType', () => {
    it('excludes unscored types, and unscored-capable types left at 0 points', () => {
        expect(isScoredType(rating)).toBe(false);
        expect(isScoredType(reflection)).toBe(false);
        expect(isScoredType({ ...reflection, points: 2 })).toBe(true);
        expect(isScoredType({ type: 'audio-response', points: 0 })).toBe(false);
        expect(isScoredType({ ...mc('m'), points: 0 })).toBe(true);
        expect(isAutoScorable({ type: 'audio-response', points: 0 })).toBe(false);
        expect(isAutoScorable(mc('m'))).toBe(true);
    });

    it('scores nothing, confidently', () => {
        expect(autoGradeVerdict(rating, '{"x":"confident"}')).toEqual({ score: 0, confident: true });
        expect(autoGradeVerdict(reflection, 'It went well')).toEqual({ score: 0, confident: true });
    });
});

describe('unscored items in totals', () => {
    const test = testOf([mc('m'), reflection, rating]);

    it('add nothing to the maximum or the raw points, even with a stray grade', () => {
        expect(calcTestMaxPoints(test)).toBe(1);
        expect(scoreTestAnswer(rating, { questionId: 'c', response: '{}', pointsEarned: 3 })).toBe(0);
        const score = scoreStudentTest(test, attempt('s1', { m: 'a', r: 'Fine', c: '{}' }));
        expect(score).toMatchObject({ rawPoints: 1, maxPoints: 1, percentage: 100 });
    });

    it('leave a test of only unscored items with no maximum, never in the queue', () => {
        const only = testOf([reflection, rating]);
        const sitting = attempt('s1', { r: 'Fine', c: '{"d":"usually"}' });
        expect(scoreStudentTest(only, sitting)).toMatchObject({ maxPoints: 0, percentage: 0 });
        expect(attemptNeedsReview(only, sitting)).toBe(false);
        expect(answerReviewState(only, reflection, sitting.answers[0])).toEqual({ state: 'decided' });
        expect(attemptNeedsReview(testOf([{ ...reflection, points: 2 }]), sitting)).toBe(true);
    });

    it('do not count in a placement section', () => {
        const sectioned = {
            ...testOf([
                { ...mc('m'), sectionId: 'a' },
                { ...rating, sectionId: 'a' },
            ]),
            sections: [],
        };
        expect(sectionMaxPoints(sectioned, 'a')).toBe(1);
    });
});

describe('unscored items in statistics', () => {
    const test = testOf([mc('m1'), mc('m2'), reflection]);
    const sittings = ['a', 'b', 'a', 'b', 'a', 'b'].map((pick, i) =>
        attempt(`s${i}`, { m1: pick, m2: i % 3 === 0 ? 'b' : 'a', r: 'Something' })
    );

    it('stay out of the item matrix and alpha', () => {
        const report = calcTestQuality(test, sittings);
        expect(report.items.map((item) => item.itemId)).toEqual(['m1', 'm2']);
        expect(report.summary.maxPoints).toBe(2);
    });

    it('keep an empty item-analysis row so rows still number like the questions', () => {
        const rows = calcTestItemAnalysis(sittings, test);
        expect(rows.map((row) => row.questionId)).toEqual(['m1', 'm2', 'r']);
        expect(rows[2]).toMatchObject({ sampleSize: 0, pValue: null, discrimination: null });
        expect(rows[0].sampleSize).toBe(6);
    });

    it('are shown in the responses grid but never coloured right or wrong', () => {
        expect(cellState(reflection, { questionId: 'r', response: 'Fine' })).toBe('ungraded');
        expect(cellState(reflection, { questionId: 'r', response: ' ' })).toBe('empty');
        expect(cellState(rating, undefined)).toBe('empty');
    });
});

describe('unscored items in the builder and on paper', () => {
    it('do not draw the "no points" check for an unscored type', () => {
        const ids = (questions: TestQuestion[]) => testQualityChecks({ questions }).map((finding) => finding.id);
        expect(ids([{ ...rating, points: 0 }])).not.toContain('no_points');
        expect(ids([{ ...mc('m'), points: 0 }])).toContain('no_points');
    });

    it('print no points label', () => {
        const html = buildExamBookletHtml(testOf([mc('m'), reflection]), DEFAULT_EXAM_EXPORT_OPTIONS);
        expect(html.match(/\b1 pt\b/g)).toHaveLength(1);
        expect(html).not.toContain('0 pts');
    });
});
