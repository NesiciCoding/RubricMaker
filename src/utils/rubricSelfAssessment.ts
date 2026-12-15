import type { Rubric, StudentRubric } from '../types';

/** The levels and reflection a student chose in their portal's rubric self-assessment of one grade. */
export function rubricSelfAssessment(sr: StudentRubric | undefined, rubric: Pick<Rubric, 'criteria'>) {
    const entries = rubric.criteria.flatMap((criterion) => {
        const levelId = sr?.selfAssessmentLevels?.[criterion.id];
        if (!levelId) return [];
        const level = criterion.levels.find((l) => l.id === levelId);
        return level ? [{ criterion, level }] : [];
    });
    const reflection = sr?.selfAssessmentReflection?.trim() ?? '';
    return { entries, reflection, hasAny: entries.length > 0 || !!reflection || !!sr?.selfAssessedAt };
}
