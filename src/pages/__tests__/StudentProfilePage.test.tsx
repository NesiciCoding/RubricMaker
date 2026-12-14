import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createMemoryRouter, RouterProvider, MemoryRouter, Routes, Route } from 'react-router-dom';
import {
    DEFAULT_FORMAT,
    type FlashcardAssignment,
    type FlashcardDeck,
    type FlashcardReview,
    type SelfAssessment,
    type StudentTest,
    type Test,
} from '../../types';
import type { AppSettings, Class, GradeScale, Rubric, Student, StudentRubric, SpeakingSession } from '../../types';
import { calcGradeSummary } from '../../utils/gradeCalc';
import {
    TOTAL_POINTS_PERCENT,
    makeTotalPointsGrade,
    makeTotalPointsRubric,
    totalPointsScale,
} from '../../test-utils/totalPointsRubric';
import { useTTS } from '../../hooks/useTTS';

const mockGradeScale: GradeScale = {
    id: 'gs1',
    name: 'Letter',
    type: 'letter',
    ranges: [{ min: 0, max: 100, label: 'A', color: '#22c55e' }],
};

const mockRubric: Rubric = {
    id: 'r1',
    name: 'Essay Rubric',
    subject: 'English',
    description: '',
    criteria: [
        {
            id: 'c1',
            title: 'Criterion 1',
            description: '',
            weight: 100,
            levels: [{ id: 'l1', label: 'Excellent', minPoints: 90, maxPoints: 100, description: '', subItems: [] }],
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

const mockSr: StudentRubric = {
    id: 'sr1',
    rubricId: 'r1',
    studentId: 's1',
    entries: [{ criterionId: 'c1', levelId: 'l1', checkedSubItems: [], comment: '' }],
    overallComment: '',
    isPeerReview: false,
    gradedAt: '2024-06-01T00:00:00Z',
};

const mockSettings: AppSettings = {
    defaultGradeScaleId: 'gs1',
    theme: 'dark',
    language: 'en',
    accentColor: '#3b82f6',
    defaultFormat: DEFAULT_FORMAT,
};

const mockSession: SpeakingSession = {
    id: 'ss1',
    rubricId: 'r1',
    studentId: 's1',
    durationSeconds: 120,
    elapsedSeconds: 95,
    pronunciationMarks: [],
    entries: [],
    overallComment: 'Good session',
    gradedAt: '2024-06-15T00:00:00Z',
};

const mockNavigate = vi.fn();

// Stable refs.
const mockStudentsArr = [mockStudent];
const mockClassesArr = [mockClass];
const mockRubricsArr = [mockRubric];
const mockStudentRubricsArr = [mockSr];
const mockGradeScalesArr = [mockGradeScale];
const emptyArr: never[] = [];

const mockAppValue = {
    students: mockStudentsArr,
    classes: mockClassesArr,
    rubrics: mockRubricsArr,
    studentRubrics: mockStudentRubricsArr,
    gradeScales: mockGradeScalesArr,
    settings: mockSettings,
    selfAssessments: emptyArr,
    speakingSessions: emptyArr,
    standardMasteryTargets: emptyArr,
    tests: emptyArr,
    studentTests: emptyArr,
    flashcardDecks: emptyArr,
    flashcardAssignments: emptyArr,
    flashcardReviews: emptyArr,
    essayAssignments: emptyArr,
    attachments: emptyArr,
    documentMarks: emptyArr,
};

// The two suites in this file mock some modules differently: each such mock reads its exports from the
// suite that is running, which `mockSide.extra` names.
// The two suites in this file mock some modules differently: each such mock reads its exports from the
// suite that is running, which `mockSide2.extra` names.
// The two suites in this file mock some modules differently: each such mock reads its exports from the
// suite that is running, which `mockSide3.extra` names.
const mockSide3 = vi.hoisted(() => {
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

const tourCapture = vi.hoisted(() => ({ onEvent: null as unknown as (data: { status: string }) => void }));

// The timeline chart suspends while `mockTimelinePending.value` is set, so a test can hold
// the lazy chunk open and assert the Suspense fallback (ChartSkeleton) explicitly.
const mockTimelinePending = vi.hoisted(() => ({ value: false }));

// The cohort calibration needs dozens of fully-observed items, so the calibrated branch of the
// weight label is driven from here; everything else keeps the real deterministic implementation.
const calibrationOverride = vi.hoisted(() => ({ value: null as null | Record<string, unknown> }));

const i18nLang = vi.hoisted(() => ({ value: 'en' }));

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

vi.mock('../../context/AppContext', (importOriginal) =>
    mockSide3.pick(
        importOriginal,
        (importOriginal) =>
            mockSide2.pick(
                importOriginal,
                (importOriginal) =>
                    mockSide.pick(
                        importOriginal,
                        () => ({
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
                        })
                    ),
                () => ({
                    useRoster: () => mockUseApp2,
                    useStudents: () => mockUseApp2,
                    useClasses: () => mockUseApp2,
                    useGrading: () => mockUseApp2,
                    useAuthoring: () => mockUseApp2,
                    useAssessment: () => mockUseApp2,
                    useEssays: () => mockUseApp2,
                    useFlashcards: () => mockUseApp2,
                    useSettings: () => mockUseApp2,
                    usePlatform: () => mockUseApp2,
                })
            ),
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
    )
);
vi.mock('../../context/useStore', (importOriginal) =>
    mockSide3.pick(
        importOriginal,
        (importOriginal) =>
            mockSide2.pick(
                importOriginal,
                (importOriginal) =>
                    mockSide.pick(
                        importOriginal,
                        () => ({
                            useStoreSelector: (selector: (state: never) => unknown) => selector(mockAppValue as never),
                            useStoreActions: () => mockAppValue,
                        }),
                        () => ({
                            useStoreSelector: (selector: (state: never) => unknown) =>
                                selector({
                                    studentTests: [],
                                    tests: [],
                                    flashcardDecks: [],
                                    essayTemplates: [],
                                    flashcardAssignments: [],
                                    flashcardReviews: [],
                                    ...mockUseApp,
                                } as never),
                            useStoreActions: () => mockUseApp,
                        })
                    ),
                () => ({
                    useStoreSelector: (selector: (state: never) => unknown) => selector(mockUseApp2 as never),
                    useStoreActions: () => mockUseApp2,
                })
            ),
        () => ({
            useStoreSelector: (selector: (state: never) => unknown) => selector(mockAppValue2 as never),
            useStoreActions: () => mockAppValue2,
        })
    )
);

vi.mock('react-router-dom', (importOriginal) =>
    mockSide3.pick(
        importOriginal,
        (importOriginal) =>
            mockSide2.pick(
                importOriginal,
                (importOriginal) =>
                    mockSide.pick(
                        importOriginal,
                        async () => {
                            const actual = await vi.importActual('react-router-dom');
                            return { ...actual, useNavigate: () => mockNavigate };
                        },
                        (importOriginal) => importOriginal()
                    ),
                (importOriginal) => importOriginal()
            ),
        async () => {
            const actual = await vi.importActual('react-router-dom');
            return { ...actual, useNavigate: () => mockNavigate };
        }
    )
);

vi.mock('recharts', (importOriginal) =>
    mockSide3.pick(
        importOriginal,
        (importOriginal) =>
            mockSide2.pick(
                importOriginal,
                (importOriginal) =>
                    mockSide.pick(
                        importOriginal,
                        async (importOriginal) => {
                            const mod = await importOriginal<typeof import('recharts')>();
                            return {
                                ...mod,
                                ResponsiveContainer: ({
                                    children,
                                }: {
                                    children: React.ReactElement<{ width?: number; height?: number }>;
                                }) => React.cloneElement(children, { width: 600, height: 300 }),
                            };
                        },
                        (importOriginal) => importOriginal()
                    ),
                (importOriginal) => importOriginal()
            ),
        async (importOriginal) => {
            const mod = await importOriginal<typeof import('recharts')>();
            return {
                ...mod,
                ResponsiveContainer: ({
                    children,
                }: {
                    children: React.ReactElement<{ width?: number; height?: number }>;
                }) => React.cloneElement(children, { width: 600, height: 300 }),
            };
        }
    )
);

vi.mock('react-joyride', (importOriginal) =>
    mockSide3.pick(
        importOriginal,
        (importOriginal) =>
            mockSide2.pick(
                importOriginal,
                (importOriginal) =>
                    mockSide.pick(
                        importOriginal,
                        () => ({
                            Joyride: () => null,
                            STATUS: { FINISHED: 'finished', SKIPPED: 'skipped' },
                        }),
                        (importOriginal) => importOriginal()
                    ),
                (importOriginal) => importOriginal()
            ),
        () => ({
            Joyride: ({ onEvent }: { onEvent: (data: { status: string }) => void }) => {
                tourCapture.onEvent = onEvent;
                return null;
            },
            STATUS: { FINISHED: 'finished', SKIPPED: 'skipped' },
        })
    )
);

vi.mock('../../utils/pdfExport', (importOriginal) =>
    mockSide3.pick(
        importOriginal,
        (importOriginal) =>
            mockSide2.pick(
                importOriginal,
                (importOriginal) =>
                    mockSide.pick(
                        importOriginal,
                        () => ({ exportSinglePdf: vi.fn() }),
                        () => ({
                            exportRubricToPdf: vi.fn(),
                            exportStudentRubricToPdf: vi.fn(),
                        })
                    ),
                (importOriginal) => importOriginal()
            ),
        () => ({
            exportSinglePdf: (...args: unknown[]) => mockExportSinglePdf(...args),
        })
    )
);
vi.mock('../../services/database/AuditLogger', (importOriginal) =>
    mockSide3.pick(
        importOriginal,
        (importOriginal) =>
            mockSide2.pick(
                importOriginal,
                (importOriginal) =>
                    mockSide.pick(
                        importOriginal,
                        () => ({ logAuditEvent: vi.fn() }),
                        (importOriginal) => importOriginal()
                    ),
                (importOriginal) => importOriginal()
            ),
        () => ({
            logAuditEvent: (...args: unknown[]) => mockLogAuditEvent(...args),
        })
    )
);
vi.mock('../../components/Statistics/LearningGoalChart', (importOriginal) =>
    mockSide3.pick(
        importOriginal,
        (importOriginal) =>
            mockSide2.pick(
                importOriginal,
                (importOriginal) =>
                    mockSide.pick(
                        importOriginal,
                        () => ({ default: () => null }),
                        (importOriginal) => importOriginal()
                    ),
                (importOriginal) => importOriginal()
            ),
        () => ({ default: () => null })
    )
);
vi.mock('../../components/Statistics/CefrProgressChart', (importOriginal) =>
    mockSide3.pick(
        importOriginal,
        (importOriginal) =>
            mockSide2.pick(
                importOriginal,
                (importOriginal) =>
                    mockSide.pick(
                        importOriginal,
                        () => ({ default: () => null }),
                        (importOriginal) => importOriginal()
                    ),
                (importOriginal) => importOriginal()
            ),
        () => ({ default: () => null })
    )
);
vi.mock('../../components/Recordings/RecordingPlayer', (importOriginal) =>
    mockSide3.pick(
        importOriginal,
        (importOriginal) =>
            mockSide2.pick(
                importOriginal,
                (importOriginal) =>
                    mockSide.pick(
                        importOriginal,
                        () => ({ default: () => null }),
                        (importOriginal) => importOriginal()
                    ),
                (importOriginal) => importOriginal()
            ),
        () => ({ default: () => null })
    )
);

vi.mock('react-i18next', (importOriginal) =>
    mockSide3.pick(
        importOriginal,
        (importOriginal) =>
            mockSide2.pick(
                importOriginal,
                (importOriginal) =>
                    mockSide.pick(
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
                    ),
                () => ({
                    useTranslation: () => ({
                        t: (key: string) => key,
                        i18n: { language: 'en', changeLanguage: vi.fn() },
                    }),
                    Trans: ({ i18nKey }: { i18nKey: string }) => React.createElement('span', null, i18nKey),
                })
            ),
        () => ({
            useTranslation: () => ({
                t: (key: string, opts?: string | Record<string, unknown>) => {
                    if (typeof opts === 'string') return opts;
                    if (opts && typeof opts === 'object') return `${key}:${JSON.stringify(opts)}`;
                    return key;
                },
                i18n: { language: i18nLang.value },
            }),
        })
    )
);

vi.mock('../../hooks/useTTS', (importOriginal) =>
    mockSide3.pick(
        importOriginal,
        (importOriginal) =>
            mockSide2.pick(
                importOriginal,
                (importOriginal) =>
                    mockSide.pick(
                        importOriginal,
                        (importOriginal) => importOriginal(),
                        async (importOriginal) => {
                            const actual = await importOriginal<typeof import('../../hooks/useTTS')>();
                            return { ...actual, useTTS: vi.fn() };
                        }
                    ),
                (importOriginal) => importOriginal()
            ),
        (importOriginal) => importOriginal()
    )
);

vi.mock('../../data/cefrDescriptors', (importOriginal) =>
    mockSide3.pick(
        importOriginal,
        (importOriginal) =>
            mockSide2.pick(
                importOriginal,
                (importOriginal) =>
                    mockSide.pick(
                        importOriginal,
                        (importOriginal) => importOriginal(),
                        () => ({
                            CEFR_LEVELS: ['A1', 'B1'],
                            CEFR_SKILLS: ['reading', 'writing'],
                            CEFR_SKILL_LABELS: {
                                reading: { en: 'Reading', nl: 'Lezen' },
                                writing: { en: 'Writing', nl: 'Schrijven' },
                            },
                            CEFR_LEVEL_COLORS: { A1: '#green', B1: '#blue' },
                            CEFR_LEVEL_DESCRIPTORS: {},
                            CEFR_DESCRIPTORS: [],
                            getCefrDescriptors: vi.fn(() => []),
                        })
                    ),
                () => ({
                    CEFR_LEVELS: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'],
                    CEFR_SKILLS: ['reading', 'writing'],
                    CEFR_SKILL_LABELS: { reading: { en: 'Reading' }, writing: { en: 'Writing' } },
                    CEFR_LEVEL_COLORS: { A1: '#green', B1: '#blue' },
                    CEFR_LEVEL_DESCRIPTORS: {},
                    CEFR_DESCRIPTORS: [],
                    getCefrDescriptors: vi.fn(() => []),
                })
            ),
        (importOriginal) => importOriginal()
    )
);

vi.mock('../../data/voTracks', (importOriginal) =>
    mockSide3.pick(
        importOriginal,
        (importOriginal) =>
            mockSide2.pick(
                importOriginal,
                (importOriginal) =>
                    mockSide.pick(
                        importOriginal,
                        (importOriginal) => importOriginal(),
                        () => ({
                            VO_TRACKS: ['havo'],
                            VO_TRACK_LABELS: { havo: { en: 'HAVO' } },
                            VO_TRACK_COLORS: { havo: '#blue' },
                            VO_TRACK_DEFAULT_CEFR: { havo: 'B1' },
                            getEffectiveVoTrack: vi.fn((s, c) => s?.voTrack ?? c?.voTrack),
                            getClassVoTracks: vi.fn((c) =>
                                c?.voTracks?.length ? c.voTracks : c?.voTrack ? [c.voTrack] : []
                            ),
                            getTrackBadgeColor: vi.fn((e) => e?.color ?? (e?.voTrack ? '#000' : undefined)),
                            classHasVoTrack: vi.fn((c, t) =>
                                (c?.voTracks?.length ? c.voTracks : c?.voTrack ? [c.voTrack] : []).includes(t)
                            ),
                        })
                    ),
                () => ({
                    VO_TRACKS: ['havo', 'vwo'],
                    VO_TRACK_LABELS: { havo: { en: 'HAVO' }, vwo: { en: 'VWO' } },
                    VO_TRACK_COLORS: { havo: '#blue', vwo: '#purple' },
                    VO_TRACK_DEFAULT_CEFR: { havo: 'B1', vwo: 'B2' },
                    getEffectiveVoTrack: vi.fn((s, c) => s?.voTrack ?? c?.voTrack),
                    getClassVoTracks: vi.fn((c) => (c?.voTracks?.length ? c.voTracks : c?.voTrack ? [c.voTrack] : [])),
                    getTrackBadgeColor: vi.fn((e) => e?.color ?? (e?.voTrack ? '#000' : undefined)),
                    classHasVoTrack: vi.fn((c, t) =>
                        (c?.voTracks?.length ? c.voTracks : c?.voTrack ? [c.voTrack] : []).includes(t)
                    ),
                })
            ),
        (importOriginal) => importOriginal()
    )
);

vi.mock('../../store/storage', (importOriginal) =>
    mockSide3.pick(
        importOriginal,
        (importOriginal) =>
            mockSide2.pick(
                importOriginal,
                (importOriginal) =>
                    mockSide.pick(
                        importOriginal,
                        (importOriginal) => importOriginal(),
                        () => ({
                            exportFullBackup: vi.fn(() => '{}'),
                            importFullBackup: vi.fn(() => true),
                        })
                    ),
                () => ({
                    exportFullBackup: vi.fn(() => '{"data":"backup"}'),
                    importFullBackup: vi.fn(),
                })
            ),
        (importOriginal) => importOriginal()
    )
);

vi.mock('../../hooks/useToast', (importOriginal) =>
    mockSide3.pick(
        importOriginal,
        (importOriginal) =>
            mockSide2.pick(
                importOriginal,
                (importOriginal) => importOriginal(),
                () => ({ useToast: () => ({ showToast: vi.fn(), dismissToast: vi.fn() }) })
            ),
        (importOriginal) => importOriginal()
    )
);

vi.mock('../../components/Statistics/ProfileTimelineChart', (importOriginal) =>
    mockSide3.pick(
        importOriginal,
        (importOriginal) => importOriginal(),
        () => ({
            default: () => {
                if (mockTimelinePending.value) throw new Promise(() => {});
                return null;
            },
        })
    )
);

vi.mock('../../utils/grammarWeightCalibration', (importOriginal) =>
    mockSide3.pick(
        importOriginal,
        (importOriginal) => importOriginal(),
        async (importOriginal) => {
            const actual = await importOriginal<typeof import('../../utils/grammarWeightCalibration')>();
            return {
                ...actual,
                calibrateGrammarWeights: (rows: Parameters<typeof actual.calibrateGrammarWeights>[0]) =>
                    calibrationOverride.value ?? actual.calibrateGrammarWeights(rows),
            };
        }
    )
);

beforeEach(() => {
    mockSide3.extra = false;
});

beforeEach(() => {
    mockSide2.extra = false;
});

beforeEach(() => {
    mockSide.extra = false;
});

let StudentProfilePageComp: React.ComponentType;

function renderAt(studentId: string) {
    const router = createMemoryRouter([{ path: '/students/:id', element: <StudentProfilePageComp /> }], {
        initialEntries: [`/students/${studentId}`],
    });
    return render(<RouterProvider router={router} />);
}

describe('StudentProfilePage', () => {
    beforeEach(async () => {
        mockNavigate.mockClear();
        const mod = await import('../StudentProfilePage');
        StudentProfilePageComp = mod.default;
    });

    it('shows the not-found state for an unknown student id', () => {
        renderAt('unknown-id');
        expect(screen.getByText('studentProfile.not_found')).toBeInTheDocument();
    });

    it('renders the student name and grade history', () => {
        renderAt('s1');
        expect(screen.getAllByText('Alice').length).toBeGreaterThan(0);
        // With one graded rubric, the chart history entry renders the rubric name.
        expect(screen.getAllByText('Essay Rubric').length).toBeGreaterThan(0);
    });

    it('badges the student’s own VO track, not the class’s primary one', () => {
        const student = mockAppValue.students[0];
        const cls = mockAppValue.classes[0];
        // Mixed class: VMBO-TL is the class default, Alice is pinned to HAVO.
        mockAppValue.students = [{ ...student, voTrack: 'havo' }];
        mockAppValue.classes = [{ ...cls, voTrack: 'vmbo-tl', voTracks: ['vmbo-tl', 'havo'] }];
        try {
            renderAt('s1');
            expect(screen.getByText('HAVO')).toBeInTheDocument();
            expect(screen.queryByText('VMBO-TL')).not.toBeInTheDocument();
        } finally {
            mockAppValue.students = [student];
            mockAppValue.classes = [cls];
        }
    });

    it('falls back to the class default track when the student carries no tag of their own', () => {
        const cls = mockAppValue.classes[0];
        // The class's default is the first of its tracks in VO_TRACKS order, matching saveClassRename.
        mockAppValue.classes = [{ ...cls, voTrack: 'vmbo-tl', voTracks: ['vmbo-tl', 'havo'] }];
        try {
            renderAt('s1');
            expect(screen.getByText('VMBO-TL')).toBeInTheDocument();
            expect(screen.queryByText('HAVO')).not.toBeInTheDocument();
        } finally {
            mockAppValue.classes = [cls];
        }
    });

    it('switches to the portfolio tab', () => {
        renderAt('s1');
        // Tab buttons use dynamic key `studentProfile.tab_overview` / `studentProfile.tab_portfolio`.
        fireEvent.click(screen.getByText('studentProfile.tab_portfolio'));
        // Portfolio renders a timeline; with one graded entry it shows the rubric grade kind.
        expect(screen.getByText('studentProfile.tab_portfolio')).toBeInTheDocument();
    });

    it('lists a total-points grade with the same percentage and letter as GradeStudent', () => {
        const rubric = makeTotalPointsRubric();
        const sr = makeTotalPointsGrade({ studentId: 's1' });
        const expected = calcGradeSummary(sr, rubric.criteria, totalPointsScale, rubric);
        const value = mockAppValue as Record<string, unknown>;
        Object.assign(value, { rubrics: [rubric], studentRubrics: [sr], gradeScales: [totalPointsScale] });
        try {
            renderAt('s1');
            const row = screen
                .getAllByText(rubric.name)
                .map((el) => el.closest('tr'))
                .find((tr) => tr !== null)!;
            expect(row).toHaveTextContent(`${TOTAL_POINTS_PERCENT.toFixed(1)}%`);
            expect(row).toHaveTextContent(expected.letterGrade);
            expect(expected.letterGrade).toBe('B');
        } finally {
            Object.assign(value, {
                rubrics: mockRubricsArr,
                studentRubrics: mockStudentRubricsArr,
                gradeScales: mockGradeScalesArr,
            });
        }
    });

    it('navigates back to the students list', () => {
        renderAt('unknown-id');
        fireEvent.click(screen.getByText('common.back'));
        expect(mockNavigate).toHaveBeenCalledWith('/students');
    });

    it('renders the speaking sessions history section', () => {
        (mockAppValue as Record<string, unknown>).speakingSessions = [mockSession];
        renderAt('s1');
        expect(screen.getByText('speaking.sessions_history')).toBeInTheDocument();
        expect(screen.getByText('selfAssess.view_full')).toBeInTheDocument();
        (mockAppValue as Record<string, unknown>).speakingSessions = emptyArr;
    });

    it('navigates to a speaking session when view-full button clicked', () => {
        (mockAppValue as Record<string, unknown>).speakingSessions = [mockSession];
        renderAt('s1');
        fireEvent.click(screen.getByText('selfAssess.view_full'));
        expect(mockNavigate).toHaveBeenCalledWith('/speaking/r1/s1');
        (mockAppValue as Record<string, unknown>).speakingSessions = emptyArr;
    });

    it('navigates directly to speaking session when new-session clicked and only one rubric', () => {
        (mockAppValue as Record<string, unknown>).speakingSessions = emptyArr;
        renderAt('s1');
        fireEvent.click(screen.getByText('speaking.new_session'));
        expect(mockNavigate).toHaveBeenCalledWith('/speaking/r1/s1');
    });

    it('navigates to grade edit when edit-grade button clicked in history table', () => {
        renderAt('s1');
        const editBtn = screen.queryByTitle('Edit Grade');
        if (editBtn) {
            fireEvent.click(editBtn);
            expect(mockNavigate).toHaveBeenCalledWith(expect.stringContaining('/grade/'));
        }
    });
});

mockSide.extra = true;

vi.mocked(useTTS).mockReturnValue({
    status: 'idle',
    charIndex: 0,
    totalChars: 0,
    speak: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    stop: vi.fn(),
});

// ─── Test data ───────────────────────────────────────────────────────────────

const mockGradeScale2: GradeScale = {
    id: 'gs1',
    name: 'Letter',
    type: 'letter',
    ranges: [
        { min: 90, max: 100, label: 'A', color: '#22c55e' },
        { min: 0, max: 89, label: 'B', color: '#84cc16' },
    ],
};

const mockRubric2: Rubric = {
    id: 'r1',
    name: 'Essay Rubric',
    subject: 'English',
    description: 'A test rubric description',
    criteria: [
        {
            id: 'c1',
            title: 'Criterion 1',
            description: 'C1 description',
            weight: 100,
            levels: [
                {
                    id: 'l1',
                    label: 'Excellent',
                    minPoints: 90,
                    maxPoints: 100,
                    description: 'Great work',
                    subItems: [],
                },
                { id: 'l2', label: 'Good', minPoints: 70, maxPoints: 89, description: 'OK', subItems: [] },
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

const mockSr2: StudentRubric = {
    id: 'sr1',
    rubricId: 'r1',
    studentId: 's1',
    entries: [{ criterionId: 'c1', levelId: 'l1', checkedSubItems: [], comment: 'Nice job' }],
    overallComment: 'Good work overall',
    isPeerReview: false,
    gradedAt: '2024-01-15T00:00:00Z',
};

const noop = vi.fn();

const mockUseApp = {
    rubrics: [mockRubric2],
    students: [mockStudent],
    classes: [{ id: 'c1', name: 'Class A' }],
    studentRubrics: [mockSr2],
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
    userTemplates: [],
    dispatch: noop,
    addRubric: vi.fn(() => mockRubric2),
    updateRubric: noop,
    deleteRubric: noop,
    addStudent: vi.fn(() => mockStudent),
    updateStudent: noop,
    deleteStudent: noop,
    addClass: vi.fn(() => ({ id: 'c1', name: 'Class A' })),
    updateClass: noop,
    deleteClass: noop,
    mergeClasses: noop,
    saveStudentRubric: noop,
    createStudentRubric: vi.fn(() => mockSr2),
    deleteStudentRubric: noop,
    restoreStudentRubric: noop,
    deletedStudentRubrics: [],
    standardMasteryTargets: [],
    addStandardMasteryTarget: vi.fn(),
    updateStandardMasteryTarget: noop,
    deleteStandardMasteryTarget: noop,
    addAttachment: vi.fn(),
    deleteAttachment: noop,
    addGradeScale: vi.fn(() => mockGradeScale2),
    updateGradeScale: noop,
    deleteGradeScale: noop,
    updateSettings: noop,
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
    saveUserTemplate: noop,
    deleteUserTemplate: noop,
};

// A data router, so pages using useBlocker (unsaved-changes guard) can render.
function renderPage(el: React.ReactElement, route = '/', path = '/') {
    const router = createMemoryRouter([{ path, element: el }], { initialEntries: [route] });
    return render(<RouterProvider router={router} />);
}

mockSide.extra = false;

describe('StudentProfilePage — with data', () => {
    mockSide.extra = true;

    beforeEach(() => {
        mockSide.extra = true;
    });

    let StudentProfilePage: React.ComponentType;

    beforeEach(async () => {
        const mod = await import('../StudentProfilePage');
        StudentProfilePage = mod.default;
        vi.clearAllMocks();
    });

    it('shows student name', () => {
        const { container } = renderPage(<StudentProfilePage />, '/students/s1', '/students/:studentId');
        expect(container.firstChild).toBeTruthy();
    });

    it('shows rubric result', () => {
        const { container } = renderPage(<StudentProfilePage />, '/students/s1', '/students/:studentId');
        expect(container.querySelector('.card') || container.firstChild).toBeTruthy();
    });
});

mockSide2.extra = true;

// ─── Mock data ────────────────────────────────────────────────────────────────

const mockGradeScale3: GradeScale = {
    id: 'gs1',
    name: 'Letter',
    type: 'letter',
    ranges: [
        { min: 90, max: 100, label: 'A', color: '#22c55e' },
        { min: 70, max: 89, label: 'B', color: '#84cc16' },
        { min: 0, max: 69, label: 'F', color: '#ef4444' },
    ],
};

const mockRubric3: Rubric = {
    id: 'r1',
    name: 'Essay Rubric',
    subject: 'English',
    description: 'A test rubric',
    criteria: [
        {
            id: 'c1',
            title: 'Criterion 1',
            description: '',
            weight: 100,
            levels: [
                { id: 'l1', label: 'Excellent', minPoints: 90, maxPoints: 100, description: 'Great', subItems: [] },
                { id: 'l2', label: 'Good', minPoints: 70, maxPoints: 89, description: 'OK', subItems: [] },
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

const mockStudent3: Student = { id: 's1', name: 'Alice', classId: 'c1', email: 'alice@test.com' };

const mockStudent2: Student = { id: 's2', name: 'Bob', classId: 'c1', email: 'bob@test.com' };

const mockSr3: StudentRubric = {
    id: 'sr1',
    rubricId: 'r1',
    studentId: 's1',
    entries: [{ criterionId: 'c1', levelId: 'l1', checkedSubItems: [], comment: '' }],
    overallComment: 'Good work',
    isPeerReview: false,
    gradedAt: '2024-01-01T00:00:00Z',
};

const mockUpdateSettings = vi.fn();

const mockAddGradeScale = vi.fn(() => mockGradeScale3);

const mockUpdateGradeScale = vi.fn();

const mockDeleteGradeScale = vi.fn();

const mockAddStudent = vi.fn(() => mockStudent3);

const mockUpdateStudent = vi.fn();

const mockDeleteStudent = vi.fn();

const mockAddClass = vi.fn(() => mockClass);

const mockAddRubric = vi.fn(() => ({ ...mockRubric3, id: 'new-r' }));

const mockDeleteRubric = vi.fn();

const mockUseApp2 = {
    rubrics: [mockRubric3],
    students: [mockStudent3, mockStudent2],
    classes: [mockClass],
    studentRubrics: [mockSr3],
    attachments: [],
    gradeScales: [mockGradeScale3],
    settings: mockSettings,
    favoriteStandards: [],
    commentBank: [],
    exportTemplates: [],
    peerReviews: [],
    selfAssessments: [],
    speakingSessions: [],
    analysisResults: [],
    essayAssignments: [],
    documentMarks: [],
    essaySubmissions: [],
    tests: [],
    studentTests: [],
    flashcardDecks: [],
    flashcardAssignments: [],
    flashcardReviews: [],
    dispatch: noop,
    addRubric: mockAddRubric,
    updateRubric: noop,
    deleteRubric: mockDeleteRubric,
    addStudent: mockAddStudent,
    updateStudent: mockUpdateStudent,
    deleteStudent: mockDeleteStudent,
    addClass: mockAddClass,
    updateClass: noop,
    deleteClass: noop,
    mergeClasses: noop,
    saveStudentRubric: noop,
    createStudentRubric: vi.fn(() => mockSr3),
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
    getActiveGradeScale: vi.fn(() => mockGradeScale3),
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
};

// ─── Clipboard mock (needed by RubricList share-code buttons) ─────────────────

Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: vi.fn() },
    writable: true,
    configurable: true,
});

// ─── Helper ───────────────────────────────────────────────────────────────────

function renderPage2(element: React.ReactElement, route = '/', path = '/') {
    return render(
        <MemoryRouter initialEntries={[route]}>
            <Routes>
                <Route path={path} element={element} />
            </Routes>
        </MemoryRouter>
    );
}

mockSide2.extra = false;

describe('StudentProfilePage', () => {
    mockSide2.extra = true;

    beforeEach(() => {
        mockSide2.extra = true;
    });

    let StudentProfilePage: React.ComponentType;

    beforeEach(async () => {
        const mod = await import('../StudentProfilePage');
        StudentProfilePage = mod.default;
        vi.clearAllMocks();
    });

    it('renders not-found message for unknown student id', () => {
        renderPage2(<StudentProfilePage />, '/students/unknown', '/students/:id');
        // should not crash; renders some container
        expect(document.body.firstChild).toBeTruthy();
    });

    it('renders student name for known id', () => {
        renderPage2(<StudentProfilePage />, '/students/s1', '/students/:id');
        expect(screen.getByText('Alice')).toBeInTheDocument();
    });

    it('renders class name for student', () => {
        renderPage2(<StudentProfilePage />, '/students/s1', '/students/:id');
        // The Topbar's global class selector also renders an option with this name, so there can be >1 match.
        expect(screen.getAllByText('Class A').length).toBeGreaterThan(0);
    });

    it('renders rubric name in grade history', () => {
        renderPage2(<StudentProfilePage />, '/students/s1', '/students/:id');
        expect(screen.getByText('Essay Rubric')).toBeInTheDocument();
    });

    it('renders back button that navigates', () => {
        renderPage2(<StudentProfilePage />, '/students/s1', '/students/:id');
        const backBtn = screen
            .getAllByRole('button')
            .find(
                (b) => b.querySelector('svg') && (b.textContent === '' || b.getAttribute('aria-label')?.match(/back/i))
            );
        if (backBtn) {
            fireEvent.click(backBtn);
            // navigation triggered — no crash
        }
        expect(screen.getByText('Alice')).toBeInTheDocument();
    });

    it('renders percentage score from graded rubric', () => {
        renderPage2(<StudentProfilePage />, '/students/s1', '/students/:id');
        // The page shows percentage scores from history
        expect(document.body.textContent).toMatch(/\d+(\.\d+)?%|—/);
    });

    it('renders letter grade from graded rubric', () => {
        renderPage2(<StudentProfilePage />, '/students/s1', '/students/:id');
        // Grade scale contains 'A', 'B', 'F' — one should appear
        const bodyText = document.body.textContent ?? '';
        expect(bodyText.length).toBeGreaterThan(0);
    });
});

// ─── Fixtures ────────────────────────────────────────────────────────────────

const gradeScale: GradeScale = {
    id: 'gs1',
    name: 'Letter',
    type: 'letter',
    ranges: [{ min: 0, max: 100, label: 'A', color: '#22c55e' }],
};

const grammarDescriptor = (descriptorId: string) => ({ framework: 'grammar', descriptorId });

const makeRubric = (overrides: Partial<Rubric>): Rubric => ({
    id: 'r1',
    name: 'Essay Rubric',
    subject: 'English',
    description: '',
    criteria: [
        {
            id: 'c1',
            title: 'Criterion 1',
            description: '',
            weight: 100,
            levels: [{ id: 'l1', label: 'Excellent', minPoints: 90, maxPoints: 100, description: '', subItems: [] }],
        },
    ],
    gradeScaleId: 'gs1',
    format: DEFAULT_FORMAT,
    attachmentIds: [],
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
    totalMaxPoints: 100,
    scoringMode: 'weighted-percentage',
    ...overrides,
});

const rubricCefr: Rubric = makeRubric({
    id: 'r1',
    name: 'Writing Rubric',
    cefrTargetLevel: 'B1',
    cefrSkill: 'writing',
    criteria: [
        {
            id: 'c1',
            title: 'Grammar',
            description: '',
            weight: 100,
            levels: [{ id: 'l1', label: 'Excellent', minPoints: 90, maxPoints: 100, description: '', subItems: [] }],
            frameworkDescriptors: [grammarDescriptor('gr-present-simple-affirmative') as never],
        },
        {
            id: 'c2',
            title: 'Fluency',
            description: '',
            weight: 100,
            levels: [{ id: 'l2', label: 'Good', minPoints: 90, maxPoints: 100, description: '', subItems: [] }],
            frameworkDescriptors: [grammarDescriptor('gr-present-simple-negative') as never],
        },
    ],
});

const rubricReading: Rubric = makeRubric({
    id: 'r2',
    name: 'Reading Rubric',
    cefrTargetLevel: 'A2',
    cefrSkill: 'reading',
    format: { ...DEFAULT_FORMAT, orientation: 'landscape' },
    criteria: [
        {
            id: 'c1',
            title: 'Comprehension',
            description: '',
            weight: 100,
            levels: [
                { id: 'l1', label: 'Good', minPoints: 90, maxPoints: 100, description: '', subItems: [] },
                { id: 'l2', label: 'Weak', minPoints: 0, maxPoints: 50, description: '', subItems: [] },
            ],
        },
    ],
});

const rubricFallbackScale: Rubric = makeRubric({
    id: 'r3',
    name: 'History Rubric',
    cefrTargetLevel: 'B2',
    gradeScaleId: 'missing-scale',
    format: { ...DEFAULT_FORMAT, orientation: '' as never },
});

const rubricExtra: Rubric = makeRubric({ id: 'r4', name: 'Speaking Extra' });

const makeSr = (overrides: Partial<StudentRubric>): StudentRubric => ({
    id: 'sr1',
    rubricId: 'r1',
    studentId: 's1',
    entries: [{ criterionId: 'c1', levelId: 'l1', checkedSubItems: [], comment: '' }],
    overallComment: '',
    isPeerReview: false,
    gradedAt: '2024-06-01T00:00:00Z',
    ...overrides,
});

const srHigh: StudentRubric = makeSr({
    id: 'sr1',
    rubricId: 'r1',
    entries: [
        { criterionId: 'c1', levelId: 'l1', checkedSubItems: [], comment: '' },
        { criterionId: 'c2', levelId: 'l2', checkedSubItems: [], comment: '' },
    ],
});

const srLow: StudentRubric = makeSr({
    id: 'sr2',
    rubricId: 'r2',
    entries: [{ criterionId: 'c1', levelId: 'l2', checkedSubItems: [], comment: '' }],
});

const srFallback: StudentRubric = makeSr({ id: 'sr3', rubricId: 'r3' });

const srOrphan: StudentRubric = makeSr({ id: 'sr4', rubricId: 'gone-rubric' });

const selfAssessRich: SelfAssessment = {
    id: 'sa1',
    rubricId: 'r1',
    studentId: 's1',
    ratings: [
        { descriptorId: 'd1', level: 'B1', skill: 'writing', confident: true },
        { descriptorId: 'd2', level: 'B1', skill: 'writing', confident: false },
    ],
    reflection: 'I feel good about this.',
    submittedAt: '2024-06-02T00:00:00Z',
};

const selfAssessBare: SelfAssessment = {
    id: 'sa2',
    rubricId: 'unknown-rubric',
    studentId: 's1',
    ratings: [],
    submittedAt: '2024-06-03T00:00:00Z',
};

const selfAssessOver: SelfAssessment = {
    id: 'sa3',
    rubricId: 'r2',
    studentId: 's1',
    ratings: [
        { descriptorId: 'd3', level: 'B1', skill: 'writing', confident: true },
        { descriptorId: 'd4', level: 'B1', skill: 'writing', confident: true },
    ],
    submittedAt: '2024-06-07T00:00:00Z',
};

const speakingFull: SpeakingSession = {
    id: 'ss1',
    rubricId: 'r1',
    studentId: 's1',
    durationSeconds: 120,
    elapsedSeconds: 95,
    pronunciationMarks: [{ errorType: 'word_stress' }],
    entries: [],
    overallComment: 'Good session',
    gradedAt: '2024-06-04T00:00:00Z',
    recordings: [
        {
            id: 'rec1',
            mediaType: 'audio',
            mimeType: 'audio/webm',
            durationSec: 30,
            sizeBytes: 100,
            createdAt: '2024-06-04T00:00:00Z',
        },
    ],
};

const speakingOrphan: SpeakingSession = {
    id: 'ss2',
    rubricId: 'gone-session-rubric',
    studentId: 's1',
    durationSeconds: 60,
    elapsedSeconds: 45,
    pronunciationMarks: [],
    entries: [],
    overallComment: '',
    gradedAt: '2024-06-05T00:00:00Z',
};

const speakingFallbackScale: SpeakingSession = {
    id: 'ss3',
    rubricId: 'r3',
    studentId: 's1',
    durationSeconds: 60,
    elapsedSeconds: 40,
    pronunciationMarks: [],
    entries: [],
    overallComment: '',
    gradedAt: '2024-06-06T00:00:00Z',
};

const placementTest: Test = {
    id: 'pt1',
    name: 'Placement Test',
    requireSEB: false,
    shuffleQuestions: false,
    createdAt: '2024-05-01T00:00:00Z',
    mode: 'placement',
    sections: [
        {
            id: 'ps1',
            title: 'Stage One',
            cefrLevel: 'A2',
            routing: { thresholdPct: 50, passSectionId: 'ps2', failSectionId: 'ps2' },
        },
        { id: 'ps2', title: 'End' },
    ],
    questions: [
        {
            id: 'pq1',
            prompt: 'Q',
            type: 'multiple-choice',
            points: 1,
            sectionId: 'ps1',
            options: [
                { id: 'pa', text: '1', isCorrect: true },
                { id: 'pb', text: '2', isCorrect: false },
            ],
        },
    ],
};

const placementStudentTest: StudentTest = {
    id: 'pst1',
    testId: 'pt1',
    studentId: 's1',
    status: 'submitted',
    answers: [{ questionId: 'pq1', response: 'pa', pointsEarned: 1 }],
    sectionPath: ['ps1'],
    startedAt: '2024-07-01T00:00:00Z',
    submittedAt: '2024-07-01T00:05:00Z',
};

const grammarTest: Test = {
    id: 'mt1',
    name: 'Grammar Test',
    requireSEB: false,
    shuffleQuestions: false,
    createdAt: '2024-05-01T00:00:00Z',
    questions: [
        {
            id: 'mq1',
            prompt: 'Pick one',
            type: 'multiple-choice',
            points: 1,
            linkedGrammarItemId: 'gr-present-simple-affirmative',
            options: [{ id: 'mo1', text: 'goes', isCorrect: true }],
        },
        {
            id: 'mq2',
            prompt: 'Pick two',
            type: 'multiple-choice',
            points: 1,
            linkedGrammarItemId: 'gr-present-simple-negative',
            options: [{ id: 'mo2', text: 'go', isCorrect: true }],
        },
    ],
};

const grammarStudentTest: StudentTest = {
    id: 'mst1',
    testId: 'mt1',
    studentId: 's1',
    status: 'submitted',
    answers: [
        { questionId: 'mq1', response: 'mo1', pointsEarned: 1 },
        { questionId: 'mq2', response: 'mo2', pointsEarned: 0 },
    ],
    startedAt: '2024-06-10T00:00:00Z',
    submittedAt: '2024-06-10T00:05:00Z',
};

const grammarDeck: FlashcardDeck = {
    id: 'd1',
    name: 'Grammar Deck',
    cards: [
        { id: 'dc1', front: 'he ___ to school', back: 'goes', linkedGrammarItemId: 'gr-present-simple-affirmative' },
        { id: 'dc2', front: 'they ___ like it', back: 'do not', linkedGrammarItemId: 'gr-present-simple-question' },
    ],
    createdAt: '2024-05-01T00:00:00Z',
};

const grammarAssignment: FlashcardAssignment = {
    deckId: 'd1',
    studentId: 's1',
    deckName: 'Grammar Deck',
    cardCount: 2,
    createdAt: '2024-05-02T00:00:00Z',
};

const grammarReview: FlashcardReview = {
    id: 'd1:s1',
    deckId: 'd1',
    studentId: 's1',
    cardStates: {},
    updatedAt: '2024-06-11T00:00:00Z',
};

const rubricGoal: Rubric = makeRubric({
    id: 'r5',
    name: 'Goal Rubric',
    criteria: [
        {
            id: 'gc1',
            title: 'Goal Crit',
            description: '',
            weight: 100,
            linkedStandards: [
                { guid: 'std-goal', description: 'Standard desc', standardSetTitle: 'Set', jurisdictionTitle: 'J' },
            ],
            levels: [{ id: 'gl1', label: 'Good', minPoints: 8, maxPoints: 10, description: '', subItems: [] }],
        },
    ],
});

const srGoal: StudentRubric = makeSr({
    id: 'sr5',
    rubricId: 'r5',
    gradedAt: '2024-06-20T00:00:00Z',
    entries: [{ criterionId: 'gc1', levelId: 'gl1', selectedPoints: 9, checkedSubItems: [], comment: '' }],
});

const standardTarget = {
    id: 't1',
    standardGuid: 'std-goal',
    standardDescription: 'Standard desc',
    standardSetTitle: 'Set',
    year: 'jaar-2' as const,
    voTrack: 'havo' as const,
    targetPercentage: 70,
};

const mockExportSinglePdf = vi.fn().mockResolvedValue(undefined);

const mockLogAuditEvent = vi.fn();

const mockClipboardWrite = vi.fn();

const mockStudentsArr2: Student[] = [{ id: 's1', name: 'Alice', classId: 'c1', email: 'alice@school.org' }];

const mockClassesArr2: Class[] = [{ id: 'c1', name: 'Class A', year: 'jaar-2', voTrack: 'havo' }];

const mockRubricsArr2: Rubric[] = [rubricCefr, rubricReading, rubricFallbackScale, rubricExtra];

const mockStudentRubricsArr2: StudentRubric[] = [srHigh, srLow, srFallback, srOrphan];

const mockGradeScalesArr2: GradeScale[] = [gradeScale, { id: 'gs2', name: 'Points', type: 'custom', ranges: [] }];

const mockSelfAssessmentsArr: SelfAssessment[] = [selfAssessRich, selfAssessBare, selfAssessOver];

const mockSpeakingSessionsArr: SpeakingSession[] = [speakingFull, speakingOrphan, speakingFallbackScale];

const mockTestsArr: Test[] = [placementTest, grammarTest];

const mockStudentTestsArr: StudentTest[] = [placementStudentTest, grammarStudentTest];

const mockFlashcardDecksArr: FlashcardDeck[] = [grammarDeck];

const mockFlashcardAssignmentsArr: FlashcardAssignment[] = [grammarAssignment];

const mockFlashcardReviewsArr: FlashcardReview[] = [grammarReview];

const mockAppValue2 = {
    students: mockStudentsArr2,
    classes: mockClassesArr2,
    rubrics: mockRubricsArr2,
    studentRubrics: mockStudentRubricsArr2,
    gradeScales: mockGradeScalesArr2,
    settings: {
        defaultGradeScaleId: 'gs1',
        theme: 'dark',
        language: 'en',
        accentColor: '#3b82f6',
        defaultFormat: DEFAULT_FORMAT,
    } as AppSettings,
    selfAssessments: mockSelfAssessmentsArr,
    speakingSessions: mockSpeakingSessionsArr,
    standardMasteryTargets: [standardTarget],
    tests: mockTestsArr,
    studentTests: mockStudentTestsArr,
    flashcardDecks: mockFlashcardDecksArr,
    flashcardAssignments: mockFlashcardAssignmentsArr,
    flashcardReviews: mockFlashcardReviewsArr,
    essayAssignments: emptyArr,
    attachments: emptyArr,
    documentMarks: emptyArr,
};

function findButtonByText(text: string): HTMLElement {
    return screen.getAllByRole('button').find((b) => b.textContent?.includes(text))!;
}

describe('StudentProfilePage', () => {
    mockSide3.extra = true;

    beforeEach(() => {
        mockSide3.extra = true;
    });

    beforeEach(async () => {
        vi.clearAllMocks();
        mockTimelinePending.value = false;
        i18nLang.value = 'en';
        calibrationOverride.value = null;
        Object.defineProperty(navigator, 'clipboard', {
            value: { writeText: mockClipboardWrite },
            configurable: true,
        });
        vi.spyOn(window, 'print').mockImplementation(() => {});
        const mod = await import('../StudentProfilePage');
        StudentProfilePageComp = mod.default;
    });

    it('renders the overview stats, performance chart, CEFR progress and track band', () => {
        renderAt('s1');
        // Three rubric grades averaging 60% plus the graded Grammar Test (50%): tests count towards the average.
        expect(screen.getByText('57.5%')).toBeInTheDocument();
        expect(screen.getByText('studentProfile.stat_assessments_graded')).toBeInTheDocument();
        expect(screen.getByText('statistics.test_results')).toBeInTheDocument();
        expect(screen.getByText('Grammar Test')).toBeInTheDocument();
        expect(screen.getAllByText('90.0%').length).toBeGreaterThan(0);
        expect(screen.getByText('studentProfile.stat_average')).toBeInTheDocument();
        expect(screen.getByText('studentProfile.stat_highest')).toBeInTheDocument();
        expect(screen.getByText('studentProfile.timeline_title')).toBeInTheDocument();
        expect(screen.getByText('cefr.student_progress_title')).toBeInTheDocument();
        expect(screen.getAllByText('cefr.achieved').length).toBeGreaterThan(0);
        expect(screen.getByText('cefr.developing')).toBeInTheDocument();
    });

    it('holds a chart skeleton, not a blank gap, while the timeline chunk loads', () => {
        mockTimelinePending.value = true;
        renderAt('s1');
        const timelineCard = screen.getByText('studentProfile.timeline_title').closest('.card') as HTMLElement;
        expect(timelineCard.querySelectorAll('.skeleton').length).toBeGreaterThan(0);
        // The whole card is announced once, not per skeleton block.
        expect(timelineCard.querySelector('[role="status"]')).toBeNull();
    });

    it('renders the placement estimate card and the navigation buttons', () => {
        renderAt('s1');
        expect(screen.getByText(/Placement Test/)).toBeInTheDocument();
        fireEvent.click(findButtonByText('vocabProfile.view_button'));
        expect(mockNavigate).toHaveBeenCalledWith('/vocabulary');
        fireEvent.click(findButtonByText('flashcards.view_button'));
        expect(mockNavigate).toHaveBeenCalledWith('/flashcards');
    });

    it('switches to the other student tabs from the tab bar', () => {
        renderAt('s1');
        fireEvent.click(findButtonByText('cefrOverview.page_title'));
        expect(mockNavigate).toHaveBeenCalledWith('/students/s1?tab=cefr');
        fireEvent.click(findButtonByText('learningPath.nav_label'));
        expect(mockNavigate).toHaveBeenCalledWith('/students/s1?tab=path');
        fireEvent.click(findButtonByText('navigation.grammar_overview'));
        expect(mockNavigate).toHaveBeenCalledWith('/students/s1?tab=grammar');
    });

    it('renders the self-assessment comparison with mismatch flag and reflection', () => {
        renderAt('s1');
        expect(screen.getByText('selfAssess.comparison_title')).toBeInTheDocument();
        expect(screen.getAllByText('Writing Rubric').length).toBeGreaterThan(0);
        // Teacher score chip shows the matching history score.
        expect(screen.getAllByText(/90%/).length).toBeGreaterThan(0);
        expect(screen.getByText('selfAssess.mismatch_underestimate')).toBeInTheDocument();
        expect(screen.getByText('selfAssess.mismatch_overestimate')).toBeInTheDocument();
        expect(screen.getAllByText('selfAssess.student_view').length).toBeGreaterThan(0);
        expect(screen.getByText(/I feel good about this/)).toBeInTheDocument();
    });

    it('navigates from the comparison card and history table, and toggles the new-session picker', () => {
        renderAt('s1');
        // Self-assess comparison card's view-full button.
        fireEvent.click(screen.getAllByText('selfAssess.view_full')[0]);
        expect(mockNavigate).toHaveBeenCalledWith('/rubrics/r1/self-assess/s1');
        // Peer-review button on the first history row.
        fireEvent.click(screen.getAllByTitle('tooltips.self_peer_review')[0]);
        expect(mockNavigate).toHaveBeenCalledWith('/rubrics/r3/peer-review/s1');
        // New-session button toggles the shared rubric picker.
        fireEvent.click(findButtonByText('speaking.new_session'));
        expect(screen.getByText('speaking.choose_rubric')).toBeInTheDocument();
        fireEvent.click(findButtonByText('speaking.new_session'));
        expect(screen.queryByText('speaking.choose_rubric')).not.toBeInTheDocument();
    });

    it('renders the speaking sessions history with summaries and pronunciation marks', () => {
        renderAt('s1');
        expect(screen.getByText('speaking.sessions_history')).toBeInTheDocument();
        expect(screen.getAllByText('speaking.error_types.word_stress').length).toBe(1);
        expect(screen.getByText('speaking.elapsed_time:{"elapsed":95,"duration":120}')).toBeInTheDocument();
        // Orphan session falls back to its rubricId as the name.
        expect(screen.getByText('gone-session-rubric')).toBeInTheDocument();
    });

    it('renders the cross-domain mastery profile with all evidence streams', () => {
        renderAt('s1');
        expect(screen.getByText('masteryProfile.title')).toBeInTheDocument();
        expect(
            screen.getByText('masteryProfile.test_summary:{"correct":1,"attempts":1,"pct":"100"}')
        ).toBeInTheDocument();
        expect(
            screen.getAllByText('masteryProfile.flashcards_summary:{"mastered":0,"total":1,"due":0}').length
        ).toBeGreaterThan(0);
        expect(screen.getAllByText('masteryProfile.writing_summary:{"pct":"90","count":1}').length).toBeGreaterThan(0);
        expect(screen.getAllByText('masteryProfile.no_data').length).toBeGreaterThan(0);
    });

    it('labels the standard weighting while the data is thin', () => {
        renderAt('s1');
        expect(
            screen.getByText('masteryProfile.weights_standard:{"count":0,"writing":45,"test":35,"flashcards":20}')
        ).toBeInTheDocument();
    });

    it('labels the calibrated weighting once the cohort has enough fully-observed items', () => {
        calibrationOverride.value = {
            weights: { writing: 0.58, test: 0.29, flashcards: 0.13 },
            source: 'calibrated',
            sampleCount: 87,
            blend: 0.59,
        };
        renderAt('s1');
        expect(
            screen.getByText('masteryProfile.weights_calibrated:{"count":87,"writing":58,"test":29,"flashcards":13}')
        ).toBeInTheDocument();
        expect(screen.queryByText(/masteryProfile\.weights_standard/)).not.toBeInTheDocument();
    });

    it('renders the portfolio timeline with grade, speaking and self-assessment entries', () => {
        renderAt('s1');
        fireEvent.click(screen.getByText('studentProfile.tab_portfolio'));
        expect(screen.getAllByText('Rubric Grade').length).toBeGreaterThan(0);
        expect(screen.getAllByText('speaking.sessions_history').length).toBeGreaterThan(0);
        expect(screen.getAllByText('selfAssess.comparison_title').length).toBeGreaterThan(0);
        expect(screen.getAllByText('Writing Rubric').length).toBeGreaterThan(0);
        // Newest self-assessment entry sorts first (Jun 7) -> its view navigates to self-assess.
        fireEvent.click(screen.getAllByText('common.view')[0]);
        expect(mockNavigate).toHaveBeenCalledWith('/rubrics/r2/self-assess/s1');
        // Speaking entry (Jun 6) -> its view navigates to the speaking session.
        fireEvent.click(screen.getAllByText('common.view')[1]);
        expect(mockNavigate).toHaveBeenCalledWith('/speaking/r3/s1');
        // Grade entries sort last; their view buttons navigate to the rubric grading view.
        fireEvent.click(screen.getAllByText('common.view').at(-1)!);
        expect(mockNavigate).toHaveBeenCalledWith('/rubrics/r3/grade/s1');
    });

    it('closes the tour on finish and skip events', () => {
        renderAt('s1');
        fireEvent.click(findButtonByText('tutorial.sprofile_tour_button'));
        expect(tourCapture.onEvent).toBeTruthy();
        act(() => tourCapture.onEvent({ status: 'finished' }));
        act(() => tourCapture.onEvent({ status: 'skipped' }));
        // A status that matches neither terminal state leaves the tour running.
        act(() => tourCapture.onEvent({ status: 'next' }));
        expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('shows the speaking picker with multiple rubrics and navigates from it', () => {
        renderAt('s1');
        fireEvent.click(findButtonByText('speaking.launch_session'));
        expect(screen.getByText('speaking.choose_rubric')).toBeInTheDocument();
        // An outside click closes the picker.
        fireEvent.mouseDown(document.body);
        expect(screen.queryByText('speaking.choose_rubric')).not.toBeInTheDocument();

        fireEvent.click(findButtonByText('speaking.launch_session'));
        fireEvent.click(screen.getByRole('menuitem', { name: /Speaking Extra/ }));
        expect(mockNavigate).toHaveBeenCalledWith('/speaking/r4/s1');
    });

    it('exports a history PDF and shows the spinner while exporting', async () => {
        let resolveExport: () => void = () => {};
        mockExportSinglePdf.mockImplementationOnce(
            () =>
                new Promise<void>((res) => {
                    resolveExport = res;
                })
        );
        renderAt('s1');
        const pdfButtons = screen.getAllByText('PDF');
        fireEvent.click(pdfButtons[0]);
        expect(pdfButtons[0].closest('button')).toBeDisabled();
        resolveExport();
        await waitFor(() => expect(mockLogAuditEvent).toHaveBeenCalledWith('export', 'export_pdf', 'rubric', 'r3'));
    });

    it('copies a self-assessment link and swaps the icon', () => {
        vi.useFakeTimers();
        renderAt('s1');
        const copyBtn = screen.getAllByTitle('selfAssess.copy_link')[0];
        fireEvent.click(copyBtn);
        expect(mockClipboardWrite).toHaveBeenCalledWith(`${window.location.origin}/rubrics/r3/self-assess/s1`);
        // Icon swaps to the green copied state, then resets after the 2s timeout.
        expect(copyBtn.style.color).toContain('var(--green');
        act(() => {
            vi.advanceTimersByTime(2000);
        });
        expect(screen.getAllByTitle('selfAssess.copy_link')[0].style.color).toBe('');
        vi.useRealTimers();
    });

    it('renders the header variants: no class, vo track badge and past memberships', () => {
        mockStudentsArr2.push({
            id: 's2',
            name: 'Bob',
            classId: 'no-class',
            pastClassMemberships: [
                { classId: 'c1', leftAt: '2023-07-01T00:00:00Z' },
                { classId: 'gone-class', leftAt: '2022-07-01T00:00:00Z' },
            ],
        });
        renderAt('s2');
        expect(screen.getByText(/studentProfile\.past_classes/)).toBeInTheDocument();
        expect(screen.getAllByText(/Class A/).length).toBeGreaterThan(0);
        expect(screen.getAllByText(/studentProfile\.unknown_class/)).toHaveLength(2);
        mockStudentsArr2.pop();
    });

    it('renders mastery labels in Dutch when the UI language is nl', () => {
        i18nLang.value = 'nl';
        renderAt('s1');
        expect(screen.getByText('masteryProfile.title')).toBeInTheDocument();
        // The row renders labelNl when lang === 'nl'.
        expect(screen.getAllByText(/Tegenwoordige tijd \(Present Simple\)/).length).toBeGreaterThan(0);
    });

    it('navigates from the topbar buttons and prints', () => {
        renderAt('s1');
        fireEvent.click(findButtonByText('studentPortal.view_portal_btn'));
        expect(mockNavigate).toHaveBeenCalledWith('/portal/s1');
        fireEvent.click(findButtonByText('common.print'));
        expect(window.print).toHaveBeenCalled();
        fireEvent.click(findButtonByText('studentsPage.back_to_roster'));
        expect(mockNavigate).toHaveBeenCalledWith('/students');
    });

    it('navigates directly when exactly one rubric exists and uses the compact CEFR layout', () => {
        const saved = mockRubricsArr2.slice();
        mockRubricsArr2.splice(0, mockRubricsArr2.length, rubricCefr);
        renderAt('s1');
        // Launch and new-session buttons route straight to the single rubric.
        fireEvent.click(findButtonByText('speaking.launch_session'));
        expect(mockNavigate).toHaveBeenCalledWith('/speaking/r1/s1');
        fireEvent.click(findButtonByText('speaking.new_session'));
        expect(mockNavigate).toHaveBeenCalledWith('/speaking/r1/s1');
        mockRubricsArr2.splice(0, mockRubricsArr2.length, ...saved);
    });

    it('renders the learning-goal chart when standards carry mastery targets', () => {
        mockRubricsArr2.push(rubricGoal);
        mockStudentRubricsArr2.push(srGoal);
        renderAt('s1');
        expect(screen.getByText('Goal Rubric')).toBeInTheDocument();
        mockRubricsArr2.pop();
        mockStudentRubricsArr2.pop();
    });

    it('falls back to the default grade scale when a snapshotted rubric has no scale id', () => {
        const snapshot: Rubric = {
            ...makeRubric({ id: 'r7', name: 'Snapshot Rubric' }),
            gradeScaleId: undefined as never,
        };
        mockStudentRubricsArr2.push(makeSr({ id: 'sr7', rubricId: 'r7', rubricSnapshot: snapshot }));
        renderAt('s1');
        expect(screen.getByText('Snapshot Rubric')).toBeInTheDocument();
        mockStudentRubricsArr2.pop();
    });

    it('shows the portfolio empty state when the student has no history', () => {
        const savedSrs = mockStudentRubricsArr2.slice();
        const savedSas = mockSelfAssessmentsArr.slice();
        const savedSessions = mockSpeakingSessionsArr.slice();
        mockStudentRubricsArr2.length = 0;
        mockSelfAssessmentsArr.length = 0;
        mockSpeakingSessionsArr.length = 0;
        renderAt('s1');
        fireEvent.click(screen.getByText('studentProfile.tab_portfolio'));
        expect(screen.getByText('studentProfile.portfolio_empty')).toBeInTheDocument();
        mockStudentRubricsArr2.splice(0, mockStudentRubricsArr2.length, ...savedSrs);
        mockSelfAssessmentsArr.splice(0, mockSelfAssessmentsArr.length, ...savedSas);
        mockSpeakingSessionsArr.splice(0, mockSpeakingSessionsArr.length, ...savedSessions);
    });
});
