import type { Test, TestQuestion, TestAnswer, StudentTest } from '../types';
import {
    autoScoreResponse,
    cbmScore,
    isScoredType,
    supportsConfidence,
} from '../../supabase/functions/_shared/testScoring.ts';
import { clamp } from './clamp';

export {
    autoScoreResponse,
    scoreShortAnswerExact,
    scoreNumeric,
    scoreMultipleResponse,
    scoreCloze,
    scoreMatching,
    scoreOrdering,
    scoreCategorize,
    scoreHotText,
    cbmScore,
    supportsConfidence,
    CBM_MARKS,
} from '../../supabase/functions/_shared/testScoring.ts';
import { deliveredMaxPoints } from './variantDelivery';

/** Maximum points one student can earn: a variant family counts once, via the member that student is given. */
export function calcTestMaxPoints(test: Test, studentId?: string | null, recorded?: string[]): number {
    return deliveredMaxPoints(test, studentId, recorded);
}

export function scoreTestAnswer(question: TestQuestion, answer: TestAnswer): number {
    if (!isScoredType(question)) return 0;
    if (answer.pointsEarned !== undefined) return clamp(answer.pointsEarned, 0, question.points);
    return autoScoreResponse(question, answer.response);
}

/** Whether a test asks for certainty ratings: placement tests never do, whatever the setting. */
export function confidenceModeOf(test: Pick<Test, 'confidenceMode' | 'mode'>): 'off' | 'report' | 'cbm' {
    if (test.mode === 'placement') return 'off';
    return test.confidenceMode ?? 'off';
}

/** Whether the student rates their certainty on this question of this test. */
export function asksConfidence(test: Pick<Test, 'confidenceMode' | 'mode'>, question: TestQuestion): boolean {
    return confidenceModeOf(test) !== 'off' && supportsConfidence(question);
}

/**
 * The points an answer contributes to the test total: its final score, put through certainty-based
 * marking on a 'cbm' test. Can be negative; only the total is floored at 0.
 */
export function scoreTestAnswerInTest(
    test: Pick<Test, 'confidenceMode' | 'mode'>,
    question: TestQuestion,
    answer: TestAnswer
): number {
    const score = scoreTestAnswer(question, answer);
    if (confidenceModeOf(test) !== 'cbm' || !supportsConfidence(question)) return score;
    return cbmScore(question.points, score, answer.response, answer.confidence);
}

/**
 * A generator-engine (roadmap 27.1) placement run's questions are pulled live from the question
 * bank at runtime and never authored into `test.questions` — the submission carries its own
 * snapshot of them instead (`StudentTest.askedQuestionSnapshots`). Callers that need to score or
 * display a generator submission's answers should score against this merged list rather than
 * `test.questions` alone, which would otherwise show no points at all for such a run. A no-op
 * (returns `test` unchanged) for every other engine/mode.
 */
export function withAskedQuestionSnapshots(test: Test, studentTest: Pick<StudentTest, 'askedQuestionSnapshots'>): Test {
    if (!studentTest.askedQuestionSnapshots?.length) return test;
    return { ...test, questions: [...test.questions, ...studentTest.askedQuestionSnapshots] };
}

export function calcStudentTestRawPoints(test: Test, answers: TestAnswer[]): number {
    const questionsById = new Map(test.questions.map((q) => [q.id, q]));
    const latestByQuestionId = new Map<string, TestAnswer>();
    for (const answer of answers) {
        latestByQuestionId.set(answer.questionId, answer);
    }
    const total = Array.from(latestByQuestionId.values()).reduce((sum, a) => {
        const question = questionsById.get(a.questionId);
        return question ? sum + scoreTestAnswerInTest(test, question, a) : sum;
    }, 0);
    return Math.max(0, total);
}

export function calcTestPercentage(points: number, maxPoints: number): number {
    if (maxPoints <= 0) return 0;
    return clamp((points / maxPoints) * 100, 0, 100);
}

export function calcClassAveragePercentage(allStudentTests: StudentTest[], test: Test): number {
    const studentTests = allStudentTests.filter((st) => !st.absent);
    if (studentTests.length === 0) return 0;
    const maxPoints = calcTestMaxPoints(test);
    const total = studentTests.reduce((sum, st) => {
        const raw = st.rawTotalPoints ?? calcStudentTestRawPoints(test, st.answers);
        return sum + calcTestPercentage(raw, maxPoints);
    }, 0);
    return total / studentTests.length;
}

/** Uniform point delta that would move the class average to the target percentage. */
export function suggestAdjustmentToTarget(classAvgPct: number, targetPct: number, maxPoints: number): number {
    return ((targetPct - classAvgPct) / 100) * maxPoints;
}

/** Applies a uniform adjustment, clamping each student's effective total to [0, maxPoints]. */
export function applyAdjustment(studentTest: StudentTest, adjustmentPoints: number, maxPoints: number): StudentTest {
    const raw = studentTest.rawTotalPoints ?? 0;
    const effective = clamp(raw + adjustmentPoints, 0, maxPoints);
    return { ...studentTest, adjustmentPoints: effective - raw };
}
