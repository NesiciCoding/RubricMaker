import { useEffect, useMemo, useRef, useState } from 'react';
import PageTour from '../components/Tour/PageTour';
import { usePageTourState } from '../hooks/usePageTourState';
import { useNavigate } from 'react-router-dom';
import { UserCheck, AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Topbar from '../components/Layout/Topbar';
import ReconcileModal from '../components/Modals/ReconcileModal';
import { usePlatform } from '../context/AppContext';
import { useStoreActions, useStoreSelector } from '../context/useStore';
import { useDbStatus } from '../hooks/useDbStatus';
import { useConfirm } from '../hooks/useConfirm';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { InlineSkeleton } from '../components/ui/Skeleton';
import {
    buildReconciledEntries,
    DEFAULT_MODERATION_THRESHOLD_PERCENT,
    getModerationQueue,
    markModerationResolved,
    ModerationQueueItem,
} from '../utils/coGradingModerationQueue';
import { calcGradeSummary } from '../utils/gradeCalc';
import type { DbUser } from '../services/database';
import type { StudentRubric } from '../types';
import { EmptyState } from '../components/ui/EmptyState';
import { useHerePath } from '../hooks/useHerePath';
import { gradeStudentPath } from '../utils/gradingQueue';

export default function ModerationQueuePage() {
    const { t } = useTranslation();
    const tour = usePageTourState('moderation');
    const navigate = useNavigate();
    const herePath = useHerePath();
    const {
        students: allStudents,
        studentRubrics: allStudentRubrics,
        rubrics,
        peerReviews,
        gradeScales,
        settings,
    } = useStoreSelector((s) => ({
        students: s.students,
        studentRubrics: s.studentRubrics,
        rubrics: s.rubrics,
        peerReviews: s.peerReviews,
        gradeScales: s.gradeScales,
        settings: s.settings,
    }));
    // The roster domain hooks filtered soft-deleted rows; keep that behavior here.
    const students = useMemo(() => allStudents.filter((s) => !s.archivedAt), [allStudents]);
    const studentRubrics = useMemo(() => allStudentRubrics.filter((sr) => !sr.deletedAt), [allStudentRubrics]);
    const latestStudentRubrics = useRef(studentRubrics);
    useEffect(() => {
        latestStudentRubrics.current = studentRubrics;
    }, [studentRubrics]);
    const { saveStudentRubric, savePeerReview, updateSettings } = useStoreActions();
    const { confirm, dialogProps: confirmDialogProps } = useConfirm();
    const { fetchSchoolMembers } = usePlatform();

    const dbStatus = useDbStatus();
    // Persisted, and read back by useNotificationFeed: an unpersisted page-local threshold made the
    // page and the notification counts disagree as soon as a teacher changed it.
    const [threshold, setThreshold] = useState(
        settings.moderationThresholdPercent ?? DEFAULT_MODERATION_THRESHOLD_PERCENT
    );
    const [colleagues, setColleagues] = useState<DbUser[]>([]);
    // The queue's reviewer filter is built from the school roster, so until it settles every
    // second marker would render as a raw user id — hold a row skeleton instead.
    // Seeded from the effect's own condition: setting the flag inside the effect would only
    // happen after the first commit, leaving one frame of raw ids or a flash of the empty state.
    const [colleaguesLoading, setColleaguesLoading] = useState(() => dbStatus.isConnected && !!settings.schoolId);
    const [reconcileTargetId, setReconcileTargetId] = useState<string | null>(null);

    useEffect(() => {
        if (!dbStatus.isConnected || !settings.schoolId) {
            setColleagues([]);
            setColleaguesLoading(false);
            return;
        }
        let cancelled = false;
        setColleaguesLoading(true);
        fetchSchoolMembers(settings.schoolId)
            .then((members) => {
                if (!cancelled) setColleagues(members);
            })
            .catch(() => {
                if (!cancelled) setColleagues([]);
            })
            .finally(() => {
                if (!cancelled) setColleaguesLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [dbStatus.isConnected, settings.schoolId, fetchSchoolMembers]);

    function resolveReviewerName(reviewerId: string) {
        const colleague = colleagues.find((c) => c.id === reviewerId);
        return colleague ? colleague.displayName || colleague.email || reviewerId : reviewerId;
    }

    const queue = useMemo(() => {
        const items = getModerationQueue(rubrics, studentRubrics, peerReviews, threshold);
        // Oldest-pending-first: the longest-waiting disputes are the most urgent.
        return [...items].sort((a, b) =>
            (a.secondMarkerEntry.gradedAt ?? '').localeCompare(b.secondMarkerEntry.gradedAt ?? '')
        );
    }, [rubrics, studentRubrics, peerReviews, threshold]);

    // Re-resolved from the live queue on every render (by the second-marker entry's stable
    // id) rather than a snapshot taken when the modal opened. Changes update the live preview;
    // if the item is removed or no longer qualifies for the queue, this becomes null and the
    // modal closes instead of confirming against stale data.
    const reconcileTarget = useMemo(
        () => queue.find((item) => item.secondMarkerEntry.id === reconcileTargetId) ?? null,
        [queue, reconcileTargetId]
    );

    function pendingDays(item: ModerationQueueItem): number | null {
        if (!item.secondMarkerEntry.gradedAt) return null;
        return Math.floor((Date.now() - new Date(item.secondMarkerEntry.gradedAt).getTime()) / 86_400_000);
    }

    function formatGrade(sr: StudentRubric): string {
        const rubric = sr.rubricSnapshot ?? rubrics.find((r) => r.id === sr.rubricId);
        /* v8 ignore next -- getModerationQueue skips items whose rubric is missing */
        if (!rubric) return '—';
        const scaleId = rubric.gradeScaleId ?? settings.defaultGradeScaleId;
        const scale = scaleId === 'none' ? null : (gradeScales.find((g) => g.id === scaleId) ?? gradeScales[0] ?? null);
        const summary = calcGradeSummary(sr, rubric.criteria, scale, rubric);
        const pct = `${summary.modifiedPercentage.toFixed(0)}%`;
        return scale ? `${summary.letterGrade} (${pct})` : pct;
    }

    function acceptedGrade(item: ModerationQueueItem, baseline: StudentRubric = item.baseline): StudentRubric {
        return {
            ...baseline,
            entries: item.secondMarkerEntry.entries,
            overallComment: item.secondMarkerEntry.overallComment,
            globalModifier: item.secondMarkerEntry.globalModifier,
        };
    }

    async function resolveKeepBaseline(item: ModerationQueueItem, studentName: string) {
        const ok = await confirm({
            title: t('coGrading.confirm_keep_title'),
            message: t('coGrading.confirm_keep_message', {
                student: studentName,
                grade: formatGrade(item.baseline),
            }),
            confirmLabel: t('coGrading.action_keep_baseline'),
            danger: false,
        });
        if (!ok) return;
        savePeerReview(markModerationResolved(item.secondMarkerEntry, 'kept-baseline'));
    }

    async function resolveAcceptSecondMarker(item: ModerationQueueItem, studentName: string) {
        const accepted = acceptedGrade(item);
        const ok = await confirm({
            title: t('coGrading.confirm_accept_title'),
            message: t('coGrading.confirm_accept_message', {
                student: studentName,
                before: formatGrade(item.baseline),
                after: formatGrade(accepted),
            }),
            confirmLabel: t('coGrading.action_accept_second_marker'),
            danger: false,
        });
        if (!ok) return;
        // A sync can land while the dialog is open; build on the live baseline so its other fields aren't reverted.
        const liveBaseline = latestStudentRubrics.current.find((sr) => sr.id === item.baseline.id) ?? item.baseline;
        saveStudentRubric(acceptedGrade(item, liveBaseline));
        savePeerReview(markModerationResolved(item.secondMarkerEntry, 'accepted-second-marker'));
    }

    function resolveReconcile(item: ModerationQueueItem) {
        saveStudentRubric({ ...item.baseline, entries: buildReconciledEntries(item) });
        savePeerReview(markModerationResolved(item.secondMarkerEntry, 'reconciled'));
        setReconcileTargetId(null);
    }

    return (
        <>
            <PageTour {...tour.tourProps} />
            <Topbar
                title={t('coGrading.moderation_title')}
                actions={
                    <button className="btn btn-ghost btn-sm" onClick={tour.start}>
                        {t('tutorial.page_tour_button')}
                    </button>
                }
            />
            <div className="page-content fade-in" data-tour="mod-content">
                <div data-tour="mod-threshold" className="form-group" style={{ maxWidth: 280, marginBottom: 20 }}>
                    <label htmlFor="moderation-threshold">{t('coGrading.threshold_label')}</label>
                    <input
                        id="moderation-threshold"
                        type="number"
                        min={0}
                        max={100}
                        step={1}
                        value={threshold}
                        onChange={(e) => setThreshold(Math.min(100, Math.max(0, Number(e.target.value) || 0)))}
                        onBlur={() => updateSettings({ moderationThresholdPercent: threshold })}
                    />
                </div>

                <div data-tour="mod-queue">
                    {colleaguesLoading ? (
                        <InlineSkeleton rows={4} />
                    ) : queue.length === 0 ? (
                        <EmptyState
                            icon={UserCheck}
                            title={t('coGrading.moderation_empty')}
                            titleLevel={2}
                            description={t('coGrading.moderation_empty_desc')}
                        />
                    ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                            {queue.map((item, index) => {
                                const rubric = rubrics.find((r) => r.id === item.rubricId);
                                const student = students.find((s) => s.id === item.studentId);
                                return (
                                    <div key={item.secondMarkerEntry.id} className="card">
                                        <div
                                            style={{
                                                display: 'flex',
                                                justifyContent: 'space-between',
                                                alignItems: 'flex-start',
                                                marginBottom: 10,
                                            }}
                                        >
                                            <div>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                                    <AlertTriangle
                                                        size={15}
                                                        style={{ color: 'var(--orange, #f59e0b)' }}
                                                    />
                                                    <h2 style={{ margin: 0 }}>{student?.name ?? item.studentId}</h2>
                                                </div>
                                                <div className="text-muted text-xs" style={{ marginTop: 4 }}>
                                                    {rubric?.name} ·{' '}
                                                    {t('coGrading.second_marker_label', {
                                                        name: resolveReviewerName(item.secondMarkerId),
                                                    })}
                                                </div>
                                            </div>
                                            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                                                {pendingDays(item) !== null && (
                                                    <span
                                                        className="badge"
                                                        style={{
                                                            color:
                                                                pendingDays(item)! >= 5
                                                                    ? 'var(--red)'
                                                                    : pendingDays(item)! >= 2
                                                                      ? 'var(--yellow, #f59e0b)'
                                                                      : undefined,
                                                        }}
                                                    >
                                                        {t('coGrading.pending_days', { count: pendingDays(item)! })}
                                                    </span>
                                                )}
                                                <span className="badge badge-orange">
                                                    {t('coGrading.delta_badge', {
                                                        delta: item.totalAbsDelta.toFixed(1),
                                                        percent: item.deltaPercent.toFixed(0),
                                                    })}
                                                </span>
                                            </div>
                                        </div>

                                        <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 12 }}>
                                            <thead>
                                                <tr style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                                                    <th style={{ textAlign: 'left', padding: '4px 8px' }}>
                                                        {t('coGrading.col_criterion')}
                                                    </th>
                                                    <th style={{ textAlign: 'right', padding: '4px 8px' }}>
                                                        {t('coGrading.col_baseline')}
                                                    </th>
                                                    <th style={{ textAlign: 'right', padding: '4px 8px' }}>
                                                        {t('coGrading.col_second_marker')}
                                                    </th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {item.criteria.map((c) => (
                                                    <tr
                                                        key={c.criterionId}
                                                        style={{
                                                            borderTop: '1px solid var(--border)',
                                                            fontWeight: Math.abs(c.delta) > 0 ? 600 : 400,
                                                        }}
                                                    >
                                                        <td style={{ padding: '4px 8px', fontSize: '0.85rem' }}>
                                                            {c.title}
                                                        </td>
                                                        <td
                                                            style={{
                                                                padding: '4px 8px',
                                                                textAlign: 'right',
                                                                fontSize: '0.85rem',
                                                            }}
                                                        >
                                                            {c.baselinePoints}
                                                        </td>
                                                        <td
                                                            style={{
                                                                padding: '4px 8px',
                                                                textAlign: 'right',
                                                                fontSize: '0.85rem',
                                                            }}
                                                        >
                                                            {c.secondMarkerPoints}
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>

                                        <div
                                            data-tour={index === 0 ? 'mod-actions' : undefined}
                                            style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}
                                        >
                                            <button
                                                type="button"
                                                className="btn btn-secondary btn-sm"
                                                onClick={() =>
                                                    navigate(gradeStudentPath(item.rubricId, item.studentId, herePath))
                                                }
                                            >
                                                {t('coGrading.action_view_baseline')}
                                            </button>
                                            <button
                                                type="button"
                                                className="btn btn-secondary btn-sm"
                                                onClick={() =>
                                                    resolveKeepBaseline(item, student?.name ?? item.studentId)
                                                }
                                            >
                                                {t('coGrading.action_keep_baseline')}
                                            </button>
                                            <button
                                                type="button"
                                                className="btn btn-secondary btn-sm"
                                                onClick={() =>
                                                    resolveAcceptSecondMarker(item, student?.name ?? item.studentId)
                                                }
                                            >
                                                {t('coGrading.action_accept_second_marker')}
                                            </button>
                                            <button
                                                type="button"
                                                className="btn btn-primary btn-sm"
                                                onClick={() => setReconcileTargetId(item.secondMarkerEntry.id)}
                                            >
                                                {t('coGrading.action_reconcile')}
                                            </button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            </div>

            <ConfirmDialog {...confirmDialogProps} />
            {reconcileTarget && (
                <ReconcileModal
                    item={reconcileTarget}
                    onConfirm={() => resolveReconcile(reconcileTarget)}
                    onClose={() => setReconcileTargetId(null)}
                />
            )}
        </>
    );
}
