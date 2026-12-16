import { FROM_QUEUE_PARAM } from './gradingQueue';

function withParams(path: string, params: Record<string, string | undefined>): string {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) if (value) query.set(key, value);
    const search = query.toString();
    return search ? `${path}?${search}` : path;
}

/** Peer review analytics for one rubric. */
export function peerAnalyticsPath(rubricId: string): string {
    return `/rubrics/${rubricId}/peer-analytics`;
}

/**
 * Comparative grading for a rubric; without a class it opens the class picker. `origin` is the page
 * Back returns to.
 */
export function comparePath(rubricId: string, classId?: string, origin?: string): string {
    const path = classId ? `/rubrics/${rubricId}/compare/${classId}` : `/rubrics/${rubricId}/compare`;
    return withParams(path, { [FROM_QUEUE_PARAM]: origin });
}

/** A speaking session for one student on one rubric; `origin` is the page Back returns to. */
export function speakingPath(rubricId: string, studentId: string, origin?: string): string {
    return withParams(`/rubrics/${rubricId}/speaking/${studentId}`, { [FROM_QUEUE_PARAM]: origin });
}

/**
 * A student's CEFR self-assessment against one rubric's can-do statements. It lives under the student,
 * not the rubric, because it rates the student's language and not the graded work; the rubric
 * self-assessment is a separate record the student writes in their portal. `origin` is the page Back
 * returns to.
 */
export function selfAssessPath(rubricId: string, studentId: string, origin?: string): string {
    return withParams(`/students/${studentId}/self-assess/${rubricId}`, { [FROM_QUEUE_PARAM]: origin });
}

/** The peer review of one student, optionally as one reviewer; `origin` is the page Back returns to. */
export function peerReviewPath(
    rubricId: string,
    studentId: string,
    opts: { reviewerId?: string; origin?: string } = {}
): string {
    return withParams(`/rubrics/${rubricId}/peer-review/${studentId}`, {
        reviewerId: opts.reviewerId,
        [FROM_QUEUE_PARAM]: opts.origin,
    });
}
