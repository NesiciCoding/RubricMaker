import type { Rubric, ScoreEntry, TestAnswer, TestQuestion } from '../types';
import { clamp } from './clamp';
import { deepEqual } from './deepEqual';
import { blankRubricEntries } from './rubricTaskScoring';

export interface ResultsDraft {
    pointsEarned: string;
    feedback: string;
    rubricEntries?: ScoreEntry[];
}

/**
 * Whether a teacher's draft for one question says something the saved answer does not. A draft is never
 * cleared by typing, so its mere existence proves nothing: points are compared the way saving normalises
 * them (clamped to 0…max, unparseable meaning 0), so "5.0" for a saved 5 or "99" for a saved max is no change.
 */
export function resultsDraftChanged(
    question: Pick<TestQuestion, 'points'>,
    saved: TestAnswer | undefined,
    draft: ResultsDraft,
    rubric?: Rubric
): boolean {
    if (draft.feedback !== (saved?.feedback ?? '')) return true;
    if (rubric && draft.rubricEntries) {
        const savedEntries = saved?.rubricEntries ?? blankRubricEntries(rubric);
        return !deepEqual(draft.rubricEntries, savedEntries);
    }
    const savedText = saved?.pointsEarned !== undefined ? String(saved.pointsEarned) : '';
    if (draft.pointsEarned === savedText) return false;
    if (saved?.pointsEarned === undefined) return draft.pointsEarned.trim() !== '';
    return clamp(Number(draft.pointsEarned) || 0, 0, question.points) !== saved.pointsEarned;
}
