import { Suspense, lazy, useMemo, useState, useEffect } from 'react';
import { Routes, Route, Navigate, useParams, useLocation, useSearchParams } from 'react-router-dom';
import { SECOND_MARKER_PARAM } from './utils/gradingQueue';
import Sidebar from './components/Layout/Sidebar';
import { usePlatform, useSettings, useStudents } from './context/AppContext';
import { MobileMenuContext } from './context/MobileMenuContext';
import { getTutorialSteps, withMobileDrawer } from './data/TutorialSteps';
import { isMobileViewport } from './hooks/usePageTour';
import { TourProvider } from './context/TourContext';
import { useTranslation } from 'react-i18next';
import { GraduationCap } from 'lucide-react';
import LandingPage from './pages/LandingPage';
import MigrationPrompt from './components/auth/MigrationPrompt';
import { OwnPortalGuard } from './components/auth/OwnPortalGuard';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import StudentTabRedirect from './components/Students/StudentTabRedirect';
import NotFoundPage from './pages/NotFoundPage';
import RouteSkeleton from './components/ui/RouteSkeleton';
import { AppShellSkeleton } from './components/ui/AppShellSkeleton';
import { TabbedPageSkeleton } from './components/ui/Skeleton';
import { PageViewLogger } from './components/ui/PageViewLogger';
import { SchoolHighlightsSync } from './components/ui/SchoolHighlightsSync';
import { isLocalMode } from './store/storage';
import { canOpenAdmin, resolveUserRole } from './utils/userRole';
import { RemountOnParam } from './components/ui/RemountOnParam';
import { LegacyRedirect } from './components/ui/LegacyRedirect';
import { progressPath } from './utils/progressTabs';
import { libraryPath } from './utils/libraryTabs';
import { dashboardPath } from './utils/dashboardTabs';
import { comparePath, peerAnalyticsPath, selfAssessPath, speakingPath } from './utils/rubricPaths';
import { useLongPressContextMenu } from './hooks/useLongPressContextMenu';
import { useRevealKeyboardFocus } from './hooks/useRevealKeyboardFocus';

// react-joyride only runs the onboarding tour inside the dashboard, never on the landing
// page — lazy so its ~800KB isn't parsed on every load. No default export, so re-wrap it.
const PageTour = lazy(() => import('./components/Tour/PageTour'));

const HomePage = lazy(() => import('./pages/HomePage'));
const RubricList = lazy(() => import('./pages/RubricList'));
const RubricBuilder = lazy(() => import('./pages/RubricBuilder'));
const RubricImportPage = lazy(() => import('./pages/RubricImportPage'));
const GradeStudent = lazy(() => import('./pages/GradeStudent'));
const RubricGradingQueuePage = lazy(() => import('./pages/RubricGradingQueuePage'));
const PeerReviewRosterPage = lazy(() => import('./pages/PeerReviewRosterPage'));
const StudentsPage = lazy(() => import('./pages/StudentsPage'));
const ExportPage = lazy(() => import('./pages/ExportPage'));
const StatisticsPage = lazy(() => import('./pages/StatisticsPage'));
const LibraryPage = lazy(() => import('./pages/LibraryPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const StudentWorkspacePage = lazy(() => import('./pages/StudentWorkspacePage'));
const ComparativeGrading = lazy(() => import('./pages/ComparativeGrading'));
const PeerReviewView = lazy(() => import('./pages/PeerReviewView'));
const PeerReviewAnalyticsPage = lazy(() => import('./pages/PeerReviewAnalyticsPage'));
const SelfAssessPage = lazy(() => import('./pages/SelfAssessPage'));
const SpeakingSession = lazy(() => import('./pages/SpeakingSession'));
const PrivacyPage = lazy(() => import('./pages/PrivacyPage'));
const ProgressPage = lazy(() => import('./pages/ProgressPage'));
const TestListPage = lazy(() => import('./pages/TestListPage'));
const TestBuilderPage = lazy(() => import('./pages/TestBuilderPage'));
const EssayListPage = lazy(() => import('./pages/EssayListPage'));
const EssayBuilderPage = lazy(() => import('./pages/EssayBuilderPage'));
const LiveWritingListPage = lazy(() => import('./pages/LiveWritingListPage'));
const LiveWritingSessionPage = lazy(() => import('./pages/LiveWritingSessionPage'));
const TestResultsPage = lazy(() => import('./pages/TestResultsPage'));
const TestScoreSheetPage = lazy(() => import('./pages/TestScoreSheetPage'));
const TestGradingQueuePage = lazy(() => import('./pages/TestGradingQueuePage'));
const LiveMonitorPage = lazy(() => import('./pages/LiveMonitorPage'));
const EssayDraftProjectorPage = lazy(() => import('./pages/EssayDraftProjectorPage'));
const StudentPortalPage = lazy(() => import('./pages/StudentPortalPage'));
const OnboardingPage = lazy(() => import('./pages/OnboardingPage'));
const AdminPage = lazy(() => import('./pages/AdminPage'));
const DocsPage = lazy(() => import('./pages/DocsPage'));
const MarketplacePage = lazy(() => import('./pages/MarketplacePage'));
const ModerationQueuePage = lazy(() => import('./pages/ModerationQueuePage'));
const ToGradePage = lazy(() => import('./pages/ToGradePage'));
const MessagesPage = lazy(() => import('./pages/MessagesPage'));
const FlashcardsPage = lazy(() => import('./pages/FlashcardsPage'));
const FlashcardDeckPage = lazy(() => import('./pages/FlashcardDeckPage'));
const StudentFlashcardStudyPage = lazy(() => import('./pages/StudentFlashcardStudyPage'));
const StudentPeerReviewPage = lazy(() => import('./pages/StudentPeerReviewPage'));
const StudentMarkedEssaysPage = lazy(() => import('./pages/StudentMarkedEssaysPage'));
const NewsFlashesPage = lazy(() => import('./pages/NewsFlashesPage'));

// Forces GradeStudent to remount when studentId changes so useState re-initialises.
function GradeStudentRoute() {
    const { studentId } = useParams();
    const [searchParams] = useSearchParams();
    // Grading a student and second-marking them edit different records, so switching between the
    // two (or between second markers) must start a fresh editor rather than carry the draft over.
    return <GradeStudent key={`${studentId}|${searchParams.get(SECOND_MARKER_PARAM) ?? ''}`} />;
}

function RouteAnnouncer() {
    const location = useLocation();
    const [msg, setMsg] = useState('');
    useEffect(() => {
        const id = setTimeout(() => setMsg(document.title), 50);
        return () => clearTimeout(id);
    }, [location.pathname]);
    return (
        <span role="status" aria-live="polite" aria-atomic="true" className="sr-only">
            {msg}
        </span>
    );
}

export default function App() {
    const { students } = useStudents();

    const { settings, updateSettings } = useSettings();
    const { showLanding, isCheckingSession, bootPhase, signOutFromDatabase, showMigrationPrompt } = usePlatform();

    const { t } = useTranslation();
    useLongPressContextMenu();
    useRevealKeyboardFocus();
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
    const location = useLocation();
    const isDashboardOverview =
        location.pathname === '/' && new URLSearchParams(location.search).get('tab') !== 'activity';
    const steps = useMemo(() => {
        const base = getTutorialSteps(t, { includeDashboardSteps: isDashboardOverview });
        return isMobileViewport() ? withMobileDrawer(base, setMobileMenuOpen) : base;
    }, [t, isDashboardOverview]);

    if (isCheckingSession) {
        return (
            <AppShellSkeleton statusText={t(bootPhase === 'hydrate' ? 'boot.loading_data' : 'boot.checking_session')} />
        );
    }

    if (showLanding) return <LandingPage />;

    if (settings.needsOnboarding) {
        return (
            <Suspense fallback={<TabbedPageSkeleton />}>
                <OnboardingPage />
            </Suspense>
        );
    }

    // Resolve student link regardless of role so new sign-ups (default role='user')
    // are auto-detected without requiring a manual admin role change.
    const linkedStudent = settings.userEmail
        ? (students.find((s) => s.email?.toLowerCase() === settings.userEmail!.toLowerCase()) ?? null)
        : null;

    // Student portal: explicit 'student' role OR email matches a student record for any
    // non-admin user (handles first-time sign-ins before the DB trigger can assign the role).
    // Local mode has no sign-in, so there the role setting alone decides (#623).
    const role = resolveUserRole(settings.userRole);
    const autoLinkStudent = linkedStudent !== null && role !== 'admin' && !(isLocalMode() && role === 'teacher');
    if (role === 'student' || autoLinkStudent) {
        if (!linkedStudent) {
            return (
                <main
                    style={{
                        minHeight: '100vh',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        background: 'var(--bg)',
                        flexDirection: 'column',
                        gap: 16,
                        padding: 24,
                        textAlign: 'center',
                    }}
                >
                    <GraduationCap size={40} style={{ color: 'var(--text-muted)', opacity: 0.5 }} />
                    <h1 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: 'var(--text)' }}>
                        {t('studentPortal.no_linked_account')}
                    </h1>
                    {settings.userEmail && (
                        <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                            {t('studentPortal.no_linked_account_signed_in_as', { email: settings.userEmail })}
                        </p>
                    )}
                    <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-muted)', maxWidth: 360 }}>
                        {settings.userEmail
                            ? t('studentPortal.no_linked_account_detail_email', { email: settings.userEmail })
                            : t('studentPortal.no_linked_account_detail')}
                    </p>
                    {isLocalMode() ? (
                        // Local mode has no account to sign out of, and the role lives in local settings;
                        // without this the role switch is a one-way lock-out (#623). This intentionally
                        // lands back on the teacher dashboard rather than a "signed out" state — local
                        // mode has no sign-in to begin with, so there's no clean signed-out screen to land
                        // on instead. Tracked as a known local-mode artefact under the #623 role-lockout
                        // work rather than fixed here (issue #709).
                        <button
                            className="btn btn-primary btn-sm"
                            onClick={() => updateSettings({ userRole: 'teacher' })}
                        >
                            {t('studentPortal.switch_back_to_teacher')}
                        </button>
                    ) : (
                        <button className="btn btn-secondary btn-sm" onClick={signOutFromDatabase}>
                            {t('studentPortal.sign_out')}
                        </button>
                    )}
                </main>
            );
        }

        return (
            <ErrorBoundary>
                <PageViewLogger />
                {/* No Sidebar/<main> shell here (unlike the teacher dashboard below) — each route
                    supplies its own `<main id="portal-main-content" tabIndex={-1}>` landmark so the skip link has
                    one consistent target. PrivacyPage already renders its own when given
                    studentPortalPath, so it isn't wrapped again here (that would double up the
                    landmark instead of fixing its absence). */}
                <a
                    href="#portal-main-content"
                    className="skip-nav"
                    onClick={(e) => {
                        // HashRouter would treat a bare fragment as a route and land on the 404
                        // page (F1). Stay on the route and move focus into the main landmark instead.
                        e.preventDefault();
                        document.getElementById('portal-main-content')?.focus();
                    }}
                >
                    {t('a11y.skip_to_content')}
                </a>
                <Suspense fallback={<RouteSkeleton />}>
                    <Routes>
                        <Route
                            path="/portal/:studentId"
                            element={
                                <OwnPortalGuard ownStudentId={linkedStudent.id}>
                                    <main id="portal-main-content" tabIndex={-1}>
                                        <StudentPortalPage />
                                    </main>
                                </OwnPortalGuard>
                            }
                        />
                        <Route
                            path="/portal/:studentId/marks"
                            element={
                                <OwnPortalGuard ownStudentId={linkedStudent.id}>
                                    <main id="portal-main-content" tabIndex={-1}>
                                        <StudentMarkedEssaysPage />
                                    </main>
                                </OwnPortalGuard>
                            }
                        />
                        <Route
                            path="/portal/:studentId/flashcards/:deckId"
                            element={
                                <OwnPortalGuard ownStudentId={linkedStudent.id}>
                                    <main id="portal-main-content" tabIndex={-1}>
                                        <StudentFlashcardStudyPage />
                                    </main>
                                </OwnPortalGuard>
                            }
                        />
                        <Route
                            path="/portal/:studentId/peer-review/:assignmentId"
                            element={
                                <OwnPortalGuard ownStudentId={linkedStudent.id}>
                                    <main id="portal-main-content" tabIndex={-1}>
                                        <StudentPeerReviewPage />
                                    </main>
                                </OwnPortalGuard>
                            }
                        />
                        <Route
                            path="/privacy"
                            element={<PrivacyPage studentPortalPath={`/portal/${linkedStudent.id}`} />}
                        />
                        <Route path="*" element={<Navigate to={`/portal/${linkedStudent.id}`} replace />} />
                    </Routes>
                </Suspense>
            </ErrorBoundary>
        );
    }

    const finishTutorial = () => {
        setMobileMenuOpen(false);
        updateSettings({ hasSeenTutorial: true });
    };

    return (
        <MobileMenuContext.Provider value={{ open: () => setMobileMenuOpen(true) }}>
            <TourProvider>
                <MigrationPrompt />
                <div className="app-layout">
                    <a
                        href="#main-content"
                        className="skip-nav"
                        onClick={(e) => {
                            // HashRouter would treat a bare fragment as a route and land on the 404
                            // page (F1). Stay on the route and move focus into the main landmark instead.
                            e.preventDefault();
                            document.getElementById('main-content')?.focus();
                        }}
                    >
                        {t('a11y.skip_to_content')}
                    </a>
                    {/* F17: never run the onboarding tour under the migration modal — the data-upload
                        decision comes first; the tour starts once the prompt is dismissed. */}
                    {!settings.hasSeenTutorial && !showMigrationPrompt && (
                        <ErrorBoundary fallback={null}>
                            <Suspense fallback={null}>
                                <PageTour
                                    steps={steps}
                                    run={!settings.hasSeenTutorial && !showMigrationPrompt}
                                    onFinish={finishTutorial}
                                    autoPlacement={false}
                                />
                            </Suspense>
                        </ErrorBoundary>
                    )}
                    <RouteAnnouncer />
                    <PageViewLogger />
                    <SchoolHighlightsSync />
                    <Sidebar mobileOpen={mobileMenuOpen} onMobileClose={() => setMobileMenuOpen(false)} />
                    <main className="main-area" id="main-content" tabIndex={-1}>
                        <ErrorBoundary>
                            <Suspense fallback={<RouteSkeleton />}>
                                <Routes>
                                    <Route path="/" element={<HomePage />} />
                                    <Route path="/rubrics" element={<RubricList />} />
                                    <Route path="/rubrics/new" element={<RubricBuilder />} />
                                    <Route path="/rubrics/import/:code" element={<RubricImportPage />} />
                                    <Route path="/rubrics/:rubricId" element={<RubricBuilder />} />
                                    <Route path="/rubrics/:rubricId/grade" element={<RubricGradingQueuePage />} />
                                    <Route path="/rubrics/:rubricId/grade/:studentId" element={<GradeStudentRoute />} />
                                    <Route path="/rubrics/:rubricId/peer-review" element={<PeerReviewRosterPage />} />
                                    <Route
                                        path="/rubrics/:rubricId/peer-review/:studentId"
                                        element={<PeerReviewView />}
                                    />
                                    <Route
                                        path="/rubrics/:rubricId/peer-analytics"
                                        element={<PeerReviewAnalyticsPage />}
                                    />
                                    <Route
                                        path="/peer-analytics/:rubricId"
                                        element={<LegacyRedirect to={(p) => peerAnalyticsPath(p.rubricId ?? '')} />}
                                    />
                                    <Route
                                        path="/rubrics/:rubricId/self-assess/:studentId"
                                        element={
                                            <LegacyRedirect
                                                to={(p) => selfAssessPath(p.rubricId ?? '', p.studentId ?? '')}
                                            />
                                        }
                                    />
                                    <Route
                                        path="/rubrics/:rubricId/speaking/:studentId"
                                        element={<SpeakingSession />}
                                    />
                                    <Route
                                        path="/speaking/:rubricId/:studentId"
                                        element={
                                            <LegacyRedirect
                                                to={(p) => speakingPath(p.rubricId ?? '', p.studentId ?? '')}
                                            />
                                        }
                                    />
                                    <Route path="/rubrics/:rubricId/compare" element={<ComparativeGrading />} />
                                    <Route
                                        path="/rubrics/:rubricId/compare/:classId"
                                        element={<ComparativeGrading />}
                                    />
                                    <Route
                                        path="/grade-comparative/:classId/:rubricId"
                                        element={
                                            <LegacyRedirect
                                                to={(p) =>
                                                    comparePath(
                                                        p.rubricId ?? '',
                                                        p.classId === 'all' ? undefined : p.classId
                                                    )
                                                }
                                            />
                                        }
                                    />
                                    <Route path="/students" element={<StudentsPage />} />
                                    <Route path="/students/:id" element={<StudentWorkspacePage />} />
                                    <Route path="/students/:id/self-assess/:rubricId" element={<SelfAssessPage />} />
                                    <Route
                                        path="/students/:id/cefr-overview"
                                        element={<StudentTabRedirect tab="cefr" />}
                                    />
                                    <Route
                                        path="/students/:id/learning-path"
                                        element={<StudentTabRedirect tab="path" />}
                                    />
                                    <Route path="/progress" element={<ProgressPage />} />
                                    <Route
                                        path="/cefr-overview"
                                        element={<LegacyRedirect to={() => progressPath('cefr')} />}
                                    />
                                    <Route
                                        path="/students/:id/grammar-overview"
                                        element={<StudentTabRedirect tab="grammar" />}
                                    />
                                    <Route
                                        path="/grammar-overview"
                                        element={<LegacyRedirect to={() => progressPath('grammar')} />}
                                    />
                                    <Route
                                        path="/vocabulary"
                                        element={<LegacyRedirect to={() => progressPath('vocabulary')} />}
                                    />
                                    <Route path="/tests" element={<TestListPage />} />
                                    <Route
                                        path="/tests/new"
                                        element={
                                            <RemountOnParam param="testId">
                                                <TestBuilderPage />
                                            </RemountOnParam>
                                        }
                                    />
                                    <Route
                                        path="/tests/:testId"
                                        element={
                                            <RemountOnParam param="testId">
                                                <TestBuilderPage />
                                            </RemountOnParam>
                                        }
                                    />
                                    <Route path="/tests/:testId/results/:studentTestId" element={<TestResultsPage />} />
                                    <Route path="/tests/:testId/grade" element={<TestGradingQueuePage />} />
                                    <Route
                                        path="/tests/:testId/monitor"
                                        element={
                                            <RemountOnParam param="testId">
                                                <LiveMonitorPage kind="test" />
                                            </RemountOnParam>
                                        }
                                    />
                                    <Route path="/tests/:testId/scores" element={<TestScoreSheetPage />} />
                                    <Route path="/essays" element={<EssayListPage />} />
                                    <Route
                                        path="/essays/new"
                                        element={
                                            <RemountOnParam param="teacherKey">
                                                <EssayBuilderPage />
                                            </RemountOnParam>
                                        }
                                    />
                                    <Route
                                        path="/essays/:teacherKey"
                                        element={
                                            <RemountOnParam param="teacherKey">
                                                <EssayBuilderPage />
                                            </RemountOnParam>
                                        }
                                    />
                                    <Route
                                        path="/essays/:teacherKey/monitor"
                                        element={
                                            <RemountOnParam param="teacherKey">
                                                <LiveMonitorPage kind="essay" />
                                            </RemountOnParam>
                                        }
                                    />
                                    <Route
                                        path="/essays/:teacherKey/monitor/project/:studentId"
                                        element={<EssayDraftProjectorPage />}
                                    />
                                    <Route path="/live" element={<LiveWritingListPage />} />
                                    <Route path="/live/new" element={<LiveWritingSessionPage />} />
                                    <Route path="/live/:sessionId" element={<LiveWritingSessionPage />} />
                                    <Route path="/flashcards" element={<FlashcardsPage />} />
                                    <Route path="/flashcards/:id" element={<FlashcardDeckPage />} />
                                    <Route path="/news-flashes" element={<NewsFlashesPage />} />
                                    <Route path="/portal/:studentId" element={<StudentPortalPage />} />
                                    <Route path="/portal/:studentId/marks" element={<StudentMarkedEssaysPage />} />
                                    <Route
                                        path="/portal/:studentId/flashcards/:deckId"
                                        element={<StudentFlashcardStudyPage />}
                                    />
                                    <Route
                                        path="/portal/:studentId/peer-review/:assignmentId"
                                        element={<StudentPeerReviewPage />}
                                    />
                                    <Route
                                        path="/attachments"
                                        element={<LegacyRedirect to={() => libraryPath('attachments')} />}
                                    />
                                    <Route path="/export" element={<ExportPage />} />
                                    <Route path="/statistics" element={<StatisticsPage />} />
                                    <Route
                                        path="/activity-dashboard"
                                        element={<LegacyRedirect to={() => dashboardPath('activity')} />}
                                    />
                                    <Route path="/second-marking" element={<ModerationQueuePage />} />
                                    <Route
                                        path="/moderation"
                                        element={<LegacyRedirect to={() => '/second-marking'} />}
                                    />
                                    <Route path="/to-grade" element={<ToGradePage />} />
                                    <Route
                                        path="/notifications"
                                        element={<LegacyRedirect to={() => '/messages?notifications=open'} />}
                                    />
                                    <Route path="/messages" element={<MessagesPage />} />
                                    <Route path="/library" element={<LibraryPage />} />
                                    <Route
                                        path="/comments"
                                        element={<LegacyRedirect to={() => libraryPath('comments')} />}
                                    />
                                    <Route
                                        path="/question-bank"
                                        element={<LegacyRedirect to={() => libraryPath('questions')} />}
                                    />
                                    <Route path="/marketplace" element={<MarketplacePage />} />
                                    <Route path="/settings" element={<SettingsPage />} />
                                    <Route
                                        path="/admin"
                                        element={
                                            // A non-admin opening /admin directly gets the standard
                                            // not-found page (stays on the URL, explains + offers
                                            // Back/Dashboard recovery) instead of a silent redirect
                                            // that lands on / with no explanation.
                                            canOpenAdmin(settings.userRole, isLocalMode()) ? (
                                                <AdminPage />
                                            ) : (
                                                <NotFoundPage />
                                            )
                                        }
                                    />
                                    <Route path="/docs" element={<DocsPage />} />
                                    <Route path="/privacy" element={<PrivacyPage />} />
                                    <Route path="*" element={<NotFoundPage />} />
                                </Routes>
                            </Suspense>
                        </ErrorBoundary>
                    </main>
                </div>
            </TourProvider>
        </MobileMenuContext.Provider>
    );
}
