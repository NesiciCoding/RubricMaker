import type { StudentTest, Test, TestAnswer, TestQuestion } from '../types';
import { autoGradeVerdict, isScoredType, type AutoGradeReason } from '../../supabase/functions/_shared/testScoring.ts';

export type AnswerReviewState =
    | { state: 'decided' }
    | { state: 'auto-confirmed'; score: number }
    | {
          state: 'needs-review';
          reason: AutoGradeReason | 'auto-confirm-off' | 'not-transcribed' | 'scan-unclear';
          score: number;
      };

export function autoConfirmEnabled(test: Pick<Test, 'autoConfirmScores'>): boolean {
    return test.autoConfirmScores !== false;
}

/** A paper answer nobody has entered yet: its empty response says nothing about what the student wrote. */
export function isNotTranscribed(answer: TestAnswer): boolean {
    return answer.notTranscribed === true && answer.response.trim() === '';
}

/** Where one answer stands: saved by a teacher, auto-confirmed, or waiting for a human. */
export function answerReviewState(
    test: Pick<Test, 'autoConfirmScores'>,
    question: TestQuestion,
    answer: TestAnswer
): AnswerReviewState {
    // Nothing to mark, so nothing for a teacher to decide.
    if (answer.pointsEarned !== undefined || !isScoredType(question)) return { state: 'decided' };
    if (isNotTranscribed(answer)) return { state: 'needs-review', reason: 'not-transcribed', score: 0 };
    const verdict = autoGradeVerdict(question, answer.response);
    if (answer.scanUnreadParts?.length) return { state: 'needs-review', reason: 'scan-unclear', score: verdict.score };
    if (!autoConfirmEnabled(test)) {
        return { state: 'needs-review', reason: verdict.reason ?? 'auto-confirm-off', score: verdict.score };
    }
    if (verdict.confident) return { state: 'auto-confirmed', score: verdict.score };
    return { state: 'needs-review', reason: verdict.reason ?? 'manual-type', score: verdict.score };
}

/** True when a submission still has an answered question nobody has decided and auto-confirm did not cover. */
export function attemptNeedsReview(test: Pick<Test, 'questions' | 'autoConfirmScores'>, attempt: StudentTest): boolean {
    const questions = new Map(test.questions.map((q) => [q.id, q]));
    const latest = new Map<string, TestAnswer>();
    for (const answer of attempt.answers) latest.set(answer.questionId, answer);
    for (const [questionId, answer] of latest) {
        const question = questions.get(questionId);
        if (!question || (answer.response.trim() === '' && !isNotTranscribed(answer))) continue;
        if (answerReviewState(test, question, answer).state === 'needs-review') return true;
    }
    return false;
}
