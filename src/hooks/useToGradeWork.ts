import { useMemo } from 'react';
import { useAssessment, useAuthoring, useEssays, useGrading, useSettings, useStudents } from '../context/AppContext';
import { DEFAULT_MODERATION_THRESHOLD_PERCENT } from '../utils/coGradingModerationQueue';
import { findToGradeWork, overdueToGrade, type ToGradeItem, type ToGradeWork } from '../utils/toGrade';

export interface ToGradeWorkSummary extends ToGradeWork {
    overdue: ToGradeItem[];
    /** Days handed-in work may wait before the bell reminds about it (Settings → overdue reminder). */
    threshold: number;
}

export function useToGradeWork(): ToGradeWorkSummary {
    // Domain hooks with defaults rather than the selector store: the bell renders on nearly every
    // page via Topbar, and most page tests mock only the domain hooks, some without every collection.
    const { students = [] } = useStudents();
    const { studentRubrics = [] } = useGrading();
    const { rubrics = [] } = useAuthoring();
    const { tests = [], studentTests = [], peerReviews = [] } = useAssessment();
    const { essayAssignments = [], essaySubmissions = [] } = useEssays();
    const { settings } = useSettings();
    const overdueReminderThreshold = settings?.overdueReminderThreshold;
    const moderationThreshold = settings?.moderationThresholdPercent;
    const threshold = overdueReminderThreshold ?? 7;
    const moderationThresholdPercent = moderationThreshold ?? DEFAULT_MODERATION_THRESHOLD_PERCENT;

    return useMemo(() => {
        const work = findToGradeWork({
            students,
            studentRubrics,
            rubrics,
            tests,
            studentTests,
            peerReviews,
            essayAssignments,
            essaySubmissions,
            moderationThresholdPercent,
        });
        return { ...work, overdue: overdueToGrade(work.items, threshold), threshold };
    }, [
        students,
        studentRubrics,
        rubrics,
        tests,
        studentTests,
        peerReviews,
        essayAssignments,
        essaySubmissions,
        moderationThresholdPercent,
        threshold,
    ]);
}
