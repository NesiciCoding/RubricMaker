import React, { useCallback, useEffect, useMemo, useRef, useState, lazy, Suspense } from 'react';
import { useTabParam } from '../hooks/useTabParam';
import { Link, useParams } from 'react-router-dom';
import {
    BookOpen,
    Copy,
    Check,
    TrendingUp,
    MessageSquare,
    Star,
    ClipboardCheck,
    FileText,
    ListChecks,
    Clock,
    AlertTriangle,
    ExternalLink,
    Loader2,
    Send,
    Mail,
    Layers,
    UserCheck,
    PenSquare,
    Home,
    Sun,
    Moon,
    GraduationCap,
    Lock,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Avatar from '../components/ui/Avatar';
import LanguageSelect from '../components/ui/LanguageSelect';
import PassageReadAloud from '../components/Tests/PassageReadAloud';
import PageTour from '../components/Tour/PageTour';
import { STATUS } from 'react-joyride';
import type { EventData } from 'react-joyride';
import { useStoreActions, useStoreSelector } from '../context/useStore';
import { calcGradeSummary, criterionPercentage, effectiveRangeBounds } from '../utils/gradeCalc';
// Charts pull in recharts (~297KB) — lazy-loaded so the student-facing portal's initial
// route chunk stays lean; they render only when their (below-the-fold) sections do.
const CefrProgressChart = lazy(() => import('../components/Statistics/CefrProgressChart'));
const CriterionRadarChart = lazy(() => import('../components/Statistics/CriterionRadarChart'));
const PortalGradeHistoryChart = lazy(() => import('../components/Statistics/PortalGradeHistoryChart'));
import type { CriterionRadarDataPoint } from '../components/Statistics/CriterionRadarChart';
import { getGrammarItemById } from '../data/grammarStandards';
import { getCefrStudentOverview, aggregateCefrProgress } from '../utils/cefrStudentAggregator';
import { formatShortDate } from '../utils/dateInput';
import { isNewsFlashVisibleToStudent } from '../utils/newsFlashVisibility';
import {
    getLearningPathRecommendations,
    buildCohortAverages,
    getCriterionInterventionFlags,
    getCefrSkillInterventionFlags,
    getGrammarRecommendations,
} from '../utils/learningPathAggregator';
import {
    DEFAULT_MODERATION_THRESHOLD_PERCENT,
    getModerationQueue,
    isStudentPeerReview,
} from '../utils/coGradingModerationQueue';
import { getStudentPortalTutorialSteps } from '../data/StudentPortalTutorialSteps';
import RubricSelfAssessPanel from '../components/Students/RubricSelfAssessPanel';
import { encodeEssayAssignment, encodeTestAssignment } from '../utils/shareCode';
import { loadSupabaseConfig } from '../services/database';
import type { TFunction } from 'i18next';
import { groupMessageThreads, MessageThread } from '../utils/messageThreads';
import { computeDeckInsights } from '../utils/flashcardInsights';
import { searchPortal } from '../utils/portalSearch';
import { liveStudentRubrics } from '../utils/liveStudentRubrics';
import PortalSearchBar from '../components/Students/PortalSearchBar';
import NewsFlashTimeline from '../components/Students/NewsFlashTimeline';
import MarkedEssaysLink from '../components/Students/MarkedEssaysLink';
import { InlineSkeleton, ChartSkeleton } from '../components/ui/Skeleton';
import StudentDecksSection from '../components/Students/StudentDecksSection';
import { PortalCriterionFeedback } from '../components/Students/PortalCriterionFeedback';
import { nanoid } from '../utils/nanoid';
import { buildReviewDeck } from '../utils/questionsToDeck';
import { autoScoreResponse } from '../utils/testCalc';
import type {
    EssayAssignment,
    StudentEssayAssignmentSummary,
    StudentTestAssignmentSummary,
    StudentUpcomingAssignment,
    TestAssignmentPayload,
    ScoreEntry,
    RubricCriterion,
    Message,
    MessageContextType,
    FlashcardAssignment,
    NewsFlash,
    NewsFlashRead,
    InterventionFlag,
    GradeScale,
} from '../types';
import { isLocalMode } from '../store/storage';
import { useToast } from '../hooks/useToast';
import { useDbStatus } from '../hooks/useDbStatus';
import PortalLiveWritingJoin from '../components/Students/PortalLiveWritingJoin';
import { EmptyState } from '../components/ui/EmptyState';
import { usePortalPeerReviews } from '../hooks/usePortalPeerReviews';
import { PortalPeerReviewsToWrite } from '../components/Students/PortalPeerReviewsToWrite';
import { portalTaskPath } from '../utils/portalReturn';

// Sections scroll to just below the sticky tab bar, whose height grows when the tabs wrap on phones.
const SECTION_SCROLL_MARGIN = 'calc(var(--portal-nav-h, 62px) + 8px)';
// How many times, 10 s apart, a just-opened assignment missing from every list is asked for again.
const OPENING_RETRIES = 6;

function scrollToSection(id: string) {
    // The global reduced-motion CSS only affects `auto` scrolling — an explicit
    // 'smooth' would still animate, so mirror the media query here (F15).
    // Guarded like usePageTour: matchMedia is absent in some render/test environments.
    const reduceMotion =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById(id)?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
}

function criterionPct(
    h: { sr: { entries: ScoreEntry[] }; rubric: { criteria: RubricCriterion[] } },
    criterionId: string
): number {
    const entry = h.sr.entries.find((e) => e.criterionId === criterionId);
    const criterion = h.rubric.criteria.find((c) => c.id === criterionId);
    /* v8 ignore next -- called only with criteria from the same rubric, so this can never miss */
    if (!criterion) return 0;
    return criterionPercentage(entry, criterion);
}

/** Averages criterion scores by (trimmed, case-insensitive) title across a set of graded rubrics. */
function buildTitleAveragedRadarData(
    rows: { sr: { entries: ScoreEntry[] }; rubric: { criteria: RubricCriterion[] } }[]
): CriterionRadarDataPoint[] {
    const byTitle = new Map<string, { display: string; scores: number[] }>();
    for (const h of rows) {
        for (const c of h.rubric.criteria) {
            const key = c.title.trim().toLowerCase();
            if (!byTitle.has(key)) byTitle.set(key, { display: c.title, scores: [] });
            byTitle.get(key)!.scores.push(criterionPct(h, c.id));
        }
    }
    return Array.from(byTitle.values()).map(({ display, scores }) => ({
        name: display,
        avg: parseFloat((scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1)),
    }));
}

const PORTAL_TABS = ['home', 'assignments', 'feedback', 'progress'] as const;
type PortalTab = (typeof PORTAL_TABS)[number];

/** Which portal tab each scroll section belongs to (Phase 41.1). */
const SECTION_TAB: Record<string, PortalTab> = {
    'portal-section-top': 'home',
    'portal-section-live': 'assignments',
    'portal-section-news-flashes': 'home',
    'portal-section-moderation': 'home',
    'portal-section-work': 'assignments',
    'portal-section-flashcards': 'assignments',
    'portal-section-peer-reviews-to-write': 'assignments',
    'portal-section-my-decks': 'assignments',
    'portal-section-messages': 'feedback',
    'portal-section-peer-reviews': 'feedback',
    'portal-section-feedback': 'feedback',
    'portal-section-grades': 'feedback',
    'portal-section-cefr': 'progress',
    'portal-section-progress': 'progress',
    'portal-section-learning-path': 'progress',
};

export default function StudentPortalPage() {
    const { studentId } = useParams<{ studentId: string }>();
    const {
        students: allStudents,
        classes,
        studentRubrics: allStudentRubrics,
        rubrics,
        gradeScales,
        peerReviews,
        selfAssessments,
        analysisResults,
        tests,
        studentTests,
        essayAssignments,
        newsFlashes,
        newsFlashReads,
        flashcardAssignments,
        flashcardDecks,
        flashcardReviews,
        settings,
    } = useStoreSelector((s) => ({
        students: s.students,
        classes: s.classes,
        studentRubrics: s.studentRubrics,
        rubrics: s.rubrics,
        gradeScales: s.gradeScales,
        peerReviews: s.peerReviews,
        selfAssessments: s.selfAssessments,
        analysisResults: s.analysisResults,
        tests: s.tests,
        studentTests: s.studentTests,
        essayAssignments: s.essayAssignments,
        newsFlashes: s.newsFlashes,
        newsFlashReads: s.newsFlashReads,
        flashcardAssignments: s.flashcardAssignments,
        flashcardDecks: s.flashcardDecks,
        flashcardReviews: s.flashcardReviews,
        settings: s.settings,
    }));
    // The roster domain hooks filtered soft-deleted rows; keep that behavior here. Rubrics aren't
    // required to be live: a student's portal may only hold the grade's rubric snapshot.
    const students = useMemo(() => allStudents.filter((s) => !s.archivedAt), [allStudents]);
    const studentRubrics = useMemo(
        () => liveStudentRubrics(allStudentRubrics, students),
        [allStudentRubrics, students]
    );
    // Feedback-only grades stay readable as feedback but must not leak into any score-derived view.
    const scoredStudentRubrics = useMemo(() => studentRubrics.filter((sr) => !sr.feedbackOnly), [studentRubrics]);
    // Archived materials keep their results but leave the portal's to-do list.
    const archivedTestIds = useMemo(
        () => new Set(tests.filter((test) => !!test.archivedAt).map((test) => test.id)),
        [tests]
    );
    const archivedEssayKeys = useMemo(
        () => new Set((essayAssignments ?? []).filter((a) => !!a.archivedAt).map((a) => a.teacherKey)),
        [essayAssignments]
    );
    const {
        saveRubricSelfAssessment,
        fetchMyTestAssignments,
        fetchAssignedTestContent,
        fetchMyReadAloudAccommodation,
        fetchMyTimeAccommodation,
        fetchMyEssayAssignments,
        fetchMyUpcomingAssignments,
        fetchMyMessages,
        sendMessageAsStudent,
        markMessagesReadByStudent,
        fetchMyNewsFlashes,
        markNewsFlashRead,
        markNewsFlashReadAsStudent,
        fetchMyFlashcardAssignments,
        updateSettings,
        addFlashcardDeck,
        saveFlashcardDeckAsStudent,
    } = useStoreActions();

    const { t, i18n } = useTranslation();
    const { showToast } = useToast();
    const dbStatus = useDbStatus();
    const classmateReviews = usePortalPeerReviews(
        studentId,
        dbStatus.isConnected && !isLocalMode() && settings.userRole === 'student'
    );
    // Grammar items only carry Dutch and English labels (labelNl / labelEn); other languages show English.
    const lang = i18n.language.startsWith('nl') ? 'nl' : 'en';
    const [linkCopied, setLinkCopied] = useState(false);
    const [portalQuery, setPortalQuery] = useState('');
    const [openSelfAssessId, setOpenSelfAssessId] = useState<string | null>(null);
    const [activeTab, setActiveTab] = useTabParam(PORTAL_TABS, 'home');
    const [navEl, setNavEl] = useState<HTMLElement | null>(null);
    const [navHeight, setNavHeight] = useState<number | null>(null);
    useEffect(() => {
        if (!navEl) return;
        const measure = () => setNavHeight(navEl.offsetHeight || null);
        measure();
        const Observer = (globalThis as { ResizeObserver?: new (callback: () => void) => ResizeObserver })
            .ResizeObserver;
        if (!Observer) return;
        const observer = new Observer(measure);
        observer.observe(navEl);
        return () => observer.disconnect();
    }, [navEl]);
    const isTab = (tab: PortalTab) => activeTab === tab;
    // Switch to the tab that owns a section, then scroll it into view (used by search).
    const goToSection = (sectionId: string) => {
        const tab = SECTION_TAB[sectionId];
        /* v8 ignore next -- every caller (portal search, news-flash scroll links) passes a registered section id */
        if (tab) setActiveTab(tab);
        requestAnimationFrame(() => scrollToSection(sectionId));
    };

    // Roving tabindex targets for the ARIA tablist below (index-aligned with PORTAL_TABS).
    const tabButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);
    // The four sections swap in place with no page navigation, so a screen-reader user gets no
    // cue a "page" changed unless we announce it (live region) alongside the tab/tabpanel ARIA wiring.
    const [tabAnnouncement, setTabAnnouncement] = useState('');
    const hasAnnouncedOnce = useRef(false);
    useEffect(() => {
        if (!hasAnnouncedOnce.current) {
            hasAnnouncedOnce.current = true;
            return;
        }
        const tabLabel = {
            home: t('studentPortal.tab_home'),
            assignments: t('studentPortal.tab_assignments'),
            feedback: t('studentPortal.tab_feedback'),
            progress: t('studentPortal.tab_progress'),
        }[activeTab];
        setTabAnnouncement(t('studentPortal.tab_panel_announcement', { tab: tabLabel }));
    }, [activeTab, t]);

    const [essayRows, setEssayRows] = useState<StudentEssayAssignmentSummary[]>([]);
    const [essayLoadError, setEssayLoadError] = useState<string | null>(null);
    const [testRows, setTestRows] = useState<StudentTestAssignmentSummary[]>([]);
    const [testLoadError, setTestLoadError] = useState<string | null>(null);
    const [upcomingRows, setUpcomingRows] = useState<StudentUpcomingAssignment[]>([]);
    const [upcomingLoading, setUpcomingLoading] = useState(true);
    const [openingTestKey, setOpeningTestKey] = useState<string | null>(null);
    const [testOpenErrorKey, setTestOpenErrorKey] = useState<string | null>(null);
    const [radarRubricId, setRadarRubricId] = useState<string>('combined');
    const [messageRows, setMessageRows] = useState<Message[]>([]);
    const [flashcardRows, setFlashcardRows] = useState<FlashcardAssignment[]>([]);
    const [newsFlashRows, setNewsFlashRows] = useState<NewsFlash[]>([]);
    // Per-section settle flags: a section shows rows skeletons until its fetch resolves, so an
    // empty state can't flash before the data has had a chance to arrive.
    const [essayLoading, setEssayLoading] = useState(true);
    const [testLoading, setTestLoading] = useState(true);
    const [messageLoading, setMessageLoading] = useState(true);
    const [flashcardLoading, setFlashcardLoading] = useState(true);
    const [newsFlashLoading, setNewsFlashLoading] = useState(true);

    // Bumped by every refresh after an assignment opens; a load that started before the latest
    // refresh may answer after it with lists from before the opening, so its answer is dropped.
    const refreshGenerationRef = useRef(0);

    useEffect(() => {
        const generation = refreshGenerationRef.current;
        const isCurrent = () => generation === refreshGenerationRef.current;
        fetchMyEssayAssignments()
            .then((rows) => {
                if (isCurrent()) setEssayRows(rows);
            })
            .catch((err: unknown) => {
                if (isCurrent()) setEssayLoadError(err instanceof Error ? err.message : 'Failed to load essays');
            })
            .finally(() => setEssayLoading(false));
        fetchMyTestAssignments()
            .then((rows) => {
                if (isCurrent()) setTestRows(rows);
            })
            .catch((err: unknown) => {
                if (isCurrent()) setTestLoadError(err instanceof Error ? err.message : 'Failed to load tests');
            })
            .finally(() => setTestLoading(false));
        fetchMyUpcomingAssignments()
            .then(setUpcomingRows)
            .catch(() => {
                /* the upcoming list needs a live Supabase session; without one it is simply empty */
            })
            .finally(() => setUpcomingLoading(false));
        fetchMyMessages()
            .then((rows) => {
                setMessageRows(rows);
                const unread = rows.filter((m) => m.sender === 'teacher' && !m.readByStudent).map((m) => m.id);
                if (unread.length > 0) markMessagesReadByStudent(unread);
            })
            .catch(() => {
                /* messaging requires a live Supabase session; silently unavailable otherwise */
            })
            .finally(() => setMessageLoading(false));
        fetchMyFlashcardAssignments()
            .then(setFlashcardRows)
            .catch(() => {
                /* local mode: app state (below) already has the assignments */
            })
            .finally(() => setFlashcardLoading(false));
        fetchMyNewsFlashes()
            .then(setNewsFlashRows)
            .catch(() => {
                /* local mode: app state (below) already has the flashes */
            })
            .finally(() => setNewsFlashLoading(false));
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    // Fetches the three lists again after an assignment opens. The three requests reach the server
    // at slightly different moments, so one that opened in between can be missing from all of them;
    // those are asked for again a few times until they show up in one of the lists.
    const openingRetryRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    // Keys that opened but have not shown up in any list yet, each with the retries it has left.
    // Only the latest refresh applies its answer and retries; an older one still in flight may hold
    // lists from before a newer opening, so it is dropped rather than allowed to clear that key.
    const pendingOpenedRef = useRef<Map<string, number>>(new Map());
    const unmountedRef = useRef(false);
    useEffect(() => {
        unmountedRef.current = false;
        return () => {
            unmountedRef.current = true;
            clearTimeout(openingRetryRef.current);
        };
    }, []);
    const refreshOpenedWork = useCallback(
        (openedKeys: string[]) => {
            const pending = pendingOpenedRef.current;
            for (const key of openedKeys) if (!pending.has(key)) pending.set(key, OPENING_RETRIES);
            const generation = ++refreshGenerationRef.current;
            const fetchLists = () => {
                void Promise.all([
                    fetchMyEssayAssignments().catch(() => null),
                    fetchMyTestAssignments().catch(() => null),
                    fetchMyUpcomingAssignments().catch(() => null),
                ]).then(([essays, tests, upcoming]) => {
                    if (unmountedRef.current || generation !== refreshGenerationRef.current) return;
                    if (essays) {
                        setEssayRows(essays);
                        setEssayLoadError(null);
                        setEssayLoading(false);
                    }
                    if (tests) {
                        setTestRows(tests);
                        setTestLoadError(null);
                        setTestLoading(false);
                    }
                    if (upcoming) setUpcomingRows(upcoming);
                    for (const row of [...(essays ?? []), ...(tests ?? []), ...(upcoming ?? [])])
                        pending.delete(row.teacherKey);
                    for (const [key, left] of pending) {
                        if (left <= 0) pending.delete(key);
                        else pending.set(key, left - 1);
                    }
                    if (pending.size === 0) return;
                    openingRetryRef.current = setTimeout(fetchLists, 10_000);
                });
            };
            clearTimeout(openingRetryRef.current);
            fetchLists();
        },
        // The fetchers are stable store actions.
        // eslint-disable-next-line react-hooks/exhaustive-deps
        []
    );

    // When the next upcoming assignment opens, fetch the lists again so it moves from "Upcoming" to
    // the to-do list without a reload. Already past (the server's clock is behind this device's):
    // try again in a little while rather than in a tight loop.
    useEffect(() => {
        if (upcomingRows.length === 0) return;
        const next = Math.min(...upcomingRows.map((row) => new Date(row.opensAt).getTime()));
        const untilOpen = next - Date.now();
        const wait = Math.min(untilOpen > 0 ? untilOpen + 2000 : 10_000, 2 ** 31 - 1);
        const timer = setTimeout(() => {
            const now = Date.now();
            refreshOpenedWork(
                upcomingRows.filter((row) => new Date(row.opensAt).getTime() <= now).map((row) => row.teacherKey)
            );
        }, wait);
        return () => clearTimeout(timer);
    }, [upcomingRows, refreshOpenedWork]);

    const tourKey = `rm_portal_tour_seen_${studentId}`;
    const isTeacherPreview = settings.userRole !== 'student';
    const tourActions = useMemo(
        () => ({
            'portal-assignments': () => setActiveTab('assignments'),
            'portal-feedback': () => setActiveTab('feedback'),
            'portal-progress': () => setActiveTab('progress'),
        }),
        [setActiveTab]
    );
    const [tourRun, setTourRun] = useState(() => {
        if (isTeacherPreview) return false;
        try {
            return localStorage.getItem(tourKey) !== 'true';
        } catch {
            return true;
        }
    });
    const tourSteps = useMemo(() => getStudentPortalTutorialSteps(t, tourActions), [t, tourActions]);

    const startTour = () => {
        setActiveTab('home');
        setTourRun(true);
    };

    const handleTourCallback = (data: EventData) => {
        if (data.status === STATUS.FINISHED || data.status === STATUS.SKIPPED) {
            try {
                localStorage.setItem(tourKey, 'true');
            } catch {
                // Storage can be unavailable in private windows; the tour still closes.
            }
            setActiveTab('home');
            setTourRun(false);
        }
    };

    const student = students.find((s) => s.id === studentId);
    const cls = classes.find((c) => c.id === student?.classId);

    // Settings → Student portal: when a test or essay is linked to other classes and not to this
    // student's own class, it is out of scope for their portal. Material no class claims stays visible.
    const portalScopeOn = settings.portalScopeAssignmentsToClass !== false;
    const scopeExcludedTestIds = new Set<string>();
    const scopeExcludedEssayKeys = new Set<string>();
    if (portalScopeOn && student) {
        const ownTestIds = new Set(cls?.testIds ?? []);
        const ownEssayKeys = new Set(cls?.essayKeys ?? []);
        for (const c of classes) {
            if (c.id === student.classId) continue;
            for (const id of c.testIds ?? []) if (!ownTestIds.has(id)) scopeExcludedTestIds.add(id);
            for (const key of c.essayKeys ?? []) if (!ownEssayKeys.has(key)) scopeExcludedEssayKeys.add(key);
        }
    }

    // A bare letter means little to a student; name the band it stands for on its scale.
    function letterGradeExplanation(letter: string, scale: GradeScale | undefined): string {
        const range = scale?.ranges.find((r) => r.label === letter);
        if (!scale || !range) return letter;
        const bounds = effectiveRangeBounds(range, scale);
        return t('studentPortal.letter_grade_range', {
            grade: letter,
            min: bounds.min,
            max: bounds.maxExclusive ? `<${bounds.max}` : bounds.max,
            scale: scale.name,
        });
    }

    const history = useMemo(() => {
        if (!student) return [];
        const srs = studentRubrics.filter(
            (sr) => sr.studentId === student.id && sr.gradedAt && !sr.isPeerReview && !sr.notHandedIn
        );
        return [...srs]
            .sort((a, b) => new Date(a.gradedAt!).getTime() - new Date(b.gradedAt!).getTime())
            .map((sr) => {
                const liveR = rubrics.find((r) => r.id === sr.rubricId);
                const rubric = sr.rubricSnapshot ?? liveR;
                if (!rubric) return null;
                /* v8 ignore start -- rubric.gradeScaleId is required, so the ?? default can never fire */
                const scale =
                    gradeScales.find((g) => g.id === (rubric.gradeScaleId ?? settings.defaultGradeScaleId)) ??
                    gradeScales[0];
                /* v8 ignore stop */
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
            sr: (typeof studentRubrics)[0];
            rubric: (typeof rubrics)[0];
            scale: (typeof gradeScales)[0];
            summary: ReturnType<typeof calcGradeSummary>;
            dateStr: string;
            score: number;
        }[];
    }, [student, studentRubrics, rubrics, gradeScales, settings, i18n.language]);

    const scoredHistory = useMemo(() => history.filter((h) => !h.sr.feedbackOnly), [history]);

    const cefrProgress = useMemo(() => {
        if (!student) return [];
        return aggregateCefrProgress(scoredHistory);
    }, [student, scoredHistory]);

    // Per-rubric radars a student can pick between, plus one "combined" view averaging
    // scores across rubrics wherever a criterion title recurs (e.g. shared skill categories
    // across rubric templates) — the two views the roadmap calls "combined and separated".
    const rubricRadarOptions = useMemo(() => {
        const seen = new Map<string, string>();
        for (const h of scoredHistory) {
            if (h.rubric.criteria.length >= 3 && !seen.has(h.sr.rubricId)) {
                seen.set(h.sr.rubricId, h.rubric.name);
            }
        }
        return Array.from(seen.entries()).map(([id, name]) => ({ id, name }));
    }, [scoredHistory]);

    const combinedRadarData = useMemo(
        (): CriterionRadarDataPoint[] => buildTitleAveragedRadarData(scoredHistory),
        [scoredHistory]
    );

    const selectedRadarData = useMemo((): CriterionRadarDataPoint[] => {
        if (radarRubricId === 'combined') return combinedRadarData;
        const rows = scoredHistory.filter((h) => h.sr.rubricId === radarRubricId);
        if (rows.length === 0) return [];
        return buildTitleAveragedRadarData(rows);
    }, [radarRubricId, scoredHistory, combinedRadarData]);

    const selfAssess = selfAssessments.filter((sa) => sa.studentId === studentId);

    const receivedPeerReviews = useMemo(
        () =>
            peerReviews.filter(
                (pr) =>
                    pr.studentId === studentId &&
                    pr.gradedAt &&
                    isStudentPeerReview(pr) &&
                    !(pr.peerAssignmentId && !pr.peerReleasedAt)
            ),
        [peerReviews, studentId]
    );

    const pendingModeration = useMemo(
        () =>
            student
                ? getModerationQueue(rubrics, studentRubrics, peerReviews, DEFAULT_MODERATION_THRESHOLD_PERCENT).filter(
                      (item) => item.studentId === student.id
                  )
                : [],
        [student, rubrics, studentRubrics, peerReviews]
    );

    const cohortStudents = useMemo(() => (cls ? students.filter((s) => s.classId === cls.id) : []), [cls, students]);

    const studentCefrOverview = useMemo(
        () =>
            student
                ? getCefrStudentOverview(student.id, scoredStudentRubrics, rubrics, selfAssessments, analysisResults)
                : null,
        [student, scoredStudentRubrics, rubrics, selfAssessments, analysisResults]
    );

    const cohortAverages = useMemo(
        () =>
            buildCohortAverages(
                cohortStudents.map(
                    (s) =>
                        getCefrStudentOverview(s.id, scoredStudentRubrics, rubrics, selfAssessments, analysisResults)
                            .cells
                )
            ),
        [cohortStudents, scoredStudentRubrics, rubrics, selfAssessments, analysisResults]
    );

    // Excludes notHandedIn/isPeerReview entries, matching the `history` filter above — a rubric
    // marked "not handed in" shouldn't count as achieved and get silently dropped from
    // suggestedRubricIds in getLearningPathRecommendations.
    const achievedRubricIds = useMemo(
        () =>
            student
                ? new Set(
                      studentRubrics
                          .filter(
                              (sr) => sr.studentId === student.id && sr.gradedAt && !sr.isPeerReview && !sr.notHandedIn
                          )
                          .map((sr) => sr.rubricId)
                  )
                : new Set<string>(),
        [student, studentRubrics]
    );

    const learningPathRecommendations = useMemo(
        () =>
            student && studentCefrOverview
                ? getLearningPathRecommendations(
                      student.id,
                      studentCefrOverview.cells,
                      cohortAverages,
                      rubrics,
                      achievedRubricIds
                  )
                : [],
        [student, studentCefrOverview, cohortAverages, rubrics, achievedRubricIds]
    );

    const learningPathFlags = useMemo(
        () =>
            student
                ? [
                      ...getCriterionInterventionFlags(student.id, scoredStudentRubrics, rubrics),
                      ...getCefrSkillInterventionFlags(student.id, scoredStudentRubrics, rubrics),
                  ].sort((a, b) => b.triggeredAt.localeCompare(a.triggeredAt))
                : [],
        [student, scoredStudentRubrics, rubrics]
    );

    const grammarRecommendations = useMemo(
        () =>
            student
                ? getGrammarRecommendations(
                      student.id,
                      scoredStudentRubrics,
                      rubrics,
                      studentTests,
                      tests,
                      flashcardDecks
                  )
                : [],
        [student, scoredStudentRubrics, rubrics, studentTests, tests, flashcardDecks]
    );

    if (!student) {
        return (
            <div
                style={{
                    minHeight: '100vh',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: 'var(--bg)',
                }}
            >
                <div style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                    <BookOpen size={40} style={{ marginBottom: 12, opacity: 0.4 }} />
                    <p>{t('studentPortal.not_found')}</p>
                </div>
            </div>
        );
    }

    const percentFormat = new Intl.NumberFormat(i18n.language, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const avgScore =
        scoredHistory.length > 0 ? scoredHistory.reduce((acc, h) => acc + h.score, 0) / scoredHistory.length : null;
    const portalUrl = `${window.location.origin}${window.location.pathname}#/portal/${student.id}`;

    const dbConfig = loadSupabaseConfig();

    function buildEssayUrl(row: StudentEssayAssignmentSummary): string {
        const assignment: EssayAssignment = {
            teacherKey: row.teacherKey,
            rubricId: row.rubricId,
            studentId: row.studentId,
            title: row.title,
            prompt: row.prompt ?? undefined,
            minWords: row.minWords ?? undefined,
            maxWords: row.maxWords ?? undefined,
            timeLimitMinutes: row.timeLimitMinutes ?? undefined,
            requireSEB: row.requireSEB,
            readOnlyAfterSubmit: row.readOnlyAfterSubmit,
            createdAt: row.createdAt,
            expiresAt: row.expiresAt ?? undefined,
            supabaseUrl: dbConfig?.supabaseUrl,
            supabaseAnonKey: dbConfig?.supabaseAnonKey,
        };
        return `#${portalTaskPath(`/essay/${encodeEssayAssignment(assignment)}`, row.studentId)}`;
    }

    /**
     * Turns a completed test's missed items into a deck the student owns (Phase 41.4 path). The
     * share-link test page runs outside AppProvider and has no student record, so this lives here
     * where the signed-in student actually exists — teachers get the class-wide equivalent instead.
     */
    async function handleReviewDeck(row: StudentTestAssignmentSummary) {
        const test = tests.find((candidate) => candidate.id === row.testId);
        const attempt = [...studentTests]
            .filter((st) => st.testId === row.testId && st.studentId === row.studentId)
            .sort((a, b) => (a.submittedAt ?? '').localeCompare(b.submittedAt ?? ''))
            .at(-1);
        if (!test || !attempt) {
            showToast(t('tests.review_deck_none'), 'info');
            return;
        }
        if (test.mode !== 'practice') return;
        const answersById = new Map(attempt.answers.map((answer) => [answer.questionId, answer]));
        const deck = buildReviewDeck(
            t('tests.taking.review_deck_name', { test: test.name }),
            test.questions.map((question) => {
                const answer = answersById.get(question.id);
                return {
                    question,
                    pointsEarned: answer?.pointsEarned ?? autoScoreResponse(question, answer?.response ?? ''),
                };
            })
        );
        if (!deck) {
            showToast(t('tests.review_deck_none'), 'info');
            return;
        }
        const owned = { ...deck, ownerStudentId: row.studentId };
        if (dbStatus.isConnected) {
            const result = await saveFlashcardDeckAsStudent(owned);
            if (!result.success) {
                showToast(t('studentDecks.save_error'), 'error');
                return;
            }
        } else {
            addFlashcardDeck(owned);
        }
        showToast(t('studentPortal.review_deck_created'), 'success');
    }

    async function handleOpenTest(row: StudentTestAssignmentSummary) {
        setTestOpenErrorKey(null);
        setOpeningTestKey(row.teacherKey);
        try {
            const [content, readAloudAccommodation, timeAccommodation] = await Promise.all([
                fetchAssignedTestContent(row.testId),
                // Best-effort: this embedded link reuses StudentTestPage's disconnected offline-content
                // flow, which has no live student record to re-check, so the accommodation (roadmap
                // Phase 44, §6.2) is snapshotted here. A failed lookup must not block opening the test.
                fetchMyReadAloudAccommodation(row.studentId).catch(() => false),
                // Unlike read-aloud, a failed lookup must stop the open: silently starting an untimed
                // student's test with standard timers would cost them answers they were entitled to time for.
                fetchMyTimeAccommodation(row.studentId),
            ]);
            if (!content) {
                setTestOpenErrorKey(row.teacherKey);
                return;
            }
            const payload: TestAssignmentPayload = {
                testId: row.testId,
                studentId: row.studentId,
                teacherKey: row.teacherKey,
                requireSEB: row.requireSEB,
                durationMinutes: row.durationMinutes ?? undefined,
                createdAt: row.createdAt,
                expiresAt: row.expiresAt ?? undefined,
                test: content,
                readAloudAccommodation,
                timeAccommodation,
            };
            const code = encodeTestAssignment(payload);
            if (!code) {
                setTestOpenErrorKey(row.teacherKey);
                return;
            }
            window.location.hash = portalTaskPath(`/test/${code}`, row.studentId);
        } catch {
            setTestOpenErrorKey(row.teacherKey);
        } finally {
            setOpeningTestKey(null);
        }
    }

    function isDone(entry: WorkEntry): boolean {
        return entry.kind === 'essay'
            ? !!entry.row.submission
            : entry.row.submission?.status === 'submitted' || entry.row.submission?.status === 'graded';
    }
    function dueAt(entry: WorkEntry): string | null {
        return entry.row.expiresAt ?? null;
    }

    // fetchMy*Assignments() scopes rows by the authenticated session's email, via
    // get_my_student_ids() — which can return more than one student id if two Student
    // records share a login email (siblings, a roster data-entry mistake). Filter to this
    // portal's own student id so that case can't show one student's work on another's page.
    // One card per test: re-sharing a test mints a new assignment row for the same student, so the
    // portal keeps only the newest deadline instead of listing the same test several times.
    const testRowsForStudent = (() => {
        const latest = new Map<string, StudentTestAssignmentSummary>();
        for (const row of testRows) {
            if (row.studentId !== student.id || archivedTestIds.has(row.testId) || scopeExcludedTestIds.has(row.testId))
                continue;
            const prev = latest.get(row.testId);
            if (!prev || prev.createdAt < row.createdAt) latest.set(row.testId, row);
        }
        return [...latest.values()];
    })();

    const upcomingWork = upcomingRows
        .filter((row) => {
            if (row.studentId !== student.id) return false;
            if (row.kind === 'essay')
                return !archivedEssayKeys.has(row.teacherKey) && !scopeExcludedEssayKeys.has(row.teacherKey);
            return !row.testId || (!archivedTestIds.has(row.testId) && !scopeExcludedTestIds.has(row.testId));
        })
        .sort((a, b) => a.opensAt.localeCompare(b.opensAt));

    const allWork: WorkEntry[] = [
        ...essayRows
            .filter(
                (row) =>
                    row.studentId === student.id &&
                    !archivedEssayKeys.has(row.teacherKey) &&
                    !scopeExcludedEssayKeys.has(row.teacherKey)
            )
            .map((row) => ({ kind: 'essay' as const, key: `essay-${row.teacherKey}`, row })),
        ...testRowsForStudent.map((row) => ({ kind: 'test' as const, key: `test-${row.teacherKey}`, row })),
    ];

    const now = new Date();
    const byDueDateAsc = (a: WorkEntry, b: WorkEntry) => {
        const aT = dueAt(a) ? new Date(dueAt(a)!).getTime() : Infinity;
        const bT = dueAt(b) ? new Date(dueAt(b)!).getTime() : Infinity;
        return aT - bT;
    };
    const overdueWork = allWork.filter((e) => !isDone(e) && dueAt(e) && new Date(dueAt(e)!) <= now).sort(byDueDateAsc);
    const plannedWork = allWork
        .filter((e) => !isDone(e) && (!dueAt(e) || new Date(dueAt(e)!) > now))
        .sort(byDueDateAsc);
    const completedWork = allWork.filter(isDone);
    const hasWork = allWork.length > 0 || upcomingWork.length > 0;
    const workLoading = essayLoading || testLoading || upcomingLoading;
    const hasRadar = combinedRadarData.length >= 3 || rubricRadarOptions.length > 0;

    const hasLearningPath =
        learningPathRecommendations.length > 0 || learningPathFlags.length > 0 || grammarRecommendations.length > 0;

    function learningPathFlagLabel(flag: InterventionFlag): string {
        if (flag.kind === 'cefrSkill') {
            return t(`cefr.skills.${flag.targetId}`, { defaultValue: flag.targetId });
        }
        for (const rubric of rubrics) {
            const criterion = rubric.criteria.find((c) => c.id === flag.targetId);
            if (criterion) return criterion.title;
        }
        return flag.targetId;
    }

    // fetchMyMessages() is scoped by the authenticated session the same way as
    // fetchMy*Assignments() above — filter to this portal's own student id for the same
    // sibling-shared-email reason.
    const myMessages = messageRows.filter((m) => m.studentId === student.id);
    const myThreads = groupMessageThreads(myMessages);
    const messageContextOptions: { contextType: MessageContextType; contextId: string | null; label: string }[] = [
        { contextType: 'general', contextId: null, label: t('messages.context_general') },
        ...history.map((h) => ({
            contextType: 'rubric' as const,
            contextId: h.sr.rubricId,
            label: h.rubric.name,
        })),
        ...testRows
            .filter((row) => row.studentId === student.id)
            .map((row) => ({ contextType: 'test' as const, contextId: row.testId, label: row.testName })),
        ...essayRows
            .filter((row) => row.studentId === student.id)
            .map((row) => ({ contextType: 'essay' as const, contextId: row.rubricId, label: row.title })),
    ];

    // Same session-scoping caveat as fetchMy*Assignments() above; local mode reads the
    // app-state copy instead. Merged by deck id, fetched rows winning on freshness.
    const myFlashcards = (() => {
        const byDeck = new Map(
            flashcardAssignments.filter((a) => a.studentId === student.id).map((a) => [a.deckId, a])
        );
        for (const a of flashcardRows.filter((r) => r.studentId === student.id)) byDeck.set(a.deckId, a);
        return [...byDeck.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    })();

    // News flashes are broadcast (RLS-scoped by teacher, not per-student assignment rows), so
    // no studentId filter — same merge-by-id/fetched-wins pattern as myFlashcards. Only flashes
    // published for this student's class and not expired are shown.
    const myNewsFlashes = (() => {
        const byId = new Map(newsFlashes.map((f) => [f.id, f]));
        for (const f of newsFlashRows) byId.set(f.id, f);
        const now = Date.now();
        return [...byId.values()].filter((f) => isNewsFlashVisibleToStudent(f, student, now));
    })();
    const readNewsFlashIds = new Set(newsFlashReads.filter((r) => r.studentId === student.id).map((r) => r.flashId));
    const unreadNewsFlashCount = myNewsFlashes.filter((f) => !readNewsFlashIds.has(f.id)).length;

    const studentIdForReads = student.id;
    function handleOpenNewsFlash(flash: NewsFlash) {
        if (readNewsFlashIds.has(flash.id)) return;
        const read: NewsFlashRead = {
            id: `${flash.id}:${studentIdForReads}`,
            flashId: flash.id,
            studentId: studentIdForReads,
            readAt: new Date().toISOString(),
        };
        markNewsFlashRead(read);
        markNewsFlashReadAsStudent(read).catch(() => {
            /* news flashes require a live Supabase session; silently unavailable otherwise */
        });
    }

    // Not a useMemo: this whole render branch (post `if (!student) return`) is already
    // conditional, so a hook here would violate the rules of hooks — a plain const, matching
    // the allWork/myFlashcards pattern just above, is the correct shape.
    const portalSearchResults = searchPortal(portalQuery, {
        history: history.map((h) => ({ rubricId: h.sr.rubricId, rubricName: h.rubric.name })),
        work: allWork.map((e) => ({
            key: e.key,
            label: e.kind === 'essay' ? e.row.title : e.row.testName,
        })),
        flashcards: myFlashcards.map((a) => ({ deckId: a.deckId, deckName: a.deckName })),
    });

    // Home and Feedback always render at least one block (summary stats / messages);
    // Assignments and Progress can be empty, so they get an empty-state prompt.
    const tabHasContent: Record<PortalTab, boolean> = {
        home: true,
        // Assignments always has the "My flashcards" authoring section (Phase 41.4).
        assignments: true,
        feedback: true,
        progress: cefrProgress.length > 0 || hasRadar || hasLearningPath,
    };

    async function handleCopyLink() {
        try {
            await navigator.clipboard.writeText(portalUrl);
            setLinkCopied(true);
            setTimeout(() => setLinkCopied(false), 2000);
        } catch {
            // Clipboard API can reject (or be unavailable) on an insecure/http host — surface
            // it instead of showing a false-positive "Copied" toast (#705).
            showToast(t('studentPortal.copy_link_failed'), 'error');
        }
    }

    const portalTabs: { value: PortalTab; label: string; icon: React.ReactNode }[] = [
        { value: 'home', label: t('studentPortal.tab_home'), icon: <Home size={14} /> },
        { value: 'assignments', label: t('studentPortal.tab_assignments'), icon: <ListChecks size={14} /> },
        { value: 'feedback', label: t('studentPortal.tab_feedback'), icon: <MessageSquare size={14} /> },
        { value: 'progress', label: t('studentPortal.tab_progress'), icon: <TrendingUp size={14} /> },
    ];

    // Standard ARIA tabs roving-tabindex: arrow keys move focus (and, with automatic
    // activation, select) between tabs; only the active tab sits in the normal tab order.
    function handleTabKeyDown(e: React.KeyboardEvent<HTMLButtonElement>, index: number) {
        if (e.altKey || e.ctrlKey || e.metaKey) return;
        let nextIndex: number | null = null;
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') nextIndex = (index + 1) % portalTabs.length;
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp')
            nextIndex = (index - 1 + portalTabs.length) % portalTabs.length;
        else if (e.key === 'Home') nextIndex = 0;
        else if (e.key === 'End') nextIndex = portalTabs.length - 1;
        /* v8 ignore next -- every other key falls through untouched */
        if (nextIndex === null) return;
        e.preventDefault();
        setActiveTab(portalTabs[nextIndex].value);
        tabButtonRefs.current[nextIndex]?.focus();
    }

    return (
        <div
            style={
                {
                    minHeight: '100vh',
                    background: 'var(--bg)',
                    paddingBottom: 60,
                    ...(navHeight ? { '--portal-nav-h': `${navHeight}px` } : {}),
                } as React.CSSProperties
            }
        >
            <PageTour
                steps={tourSteps}
                run={tourRun}
                onFinish={() => {}}
                onEvent={handleTourCallback}
                tourId="portal"
            />
            {isTeacherPreview && (
                <div
                    style={{
                        background: 'color-mix(in srgb, var(--accent) 12%, transparent)',
                        borderBottom: '1px solid var(--border)',
                        padding: '8px 24px',
                        textAlign: 'center',
                        fontSize: '0.8rem',
                        color: 'var(--accent-text)',
                        fontWeight: 600,
                    }}
                >
                    {t('studentPortal.teacher_preview_banner')}
                </div>
            )}
            {/* Header */}
            <div
                style={{
                    background: 'var(--bg-elevated)',
                    borderBottom: '1px solid var(--border)',
                    padding: '20px 24px',
                }}
            >
                <div
                    style={{
                        maxWidth: 820,
                        margin: '0 auto',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                        flexWrap: 'wrap',
                    }}
                >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                        <Avatar name={student.name} size={40} fontSize="1.05rem" />
                        <div style={{ minWidth: 0 }}>
                            <h1 style={{ margin: 0, fontSize: '1.3rem', fontWeight: 700 }}>{student.name}</h1>
                            {cls && (
                                <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: 2 }}>
                                    {cls.name}
                                </div>
                            )}
                        </div>
                    </div>
                    <div data-tour="portal-header-actions" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span
                            aria-hidden="true"
                            style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 6,
                                color: 'var(--text-muted)',
                                fontWeight: 700,
                                fontSize: '0.9rem',
                            }}
                        >
                            <GraduationCap size={18} style={{ color: 'var(--accent-text)' }} />{' '}
                            {t('studentPortal.brand_name')}
                        </span>
                        <button
                            type="button"
                            className="btn btn-ghost btn-icon btn-sm"
                            onClick={() => updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })}
                            aria-label={t('studentPortal.toggle_theme')}
                            title={t('studentPortal.toggle_theme')}
                            style={{ minWidth: 44, minHeight: 44 }}
                        >
                            {settings.theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
                        </button>
                        <LanguageSelect
                            ariaLabel={t('studentPortal.language_label')}
                            className="input"
                            style={{ width: 'auto', padding: '4px 8px', fontSize: '0.85rem' }}
                        />
                        {settings.userRole === 'student' && isLocalMode() && (
                            // The local-mode role switch must be reversible from the portal too (#623).
                            <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => updateSettings({ userRole: 'teacher' })}
                            >
                                {t('studentPortal.switch_back_to_teacher')}
                            </button>
                        )}
                        <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={startTour}
                            style={{ minHeight: 44 }}
                        >
                            {t('tutorial.page_tour_button')}
                        </button>
                        <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            data-tour="portal-copy-link"
                            onClick={handleCopyLink}
                            title={t('studentPortal.copy_link')}
                            style={{ minHeight: 44 }}
                        >
                            {linkCopied ? <Check size={14} /> : <Copy size={14} />}
                            {linkCopied ? t('studentPortal.link_copied') : t('studentPortal.copy_link')}
                        </button>
                    </div>
                </div>
                {(history.length > 0 || allWork.length > 0 || myFlashcards.length > 0) && (
                    <div style={{ maxWidth: 820, margin: '12px auto 0' }}>
                        <PortalSearchBar
                            query={portalQuery}
                            onQueryChange={setPortalQuery}
                            results={portalSearchResults}
                            onSelect={(result) => {
                                goToSection(result.sectionId);
                                setPortalQuery('');
                            }}
                        />
                    </div>
                )}
            </div>

            <nav
                ref={setNavEl}
                data-tour="portal-tabs"
                aria-label={t('studentPortal.section_nav_label')}
                style={{
                    position: 'sticky',
                    top: 0,
                    zIndex: 10,
                    background: 'var(--bg)',
                    borderBottom: '1px solid var(--border)',
                    display: 'flex',
                    justifyContent: 'center',
                    padding: '8px 16px',
                }}
            >
                <div
                    role="tablist"
                    aria-label={t('studentPortal.section_nav_label')}
                    style={{
                        display: 'inline-flex',
                        gap: 2,
                        padding: 2,
                        borderRadius: 22,
                        flexWrap: 'wrap',
                        justifyContent: 'center',
                        maxWidth: '100%',
                        background: 'var(--bg-raised)',
                        border: '1px solid var(--border)',
                    }}
                >
                    {portalTabs.map((tabDef, index) => {
                        const active = tabDef.value === activeTab;
                        return (
                            <button
                                key={tabDef.value}
                                ref={(el) => {
                                    tabButtonRefs.current[index] = el;
                                }}
                                type="button"
                                role="tab"
                                id={`portal-tab-${tabDef.value}`}
                                aria-selected={active}
                                aria-controls={`portal-panel-${tabDef.value}`}
                                tabIndex={active ? 0 : -1}
                                onClick={() => setActiveTab(tabDef.value)}
                                onKeyDown={(e) => handleTabKeyDown(e, index)}
                                style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    gap: 6,
                                    minHeight: 44,
                                    flex: '1 0 auto',
                                    padding: '7px 14px',
                                    fontSize: '0.85rem',
                                    fontWeight: 600,
                                    lineHeight: 1,
                                    borderRadius: 999,
                                    border: 'none',
                                    cursor: 'pointer',
                                    background: active ? 'var(--accent)' : 'transparent',
                                    color: active ? 'var(--accent-fg)' : 'var(--text-muted)',
                                    transition: 'background var(--transition), color var(--transition)',
                                }}
                            >
                                {tabDef.icon}
                                {tabDef.label}
                            </button>
                        );
                    })}
                </div>
            </nav>
            <span aria-live="polite" aria-atomic="true" className="sr-only">
                {tabAnnouncement}
            </span>

            <div
                data-tour="portal-content"
                id={`portal-panel-${activeTab}`}
                role="tabpanel"
                aria-labelledby={`portal-tab-${activeTab}`}
                style={{
                    maxWidth: 820,
                    margin: '0 auto',
                    padding: '24px 16px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 24,
                }}
            >
                {!tabHasContent[activeTab] && (
                    <EmptyState
                        icon={TrendingUp}
                        description={
                            /* v8 ignore start -- tabHasContent.assignments is hardcoded true, so the assignments arm never renders */
                            isTab('assignments')
                                ? t('studentPortal.tab_empty_assignments')
                                : t('studentPortal.tab_empty_progress')
                            /* v8 ignore stop */
                        }
                    />
                )}
                {/* Summary stats (Home tab) */}
                {isTab('home') && (
                    <div
                        id="portal-section-top"
                        data-tour="portal-stats"
                        style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
                            gap: 12,
                            scrollMarginTop: SECTION_SCROLL_MARGIN,
                        }}
                    >
                        <StatCard
                            icon={<BookOpen size={16} />}
                            label={t('studentPortal.stat_rubrics')}
                            value={String(history.length)}
                        />
                        {avgScore !== null && (
                            <StatCard
                                icon={<TrendingUp size={16} />}
                                label={t('studentPortal.stat_average')}
                                value={`${percentFormat.format(avgScore)}%`}
                            />
                        )}
                        {selfAssess.length > 0 && (
                            <StatCard
                                icon={<Star size={16} />}
                                label={t('studentPortal.stat_self_assessments')}
                                value={String(selfAssess.length)}
                            />
                        )}
                    </div>
                )}

                {/* CEFR progress */}
                {cefrProgress.length > 0 && isTab('progress') && (
                    <Section id="portal-section-cefr" title={t('studentPortal.cefr_progress')}>
                        <Suspense fallback={<ChartSkeleton height="200px" />}>
                            <CefrProgressChart entries={cefrProgress} />
                        </Suspense>
                    </Section>
                )}

                {(essayLoadError || testLoadError) && dbConfig && isTab('assignments') && (
                    <div
                        style={{
                            background: 'var(--bg-raised)',
                            border: '1px solid var(--border)',
                            borderRadius: 10,
                            padding: '12px 16px',
                            fontSize: '0.875rem',
                            color: 'var(--red-text)',
                            display: 'flex',
                            gap: 8,
                            alignItems: 'center',
                        }}
                    >
                        <AlertTriangle size={15} style={{ flexShrink: 0 }} />
                        {t('studentPortal.work_load_error')}
                    </div>
                )}
                {dbStatus.isConnected &&
                    dbStatus.userId !== null &&
                    settings.userRole === 'student' &&
                    isTab('assignments') && (
                        <Section id="portal-section-live" title={t('studentPortal.live_writing_title')}>
                            <PortalLiveWritingJoin />
                        </Section>
                    )}

                {(hasWork || workLoading) && isTab('assignments') && (
                    <Section id="portal-section-work" title={t('studentPortal.my_work')}>
                        {workLoading ? (
                            <InlineSkeleton rows={3} />
                        ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                                {overdueWork.length > 0 && (
                                    <WorkGroup
                                        title={t('studentPortal.work_overdue')}
                                        entries={overdueWork}
                                        buildEssayUrl={buildEssayUrl}
                                        onOpenTest={handleOpenTest}
                                        onReviewDeck={handleReviewDeck}
                                        openingTestKey={openingTestKey}
                                        testOpenErrorKey={testOpenErrorKey}
                                        t={t}
                                    />
                                )}
                                {plannedWork.length > 0 && (
                                    <WorkGroup
                                        title={t('studentPortal.work_planned')}
                                        entries={plannedWork}
                                        buildEssayUrl={buildEssayUrl}
                                        onOpenTest={handleOpenTest}
                                        onReviewDeck={handleReviewDeck}
                                        openingTestKey={openingTestKey}
                                        testOpenErrorKey={testOpenErrorKey}
                                        t={t}
                                    />
                                )}
                                {upcomingWork.length > 0 && (
                                    <UpcomingGroup
                                        title={t('studentPortal.work_upcoming')}
                                        entries={upcomingWork}
                                        t={t}
                                    />
                                )}
                                {completedWork.length > 0 && (
                                    <WorkGroup
                                        title={t('studentPortal.work_completed')}
                                        entries={completedWork}
                                        buildEssayUrl={buildEssayUrl}
                                        onOpenTest={handleOpenTest}
                                        onReviewDeck={handleReviewDeck}
                                        openingTestKey={openingTestKey}
                                        testOpenErrorKey={testOpenErrorKey}
                                        t={t}
                                    />
                                )}
                            </div>
                        )}
                    </Section>
                )}

                {classmateReviews.toWrite.length > 0 && isTab('assignments') && (
                    <Section id="portal-section-peer-reviews-to-write" title={t('portalPeerReview.section_title')}>
                        <PortalPeerReviewsToWrite studentId={student.id} assignments={classmateReviews.toWrite} />
                    </Section>
                )}

                {(myFlashcards.length > 0 || flashcardLoading) && isTab('assignments') && (
                    <Section id="portal-section-flashcards" title={t('studentPortal.flashcards_section_title')}>
                        {flashcardLoading && myFlashcards.length === 0 ? (
                            <InlineSkeleton rows={3} />
                        ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                                {myFlashcards.map((a) => {
                                    const deck = flashcardDecks.find((d) => d.id === a.deckId);
                                    const review =
                                        flashcardReviews.find((r) => r.id === `${a.deckId}:${student.id}`) ?? null;
                                    const insights = deck ? computeDeckInsights(deck, review) : null;
                                    return (
                                        <div
                                            key={a.deckId}
                                            style={{
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'space-between',
                                                gap: 12,
                                                flexWrap: 'wrap',
                                                border: '1px solid var(--border)',
                                                borderRadius: 10,
                                                padding: '10px 14px',
                                            }}
                                        >
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                                <Layers
                                                    size={16}
                                                    style={{ color: 'var(--accent-text)', flexShrink: 0 }}
                                                />
                                                <div>
                                                    <div style={{ fontWeight: 600, fontSize: '0.875rem' }}>
                                                        {a.deckName}
                                                    </div>
                                                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                                                        {t('flashcards.card_count', {
                                                            count: deck?.cards.length ?? a.cardCount,
                                                        })}
                                                        {insights && insights.dueCount > 0 && (
                                                            <span style={{ color: 'var(--red-text)', marginLeft: 8 }}>
                                                                {t('flashcards.due_count', {
                                                                    count: insights.dueCount,
                                                                })}
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>
                                            <Link
                                                to={`/portal/${student.id}/flashcards/${a.deckId}`}
                                                className="btn btn-primary btn-sm"
                                            >
                                                {t('flashcards.study_button')}
                                            </Link>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </Section>
                )}

                {isTab('assignments') && !isTeacherPreview && (
                    <div className="card" id="portal-section-my-decks">
                        <StudentDecksSection studentId={student.id} />
                    </div>
                )}

                {(myNewsFlashes.length > 0 || newsFlashLoading) && isTab('home') && (
                    <Section
                        id="portal-section-news-flashes"
                        title={
                            unreadNewsFlashCount > 0
                                ? t('newsFlashes.section_title_unread', { count: unreadNewsFlashCount })
                                : t('newsFlashes.section_title')
                        }
                    >
                        {newsFlashLoading && myNewsFlashes.length === 0 ? (
                            <InlineSkeleton rows={2} />
                        ) : (
                            <NewsFlashTimeline
                                studentId={student.id}
                                flashes={myNewsFlashes}
                                readFlashIds={readNewsFlashIds}
                                onOpen={handleOpenNewsFlash}
                                onScrollToSection={goToSection}
                            />
                        )}
                    </Section>
                )}

                {/* Rubric grades list */}
                {history.length > 0 && isTab('feedback') && (
                    <Section id="portal-section-feedback" title={t('studentPortal.rubric_grades')}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                            {[...history].reverse().map((h) => (
                                <div
                                    key={h.sr.id}
                                    style={{
                                        background: 'var(--bg-elevated)',
                                        border: '1px solid var(--border)',
                                        borderRadius: 10,
                                        padding: '14px 16px',
                                    }}
                                >
                                    <div
                                        style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'space-between',
                                            gap: 8,
                                            flexWrap: 'wrap',
                                            marginBottom: 6,
                                        }}
                                    >
                                        <div>
                                            <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>{h.rubric.name}</div>
                                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                                                {h.dateStr}
                                            </div>
                                        </div>
                                        {h.sr.feedbackOnly ? (
                                            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                                {t('studentPortal.grade_withheld')}
                                            </div>
                                        ) : (
                                            <div style={{ textAlign: 'right' }}>
                                                <div style={{ fontWeight: 700, fontSize: '1.1rem' }}>
                                                    {percentFormat.format(h.summary.modifiedPercentage)}%
                                                </div>
                                                {h.summary.letterGrade && (
                                                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                                        {h.summary.verdict
                                                            ? h.summary.letterGrade
                                                            : letterGradeExplanation(h.summary.letterGrade, h.scale)}
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                    {h.sr.overallComment && (
                                        <div style={{ marginTop: 8 }}>
                                            <PassageReadAloud contentHtml={h.sr.overallComment} lang={i18n.language} />
                                            <div
                                                style={{
                                                    fontSize: '0.82rem',
                                                    color: 'var(--text-muted)',
                                                    display: 'flex',
                                                    gap: 6,
                                                    alignItems: 'flex-start',
                                                }}
                                            >
                                                <MessageSquare size={13} style={{ flexShrink: 0, marginTop: 2 }} />
                                                <span>{h.sr.overallComment}</span>
                                            </div>
                                        </div>
                                    )}
                                    <PortalCriterionFeedback
                                        rubric={h.rubric}
                                        entries={h.sr.entries}
                                        studentRubricId={h.sr.id}
                                        tierId={h.sr.tierId}
                                    />

                                    {/* Self-assessment */}
                                    {!h.sr.notHandedIn && (
                                        <div style={{ marginTop: 10 }}>
                                            <div
                                                style={{
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    gap: 8,
                                                    flexWrap: 'wrap',
                                                }}
                                            >
                                                <button
                                                    className="btn btn-ghost btn-sm"
                                                    style={{ fontSize: 12 }}
                                                    onClick={() =>
                                                        setOpenSelfAssessId((id) => (id === h.sr.id ? null : h.sr.id))
                                                    }
                                                >
                                                    <ClipboardCheck size={13} />
                                                    {openSelfAssessId === h.sr.id
                                                        ? t('common.cancel')
                                                        : h.sr.selfAssessedAt
                                                          ? t('studentPortal.self_assess_edit_btn')
                                                          : t('studentPortal.self_assess_btn')}
                                                </button>
                                                {h.sr.selfAssessedAt && openSelfAssessId !== h.sr.id && (
                                                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                                                        {t('studentPortal.self_assessed_on', {
                                                            date: new Date(h.sr.selfAssessedAt).toLocaleDateString(),
                                                        })}
                                                    </span>
                                                )}
                                            </div>
                                            {openSelfAssessId === h.sr.id && (
                                                <RubricSelfAssessPanel
                                                    sr={h.sr}
                                                    rubric={h.rubric}
                                                    onSave={(levels, reflection) => {
                                                        saveRubricSelfAssessment(h.sr.id, levels, reflection);
                                                    }}
                                                />
                                            )}
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>
                    </Section>
                )}

                {/* Grade history chart */}
                {scoredHistory.length > 1 && isTab('feedback') && (
                    <Section id="portal-section-grades" title={t('studentPortal.grade_history')}>
                        <Suspense fallback={<ChartSkeleton height="200px" />}>
                            <PortalGradeHistoryChart history={scoredHistory} />
                        </Suspense>
                    </Section>
                )}

                {isTab('feedback') && <MarkedEssaysLink studentId={student.id} />}

                {/* Peer reviews received */}
                {isTab('feedback') &&
                    (() => {
                        const items = [
                            ...receivedPeerReviews.flatMap((pr) => {
                                const rubric = rubrics.find((r) => r.id === pr.rubricId);
                                if (!rubric) return [];
                                return [
                                    {
                                        id: pr.id,
                                        title: rubric.name,
                                        date: pr.gradedAt,
                                        comment: pr.overallComment || pr.entries.find((e) => e.comment)?.comment || '',
                                        from: undefined as string | undefined,
                                    },
                                ];
                            }),
                            ...classmateReviews.received.map((r) => ({
                                id: r.id,
                                title: r.rubricName,
                                date: r.releasedAt ?? r.gradedAt,
                                comment: r.overallComment || r.entries.find((e) => e.comment)?.comment || '',
                                from: r.reviewerName
                                    ? t('portalPeerReview.from_named', { name: r.reviewerName })
                                    : t('portalPeerReview.from_anonymous'),
                            })),
                        ];
                        if (items.length === 0) return null;
                        return (
                            <Section
                                id="portal-section-peer-reviews"
                                title={t('studentPortal.peer_reviews_received', 'Peer Reviews')}
                            >
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                                    {items.map((item) => (
                                        <div
                                            key={item.id}
                                            style={{
                                                background: 'var(--bg)',
                                                border: '1px solid var(--border)',
                                                borderRadius: 10,
                                                padding: '12px 14px',
                                            }}
                                        >
                                            <div style={{ fontWeight: 600, fontSize: '0.9rem', marginBottom: 4 }}>
                                                {item.title}
                                            </div>
                                            <div
                                                style={{
                                                    fontSize: '0.78rem',
                                                    color: 'var(--text-muted)',
                                                    marginBottom: 6,
                                                }}
                                            >
                                                {[item.from, item.date && new Date(item.date).toLocaleDateString()]
                                                    .filter(Boolean)
                                                    .join(' · ')}
                                            </div>
                                            {item.comment && (
                                                <div
                                                    style={{
                                                        fontSize: '0.82rem',
                                                        color: 'var(--text)',
                                                        fontStyle: 'italic',
                                                    }}
                                                >
                                                    {item.comment}
                                                </div>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            </Section>
                        );
                    })()}

                {isTab('feedback') && (
                    <Section id="portal-section-messages" title={t('studentPortal.messages_section_title')}>
                        {messageLoading ? (
                            <InlineSkeleton rows={3} />
                        ) : (
                            <PortalMessages
                                studentId={student.id}
                                threads={myThreads}
                                contextOptions={messageContextOptions}
                                onSend={(contextType, contextId, contextLabel, body) => {
                                    const message: Message = {
                                        id: nanoid(),
                                        studentId: student.id,
                                        contextType,
                                        contextId,
                                        contextLabel,
                                        sender: 'student',
                                        body,
                                        createdAt: new Date().toISOString(),
                                        readByTeacher: false,
                                        readByStudent: true,
                                    };
                                    setMessageRows((prev) => [...prev, message]);
                                    sendMessageAsStudent(message).catch(() => {
                                        /* messaging requires a live Supabase session; silently unavailable otherwise */
                                    });
                                }}
                                t={t}
                            />
                        )}
                    </Section>
                )}

                {hasRadar && isTab('progress') && (
                    <Section id="portal-section-progress" title={t('studentPortal.my_progress')}>
                        {rubricRadarOptions.length > 0 && (
                            <div className="form-group" style={{ marginBottom: 14 }}>
                                <label htmlFor="portal-radar-select" style={{ fontSize: '0.8rem' }}>
                                    {t('studentPortal.progress_view_label')}
                                </label>
                                <select
                                    id="portal-radar-select"
                                    value={radarRubricId}
                                    onChange={(e) => setRadarRubricId(e.target.value)}
                                >
                                    <option value="combined">{t('studentPortal.progress_view_combined')}</option>
                                    {rubricRadarOptions.map((o) => (
                                        <option key={o.id} value={o.id}>
                                            {o.name}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        )}
                        <Suspense fallback={<ChartSkeleton height="340px" />}>
                            <CriterionRadarChart
                                data={selectedRadarData}
                                accentColor="var(--accent)"
                                classAverageLabel={
                                    radarRubricId === 'combined'
                                        ? t('studentPortal.progress_view_combined')
                                        : (rubricRadarOptions.find((o) => o.id === radarRubricId)?.name ?? '')
                                }
                                height={340}
                            />
                        </Suspense>
                    </Section>
                )}

                {/* Pending co-grading moderation — deliberately vague: no delta/score details or
                    reviewer identity, since a dispute isn't resolved yet and this is a read-only
                    student-facing surface. */}
                {pendingModeration.length > 0 && isTab('home') && (
                    <Section id="portal-section-moderation" title={t('studentPortal.moderation_section_title')}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                            {pendingModeration.map((item) => {
                                const rubric = rubrics.find((r) => r.id === item.rubricId);
                                /* v8 ignore next -- getModerationQueue skips items whose rubric is missing */
                                if (!rubric) return null;
                                return (
                                    <div
                                        key={`${item.rubricId}-${item.round}`}
                                        style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: 10,
                                            background: 'var(--bg)',
                                            border: '1px solid var(--border)',
                                            borderRadius: 10,
                                            padding: '12px 14px',
                                        }}
                                    >
                                        <UserCheck size={16} style={{ color: 'var(--accent-text)', flexShrink: 0 }} />
                                        <div>
                                            <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>{rubric.name}</div>
                                            <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                                                {t('studentPortal.moderation_notice')}
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </Section>
                )}

                {/* Read-only learning-path insights — same rule-based recommendations the
                    teacher sees on StudentLearningPathPage, minus the navigate() actions since
                    /rubrics, /flashcards, /tests are teacher-authenticated routes not reachable
                    from this public portal. */}
                {hasLearningPath && isTab('progress') && (
                    <Section id="portal-section-learning-path" title={t('studentPortal.learning_path_section_title')}>
                        {learningPathRecommendations.length > 0 && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 16 }}>
                                {learningPathRecommendations.map((rec) => {
                                    const skillLabel = t(`cefr.skills.${rec.skill}`, { defaultValue: rec.skill });
                                    return (
                                        <div
                                            key={`${rec.skill}__${rec.level}`}
                                            style={{
                                                display: 'flex',
                                                flexWrap: 'wrap',
                                                alignItems: 'center',
                                                gap: 10,
                                                padding: '10px 14px',
                                                borderRadius: 10,
                                                border: '1px solid var(--border)',
                                                background: 'var(--bg)',
                                            }}
                                        >
                                            <TrendingUp size={15} style={{ color: 'var(--accent-text)' }} />
                                            <span style={{ fontWeight: 600, fontSize: '0.85rem' }}>{skillLabel}</span>
                                            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                                {t('learningPath.gap_summary', {
                                                    studentScore: rec.studentScore.toFixed(0),
                                                    cohortAverage: rec.cohortAverage.toFixed(0),
                                                })}
                                            </span>
                                        </div>
                                    );
                                })}
                            </div>
                        )}

                        {grammarRecommendations.length > 0 && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 16 }}>
                                {grammarRecommendations.map((rec) => {
                                    const item = getGrammarItemById(rec.grammarItemId);
                                    const itemLabel = item
                                        ? lang === 'nl'
                                            ? item.labelNl
                                            : item.labelEn
                                        : rec.grammarItemId;
                                    return (
                                        <div
                                            key={`${rec.grammarItemId}__${rec.triggeredAt}`}
                                            style={{
                                                display: 'flex',
                                                flexWrap: 'wrap',
                                                alignItems: 'center',
                                                gap: 10,
                                                padding: '10px 14px',
                                                borderRadius: 10,
                                                border: '1px solid var(--border)',
                                                background: 'var(--bg)',
                                            }}
                                        >
                                            <PenSquare size={15} style={{ color: 'var(--accent-text)' }} />
                                            <span style={{ fontWeight: 600, fontSize: '0.85rem' }}>{itemLabel}</span>
                                            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                                {t('grammar.recommend_streak', {
                                                    count: rec.streakLength,
                                                    label: itemLabel,
                                                })}
                                            </span>
                                        </div>
                                    );
                                })}
                            </div>
                        )}

                        {learningPathFlags.length > 0 && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                                {learningPathFlags.map((flag, idx) => (
                                    <div
                                        key={`${flag.kind}-${flag.targetId}-${idx}`}
                                        style={{
                                            display: 'flex',
                                            flexWrap: 'wrap',
                                            alignItems: 'center',
                                            gap: 10,
                                            padding: '10px 14px',
                                            borderRadius: 10,
                                            border: '1px solid var(--border)',
                                            background: 'var(--bg)',
                                        }}
                                    >
                                        <AlertTriangle size={15} style={{ color: 'var(--accent-text)' }} />
                                        <span style={{ fontWeight: 600, fontSize: '0.85rem' }}>
                                            {learningPathFlagLabel(flag)}
                                        </span>
                                        <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                            {t('learningPath.flag_streak', { count: flag.streakLength })}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        )}
                    </Section>
                )}
            </div>
            <footer style={{ textAlign: 'center', marginTop: 32, fontSize: '0.8rem' }}>
                <Link to="/privacy" style={{ color: 'var(--text-muted)', textDecoration: 'underline' }}>
                    {t('studentPortal.privacy_link')}
                </Link>
            </footer>
        </div>
    );
}

type TFunc = TFunction<'translation', undefined>;

type WorkEntry =
    | { kind: 'essay'; key: string; row: StudentEssayAssignmentSummary }
    | { kind: 'test'; key: string; row: StudentTestAssignmentSummary };

function WorkGroup({
    title,
    entries,
    buildEssayUrl,
    onOpenTest,
    onReviewDeck,
    openingTestKey,
    testOpenErrorKey,
    t,
}: {
    title: string;
    entries: WorkEntry[];
    buildEssayUrl: (row: StudentEssayAssignmentSummary) => string;
    onOpenTest: (row: StudentTestAssignmentSummary) => void;
    onReviewDeck: (row: StudentTestAssignmentSummary) => void;
    openingTestKey: string | null;
    testOpenErrorKey: string | null;
    t: TFunc;
}) {
    return (
        <div>
            <h3
                style={{
                    margin: '0 0 8px',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    color: 'var(--text-dim)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.03em',
                }}
            >
                {title}
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {entries.map((entry) =>
                    entry.kind === 'essay' ? (
                        <EssayCard key={entry.key} row={entry.row} href={buildEssayUrl(entry.row)} t={t} />
                    ) : (
                        <TestCard
                            key={entry.key}
                            row={entry.row}
                            onOpen={onOpenTest}
                            onReviewDeck={onReviewDeck}
                            opening={openingTestKey === entry.row.teacherKey}
                            openError={testOpenErrorKey === entry.row.teacherKey}
                            t={t}
                        />
                    )
                )}
            </div>
        </div>
    );
}

function UpcomingGroup({ title, entries, t }: { title: string; entries: StudentUpcomingAssignment[]; t: TFunc }) {
    return (
        <div data-testid="portal-upcoming">
            <h3
                style={{
                    margin: '0 0 8px',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    color: 'var(--text-dim)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.03em',
                }}
            >
                {title}
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {entries.map((row) => (
                    <div
                        key={`${row.kind}-${row.teacherKey}`}
                        style={{
                            background: 'var(--bg)',
                            border: '1px dashed var(--border)',
                            borderRadius: 10,
                            padding: '14px 16px',
                            display: 'flex',
                            alignItems: 'flex-start',
                            gap: 14,
                        }}
                    >
                        <Lock size={18} style={{ color: 'var(--text-muted)', flexShrink: 0, marginTop: 2 }} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontWeight: 600, fontSize: '0.95rem', marginBottom: 4 }}>{row.title}</div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                                <span style={chipStyle('var(--bg-raised)', 'var(--text-muted)')}>
                                    {row.kind === 'test'
                                        ? t('studentPortal.upcoming_kind_test')
                                        : t('studentPortal.upcoming_kind_essay')}
                                </span>
                                {row.limitMinutes ? (
                                    <span style={chipStyle('var(--bg-raised)', 'var(--yellow)')}>
                                        <Clock size={11} style={{ verticalAlign: 'middle', marginRight: 3 }} />
                                        {t('studentPortal.essay_time', { n: row.limitMinutes })}
                                    </span>
                                ) : null}
                            </div>
                            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                {t('studentPortal.upcoming_opens', { date: new Date(row.opensAt).toLocaleString() })}
                                {row.expiresAt &&
                                    ` · ${t('studentPortal.essay_due', {
                                        date: new Date(row.expiresAt).toLocaleDateString(),
                                    })}`}
                            </div>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}

function PortalMessages({
    threads,
    contextOptions,
    onSend,
    t,
}: {
    studentId: string;
    threads: MessageThread[];
    contextOptions: { contextType: MessageContextType; contextId: string | null; label: string }[];
    onSend: (
        contextType: MessageContextType,
        contextId: string | null,
        contextLabel: string | null,
        body: string
    ) => void;
    t: TFunc;
}) {
    const [contextIndex, setContextIndex] = useState(0);
    const [composeText, setComposeText] = useState('');
    const [expandedKey, setExpandedKey] = useState<string | null>(null);
    const [replyText, setReplyText] = useState('');

    function threadKey(thread: Pick<MessageThread, 'studentId' | 'contextType' | 'contextId'>): string {
        return `${thread.studentId}__${thread.contextType}__${thread.contextId ?? ''}`;
    }

    function handleAsk() {
        const body = composeText.trim();
        /* v8 ignore next -- the send button is disabled while composeText is empty */
        if (!body) return;
        const choice = contextOptions[contextIndex];
        onSend(choice.contextType, choice.contextId, choice.contextType === 'general' ? null : choice.label, body);
        setComposeText('');
    }

    function handleReply(thread: MessageThread) {
        const body = replyText.trim();
        /* v8 ignore next -- the reply button is disabled while replyText is empty */
        if (!body) return;
        onSend(thread.contextType, thread.contextId, thread.contextLabel, body);
        setReplyText('');
    }

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="card">
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                    <select
                        value={contextIndex}
                        onChange={(e) => setContextIndex(Number(e.target.value))}
                        style={{ maxWidth: 220 }}
                        aria-label={t('studentPortal.messages_context_label')}
                    >
                        {contextOptions.map((opt, i) => (
                            <option key={`${opt.contextType}-${opt.contextId ?? 'general'}`} value={i}>
                                {opt.label}
                            </option>
                        ))}
                    </select>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                    <textarea
                        rows={2}
                        style={{ flex: 1 }}
                        value={composeText}
                        placeholder={t('studentPortal.ask_question_placeholder')}
                        onChange={(e) => setComposeText(e.target.value)}
                    />
                    <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={!composeText.trim()}
                        onClick={handleAsk}
                    >
                        <Send size={14} /> {t('messages.send_button')}
                    </button>
                </div>
            </div>

            {threads.length === 0 ? (
                <EmptyState icon={Mail} description={t('studentPortal.no_messages_yet')} />
            ) : (
                threads.map((thread) => {
                    const key = threadKey(thread);
                    const expanded = expandedKey === key;
                    return (
                        <div key={key} className="card">
                            <button
                                type="button"
                                onClick={() => {
                                    setExpandedKey(expanded ? null : key);
                                    setReplyText('');
                                }}
                                style={{
                                    width: '100%',
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'center',
                                    gap: 10,
                                    background: 'transparent',
                                    border: 'none',
                                    cursor: 'pointer',
                                    textAlign: 'left',
                                    padding: 0,
                                }}
                            >
                                <div style={{ minWidth: 0, flex: 1 }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                        {thread.unreadByStudent > 0 && (
                                            <span
                                                style={{
                                                    width: 8,
                                                    height: 8,
                                                    borderRadius: '50%',
                                                    background: 'var(--danger, #ef4444)',
                                                    flexShrink: 0,
                                                }}
                                            />
                                        )}
                                        <span style={{ fontWeight: 600 }}>
                                            {thread.contextLabel ?? t(`messages.context_${thread.contextType}`)}
                                        </span>
                                    </div>
                                    <div
                                        className="text-muted text-xs"
                                        style={{
                                            marginTop: 4,
                                            overflow: 'hidden',
                                            textOverflow: 'ellipsis',
                                            whiteSpace: 'nowrap',
                                        }}
                                    >
                                        {thread.lastMessage.body}
                                    </div>
                                </div>
                                <span className="text-muted text-xs" style={{ flexShrink: 0 }}>
                                    {new Date(thread.lastMessage.createdAt).toLocaleString()}
                                </span>
                            </button>

                            {expanded && (
                                <div style={{ marginTop: 14, borderTop: '1px solid var(--border)', paddingTop: 14 }}>
                                    <div
                                        style={{
                                            display: 'flex',
                                            flexDirection: 'column',
                                            gap: 8,
                                            marginBottom: 12,
                                            maxHeight: 260,
                                            overflowY: 'auto',
                                        }}
                                    >
                                        {thread.messages.map((m) => (
                                            <div
                                                key={m.id}
                                                style={{
                                                    alignSelf: m.sender === 'student' ? 'flex-end' : 'flex-start',
                                                    maxWidth: '80%',
                                                    background:
                                                        m.sender === 'student' ? 'var(--accent)' : 'var(--bg-elevated)',
                                                    color: m.sender === 'student' ? '#fff' : 'var(--text)',
                                                    borderRadius: 10,
                                                    padding: '8px 12px',
                                                    fontSize: '0.85rem',
                                                }}
                                            >
                                                {m.body}
                                                <div style={{ fontSize: '0.7rem', opacity: 0.7, marginTop: 4 }}>
                                                    {new Date(m.createdAt).toLocaleString()}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                    <div style={{ display: 'flex', gap: 8 }}>
                                        <textarea
                                            rows={2}
                                            style={{ flex: 1 }}
                                            value={replyText}
                                            placeholder={t('studentPortal.ask_question_placeholder')}
                                            onChange={(e) => setReplyText(e.target.value)}
                                        />
                                        <button
                                            type="button"
                                            className="btn btn-primary btn-sm"
                                            disabled={!replyText.trim()}
                                            onClick={() => handleReply(thread)}
                                        >
                                            <Send size={14} /> {t('messages.send_button')}
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    );
                })
            )}
        </div>
    );
}

function TestCard({
    row,
    onOpen,
    onReviewDeck,
    opening,
    openError,
    t,
}: {
    row: StudentTestAssignmentSummary;
    onOpen: (row: StudentTestAssignmentSummary) => void;
    onReviewDeck: (row: StudentTestAssignmentSummary) => void;
    opening: boolean;
    openError: boolean;
    t: TFunc;
}) {
    const now = new Date();
    const expired = !!row.expiresAt && new Date(row.expiresAt) <= now;
    const dueSoon =
        !expired && !!row.expiresAt && new Date(row.expiresAt).getTime() - now.getTime() < 24 * 60 * 60 * 1000;
    const done = row.submission?.status === 'submitted' || row.submission?.status === 'graded';

    const chips: React.ReactNode[] = [];
    if (row.durationMinutes) {
        chips.push(
            <span key="time" style={chipStyle('var(--bg-raised)', 'var(--yellow)')}>
                <Clock size={11} style={{ verticalAlign: 'middle', marginRight: 3 }} />
                {t('studentPortal.test_duration', { n: row.durationMinutes })}
            </span>
        );
    }
    if (row.requireSEB) {
        chips.push(
            <span key="seb" style={chipStyle('var(--bg-raised)', 'var(--red)')}>
                <AlertTriangle size={11} style={{ verticalAlign: 'middle', marginRight: 3 }} />
                {t('studentPortal.test_seb_required')}
            </span>
        );
    }
    if (row.submission?.status === 'in_progress') {
        chips.push(
            <span key="status" style={chipStyle('var(--bg-raised)', 'var(--yellow)')}>
                {t('studentPortal.test_in_progress')}
            </span>
        );
    }

    return (
        <div
            style={{
                background: 'var(--bg)',
                border: '1px solid var(--border)',
                borderRadius: 10,
                padding: '14px 16px',
                display: 'flex',
                alignItems: 'flex-start',
                gap: 14,
            }}
        >
            <ListChecks
                size={18}
                style={{ color: done ? 'var(--green-text)' : 'var(--accent-text)', flexShrink: 0, marginTop: 2 }}
            />
            <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: '0.95rem', marginBottom: 4 }}>{row.testName}</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: chips.length ? 8 : 0 }}>
                    {chips}
                </div>
                {done ? (
                    <div style={{ fontSize: '0.8rem', color: 'var(--green-text)', fontWeight: 500 }}>
                        {t('studentPortal.test_submitted')}
                        {row.submission?.submittedAt
                            ? ` · ${new Date(row.submission.submittedAt).toLocaleDateString()}`
                            : ''}
                    </div>
                ) : (
                    row.expiresAt && (
                        <div
                            style={{
                                fontSize: '0.8rem',
                                color: expired
                                    ? 'var(--red-text)'
                                    : dueSoon
                                      ? 'var(--yellow-text)'
                                      : 'var(--text-muted)',
                                fontWeight: dueSoon || expired ? 600 : 400,
                            }}
                        >
                            {expired
                                ? t('studentPortal.test_expired')
                                : dueSoon
                                  ? t('studentPortal.test_due_soon')
                                  : t('studentPortal.test_due', {
                                        date: new Date(row.expiresAt).toLocaleDateString(),
                                    })}
                        </div>
                    )
                )}
                {openError && (
                    <div style={{ fontSize: '0.78rem', color: 'var(--red-text)', marginTop: 4 }}>
                        {t('studentPortal.test_open_error')}
                    </div>
                )}
                {done && row.testMode === 'practice' && (
                    <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => onReviewDeck(row)}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: 8 }}
                    >
                        <BookOpen size={13} /> {t('tests.taking.review_deck_button')}
                    </button>
                )}
            </div>
            {!expired && !done && (
                <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onOpen(row)}
                    disabled={opening}
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '7px 14px',
                        borderRadius: 7,
                        background: 'var(--accent)',
                        color: 'var(--bg)',
                        fontWeight: 600,
                        fontSize: '0.85rem',
                        border: 'none',
                        cursor: opening ? 'default' : 'pointer',
                        flexShrink: 0,
                        whiteSpace: 'nowrap',
                    }}
                >
                    {opening ? (
                        <Loader2 size={13} style={{ animation: 'spin 1s linear infinite' }} />
                    ) : (
                        <ExternalLink size={13} />
                    )}
                    {opening ? t('studentPortal.test_opening') : t('studentPortal.test_open')}
                </button>
            )}
        </div>
    );
}

function EssayCard({ row, href, t }: { row: StudentEssayAssignmentSummary; href: string; t: TFunc }) {
    const now = new Date();
    const expired = !!row.expiresAt && new Date(row.expiresAt) <= now;
    const dueSoon =
        !expired && !!row.expiresAt && new Date(row.expiresAt).getTime() - now.getTime() < 24 * 60 * 60 * 1000;

    const chips: React.ReactNode[] = [];
    if (row.minWords && row.maxWords) {
        chips.push(
            <span key="words" style={chipStyle('var(--accent-soft)', 'var(--accent)')}>
                {t('studentPortal.essay_words', { min: row.minWords, max: row.maxWords })}
            </span>
        );
    } else if (row.minWords) {
        chips.push(
            <span key="words" style={chipStyle('var(--accent-soft)', 'var(--accent)')}>
                {t('studentPortal.essay_words_min', { min: row.minWords })}
            </span>
        );
    } else if (row.maxWords) {
        chips.push(
            <span key="words" style={chipStyle('var(--accent-soft)', 'var(--accent)')}>
                {t('studentPortal.essay_words_max', { max: row.maxWords })}
            </span>
        );
    }
    if (row.timeLimitMinutes) {
        chips.push(
            <span key="time" style={chipStyle('var(--bg-raised)', 'var(--yellow)')}>
                <Clock size={11} style={{ verticalAlign: 'middle', marginRight: 3 }} />
                {t('studentPortal.essay_time', { n: row.timeLimitMinutes })}
            </span>
        );
    }
    if (row.requireSEB) {
        chips.push(
            <span key="seb" style={chipStyle('var(--bg-raised)', 'var(--red)')}>
                <AlertTriangle size={11} style={{ verticalAlign: 'middle', marginRight: 3 }} />
                {t('studentPortal.essay_seb_required')}
            </span>
        );
    }

    return (
        <div
            style={{
                background: 'var(--bg)',
                border: '1px solid var(--border)',
                borderRadius: 10,
                padding: '14px 16px',
                display: 'flex',
                alignItems: 'flex-start',
                gap: 14,
            }}
        >
            <FileText
                size={18}
                style={{
                    color: row.submission ? 'var(--green-text)' : 'var(--accent-text)',
                    flexShrink: 0,
                    marginTop: 2,
                }}
            />
            <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: '0.95rem', marginBottom: 4 }}>{row.title}</div>
                {row.prompt && (
                    <div
                        style={{
                            fontSize: '0.82rem',
                            color: 'var(--text-muted)',
                            marginBottom: 6,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                        }}
                    >
                        {row.prompt}
                    </div>
                )}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: chips.length ? 8 : 0 }}>
                    {chips}
                </div>
                {row.submission && (
                    <div style={{ fontSize: '0.8rem', color: 'var(--green-text)', fontWeight: 500 }}>
                        {t('studentPortal.essay_submitted_words', {
                            date: new Date(row.submission.submittedAt).toLocaleDateString(),
                            wordCount: row.submission.wordCount,
                        })}
                    </div>
                )}
                {!row.submission && row.expiresAt && (
                    <div
                        style={{
                            fontSize: '0.8rem',
                            color: expired ? 'var(--red-text)' : dueSoon ? 'var(--yellow-text)' : 'var(--text-muted)',
                            fontWeight: dueSoon || expired ? 600 : 400,
                        }}
                    >
                        {expired
                            ? t('studentPortal.essay_expired')
                            : dueSoon
                              ? t('studentPortal.essay_due_soon')
                              : t('studentPortal.essay_due', {
                                    date: new Date(row.expiresAt).toLocaleDateString(),
                                })}
                    </div>
                )}
            </div>
            {!expired && !row.submission && (
                <a
                    href={href}
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '7px 14px',
                        borderRadius: 7,
                        background: 'var(--accent)',
                        color: 'var(--bg)',
                        fontWeight: 600,
                        fontSize: '0.85rem',
                        textDecoration: 'none',
                        flexShrink: 0,
                        whiteSpace: 'nowrap',
                    }}
                >
                    <ExternalLink size={13} />
                    {t('studentPortal.essay_open')}
                </a>
            )}
        </div>
    );
}

function chipStyle(bgVar: string, colorVar: string): React.CSSProperties {
    return {
        display: 'inline-flex',
        alignItems: 'center',
        background: bgVar,
        color: colorVar,
        borderRadius: 4,
        padding: '2px 7px',
        fontSize: '0.75rem',
        fontWeight: 500,
    };
}

function StatCard({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
    return (
        <div
            style={{
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border)',
                borderRadius: 10,
                padding: '14px 16px',
                display: 'flex',
                alignItems: 'center',
                gap: 10,
            }}
        >
            <div style={{ color: 'var(--accent-text)', flexShrink: 0 }}>{icon}</div>
            <div>
                <div style={{ fontSize: '1.1rem', fontWeight: 700 }}>{value}</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{label}</div>
            </div>
        </div>
    );
}

function Section({ title, id, children }: { title: string; id?: string; children: React.ReactNode }) {
    return (
        <div
            id={id}
            style={{
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border)',
                borderRadius: 12,
                padding: '18px 20px',
                scrollMarginTop: SECTION_SCROLL_MARGIN,
            }}
        >
            <h2
                style={{
                    margin: '0 0 14px',
                    fontSize: '0.9rem',
                    fontWeight: 600,
                    color: 'var(--text-muted)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                }}
            >
                {title}
            </h2>
            {children}
        </div>
    );
}
