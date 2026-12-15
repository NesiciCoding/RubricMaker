/** Peer review analytics for one rubric. */
export function peerAnalyticsPath(rubricId: string): string {
    return `/rubrics/${rubricId}/peer-analytics`;
}

/** Comparative grading for a rubric; without a class it opens the class picker. */
export function comparePath(rubricId: string, classId?: string): string {
    return classId ? `/rubrics/${rubricId}/compare/${classId}` : `/rubrics/${rubricId}/compare`;
}

/** A speaking session for one student on one rubric. */
export function speakingPath(rubricId: string, studentId: string): string {
    return `/rubrics/${rubricId}/speaking/${studentId}`;
}
