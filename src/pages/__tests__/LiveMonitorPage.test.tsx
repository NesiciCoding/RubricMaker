import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest';
import { MemoryRouter, Routes, Route, createMemoryRouter, RouterProvider } from 'react-router-dom';
import { createClient } from '@supabase/supabase-js';
import type { Student, Test } from '../../types';
import LiveMonitorPage from '../LiveMonitorPage';
import { __resetMonitorClientForTests } from '../../utils/monitorClient';

interface MockChannel {
    on: ReturnType<typeof vi.fn>;
    subscribe: ReturnType<typeof vi.fn>;
    send: ReturnType<typeof vi.fn>;
    handlers: Record<string, (msg: { payload: unknown }) => void>;
}

const mockSend = vi.fn();
const channels: MockChannel[] = [];
const mockClient = {
    channel: vi.fn(() => {
        const channel: MockChannel = {
            on: vi.fn(),
            subscribe: vi.fn().mockReturnThis(),
            send: mockSend,
            handlers: {},
        };
        channel.on.mockImplementation(
            (_type: string, opts: { event: string }, cb: (msg: { payload: unknown }) => void) => {
                channel.handlers[opts.event] = cb;
                return channel;
            }
        );
        channels.push(channel);
        return channel;
    }),
    removeChannel: vi.fn(),
};

vi.mock('@supabase/supabase-js', () => ({
    createClient: vi.fn(() => mockClient),
}));

const mockShowToast = vi.fn();
const mockSetPlacementOverride = vi.fn();

vi.mock('../../hooks/useToast', () => ({
    useToast: () => ({ showToast: mockShowToast }),
}));

let mockHasDb = false;
let mockSupabaseConfig: { supabaseUrl: string; supabaseAnonKey: string } | null = null;

vi.mock('../../hooks/useDbStatus', () => ({
    useDbStatus: () => ({ isConnected: mockHasDb }),
}));

// A colleague can assign a test too (#1061's "Check that LiveMonitorPage works when a co-teacher
// assigned the test") — the assignment row is owned by the test's owner either way. Own test wins
// by default so every existing test below (which always supplies one) is unaffected; one test
// overrides this to resolve a test that's absent from mockUseApp.tests at all.
let mockSharedTest: Test | undefined;
vi.mock('../../hooks/useSharedMaterials', () => ({
    useOwnOrSharedItem: (_kind: string, _id: string | undefined, own: Test | undefined) => ({
        item: own ?? mockSharedTest,
        entry: undefined,
        loading: false,
    }),
}));

vi.mock('../../services/database', () => ({
    loadSupabaseConfig: () => mockSupabaseConfig,
}));

let mockUseApp: Record<string, unknown> & { settings?: Record<string, unknown>; updateSettings?: Mock };

vi.mock('../../context/AppContext', () => ({
    useRoster: () => mockUseApp,
    useStudents: () => mockUseApp,
    useClasses: () => mockUseApp,
    useGrading: () => mockUseApp,
    useAuthoring: () => mockUseApp,
    useAssessment: () => mockUseApp,
    useEssays: () => mockUseApp,
    useFlashcards: () => mockUseApp,
    useSettings: () => mockUseApp,
    usePlatform: () => mockUseApp,
}));

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: Record<string, unknown>) => {
            if (opts && 'index' in opts) return `${key} ${opts.index}`;
            if (opts && 'count' in opts) return `${key} (${opts.count})`;
            if (opts && 'name' in opts) return `${key}: ${opts.name}`;
            if (opts && 'title' in opts) return `${key}: ${opts.title}`;
            return key;
        },
        i18n: { language: 'en' },
    }),
}));

const mockTest: Test = {
    id: 'test-1',
    name: 'Vocabulary Quiz',
    questions: [],
    requireSEB: false,
    shuffleQuestions: false,
    createdAt: '2026-01-01T00:00:00.000Z',
};

const mockStudent: Student = { id: 'student-1', name: 'Alice', classId: 'class-1' };

function renderPage(initialEntries: string[]) {
    return render(
        <MemoryRouter initialEntries={initialEntries}>
            <Routes>
                <Route path="/tests/:testId/monitor" element={<LiveMonitorPage kind="test" />} />
                <Route path="/essays/:assignmentId/monitor" element={<LiveMonitorPage kind="essay" />} />
            </Routes>
        </MemoryRouter>
    );
}

/** Flush the teacher-key lookup so the grid drops its loading skeleton and renders the roster. */
async function settleTeacherKeys() {
    await act(async () => {});
}

describe('LiveMonitorPage', () => {
    beforeEach(() => {
        mockHasDb = false;
        mockSupabaseConfig = null;
        mockSharedTest = undefined;
        mockUseApp = {
            settings: { theme: 'dark', overdueReminderThreshold: 7 },
            updateSettings: vi.fn(),
            students: [mockStudent],
            studentRubrics: [],
            tests: [mockTest],
            studentTests: [
                {
                    id: 'st-1',
                    testId: 'test-1',
                    studentId: 'student-1',
                    answers: [],
                    status: 'in_progress',
                    startedAt: '2026-01-01T00:00:00.000Z',
                    events: [],
                },
            ],
            classes: [],
            essayAssignments: [],
            fetchEssayAssignmentByKey: vi.fn().mockResolvedValue(null),
            fetchEssaySubmissions: vi.fn().mockResolvedValue([]),
            fetchAllEssaySubmissions: vi.fn().mockResolvedValue([]),
            fetchTestAssignmentTeacherKeys: vi.fn().mockResolvedValue({}),
            setPlacementOverride: mockSetPlacementOverride,
        };
        channels.length = 0;
        __resetMonitorClientForTests();
        mockSend.mockClear();
        mockShowToast.mockClear();
        mockSetPlacementOverride.mockClear();
        mockSetPlacementOverride.mockResolvedValue(undefined);
    });

    afterEach(() => {
        vi.clearAllMocks();
        vi.useRealTimers();
    });

    it('renders an explainer without attempting a subscription when no database is configured', () => {
        renderPage(['/tests/test-1/monitor']);

        expect(screen.getByText('tests.monitor.no_database_title')).toBeInTheDocument();
        expect(screen.getByText('tests.monitor.noDatabase')).toBeInTheDocument();
        expect(mockClient.channel).not.toHaveBeenCalled();
    });

    it('shows the not-found state for an unknown test', () => {
        mockHasDb = true;
        mockSupabaseConfig = { supabaseUrl: 'https://example.supabase.co', supabaseAnonKey: 'anon-key' };

        renderPage(['/tests/unknown-test/monitor']);

        expect(screen.getByText('tests.monitor.not_found')).toBeInTheDocument();
    });

    it('opens the monitor for a test a colleague assigned, not just my own (#1061)', () => {
        mockHasDb = true;
        mockSupabaseConfig = { supabaseUrl: 'https://example.supabase.co', supabaseAnonKey: 'anon-key' };
        mockUseApp = { ...mockUseApp, tests: [mockTest], studentTests: [] };
        mockSharedTest = { ...mockTest, id: 'colleague-test', name: "Ann's Quiz" };

        renderPage(['/tests/colleague-test/monitor']);

        expect(screen.queryByText('tests.monitor.not_found')).not.toBeInTheDocument();
    });

    describe('with database configured', () => {
        beforeEach(() => {
            mockHasDb = true;
            mockSupabaseConfig = { supabaseUrl: 'https://example.supabase.co', supabaseAnonKey: 'anon-key' };
        });

        it('opens the realtime client on an isolated storage key with persistence/refresh disabled', () => {
            renderPage(['/tests/test-1/monitor']);

            expect(createClient).toHaveBeenCalledWith('https://example.supabase.co', 'anon-key', {
                auth: { persistSession: false, autoRefreshToken: false, storageKey: 'rm_monitor_ephemeral' },
            });
        });

        it('spreads a large roster over several sockets so no socket exceeds the channel cap', async () => {
            const roster: Student[] = Array.from({ length: 120 }, (_, i) => ({
                ...mockStudent,
                id: `student-${i}`,
                name: `Student ${i}`,
            }));
            mockUseApp = {
                ...mockUseApp,
                students: roster,
                studentTests: [],
                fetchTestAssignmentTeacherKeys: vi
                    .fn()
                    .mockResolvedValue(Object.fromEntries(roster.map((st, i) => [st.id, `key-${i}`]))),
            };

            renderPage(['/tests/test-1/monitor']);
            await settleTeacherKeys();

            const storageKeys = vi
                .mocked(createClient)
                .mock.calls.map((call) => (call[2] as { auth: { storageKey: string } }).auth.storageKey);
            expect(new Set(storageKeys)).toEqual(
                new Set(['rm_monitor_ephemeral', 'rm_monitor_ephemeral_1', 'rm_monitor_ephemeral_2'])
            );
            expect(mockClient.channel).toHaveBeenCalledWith('monitor:test:key-0');
            expect(mockClient.channel).toHaveBeenCalledWith('monitor:test:key-119');
        });

        it('toggles hide-names so the student row shows an anonymised label', async () => {
            renderPage(['/tests/test-1/monitor']);
            await settleTeacherKeys();

            expect(screen.getAllByText('Alice').length).toBeGreaterThan(0);

            fireEvent.click(screen.getByText('tests.monitor.hideNames'));

            expect(screen.queryByText('Alice')).not.toBeInTheDocument();
            expect(screen.getAllByText('tests.monitor.anonymous_student 1').length).toBeGreaterThan(0);

            fireEvent.click(screen.getByText('tests.monitor.show_names'));

            expect(screen.getAllByText('Alice').length).toBeGreaterThan(0);
        });

        it('persists the student and class progress toggles to settings', async () => {
            renderPage(['/tests/test-1/monitor']);
            await settleTeacherKeys();

            const studentToggle = screen.getByRole('button', { name: 'tests.monitor.progress_toggle' });
            const classToggle = screen.getByRole('button', { name: 'tests.monitor.class_progress_toggle' });
            expect(studentToggle).toHaveAttribute('aria-pressed', 'false');
            expect(classToggle).toHaveAttribute('aria-pressed', 'false');

            fireEvent.click(studentToggle);
            expect(mockUseApp.updateSettings).toHaveBeenCalledWith({ monitorShowStudentProgress: true });
            fireEvent.click(classToggle);
            expect(mockUseApp.updateSettings).toHaveBeenCalledWith({ monitorShowClassProgress: true });
        });

        it('renders the progress column and class row when the settings are on', async () => {
            mockUseApp = {
                ...mockUseApp,
                settings: { ...mockUseApp.settings, monitorShowStudentProgress: true, monitorShowClassProgress: true },
                tests: [
                    {
                        ...mockTest,
                        questions: [{ id: 'q1', prompt: 'p', type: 'open', points: 1 }],
                    },
                ],
            };
            renderPage(['/tests/test-1/monitor']);
            await settleTeacherKeys();

            expect(screen.getByRole('button', { name: 'tests.monitor.progress_toggle' })).toHaveAttribute(
                'aria-pressed',
                'true'
            );
            expect(screen.getByText('tests.monitor.grid.progress')).toBeInTheDocument();
            expect(screen.getByText('tests.monitor.grid.class_progress')).toBeInTheDocument();
        });

        it('hides the progress toggles on the essay monitor', async () => {
            mockUseApp.fetchEssayAssignmentByKey = vi
                .fn()
                .mockResolvedValue({ rubricId: 'r1', studentId: 'student-1', title: 'Essay' });
            renderPage(['/essays/assign-1/monitor']);
            await act(async () => {});

            expect(screen.queryByText('tests.monitor.progress_toggle')).not.toBeInTheDocument();
        });

        it('drops the proctoring key hint when single-key shortcuts are off (WCAG 2.1.4)', async () => {
            const fetchEssay = vi.fn().mockResolvedValue({ rubricId: 'r1', studentId: 'student-1', title: 'Essay' });
            mockUseApp.fetchEssayAssignmentByKey = fetchEssay;
            const { unmount } = renderPage(['/essays/assign-1/monitor']);
            await act(async () => {});
            expect(screen.getByTestId('monitor-shortcuts-hint')).toBeInTheDocument();
            unmount();

            mockUseApp = {
                ...mockUseApp,
                settings: { ...mockUseApp.settings, characterKeyShortcuts: false },
                fetchEssayAssignmentByKey: fetchEssay,
            };
            renderPage(['/essays/assign-1/monitor']);
            await act(async () => {});
            expect(screen.queryByTestId('monitor-shortcuts-hint')).not.toBeInTheDocument();
        });

        describe('pace, stall, status and milestone signals', () => {
            const mcQuestion = (id: string) => ({
                id,
                type: 'multiple-choice' as const,
                points: 1,
                prompt: id,
                options: [
                    { id: 'a', text: 'Wrong', isCorrect: false },
                    { id: 'b', text: 'Right', isCorrect: true },
                ],
            });
            const fourQuestionTest: Test = {
                ...mockTest,
                questions: ['q1', 'q2', 'q3', 'q4'].map(mcQuestion),
            };
            const attempt = (studentId: string, answers: { questionId: string; response: string }[]) => ({
                id: `st-${studentId}`,
                testId: 'test-1',
                studentId,
                answers,
                status: 'in_progress' as const,
                startedAt: '2026-01-01T00:00:00.000Z',
                events: [],
            });

            it('does not count a cleared answer as progress in the class triage strip', async () => {
                mockUseApp = {
                    ...mockUseApp,
                    tests: [fourQuestionTest],
                    studentTests: [attempt('student-1', [{ questionId: 'q1', response: '' }])],
                };
                renderPage(['/tests/test-1/monitor']);
                await settleTeacherKeys();

                // Started, but nothing is answered: "not writing", not progress 1.
                expect(screen.getByTestId('monitor-triage-not_writing')).not.toBeDisabled();
            });

            it('persists each new toggle to settings', async () => {
                renderPage(['/tests/test-1/monitor']);
                await settleTeacherKeys();
                fireEvent.click(screen.getByRole('button', { name: 'tests.monitor.pace_toggle' }));
                expect(mockUseApp.updateSettings).toHaveBeenCalledWith({ monitorShowPace: true });
                fireEvent.click(screen.getByRole('button', { name: 'tests.monitor.status_summary_toggle' }));
                expect(mockUseApp.updateSettings).toHaveBeenCalledWith({ monitorShowStatusSummary: true });
                fireEvent.click(screen.getByRole('button', { name: 'tests.monitor.milestones_toggle' }));
                expect(mockUseApp.updateSettings).toHaveBeenCalledWith({ monitorShowMilestones: true });
                fireEvent.click(screen.getByRole('button', { name: 'tests.monitor.stall_toggle' }));
                expect(mockUseApp.updateSettings).toHaveBeenCalledWith({ monitorFlagStalled: true });
                expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
                expect(screen.queryByRole('button', { name: 'tests.monitor.writing_pace_toggle' })).toBeNull();
            });

            it('clamps the stall threshold the teacher types', async () => {
                mockUseApp = { ...mockUseApp, settings: { ...mockUseApp.settings, monitorFlagStalled: true } };
                renderPage(['/tests/test-1/monitor']);
                await settleTeacherKeys();
                const input = screen.getByRole('spinbutton');
                expect(input).toHaveValue(4);
                fireEvent.change(input, { target: { value: '90' } });
                expect(mockUseApp.updateSettings).toHaveBeenCalledWith({ monitorStallMinutes: 30 });
                mockUseApp.updateSettings?.mockClear();
                fireEvent.change(input, { target: { value: '' } });
                expect(mockUseApp.updateSettings).not.toHaveBeenCalled();
            });

            it('flags a connected student whose answers stop changing, and clears it on progress', async () => {
                vi.useFakeTimers();
                const start = new Date('2026-06-13T10:00:00.000Z').getTime();
                vi.setSystemTime(start);
                mockUseApp = {
                    ...mockUseApp,
                    settings: { ...mockUseApp.settings, monitorFlagStalled: true, monitorStallMinutes: 2 },
                    tests: [fourQuestionTest],
                    studentTests: [attempt('student-1', [])],
                };
                renderPage(['/tests/test-1/monitor']);
                await settleTeacherKeys();
                const ch = channels[0];
                const heartbeatAt = (ms: number) =>
                    act(() => {
                        vi.setSystemTime(ms);
                        ch.handlers.event({
                            payload: { type: 'heartbeat', at: new Date(ms).toISOString(), value: 'active' },
                        });
                        vi.advanceTimersByTime(5_000);
                    });
                act(() => {
                    ch.handlers.snapshot({ payload: { answers: { q1: 'b' } } });
                    vi.advanceTimersByTime(300);
                });
                heartbeatAt(start + 60_000);
                expect(screen.queryByText(/tests\.monitor\.stalled_badge/)).toBeNull();
                heartbeatAt(start + 150_000);
                expect(screen.getByText('tests.monitor.stalled_badge (2)')).toBeInTheDocument();

                // The same answers again (e.g. a generator field changing) is not progress…
                act(() => {
                    ch.handlers.snapshot({ payload: { answers: { q1: 'b' } } });
                    vi.advanceTimersByTime(300);
                });
                expect(screen.getByText('tests.monitor.stalled_badge (2)')).toBeInTheDocument();
                // …but a new answer is.
                act(() => {
                    ch.handlers.snapshot({ payload: { answers: { q1: 'b', q2: 'a' } } });
                    vi.advanceTimersByTime(300);
                });
                heartbeatAt(start + 160_000);
                expect(screen.queryByText(/tests\.monitor\.stalled_badge/)).toBeNull();
            });

            it('does not flag a student who has answered every question', async () => {
                vi.useFakeTimers();
                const start = new Date('2026-06-13T10:00:00.000Z').getTime();
                vi.setSystemTime(start);
                mockUseApp = {
                    ...mockUseApp,
                    settings: { ...mockUseApp.settings, monitorFlagStalled: true, monitorStallMinutes: 1 },
                    tests: [{ ...mockTest, questions: [mcQuestion('q1')] }],
                    studentTests: [attempt('student-1', [])],
                };
                renderPage(['/tests/test-1/monitor']);
                await settleTeacherKeys();
                const ch = channels[0];
                act(() => {
                    ch.handlers.snapshot({ payload: { answers: { q1: 'b' } } });
                    vi.advanceTimersByTime(300);
                });
                act(() => {
                    vi.setSystemTime(start + 120_000);
                    ch.handlers.event({
                        payload: { type: 'heartbeat', at: new Date(start + 120_000).toISOString(), value: 'active' },
                    });
                    vi.advanceTimersByTime(5_000);
                });
                expect(screen.queryByText(/tests\.monitor\.stalled_badge/)).toBeNull();
            });

            it('shows pace against the class and a status summary per student', async () => {
                const students: Student[] = [
                    { id: 's-a', name: 'Ann', classId: 'class-1' },
                    { id: 's-b', name: 'Ben', classId: 'class-1' },
                    { id: 's-c', name: 'Cas', classId: 'class-1' },
                ];
                mockUseApp = {
                    ...mockUseApp,
                    settings: { ...mockUseApp.settings, monitorShowPace: true, monitorShowStatusSummary: true },
                    students,
                    tests: [fourQuestionTest],
                    studentTests: [
                        attempt('s-a', []),
                        attempt('s-b', [
                            { questionId: 'q1', response: 'b' },
                            { questionId: 'q2', response: 'a' },
                        ]),
                        attempt('s-c', [
                            { questionId: 'q1', response: 'b' },
                            { questionId: 'q2', response: 'b' },
                            { questionId: 'q3', response: 'b' },
                            { questionId: 'q4', response: 'b' },
                        ]),
                    ],
                };
                renderPage(['/tests/test-1/monitor']);
                await settleTeacherKeys();
                // Badge in the summary row, icon in the grid row.
                expect(screen.getByText('tests.monitor.pace.behind', { selector: 'span.badge' })).toBeInTheDocument();
                expect(screen.getByText('tests.monitor.pace.ahead', { selector: 'span.badge' })).toBeInTheDocument();
                expect(screen.getByRole('img', { name: 'tests.monitor.pace.on_pace' })).toBeInTheDocument();
                const summaries = screen.getAllByTestId('monitor-status-summary').map((el) => el.textContent);
                expect(summaries).toEqual(
                    expect.arrayContaining([
                        'tests.monitor.summary.done · tests.monitor.pace.behind',
                        'tests.monitor.summary.done · tests.monitor.summary.correct · tests.monitor.pace.on_pace',
                    ])
                );
            });

            it('passes the milestone setting to the grid', async () => {
                mockUseApp = {
                    ...mockUseApp,
                    settings: { ...mockUseApp.settings, monitorShowMilestones: true },
                    tests: [fourQuestionTest],
                };
                renderPage(['/tests/test-1/monitor']);
                await settleTeacherKeys();
                expect(screen.getByRole('button', { name: 'tests.monitor.milestones_toggle' })).toHaveAttribute(
                    'aria-pressed',
                    'true'
                );
                expect(screen.getByText('tests.monitor.grid.milestone_halfway')).toBeInTheDocument();
                expect(screen.getByText('tests.monitor.grid.milestone_final')).toBeInTheDocument();
            });

            it('tracks essay writing pace from snapshot word counts', async () => {
                vi.useFakeTimers({ shouldAdvanceTime: true });
                const start = new Date('2026-06-13T10:00:00.000Z').getTime();
                vi.setSystemTime(start);
                mockUseApp = {
                    ...mockUseApp,
                    settings: { ...mockUseApp.settings, monitorShowWritingPace: true },
                    fetchEssayAssignmentByKey: vi
                        .fn()
                        .mockResolvedValue({ rubricId: 'r1', studentId: 'student-1', title: 'My Essay' }),
                };
                renderPage(['/essays/assn-1/monitor']);
                await screen.findByText('tests.monitor.title_essay: My Essay');
                await waitFor(() => expect(channels.length).toBeGreaterThan(0));
                const ch = channels[0];
                expect(screen.getByRole('button', { name: 'tests.monitor.writing_pace_toggle' })).toHaveAttribute(
                    'aria-pressed',
                    'true'
                );
                act(() => {
                    ch.handlers.snapshot({ payload: { text: 'a', wordCount: 0 } });
                    vi.advanceTimersByTime(300);
                });
                act(() => {
                    vi.setSystemTime(start + 120_000);
                    ch.handlers.snapshot({ payload: { text: 'b', wordCount: 40 } });
                    vi.advanceTimersByTime(5_000);
                });
                // 40 words in a little over two minutes (the refresh tick lands a few seconds later).
                expect(screen.getByText(/^tests\.monitor\.draft\.wpm \((19|20)\)$/)).toBeInTheDocument();
                expect(screen.getByText(/^tests\.monitor\.draft\.last_typed_seconds \(\d\)$/)).toBeInTheDocument();
            });
        });

        it('reflects presence based on heartbeat age using fake timers', async () => {
            vi.useFakeTimers();

            mockUseApp = {
                ...mockUseApp,
                studentTests: [
                    {
                        id: 'st-1',
                        testId: 'test-1',
                        studentId: 'student-1',
                        answers: [],
                        status: 'in_progress',
                        startedAt: '2026-06-13T10:00:00.000Z',
                        events: [{ type: 'heartbeat', at: '2026-06-13T10:00:00.000Z', value: 'active' }],
                    },
                ],
            };

            const fixedNow = new Date('2026-06-13T10:00:00.000Z');
            vi.setSystemTime(fixedNow);

            renderPage(['/tests/test-1/monitor']);
            await settleTeacherKeys();

            expect(screen.getByText('tests.monitor.presence.active')).toBeInTheDocument();

            // Advance past the idle threshold (90s) and let the periodic re-render tick.
            act(() => {
                vi.setSystemTime(new Date(fixedNow.getTime() + 95_000));
                vi.advanceTimersByTime(5_000);
            });

            expect(screen.getByText('tests.monitor.presence.disconnected')).toBeInTheDocument();

            vi.useRealTimers();
        });

        it('announces a student dropping out through the polite live region, once', async () => {
            vi.useFakeTimers();

            mockUseApp = {
                ...mockUseApp,
                studentTests: [
                    {
                        id: 'st-1',
                        testId: 'test-1',
                        studentId: 'student-1',
                        answers: [],
                        status: 'in_progress',
                        startedAt: '2026-06-13T10:00:00.000Z',
                        events: [{ type: 'heartbeat', at: '2026-06-13T10:00:00.000Z', value: 'active' }],
                    },
                ],
            };

            const fixedNow = new Date('2026-06-13T10:00:00.000Z');
            vi.setSystemTime(fixedNow);

            renderPage(['/tests/test-1/monitor']);
            await settleTeacherKeys();

            const announcer = screen.getByTestId('monitor-connection-announcer');
            expect(announcer).toHaveAttribute('role', 'status');
            expect(announcer).toHaveAttribute('aria-live', 'polite');
            expect(announcer).toBeEmptyDOMElement();

            act(() => {
                vi.setSystemTime(new Date(fixedNow.getTime() + 95_000));
                vi.advanceTimersByTime(5_000);
            });

            expect(announcer.textContent).toContain('tests.monitor.signal.announce_lost');

            vi.useRealTimers();
        });

        it('flags a submission made after the due date as late', async () => {
            mockUseApp = {
                ...mockUseApp,
                tests: [{ ...mockTest, dueDate: '2026-06-01T00:00:00.000Z' }],
                studentTests: [
                    {
                        id: 'st-1',
                        testId: 'test-1',
                        studentId: 'student-1',
                        answers: [],
                        status: 'submitted',
                        startedAt: '2026-06-01T00:00:00.000Z',
                        submittedAt: '2026-06-02T00:00:00.000Z',
                        events: [],
                    },
                ],
            };

            renderPage(['/tests/test-1/monitor']);
            await settleTeacherKeys();

            expect(screen.getByTitle('tests.monitor.status.late')).toBeInTheDocument();
        });

        it('does not flag an on-time submission as late', async () => {
            mockUseApp = {
                ...mockUseApp,
                tests: [{ ...mockTest, dueDate: '2026-06-01T00:00:00.000Z' }],
                studentTests: [
                    {
                        id: 'st-1',
                        testId: 'test-1',
                        studentId: 'student-1',
                        answers: [],
                        status: 'submitted',
                        startedAt: '2026-05-31T00:00:00.000Z',
                        submittedAt: '2026-05-31T12:00:00.000Z',
                        events: [],
                    },
                ],
            };

            renderPage(['/tests/test-1/monitor']);
            await settleTeacherKeys();

            expect(screen.queryByTitle('tests.monitor.status.late')).not.toBeInTheDocument();
            expect(screen.getByTitle('tests.monitor.status.submitted')).toBeInTheDocument();
        });

        it('uses the resolved teacher key as the channel name', async () => {
            mockUseApp = {
                ...mockUseApp,
                fetchTestAssignmentTeacherKeys: vi.fn().mockResolvedValue({ 'student-1': 'tk-1' }),
            };
            renderPage(['/tests/test-1/monitor']);
            await act(async () => {});
            expect(mockClient.channel).toHaveBeenCalledWith('monitor:test:tk-1');
        });

        it('falls back to a no-teacher-key channel when key loading fails', async () => {
            mockUseApp = {
                ...mockUseApp,
                fetchTestAssignmentTeacherKeys: vi.fn().mockRejectedValue(new Error('boom')),
            };
            renderPage(['/tests/test-1/monitor']);
            await act(async () => {});
            expect(mockClient.channel).toHaveBeenCalledWith('monitor:test:no-teacher-key:student-1');
        });

        it('drops teacher-key students who are not in the roster', async () => {
            mockUseApp = {
                ...mockUseApp,
                studentTests: [],
                fetchTestAssignmentTeacherKeys: vi.fn().mockResolvedValue({ ghost: 'kg' }),
            };
            renderPage(['/tests/test-1/monitor']);
            await act(async () => {});
            // The ghost row is built (name/key fallbacks evaluated) but filtered out.
            expect(screen.getByText('tests.monitor.no_students')).toBeInTheDocument();
        });

        it('shows the no-students state when no one is assigned', async () => {
            mockUseApp = { ...mockUseApp, studentTests: [] };
            renderPage(['/tests/test-1/monitor']);
            // The empty state only renders once the teacher-key lookup has settled — see the
            // keys-pending skeleton test below.
            expect(await screen.findByText('tests.monitor.no_students')).toBeInTheDocument();
        });

        it('shows skeleton tiles instead of the empty state while teacher keys resolve', () => {
            mockUseApp = {
                ...mockUseApp,
                studentTests: [],
                // Never settles: an in-progress student has no persisted row yet, so the
                // grid must not claim "no students" before the keys land.
                fetchTestAssignmentTeacherKeys: vi.fn(() => new Promise(() => {})),
            };
            const { container } = renderPage(['/tests/test-1/monitor']);
            expect(screen.getByLabelText('a11y.loading')).toBeInTheDocument();
            expect(container.querySelectorAll('.skeleton').length).toBeGreaterThan(0);
            expect(screen.queryByText('tests.monitor.no_students')).not.toBeInTheDocument();
        });

        it('holds the skeleton while teacher keys resolve even with a persisted row on screen', () => {
            mockUseApp = {
                ...mockUseApp,
                // student-1 already has a persisted row; student-2 is known only through the
                // teacher-key lookup, so rendering now would show a roster about to grow.
                students: [mockStudent, { id: 'student-2', name: 'Bob', classId: 'class-1' }],
                fetchTestAssignmentTeacherKeys: vi.fn(() => new Promise(() => {})),
            };
            renderPage(['/tests/test-1/monitor']);
            expect(screen.getByLabelText('a11y.loading')).toBeInTheDocument();
            expect(screen.queryAllByText('Alice')).toHaveLength(0);
            expect(screen.queryByText('tests.monitor.no_students')).not.toBeInTheDocument();
        });

        it('holds the skeleton on the first frame after switching to another test', async () => {
            // test-1's lookup resolves, test-2's never does: switching tests must fall back to
            // the skeleton rather than keep rendering test-1's settled roster. The route does
            // not remount the page, so the pending state has to come from the test id.
            mockUseApp = {
                ...mockUseApp,
                tests: [mockTest, { ...mockTest, id: 'test-2', name: 'Second Quiz' }],
                fetchTestAssignmentTeacherKeys: vi
                    .fn()
                    .mockResolvedValueOnce({ 'student-1': 'tk-1' })
                    .mockReturnValueOnce(new Promise(() => {})),
            };
            const router = createMemoryRouter(
                [{ path: '/tests/:testId/monitor', element: <LiveMonitorPage kind="test" /> }],
                { initialEntries: ['/tests/test-1/monitor'] }
            );
            render(<RouterProvider router={router} />);
            await settleTeacherKeys();
            expect(screen.getAllByText('Alice').length).toBeGreaterThan(0);

            await act(async () => {
                await router.navigate('/tests/test-2/monitor');
            });

            expect(screen.getByLabelText('a11y.loading')).toBeInTheDocument();
            expect(screen.queryAllByText('Alice')).toHaveLength(0);
            expect(screen.queryByText('tests.monitor.no_students')).not.toBeInTheDocument();
        });

        it('drops the skeleton once teacher keys resolve to an empty set', async () => {
            mockUseApp = { ...mockUseApp, studentTests: [] };
            renderPage(['/tests/test-1/monitor']);
            expect(await screen.findByText('tests.monitor.no_students')).toBeInTheDocument();
            expect(screen.queryByLabelText('a11y.loading')).not.toBeInTheDocument();
        });

        it('ignores teacher keys that resolve after unmount', async () => {
            let resolve: (v: unknown) => void = () => {};
            mockUseApp = {
                ...mockUseApp,
                fetchTestAssignmentTeacherKeys: vi.fn(() => new Promise((r) => (resolve = r))),
            };
            const { unmount } = renderPage(['/tests/test-1/monitor']);
            unmount();
            await act(async () => resolve({ 'student-1': 'late-key' }));
            expect(mockClient.channel).not.toHaveBeenCalledWith('monitor:test:late-key');
        });

        it('ignores teacher-key failures after unmount', async () => {
            let reject: (e: Error) => void = () => {};
            mockUseApp = {
                ...mockUseApp,
                fetchTestAssignmentTeacherKeys: vi.fn(() => new Promise((_, rj) => (reject = rj))),
            };
            const { unmount } = renderPage(['/tests/test-1/monitor']);
            unmount();
            await act(async () => reject(new Error('late-boom')));
            expect(mockClient.channel).toHaveBeenCalledWith('monitor:test:no-teacher-key:student-1');
        });

        it('renders proctoring flags from live broadcast events', async () => {
            vi.useFakeTimers();
            renderPage(['/tests/test-1/monitor']);
            await settleTeacherKeys();
            const ch = channels[0];
            act(() => {
                ch.handlers.event({ payload: { type: 'tab_switch', at: '2026-01-01T00:00:01Z' } });
                ch.handlers.event({ payload: { type: 'tab_switch', at: '2026-01-01T00:00:02Z' } });
                ch.handlers.event({ payload: { type: 'copy', at: '2026-01-01T00:00:03Z' } });
                ch.handlers.event({ payload: { type: 'paste', at: '2026-01-01T00:00:04Z' } });
                ch.handlers.event({ payload: { type: 'battery', at: '2026-01-01T00:00:05Z', value: '60+' } });
                ch.handlers.event({ payload: { type: 'seb_status', at: '2026-01-01T00:00:06Z', value: true } });
                vi.advanceTimersByTime(300);
            });
            // Below the 3-switch warning threshold → yellow badge.
            expect(screen.getByText('tests.monitor.flags.tabSwitch (2)')).toBeInTheDocument();
            expect(screen.getByText('tests.monitor.flags.clipboard (2)')).toBeInTheDocument();
            expect(screen.getByText('tests.monitor.flags.battery')).toBeInTheDocument();
            expect(screen.getByText('tests.monitor.flags.seb')).toBeInTheDocument();
        });

        it('renders the non-charging battery flag variant', async () => {
            vi.useFakeTimers();
            renderPage(['/tests/test-1/monitor']);
            await settleTeacherKeys();
            const ch = channels[0];
            act(() => {
                ch.handlers.event({ payload: { type: 'battery', at: '2026-01-01T00:00:05Z', value: '40' } });
                vi.advanceTimersByTime(300);
            });
            expect(screen.getByText('tests.monitor.flags.battery')).toBeInTheDocument();
        });

        it('warns in red once tab switches reach the threshold', async () => {
            vi.useFakeTimers();
            renderPage(['/tests/test-1/monitor']);
            await settleTeacherKeys();
            const ch = channels[0];
            act(() => {
                ch.handlers.event({ payload: { type: 'tab_switch', at: '2026-01-01T00:00:01Z' } });
                ch.handlers.event({ payload: { type: 'tab_switch', at: '2026-01-01T00:00:02Z' } });
                ch.handlers.event({ payload: { type: 'tab_switch', at: '2026-01-01T00:00:03Z' } });
                vi.advanceTimersByTime(300);
            });
            expect(screen.getByText('tests.monitor.flags.tabSwitch (3)')).toBeInTheDocument();
        });

        it('merges live snapshot answers with persisted answers', async () => {
            mockUseApp = {
                ...mockUseApp,
                tests: [
                    {
                        ...mockTest,
                        questions: [
                            {
                                id: 'q1',
                                type: 'multiple-choice',
                                points: 1,
                                prompt: 'Q1',
                                options: [
                                    { id: 'a', text: 'Wrong', isCorrect: false },
                                    { id: 'b', text: 'Right', isCorrect: true },
                                ],
                            },
                            {
                                id: 'q2',
                                type: 'multiple-choice',
                                points: 1,
                                prompt: 'Q2',
                                options: [
                                    { id: 'a', text: 'Wrong', isCorrect: false },
                                    { id: 'b', text: 'Right', isCorrect: true },
                                ],
                            },
                        ],
                    },
                ],
                studentTests: [
                    {
                        id: 'st-1',
                        testId: 'test-1',
                        studentId: 'student-1',
                        answers: [
                            { questionId: 'q1', response: 'a' },
                            { questionId: 'q2', response: 'a' },
                        ],
                        status: 'in_progress',
                        startedAt: '2026-01-01T00:00:00.000Z',
                        events: [],
                    },
                ],
            };
            vi.useFakeTimers();
            renderPage(['/tests/test-1/monitor']);
            await settleTeacherKeys();
            const ch = channels[0];
            act(() => {
                ch.handlers.snapshot({ payload: { answers: { q1: 'b' } } });
                vi.advanceTimersByTime(300);
            });
            // The live answer (correct) replaces the persisted one for q1; q2 stays persisted (incorrect).
            expect(screen.getAllByTitle('tests.monitor.grid.state.correct')).toHaveLength(1);
            expect(screen.getAllByTitle('tests.monitor.grid.state.incorrect')).toHaveLength(1);
        });

        it('sends a nudge over the student channel', async () => {
            renderPage(['/tests/test-1/monitor']);
            await settleTeacherKeys();
            // The nudge button opens the presets; sending is the second click.
            fireEvent.click(screen.getByTitle('tests.monitor.nudge_button'));
            fireEvent.click(screen.getByRole('menuitem', { name: 'tests.monitor.nudge.preset_check' }));
            expect(mockSend).toHaveBeenCalledWith({
                type: 'broadcast',
                event: 'nudge',
                payload: { message: 'tests.monitor.nudge.preset_check' },
            });
        });

        it('counts a live-submitted adaptive run before its persisted trace arrives', async () => {
            vi.useFakeTimers();
            mockUseApp = {
                ...mockUseApp,
                settings: { ...mockUseApp.settings, monitorShowStudentProgress: true },
                tests: [{ ...mockTest, mode: 'placement', placementEngine: 'generator' }],
                studentTests: [],
                fetchTestAssignmentTeacherKeys: vi.fn().mockResolvedValue({ 'student-1': 'key-1' }),
            };
            renderPage(['/tests/test-1/monitor']);
            await settleTeacherKeys();
            const ch = channels[0];
            act(() => {
                ch.handlers.snapshot({ payload: { questionsAsked: 5 } });
                ch.handlers.submitted({ payload: {} });
                vi.advanceTimersByTime(300);
            });
            expect(
                screen.getByRole('progressbar', { name: 'tests.monitor.grid.progress_finished_aria (5)' })
            ).toHaveAttribute('aria-valuenow', '5');
        });

        it('sends a placement override nudge from the level panel', async () => {
            mockUseApp = {
                ...mockUseApp,
                tests: [{ ...mockTest, placementEngine: 'generator' }],
            };
            renderPage(['/tests/test-1/monitor']);
            await settleTeacherKeys();
            fireEvent.click(screen.getByTitle('tests.monitor.nudge_up_button'));
            await act(async () => {});
            expect(mockSetPlacementOverride).toHaveBeenCalledWith('no-teacher-key:student-1', 'up');
            expect(mockSend).toHaveBeenCalledWith(expect.objectContaining({ event: 'nudge' }));
        });

        it('shows an error toast when the placement override fails', async () => {
            const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
            mockUseApp = {
                ...mockUseApp,
                tests: [{ ...mockTest, placementEngine: 'generator' }],
                setPlacementOverride: vi.fn().mockRejectedValue(new Error('boom')),
            };
            renderPage(['/tests/test-1/monitor']);
            await settleTeacherKeys();
            fireEvent.click(screen.getByTitle('tests.monitor.nudge_down_button'));
            await act(async () => {});
            expect(mockShowToast).toHaveBeenCalledWith('tests.monitor.nudge_override_error', 'error');
            spy.mockRestore();
        });

        it('sorts rows by name, progress and ungraded status', async () => {
            const alice = { id: 's-a', name: 'Alice', classId: 'class-1' };
            const bob = { id: 's-b', name: 'Bob', classId: 'class-1' };
            const carol = { id: 's-c', name: 'Carol', classId: 'class-1' };
            const dana = { id: 's-d', name: 'Dana', classId: 'class-1' };
            mockUseApp = {
                ...mockUseApp,
                students: [alice, bob, carol, dana],
                fetchTestAssignmentTeacherKeys: vi
                    .fn()
                    .mockResolvedValue({ 's-a': 'ka', 's-b': 'kb', 's-c': 'kc', 's-d': 'kd' }),
                studentTests: [
                    {
                        id: 'st-b',
                        testId: 'test-1',
                        studentId: 's-b',
                        answers: [{ questionId: 'q1', response: 'b1' }],
                        status: 'in_progress',
                        startedAt: '2026-01-01T00:00:00.000Z',
                        events: [],
                    },
                    {
                        id: 'st-c',
                        testId: 'test-1',
                        studentId: 's-c',
                        answers: [],
                        status: 'in_progress',
                        startedAt: '2026-01-01T00:00:00.000Z',
                        events: [],
                    },
                    {
                        id: 'st-a',
                        testId: 'test-1',
                        studentId: 's-a',
                        answers: [
                            { questionId: 'q1', response: 'a1' },
                            { questionId: 'q2', response: 'a2' },
                        ],
                        status: 'submitted',
                        startedAt: '2026-01-01T00:00:00.000Z',
                        submittedAt: '2026-01-01T00:00:00.000Z',
                        events: [],
                    },
                    {
                        id: 'st-d',
                        testId: 'test-1',
                        studentId: 's-d',
                        answers: [],
                        status: 'submitted',
                        startedAt: '2026-01-01T00:00:00.000Z',
                        submittedAt: '2026-01-01T00:00:00.000Z',
                        events: [],
                    },
                ],
            };
            renderPage(['/tests/test-1/monitor']);
            await settleTeacherKeys();
            const nameOrder = () =>
                screen
                    .getAllByText(/^(Alice|Bob|Carol|Dana)$/)
                    .slice(0, 4)
                    .map((n) => n.textContent)
                    .join(',');
            // Active (default): all disconnected, original order.
            expect(nameOrder()).toBe('Bob,Carol,Alice,Dana');
            fireEvent.change(screen.getByRole('combobox'), { target: { value: 'name' } });
            expect(nameOrder()).toBe('Alice,Bob,Carol,Dana');
            // Progress: Alice 2 answers, Bob 1, Carol/Dana 0.
            fireEvent.change(screen.getByRole('combobox'), { target: { value: 'progress' } });
            expect(nameOrder()).toBe('Alice,Bob,Carol,Dana');
            // Ungraded: submitted students sink to the bottom.
            fireEvent.change(screen.getByRole('combobox'), { target: { value: 'ungraded' } });
            const ungraded = nameOrder().split(',');
            expect(ungraded.slice(0, 2).sort()).toEqual(['Bob', 'Carol']);
            expect(ungraded.slice(2).sort()).toEqual(['Alice', 'Dana']);
        });
    });

    describe('essay monitor', () => {
        beforeEach(() => {
            mockHasDb = true;
            mockSupabaseConfig = { supabaseUrl: 'https://example.supabase.co', supabaseAnonKey: 'anon-key' };
        });

        it('shows a monitor skeleton while the assignment resolves', async () => {
            let resolve: (v: unknown) => void = () => {};
            mockUseApp = {
                ...mockUseApp,
                fetchEssayAssignmentByKey: vi.fn(() => new Promise((r) => (resolve = r))),
            };
            const { container } = renderPage(['/essays/assn-1/monitor']);
            expect(screen.getByLabelText('a11y.loading')).toBeInTheDocument();
            expect(container.querySelectorAll('.skeleton').length).toBeGreaterThan(0);
            await act(async () => resolve({ rubricId: 'r1', studentId: 'student-1', title: 'My Essay' }));
            expect(screen.queryByLabelText('a11y.loading')).not.toBeInTheDocument();
            expect(screen.getByText('tests.monitor.title_essay: My Essay')).toBeInTheDocument();
        });

        it('renders the live draft panel for the resolved assignment', async () => {
            mockUseApp = {
                ...mockUseApp,
                fetchEssayAssignmentByKey: vi
                    .fn()
                    .mockResolvedValue({ rubricId: 'r1', studentId: 'student-1', title: 'My Essay' }),
            };
            renderPage(['/essays/assn-1/monitor']);
            expect(await screen.findByText('tests.monitor.title_essay: My Essay')).toBeInTheDocument();
            expect(screen.getAllByText('Alice').length).toBeGreaterThan(0);
            // The channel key for an essay is assignmentId:studentId.
            await waitFor(() => expect(mockClient.channel).toHaveBeenCalledWith('monitor:essay:assn-1:student-1'));
        });

        it('monitors every student on a class-wide assignment and opens the spotlight on request', async () => {
            const essayRow = {
                rubricId: 'r1',
                teacherKey: 'assn-1',
                title: 'My Essay',
                readOnlyAfterSubmit: true,
                createdAt: '2026-01-01T00:00:00.000Z',
            };
            mockUseApp = {
                ...mockUseApp,
                students: [mockStudent, { id: 'student-2', name: 'Bob', classId: 'class-1' }],
                essayAssignments: [
                    { ...essayRow, studentId: 'student-1' },
                    { ...essayRow, studentId: 'student-2' },
                ],
                fetchEssayAssignmentByKey: vi
                    .fn()
                    .mockResolvedValue({ rubricId: 'r1', studentId: 'student-1', title: 'My Essay' }),
            };
            renderPage(['/essays/assn-1/monitor']);
            await screen.findByText('tests.monitor.title_essay: My Essay');

            // Both students hold a row for this teacherKey, so both channels open and the
            // roster — not a single draft card — is what the monitor shows.
            expect(await screen.findByTestId('essay-monitor-roster')).toBeInTheDocument();
            expect(screen.getByTestId('essay-roster-cadence')).toHaveTextContent(
                'tests.monitor.essay.roster_header (2)'
            );
            await waitFor(() => expect(mockClient.channel).toHaveBeenCalledWith('monitor:essay:assn-1:student-1'));
            expect(mockClient.channel).toHaveBeenCalledWith('monitor:essay:assn-1:student-2');

            fireEvent.click(screen.getAllByText('tests.monitor.essay.watch_live')[1]);
            expect(await screen.findByTestId('essay-spotlight')).toBeInTheDocument();
            expect(screen.getByTestId('essay-draft-analysis')).toBeInTheDocument();

            // The spotlight asks that student for the 5s cadence.
            await waitFor(() =>
                expect(mockSend).toHaveBeenCalledWith({
                    type: 'broadcast',
                    event: 'spotlight',
                    payload: { on: true },
                })
            );
        });

        it('flags the student opened with the mouse, not the one the keyboard cursor started on', async () => {
            const essayRow = {
                rubricId: 'r1',
                teacherKey: 'assn-1',
                title: 'My Essay',
                readOnlyAfterSubmit: true,
                createdAt: '2026-01-01T00:00:00.000Z',
            };
            mockUseApp = {
                ...mockUseApp,
                students: [mockStudent, { id: 'student-2', name: 'Bob', classId: 'class-1' }],
                essayAssignments: [
                    { ...essayRow, studentId: 'student-1' },
                    { ...essayRow, studentId: 'student-2' },
                ],
                fetchEssayAssignmentByKey: vi
                    .fn()
                    .mockResolvedValue({ rubricId: 'r1', studentId: 'student-1', title: 'My Essay' }),
            };
            renderPage(['/essays/assn-1/monitor']);
            await screen.findByTestId('essay-monitor-roster');

            fireEvent.click(screen.getAllByText('tests.monitor.essay.watch_live')[1]);
            await screen.findByTestId('essay-spotlight');
            fireEvent.keyDown(window, { key: 'f' });
            expect(screen.getByTestId('essay-spotlight-flag')).toHaveAttribute('aria-pressed', 'true');

            fireEvent.click(screen.getByText('tests.monitor.essay.back'));
            expect(await screen.findByTestId('essay-flagged-student-2')).toBeInTheDocument();
            expect(screen.queryByTestId('essay-flagged-student-1')).toBeNull();
        });

        it('renders the live draft text from a snapshot broadcast', async () => {
            mockUseApp = {
                ...mockUseApp,
                fetchEssayAssignmentByKey: vi
                    .fn()
                    .mockResolvedValue({ rubricId: 'r1', studentId: 'student-1', title: 'My Essay' }),
            };
            renderPage(['/essays/assn-1/monitor']);
            await screen.findByText('tests.monitor.title_essay: My Essay');
            // The assignment resolves asynchronously, so the essay channel opens after render.
            await waitFor(() => expect(channels.length).toBeGreaterThan(0));
            const ch = channels[0];
            act(() => {
                ch.handlers.snapshot({ payload: { text: '<p>Hello draft</p>', wordCount: 2 } });
            });
            // Snapshot updates are coalesced onto a short debounce (see LiveMonitorPage) so a
            // burst of broadcasts from a full class only triggers one re-render. A one-student
            // assignment opens straight into the spotlight, which shows the draft without a click.
            await waitFor(() => expect(screen.queryByLabelText('tests.monitor.draft.toggle_preview')).not.toBeNull());
            expect(await screen.findByText('Hello draft')).toBeInTheDocument();
            expect(screen.getByText('tests.monitor.draft.word_count (2)')).toBeInTheDocument();

            // A stats-only tick (the roster cadence's cheap snapshot) updates the word count but
            // must keep the last draft the monitor received.
            act(() => {
                ch.handlers.snapshot({ payload: { wordCount: 6 } });
            });
            expect(await screen.findByText('tests.monitor.draft.word_count (6)')).toBeInTheDocument();
            expect(screen.getByText('Hello draft')).toBeInTheDocument();
        });

        it("subscribes a sourceTeacherKey-matched student on that row's own teacherKey", async () => {
            const essayRow = {
                rubricId: 'r1',
                teacherKey: 'assn-1',
                title: 'My Essay',
                readOnlyAfterSubmit: true,
                createdAt: '2026-01-01T00:00:00.000Z',
            };
            mockUseApp = {
                ...mockUseApp,
                students: [mockStudent, { id: 'student-2', name: 'Bob', classId: 'class-1' }],
                essayAssignments: [
                    { ...essayRow, studentId: 'student-1' },
                    // A batch assignment wrote this student their own row, reachable from the
                    // class monitor only through sourceTeacherKey — and that row is the key their
                    // page publishes on.
                    { ...essayRow, teacherKey: 'batch-row-2', sourceTeacherKey: 'assn-1', studentId: 'student-2' },
                ],
                fetchEssayAssignmentByKey: vi
                    .fn()
                    .mockResolvedValue({ rubricId: 'r1', studentId: 'student-1', title: 'My Essay' }),
            };
            renderPage(['/essays/assn-1/monitor']);
            await screen.findByText('tests.monitor.title_essay: My Essay');

            await waitFor(() => expect(mockClient.channel).toHaveBeenCalledWith('monitor:essay:assn-1:student-1'));
            expect(mockClient.channel).toHaveBeenCalledWith('monitor:essay:batch-row-2:student-2');
        });

        it('preserves a submitted flag set while a snapshot patch is still queued (debounce-flush race)', async () => {
            let resolveSubmissions: (
                rows: { assignmentId: string; studentId: string; submittedAt: string }[]
            ) => void = () => {};
            mockUseApp = {
                ...mockUseApp,
                fetchEssayAssignmentByKey: vi
                    .fn()
                    .mockResolvedValue({ rubricId: 'r1', studentId: 'student-1', title: 'My Essay' }),
                fetchAllEssaySubmissions: vi.fn(() => new Promise((resolve) => (resolveSubmissions = resolve))),
            };
            renderPage(['/essays/assn-1/monitor']);
            await screen.findByText('tests.monitor.title_essay: My Essay');
            await waitFor(() => expect(channels.length).toBeGreaterThan(0));
            const ch = channels[0];

            // A snapshot broadcast queues a pending patch (computed without submitted:true)
            // before the persisted-submission lookup below resolves.
            act(() => {
                ch.handlers.snapshot({ payload: { text: '<p>Draft</p>', wordCount: 3 } });
            });

            // The persisted-submission fetch resolves and sets submitted:true directly on
            // state, landing before the debounced snapshot patch flushes.
            await act(async () => {
                resolveSubmissions([
                    { assignmentId: 'assn-1', studentId: 'student-1', submittedAt: '2026-01-01T00:00:05.000Z' },
                ]);
            });

            // Confirm the submitted badge landed before the debounce window elapses — a
            // waitFor here would pass as soon as this shows up and never actually observe
            // the later flush, which is the moment a wholesale-replace bug would clobber it.
            expect(screen.getAllByLabelText('tests.monitor.status.submitted').length).toBeGreaterThan(0);

            // Wait past the debounce window — the queued snapshot patch flushes now. It must
            // merge onto the latest state, not overwrite it with a stale precomputed one.
            await act(async () => {
                await new Promise((resolve) => setTimeout(resolve, 350));
            });

            expect(screen.getAllByLabelText('tests.monitor.status.submitted').length).toBeGreaterThan(0);
        });

        it('ignores the essay assignment result after unmount', async () => {
            let resolve: (v: unknown) => void = () => {};
            mockUseApp = {
                ...mockUseApp,
                fetchEssayAssignmentByKey: vi.fn(() => new Promise((r) => (resolve = r))),
            };
            const { unmount } = renderPage(['/essays/assn-1/monitor']);
            unmount();
            await act(async () => resolve({ rubricId: 'r1', studentId: 'student-1', title: 'Late' }));
            expect(screen.queryByText('tests.monitor.title_essay: Late')).not.toBeInTheDocument();
        });

        it('ignores essay assignment failures after unmount', async () => {
            let reject: (e: Error) => void = () => {};
            mockUseApp = {
                ...mockUseApp,
                fetchEssayAssignmentByKey: vi.fn(() => new Promise((_, rj) => (reject = rj))),
            };
            const { unmount } = renderPage(['/essays/assn-1/monitor']);
            unmount();
            await act(async () => reject(new Error('late-boom')));
            expect(screen.queryByText('tests.monitor.not_found')).not.toBeInTheDocument();
        });

        it('shows no students when the essay assignment student is missing', async () => {
            mockUseApp = {
                ...mockUseApp,
                fetchEssayAssignmentByKey: vi
                    .fn()
                    .mockResolvedValue({ rubricId: 'r1', studentId: 'ghost', title: 'X' }),
            };
            renderPage(['/essays/assn-1/monitor']);
            expect(await screen.findByText('tests.monitor.no_students')).toBeInTheDocument();
        });

        it('shows not-found when the assignment is missing', async () => {
            renderPage(['/essays/assn-1/monitor']);
            expect(await screen.findByText('tests.monitor.not_found')).toBeInTheDocument();
        });

        it('shows not-found when the assignment fetch fails', async () => {
            mockUseApp = {
                ...mockUseApp,
                fetchEssayAssignmentByKey: vi.fn().mockRejectedValue(new Error('boom')),
            };
            renderPage(['/essays/assn-1/monitor']);
            expect(await screen.findByText('tests.monitor.not_found')).toBeInTheDocument();
        });

        it('shows not-found for an essay when there is no database', async () => {
            mockHasDb = false;
            renderPage(['/essays/assn-1/monitor']);
            expect(screen.getByText('tests.monitor.no_database_title')).toBeInTheDocument();
        });
    });
});
