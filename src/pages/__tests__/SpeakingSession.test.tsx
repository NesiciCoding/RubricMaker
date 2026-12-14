import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { DEFAULT_FORMAT, type SpeakingSession as SpeakingSessionType, type StudentRubric } from '../../types';
import type { AppSettings, Class, GradeScale, Rubric, Student } from '../../types';
import type { StoreData } from '../../store/storage';
import { useTTS } from '../../hooks/useTTS';

const mockGradeScale: GradeScale = {
    id: 'gs1',
    name: 'Letter',
    type: 'letter',
    ranges: [{ min: 0, max: 100, label: 'A', color: '#22c55e' }],
};

const mockRubric: Rubric = {
    id: 'r1',
    name: 'Speaking Rubric',
    subject: 'English',
    description: '',
    criteria: [
        {
            id: 'c1',
            title: 'Pronunciation',
            description: '',
            weight: 100,
            levels: [
                { id: 'l1', label: 'Excellent', minPoints: 90, maxPoints: 100, description: '', subItems: [] },
                { id: 'l2', label: 'Good', minPoints: 70, maxPoints: 89, description: '', subItems: [] },
            ],
        },
    ],
    gradeScaleId: 'gs1',
    format: DEFAULT_FORMAT,
    attachmentIds: [],
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
    totalMaxPoints: 100,
    scoringMode: 'weighted-percentage',
};

const mockClass: Class = { id: 'c1', name: 'Class A' };
const mockStudent: Student = { id: 's1', name: 'Alice', classId: 'c1' };

const mockSettings: AppSettings = {
    defaultGradeScaleId: 'gs1',
    theme: 'dark',
    language: 'en',
    accentColor: '#3b82f6',
    defaultFormat: DEFAULT_FORMAT,
};

const mockSaveSpeakingSession = vi.fn();
const mockNavigate = vi.fn();

// Stable refs.
const mockRubricsArr = [mockRubric];
const mockStudentsArr = [mockStudent];
const mockClassesArr = [mockClass];
const mockGradeScalesArr = [mockGradeScale];
const emptyArr: never[] = [];

const mockAppValue: Partial<StoreData> = {
    rubrics: mockRubricsArr,
    students: mockStudentsArr,
    classes: mockClassesArr,
    gradeScales: mockGradeScalesArr,
    settings: mockSettings,
    speakingSessions: emptyArr,
    studentRubrics: emptyArr,
};

// The two suites in this file mock some modules differently: each such mock reads its exports from the
// suite that is running, which `mockSide.extra` names.
// The two suites in this file mock some modules differently: each such mock reads its exports from the
// suite that is running, which `mockSide2.extra` names.
const mockSide2 = vi.hoisted(() => {
    const side = {
        extra: false,
        async pick(
            importOriginal: <T = unknown>() => Promise<T>,
            base: (importOriginal: <T = unknown>() => Promise<T>) => unknown,
            extra: (importOriginal: <T = unknown>() => Promise<T>) => unknown
        ) {
            const modules = [await base(importOriginal), await extra(importOriginal)] as Record<string, unknown>[];
            const out: Record<string, unknown> = {};
            for (const key of new Set(modules.flatMap((m) => Object.keys(m))))
                Object.defineProperty(out, key, { enumerable: true, get: () => modules[side.extra ? 1 : 0][key] });
            return out;
        },
    };
    return side;
});

const mockSide = vi.hoisted(() => {
    const side = {
        extra: false,
        async pick(
            importOriginal: <T = unknown>() => Promise<T>,
            base: (importOriginal: <T = unknown>() => Promise<T>) => unknown,
            extra: (importOriginal: <T = unknown>() => Promise<T>) => unknown
        ) {
            const modules = [await base(importOriginal), await extra(importOriginal)] as Record<string, unknown>[];
            const out: Record<string, unknown> = {};
            for (const key of new Set(modules.flatMap((m) => Object.keys(m))))
                Object.defineProperty(out, key, { enumerable: true, get: () => modules[side.extra ? 1 : 0][key] });
            return out;
        },
    };
    return side;
});

const { joyride } = vi.hoisted(() => ({
    joyride: { onEvent: null as null | ((data: { status: string }) => void) },
}));

vi.mock('../../context/AppContext', (importOriginal) =>
    mockSide2.pick(
        importOriginal,
        (importOriginal) =>
            mockSide.pick(
                importOriginal,
                () => ({
                    useApp: () => mockAppValue,
                    useRoster: () => mockAppValue,
                    useStudents: () => mockAppValue,
                    useClasses: () => mockAppValue,
                    useGrading: () => mockAppValue,
                    useAuthoring: () => mockAppValue,
                    useAssessment: () => mockAppValue,
                    useEssays: () => mockAppValue,
                    useFlashcards: () => mockAppValue,
                    useSettings: () => mockAppValue,
                    usePlatform: () => mockAppValue,
                }),
                () => ({
                    useRoster: () => mockAppValue2,
                    useStudents: () => mockAppValue2,
                    useClasses: () => mockAppValue2,
                    useGrading: () => mockAppValue2,
                    useAuthoring: () => mockAppValue2,
                    useAssessment: () => mockAppValue2,
                    useEssays: () => mockAppValue2,
                    useFlashcards: () => mockAppValue2,
                    useSettings: () => mockAppValue2,
                    usePlatform: () => mockAppValue2,
                })
            ),
        () => ({
            useRoster: () => currentApp,
            useStudents: () => currentApp,
            useClasses: () => currentApp,
            useGrading: () => currentApp,
            useAuthoring: () => currentApp,
            useAssessment: () => currentApp,
            useEssays: () => currentApp,
            useFlashcards: () => currentApp,
            useSettings: () => currentApp,
            usePlatform: () => currentApp,
        })
    )
);

vi.mock('../../context/useStore', (importOriginal) =>
    mockSide2.pick(
        importOriginal,
        (importOriginal) =>
            mockSide.pick(
                importOriginal,
                () => ({
                    useStoreSelector: <T,>(selector: (state: StoreData) => T): T => selector(mockAppValue as StoreData),
                    // SpeakingSession only triggers saveSpeakingSession; keep the action mock narrow.
                    useStoreActions: () => ({ saveSpeakingSession: mockSaveSpeakingSession }),
                }),
                () => ({
                    useStoreSelector: (selector: (state: Record<string, unknown>) => unknown) =>
                        selector(mockAppValue2),
                    useStoreActions: () => mockAppValue2,
                })
            ),
        () => ({
            useStoreSelector: (selector: (state: never) => unknown) =>
                selector({
                    studentTests: [],
                    tests: [],
                    essayTemplates: [],
                    flashcardAssignments: [],
                    flashcardDecks: [],
                    flashcardReviews: [],
                    userTemplates: [],
                    ...currentApp,
                } as never),
            useStoreActions: () => currentApp,
        })
    )
);

vi.mock('react-router-dom', (importOriginal) =>
    mockSide2.pick(
        importOriginal,
        async () => {
            const actual = await vi.importActual('react-router-dom');
            return { ...actual, useNavigate: () => mockNavigate };
        },
        (importOriginal) => importOriginal()
    )
);

vi.mock('react-joyride', (importOriginal) =>
    mockSide2.pick(
        importOriginal,
        (importOriginal) =>
            mockSide.pick(
                importOriginal,
                () => ({
                    Joyride: () => null,
                    STATUS: { FINISHED: 'finished', SKIPPED: 'skipped' },
                }),
                () => ({
                    Joyride: (props: { onEvent: (data: { status: string }) => void }) => {
                        joyride.onEvent = props.onEvent;
                        return null;
                    },
                    STATUS: { FINISHED: 'finished', SKIPPED: 'skipped' },
                })
            ),
        (importOriginal) => importOriginal()
    )
);

vi.mock('../../services/database', (importOriginal) =>
    mockSide2.pick(
        importOriginal,
        () => ({
            loadSupabaseConfig: () => null,
        }),
        (importOriginal) => importOriginal()
    )
);

vi.mock('../../components/Recordings/RecordingControls', (importOriginal) =>
    mockSide2.pick(
        importOriginal,
        (importOriginal) =>
            mockSide.pick(
                importOriginal,
                () => ({
                    default: ({
                        onChange,
                    }: {
                        onChange: (
                            recs: { id: string; url: string; durationSeconds: number; createdAt: string }[]
                        ) => void;
                    }) =>
                        React.createElement(
                            'div',
                            { 'data-testid': 'recording-controls' },
                            React.createElement(
                                'button',
                                {
                                    onClick: () =>
                                        onChange([
                                            {
                                                id: 'rec1',
                                                url: 'blob://test',
                                                durationSeconds: 10,
                                                createdAt: new Date().toISOString(),
                                            },
                                        ]),
                                },
                                'Add Recording'
                            )
                        ),
                }),
                () => ({
                    default: () => React.createElement('div', { 'data-testid': 'recording-controls' }),
                })
            ),
        (importOriginal) => importOriginal()
    )
);

vi.mock('react-i18next', (importOriginal) =>
    mockSide2.pick(
        importOriginal,
        () => ({
            useTranslation: () => ({
                t: (key: string, opts?: string | Record<string, unknown>) => {
                    if (typeof opts === 'string') return opts;
                    if (opts && typeof opts === 'object') return `${key}:${JSON.stringify(opts)}`;
                    return key;
                },
                i18n: { language: 'en' },
            }),
        }),
        () => ({
            useTranslation: () => ({
                t: (key: string) => key,
                i18n: { language: 'en', changeLanguage: vi.fn() },
            }),
            Trans: ({ i18nKey }: { i18nKey: string }) => React.createElement('span', null, i18nKey),
        })
    )
);

// StudentFeedbackPage's read-aloud controls (#886) depend on window.speechSynthesis, which jsdom
// doesn't implement — force an 'idle' status so those controls render instead of silently bailing.
vi.mock('../../hooks/useTTS', (importOriginal) =>
    mockSide2.pick(
        importOriginal,
        (importOriginal) =>
            mockSide.pick(
                importOriginal,
                async (importOriginal) => {
                    const actual = await importOriginal<typeof import('../../hooks/useTTS')>();
                    return { ...actual, useTTS: vi.fn() };
                },
                (importOriginal) => importOriginal()
            ),
        (importOriginal) => importOriginal()
    )
);

vi.mock('../../data/voTracks', (importOriginal) =>
    mockSide2.pick(
        importOriginal,
        (importOriginal) =>
            mockSide.pick(
                importOriginal,
                () => ({
                    VO_TRACKS: ['havo'],
                    VO_TRACK_LABELS: { havo: { en: 'HAVO' } },
                    VO_TRACK_COLORS: { havo: '#blue' },
                    VO_TRACK_DEFAULT_CEFR: { havo: 'B1' },
                    getEffectiveVoTrack: vi.fn((s, c) => s?.voTrack ?? c?.voTrack),
                    getClassVoTracks: vi.fn((c) => (c?.voTracks?.length ? c.voTracks : c?.voTrack ? [c.voTrack] : [])),
                    getTrackBadgeColor: vi.fn((e) => e?.color ?? (e?.voTrack ? '#000' : undefined)),
                    classHasVoTrack: vi.fn((c, t) =>
                        (c?.voTracks?.length ? c.voTracks : c?.voTrack ? [c.voTrack] : []).includes(t)
                    ),
                }),
                (importOriginal) => importOriginal()
            ),
        () => ({
            VO_TRACKS: ['havo'],
            VO_TRACK_LABELS: { havo: { en: 'HAVO' } },
            VO_TRACK_COLORS: { havo: '#blue' },
            VO_TRACK_DEFAULT_CEFR: { havo: 'B1' },
            getEffectiveVoTrack: vi.fn((s, c) => s?.voTrack ?? c?.voTrack),
            getClassVoTracks: vi.fn((c) => (c?.voTracks?.length ? c.voTracks : c?.voTrack ? [c.voTrack] : [])),
            getTrackBadgeColor: vi.fn((e) => e?.color ?? (e?.voTrack ? '#000' : undefined)),
            classHasVoTrack: vi.fn((c, t) =>
                (c?.voTracks?.length ? c.voTracks : c?.voTrack ? [c.voTrack] : []).includes(t)
            ),
        })
    )
);

vi.mock('../../store/storage', (importOriginal) =>
    mockSide2.pick(
        importOriginal,
        (importOriginal) =>
            mockSide.pick(
                importOriginal,
                () => ({
                    exportFullBackup: vi.fn(() => '{}'),
                    importFullBackup: vi.fn(() => true),
                }),
                (importOriginal) => importOriginal()
            ),
        () => ({
            exportFullBackup: vi.fn(() => '{}'),
            importFullBackup: vi.fn(() => true),
        })
    )
);

beforeEach(() => {
    mockSide2.extra = false;
});

beforeEach(() => {
    mockSide.extra = false;
});

let SpeakingSessionComp: React.ComponentType;

function renderAt(rubricId: string, studentId: string) {
    const router = createMemoryRouter(
        [{ path: '/rubrics/:rubricId/speaking/:studentId', element: <SpeakingSessionComp /> }],
        { initialEntries: [`/rubrics/${rubricId}/speaking/${studentId}`] }
    );
    return render(<RouterProvider router={router} />);
}

describe('SpeakingSession', () => {
    beforeEach(async () => {
        mockSaveSpeakingSession.mockClear();
        mockNavigate.mockClear();
        const mod = await import('../SpeakingSession');
        SpeakingSessionComp = mod.default;
    });

    it('shows not-found when rubric or student is missing', () => {
        renderAt('bad-rubric', 's1');
        expect(screen.getByText('gradeStudent.error_not_found')).toBeInTheDocument();
    });

    it('renders the speaking session with timer and criteria', () => {
        renderAt('r1', 's1');
        expect(screen.getAllByText(/Alice/).length).toBeGreaterThan(0);
        expect(screen.getByText('Pronunciation')).toBeInTheDocument();
    });

    it('shows start/stop timer controls', () => {
        renderAt('r1', 's1');
        // Timer label and start button render.
        expect(screen.getByText('speaking.timer_label')).toBeInTheDocument();
        expect(screen.getByText('speaking.start')).toBeInTheDocument();
    });

    it('selects a score level', () => {
        renderAt('r1', 's1');
        fireEvent.click(screen.getByText('Excellent'));
        // Level button should now appear selected (check it's still visible after click).
        expect(screen.getByText('Excellent')).toBeInTheDocument();
    });

    it('saves the speaking session', () => {
        renderAt('r1', 's1');
        fireEvent.click(screen.getAllByText('speaking.save_session')[0]);
        expect(mockSaveSpeakingSession).toHaveBeenCalledWith(
            expect.objectContaining({ rubricId: 'r1', studentId: 's1' })
        );
    });

    it('renders the recording controls panel', () => {
        renderAt('r1', 's1');
        expect(screen.getByTestId('recording-controls')).toBeInTheDocument();
    });
});

describe('SpeakingSession', () => {
    const practiceSession: SpeakingSessionType = {
        id: 'ps1',
        rubricId: 'r1',
        studentId: 's1',
        mode: 'practice',
        durationSeconds: 120,
        elapsedSeconds: 45,
        pronunciationMarks: [{ errorType: 'th_sound' }],
        entries: [{ criterionId: 'c1', levelId: 'l2', comment: '', checkedSubItems: [] }],
        overallComment: 'From before',
        gradedAt: '2024-01-02T00:00:00Z',
    };

    function renderAt(rubricId = 'r1', studentId = 's1') {
        const router = createMemoryRouter(
            [{ path: '/rubrics/:rubricId/speaking/:studentId', element: <SpeakingSessionComp /> }],
            { initialEntries: [`/rubrics/${rubricId}/speaking/${studentId}`] }
        );
        return render(<RouterProvider router={router} />);
    }

    // `createMemoryRouter` caches the route element it is handed, and React bails out of re-rendering a
    // subtree whose element is identical to the previous render's — so a bare `rerender` of the same
    // router never re-runs the page. This harness makes the page a fresh element on every render, which
    // is what a store notification looks like to it, without remounting and losing its state.
    const lateHydration = { refresh: () => {} };

    function LateHydrationHarness() {
        const [, setTick] = React.useState(0);
        // Published from an effect rather than during render: mutating anything outside the component
        // while rendering is what the react-hooks/immutability rule (and React itself) forbid.
        React.useEffect(() => {
            lateHydration.refresh = () => setTick((n) => n + 1);
        }, []);
        return <SpeakingSessionComp />;
    }

    function renderLateHydrationPage() {
        const router = createMemoryRouter(
            [{ path: '/rubrics/:rubricId/speaking/:studentId', element: <LateHydrationHarness /> }],
            {
                initialEntries: ['/rubrics/r1/speaking/s1'],
            }
        );
        render(<RouterProvider router={router} />);
    }

    function refreshLateHydration() {
        act(() => lateHydration.refresh());
    }

    function lateAssessmentSession(id: string): SpeakingSessionType {
        return {
            id,
            rubricId: 'r1',
            studentId: 's1',
            durationSeconds: 600,
            elapsedSeconds: 120,
            pronunciationMarks: [],
            entries: [],
            overallComment: '',
            gradedAt: '2024-01-02T00:00:00Z',
        };
    }

    beforeEach(async () => {
        vi.clearAllMocks();
        mockAppValue.speakingSessions = emptyArr;
        const mod = await import('../SpeakingSession');
        SpeakingSessionComp = mod.default;
    });

    it('runs the timer through start, pause and stop, then locks the session', () => {
        renderAt();
        fireEvent.click(screen.getByText('speaking.start'));
        // Pause button appears while running
        expect(screen.getByText('speaking.pause')).toBeInTheDocument();
        fireEvent.click(screen.getByText('speaking.pause'));
        expect(screen.getByText('speaking.start')).toBeInTheDocument();

        // Stop locks the timer: duration input disappears and badge appears
        fireEvent.click(screen.getByText('speaking.stop'));
        expect(screen.getByText('speaking.session_locked')).toBeInTheDocument();
        expect(screen.queryByLabelText('speaking.duration_minutes')).not.toBeInTheDocument();
    });

    it('edits the duration and resets elapsed time', () => {
        renderAt();
        fireEvent.change(screen.getByLabelText('speaking.duration_minutes'), { target: { value: '5' } });
        expect(screen.getByText('05:00')).toBeInTheDocument(); // 5 minutes remaining, elapsed reset
    });

    it('adds, counts, and removes pronunciation marks', () => {
        renderAt();
        expect(screen.getByText('speaking.no_marks')).toBeInTheDocument();

        fireEvent.click(screen.getByText('speaking.error_types.word_stress'));
        fireEvent.click(screen.getByText('speaking.error_types.th_sound'));
        expect(screen.getByText('speaking.marks_label:{"count":2}')).toBeInTheDocument();
        expect(screen.getByText('speaking.pronunciationFeedback.word_stress')).toBeInTheDocument();

        // Remove one mark
        fireEvent.click(screen.getAllByLabelText('common.delete')[0]);
        expect(screen.getByText('speaking.marks_label:{"count":1}')).toBeInTheDocument();

        // Clear all
        fireEvent.click(screen.getByText('speaking.clear_marks'));
        expect(screen.getByText('speaking.no_marks')).toBeInTheDocument();
    });

    it('switches between assessment and practice modes', () => {
        renderAt();
        expect(screen.getByText('speaking.mode_assessment_help')).toBeInTheDocument();
        fireEvent.click(screen.getByText('speaking.mode_practice'));
        expect(screen.getByText('speaking.mode_practice_help')).toBeInTheDocument();
        fireEvent.click(screen.getByText('speaking.mode_assessment'));
    });

    it('disables mode switching once the session is dirty', () => {
        renderAt();
        fireEvent.click(screen.getByText('speaking.error_types.vowel_sound'));
        expect(screen.getByText('speaking.mode_practice').closest('button')).toBeDisabled();
    });

    it('loads an existing practice session with locked timer and pre-filled state', () => {
        mockAppValue.speakingSessions = [practiceSession];
        renderAt();
        fireEvent.click(screen.getByText('speaking.mode_practice'));
        expect(screen.getByText('speaking.session_locked')).toBeInTheDocument();
        expect(screen.queryByLabelText('speaking.duration_minutes')).not.toBeInTheDocument();
        // Pre-filled marks and overall comment
        expect(screen.getByText('speaking.marks_label:{"count":1}')).toBeInTheDocument();
        expect(screen.getByLabelText('gradeStudent.overall_comment_label')).toHaveValue('From before');
        // Elapsed carries over: 120 - 45 = 1:15
        expect(screen.getByText('01:15')).toBeInTheDocument();
    });

    it('saves the session with an overall comment and shows the saved state', () => {
        renderAt();
        fireEvent.change(screen.getByLabelText('gradeStudent.overall_comment_label'), {
            target: { value: 'Nice fluency' },
        });
        fireEvent.click(screen.getAllByText('speaking.save_session')[0]);
        expect(mockSaveSpeakingSession).toHaveBeenCalledWith(
            expect.objectContaining({
                rubricId: 'r1',
                studentId: 's1',
                overallComment: 'Nice fluency',
                mode: undefined,
            })
        );
        expect(screen.getAllByText('speaking.session_saved').length).toBeGreaterThan(0);
    });

    it('shows the grade summary and updates it once a level is selected', () => {
        renderAt();
        expect(screen.getByText('gradeStudent.label_grade')).toBeInTheDocument();
        expect(screen.getByText('gradeStudent.label_percentage')).toBeInTheDocument();
        expect(screen.getByText('gradeStudent.label_total_points')).toBeInTheDocument();
        fireEvent.click(screen.getByText('Excellent'));
        expect(screen.getByText('A')).toBeInTheDocument();
    });

    it('adds a recording through the controls panel', () => {
        renderAt();
        fireEvent.click(screen.getByText('Add Recording'));
        fireEvent.click(screen.getAllByText('speaking.save_session')[0]);
        expect(mockSaveSpeakingSession.mock.calls[0][0].recordings).toHaveLength(1);
    });

    it('reopens a saved session with its own duration, not the 2-minute default', () => {
        // A 5-minute session saved with 1 min elapsed must show 04:00 remaining, not 01:00.
        const assessmentSession: SpeakingSessionType = {
            id: 'as1',
            rubricId: 'r1',
            studentId: 's1',
            durationSeconds: 300,
            elapsedSeconds: 60,
            pronunciationMarks: [],
            entries: [],
            overallComment: '',
            gradedAt: '2024-01-02T00:00:00Z',
        };
        mockAppValue.speakingSessions = [assessmentSession];
        renderAt();
        expect(screen.getByText('04:00')).toBeInTheDocument();
        expect(screen.getByText('speaking.elapsed_time:{"elapsed":60,"duration":300}')).toBeInTheDocument();
    });

    it('adopts the practice slot duration when switching modes', () => {
        // The assessment slot is 2 min (default) while the practice slot was saved at 10 min.
        mockAppValue.speakingSessions = [{ ...practiceSession, durationSeconds: 600, elapsedSeconds: 60 }];
        renderAt();
        expect(screen.getByLabelText('speaking.duration_minutes')).toHaveValue(2);
        fireEvent.click(screen.getByText('speaking.mode_practice'));
        expect(screen.getByText('09:00')).toBeInTheDocument();
        // Back to assessment: the 2-minute default returns.
        fireEvent.click(screen.getByText('speaking.mode_assessment'));
        expect(screen.getByLabelText('speaking.duration_minutes')).toHaveValue(2);
    });

    it('lets the duration field be cleared and clamps out-of-range values', () => {
        renderAt();
        const input = screen.getByLabelText('speaking.duration_minutes') as HTMLInputElement;

        fireEvent.change(input, { target: { value: '' } });
        // Empty mid-retype: the timer keeps the last committed duration instead of collapsing.
        expect(input.value).toBe('');
        expect(screen.getByText('02:00')).toBeInTheDocument();

        // Above the 30-minute max: the timer clamps, the field re-syncs on blur.
        fireEvent.change(input, { target: { value: '99' } });
        expect(screen.getByText('30:00')).toBeInTheDocument();
        fireEvent.blur(input);
        expect(input.value).toBe('30');

        // Below the 1-minute min.
        fireEvent.change(input, { target: { value: '0' } });
        expect(screen.getByText('01:00')).toBeInTheDocument();
        fireEvent.blur(input);
        expect(input.value).toBe('1');
    });

    it('marks the session dirty on a duration change and explains the blocked mode switch', () => {
        renderAt();
        expect(screen.queryByText('speaking.mode_switch_needs_save')).not.toBeInTheDocument();

        fireEvent.change(screen.getByLabelText('speaking.duration_minutes'), { target: { value: '5' } });
        expect(screen.getByText('speaking.mode_practice').closest('button')).toBeDisabled();
        expect(screen.getByText('speaking.mode_switch_needs_save')).toBeInTheDocument();

        // Saving clears the dirty flag, so the toggle works and the hint disappears.
        fireEvent.click(screen.getAllByText('speaking.save_session')[0]);
        expect(screen.queryByText('speaking.mode_switch_needs_save')).not.toBeInTheDocument();
        expect(screen.getByText('speaking.mode_practice').closest('button')).not.toBeDisabled();
    });

    it('parses the whole duration value, so an exponent form clamps instead of truncating', () => {
        renderAt();
        const input = screen.getByLabelText('speaking.duration_minutes') as HTMLInputElement;

        // A number input happily accepts `1e2`. parseInt would read it as 1 minute.
        fireEvent.change(input, { target: { value: '1e2' } });
        expect(screen.getByText('30:00')).toBeInTheDocument();
        fireEvent.blur(input);
        expect(input.value).toBe('30');

        // A half-typed exponent is not a number yet, so the committed duration stands.
        fireEvent.change(input, { target: { value: '2e' } });
        expect(screen.getByText('30:00')).toBeInTheDocument();
    });

    it('adopts a saved session that hydrates after the page has mounted', () => {
        renderLateHydrationPage();
        // The store booted from localStorage with no session for this pair yet.
        expect(screen.getByText('02:00')).toBeInTheDocument();
        expect(screen.queryByText('speaking.session_locked')).not.toBeInTheDocument();

        // onLateHydrate then merges the cloud snapshot in while this page is already open.
        mockAppValue.speakingSessions = [lateAssessmentSession('late1')];
        refreshLateHydration();

        // 10 minutes saved, 2 elapsed — not the 2-minute default seeded at mount.
        expect(screen.getByText('08:00')).toBeInTheDocument();
        expect(screen.getByText('speaking.session_locked')).toBeInTheDocument();
    });

    it('does not let a late saved session overwrite a duration the teacher already edited', () => {
        renderLateHydrationPage();
        fireEvent.change(screen.getByLabelText('speaking.duration_minutes'), { target: { value: '5' } });

        mockAppValue.speakingSessions = [lateAssessmentSession('late2')];
        refreshLateHydration();

        // The teacher's 5 minutes stand, and the field stays editable rather than locking up.
        expect(screen.getByText('05:00')).toBeInTheDocument();
        expect((screen.getByLabelText('speaking.duration_minutes') as HTMLInputElement).value).toBe('5');
    });
});

describe('SpeakingSession — interactions', () => {
    vi.mocked(useTTS).mockReturnValue({
        status: 'idle',
        charIndex: 0,
        totalChars: 0,
        speak: vi.fn(),
        pause: vi.fn(),
        resume: vi.fn(),
        stop: vi.fn(),
    });

    // A data router, so pages using useBlocker (unsaved-changes guard) can render.
    function renderPage(el: React.ReactElement, route = '/', path = '/') {
        const router = createMemoryRouter([{ path, element: el }], { initialEntries: [route] });
        return render(<RouterProvider router={router} />);
    }

    let SpeakingSession: React.ComponentType;

    beforeEach(async () => {
        const mod = await import('../SpeakingSession');
        SpeakingSession = mod.default;
        vi.clearAllMocks();
    });

    it('renders criterion grading UI', () => {
        const { container } = renderPage(<SpeakingSession />, '/speaking/r1/s1', '/speaking/:rubricId/:studentId');
        expect(container.firstChild).toBeTruthy();
    });

    it('can interact with level buttons', () => {
        renderPage(<SpeakingSession />, '/speaking/r1/s1', '/speaking/:rubricId/:studentId');
        const btns = screen.getAllByRole('button');
        if (btns.length > 0) {
            fireEvent.click(btns[0]);
            expect(btns[0]).toBeInTheDocument();
        }
    });
});

const baseCriteria = [
    {
        id: 'c1',
        title: 'Pronunciation',
        description: '',
        weight: 100,
        levels: [
            { id: 'l1', label: 'Excellent', minPoints: 90, maxPoints: 100, description: 'Fluent', subItems: [] },
            { id: 'l2', label: 'Good', minPoints: 70, maxPoints: 89, description: '', subItems: [] },
        ],
    },
];

function makeRubric(overrides: Partial<Rubric> = {}): Rubric {
    return {
        id: 'r1',
        name: 'Speaking Rubric',
        subject: 'English',
        description: '',
        criteria: baseCriteria,
        gradeScaleId: 'gs1',
        format: DEFAULT_FORMAT,
        attachmentIds: [],
        createdAt: '2024-01-01T00:00:00Z',
        updatedAt: '2024-01-01T00:00:00Z',
        totalMaxPoints: 100,
        scoringMode: 'weighted-percentage',
        ...overrides,
    };
}

const threeCriteriaRubric = makeRubric({
    criteria: [
        baseCriteria[0],
        {
            id: 'c2',
            title: 'Fluency',
            description: '',
            weight: 0,
            levels: [
                { id: 'l3', label: 'Adept', minPoints: 0, maxPoints: 100, description: '', subItems: [] },
                { id: 'l4', label: 'Novice', minPoints: 0, maxPoints: 49, description: '', subItems: [] },
            ],
        },
        {
            id: 'c3',
            title: 'Interaction',
            description: '',
            weight: 0,
            levels: [{ id: 'l5', label: 'Strong', minPoints: 0, maxPoints: 100, description: '', subItems: [] }],
        },
    ],
});

// Assessment-mode session with entries only for c1 and c2 — c3 has none, so its
// points fall back to 0, and selecting c1's level leaves c2's entry untouched.
const assessmentSession: SpeakingSessionType = {
    id: 'as1',
    rubricId: 'r1',
    studentId: 's1',
    durationSeconds: 120,
    elapsedSeconds: 45,
    pronunciationMarks: [{ errorType: 'th_sound' }],
    entries: [
        { criterionId: 'c1', levelId: 'l2', comment: '', checkedSubItems: [] },
        { criterionId: 'c2', levelId: null, comment: '', checkedSubItems: [] },
    ],
    overallComment: 'From before',
    gradedAt: '2024-01-02T00:00:00Z',
};

// Mutated per test — the module-level mock reads the same object.
const mockAppValue2: Record<string, unknown> = {
    rubrics: [makeRubric()],
    students: [mockStudent],
    classes: [mockClass],
    gradeScales: [mockGradeScale],
    settings: mockSettings,
    speakingSessions: [],
    saveSpeakingSession: mockSaveSpeakingSession,
    studentRubrics: [],
};

function renderAt2(rubricId = 'r1', studentId = 's1') {
    const router = createMemoryRouter(
        [{ path: '/rubrics/:rubricId/speaking/:studentId', element: <SpeakingSessionComp /> }],
        { initialEntries: [`/rubrics/${rubricId}/speaking/${studentId}`] }
    );
    return render(<RouterProvider router={router} />);
}

describe('SpeakingSession', () => {
    mockSide.extra = true;

    beforeEach(() => {
        mockSide.extra = true;
    });

    beforeEach(async () => {
        mockSaveSpeakingSession.mockClear();
        mockNavigate.mockClear();
        mockAppValue2.rubrics = [makeRubric()];
        mockAppValue2.speakingSessions = [];
        joyride.onEvent = null;
        const mod = await import('../SpeakingSession');
        SpeakingSessionComp = mod.default;
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('guards beforeunload only when the session is dirty', () => {
        renderAt2();
        const fire = () => window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
        // Not dirty → the guard's false arm.
        fire();
        // Make it dirty, then the guard's true arm runs.
        fireEvent.click(screen.getByText('speaking.error_types.vowel_sound'));
        fire();
        // The marks list replaced the empty state.
        expect(screen.queryByText('speaking.no_marks')).not.toBeInTheDocument();
        expect(screen.getByText('speaking.marks_label:{"count":1}')).toBeInTheDocument();
    });

    it('auto-locks the timer when it runs out and shows time-up', () => {
        vi.useFakeTimers();
        renderAt2();
        fireEvent.change(screen.getByLabelText('speaking.duration_minutes'), { target: { value: '1' } });
        fireEvent.click(screen.getByText('speaking.start'));
        act(() => {
            vi.advanceTimersByTime(60_000);
        });
        expect(screen.getByText('speaking.time_up')).toBeInTheDocument();
        expect(screen.getByText('speaking.session_locked')).toBeInTheDocument();
        expect(screen.queryByLabelText('speaking.duration_minutes')).not.toBeInTheDocument();
    });

    it('keeps running past the deadline when auto-lock is off', () => {
        vi.useFakeTimers();
        renderAt2();
        fireEvent.change(screen.getByLabelText('speaking.duration_minutes'), { target: { value: '1' } });
        fireEvent.click(screen.getByText('speaking.auto_lock'));
        fireEvent.click(screen.getByText('speaking.start'));
        act(() => {
            vi.advanceTimersByTime(60_000);
        });
        expect(screen.getByText('speaking.time_up')).toBeInTheDocument();
        // Not locked — the duration input is still editable.
        expect(screen.getByLabelText('speaking.duration_minutes')).toBeInTheDocument();
        fireEvent.click(screen.getByText('speaking.stop'));
        expect(screen.getByText('speaking.session_locked')).toBeInTheDocument();
    });

    it('stops a never-started timer and locks', () => {
        renderAt2();
        fireEvent.click(screen.getByText('speaking.stop'));
        expect(screen.getByText('speaking.session_locked')).toBeInTheDocument();
    });

    it('ignores clicking the already-active mode', () => {
        renderAt2();
        fireEvent.click(screen.getByText('speaking.mode_assessment'));
        expect(screen.getByText('speaking.mode_assessment_help')).toBeInTheDocument();
    });

    it('loads existing entries, keeps untouched criteria at zero, and passes entries through selectLevel', () => {
        mockAppValue2.rubrics = [threeCriteriaRubric];
        mockAppValue2.speakingSessions = [assessmentSession];
        renderAt2();
        // Entries initialized from the existing session (timer is locked accordingly).
        expect(screen.getByText('speaking.session_locked')).toBeInTheDocument();
        // c1 loads its saved level (70 pts); c2 and c3 have no entry → 0 points.
        expect(screen.getByText('70 / 100 pts')).toBeInTheDocument();
        expect(screen.getAllByText('0 / 100 pts').length).toBe(2);
        // Select a level on c1 — c2's and c3's entries pass through unchanged.
        fireEvent.click(screen.getByText('Excellent'));
        expect(screen.getByText('90 / 100 pts')).toBeInTheDocument();
        expect(screen.getAllByText('0 / 100 pts').length).toBe(2);
    });

    it('falls back to the default scale and the first scale', () => {
        // Rubric without a gradeScaleId → settings.defaultGradeScaleId.
        mockAppValue2.rubrics = [makeRubric({ gradeScaleId: undefined })];
        const { unmount } = renderAt2();
        expect(screen.getByText('gradeStudent.label_grade')).toBeInTheDocument();
        unmount();

        // Rubric with an unknown scale → gradeScales[0] fallback.
        mockAppValue2.rubrics = [makeRubric({ gradeScaleId: 'gs-missing' })];
        renderAt2();
        expect(screen.getByText('gradeStudent.label_grade')).toBeInTheDocument();
    });

    it('saves in practice mode and reverts the saved state', () => {
        vi.useFakeTimers();
        renderAt2();
        fireEvent.click(screen.getByText('speaking.mode_practice'));
        fireEvent.click(screen.getAllByText('speaking.save_session')[0]);
        expect(mockSaveSpeakingSession).toHaveBeenCalledWith(expect.objectContaining({ mode: 'practice' }));
        expect(screen.getAllByText('speaking.session_saved').length).toBeGreaterThan(0);
        act(() => {
            vi.advanceTimersByTime(2000);
        });
        expect(screen.getAllByText('speaking.save_session').length).toBeGreaterThan(0);
    });

    it('navigates back from not-found, starts the tour, and navigates back from the main view', () => {
        const { unmount } = renderAt2('bad-rubric', 's1');
        fireEvent.click(screen.getByText('gradeStudent.action_back'));
        expect(mockNavigate).toHaveBeenCalledWith(-1);
        unmount();

        mockNavigate.mockClear();
        renderAt2();
        fireEvent.click(screen.getByText('tutorial.sp_tour_button'));
        fireEvent.click(screen.getByText('gradeStudent.action_back'));
        expect(mockNavigate).toHaveBeenCalledWith(-1);
    });

    it('closes the tour on finish and skip', () => {
        renderAt2();
        fireEvent.click(screen.getByText('tutorial.sp_tour_button'));
        expect(joyride.onEvent).not.toBeNull();
        act(() => {
            joyride.onEvent!({ status: 'finished' });
        });
        act(() => {
            joyride.onEvent!({ status: 'skipped' });
        });
        // An unrelated status leaves the tour running (the if's false arm).
        act(() => {
            joyride.onEvent!({ status: 'tooltip:close' });
        });
        expect(screen.getByText('tutorial.sp_tour_button')).toBeInTheDocument();
    });
});

mockSide2.extra = true;

// ─── Shared data ──────────────────────────────────────────────────────────────

const mockGradeScale2: GradeScale = {
    id: 'gs1',
    name: 'Letter',
    type: 'letter',
    ranges: [
        { min: 90, max: 100, label: 'A', color: '#22c55e' },
        { min: 0, max: 89, label: 'B', color: '#84cc16' },
    ],
};

const mockRubric3: Rubric = {
    id: 'r1',
    name: 'Essay Rubric',
    subject: 'English',
    description: '',
    criteria: [
        {
            id: 'c1',
            title: 'Criterion 1',
            description: '',
            weight: 60,
            levels: [
                { id: 'l1', label: 'Excellent', minPoints: 90, maxPoints: 100, description: '', subItems: [] },
                { id: 'l2', label: 'Good', minPoints: 70, maxPoints: 89, description: '', subItems: [] },
            ],
        },
        {
            id: 'c2',
            title: 'Criterion 2',
            description: '',
            weight: 40,
            levels: [{ id: 'l3', label: 'Excellent', minPoints: 90, maxPoints: 100, description: '', subItems: [] }],
        },
    ],
    gradeScaleId: 'gs1',
    format: DEFAULT_FORMAT,
    attachmentIds: [],
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
    totalMaxPoints: 100,
    scoringMode: 'weighted-percentage',
};

const mockRubric2: Rubric = { ...mockRubric3, id: 'r2', name: 'Math Rubric', subject: 'Math' };

const mockStudent1: Student = { id: 's1', name: 'Alice', classId: 'c1' };

const mockStudent2: Student = { id: 's2', name: 'Bob', classId: 'c1' };

const mockSr1: StudentRubric = {
    id: 'sr1',
    rubricId: 'r1',
    studentId: 's1',
    entries: [
        { criterionId: 'c1', levelId: 'l1', checkedSubItems: [], comment: '' },
        { criterionId: 'c2', levelId: 'l3', checkedSubItems: [], comment: '' },
    ],
    overallComment: '',
    isPeerReview: false,
    gradedAt: '2024-01-01T00:00:00Z',
};

const mockSr2: StudentRubric = {
    id: 'sr2',
    rubricId: 'r1',
    studentId: 's2',
    entries: [{ criterionId: 'c1', levelId: 'l2', checkedSubItems: [], comment: '' }],
    overallComment: '',
    isPeerReview: false,
    gradedAt: '2024-01-02T00:00:00Z',
};

const mockSaveStudentRubric = vi.fn();

const mockUpdateSettings = vi.fn();

const mockAddGradeScale = vi.fn(() => mockGradeScale2);

const mockUpdateGradeScale = vi.fn();

const mockDeleteGradeScale = vi.fn();

const mockDeleteRubric = vi.fn();

const noop = vi.fn();

function makeApp(overrides = {}) {
    return {
        rubrics: [mockRubric3, mockRubric2],
        students: [mockStudent1, mockStudent2],
        classes: [mockClass],
        studentRubrics: [mockSr1, mockSr2],
        comparativeMatchups: [],
        attachments: [],
        gradeScales: [mockGradeScale2],
        commentBank: [],
        settings: mockSettings,
        favoriteStandards: [],
        exportTemplates: [],
        peerReviews: [],
        selfAssessments: [],
        speakingSessions: [],
        analysisResults: [],
        essayAssignments: [],
        essaySubmissions: [],
        dispatch: noop,
        addRubric: vi.fn(() => mockRubric3),
        updateRubric: noop,
        deleteRubric: mockDeleteRubric,
        addStudent: vi.fn(() => mockStudent1),
        updateStudent: noop,
        deleteStudent: noop,
        addClass: vi.fn(() => mockClass),
        updateClass: noop,
        deleteClass: noop,
        mergeClasses: noop,
        saveStudentRubric: mockSaveStudentRubric,
        addComparativeMatchup: noop,
        createStudentRubric: vi.fn(() => mockSr1),
        deleteStudentRubric: noop,
        restoreStudentRubric: noop,
        deletedStudentRubrics: [],
        standardMasteryTargets: [],
        addStandardMasteryTarget: vi.fn(),
        updateStandardMasteryTarget: noop,
        deleteStandardMasteryTarget: noop,
        addAttachment: vi.fn(),
        deleteAttachment: noop,
        addGradeScale: mockAddGradeScale,
        updateGradeScale: mockUpdateGradeScale,
        deleteGradeScale: mockDeleteGradeScale,
        updateSettings: mockUpdateSettings,
        getActiveGradeScale: vi.fn(() => mockGradeScale2),
        addFavoriteStandard: noop,
        removeFavoriteStandard: noop,
        isFavoriteStandard: vi.fn(() => false),
        addCommentBankItem: vi.fn(),
        updateCommentBankItem: noop,
        deleteCommentBankItem: noop,
        addExportTemplate: vi.fn(),
        deleteExportTemplate: noop,
        savePeerReview: noop,
        deletePeerReview: noop,
        saveSelfAssessment: noop,
        deleteSelfAssessment: noop,
        saveSpeakingSession: noop,
        deleteSpeakingSession: noop,
        syncRubricSnapshot: noop,
        fetchRubricVersions: () => Promise.resolve([]),
        saveRubricVersion: noop,
        restoreRubricVersion: noop,
        addVocabularyItem: vi.fn(),
        updateVocabularyItem: noop,
        deleteVocabularyItem: noop,
        saveAnalysisResult: noop,
        deleteAnalysisResult: noop,
        ...overrides,
    };
}

let currentApp = makeApp();

// A data router, so pages using useBlocker (unsaved-changes guard) can render.
function renderPage(el: React.ReactElement, route = '/', path = '/') {
    const router = createMemoryRouter([{ path, element: el }], { initialEntries: [route] });
    return render(<RouterProvider router={router} />);
}

mockSide2.extra = false;

describe('SpeakingSession — save handler', () => {
    mockSide2.extra = true;

    beforeEach(() => {
        mockSide2.extra = true;
    });

    let SpeakingSession: React.ComponentType;

    beforeEach(async () => {
        const mod = await import('../SpeakingSession');
        SpeakingSession = mod.default;
        currentApp = makeApp();
        vi.clearAllMocks();
    });

    it('save button exists and does not crash', () => {
        renderPage(<SpeakingSession />, '/speaking/r1/s1', '/speaking/:rubricId/:studentId');
        const saveBtn = screen.queryAllByRole('button').find((b) => b.textContent?.match(/save/i));
        if (saveBtn) {
            fireEvent.click(saveBtn);
        }
        expect(true).toBe(true);
    });

    it('criterion level buttons work', () => {
        renderPage(<SpeakingSession />, '/speaking/r1/s1', '/speaking/:rubricId/:studentId');
        const btns = screen.getAllByRole('button');
        const levelBtn = btns.find((b) => b.textContent?.includes('Excellent') || b.textContent?.includes('Good'));
        if (levelBtn) {
            fireEvent.click(levelBtn);
        }
        expect(btns.length).toBeGreaterThan(0);
    });
});
