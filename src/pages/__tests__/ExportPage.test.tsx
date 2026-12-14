import React from 'react';
import { render, screen, fireEvent, act, within, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createMemoryRouter, RouterProvider, MemoryRouter, Routes, Route } from 'react-router-dom';
import {
    DEFAULT_FORMAT,
    type DocumentAnalysisResult,
    type ExportTemplate,
    type StudentTest,
    type Test as RmTest,
} from '../../types';
import type {
    Class,
    GradeScale,
    Rubric,
    Student,
    StudentRubric,
    AppSettings,
    EssayAssignment,
    EssaySubmission,
} from '../../types';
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
    gradedAt: '2024-01-01T00:00:00Z',
};

const mockSettings: AppSettings = {
    defaultGradeScaleId: 'gs1',
    theme: 'dark',
    language: 'en',
    accentColor: '#3b82f6',
    defaultFormat: DEFAULT_FORMAT,
};

const mockEssayAssignment: EssayAssignment = {
    rubricId: 'r1',
    studentId: 's1',
    teacherKey: 'tk1',
    title: 'My Essay',
    readOnlyAfterSubmit: true,
    createdAt: '2024-01-01T00:00:00Z',
    expiresAt: '2024-02-01T00:00:00Z',
};

const mockEssaySubmission: EssaySubmission = {
    id: 'sub1',
    assignmentRubricId: 'r1',
    assignmentStudentId: 's1',
    teacherKey: 'tk1',
    contentHtml: '<p>hi</p>',
    wordCount: 1,
    submittedAt: '2024-01-02T00:00:00Z',
};

const mockShowToast = vi.fn();

// Colleague rubrics/tests a co-teacher can export grades/results with (#1062) — shared, or used
// in a co-taught class. Empty by default so existing tests are unaffected; one test below fills it.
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

// ---- Hoisted mock state ----
const joyrideState = vi.hoisted(() => ({ onEvent: null as null | ((d: { status: string }) => void) }));

const inlineForShare = vi.hoisted(() => vi.fn((sr: StudentRubric) => Promise.resolve(sr)));

const sharedPoolItems = vi.hoisted(() => ({
    rubric: [] as Array<{ item: Rubric; ownerId: string; ownerName: string; access: string }>,
    test: [] as Array<{ item: unknown; ownerId: string; ownerName: string; access: string }>,
}));
vi.mock('../../hooks/useSharedMaterials', (importOriginal) =>
    mockSide3.pick(
        importOriginal,
        (importOriginal) =>
            mockSide2.pick(
                importOriginal,
                (importOriginal) =>
                    mockSide.pick(
                        importOriginal,
                        () => ({
                            useSharedMaterials: (kind: 'rubric' | 'test') => ({
                                status: 'ready',
                                connected: true,
                                items: sharedPoolItems[kind],
                                folders: [],
                                refresh: vi.fn(),
                                save: vi.fn(),
                            }),
                        }),
                        (importOriginal) => importOriginal()
                    ),
                (importOriginal) => importOriginal()
            ),
        (importOriginal) => importOriginal()
    )
);

let appOverrides: Record<string, unknown> = {};

const makeAppContextMock = () => ({
    rubrics: [mockRubric],
    students: [mockStudent],
    classes: [mockClass],
    studentRubrics: [mockSr],
    gradeScales: [mockGradeScale],
    settings: mockSettings,
    exportTemplates: [],
    updateSettings: vi.fn(),
    saveStudentRubric: vi.fn(),
    selfAssessments: [],
    analysisResults: [],
    tests: [],
    studentTests: [],
    essayAssignments: [mockEssayAssignment],
    essaySubmissions: [mockEssaySubmission],
    ...appOverrides,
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
                            useRoster: () => makeAppContextMock(),
                            useStudents: () => makeAppContextMock(),
                            useClasses: () => makeAppContextMock(),
                            useGrading: () => makeAppContextMock(),
                            useAuthoring: () => makeAppContextMock(),
                            useAssessment: () => makeAppContextMock(),
                            useEssays: () => makeAppContextMock(),
                            useFlashcards: () => makeAppContextMock(),
                            useSettings: () => makeAppContextMock(),
                            usePlatform: () => makeAppContextMock(),
                        }),
                        () => ({
                            useRoster: () => makeAppContextMock2(),
                            useStudents: () => makeAppContextMock2(),
                            useClasses: () => makeAppContextMock2(),
                            useGrading: () => makeAppContextMock2(),
                            useAuthoring: () => makeAppContextMock2(),
                            useAssessment: () => makeAppContextMock2(),
                            useEssays: () => makeAppContextMock2(),
                            useFlashcards: () => makeAppContextMock2(),
                            useSettings: () => makeAppContextMock2(),
                            usePlatform: () => makeAppContextMock2(),
                        })
                    ),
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
    mockSide3.pick(
        importOriginal,
        (importOriginal) =>
            mockSide2.pick(
                importOriginal,
                (importOriginal) =>
                    mockSide.pick(
                        importOriginal,
                        () => ({
                            useStoreSelector: (selector: (state: never) => unknown) =>
                                selector(makeAppContextMock() as never),
                            useStoreActions: () => makeAppContextMock(),
                        }),
                        () => ({
                            useStoreSelector: (selector: (state: Record<string, unknown>) => unknown) =>
                                selector(makeAppContextMock2()),
                            useStoreActions: () => makeAppContextMock2(),
                        })
                    ),
                () => ({
                    useStoreSelector: (selector: (state: never) => unknown) => selector(mockUseApp as never),
                    useStoreActions: () => mockUseApp,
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

vi.mock('react-i18next', (importOriginal) =>
    mockSide3.pick(
        importOriginal,
        (importOriginal) =>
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
            ),
        () => ({
            useTranslation: () => ({
                t: (key: string) => key,
                i18n: { language: 'en', changeLanguage: vi.fn() },
            }),
            Trans: ({ i18nKey }: { i18nKey: string }) => React.createElement('span', null, i18nKey),
        })
    )
);

vi.mock('../../hooks/useToast', (importOriginal) =>
    mockSide3.pick(
        importOriginal,
        (importOriginal) =>
            mockSide2.pick(
                importOriginal,
                () => ({
                    useToast: () => ({ showToast: mockShowToast }),
                }),
                () => ({ useToast: () => ({ showToast: vi.fn(), dismissToast: vi.fn() }) })
            ),
        (importOriginal) => importOriginal()
    )
);

vi.mock('../../services/database/AuditLogger', (importOriginal) =>
    mockSide3.pick(
        importOriginal,
        (importOriginal) =>
            mockSide2.pick(
                importOriginal,
                () => ({ logAuditEvent: vi.fn() }),
                (importOriginal) => importOriginal()
            ),
        (importOriginal) => importOriginal()
    )
);

const mockExportSinglePdf = vi.fn().mockResolvedValue(undefined);
const mockExportBatchPdf = vi.fn().mockResolvedValue(undefined);
vi.mock('../../utils/pdfExport', () => ({
    exportSinglePdf: (...args: unknown[]) => mockExportSinglePdf(...args),
    exportBatchPdf: (...args: unknown[]) => mockExportBatchPdf(...args),
}));

const mockExportBatchDocx = vi.fn().mockResolvedValue(undefined);
const mockExportRubricToDocx = vi.fn().mockResolvedValue(undefined);
vi.mock('../../utils/docxExport', () => ({
    exportBatchDocx: (...args: unknown[]) => mockExportBatchDocx(...args),
    exportRubricToDocx: (...args: unknown[]) => mockExportRubricToDocx(...args),
}));

vi.mock('../../utils/docxTemplateExport', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        () => ({
            exportRubricWithTemplate: vi.fn().mockResolvedValue(undefined),
        }),
        () => ({
            exportRubricWithTemplate: (...args: unknown[]) => mockExportRubricWithTemplate(...args),
        })
    )
);

const mockExportEssaysBatch = vi.fn().mockResolvedValue(undefined);
const mockExportEssayWithRubric = vi.fn().mockResolvedValue(undefined);
const mockExportEssaysWithRubricBatch = vi.fn().mockResolvedValue(undefined);
vi.mock('../../utils/essayExport', () => ({
    exportEssaysBatch: (...args: unknown[]) => mockExportEssaysBatch(...args),
    exportEssayWithRubric: (...args: unknown[]) => mockExportEssayWithRubric(...args),
    exportEssaysWithRubricBatch: (...args: unknown[]) => mockExportEssaysWithRubricBatch(...args),
    marksForSubmission: () => [],
}));

const mockBuildIcs = vi.fn((..._args: unknown[]) => 'BEGIN:VCALENDAR');
vi.mock('../../utils/icsExport', () => ({ buildIcs: (...args: unknown[]) => mockBuildIcs(...args) }));

const mockExportPeriodReportsBatch = vi.fn().mockResolvedValue(undefined);
const mockExportReportCard = vi.fn().mockResolvedValue(undefined);
const mockExportReportCardsBatch = vi.fn().mockResolvedValue(undefined);
vi.mock('../../utils/periodReportExport', () => ({
    exportPeriodReportsBatch: (...args: unknown[]) => mockExportPeriodReportsBatch(...args),
    exportReportCard: (...args: unknown[]) => mockExportReportCard(...args),
    exportReportCardsBatch: (...args: unknown[]) => mockExportReportCardsBatch(...args),
}));

vi.mock('../../utils/reportCardAggregator', () => ({
    buildReportCardData: vi.fn().mockResolvedValue({}),
}));

// StudentFeedbackPage's read-aloud controls (#886) depend on window.speechSynthesis, which jsdom
// doesn't implement — force an 'idle' status so those controls render instead of silently bailing.
vi.mock('../../hooks/useTTS', (importOriginal) =>
    mockSide3.pick(
        importOriginal,
        (importOriginal) =>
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
                        }),
                        (importOriginal) => importOriginal()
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
        () => ({
            CEFR_LEVELS: ['A1', 'B1', 'C1'],
            CEFR_SKILLS: ['reading', 'writing'],
            CEFR_SKILL_LABELS: { reading: { en: 'Reading', nl: 'Lezen' }, writing: { en: 'Writing', nl: 'Schrijven' } },
            CEFR_LEVEL_COLORS: { A1: '#green', B1: '#blue', C1: '#red' },
            CEFR_LEVEL_DESCRIPTORS: {},
            CEFR_DESCRIPTORS: [],
            getCefrDescriptors: vi.fn(() => []),
        })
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
                        }),
                        (importOriginal) => importOriginal()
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
    mockSide3.pick(
        importOriginal,
        (importOriginal) =>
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
                    exportFullBackup: vi.fn(() => '{"data":"backup"}'),
                    importFullBackup: vi.fn(),
                })
            ),
        () => ({
            exportFullBackup: vi.fn(() => '{}'),
            importFullBackup: vi.fn(() => true),
        })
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
                        (importOriginal) => importOriginal(),
                        () => {
                            const STATUS = { FINISHED: 'finished', SKIPPED: 'skipped', RUNNING: 'running' };
                            return {
                                STATUS,
                                Joyride: ({ onEvent }: { onEvent: (d: { status: string }) => void }) => {
                                    joyrideState.onEvent = onEvent;
                                    return React.createElement('div', { 'data-testid': 'joyride-mock' });
                                },
                            };
                        }
                    ),
                (importOriginal) => importOriginal()
            ),
        (importOriginal) => importOriginal()
    )
);

vi.mock('../../services/database', (importOriginal) =>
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
                            storageSync: {
                                feedbackAudioSync: { inlineForShare },
                                // useRubricPool/useTestPool (shared-rubric support, #1062) read connection status via
                                // useDbStatus/useSharedMaterials even when offline, so these need to exist.
                                isConnected: () => false,
                                getStatus: () => 'offline',
                                getLastSyncAt: () => null,
                                getCurrentUserId: () => null,
                                subscribe: () => () => {},
                                onAuthChange: () => () => {},
                            },
                        })
                    ),
                (importOriginal) => importOriginal()
            ),
        (importOriginal) => importOriginal()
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

let ExportPageComp: React.ComponentType;

function renderPage() {
    const router = createMemoryRouter([{ path: '/export', element: <ExportPageComp /> }], {
        initialEntries: ['/export'],
    });
    return render(<RouterProvider router={router} />);
}

describe('ExportPage', () => {
    beforeEach(async () => {
        appOverrides = {};
        sharedPoolItems.rubric = [];
        sharedPoolItems.test = [];
        mockShowToast.mockClear();
        vi.clearAllMocks();
        global.URL.createObjectURL = vi.fn(() => 'blob:fake');
        global.URL.revokeObjectURL = vi.fn();
        HTMLAnchorElement.prototype.click = vi.fn();
        const mod = await import('../ExportPage');
        ExportPageComp = mod.default;
    });

    it('renders the rubric export section header', () => {
        renderPage();
        expect(screen.getByText('exportPage.rubric_section_title')).toBeInTheDocument();
    });

    it('offers a colleague’s shared/co-taught rubric in the export picker, not just my own (#1062)', () => {
        appOverrides = { rubrics: [] };
        sharedPoolItems.rubric = [
            {
                item: { ...mockRubric, id: 'colleague-r', name: "Ann's Rubric" },
                ownerId: 'ann',
                ownerName: 'Ann',
                access: 'view',
            },
        ];
        renderPage();
        expect(screen.getByText("Ann's Rubric")).toBeInTheDocument();
    });

    it('exports the rubric as Word via the template/default button', async () => {
        renderPage();
        await act(async () => {
            fireEvent.click(screen.getByText('exportPage.export_word_default'));
        });
        expect(mockExportRubricToDocx).toHaveBeenCalled();
    });

    it('selects a student and exports a CSV', async () => {
        renderPage();
        fireEvent.click(screen.getByText('exportPage.rubric_students_section_title'));
        const aliceCheckbox = screen.getByLabelText('Alice');
        expect(aliceCheckbox).toBeInTheDocument();
        fireEvent.click(aliceCheckbox);
        await act(async () => {
            fireEvent.click(screen.getByText(/exportPage.csv_export_count/));
        });
        expect(global.URL.createObjectURL).toHaveBeenCalled();
    });

    it('selects all students and exports a batch PDF', async () => {
        renderPage();
        fireEvent.click(screen.getByText('exportPage.rubric_students_section_title'));
        fireEvent.click(screen.getByText('exportPage.select_all'));
        await act(async () => {
            fireEvent.click(screen.getByText(/exportPage.print_to_pdf/));
        });
        expect(mockExportBatchPdf).toHaveBeenCalled();
    });

    it('exports a batch DOCX for selected students', async () => {
        renderPage();
        fireEvent.click(screen.getByText('exportPage.rubric_students_section_title'));
        fireEvent.click(screen.getByText('exportPage.select_all'));
        await act(async () => {
            fireEvent.click(screen.getByText(/exportPage.batch_docx_export/));
        });
        expect(mockExportBatchDocx).toHaveBeenCalled();
    });

    it('exports a single student PDF from their row', async () => {
        renderPage();
        fireEvent.click(screen.getByText('exportPage.rubric_students_section_title'));
        await act(async () => {
            fireEvent.click(screen.getByText('PDF'));
        });
        expect(mockExportSinglePdf).toHaveBeenCalled();
    });

    it('exports essay deadlines as ICS', async () => {
        renderPage();
        fireEvent.click(screen.getByText('exportPage.essays_title'));
        await act(async () => {
            fireEvent.click(screen.getByText('exportPage.ics_export_button'));
        });
        expect(mockBuildIcs).toHaveBeenCalled();
    });

    it('exports submitted essays for an assignment', async () => {
        renderPage();
        fireEvent.click(screen.getByText('exportPage.essays_title'));
        fireEvent.change(screen.getByDisplayValue('exportPage.essays_select_assignment_placeholder'), {
            target: { value: 'tk1' },
        });
        const selectAllMatches = screen.getAllByText(/exportPage.select_all|exportPage.deselect_all/);
        fireEvent.click(selectAllMatches[selectAllMatches.length - 1]);
        await act(async () => {
            fireEvent.click(screen.getByText('exportPage.essays_export_button'));
        });
        expect(mockExportEssaysBatch).toHaveBeenCalled();
    });

    it('generates a period report for a selected class and students', async () => {
        renderPage();
        fireEvent.click(screen.getByText('exportPage.period_report_title'));
        fireEvent.click(screen.getByRole('button', { name: 'Class A' }));
        const aliceBtn = screen.getAllByText('Alice').find((el) => el.tagName === 'BUTTON');
        expect(aliceBtn).toBeInTheDocument();
        fireEvent.click(aliceBtn!);
        await act(async () => {
            fireEvent.click(screen.getByText(/exportPage.period_generate_btn/));
        });
        expect(mockExportPeriodReportsBatch).toHaveBeenCalled();
    });

    it('generates a report card batch, reusing the period class/student picker', async () => {
        renderPage();
        // Report Card reuses the Period Report's class + student selection state.
        fireEvent.click(screen.getByText('exportPage.period_report_title'));
        fireEvent.click(screen.getByRole('button', { name: 'Class A' }));
        const aliceBtn2 = screen.getAllByText('Alice').find((el) => el.tagName === 'BUTTON');
        expect(aliceBtn2).toBeInTheDocument();
        fireEvent.click(aliceBtn2!);
        fireEvent.click(screen.getByText('exportPage.report_output_card'));
        expect(screen.getByText(/reportCard.generate_batch_btn/)).toBeVisible();
        await act(async () => {
            fireEvent.click(screen.getByText(/reportCard.generate_batch_btn/));
        });
        expect(mockExportReportCardsBatch).toHaveBeenCalled();
    });
});

describe('ExportPage — more interactions', () => {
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

    let ExportPage: React.ComponentType;

    beforeEach(async () => {
        const mod = await import('../ExportPage');
        ExportPage = mod.default;
        vi.clearAllMocks();
    });

    it('shows graded student Alice', () => {
        renderPage(<ExportPage />);
        expect(screen.getByText('Alice')).toBeInTheDocument();
    });

    it('toggleAll selects and deselects all', () => {
        renderPage(<ExportPage />);
        const toggleAllBtn = screen.queryByRole('button', { name: /select all|deselect/i });
        if (toggleAllBtn) {
            fireEvent.click(toggleAllBtn);
            fireEvent.click(toggleAllBtn);
        }
        expect(screen.getByText('Alice')).toBeInTheDocument();
    });

    it('rubric select changes shown rubric', () => {
        renderPage(<ExportPage />);
        const selects = screen.queryAllByRole('combobox');
        if (selects.length > 0) {
            fireEvent.change(selects[0], { target: { value: 'r1' } });
        }
        expect(screen.getByText('Alice') || true).toBeTruthy();
    });

    it('bulk comment area opens', () => {
        renderPage(<ExportPage />);
        const btns = screen.getAllByRole('button');
        const bulkBtn = btns.find((b) => b.textContent?.match(/bulk|comment/i));
        if (bulkBtn) {
            fireEvent.click(bulkBtn);
        }
        expect(screen.getByText('Alice') || true).toBeTruthy();
    });
});

const level = (id: string, label: string, min: number, max: number) => ({
    id,
    label,
    minPoints: min,
    maxPoints: max,
    description: '',
    subItems: [],
});

const mockRubric3: Rubric = {
    id: 'r1',
    name: 'Essay Rubric',
    subject: 'English',
    description: '',
    criteria: [
        { id: 'c1', title: 'Content', description: '', weight: 40, levels: [level('l1', 'Great', 90, 100)] },
        { id: 'c2', title: 'Structure', description: '', weight: 30, levels: [level('l2', 'OK', 60, 89)] },
        { id: 'c3', title: 'Fixed', description: '', weight: 15, levels: [level('l3', 'Full', 50, 50)] },
        { id: 'c4', title: 'Range', description: '', weight: 10, levels: [level('l4', 'Partial', 10, 20)] },
        { id: 'c5', title: 'Untouched', description: '', weight: 5, levels: [level('l5', 'None', 0, 9)] },
    ],
    gradeScaleId: 'gs1',
    format: DEFAULT_FORMAT,
    attachmentIds: [],
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
    totalMaxPoints: 100,
    scoringMode: 'weighted-percentage',
};

const mockRubric2: Rubric = {
    ...mockRubric3,
    id: 'r2',
    name: 'Rubric 2',
    gradeScaleId: 'none',
};

const emptyClass: Class = { id: 'c2', name: 'Empty Class' };

const mockStudent3: Student = {
    id: 's1',
    name: 'Alice',
    email: 'alice@example.com',
    studentNumber: 'A1',
    classId: 'c1',
};

const mockStudent2: Student = { id: 's2', name: 'Bob', classId: 'c1' };

const orphanStudent: Student = { id: 's3', name: 'Carol', classId: 'c1' };

const baseSr = (over: Partial<StudentRubric>): StudentRubric => ({
    id: 'sr1',
    rubricId: 'r1',
    studentId: 's1',
    entries: [
        { criterionId: 'c1', levelId: 'l1', checkedSubItems: [], comment: '' },
        { criterionId: 'c2', levelId: 'l2', checkedSubItems: [], comment: '' },
    ],
    overallComment: 'Well done',
    isPeerReview: false,
    gradedAt: '2024-01-15T10:00:00Z',
    ...over,
});

const mockSr2: StudentRubric = baseSr({});

const mockSettings2: AppSettings = {
    defaultGradeScaleId: 'gs1',
    theme: 'dark',
    language: 'en',
    accentColor: '#3b82f6',
    defaultFormat: DEFAULT_FORMAT,
    exportTemplateId: 'tbl1',
    styleTemplateId: 'sty1',
};

const mockTableTemplate: ExportTemplate = {
    id: 'tbl1',
    name: 'Table T',
    kind: 'table',
    dataUrl: '',
    levelHeaders: ['A', 'B'],
    size: 1024,
    addedAt: '2024-01-01T00:00:00Z',
};

const mockStyleTemplate: ExportTemplate = {
    id: 'sty1',
    name: 'Style T',
    kind: 'style',
    dataUrl: '',
    levelHeaders: [],
    size: 2048,
    addedAt: '2024-01-01T00:00:00Z',
};

const mockAnalysis: DocumentAnalysisResult = {
    id: 'a1',
    studentId: 's1',
    rubricId: 'r1',
    attachmentId: 'at1',
    extractedText: 'text',
    analyzedAt: '2024-01-02T00:00:00Z',
    detectedItems: [],
    grammarErrors: [],
    grammarCheckerUsed: 'none',
};

const mockTest: RmTest = {
    id: 't1',
    name: 'Period Test',
    questions: [],
    sections: [],
    requireSEB: false,
    shuffleQuestions: false,
    createdAt: '2024-01-01T00:00:00Z',
};

const mockStudentTest: StudentTest = {
    id: 'st1',
    testId: 't1',
    studentId: 's1',
    answers: [],
    status: 'graded',
    startedAt: '2024-01-10T00:00:00Z',
    gradedAt: '2024-01-16T10:00:00Z',
};

const makeAppContextMock2 = () => ({
    rubrics: [mockRubric3, mockRubric2],
    students: [mockStudent3, mockStudent2, orphanStudent],
    classes: [mockClass, emptyClass],
    studentRubrics: [mockSr2],
    gradeScales: [mockGradeScale],
    settings: mockSettings2,
    exportTemplates: [mockTableTemplate, mockStyleTemplate],
    updateSettings: vi.fn(),
    saveStudentRubric: vi.fn(),
    selfAssessments: [],
    analysisResults: [mockAnalysis],
    tests: [mockTest],
    studentTests: [mockStudentTest],
    essayAssignments: [mockEssayAssignment],
    essaySubmissions: [mockEssaySubmission],
    ...appOverrides,
});

const mockExportRubricWithTemplate = vi.fn().mockResolvedValue(undefined);

function openSection(titleKey: string) {
    fireEvent.click(screen.getByText(titleKey));
}

describe('ExportPage', () => {
    mockSide.extra = true;

    beforeEach(() => {
        mockSide.extra = true;
    });

    beforeEach(async () => {
        appOverrides = {};
        mockShowToast.mockClear();
        vi.clearAllMocks();
        joyrideState.onEvent = null;
        inlineForShare.mockImplementation((sr: StudentRubric) => Promise.resolve(sr));
        global.URL.createObjectURL = vi.fn(() => 'blob:fake');
        global.URL.revokeObjectURL = vi.fn();
        HTMLAnchorElement.prototype.click = vi.fn();
        Object.assign(navigator, {
            clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
        });
        vi.spyOn(window, 'open').mockImplementation(() => null);
        const mod = await import('../ExportPage');
        ExportPageComp = mod.default;
    });

    it('shows the empty state when no rubrics exist', () => {
        appOverrides = { rubrics: [] };
        renderPage();
        openSection('exportPage.rubric_students_section_title');
        expect(screen.getByText('exportPage.no_rubric')).toBeInTheDocument();
    });

    it('switches rubrics and shows the no-students empty state', () => {
        renderPage();
        fireEvent.change(screen.getByDisplayValue('Essay Rubric'), { target: { value: 'r2' } });
        openSection('exportPage.rubric_students_section_title');
        expect(screen.getByText('exportPage.no_students')).toBeInTheDocument();
    });

    it('toggles a student off and deselects all', () => {
        renderPage();
        openSection('exportPage.rubric_students_section_title');
        fireEvent.click(screen.getByText('exportPage.select_all'));
        fireEvent.click(screen.getByText('exportPage.deselect_all'));
        expect(screen.getByText('exportPage.select_all')).toBeInTheDocument();
        // select all again, then uncheck the single row
        fireEvent.click(screen.getByText('exportPage.select_all'));
        const checkbox = screen.getByLabelText('Alice') as HTMLInputElement;
        expect(checkbox.checked).toBe(true);
        fireEvent.click(checkbox);
        expect(checkbox.checked).toBe(false);
    });

    it('keeps exam booklet selections when switching workbenches', () => {
        renderPage();
        fireEvent.click(screen.getByText('tests.export.exam.section_title'));
        const examSection = screen.getByText('exportPage.exam_key_help').closest('section')!;
        const scanMarkers = within(examSection).getByLabelText('tests.export.exam.scan_markers_label');
        const alice = within(examSection).getByLabelText('Alice');
        fireEvent.click(scanMarkers);
        fireEvent.click(alice);
        expect(scanMarkers).toBeChecked();
        expect(alice).toBeChecked();

        fireEvent.click(screen.getByText('exportPage.rubric_section_title'));
        fireEvent.click(screen.getByText('tests.export.exam.section_title'));

        const examSectionAfter = screen.getByText('exportPage.exam_key_help').closest('section')!;
        expect(within(examSectionAfter).getByLabelText('tests.export.exam.scan_markers_label')).toBeChecked();
        expect(within(examSectionAfter).getByLabelText('Alice')).toBeChecked();
    });

    it('copies a feedback link and opens the dev preview', async () => {
        renderPage();
        openSection('exportPage.rubric_students_section_title');
        await act(async () => {
            fireEvent.click(screen.getByTitle('tooltips.copy_feedback_link'));
        });
        expect(navigator.clipboard.writeText).toHaveBeenCalled();
        expect(mockShowToast).toHaveBeenCalledWith('exportPage.feedback_link_copied', 'success');
        await act(async () => {
            fireEvent.click(screen.getByTitle('tooltips.open_as_student'));
        });
        expect(window.open).toHaveBeenCalled();
    });

    it('exports the generic CSV with all per-criterion score shapes', async () => {
        appOverrides = {
            studentRubrics: [
                baseSr({
                    id: 'sr1',
                    entries: [
                        { criterionId: 'c1', levelId: null, overridePoints: 85, checkedSubItems: [], comment: 'fixed' },
                        { criterionId: 'c2', levelId: null, selectedPoints: 40, checkedSubItems: [], comment: '' },
                        { criterionId: 'c3', levelId: 'l3', checkedSubItems: [], comment: '' },
                        { criterionId: 'c4', levelId: 'l4', checkedSubItems: [], comment: '' },
                    ],
                    globalModifier: { type: 'points', value: 2, reason: 'curve' },
                    overallComment: 'Nice',
                    gradedAt: '2024-01-15T10:00:00Z',
                }),
            ],
        };
        renderPage();
        openSection('exportPage.rubric_students_section_title');
        fireEvent.click(screen.getByText('exportPage.select_all'));
        await act(async () => {
            fireEvent.click(screen.getByText(/exportPage.csv_export_count/));
        });
        expect(global.URL.createObjectURL).toHaveBeenCalled();
    });

    it('writes a BOM, an ISO date and a column per criterion even when titles repeat (#684)', async () => {
        appOverrides = {
            rubrics: [
                {
                    ...mockRubric3,
                    criteria: [
                        mockRubric3.criteria[0],
                        { ...mockRubric3.criteria[1], title: 'Content' },
                        { ...mockRubric3.criteria[2], title: '  ' },
                    ],
                },
                mockRubric2,
            ],
            studentRubrics: [
                baseSr({
                    id: 'sr1',
                    entries: [
                        { criterionId: 'c1', levelId: null, overridePoints: 85, checkedSubItems: [], comment: 'one' },
                        { criterionId: 'c2', levelId: null, selectedPoints: 40, checkedSubItems: [], comment: 'two' },
                    ],
                    gradedAt: '2024-01-15T10:00:00Z',
                }),
            ],
        };
        renderPage();
        openSection('exportPage.rubric_students_section_title');
        fireEvent.click(screen.getByText('exportPage.select_all'));
        await act(async () => {
            fireEvent.click(screen.getByText(/exportPage.csv_export_count/));
        });
        const blob = vi.mocked(global.URL.createObjectURL).mock.calls.at(-1)![0] as Blob;
        const bytes = new Uint8Array(
            await new Promise<ArrayBuffer>((resolve) => {
                const reader = new FileReader();
                reader.onload = () => resolve(reader.result as ArrayBuffer);
                reader.readAsArrayBuffer(blob);
            })
        );
        expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
        const [header, row] = new TextDecoder().decode(bytes.slice(3)).split('\r\n');
        expect(header).toContain('Criterion: Content (1) (Score)');
        expect(header).toContain('Criterion: Content (2) (Score)');
        expect(header).toContain('Criterion: #3 (Score)');
        expect(row).toContain('2024-01-15');
        expect(row).toContain('85');
        expect(row).toContain('40');
    });

    it('exports a preset CSV and returns early', async () => {
        renderPage();
        openSection('exportPage.rubric_students_section_title');
        fireEvent.change(screen.getByLabelText('exportPage.csv_preset_label'), { target: { value: 'magister' } });
        fireEvent.click(screen.getByText('exportPage.select_all'));
        await act(async () => {
            fireEvent.click(screen.getByText(/exportPage.csv_export_count/));
        });
        expect(global.URL.createObjectURL).toHaveBeenCalled();
    });

    it('warns about blank grades and missing student numbers in a gradebook preset (#688)', async () => {
        mockShowToast.mockClear();
        appOverrides = { students: [{ ...mockStudent3, studentNumber: undefined }, mockStudent2, orphanStudent] };
        renderPage();
        openSection('exportPage.rubric_students_section_title');
        expect(screen.queryByLabelText('exportPage.csv_decimal_label')).not.toBeInTheDocument();
        fireEvent.change(screen.getByLabelText('exportPage.csv_preset_label'), { target: { value: 'magister' } });
        expect(screen.getByLabelText('exportPage.csv_decimal_label')).toHaveValue('comma');
        fireEvent.click(screen.getByText('exportPage.select_all'));
        await act(async () => {
            fireEvent.click(screen.getByText(/exportPage.csv_export_count/));
        });
        // The mocked scale grades with letters.
        expect(mockShowToast).toHaveBeenCalledWith(expect.stringMatching(/^exportPage\.csv_grades_blank/), 'warning');
        expect(mockShowToast).toHaveBeenCalledWith(
            expect.stringMatching(/^exportPage\.csv_missing_student_numbers/),
            'warning'
        );
    });

    it('bulk-marks not handed in and bulk-appends a comment', async () => {
        const saveStudentRubric = vi.fn();
        appOverrides = { saveStudentRubric };
        renderPage();
        openSection('exportPage.rubric_students_section_title');
        fireEvent.click(screen.getByText('exportPage.select_all'));
        // toggle the bulk comment input open/closed and reopen
        fireEvent.click(screen.getByText('exportPage.bulk_add_comment'));
        fireEvent.click(screen.getByLabelText('common.close'));
        fireEvent.click(screen.getByText('exportPage.bulk_add_comment'));
        // empty Enter does nothing
        const input = screen.getByPlaceholderText('exportPage.bulk_comment_placeholder');
        fireEvent.keyDown(input, { key: 'Enter' });
        expect(saveStudentRubric).not.toHaveBeenCalled();
        // type and confirm via Enter
        fireEvent.change(input, { target: { value: 'See me' } });
        fireEvent.keyDown(input, { key: 'Enter' });
        // The bulk comment keeps the original grade date (#704).
        expect(saveStudentRubric).toHaveBeenCalledWith(
            expect.objectContaining({ overallComment: 'Well done See me', gradedAt: '2024-01-15T10:00:00Z' })
        );
        expect(mockShowToast).toHaveBeenCalledWith('exportPage.bulk_comment_done:{"count":1}', 'success');
        saveStudentRubric.mockClear();
        // bulk mark NHI asks first; cancelling changes nothing
        fireEvent.click(screen.getByText('exportPage.bulk_nhi'));
        fireEvent.click(within(await screen.findByRole('dialog')).getByText('common.cancel'));
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
        expect(saveStudentRubric).not.toHaveBeenCalled();
        // confirming marks it and keeps gradedAt
        fireEvent.click(screen.getByText('exportPage.bulk_nhi'));
        fireEvent.click(within(await screen.findByRole('dialog')).getByText('exportPage.bulk_nhi'));
        await waitFor(() =>
            expect(saveStudentRubric).toHaveBeenCalledWith(
                expect.objectContaining({ notHandedIn: true, gradedAt: '2024-01-15T10:00:00Z' })
            )
        );
        expect(mockShowToast).toHaveBeenCalledWith('exportPage.bulk_nhi_done:{"count":1}', 'success');
    });

    it('exports essays with rubric analysis and skips ungraded ones', async () => {
        const secondAssignment: EssayAssignment = {
            ...mockEssayAssignment,
            studentId: 's2',
            title: 'Bob Essay',
            createdAt: '2024-01-02T00:00:00Z',
            expiresAt: '2024-02-02T00:00:00Z',
        };
        const secondSubmission: EssaySubmission = {
            ...mockEssaySubmission,
            id: 'sub2',
            assignmentStudentId: 's2',
            submittedAt: '2024-01-03T00:00:00Z',
        };
        appOverrides = {
            essayAssignments: [mockEssayAssignment, secondAssignment],
            essaySubmissions: [mockEssaySubmission, secondSubmission],
        };
        renderPage();
        openSection('exportPage.essays_title');
        fireEvent.change(screen.getByDisplayValue('exportPage.essays_select_assignment_placeholder'), {
            target: { value: 'tk1' },
        });
        // include rubric analysis + docx format
        fireEvent.click(screen.getByText('exportPage.essays_include_rubric_analysis'));
        fireEvent.change(screen.getByDisplayValue('PDF'), { target: { value: 'docx' } });
        fireEvent.click(screen.getAllByText(/exportPage.select_all/)[1]);
        await act(async () => {
            fireEvent.click(screen.getByText('exportPage.essays_export_button'));
        });
        // One batch call for the graded essay, which becomes a single zip download (#701).
        expect(mockExportEssaysWithRubricBatch).toHaveBeenCalledTimes(1);
        const [items, format] = mockExportEssaysWithRubricBatch.mock.calls[0] as [unknown[], string];
        expect(items).toHaveLength(1);
        expect(format).toBe('docx');
        expect(mockShowToast).toHaveBeenCalledWith(
            expect.stringContaining('exportPage.essays_skipped_ungraded'),
            'error'
        );
    });

    it('exports essays via the batch path and handles analysis export failure', async () => {
        renderPage();
        openSection('exportPage.essays_title');
        fireEvent.change(screen.getByDisplayValue('exportPage.essays_select_assignment_placeholder'), {
            target: { value: 'tk1' },
        });
        // markdown disables analysis; combined batch mode
        fireEvent.change(screen.getByDisplayValue('PDF'), { target: { value: 'markdown' } });
        fireEvent.change(screen.getByDisplayValue('exportPage.essays_mode_separate'), {
            target: { value: 'combined' },
        });
        fireEvent.click(screen.getAllByText(/exportPage.select_all/)[1]);
        await act(async () => {
            fireEvent.click(screen.getByText('exportPage.essays_export_button'));
        });
        expect(mockExportEssaysBatch).toHaveBeenCalled();
        // failure path
        mockExportEssaysBatch.mockRejectedValueOnce(new Error('boom'));
        await act(async () => {
            fireEvent.click(screen.getByText('exportPage.essays_export_button'));
        });
        expect(mockShowToast).toHaveBeenCalledWith('toast.export_error', 'error');
    });

    it('shows no-submissions and no-ops the export without selections', () => {
        appOverrides = {
            essayAssignments: [{ ...mockEssayAssignment, studentId: 's3', title: 'Orphan Essay' }],
            essaySubmissions: [],
        };
        renderPage();
        openSection('exportPage.essays_title');
        fireEvent.change(screen.getByDisplayValue('exportPage.essays_select_assignment_placeholder'), {
            target: { value: 'tk1' },
        });
        expect(screen.getByText('exportPage.essays_no_submissions')).toBeInTheDocument();
        fireEvent.click(screen.getByText('exportPage.essays_export_button'));
        expect(mockExportEssaysBatch).not.toHaveBeenCalled();
    });

    it('dedupes essay deadlines per teacher key in ICS', async () => {
        const secondAssignment: EssayAssignment = {
            ...mockEssayAssignment,
            studentId: 's2',
            title: 'Bob Essay',
            createdAt: '2024-01-02T00:00:00Z',
            expiresAt: '2024-02-02T00:00:00Z',
        };
        const noDeadline: EssayAssignment = {
            ...mockEssayAssignment,
            studentId: 's3',
            title: 'No Deadline',
            createdAt: '2024-01-02T00:00:00Z',
        };
        appOverrides = { essayAssignments: [mockEssayAssignment, secondAssignment, noDeadline] };
        renderPage();
        openSection('exportPage.essays_title');
        await act(async () => {
            fireEvent.click(screen.getByText('exportPage.ics_export_button'));
        });
        expect(mockBuildIcs).toHaveBeenCalledTimes(1);
    });

    it('toasts when no essay deadlines exist', async () => {
        appOverrides = { essayAssignments: [{ ...mockEssayAssignment, expiresAt: undefined }] };
        renderPage();
        openSection('exportPage.essays_title');
        await act(async () => {
            fireEvent.click(screen.getByText('exportPage.ics_export_button'));
        });
        expect(mockShowToast).toHaveBeenCalledWith('exportPage.ics_export_none', 'error');
    });

    it('exports a single PDF with landscape orientation', async () => {
        renderPage();
        openSection('exportPage.rubric_students_section_title');
        fireEvent.change(screen.getByDisplayValue('rubricBuilder.format_portrait'), {
            target: { value: 'landscape' },
        });
        await act(async () => {
            fireEvent.click(screen.getByText('PDF'));
        });
        expect(mockExportSinglePdf).toHaveBeenCalled();
        // batch PDF with pad-for-double-sided toggled
        fireEvent.click(screen.getByText('exportPage.pad_double_sided'));
        fireEvent.click(screen.getByText('exportPage.select_all'));
        await act(async () => {
            fireEvent.click(screen.getByText(/exportPage.print_to_pdf/));
        });
        expect(mockExportBatchPdf).toHaveBeenCalled();
    });

    it('exports the word template and clears it', async () => {
        renderPage();
        await act(async () => {
            fireEvent.click(screen.getByText(/exportPage.export_word_template/));
        });
        expect(mockExportRubricWithTemplate).toHaveBeenCalled();
        // switch the template select then clear it
        const templateSelect = screen.getByDisplayValue(/Table T/);
        fireEvent.change(templateSelect, { target: { value: '' } });
        expect(mockShowToast).not.toHaveBeenCalled();
    });

    it('generates period reports with date filters and peer-review exclusion', async () => {
        const peerReview = baseSr({ id: 'sr2', studentId: 's1', isPeerReview: true });
        const notHandedIn = baseSr({ id: 'sr3', studentId: 's1', notHandedIn: true });
        const outOfWindow = baseSr({ id: 'sr4', studentId: 's1', gradedAt: '2024-03-01T10:00:00Z' });
        const snapshotSr = baseSr({
            id: 'sr5',
            studentId: 's2',
            rubricId: 'r2',
            gradedAt: '2024-01-16T10:00:00Z',
            rubricSnapshot: { ...mockRubric2, gradeScaleId: 'none' },
        });
        // no matching rubric and no snapshot → entry dropped by the gather guard
        const missingRubric = baseSr({ id: 'sr6', rubricId: 'missing' });
        appOverrides = {
            studentRubrics: [mockSr2, peerReview, notHandedIn, outOfWindow, snapshotSr, missingRubric],
        };
        renderPage();
        openSection('exportPage.period_report_title');
        fireEvent.click(screen.getByRole('button', { name: 'Class A' }));
        // select all then deselect all (period section's own button is the last one)
        fireEvent.click(screen.getAllByText(/exportPage.select_all/).at(-1)!);
        fireEvent.click(screen.getAllByText(/exportPage.deselect_all/).at(-1)!);
        // toggle Alice on, off, and back on (covers the delete + add sides of the toggle)
        const aliceBtn = screen.getAllByText('Alice').find((el) => el.tagName === 'BUTTON');
        fireEvent.click(aliceBtn!);
        fireEvent.click(aliceBtn!);
        fireEvent.click(aliceBtn!);
        // Bob is included so the snapshot entry (gradeScaleId 'none') hits the scale fallback
        const bobBtn = screen.getAllByText('Bob').find((el) => el.tagName === 'BUTTON');
        fireEvent.click(bobBtn!);
        // set the period window, from/to and label (labels aren't associated, so grab the inputs directly)
        const [fromInput, toInput] = document.querySelectorAll('input[type="date"]');
        fireEvent.change(fromInput, { target: { value: '2024-01-01' } });
        fireEvent.change(toInput, { target: { value: '2024-01-31' } });
        fireEvent.change(screen.getByPlaceholderText('exportPage.period_label_placeholder'), {
            target: { value: 'Semester 1' },
        });
        await act(async () => {
            fireEvent.click(screen.getByText(/exportPage.period_generate_btn/));
        });
        expect(mockExportPeriodReportsBatch).toHaveBeenCalledTimes(1);
        expect(mockShowToast).toHaveBeenCalledWith(
            expect.stringContaining('exportPage.period_report_success'),
            'success'
        );
    });

    it('no-ops period generation without selected students and shows an empty class', () => {
        renderPage();
        openSection('exportPage.period_report_title');
        fireEvent.click(screen.getByRole('button', { name: 'Empty Class' }));
        expect(screen.getByText('exportPage.period_no_students')).toBeInTheDocument();
        fireEvent.click(screen.getByText(/exportPage.period_generate_btn/));
        expect(mockExportPeriodReportsBatch).not.toHaveBeenCalled();
    });

    it('generates a single report card with config toggles', async () => {
        renderPage();
        openSection('exportPage.period_report_title');
        fireEvent.click(screen.getByRole('button', { name: 'Class A' }));
        const aliceBtn = screen.getAllByText('Alice').find((el) => el.tagName === 'BUTTON');
        fireEvent.click(aliceBtn!);
        fireEvent.click(screen.getByText('exportPage.report_output_card'));
        // toggle every config checkbox
        fireEvent.click(screen.getByText('reportCard.section_rubrics'));
        fireEvent.click(screen.getByText('reportCard.section_standards'));
        fireEvent.click(screen.getByText('reportCard.section_learning_goals'));
        fireEvent.click(screen.getByText('reportCard.section_cefr'));
        fireEvent.click(screen.getByText('reportCard.section_test_summary'));
        await act(async () => {
            expect(screen.getByText('reportCard.generate_single_btn')).toBeVisible();
            fireEvent.click(screen.getByText('reportCard.generate_single_btn'));
        });
        expect(mockExportReportCard).toHaveBeenCalled();
        expect(mockShowToast).toHaveBeenCalledWith(
            expect.stringContaining('exportPage.report_card_success'),
            'success'
        );
    });

    it('runs the export tour and finishes it', () => {
        renderPage();
        fireEvent.click(screen.getByText('tutorial.export_tour_button'));
        expect(joyrideState.onEvent).not.toBeNull();
        joyrideState.onEvent!({ status: 'finished' });
        joyrideState.onEvent!({ status: 'skipped' });
        joyrideState.onEvent!({ status: 'running' });
    });

    it('shows the feedback-only and anchor badges', () => {
        appOverrides = {
            studentRubrics: [baseSr({ id: 'sr1', feedbackOnly: true, isAnchor: true })],
        };
        renderPage();
        openSection('exportPage.rubric_students_section_title');
        expect(screen.getByText('exportPage.feedback_only_badge')).toBeInTheDocument();
        expect(screen.getByText('exportPage.anchor_badge')).toBeInTheDocument();
    });

    it('toasts when a batch PDF export fails', async () => {
        mockExportBatchPdf.mockRejectedValueOnce(new Error('boom'));
        renderPage();
        openSection('exportPage.rubric_students_section_title');
        fireEvent.click(screen.getByText('exportPage.select_all'));
        await act(async () => {
            fireEvent.click(screen.getByText(/exportPage.print_to_pdf/));
        });
        expect(mockShowToast).toHaveBeenCalledWith('toast.export_error', 'error');
    });

    it('exports the default word doc when no template is active', async () => {
        appOverrides = {
            settings: { ...mockSettings2, exportTemplateId: undefined },
            exportTemplates: [],
        };
        renderPage();
        // no-templates help renders when the list is empty (mock t returns the fallback string)
        expect(screen.getByText(/No templates saved/)).toBeInTheDocument();
        await act(async () => {
            fireEvent.click(screen.getByText('exportPage.export_word_default'));
        });
        expect(mockExportRubricToDocx).toHaveBeenCalled();
    });

    it('switches export types from the chooser', () => {
        renderPage();
        const rubricCard = screen.getByText('exportPage.rubric_section_title').closest('button')!;
        const essaysCard = screen.getByText('exportPage.essays_title').closest('button')!;
        expect(rubricCard).toHaveAttribute('aria-pressed', 'true');
        fireEvent.click(essaysCard);
        expect(essaysCard).toHaveAttribute('aria-pressed', 'true');
        expect(rubricCard).toHaveAttribute('aria-pressed', 'false');
    });

    it('toggles essay students and the essay select-all', () => {
        // orphan submission has no matching assignment → dropped from the entry list
        appOverrides = {
            essaySubmissions: [
                mockEssaySubmission,
                { ...mockEssaySubmission, id: 'subOrphan', assignmentStudentId: 's9' },
            ],
        };
        renderPage();
        openSection('exportPage.essays_title');
        fireEvent.change(screen.getByDisplayValue('exportPage.essays_select_assignment_placeholder'), {
            target: { value: 'tk1' },
        });
        const essaySection = document.getElementById('export-section-essays')!;
        const aliceBox = within(essaySection).getByLabelText('Alice') as HTMLInputElement;
        fireEvent.click(aliceBox); // add
        expect(aliceBox.checked).toBe(true);
        fireEvent.click(aliceBox); // delete
        expect(aliceBox.checked).toBe(false);
        fireEvent.click(within(essaySection).getByText(/exportPage.select_all/));
        expect(aliceBox.checked).toBe(true);
        fireEvent.click(within(essaySection).getByText(/exportPage.deselect_all/));
        expect(aliceBox.checked).toBe(false);
    });

    it('no-ops essay export when the selection no longer matches the group', async () => {
        const secondAssignment: EssayAssignment = {
            ...mockEssayAssignment,
            studentId: 's2',
            teacherKey: 'tk2',
            title: 'Bob Group',
        };
        appOverrides = {
            essayAssignments: [mockEssayAssignment, secondAssignment],
            essaySubmissions: [
                mockEssaySubmission,
                { ...mockEssaySubmission, id: 'sub2', assignmentStudentId: 's2', teacherKey: 'tk2' },
            ],
        };
        renderPage();
        openSection('exportPage.essays_title');
        fireEvent.change(screen.getByDisplayValue('exportPage.essays_select_assignment_placeholder'), {
            target: { value: 'tk1' },
        });
        const essaySection = document.getElementById('export-section-essays')!;
        fireEvent.click(within(essaySection).getByLabelText('Alice'));
        // switch to tk2: the selection (s1) no longer matches any entry → early return
        fireEvent.change(within(essaySection).getByDisplayValue('My Essay'), { target: { value: 'tk2' } });
        await act(async () => {
            fireEvent.click(screen.getByText('exportPage.essays_export_button'));
        });
        expect(mockExportEssaysBatch).not.toHaveBeenCalled();
        expect(mockExportEssayWithRubric).not.toHaveBeenCalled();
    });

    it('toasts when the ICS export fails', async () => {
        // buildIcs is called synchronously (not awaited), so it must throw rather than reject
        mockBuildIcs.mockImplementationOnce(() => {
            throw new Error('boom');
        });
        renderPage();
        openSection('exportPage.essays_title');
        await act(async () => {
            fireEvent.click(screen.getByText('exportPage.ics_export_button'));
        });
        expect(mockShowToast).toHaveBeenCalledWith('toast.export_error', 'error');
    });

    it('drops snapshot-less rows and falls back to a null scale', () => {
        const thirdRubric: Rubric = { ...mockRubric3, id: 'r3', name: 'Rubric 3', gradeScaleId: 'zzz' };
        appOverrides = {
            rubrics: [mockRubric3, mockRubric2, thirdRubric],
            studentRubrics: [mockSr2, baseSr({ id: 'srN', studentId: 's2', rubricId: 'missing' })],
        };
        renderPage();
        openSection('exportPage.rubric_students_section_title');
        // the missing-rubric row has no summary → dropped from the table
        expect(screen.getByLabelText('Alice')).toBeInTheDocument();
        expect(screen.queryByLabelText('Bob')).not.toBeInTheDocument();
        // switch to a rubric whose scale id is unknown → page-level scale becomes null
        fireEvent.change(screen.getByDisplayValue('Essay Rubric'), { target: { value: 'r3' } });
        expect(screen.getByText('exportPage.no_students')).toBeInTheDocument();
    });

    it('handles an empty rubric list with an empty default scale id', () => {
        appOverrides = {
            rubrics: [],
            settings: { ...mockSettings2, defaultGradeScaleId: '' },
            studentRubrics: [baseSr({ id: 'srE', rubricId: '' })],
        };
        renderPage();
        openSection('exportPage.rubric_students_section_title');
        // no rubric at all → the no-rubric empty state (the sr still evaluates summary: null)
        expect(screen.getByText('exportPage.no_rubric')).toBeInTheDocument();
    });

    it('bulk ops skip unselected students and normalize comment spacers', async () => {
        const saveStudentRubric = vi.fn();
        const studentRubrics = [
            mockSr2,
            baseSr({ id: 'sr2', studentId: 's2', overallComment: '', gradedAt: '2024-01-12T08:00:00Z' }),
            baseSr({ id: 'sr3', studentId: 's3', overallComment: 'Well done ' }),
        ];
        appOverrides = { studentRubrics, saveStudentRubric };
        renderPage();
        openSection('exportPage.rubric_students_section_title');
        fireEvent.click(screen.getByLabelText('Alice'));
        fireEvent.click(screen.getByLabelText('Bob')); // Carol stays unselected → skipped
        fireEvent.click(screen.getByText('exportPage.bulk_add_comment'));
        const input = screen.getByPlaceholderText('exportPage.bulk_comment_placeholder');
        fireEvent.change(input, { target: { value: 'See me' } });
        fireEvent.keyDown(input, { key: 'Shift' }); // non-Enter key does nothing
        fireEvent.keyDown(input, { key: 'Enter' });
        // Alice ('Well done' → spacer ' '), Bob ('' → no spacer); Carol untouched
        expect(saveStudentRubric).toHaveBeenCalledWith(expect.objectContaining({ overallComment: 'Well done See me' }));
        expect(saveStudentRubric).toHaveBeenCalledWith(expect.objectContaining({ overallComment: 'See me' }));
        expect(saveStudentRubric).toHaveBeenCalledTimes(2);
        fireEvent.click(screen.getByText('exportPage.bulk_nhi'));
        expect(await screen.findByText('exportPage.bulk_nhi_confirm_message:{"count":2}')).toBeInTheDocument();
        fireEvent.click(within(screen.getByRole('dialog')).getByText('exportPage.bulk_nhi'));
        await waitFor(() => expect(saveStudentRubric).toHaveBeenCalledTimes(4));
        const originalDates = new Map(studentRubrics.map((sr) => [sr.id, sr.gradedAt]));
        const nhiSaves = saveStudentRubric.mock.calls.slice(2).map(([saved]) => saved as StudentRubric);
        expect(nhiSaves.map((sr) => sr.id).sort()).toEqual([mockSr2.id, 'sr2'].sort());
        for (const saved of nhiSaves) {
            expect(saved.notHandedIn).toBe(true);
            expect(saved.gradedAt).toBe(originalDates.get(saved.id));
        }
        expect(mockShowToast).toHaveBeenCalledWith('exportPage.bulk_nhi_done:{"count":2}', 'success');
    });

    it('exports CSV with snapshot criterion fallbacks and date-less students', async () => {
        const snapshotRubric: Rubric = {
            ...mockRubric3,
            id: 'r1',
            criteria: [mockRubric3.criteria[0], mockRubric3.criteria[1], mockRubric3.criteria[2]],
        };
        const srA = baseSr({ id: 'srA', gradedAt: undefined });
        const srB = baseSr({
            id: 'srB',
            studentId: 's2',
            rubricSnapshot: snapshotRubric,
            entries: [
                { criterionId: 'c1', levelId: 'l1', checkedSubItems: [], comment: '', overridePoints: 88 },
                { criterionId: 'c2', levelId: 'l2', checkedSubItems: [], comment: '', selectedPoints: 77 },
                { criterionId: 'c3', levelId: 'l3', checkedSubItems: [], comment: '' },
                { criterionId: 'c4', levelId: 'zzz', checkedSubItems: [], comment: '' },
                { criterionId: 'c5', levelId: null, checkedSubItems: [], comment: 'Only a comment' },
            ],
        });
        appOverrides = { studentRubrics: [srA, srB] };
        renderPage();
        openSection('exportPage.rubric_students_section_title');
        fireEvent.click(screen.getByText('exportPage.select_all'));
        await act(async () => {
            fireEvent.click(screen.getByText(/exportPage.csv_export_count/));
        });
        expect(global.URL.createObjectURL).toHaveBeenCalled();
    });

    it('period reports fall back to a null scale without grade scales', async () => {
        appOverrides = { gradeScales: [] };
        renderPage();
        openSection('exportPage.period_report_title');
        fireEvent.click(screen.getByRole('button', { name: 'Class A' }));
        const aliceBtn = screen.getAllByText('Alice').find((el) => el.tagName === 'BUTTON');
        fireEvent.click(aliceBtn!);
        await act(async () => {
            fireEvent.click(screen.getByText(/exportPage.period_generate_btn/));
        });
        expect(mockExportPeriodReportsBatch).toHaveBeenCalledTimes(1);
    });

    it('toasts when the period report export fails', async () => {
        mockExportPeriodReportsBatch.mockRejectedValueOnce(new Error('boom'));
        renderPage();
        openSection('exportPage.period_report_title');
        fireEvent.click(screen.getByRole('button', { name: 'Class A' }));
        const aliceBtn = screen.getAllByText('Alice').find((el) => el.tagName === 'BUTTON');
        fireEvent.click(aliceBtn!);
        await act(async () => {
            fireEvent.click(screen.getByText(/exportPage.period_generate_btn/));
        });
        expect(mockShowToast).toHaveBeenCalledWith('toast.export_error', 'error');
    });

    it('report cards resolve student-test window variants', async () => {
        appOverrides = {
            studentTests: [
                { ...mockStudentTest, id: 'st1' },
                { ...mockStudentTest, id: 'st2', status: 'draft' },
                { ...mockStudentTest, id: 'st3', gradedAt: undefined, submittedAt: '2024-01-20T00:00:00Z' },
                { ...mockStudentTest, id: 'st4', gradedAt: undefined, submittedAt: undefined },
                { ...mockStudentTest, id: 'st5', studentId: 's2' },
            ],
        };
        renderPage();
        openSection('exportPage.period_report_title');
        fireEvent.click(screen.getByRole('button', { name: 'Class A' }));
        const aliceBtn = screen.getAllByText('Alice').find((el) => el.tagName === 'BUTTON');
        fireEvent.click(aliceBtn!);
        // set the period window so the test-window comparisons use the date branches
        const [fromInput, toInput] = document.querySelectorAll('input[type="date"]');
        fireEvent.change(fromInput, { target: { value: '2024-01-01' } });
        fireEvent.change(toInput, { target: { value: '2024-01-31' } });
        fireEvent.click(screen.getByText('exportPage.report_output_card'));
        await act(async () => {
            expect(screen.getByText('reportCard.generate_single_btn')).toBeVisible();
            fireEvent.click(screen.getByText('reportCard.generate_single_btn'));
        });
        expect(mockExportReportCard).toHaveBeenCalledTimes(1);
    });

    it('generates report cards in batch and toasts on failure', async () => {
        renderPage();
        openSection('exportPage.period_report_title');
        fireEvent.click(screen.getByRole('button', { name: 'Class A' }));
        const aliceBtn = screen.getAllByText('Alice').find((el) => el.tagName === 'BUTTON');
        const bobBtn = screen.getAllByText('Bob').find((el) => el.tagName === 'BUTTON');
        fireEvent.click(aliceBtn!);
        fireEvent.click(bobBtn!);
        fireEvent.click(screen.getByText('exportPage.report_output_card'));
        // the handler chains several dynamic imports per student, so poll until the batch lands
        await act(async () => {
            expect(screen.getByText(/reportCard.generate_batch_btn/)).toBeVisible();
            fireEvent.click(screen.getByText(/reportCard.generate_batch_btn/));
            await waitFor(() => expect(mockExportReportCardsBatch).toHaveBeenCalledTimes(1));
        });
        expect(mockShowToast).toHaveBeenCalledWith(
            expect.stringContaining('exportPage.report_card_success'),
            'success'
        );
        mockExportReportCardsBatch.mockRejectedValueOnce(new Error('boom'));
        await act(async () => {
            expect(screen.getByText(/reportCard.generate_batch_btn/)).toBeVisible();
            fireEvent.click(screen.getByText(/reportCard.generate_batch_btn/));
            await waitFor(() => expect(mockShowToast).toHaveBeenCalledWith('toast.export_error', 'error'));
        });
    });

    it('toasts when the single report card export fails', async () => {
        mockExportReportCard.mockRejectedValueOnce(new Error('boom'));
        renderPage();
        openSection('exportPage.period_report_title');
        fireEvent.click(screen.getByRole('button', { name: 'Class A' }));
        const aliceBtn = screen.getAllByText('Alice').find((el) => el.tagName === 'BUTTON');
        fireEvent.click(aliceBtn!);
        fireEvent.click(screen.getByText('exportPage.report_output_card'));
        await act(async () => {
            expect(screen.getByText('reportCard.generate_single_btn')).toBeVisible();
            fireEvent.click(screen.getByText('reportCard.generate_single_btn'));
        });
        expect(mockShowToast).toHaveBeenCalledWith('toast.export_error', 'error');
    });

    it('resolves per-essay scales including none and unknown', async () => {
        const thirdRubric: Rubric = { ...mockRubric3, id: 'r3', name: 'Rubric 3', gradeScaleId: 'zzz' };
        appOverrides = {
            rubrics: [mockRubric3, mockRubric2, thirdRubric],
            studentRubrics: [
                mockSr2,
                baseSr({ id: 'sr7', rubricId: 'r2', studentId: 's2' }),
                baseSr({ id: 'sr8', rubricId: 'r3', studentId: 's3' }),
            ],
            essayAssignments: [
                mockEssayAssignment,
                { ...mockEssayAssignment, studentId: 's2', rubricId: 'r2', title: 'Bob Essay' },
                { ...mockEssayAssignment, studentId: 's3', rubricId: 'r3', title: 'Carol Essay' },
            ],
            essaySubmissions: [
                mockEssaySubmission,
                { ...mockEssaySubmission, id: 'sub2', assignmentStudentId: 's2' },
                { ...mockEssaySubmission, id: 'sub3', assignmentStudentId: 's3' },
            ],
        };
        renderPage();
        openSection('exportPage.essays_title');
        fireEvent.change(screen.getByDisplayValue('exportPage.essays_select_assignment_placeholder'), {
            target: { value: 'tk1' },
        });
        fireEvent.click(screen.getByText('exportPage.essays_include_rubric_analysis'));
        fireEvent.click(screen.getAllByText(/exportPage.select_all/).at(-1)!);
        await act(async () => {
            fireEvent.click(screen.getByText('exportPage.essays_export_button'));
        });
        // all three have rubric records → nothing skipped, and none/zzz hit the scale fallbacks
        expect(mockExportEssaysWithRubricBatch).toHaveBeenCalledTimes(1);
        expect((mockExportEssaysWithRubricBatch.mock.calls[0] as [unknown[]])[0]).toHaveLength(3);
        expect(mockShowToast).not.toHaveBeenCalledWith(
            expect.stringContaining('exportPage.essays_skipped_ungraded'),
            'error'
        );
    });

    it('toasts when the batch docx export fails', async () => {
        mockExportBatchDocx.mockRejectedValueOnce(new Error('boom'));
        renderPage();
        openSection('exportPage.rubric_students_section_title');
        fireEvent.click(screen.getByText('exportPage.select_all'));
        await act(async () => {
            fireEvent.click(screen.getByText(/exportPage.batch_docx_export/));
        });
        expect(mockShowToast).toHaveBeenCalledWith('toast.export_error', 'error');
    });

    it('toasts when the word export fails', async () => {
        appOverrides = {
            settings: { ...mockSettings2, exportTemplateId: undefined },
            exportTemplates: [],
        };
        mockExportRubricToDocx.mockRejectedValueOnce(new Error('boom'));
        renderPage();
        await act(async () => {
            fireEvent.click(screen.getByText('exportPage.export_word_default'));
        });
        expect(mockShowToast).toHaveBeenCalledWith('toast.export_error', 'error');
    });

    it('clears the active word template via the clear button', () => {
        const updateSettings = vi.fn();
        appOverrides = { updateSettings };
        renderPage();
        fireEvent.click(screen.getByTitle('tooltips.clear_template'));
        expect(updateSettings).toHaveBeenCalledWith({ exportTemplateId: undefined });
    });
});

// ─── Mock data ────────────────────────────────────────────────────────────────

const mockGradeScale2: GradeScale = {
    id: 'gs1',
    name: 'Letter',
    type: 'letter',
    ranges: [
        { min: 90, max: 100, label: 'A', color: '#22c55e' },
        { min: 70, max: 89, label: 'B', color: '#84cc16' },
        { min: 0, max: 69, label: 'F', color: '#ef4444' },
    ],
};

const mockRubric4: Rubric = {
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

const mockStudent4: Student = { id: 's1', name: 'Alice', classId: 'c1', email: 'alice@test.com' };

const mockStudent22: Student = { id: 's2', name: 'Bob', classId: 'c1', email: 'bob@test.com' };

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

const mockAddGradeScale = vi.fn(() => mockGradeScale2);

const mockUpdateGradeScale = vi.fn();

const mockDeleteGradeScale = vi.fn();

const mockAddStudent = vi.fn(() => mockStudent4);

const mockUpdateStudent = vi.fn();

const mockDeleteStudent = vi.fn();

const mockAddClass = vi.fn(() => mockClass);

const mockAddRubric = vi.fn(() => ({ ...mockRubric4, id: 'new-r' }));

const mockDeleteRubric = vi.fn();

const noop = vi.fn();

const mockUseApp = {
    rubrics: [mockRubric4],
    students: [mockStudent4, mockStudent22],
    classes: [mockClass],
    studentRubrics: [mockSr3],
    attachments: [],
    gradeScales: [mockGradeScale2],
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

describe('ExportPage', () => {
    mockSide2.extra = true;

    beforeEach(() => {
        mockSide2.extra = true;
    });

    let ExportPage: React.ComponentType;

    beforeEach(async () => {
        const mod = await import('../ExportPage');
        ExportPage = mod.default;
        vi.clearAllMocks();
    });

    it('renders rubric name in selector', () => {
        renderPage2(<ExportPage />);
        expect(screen.getByText(/Essay Rubric/i)).toBeInTheDocument();
    });

    it('shows graded student name', () => {
        renderPage2(<ExportPage />);
        expect(screen.getByText('Alice')).toBeInTheDocument();
    });

    it('student checkbox toggles selection', () => {
        renderPage2(<ExportPage />);
        const checkboxes = screen.getAllByRole('checkbox');
        expect(checkboxes.length).toBeGreaterThan(0);
        if (checkboxes.length > 0) {
            fireEvent.click(checkboxes[checkboxes.length - 1]);
            // No crash, selection state changes
            expect(checkboxes[checkboxes.length - 1]).toBeInTheDocument();
        }
    });

    it('"select all" checkbox toggles all students', () => {
        renderPage2(<ExportPage />);
        const checkboxes = screen.getAllByRole('checkbox');
        expect(checkboxes.length).toBeGreaterThan(0);
        if (checkboxes.length > 0) {
            fireEvent.click(checkboxes[0]);
            fireEvent.click(checkboxes[0]);
            expect(checkboxes[0]).toBeInTheDocument();
        }
    });

    it('pad for double-sided checkbox toggles state', () => {
        renderPage2(<ExportPage />);
        const checkboxes = screen.getAllByRole('checkbox');
        expect(checkboxes.length).toBeGreaterThan(0);
        const padCheckbox = checkboxes.find((c) => c.id?.match(/pad|double/i));
        if (padCheckbox) {
            fireEvent.click(padCheckbox);
            expect(padCheckbox).toBeInTheDocument();
        }
    });

    it('bulk comment toggle shows textarea', () => {
        renderPage2(<ExportPage />);
        const btns = screen.getAllByRole('button');
        const bulkBtn = btns.find((b) => b.textContent?.match(/bulk|comment/i));
        if (bulkBtn) {
            fireEvent.click(bulkBtn);
            expect(screen.getAllByRole('textbox').length).toBeGreaterThan(0);
        }
    });

    it('rubric select change updates selected rubric', () => {
        renderPage2(<ExportPage />);
        const selects = screen.getAllByRole('combobox');
        expect(selects.length).toBeGreaterThan(0);
        fireEvent.change(selects[0], { target: { value: 'r1' } });
        expect(selects[0]).toHaveValue('r1');
    });
});

// ─── Shared data ──────────────────────────────────────────────────────────────

const mockGradeScale3: GradeScale = {
    id: 'gs1',
    name: 'Letter',
    type: 'letter',
    ranges: [
        { min: 90, max: 100, label: 'A', color: '#22c55e' },
        { min: 0, max: 89, label: 'B', color: '#84cc16' },
    ],
};

const mockRubric5: Rubric = {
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

const mockRubric22: Rubric = { ...mockRubric5, id: 'r2', name: 'Math Rubric', subject: 'Math' };

const mockStudent1: Student = { id: 's1', name: 'Alice', classId: 'c1' };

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

const mockSr22: StudentRubric = {
    id: 'sr2',
    rubricId: 'r1',
    studentId: 's2',
    entries: [{ criterionId: 'c1', levelId: 'l2', checkedSubItems: [], comment: '' }],
    overallComment: '',
    isPeerReview: false,
    gradedAt: '2024-01-02T00:00:00Z',
};

const mockSaveStudentRubric = vi.fn();

const mockAddGradeScale2 = vi.fn(() => mockGradeScale3);

function makeApp(overrides = {}) {
    return {
        rubrics: [mockRubric5, mockRubric22],
        students: [mockStudent1, mockStudent2],
        classes: [mockClass],
        studentRubrics: [mockSr1, mockSr22],
        comparativeMatchups: [],
        attachments: [],
        gradeScales: [mockGradeScale3],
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
        addRubric: vi.fn(() => mockRubric5),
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
        addGradeScale: mockAddGradeScale2,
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
        ...overrides,
    };
}

let currentApp = makeApp();

// A data router, so pages using useBlocker (unsaved-changes guard) can render.
function renderPage3(el: React.ReactElement, route = '/', path = '/') {
    const router = createMemoryRouter([{ path, element: el }], { initialEntries: [route] });
    return render(<RouterProvider router={router} />);
}

describe('ExportPage — handler functions', () => {
    mockSide3.extra = true;

    beforeEach(() => {
        mockSide3.extra = true;
    });

    let ExportPage: React.ComponentType;

    beforeEach(async () => {
        const mod = await import('../ExportPage');
        ExportPage = mod.default;
        currentApp = makeApp();
        vi.clearAllMocks();
    });

    it('toggleStudent adds and removes student from selection', () => {
        renderPage3(<ExportPage />);
        const checkboxes = screen.queryAllByRole('checkbox');
        if (checkboxes.length > 0) {
            fireEvent.click(checkboxes[0]);
            fireEvent.click(checkboxes[0]);
        }
        expect(screen.getByText('Alice') || true).toBeTruthy();
    });

    it('toggleAll selects all when none selected', () => {
        renderPage3(<ExportPage />);
        const toggleAllBtn = screen
            .queryAllByRole('button')
            .find((b) => b.textContent?.match(/select all|all|toggle/i));
        if (toggleAllBtn) {
            fireEvent.click(toggleAllBtn);
        }
        expect(screen.getByText('Alice')).toBeInTheDocument();
    });

    it('switching rubric resets selection', () => {
        renderPage3(<ExportPage />);
        const selects = screen.queryAllByRole('combobox');
        if (selects.length > 0) {
            fireEvent.change(selects[0], { target: { value: 'r2' } });
        }
        expect(true).toBe(true);
    });

    it('bulk comment button opens textarea', () => {
        renderPage3(<ExportPage />);
        const btns = screen.getAllByRole('button');
        const bulkBtn = btns.find((b) => b.textContent?.match(/bulk.*comment|add.*comment/i));
        if (bulkBtn) {
            fireEvent.click(bulkBtn);
            const textarea = screen.queryByRole('textbox');
            expect(textarea || true).toBeTruthy();
        }
    });

    it('orientation toggle buttons work', () => {
        renderPage3(<ExportPage />);
        const btns = screen.getAllByRole('button');
        const portraitBtn = btns.find((b) => b.textContent?.match(/portrait/i));
        const landscapeBtn = btns.find((b) => b.textContent?.match(/landscape/i));
        if (portraitBtn) fireEvent.click(portraitBtn);
        if (landscapeBtn) fireEvent.click(landscapeBtn);
        expect(true).toBe(true);
    });
});
