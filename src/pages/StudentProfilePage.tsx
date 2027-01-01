import { useCallback, useMemo, useRef, useState, lazy, Suspense } from 'react';
import { useTabParam } from '../hooks/useTabParam';
import { useParams, useNavigate } from 'react-router-dom';
import {
    ArrowLeft,
    User,
    FileText,
    Download,
    TrendingUp,
    Loader,
    BookOpen,
    Link,
    AlertTriangle,
    ClipboardCheck,
    ExternalLink,
    Printer,
    Mic,
    ChevronDown,
    Languages,
    Layers,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import PageTour from '../components/Tour/PageTour';
import { getStudentProfileTourSteps } from '../data/TutorialSteps';
import StudentTabs from '../components/Students/StudentTabs';
import Topbar from '../components/Layout/Topbar';
import Avatar from '../components/ui/Avatar';
import DropdownMenu from '../components/ui/DropdownMenu';
import { ChartSkeleton } from '../components/ui/Skeleton';
import { formatShortDate } from '../utils/dateInput';
import { formatDate } from '../utils/dateFormat';
import { buildStudentTimeline, scoredTestResults } from '../utils/assessmentTimeline';
import { useStoreSelector } from '../context/useStore';
import { pickableFromPool, rubricIdsInUse, useRubricPool, useTestPool, withOwner } from '../hooks/useMaterialPool';
import { useToast } from '../hooks/useToast';
import { calcGradeSummary, type GradeSummary } from '../utils/gradeCalc';
import { exportSinglePdf } from '../utils/pdfExport';
import { logAuditEvent } from '../services/database/AuditLogger';
import { getStudentGoalScores } from '../utils/learningGoalsAggregator';
// Charts pull in recharts (~297KB) — lazy-loaded so the profile route chunk stays lean.
const LearningGoalChart = lazy(() => import('../components/Statistics/LearningGoalChart'));
const CefrProgressChart = lazy(() => import('../components/Statistics/CefrProgressChart'));
const ProfileTimelineChart = lazy(() => import('../components/Statistics/ProfileTimelineChart'));
import CefrTrackYearBand from '../components/CEFR/CefrTrackYearBand';
import CefrSkillTargetList from '../components/CEFR/CefrSkillTargetList';
import CefrBadge from '../components/CEFR/CefrBadge';
import AccommodationBadges from '../components/Students/AccommodationBadges';
import CefrPlacementCard from '../components/CEFR/CefrPlacementCard';
import { getCefrStudentOverview, aggregateCefrProgress } from '../utils/cefrStudentAggregator';
import { getStudentMasteryProfile, withEvidenceOnly } from '../utils/masteryProfileAggregator';
import { getWeakWritingCriteria } from '../utils/writingTrendAggregator';
import { StudentWritingTrendsCard } from '../components/Essay/WritingTrendsCard';
import MarkSummaryCard from '../components/Essay/MarkSummaryCard';
import { marksForStudent, summarizeMarks } from '../utils/markAggregation';
import { findGrammarTarget, getCefrSkillTargetProgress, withGrammarTargets } from '../utils/masteryTargetAnalysis';
import {
    MIN_CALIBRATION_SAMPLES,
    GRAMMAR_EVIDENCE_WEIGHTS,
    standardGrammarCalibration,
} from '../utils/grammarWeightCalibration';
import { buildCalibrationCohorts, cohortForStudent } from '../utils/calibrationCohorts';
import { PROGRESS_STATUS_COLOR, progressStatusLabelKey } from '../utils/cefrOrdinal';
import { CEFR_SKILL_LABELS, CEFR_LEVEL_COLORS } from '../data/cefrDescriptors';
import { VO_TRACK_LABELS, getTrackBadgeColor, getEffectiveVoTrack } from '../data/voTracks';
import { getEffectiveSchoolYear } from '../data/schoolYears';
import RecordingPlayer from '../components/Recordings/RecordingPlayer';
import type { GradeScale, Rubric, SessionRecording, StudentRubric } from '../types';
import { textOnTheme } from '../utils/contrastCheck';
import PartSourcesNote from '../components/Grammar/PartSourcesNote';
import { EmptyState } from '../components/ui/EmptyState';
import { useHerePath } from '../hooks/useHerePath';
import { gradeStudentPath } from '../utils/gradingQueue';
import { selfAssessPath, speakingPath } from '../utils/rubricPaths';
import RubricSelfAssessmentSummary from '../components/Students/RubricSelfAssessmentSummary';
import { rubricSelfAssessment } from '../utils/rubricSelfAssessment';
import { progressPath } from '../utils/progressTabs';
/** Safety valve: calibrating scans every student's evidence, so cap a huge school to a stable slice. */
const CALIBRATION_COHORT_LIMIT = 200;
/** Frozen fallback for classes without a cohort, so it stays a stable `useMemo` dependency. */
const STANDARD_GRAMMAR_CALIBRATION = standardGrammarCalibration();

const PROFILE_VIEWS = ['overview', 'portfolio'] as const;

export default function StudentProfilePage() {
    const { id } = useParams();
    const navigate = useNavigate();
    const herePath = useHerePath();
    const {
        students: allStudents,
        studentRubrics: allStudentRubrics,
        classes,
        rubrics: ownRubrics,
        gradeScales,
        selfAssessments,
        speakingSessions,
        tests: ownTests,
        studentTests,
        standardMasteryTargets,
        flashcardDecks,
        flashcardAssignments,
        flashcardReviews,
        essayAssignments,
        attachments,
        documentMarks,
        settings,
    } = useStoreSelector((s) => ({
        students: s.students,
        studentRubrics: s.studentRubrics,
        classes: s.classes,
        rubrics: s.rubrics,
        gradeScales: s.gradeScales,
        selfAssessments: s.selfAssessments,
        speakingSessions: s.speakingSessions,
        tests: s.tests,
        studentTests: s.studentTests,
        standardMasteryTargets: s.standardMasteryTargets,
        flashcardDecks: s.flashcardDecks,
        flashcardAssignments: s.flashcardAssignments,
        flashcardReviews: s.flashcardReviews,
        essayAssignments: s.essayAssignments,
        attachments: s.attachments,
        documentMarks: s.documentMarks,
        settings: s.settings,
    }));
    // Naming/grouping and rubric filters also need colleague rubrics/tests used in a
    // co-taught class, not just the teacher's own library.
    const { rubrics, isOwnRubric, ownerNameOf: rubricOwnerName } = useRubricPool(ownRubrics);
    const { tests } = useTestPool(ownTests);
    // The roster domain exposes active (non-archived) students and non-deleted student
    // rubrics; the store exposes the raw collections, so apply the same filters here.
    const students = useMemo(() => allStudents.filter((s) => !s.archivedAt), [allStudents]);
    const studentRubrics = useMemo(() => allStudentRubrics.filter((sr) => !sr.deletedAt), [allStudentRubrics]);
    // The speaking launcher offers own rubrics plus colleague ones my roster uses, not every
    // colleague's copy in the shared pool.
    const speakingRubrics = useMemo(() => {
        const used = rubricIdsInUse(studentRubrics, classes);
        for (const session of speakingSessions) used.add(session.rubricId);
        return pickableFromPool(rubrics, isOwnRubric, used);
    }, [rubrics, isOwnRubric, studentRubrics, classes, speakingSessions]);

    const [exportingId, setExportingId] = useState<string | null>(null);
    const [showSpeakingPicker, setShowSpeakingPicker] = useState(false);
    const speakingBtnRef = useRef<HTMLButtonElement>(null);
    const closeSpeakingPicker = useCallback(() => setShowSpeakingPicker(false), []);
    const [activeTab, setActiveTab] = useTabParam(PROFILE_VIEWS, 'overview', 'view');
    const [tourRun, setTourRun] = useState(false);
    const { t, i18n } = useTranslation();
    const { showToast } = useToast();
    const profileTourSteps = useMemo(() => getStudentProfileTourSteps(t), [t]);
    const lang = i18n.language.startsWith('nl') ? 'nl' : 'en';

    const student = students.find((s) => s.id === id);
    const cls = classes.find((c) => c.id === student?.classId);
    const effectiveTrack = getEffectiveVoTrack(student, cls);

    const history = useMemo(() => {
        if (!student) return [];
        const srs = studentRubrics.filter((sr) => sr.studentId === student.id && sr.gradedAt);
        // Sort ascending by gradedAt for chronological chart
        const sorted = [...srs].sort((a, b) => new Date(a.gradedAt!).getTime() - new Date(b.gradedAt!).getTime());

        return sorted
            .map((sr) => {
                const liveR = rubrics.find((r) => r.id === sr.rubricId);
                const rubric = sr.rubricSnapshot || liveR;
                if (!rubric) return null;
                const scale =
                    gradeScales.find((g) => g.id === (rubric.gradeScaleId ?? settings.defaultGradeScaleId)) ??
                    gradeScales[0];
                const summary = calcGradeSummary(sr, rubric.criteria, scale, rubric);
                return {
                    sr,
                    rubric,
                    scale,
                    summary,
                    dateStr: formatShortDate(sr.gradedAt!, i18n.language),
                    score: parseFloat(summary.modifiedPercentage.toFixed(1)),
                };
            })
            .filter(Boolean) as {
            sr: StudentRubric;
            rubric: Rubric;
            scale: GradeScale;
            summary: GradeSummary;
            dateStr: string;
            score: number;
        }[];
    }, [student, studentRubrics, rubrics, gradeScales, settings, i18n.language]);

    const testHistory = useMemo(
        () =>
            student
                ? scoredTestResults(
                      studentTests.filter((st) => st.studentId === student.id),
                      tests
                  )
                : [],
        [student, studentTests, tests]
    );

    // Rubric grades and graded tests together: either alone gives a skewed picture of progress.
    const timeline = useMemo(
        () =>
            buildStudentTimeline(
                history.map((h) => ({ id: h.sr.id, name: h.rubric.name, date: h.sr.gradedAt!, score: h.score })),
                testHistory
            ).map((e) => ({ ...e, dateStr: formatShortDate(e.date, i18n.language) })),
        [history, testHistory, i18n.language]
    );

    const goals = useMemo(() => {
        if (!student) return [];
        return getStudentGoalScores(
            student.id,
            studentRubrics,
            rubrics,
            standardMasteryTargets,
            getEffectiveSchoolYear(student, cls),
            effectiveTrack
        );
    }, [student, studentRubrics, rubrics, standardMasteryTargets, cls, effectiveTrack]);

    const writingTrends = useMemo(
        () => (student ? getWeakWritingCriteria(student.id, studentRubrics, rubrics, essayAssignments) : []),
        [student, studentRubrics, rubrics, essayAssignments]
    );

    // Calibration is per (school year, VO track) — the same cell targets and the CEFR curriculum
    // table use. Only the student's own cohort is built here; Settings shows every cohort. Standard
    // weights and the curriculum ranges apply until each cohort's evidence clears its gate, and the
    // fit is deterministic (sorted ids, fixed stream order, no randomness).
    const cohort = useMemo(
        () =>
            cohortForStudent(
                buildCalibrationCohorts(
                    {
                        students,
                        classes,
                        tests,
                        studentTests,
                        rubrics,
                        studentRubrics,
                        flashcardDecks,
                        flashcardAssignments,
                        flashcardReviews,
                        selfAssessments,
                        cefrAchieveThreshold: settings.cefrAchieveThreshold,
                    },
                    { limitPerCohort: CALIBRATION_COHORT_LIMIT, only: { year: cls?.year, voTrack: effectiveTrack } }
                ),
                student,
                classes
            ),
        [
            students,
            classes,
            student,
            tests,
            studentTests,
            rubrics,
            studentRubrics,
            flashcardDecks,
            flashcardAssignments,
            flashcardReviews,
            selfAssessments,
            settings.cefrAchieveThreshold,
            cls?.year,
            effectiveTrack,
        ]
    );
    // No cohort (a class without a school year) means nothing can be targeted or calibrated yet.
    const grammarWeights = cohort?.grammar ?? STANDARD_GRAMMAR_CALIBRATION;
    const cefrExpectations = cohort?.cefr;

    const masteryProfile = useMemo(() => {
        if (!student) return [];
        const rows = getStudentMasteryProfile(student.id, {
            tests,
            studentTests,
            rubrics,
            studentRubrics,
            flashcardDecks,
            flashcardAssignments,
            flashcardReviews,
        });
        const evidenceRows = withEvidenceOnly(rows);
        // A targeted item with no evidence yet is still worth showing: it tells the teacher the
        // expectation exists but nothing has been practised or graded against it.
        const targetedIds = new Set(evidenceRows.map((r) => r.itemId));
        const targetedWithoutEvidence = rows.filter(
            (r) =>
                !targetedIds.has(r.itemId) &&
                findGrammarTarget(standardMasteryTargets, r.itemId, cls?.year, effectiveTrack)
        );
        return withGrammarTargets(
            [...evidenceRows, ...targetedWithoutEvidence],
            standardMasteryTargets,
            cls?.year,
            effectiveTrack,
            { calibration: grammarWeights }
        );
    }, [
        student,
        tests,
        studentTests,
        rubrics,
        studentRubrics,
        flashcardDecks,
        flashcardAssignments,
        flashcardReviews,
        standardMasteryTargets,
        cls?.year,
        effectiveTrack,
        grammarWeights,
    ]);

    const cefrSummary = useMemo(
        () =>
            student
                ? getCefrStudentOverview(
                      student.id,
                      studentRubrics,
                      rubrics,
                      selfAssessments,
                      undefined,
                      getEffectiveSchoolYear(student, cls),
                      effectiveTrack,
                      tests,
                      studentTests,
                      settings.cefrAchieveThreshold
                  )
                : undefined,
        [
            student,
            studentRubrics,
            rubrics,
            selfAssessments,
            cls,
            effectiveTrack,
            tests,
            studentTests,
            settings.cefrAchieveThreshold,
        ]
    );
    const trackYearProgress = cefrSummary?.trackYearProgress;
    const placementEstimate = cefrSummary?.placement;

    const cefrSkillTargets = useMemo(
        () =>
            cefrSummary
                ? getCefrSkillTargetProgress(cefrSummary.cells, standardMasteryTargets, cls?.year, effectiveTrack, {
                      expectations: cefrExpectations,
                  })
                : [],
        [cefrSummary, standardMasteryTargets, cls?.year, effectiveTrack, cefrExpectations]
    );

    // ── CEFR progress ──────────────────────────────────────────────────────────
    // A student "achieves" a CEFR level when their average score meets the per-rubric threshold,
    // falling back to the configured global achievement threshold (default 70%).
    const cefrAchieveThreshold = settings.cefrAchieveThreshold ?? 70;

    const cefrProgress = useMemo(() => {
        if (!student) return [];
        return aggregateCefrProgress(history, cefrAchieveThreshold);
    }, [student, history, cefrAchieveThreshold]);

    const portfolioTimeline = useMemo(() => {
        if (!student) return [];
        type TimelineEntry =
            | {
                  kind: 'grade';
                  date: Date;
                  dateStr: string;
                  rubricName: string;
                  score: number;
                  letterGrade: string;
                  gradeColor: string;
                  srId: string;
                  rubricId: string;
              }
            | {
                  kind: 'speaking';
                  date: Date;
                  dateStr: string;
                  rubricName: string;
                  score: number | null;
                  letterGrade: string | null;
                  gradeColor: string | null;
                  sessionId: string;
                  rubricId: string;
                  recordings: SessionRecording[];
              }
            | {
                  kind: 'selfAssess';
                  date: Date;
                  dateStr: string;
                  rubricName: string;
                  confidentPct: number;
                  saId: string;
                  rubricId: string;
              };

        const entries: TimelineEntry[] = [];
        for (const h of history) {
            entries.push({
                kind: 'grade',
                date: new Date(h.sr.gradedAt!),
                dateStr: h.dateStr,
                rubricName: h.rubric.name,
                score: h.score,
                letterGrade: h.summary.letterGrade,
                gradeColor: h.summary.gradeColor,
                srId: h.sr.id,
                rubricId: h.rubric.id,
            });
        }
        for (const s of speakingSessions.filter((s) => s.studentId === student.id)) {
            const rubric = rubrics.find((r) => r.id === s.rubricId) ?? s.rubricSnapshot;
            const scale =
                gradeScales.find((g) => g.id === (rubric?.gradeScaleId ?? settings.defaultGradeScaleId)) ??
                gradeScales[0];
            const summary = rubric
                ? calcGradeSummary(
                      {
                          id: s.id,
                          rubricId: s.rubricId,
                          studentId: s.studentId,
                          entries: s.entries,
                          overallComment: s.overallComment,
                          isPeerReview: false,
                      },
                      rubric.criteria,
                      scale,
                      rubric
                  )
                : null;
            entries.push({
                kind: 'speaking',
                date: new Date(s.gradedAt),
                dateStr: formatShortDate(s.gradedAt, i18n.language),
                rubricName: rubric?.name ?? s.rubricId,
                score: summary ? parseFloat(summary.modifiedPercentage.toFixed(1)) : null,
                letterGrade: summary?.letterGrade ?? null,
                gradeColor: summary?.gradeColor ?? null,
                sessionId: s.id,
                rubricId: s.rubricId,
                recordings: s.recordings ?? [],
            });
        }
        for (const sa of selfAssessments.filter((sa) => sa.studentId === student.id)) {
            const rubricName = rubrics.find((r) => r.id === sa.rubricId)?.name ?? sa.rubricId;
            const total = sa.ratings.length;
            const confidentPct = total > 0 ? (sa.ratings.filter((r) => r.confident).length / total) * 100 : 0;
            entries.push({
                kind: 'selfAssess',
                date: new Date(sa.submittedAt),
                dateStr: formatShortDate(sa.submittedAt, i18n.language),
                rubricName,
                confidentPct,
                saId: sa.id,
                rubricId: sa.rubricId,
            });
        }
        return entries.sort((a, b) => b.date.getTime() - a.date.getTime());
    }, [student, history, speakingSessions, selfAssessments, rubrics, gradeScales, settings, i18n.language]);

    if (!student) {
        return (
            <>
                <Topbar
                    title={t('tooltips.student_profile')}
                    actions={
                        <button className="btn btn-ghost btn-sm" onClick={() => navigate('/students')}>
                            <ArrowLeft size={14} /> {t('common.back')}
                        </button>
                    }
                />
                <div className="page-content fade-in">
                    <EmptyState description={t('studentProfile.not_found')} />
                </div>
            </>
        );
    }

    const avgScore = timeline.length > 0 ? timeline.reduce((acc, h) => acc + h.score, 0) / timeline.length : 0;

    const highestScore = timeline.length > 0 ? Math.max(...timeline.map((h) => h.score)) : 0;
    const percentFormat = new Intl.NumberFormat(i18n.language, { minimumFractionDigits: 1, maximumFractionDigits: 1 });

    const handleExport = async (h: (typeof history)[number]) => {
        setExportingId(h.sr.id);
        try {
            await exportSinglePdf(h.sr, h.rubric, student, h.scale, {
                orientation: h.rubric.format?.orientation || 'portrait',
            });
            logAuditEvent('export', 'export_pdf', 'rubric', h.rubric.id);
        } catch {
            // No print dialog opened, so nothing was exported: say so instead of logging a saved file (#701).
            showToast(t('toast.export_error'), 'error');
        } finally {
            setExportingId(null);
        }
    };

    return (
        <>
            <PageTour
                steps={profileTourSteps}
                run={tourRun}
                onFinish={() => setTourRun(false)}
                onStartRequest={() => setTourRun(true)}
                tourId="studentprofile"
            />
            <Topbar
                title={t('tooltips.student_profile')}
                actions={
                    <>
                        <button className="btn btn-ghost btn-sm no-print" onClick={() => setTourRun(true)}>
                            {t('tutorial.sprofile_tour_button')}
                        </button>
                        {/* Speaking session launcher */}
                        <button
                            ref={speakingBtnRef}
                            className="btn btn-secondary btn-sm no-print"
                            data-tour="sprofile-speaking"
                            aria-haspopup={speakingRubrics.length > 1 ? 'menu' : undefined}
                            aria-expanded={speakingRubrics.length > 1 ? showSpeakingPicker : undefined}
                            onClick={() => {
                                if (speakingRubrics.length === 1) {
                                    navigate(speakingPath(speakingRubrics[0].id, student.id, herePath));
                                } else {
                                    setShowSpeakingPicker((o) => !o);
                                }
                            }}
                        >
                            <Mic size={14} /> {t('speaking.launch_session')}
                            {speakingRubrics.length !== 1 && <ChevronDown size={12} />}
                        </button>
                        <DropdownMenu
                            open={showSpeakingPicker && speakingRubrics.length > 1}
                            onClose={closeSpeakingPicker}
                            anchorRef={speakingBtnRef}
                            minWidth={220}
                            ariaLabel={t('speaking.choose_rubric')}
                        >
                            <div
                                aria-hidden="true"
                                style={{
                                    padding: '4px 10px 6px',
                                    fontSize: '0.72rem',
                                    fontWeight: 700,
                                    color: 'var(--text-dim)',
                                    textTransform: 'uppercase',
                                    letterSpacing: '0.06em',
                                }}
                            >
                                {t('speaking.choose_rubric')}
                            </div>
                            {speakingRubrics.map((r) => (
                                <button
                                    key={r.id}
                                    role="menuitem"
                                    className="btn btn-ghost btn-sm"
                                    style={{ justifyContent: 'flex-start' }}
                                    onClick={() => {
                                        setShowSpeakingPicker(false);
                                        navigate(speakingPath(r.id, student.id, herePath));
                                    }}
                                >
                                    <Mic size={13} /> {withOwner(r.name, rubricOwnerName(r.id))}
                                </button>
                            ))}
                        </DropdownMenu>
                        <button className="btn btn-ghost btn-sm no-print" onClick={() => window.print()}>
                            <Printer size={14} /> {t('common.print')}
                        </button>
                        <button
                            className="btn btn-ghost btn-sm no-print"
                            onClick={() => navigate(`/portal/${student.id}`)}
                        >
                            <ExternalLink size={14} /> {t('studentPortal.view_portal_btn')}
                        </button>
                        <button className="btn btn-ghost btn-sm no-print" onClick={() => navigate('/students')}>
                            <ArrowLeft size={15} /> {t('studentsPage.back_to_roster')}
                        </button>
                    </>
                }
            />
            <div className="page-content fade-in">
                <div data-tour="sprofile-student-tabs">
                    <StudentTabs studentId={student.id} active="profile" />
                </div>
                {/* Header Profile Area */}
                <div
                    className="card"
                    data-tour="sprofile-header"
                    style={{ marginBottom: 24, display: 'flex', gap: 20, alignItems: 'center' }}
                >
                    <Avatar name={student.name} size={72} />
                    <div>
                        <h2 style={{ margin: '0 0 6px', fontSize: '1.6rem' }}>
                            {student.name}
                            <AccommodationBadges
                                readAloud={student.readAloudAccommodation}
                                time={student.timeAccommodation}
                                extraTimePercent={student.extraTimePercent}
                            />
                        </h2>
                        <div style={{ display: 'flex', gap: 16, color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <User size={14} /> {student.email || t('studentProfile.no_email')}
                            </span>
                            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <FileText size={14} /> {cls?.name || t('studentProfile.unknown_class')}
                                {/* The student's own track, not the class's primary one, so a pinned
                                    student never shows a sibling track's label here. */}
                                {effectiveTrack && (
                                    <span
                                        style={{
                                            fontSize: 10,
                                            fontWeight: 700,
                                            padding: '2px 6px',
                                            borderRadius: 4,
                                            background: getTrackBadgeColor({
                                                color: cls?.color,
                                                voTrack: effectiveTrack,
                                            }),
                                            color: '#fff',
                                        }}
                                    >
                                        {VO_TRACK_LABELS[effectiveTrack]}
                                    </span>
                                )}
                            </span>
                        </div>
                        {student.pastClassMemberships && student.pastClassMemberships.length > 0 && (
                            <div style={{ marginTop: 6, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                {t('studentProfile.past_classes')}:{' '}
                                {student.pastClassMemberships
                                    .map(
                                        (m) =>
                                            `${classes.find((c) => c.id === m.classId)?.name || t('studentProfile.unknown_class')} (${formatDate(m.leftAt)})`
                                    )
                                    .join(' → ')}
                            </div>
                        )}
                    </div>
                </div>

                {/* Tab navigation */}
                <div
                    role="tablist"
                    data-tour="sprofile-tabs"
                    style={{
                        display: 'flex',
                        gap: 4,
                        marginBottom: 20,
                        borderBottom: '2px solid var(--border)',
                        paddingBottom: 0,
                    }}
                >
                    {PROFILE_VIEWS.map((tab) => (
                        <button
                            key={tab}
                            role="tab"
                            aria-selected={activeTab === tab}
                            onClick={() => setActiveTab(tab)}
                            style={{
                                minHeight: 44,
                                padding: '8px 18px',
                                fontSize: '0.9rem',
                                fontWeight: activeTab === tab ? 700 : 500,
                                color: activeTab === tab ? 'var(--accent-text)' : 'var(--text-muted)',
                                background: 'none',
                                border: 'none',
                                borderBottom: activeTab === tab ? '2px solid var(--accent)' : '2px solid transparent',
                                marginBottom: -2,
                                cursor: 'pointer',
                                transition: 'all 0.15s',
                            }}
                        >
                            {t(`studentProfile.tab_${tab}`)}
                        </button>
                    ))}
                </div>

                {activeTab === 'portfolio' && (
                    <div>
                        {portfolioTimeline.length === 0 ? (
                            <EmptyState icon={TrendingUp} description={t('studentProfile.portfolio_empty')} />
                        ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 0, position: 'relative' }}>
                                <div
                                    style={{
                                        position: 'absolute',
                                        left: 19,
                                        top: 0,
                                        bottom: 0,
                                        width: 2,
                                        background: 'var(--border)',
                                        zIndex: 0,
                                    }}
                                />
                                {portfolioTimeline.map((entry, idx) => {
                                    const icon =
                                        entry.kind === 'grade' ? (
                                            <FileText size={16} style={{ color: 'var(--accent-text)' }} />
                                        ) : entry.kind === 'speaking' ? (
                                            <Mic size={16} style={{ color: 'var(--purple, #a855f7)' }} />
                                        ) : (
                                            <ClipboardCheck size={16} style={{ color: 'var(--green-text)' }} />
                                        );
                                    const kindLabel =
                                        entry.kind === 'grade'
                                            ? t('studentProfile.portfolio_kind_grade', 'Rubric Grade')
                                            : entry.kind === 'speaking'
                                              ? t('speaking.sessions_history')
                                              : t('selfAssess.comparison_title');

                                    return (
                                        <div
                                            key={`${entry.kind}-${idx}`}
                                            style={{
                                                display: 'flex',
                                                gap: 16,
                                                paddingBottom: 16,
                                                position: 'relative',
                                            }}
                                        >
                                            <div
                                                style={{
                                                    width: 40,
                                                    height: 40,
                                                    borderRadius: '50%',
                                                    background: 'var(--bg-elevated)',
                                                    border: '2px solid var(--border)',
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    justifyContent: 'center',
                                                    flexShrink: 0,
                                                    zIndex: 1,
                                                }}
                                            >
                                                {icon}
                                            </div>
                                            <div
                                                className="card"
                                                style={{ flex: 1, padding: '12px 16px', marginTop: 0 }}
                                            >
                                                <div
                                                    style={{
                                                        display: 'flex',
                                                        justifyContent: 'space-between',
                                                        alignItems: 'baseline',
                                                        gap: 12,
                                                        flexWrap: 'wrap',
                                                        marginBottom: 6,
                                                    }}
                                                >
                                                    <div>
                                                        <span
                                                            style={{
                                                                fontSize: '0.72rem',
                                                                fontWeight: 700,
                                                                textTransform: 'uppercase',
                                                                letterSpacing: '0.06em',
                                                                color: 'var(--text-dim)',
                                                                marginRight: 8,
                                                            }}
                                                        >
                                                            {kindLabel}
                                                        </span>
                                                        <span style={{ fontWeight: 600, fontSize: '0.95rem' }}>
                                                            {entry.rubricName}
                                                        </span>
                                                    </div>
                                                    <span
                                                        style={{
                                                            fontSize: '0.8rem',
                                                            color: 'var(--text-muted)',
                                                            flexShrink: 0,
                                                        }}
                                                    >
                                                        {entry.dateStr}
                                                    </span>
                                                </div>
                                                <div
                                                    style={{
                                                        display: 'flex',
                                                        gap: 12,
                                                        alignItems: 'center',
                                                        flexWrap: 'wrap',
                                                    }}
                                                >
                                                    {entry.kind === 'grade' && (
                                                        <>
                                                            <span
                                                                className="grade-chip"
                                                                style={{
                                                                    background: entry.gradeColor + '22',
                                                                    color: entry.gradeColor,
                                                                    border: `1.5px solid ${entry.gradeColor}`,
                                                                }}
                                                            >
                                                                {entry.letterGrade}
                                                            </span>
                                                            <span
                                                                style={{
                                                                    fontSize: '0.85rem',
                                                                    color: 'var(--text-muted)',
                                                                }}
                                                            >
                                                                {percentFormat.format(entry.score)}%
                                                            </span>
                                                            <button
                                                                className="btn btn-ghost btn-sm no-print"
                                                                onClick={() =>
                                                                    navigate(
                                                                        gradeStudentPath(
                                                                            entry.rubricId,
                                                                            student.id,
                                                                            herePath
                                                                        )
                                                                    )
                                                                }
                                                            >
                                                                <ExternalLink size={12} /> {t('common.view')}
                                                            </button>
                                                        </>
                                                    )}
                                                    {entry.kind === 'speaking' && (
                                                        <>
                                                            {entry.letterGrade && entry.gradeColor && (
                                                                <span
                                                                    className="grade-chip"
                                                                    style={{
                                                                        background: entry.gradeColor + '22',
                                                                        color: entry.gradeColor,
                                                                        border: `1.5px solid ${entry.gradeColor}`,
                                                                    }}
                                                                >
                                                                    {entry.letterGrade}
                                                                </span>
                                                            )}
                                                            {entry.score !== null && (
                                                                <span
                                                                    style={{
                                                                        fontSize: '0.85rem',
                                                                        color: 'var(--text-muted)',
                                                                    }}
                                                                >
                                                                    {percentFormat.format(entry.score)}%
                                                                </span>
                                                            )}
                                                            <button
                                                                className="btn btn-ghost btn-sm no-print"
                                                                onClick={() =>
                                                                    navigate(
                                                                        speakingPath(
                                                                            entry.rubricId,
                                                                            student.id,
                                                                            herePath
                                                                        )
                                                                    )
                                                                }
                                                            >
                                                                <ExternalLink size={12} /> {t('common.view')}
                                                            </button>
                                                        </>
                                                    )}
                                                    {entry.kind === 'selfAssess' && (
                                                        <>
                                                            <span
                                                                style={{
                                                                    fontSize: '0.85rem',
                                                                    color: 'var(--text-muted)',
                                                                }}
                                                            >
                                                                {t('selfAssess.confident_short')}:{' '}
                                                                {entry.confidentPct.toFixed(0)}%
                                                            </span>
                                                            <button
                                                                className="btn btn-ghost btn-sm no-print"
                                                                onClick={() =>
                                                                    navigate(
                                                                        selfAssessPath(
                                                                            entry.rubricId,
                                                                            student.id,
                                                                            herePath
                                                                        )
                                                                    )
                                                                }
                                                            >
                                                                <ExternalLink size={12} /> {t('common.view')}
                                                            </button>
                                                        </>
                                                    )}
                                                </div>
                                                {entry.kind === 'speaking' && entry.recordings.length > 0 && (
                                                    <div
                                                        style={{
                                                            display: 'flex',
                                                            flexDirection: 'column',
                                                            gap: 8,
                                                            marginTop: 10,
                                                        }}
                                                    >
                                                        {entry.recordings.map((rec) => (
                                                            <RecordingPlayer key={rec.id} recording={rec} />
                                                        ))}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                )}

                {activeTab === 'overview' && placementEstimate && (
                    <CefrPlacementCard
                        placement={placementEstimate}
                        showCambridgeLabel={settings.showCambridgeLabels}
                    />
                )}

                {activeTab === 'overview' &&
                    (timeline.length === 0 ? (
                        <EmptyState icon={TrendingUp} description={t('studentProfile.no_grades_yet')} />
                    ) : (
                        <>
                            <div className="grid-3" style={{ marginBottom: 24 }}>
                                <div className="card" style={{ borderTop: '3px solid var(--accent)' }}>
                                    <div style={{ fontSize: '1.6rem', fontWeight: 700, color: 'var(--accent-text)' }}>
                                        {percentFormat.format(avgScore)}%
                                    </div>
                                    <div className="text-muted text-sm" style={{ marginTop: 4 }}>
                                        {t('studentProfile.stat_average')}
                                    </div>
                                </div>
                                <div className="card" style={{ borderTop: '3px solid var(--green)' }}>
                                    <div style={{ fontSize: '1.6rem', fontWeight: 700, color: 'var(--green-text)' }}>
                                        {percentFormat.format(highestScore)}%
                                    </div>
                                    <div className="text-muted text-sm" style={{ marginTop: 4 }}>
                                        {t('studentProfile.stat_highest')}
                                    </div>
                                </div>
                                <div className="card" style={{ borderTop: '3px solid var(--purple)' }}>
                                    <div style={{ fontSize: '1.6rem', fontWeight: 700, color: 'var(--purple-text)' }}>
                                        {timeline.length}
                                    </div>
                                    <div className="text-muted text-sm" style={{ marginTop: 4 }}>
                                        {t('studentProfile.stat_assessments_graded')}
                                    </div>
                                </div>
                            </div>

                            {timeline.length > 1 && (
                                <div className="card" style={{ marginBottom: 24 }}>
                                    <h3 style={{ marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
                                        <TrendingUp size={18} /> {t('studentProfile.timeline_title')}
                                    </h3>
                                    <Suspense fallback={<ChartSkeleton height="260px" />}>
                                        <ProfileTimelineChart history={timeline} />
                                    </Suspense>
                                </div>
                            )}

                            {goals.length > 0 && (
                                <Suspense fallback={<ChartSkeleton height="200px" />}>
                                    <LearningGoalChart goals={goals} />
                                </Suspense>
                            )}

                            {/* CEFR / ERK Progress */}
                            {cefrProgress.length > 0 && (
                                <div className="card" style={{ marginBottom: 24 }}>
                                    <h3 style={{ marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
                                        <BookOpen size={18} style={{ color: 'var(--accent-text)' }} />
                                        {t('cefr.student_progress_title')}
                                        <span
                                            style={{
                                                fontSize: 12,
                                                fontWeight: 400,
                                                color: 'var(--text-muted)',
                                                marginLeft: 4,
                                            }}
                                        >
                                            {t('cefr.student_progress_subtitle', { threshold: cefrAchieveThreshold })}
                                        </span>
                                    </h3>

                                    {cefrProgress.length >= 3 && (
                                        <Suspense fallback={<ChartSkeleton height="200px" />}>
                                            <CefrProgressChart entries={cefrProgress} />
                                        </Suspense>
                                    )}
                                    {trackYearProgress && (
                                        <div style={{ marginTop: 16 }}>
                                            <CefrTrackYearBand
                                                expectedRange={trackYearProgress.expectedRange}
                                                achievedLevel={trackYearProgress.achievedLevel}
                                                status={trackYearProgress.status}
                                            />
                                        </div>
                                    )}
                                    {cefrSkillTargets.length > 0 && (
                                        <div style={{ marginTop: 16 }}>
                                            <CefrSkillTargetList rows={cefrSkillTargets} />
                                        </div>
                                    )}
                                    <div
                                        style={{
                                            display: 'flex',
                                            flexDirection: 'column',
                                            gap: 10,
                                            marginTop: cefrProgress.length >= 3 ? 16 : 0,
                                        }}
                                    >
                                        {cefrProgress.map((entry) => {
                                            // CEFR_SKILL_LABELS is a complete Record<CefrSkill>, so the fallback is unreachable.
                                            /* v8 ignore next -- provably dead: every CefrSkill has a label */
                                            const skillLabel = CEFR_SKILL_LABELS[entry.skill]?.[lang] ?? entry.skill;
                                            return (
                                                <div
                                                    key={`${entry.skill}__${entry.level}`}
                                                    style={{ display: 'flex', alignItems: 'center', gap: 12 }}
                                                >
                                                    {/* Level badge */}
                                                    <CefrBadge
                                                        level={entry.level}
                                                        size="md"
                                                        showCambridgeLabel={settings.showCambridgeLabels}
                                                        style={{ minWidth: 36 }}
                                                    />

                                                    {/* Skill label */}
                                                    <span
                                                        style={{
                                                            fontSize: 13,
                                                            color: 'var(--text-muted)',
                                                            minWidth: 140,
                                                        }}
                                                    >
                                                        {skillLabel}
                                                    </span>

                                                    {/* Progress bar */}
                                                    <div
                                                        style={{
                                                            flex: 1,
                                                            height: 8,
                                                            background: 'var(--bg-elevated)',
                                                            borderRadius: 4,
                                                            overflow: 'hidden',
                                                        }}
                                                    >
                                                        <div
                                                            style={{
                                                                width: `${Math.min(entry.avgScore, 100)}%`,
                                                                height: '100%',
                                                                background: CEFR_LEVEL_COLORS[entry.level],
                                                                borderRadius: 4,
                                                                opacity: entry.achieved ? 1 : 0.45,
                                                                transition: 'width 0.4s ease',
                                                            }}
                                                        />
                                                    </div>

                                                    {/* Score + status */}
                                                    <span
                                                        style={{
                                                            fontSize: 13,
                                                            fontWeight: 600,
                                                            minWidth: 44,
                                                            textAlign: 'right',
                                                            color: entry.achieved
                                                                ? textOnTheme(CEFR_LEVEL_COLORS[entry.level])
                                                                : 'var(--text-muted)',
                                                        }}
                                                    >
                                                        {entry.avgScore.toFixed(0)}%
                                                    </span>
                                                    <span
                                                        style={{
                                                            fontSize: 11,
                                                            fontWeight: 600,
                                                            padding: '2px 8px',
                                                            borderRadius: 10,
                                                            background: entry.achieved
                                                                ? `${CEFR_LEVEL_COLORS[entry.level]}22`
                                                                : 'var(--bg-elevated)',
                                                            color: entry.achieved
                                                                ? textOnTheme(CEFR_LEVEL_COLORS[entry.level])
                                                                : 'var(--text-muted)',
                                                            border: `1px solid ${entry.achieved ? textOnTheme(CEFR_LEVEL_COLORS[entry.level]) : 'var(--border)'}`,
                                                            minWidth: 72,
                                                            textAlign: 'center',
                                                        }}
                                                    >
                                                        {entry.achieved ? t('cefr.achieved') : t('cefr.developing')}
                                                    </span>
                                                    <span
                                                        style={{
                                                            fontSize: 11,
                                                            color: 'var(--text-muted)',
                                                            minWidth: 60,
                                                        }}
                                                    >
                                                        {t('cefr.n_assessments', { count: entry.count })}
                                                    </span>
                                                </div>
                                            );
                                        })}
                                    </div>
                                    <div
                                        style={{
                                            marginTop: 12,
                                            display: 'flex',
                                            justifyContent: 'flex-end',
                                            gap: 8,
                                            flexWrap: 'wrap',
                                        }}
                                    >
                                        <button
                                            className="btn btn-secondary btn-sm"
                                            onClick={() => navigate(progressPath('vocabulary'))}
                                            style={{ display: 'flex', alignItems: 'center', gap: 6 }}
                                        >
                                            <Languages size={14} />
                                            {t('vocabProfile.view_button')}
                                        </button>
                                        <button
                                            className="btn btn-secondary btn-sm"
                                            onClick={() => navigate('/flashcards')}
                                            style={{ display: 'flex', alignItems: 'center', gap: 6 }}
                                        >
                                            <Layers size={14} />
                                            {t('flashcards.view_button')}
                                        </button>
                                    </div>
                                </div>
                            )}

                            {/* Self-Assessment Comparison */}
                            {(() => {
                                const studentSAs = selfAssessments.filter((sa) => sa.studentId === student.id);
                                if (studentSAs.length === 0) return null;
                                return (
                                    <div className="card" style={{ marginBottom: 24 }}>
                                        <h3 style={{ marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
                                            <ClipboardCheck size={18} style={{ color: 'var(--accent-text)' }} />
                                            {t('selfAssess.comparison_title')}
                                        </h3>
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                                            {studentSAs.map((sa) => {
                                                const matchingHistory = history.find(
                                                    (h) => h.rubric.id === sa.rubricId
                                                );
                                                const rubricName =
                                                    rubrics.find((r) => r.id === sa.rubricId)?.name ?? sa.rubricId;
                                                const total = sa.ratings.length;
                                                const confidentCount = sa.ratings.filter((r) => r.confident).length;
                                                const confidentPct = total > 0 ? (confidentCount / total) * 100 : 0;
                                                const rubricThreshold =
                                                    matchingHistory?.rubric?.cefrAchieveThreshold ?? 70;
                                                const teacherAchieved = matchingHistory
                                                    ? matchingHistory.score >= rubricThreshold
                                                    : null;
                                                const studentConfident = confidentPct >= rubricThreshold;

                                                // Mismatch detection
                                                const mismatch =
                                                    teacherAchieved !== null && teacherAchieved !== studentConfident;
                                                const overestimate = !teacherAchieved && studentConfident;

                                                return (
                                                    <div
                                                        key={sa.id}
                                                        style={{
                                                            padding: '14px 16px',
                                                            borderRadius: 10,
                                                            border: `1px solid ${mismatch ? 'var(--border)' : 'var(--border)'}`,
                                                            background: 'var(--bg-elevated)',
                                                        }}
                                                    >
                                                        <div
                                                            style={{
                                                                display: 'flex',
                                                                justifyContent: 'space-between',
                                                                alignItems: 'flex-start',
                                                                gap: 12,
                                                                flexWrap: 'wrap',
                                                            }}
                                                        >
                                                            <div>
                                                                <div
                                                                    style={{
                                                                        fontWeight: 600,
                                                                        fontSize: '0.95rem',
                                                                        marginBottom: 4,
                                                                    }}
                                                                >
                                                                    {rubricName}
                                                                </div>
                                                                <div
                                                                    style={{ fontSize: 12, color: 'var(--text-muted)' }}
                                                                >
                                                                    {t('selfAssess.submitted_on')}{' '}
                                                                    {formatDate(sa.submittedAt)}
                                                                </div>
                                                            </div>
                                                            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                                                                {/* Student self-score */}
                                                                <div style={{ textAlign: 'center' }}>
                                                                    <div
                                                                        style={{
                                                                            fontSize: 11,
                                                                            color: 'var(--text-muted)',
                                                                            marginBottom: 3,
                                                                        }}
                                                                    >
                                                                        {t('selfAssess.student_view')}
                                                                    </div>
                                                                    <span
                                                                        style={{
                                                                            fontSize: 12,
                                                                            fontWeight: 600,
                                                                            padding: '3px 10px',
                                                                            borderRadius: 10,
                                                                            background: studentConfident
                                                                                ? '#22c55e22'
                                                                                : 'var(--bg-elevated)',
                                                                            color: studentConfident
                                                                                ? '#22c55e'
                                                                                : 'var(--text-muted)',
                                                                            border: `1px solid ${studentConfident ? '#22c55e' : 'var(--border)'}`,
                                                                        }}
                                                                    >
                                                                        {confidentCount}/{total}{' '}
                                                                        {t('selfAssess.confident_short')}
                                                                    </span>
                                                                </div>
                                                                {/* Teacher score */}
                                                                {matchingHistory && (
                                                                    <div style={{ textAlign: 'center' }}>
                                                                        <div
                                                                            style={{
                                                                                fontSize: 11,
                                                                                color: 'var(--text-muted)',
                                                                                marginBottom: 3,
                                                                            }}
                                                                        >
                                                                            {t('selfAssess.teacher_view')}
                                                                        </div>
                                                                        <span
                                                                            style={{
                                                                                fontSize: 12,
                                                                                fontWeight: 600,
                                                                                padding: '3px 10px',
                                                                                borderRadius: 10,
                                                                                background:
                                                                                    matchingHistory.summary.gradeColor +
                                                                                    '22',
                                                                                color: matchingHistory.summary
                                                                                    .gradeColor,
                                                                                border: `1px solid ${matchingHistory.summary.gradeColor}`,
                                                                            }}
                                                                        >
                                                                            {matchingHistory.score.toFixed(0)}%
                                                                        </span>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        </div>

                                                        {/* Mismatch flag */}
                                                        {mismatch && (
                                                            <div
                                                                style={{
                                                                    marginTop: 12,
                                                                    display: 'flex',
                                                                    alignItems: 'center',
                                                                    gap: 8,
                                                                    padding: '8px 12px',
                                                                    borderRadius: 8,
                                                                    background: overestimate
                                                                        ? '#f9731622'
                                                                        : '#3b82f622',
                                                                    color: overestimate ? '#f97316' : '#3b82f6',
                                                                    fontSize: 13,
                                                                }}
                                                            >
                                                                <AlertTriangle size={14} />
                                                                {overestimate
                                                                    ? t('selfAssess.mismatch_overestimate')
                                                                    : t('selfAssess.mismatch_underestimate')}
                                                            </div>
                                                        )}

                                                        {/* Student reflection */}
                                                        {sa.reflection && (
                                                            <div
                                                                style={{
                                                                    marginTop: 12,
                                                                    padding: '8px 12px',
                                                                    borderRadius: 8,
                                                                    background: 'var(--bg-card)',
                                                                    border: '1px solid var(--border)',
                                                                    fontSize: 13,
                                                                    color: 'var(--text-muted)',
                                                                    fontStyle: 'italic',
                                                                }}
                                                            >
                                                                &ldquo;{sa.reflection}&rdquo;
                                                            </div>
                                                        )}

                                                        {/* Navigate to self-assess page */}
                                                        <div style={{ marginTop: 10 }}>
                                                            <button
                                                                className="btn btn-ghost btn-sm"
                                                                style={{ fontSize: 12 }}
                                                                onClick={() =>
                                                                    navigate(
                                                                        selfAssessPath(
                                                                            sa.rubricId,
                                                                            student.id,
                                                                            herePath
                                                                        )
                                                                    )
                                                                }
                                                            >
                                                                <Link size={12} /> {t('selfAssess.view_full')}
                                                            </button>
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                );
                            })()}

                            {history.length > 0 && (
                                <div className="card">
                                    <h3 style={{ marginBottom: 14 }}>{t('studentProfile.history_title')}</h3>
                                    <table className="data-table">
                                        <thead>
                                            <tr>
                                                <th>{t('studentProfile.col_date')}</th>
                                                <th>{t('studentProfile.col_rubric')}</th>
                                                <th>{t('studentProfile.col_score')}</th>
                                                <th>{t('studentProfile.col_grade')}</th>
                                                <th>{t('studentProfile.col_comment')}</th>
                                                <th>{t('studentProfile.col_action')}</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {[...history].reverse().map((h) => (
                                                <tr key={h.sr.id}>
                                                    <td style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                                                        {h.dateStr}
                                                    </td>
                                                    <td>
                                                        <span style={{ fontWeight: 500 }}>{h.rubric.name}</span>
                                                        {rubricSelfAssessment(h.sr, h.rubric).hasAny && (
                                                            <details style={{ marginTop: 4 }}>
                                                                <summary className="text-xs text-muted">
                                                                    {t('gradeStudent.self_assessment_title')}
                                                                </summary>
                                                                <RubricSelfAssessmentSummary
                                                                    sr={h.sr}
                                                                    rubric={h.rubric}
                                                                />
                                                            </details>
                                                        )}
                                                    </td>
                                                    <td>
                                                        {percentFormat.format(h.score)}%{' '}
                                                        <span className="text-muted text-xs">
                                                            ({h.summary.rawScore}/{h.summary.maxRawScore})
                                                        </span>
                                                    </td>
                                                    <td>
                                                        <span
                                                            className="grade-chip"
                                                            style={{
                                                                background: h.summary.gradeColor + '22',
                                                                color: h.summary.gradeColor,
                                                                border: `1.5px solid ${h.summary.gradeColor}`,
                                                            }}
                                                        >
                                                            {h.summary.letterGrade}
                                                        </span>
                                                    </td>
                                                    <td
                                                        style={{
                                                            color: 'var(--text-muted)',
                                                            fontSize: '0.85rem',
                                                            maxWidth: 200,
                                                        }}
                                                        className="truncate"
                                                    >
                                                        {h.sr.overallComment || '—'}
                                                    </td>
                                                    <td>
                                                        <div className="no-print" style={{ display: 'flex', gap: 6 }}>
                                                            <button
                                                                className="btn btn-secondary btn-sm"
                                                                onClick={() => handleExport(h)}
                                                                disabled={exportingId === h.sr.id}
                                                            >
                                                                {exportingId === h.sr.id ? (
                                                                    <Loader size={14} className="spin" />
                                                                ) : (
                                                                    <Download size={14} />
                                                                )}{' '}
                                                                PDF
                                                            </button>
                                                            {(h.rubric.cefrTargetLevel ||
                                                                h.rubric.criteria?.some(
                                                                    (c) =>
                                                                        c.cefrDescriptors &&
                                                                        c.cefrDescriptors.length > 0
                                                                )) && (
                                                                <button
                                                                    className="btn btn-ghost btn-icon btn-sm"
                                                                    title={t('selfAssess.open_on_device')}
                                                                    aria-label={t('selfAssess.open_on_device')}
                                                                    onClick={() =>
                                                                        navigate(
                                                                            selfAssessPath(
                                                                                h.rubric.id,
                                                                                student.id,
                                                                                herePath
                                                                            )
                                                                        )
                                                                    }
                                                                >
                                                                    <ClipboardCheck size={14} />
                                                                </button>
                                                            )}
                                                            <button
                                                                className="btn btn-ghost btn-icon btn-sm"
                                                                onClick={() =>
                                                                    navigate(
                                                                        gradeStudentPath(
                                                                            h.rubric.id,
                                                                            student.id,
                                                                            herePath
                                                                        )
                                                                    )
                                                                }
                                                                title={t('tooltips.edit_grade')}
                                                                aria-label={t('tooltips.edit_grade')}
                                                            >
                                                                <FileText size={14} />
                                                            </button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}

                            {testHistory.length > 0 && (
                                <div className="card" style={{ marginTop: 24 }}>
                                    <h3 style={{ marginBottom: 14 }}>{t('statistics.test_results')}</h3>
                                    <table className="data-table">
                                        <thead>
                                            <tr>
                                                <th>{t('studentProfile.col_date')}</th>
                                                <th>{t('statistics.label_test')}</th>
                                                <th>{t('studentProfile.col_score')}</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {[...testHistory]
                                                .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
                                                .map((r) => (
                                                    <tr key={r.studentTest.id}>
                                                        <td style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                                                            {formatShortDate(r.date, i18n.language)}
                                                        </td>
                                                        <td style={{ fontWeight: 500 }}>{r.test.name}</td>
                                                        <td>
                                                            {percentFormat.format(r.percentage)}%{' '}
                                                            <span className="text-muted text-xs">
                                                                ({r.totalPoints}/{r.maxPoints})
                                                            </span>
                                                        </td>
                                                    </tr>
                                                ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </>
                    ))}

                {activeTab === 'overview' && <StudentWritingTrendsCard trends={writingTrends} />}
                {activeTab === 'overview' && id && (
                    <MarkSummaryCard
                        summary={summarizeMarks(marksForStudent(documentMarks, attachments, id))}
                        title={t('markSummary.studentTitle')}
                        intro={t('markSummary.studentIntro')}
                    />
                )}

                {/* Cross-Domain Mastery Profile (roadmap 24.3) — independent of rubric grade history above */}
                {activeTab === 'overview' && masteryProfile.length > 0 && (
                    <div className="card" style={{ marginTop: 24 }}>
                        <h3 style={{ marginBottom: 4 }}>{t('masteryProfile.title')}</h3>
                        <p className="text-muted text-sm" style={{ marginBottom: 6 }}>
                            {t('masteryProfile.intro')}
                        </p>
                        <p
                            className="text-muted"
                            style={{ fontSize: 11, marginBottom: 14 }}
                            title={t('masteryProfile.weights_tooltip', {
                                min: MIN_CALIBRATION_SAMPLES,
                                count: grammarWeights.sampleCount,
                                writing: Math.round(GRAMMAR_EVIDENCE_WEIGHTS.writing * 100),
                                test: Math.round(GRAMMAR_EVIDENCE_WEIGHTS.test * 100),
                                flashcards: Math.round(GRAMMAR_EVIDENCE_WEIGHTS.flashcards * 100),
                            })}
                        >
                            {t(
                                grammarWeights.source === 'calibrated'
                                    ? 'masteryProfile.weights_calibrated'
                                    : 'masteryProfile.weights_standard',
                                {
                                    count: grammarWeights.sampleCount,
                                    writing: Math.round(grammarWeights.weights.writing * 100),
                                    test: Math.round(grammarWeights.weights.test * 100),
                                    flashcards: Math.round(grammarWeights.weights.flashcards * 100),
                                }
                            )}
                        </p>
                        <div style={{ overflowX: 'auto' }}>
                            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                                <thead>
                                    <tr style={{ borderBottom: '1px solid var(--border)' }}>
                                        <th style={{ textAlign: 'left', padding: '6px 8px' }}>
                                            {t('masteryProfile.col_item')}
                                        </th>
                                        <th style={{ textAlign: 'left', padding: '6px 8px' }}>
                                            {t('masteryProfile.col_test')}
                                        </th>
                                        <th style={{ textAlign: 'left', padding: '6px 8px' }}>
                                            {t('masteryProfile.col_flashcards')}
                                        </th>
                                        <th style={{ textAlign: 'left', padding: '6px 8px' }}>
                                            {t('masteryProfile.col_writing')}
                                        </th>
                                        <th style={{ textAlign: 'left', padding: '6px 8px' }}>
                                            {t('masteryProfile.col_mastery')}
                                        </th>
                                        <th style={{ textAlign: 'left', padding: '6px 8px' }}>
                                            {t('masteryProfile.col_target')}
                                        </th>
                                        <th style={{ textAlign: 'left', padding: '6px 8px' }}>
                                            {t('masteryProfile.col_status')}
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {masteryProfile.map((entry) => {
                                        const row = entry.row;
                                        const breakdown = entry.breakdown;
                                        const blendParts = [
                                            breakdown.writingPct !== null
                                                ? `${t('masteryProfile.col_writing')} ${breakdown.writingPct.toFixed(0)}%`
                                                : null,
                                            breakdown.testPct !== null
                                                ? `${t('masteryProfile.col_test')} ${breakdown.testPct.toFixed(0)}%`
                                                : null,
                                            breakdown.flashcardPct !== null
                                                ? `${t('masteryProfile.col_flashcards')} ${breakdown.flashcardPct.toFixed(
                                                      0
                                                  )}%`
                                                : null,
                                        ].filter(Boolean);
                                        return (
                                            <tr key={row.itemId} style={{ borderBottom: '1px solid var(--border)' }}>
                                                <td style={{ padding: '6px 8px' }}>
                                                    <div style={{ fontWeight: 600 }}>
                                                        {lang === 'nl' ? row.labelNl : row.labelEn}
                                                    </div>
                                                    <div className="text-muted" style={{ fontSize: 11 }}>
                                                        {(lang === 'nl' ? row.categoryLabelNl : row.categoryLabelEn) +
                                                            ' · ' +
                                                            row.level}
                                                    </div>
                                                </td>
                                                <td style={{ padding: '6px 8px' }}>
                                                    {row.test
                                                        ? t('masteryProfile.test_summary', {
                                                              correct: row.test.correctAttempts,
                                                              attempts: row.test.attempts,
                                                              pct: row.test.accuracyPct.toFixed(0),
                                                          })
                                                        : t('masteryProfile.no_data')}
                                                    <PartSourcesNote sources={row.test?.partSources} />
                                                </td>
                                                <td style={{ padding: '6px 8px' }}>
                                                    {row.flashcards
                                                        ? t('masteryProfile.flashcards_summary', {
                                                              mastered: row.flashcards.masteredCount,
                                                              total: row.flashcards.cardCount,
                                                              due: row.flashcards.dueCount,
                                                          })
                                                        : t('masteryProfile.no_data')}
                                                </td>
                                                <td style={{ padding: '6px 8px' }}>
                                                    {row.writing
                                                        ? t('masteryProfile.writing_summary', {
                                                              pct: row.writing.avgPct.toFixed(0),
                                                              count: row.writing.instances,
                                                          })
                                                        : t('masteryProfile.no_data')}
                                                </td>
                                                <td
                                                    style={{ padding: '6px 8px', fontWeight: 600 }}
                                                    title={blendParts.join(' · ')}
                                                >
                                                    {entry.masteryPct !== null
                                                        ? `${entry.masteryPct.toFixed(0)}%`
                                                        : t('masteryProfile.no_data')}
                                                </td>
                                                <td style={{ padding: '6px 8px' }}>
                                                    {entry.targetPercentage !== undefined
                                                        ? `${entry.targetPercentage}%`
                                                        : t('masteryProfile.no_target')}
                                                </td>
                                                <td style={{ padding: '6px 8px' }}>
                                                    {/* 'no-data' uses the dim colour, which fails AA contrast when bold at
                                                        this size — keep it muted and regular weight like the dashes. */}
                                                    {entry.status === 'no-data' ? (
                                                        <span className="text-muted">
                                                            {t(progressStatusLabelKey(entry.status))}
                                                        </span>
                                                    ) : entry.status ? (
                                                        <span
                                                            style={{
                                                                fontWeight: 700,
                                                                color: PROGRESS_STATUS_COLOR[entry.status],
                                                            }}
                                                        >
                                                            {t(progressStatusLabelKey(entry.status))}
                                                        </span>
                                                    ) : (
                                                        <span className="text-muted">—</span>
                                                    )}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}

                {activeTab === 'overview' &&
                    (() => {
                        const studentSessions = speakingSessions.filter((s) => s.studentId === student.id);
                        return (
                            <div className="card" style={{ marginTop: 24 }}>
                                <div
                                    style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'space-between',
                                        marginBottom: 16,
                                    }}
                                >
                                    <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                                        <Mic size={16} style={{ color: 'var(--accent-text)' }} />{' '}
                                        {t('speaking.sessions_history')}
                                    </h3>
                                    <button
                                        className="btn btn-secondary btn-sm no-print"
                                        onClick={() => {
                                            if (speakingRubrics.length === 1) {
                                                navigate(speakingPath(speakingRubrics[0].id, student.id, herePath));
                                            } else {
                                                setShowSpeakingPicker((o) => !o);
                                            }
                                        }}
                                    >
                                        <Mic size={13} /> {t('speaking.new_session')}
                                    </button>
                                </div>
                                {studentSessions.length === 0 && (
                                    <div
                                        style={{
                                            textAlign: 'center',
                                            padding: '24px 16px',
                                            color: 'var(--text-muted)',
                                            fontSize: '0.88rem',
                                        }}
                                    >
                                        <Mic
                                            size={28}
                                            style={{
                                                opacity: 0.3,
                                                marginBottom: 8,
                                                display: 'block',
                                                margin: '0 auto 8px',
                                            }}
                                        />
                                        {t('speaking.empty_state_no_sessions')}
                                    </div>
                                )}
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                                    {studentSessions
                                        .slice()
                                        .reverse()
                                        .map((session) => {
                                            const rubric =
                                                rubrics.find((r) => r.id === session.rubricId) ??
                                                session.rubricSnapshot;
                                            const scale =
                                                gradeScales.find(
                                                    (g) =>
                                                        g.id === (rubric?.gradeScaleId ?? settings.defaultGradeScaleId)
                                                ) ?? gradeScales[0];
                                            const summary = rubric
                                                ? calcGradeSummary(
                                                      {
                                                          id: session.id,
                                                          rubricId: session.rubricId,
                                                          studentId: session.studentId,
                                                          entries: session.entries,
                                                          overallComment: session.overallComment,
                                                          isPeerReview: false,
                                                      },
                                                      rubric.criteria,
                                                      scale,
                                                      rubric
                                                  )
                                                : null;
                                            return (
                                                <div
                                                    key={session.id}
                                                    style={{
                                                        background: 'var(--bg-elevated)',
                                                        borderRadius: 10,
                                                        padding: 16,
                                                        border: '1px solid var(--border)',
                                                    }}
                                                >
                                                    <div
                                                        style={{
                                                            display: 'flex',
                                                            justifyContent: 'space-between',
                                                            alignItems: 'baseline',
                                                            marginBottom: 8,
                                                        }}
                                                    >
                                                        <div style={{ fontWeight: 600 }}>
                                                            {rubric?.name ?? session.rubricId}
                                                        </div>
                                                        <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                                            {formatDate(session.gradedAt)}
                                                        </div>
                                                    </div>
                                                    <div
                                                        style={{
                                                            display: 'flex',
                                                            gap: 20,
                                                            flexWrap: 'wrap',
                                                            marginBottom: 8,
                                                        }}
                                                    >
                                                        {summary && (
                                                            <>
                                                                <span
                                                                    style={{
                                                                        fontWeight: 700,
                                                                        color: summary.gradeColor,
                                                                    }}
                                                                >
                                                                    {summary.letterGrade}
                                                                </span>
                                                                <span
                                                                    style={{
                                                                        color: 'var(--text-muted)',
                                                                        fontSize: '0.85rem',
                                                                    }}
                                                                >
                                                                    {percentFormat.format(summary.modifiedPercentage)}%
                                                                </span>
                                                            </>
                                                        )}
                                                        <span
                                                            style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}
                                                        >
                                                            {t('speaking.elapsed_time', {
                                                                elapsed: session.elapsedSeconds,
                                                                duration: session.durationSeconds,
                                                            })}
                                                        </span>
                                                    </div>
                                                    {session.pronunciationMarks.length > 0 && (
                                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                                                            {session.pronunciationMarks.map((mark, idx) => (
                                                                <span
                                                                    key={idx}
                                                                    style={{
                                                                        fontSize: '0.75rem',
                                                                        padding: '2px 8px',
                                                                        background: 'var(--bg)',
                                                                        borderRadius: 4,
                                                                        border: '1px solid var(--border)',
                                                                        color: 'var(--text-muted)',
                                                                    }}
                                                                >
                                                                    {t(`speaking.error_types.${mark.errorType}`)}
                                                                </span>
                                                            ))}
                                                        </div>
                                                    )}
                                                    <div style={{ marginTop: 8 }}>
                                                        <button
                                                            className="btn btn-ghost btn-sm"
                                                            onClick={() =>
                                                                navigate(
                                                                    speakingPath(
                                                                        session.rubricId,
                                                                        session.studentId,
                                                                        herePath
                                                                    )
                                                                )
                                                            }
                                                        >
                                                            {t('selfAssess.view_full')}
                                                        </button>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                </div>
                            </div>
                        );
                    })()}
            </div>
        </>
    );
}
