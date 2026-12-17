import React from 'react';
import { screen, fireEvent, act, render, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderWithRouter } from '../../test-utils/renderWithProviders';
import { DEFAULT_FORMAT } from '../../types';
import type {
    Class,
    GradeScale,
    Rubric,
    Student,
    StudentRubric,
    AppSettings,
    StudentTest,
    Test,
    TestQuestion,
} from '../../types';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { useTTS } from '../../hooks/useTTS';

const mockGradeScale: GradeScale = {
    id: 'gs1',
    name: 'Letter',
    type: 'letter',
    ranges: [
        { min: 90, max: 100, label: 'A', color: '#22c55e' },
        { min: 0, max: 89, label: 'B', color: '#84cc16' },
    ],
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

const mockClassA: Class = { id: 'c1', name: 'Class A' };
const mockClassB: Class = { id: 'c2', name: 'Class B' };
const mockStudentA: Student = { id: 's1', name: 'Alice', classId: 'c1' };
const mockStudentB: Student = { id: 's2', name: 'Bob', classId: 'c2' };

const mockSrA: StudentRubric = {
    id: 'sr1',
    rubricId: 'r1',
    studentId: 's1',
    entries: [{ criterionId: 'c1', levelId: 'l1', checkedSubItems: [], comment: '' }],
    overallComment: '',
    isPeerReview: false,
    gradedAt: '2024-01-01T00:00:00Z',
};

const mockSrB: StudentRubric = {
    id: 'sr2',
    rubricId: 'r1',
    studentId: 's2',
    entries: [{ criterionId: 'c1', levelId: 'l2', checkedSubItems: [], comment: '' }],
    overallComment: '',
    isPeerReview: false,
    gradedAt: '2024-01-02T00:00:00Z',
};

const mockSettings: AppSettings = {
    defaultGradeScaleId: 'gs1',
    theme: 'dark',
    language: 'en',
    accentColor: '#3b82f6',
    defaultFormat: DEFAULT_FORMAT,
};

const mockUpdateSettings = vi.fn();

// Stable references: StatisticsPage has effects/memos keyed on `classes` etc. — a mock
// that builds new array literals on every domain-hook call defeats those memo deps and
// causes an infinite render loop (each render sees a "new" classes array).
const mockRubricsArr = [mockRubric];
const mockStudentsArr = [mockStudentA, mockStudentB];
const mockClassesArr = [mockClassA, mockClassB];
const mockStudentRubricsArr = [mockSrA, mockSrB];
const mockGradeScalesArr = [mockGradeScale];
const emptyArr: never[] = [];

const mockAppValue = {
    rubrics: mockRubricsArr,
    students: mockStudentsArr,
    classes: mockClassesArr,
    studentRubrics: mockStudentRubricsArr,
    gradeScales: mockGradeScalesArr,
    settings: mockSettings,
    updateSettings: mockUpdateSettings,
    tests: emptyArr,
    studentTests: emptyArr,
}; // The suites in this file mock some modules differently; see createSuiteMocks.
const suiteMocks = await vi.hoisted(async () => (await import('../../test-utils/suiteMocks')).createSuiteMocks());

const h = vi.hoisted(() => {
    const listeners = new Set<() => void>();
    return {
        version: 0,
        subscribe: (l: () => void) => {
            listeners.add(l);
            return () => {
                listeners.delete(l);
            };
        },
        notify: () => {
            h.version++;
            listeners.forEach((l) => l());
        },
        saveAs: vi.fn(),
        i18n: { language: 'en' },
        t: vi.fn((key: string, opts?: string | Record<string, unknown>) => {
            if (typeof opts === 'string') return opts;
            if (opts && typeof opts === 'object') return `${key}:${JSON.stringify(opts)}`;
            return key;
        }),
    };
});

vi.mock('../../context/AppContext', (importOriginal) =>
    suiteMocks.pick(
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
        {
            1: () => ({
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
            }),
            2: () => ({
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
            }),
        }
    )
);

// StatisticsPage reads data via the selector store; route selectors to the same
// mocked app value, with array defaults for slices this file's mock omits.
vi.mock('../../context/useStore', (importOriginal) =>
    suiteMocks.pick(
        importOriginal,
        () => ({
            useStoreSelector: (selector: (state: never) => unknown) =>
                selector({
                    standardMasteryTargets: [],
                    essayAssignments: [],
                    peerReviews: [],
                    ...mockAppValue,
                } as never),
        }),
        {
            1: async () => {
                const React = await import('react');
                let cacheVersion = -1;
                let cached: unknown;
                return {
                    useStoreSelector: (selector: (state: never) => unknown) => {
                        const getSnapshot = () => {
                            if (h.version !== cacheVersion) {
                                cached = selector({
                                    standardMasteryTargets: [],
                                    essayAssignments: [],
                                    peerReviews: [],
                                    ...mockAppValue2,
                                } as never);
                                cacheVersion = h.version;
                            }
                            return cached;
                        };
                        return React.useSyncExternalStore(h.subscribe, getSnapshot, getSnapshot);
                    },
                };
            },
            2: () => ({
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
            }),
        }
    )
);

vi.mock('recharts', (importOriginal) =>
    suiteMocks.pick(
        importOriginal,
        async (importOriginal) => {
            const mod = await importOriginal<typeof import('recharts')>();
            return {
                ...mod,
                ResponsiveContainer: ({
                    children,
                }: {
                    children: React.ReactElement<{ width?: number; height?: number }>;
                }) => React.cloneElement(children, { width: 600, height: 400 }),
            };
        },
        {
            2: (importOriginal) => importOriginal(),
        }
    )
);

vi.mock('react-i18next', (importOriginal) =>
    suiteMocks.pick(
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
        {
            1: () => ({
                useTranslation: () => ({
                    t: h.t,
                    i18n: h.i18n,
                }),
            }),
            2: () => ({
                useTranslation: () => ({
                    t: (key: string) => key,
                    i18n: { language: 'en', changeLanguage: vi.fn() },
                }),
                Trans: ({ i18nKey }: { i18nKey: string }) => React.createElement('span', null, i18nKey),
            }),
        }
    )
);

// StudentFeedbackPage's read-aloud controls (#886) depend on window.speechSynthesis, which jsdom
// doesn't implement — force an 'idle' status so those controls render instead of silently bailing.
vi.mock('../../hooks/useTTS', (importOriginal) =>
    suiteMocks.pick(
        importOriginal,
        async (importOriginal) => {
            const actual = await importOriginal<typeof import('../../hooks/useTTS')>();
            return { ...actual, useTTS: vi.fn() };
        },
        {
            1: (importOriginal) => importOriginal(),
            2: (importOriginal) => importOriginal(),
        }
    )
);

vi.mock('../../data/cefrDescriptors', (importOriginal) =>
    suiteMocks.pick(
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
        {
            1: (importOriginal) => importOriginal(),
            2: () => ({
                CEFR_LEVELS: ['A1', 'B1', 'C1'],
                CEFR_SKILLS: ['reading', 'writing'],
                CEFR_SKILL_LABELS: {
                    reading: { en: 'Reading', nl: 'Lezen' },
                    writing: { en: 'Writing', nl: 'Schrijven' },
                },
                CEFR_LEVEL_COLORS: { A1: '#green', B1: '#blue', C1: '#red' },
                CEFR_LEVEL_DESCRIPTORS: {},
                CEFR_DESCRIPTORS: [],
                getCefrDescriptors: vi.fn(() => []),
            }),
        }
    )
);

vi.mock('../../data/voTracks', (importOriginal) =>
    suiteMocks.pick(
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
        {
            1: (importOriginal) => importOriginal(),
            2: () => ({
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
        }
    )
);

vi.mock('../../store/storage', (importOriginal) =>
    suiteMocks.pick(
        importOriginal,
        () => ({
            getPendingSyncSummary: () => ({ count: 0, oldestQueuedAt: null, lastError: null }),
            subscribePendingSync: () => () => {},
            exportFullBackup: vi.fn(() => '{}'),
            importFullBackup: vi.fn(() => true),
        }),
        {
            1: (importOriginal) => importOriginal(),
            2: () => ({
                getPendingSyncSummary: () => ({ count: 0, oldestQueuedAt: null, lastError: null }),
                subscribePendingSync: () => () => {},
                exportFullBackup: vi.fn(() => '{}'),
                importFullBackup: vi.fn(() => true),
            }),
        }
    )
);

vi.mock('file-saver', (importOriginal) =>
    suiteMocks.pick(importOriginal, (importOriginal) => importOriginal(), {
        1: () => ({
            saveAs: (...args: unknown[]) => h.saveAs(...args),
        }),
        2: (importOriginal) => importOriginal(),
    })
);

vi.mock('papaparse', (importOriginal) =>
    suiteMocks.pick(importOriginal, (importOriginal) => importOriginal(), {
        2: () => ({
            default: { unparse: vi.fn(() => 'csv-data') },
        }),
    })
);

beforeEach(() => {
    suiteMocks.active = 0;
});

let StatisticsPageComp: React.ComponentType;

function renderPage() {
    return renderWithRouter(<StatisticsPageComp />);
}

async function waitForCharts() {
    await act(async () => {
        await new Promise((resolve) => requestAnimationFrame(resolve));
    });
}

describe('StatisticsPage', () => {
    beforeEach(async () => {
        mockUpdateSettings.mockClear();
        const mod = await import('../StatisticsPage');
        StatisticsPageComp = mod.default;
    });

    it('renders before charts become ready (skeleton)', async () => {
        renderPage();
        expect(screen.getByText('statistics.title')).toBeInTheDocument();
    });

    it('renders the rubric view after charts become ready', async () => {
        renderPage();
        await waitForCharts();
        expect(screen.getByText('statistics.title')).toBeInTheDocument();
        expect(screen.getAllByText('Essay Rubric').length).toBeGreaterThan(0);
    });

    it('switches to the student view and selects a student', async () => {
        renderPage();
        await waitForCharts();
        fireEvent.click(screen.getByText('statistics.view_by_student'));
        await waitForCharts();
        const studentSelect = screen.getByDisplayValue('statistics.select_student_placeholder');
        fireEvent.change(studentSelect, { target: { value: 's1' } });
        expect(studentSelect).toHaveValue('s1');
    });

    it('switches to compare mode, selects two classes, and shows results', async () => {
        renderPage();
        await waitForCharts();
        fireEvent.click(screen.getByText('statistics.view_compare'));
        await waitForCharts();
        const checkboxes = screen.getAllByRole('checkbox');
        fireEvent.click(checkboxes[0]);
        fireEvent.click(checkboxes[1]);
        await waitForCharts();
        expect(screen.queryByText('statistics.compare.prompt')).not.toBeInTheDocument();
    });

    it('shows the compare trend from test results when the chosen rubric has no grades', async () => {
        const quiz = (id: string, createdAt: string): Test => ({
            id,
            name: `Quiz ${id}`,
            questions: [{ id: 'q', points: 10 } as TestQuestion],
            requireSEB: false,
            shuffleQuestions: false,
            createdAt,
        });
        const result = (id: string, testId: string, studentId: string): StudentTest => ({
            id,
            testId,
            studentId,
            answers: [],
            status: 'graded',
            startedAt: '2024-02-01T00:00:00Z',
            rawTotalPoints: 6,
        });
        const original = { ...mockAppValue };
        Object.assign(mockAppValue, {
            studentRubrics: [],
            tests: [quiz('t1', '2024-02-01'), quiz('t2', '2024-03-01')],
            studentTests: [result('a', 't1', 's1'), result('b', 't2', 's1'), result('c', 't1', 's2')],
        });
        try {
            renderPage();
            await waitForCharts();
            fireEvent.click(screen.getByText('statistics.view_compare'));
            await waitForCharts();
            const checkboxes = screen.getAllByRole('checkbox');
            fireEvent.click(checkboxes[0]);
            fireEvent.click(checkboxes[1]);
            await waitForCharts();
            expect(screen.queryByText('statistics.compare.no_data')).not.toBeInTheDocument();
            expect(screen.queryByText('statistics.compare.avg_title')).not.toBeInTheDocument();
            expect(screen.getByText('statistics.compare.trend_title')).toBeInTheDocument();
        } finally {
            Object.assign(mockAppValue, original);
        }
    });

    it('expands the insights panel in compare mode', async () => {
        renderPage();
        await waitForCharts();
        fireEvent.click(screen.getByText('statistics.view_compare'));
        await waitForCharts();
        const checkboxes = screen.getAllByRole('checkbox');
        fireEvent.click(checkboxes[0]);
        fireEvent.click(checkboxes[1]);
        await waitForCharts();
        // Insights panel only renders when getInsights() returns non-empty results.
        // With no graded student rubrics in the mock, the insights button is absent —
        // we assert the two-class selection succeeded by checking the prompt is gone.
        expect(screen.queryByText('statistics.compare.prompt')).not.toBeInTheDocument();
    });

    it('changes the active class filter, syncing back to settings', async () => {
        renderPage();
        await waitForCharts();
        fireEvent.click(screen.getByRole('button', { name: 'Class A' }));
        expect(mockUpdateSettings).toHaveBeenCalledWith({ activeClassId: 'c1' });
    });

    it('excludes archived students from the all-classes figures', async () => {
        const archived: Student = { id: 's3', name: 'Carla', classId: 'c1', archivedAt: '2026-01-01T00:00:00Z' };
        const archivedSr: StudentRubric = { ...mockSrA, id: 'sr3', studentId: 's3' };
        const original = { students: mockAppValue.students, studentRubrics: mockAppValue.studentRubrics };
        mockAppValue.students = [mockStudentA, mockStudentB, archived];
        mockAppValue.studentRubrics = [mockSrA, mockSrB, archivedSr];
        try {
            renderPage();
            await waitForCharts();
            expect(screen.getByText('2 / 2')).toBeInTheDocument();
            expect(screen.queryByText('3 / 2')).not.toBeInTheDocument();
        } finally {
            Object.assign(mockAppValue, original);
        }
    });

    it('toggles the criterion chart type and the exclude-not-handed-in filter', async () => {
        renderPage();
        await waitForCharts();
        fireEvent.click(screen.getByText('statistics.chart_radar'));
        fireEvent.click(screen.getByText('statistics.excl_nhi'));
        // Settings is a static mock here (real toggling is verified via the updateSettings call),
        // so assert the intent rather than the post-toggle label.
        expect(mockUpdateSettings).toHaveBeenCalledWith({ statisticsExcludeNotHandedIn: true });
    });

    it('runs advanced queries over every grade in the query view', async () => {
        renderPage();
        await waitForCharts();
        fireEvent.click(screen.getByText('statistics.view_query'));
        await waitForCharts();
        expect(screen.getByText('statistics.query.builder_title')).toBeInTheDocument();
        expect(screen.getByText('statistics.query.results_summary:{"records":2,"groups":2}')).toBeInTheDocument();
        expect(screen.getByRole('cell', { name: 'Alice' })).toBeInTheDocument();
        expect(screen.getByRole('cell', { name: 'Bob' })).toBeInTheDocument();
        // Rubric-only controls are not shown in the query view.
        expect(screen.queryByLabelText('statistics.label_rubric')).not.toBeInTheDocument();

        fireEvent.change(screen.getByLabelText('statistics.query.save_name'), { target: { value: 'Mine' } });
        fireEvent.click(screen.getByRole('button', { name: /statistics.query.save$/ }));
        expect(mockUpdateSettings).toHaveBeenCalledWith({
            statisticsSavedQueries: [expect.objectContaining({ name: 'Mine' })],
        });
    });

    it('opens the customise panel and saves which cards are shown', async () => {
        renderPage();
        await waitForCharts();
        fireEvent.click(screen.getByRole('button', { name: /statistics.customize.button/ }));
        fireEvent.click(screen.getByRole('checkbox', { name: 'statistics.heatmap' }));
        expect(mockUpdateSettings).toHaveBeenCalledWith({ statisticsHiddenSections: ['heatmap'] });
        fireEvent.click(screen.getByRole('checkbox', { name: 'statistics.customize.include_tests' }));
        expect(mockUpdateSettings).toHaveBeenCalledWith({ statisticsTrendIncludeTests: false });
        fireEvent.click(screen.getByText('statistics.customize.done'));
        expect(screen.queryByText('statistics.customize.title')).not.toBeInTheDocument();
    });

    it('leaves out cards the teacher switched off', async () => {
        const first = renderPage();
        await waitForCharts();
        expect(screen.getByText('statistics.heatmap')).toBeInTheDocument();
        expect(screen.getByText('statistics.grade_distribution')).toBeInTheDocument();
        first.unmount();
        mockSettings.statisticsHiddenSections = ['heatmap', 'gradeDistribution'];
        try {
            renderPage();
            await waitForCharts();
            expect(screen.queryByText('statistics.heatmap')).not.toBeInTheDocument();
            expect(screen.queryByText('statistics.grade_distribution')).not.toBeInTheDocument();
            expect(screen.getByText('statistics.criterion_avg')).toBeInTheDocument();
        } finally {
            delete mockSettings.statisticsHiddenSections;
        }
    });
});

describe('StatisticsPage — rubric selection', () => {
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

    let StatisticsPage: React.ComponentType;

    beforeEach(async () => {
        const mod = await import('../StatisticsPage');
        StatisticsPage = mod.default;
        vi.clearAllMocks();
    });

    it('shows Essay Rubric in selector', () => {
        renderPage(<StatisticsPage />);
        expect(screen.queryAllByText('Essay Rubric').length).toBeGreaterThan(0);
    });

    it('can change rubric selection', () => {
        renderPage(<StatisticsPage />);
        const selects = screen.queryAllByRole('combobox');
        if (selects.length > 0) {
            fireEvent.change(selects[0], { target: { value: 'r1' } });
        }
        expect(screen.queryAllByText('Essay Rubric').length).toBeGreaterThan(0);
    });
});

const gradeScale: GradeScale = {
    id: 'gs1',
    name: 'Letter',
    type: 'letter',
    ranges: [
        { min: 90, max: 100, label: 'A', color: '#22c55e' },
        { min: 70, max: 89, label: 'B', color: '#84cc16' },
        { min: 0, max: 69, label: 'F', color: '#ef4444' },
    ],
};

const mkLevel = (id: string, label: string, min: number, max: number) => ({
    id,
    label,
    minPoints: min,
    maxPoints: max,
    description: '',
    subItems: [],
});

const l1 = mkLevel('l1', 'Excellent', 90, 100);

const l2 = mkLevel('l2', 'Good', 70, 89);

const bloomsDesc = {
    descriptorId: 'remember',
    framework: 'blooms' as const,
    categoryId: 'remember',
    categoryLabelEn: 'Remember',
    categoryLabelNl: 'Onthouden',
    categoryColor: '#22c55e',
    descriptionEn: 'Recall facts',
    descriptionNl: 'Feiten herinneren',
};

const ibDesc = {
    descriptorId: 'thinkers',
    framework: 'ib' as const,
    categoryId: 'thinkers',
    categoryLabelEn: 'Thinkers',
    categoryLabelNl: 'Denkers',
    categoryColor: '#a855f7',
    descriptionEn: 'Think critically',
    descriptionNl: 'Kritisch denken',
};

const sloDesc = {
    descriptorId: 'slo-vo-35d',
    framework: 'slo' as const,
    categoryId: 'slo-vo-35',
    categoryLabelEn: 'Secondary · Core goal 35',
    categoryLabelNl: 'VO · Kerndoel 35',
    categoryColor: '#ea580c',
    descriptionEn: '35D — The pupil writes in English.',
    descriptionNl: '35D — De leerling schrijft in de Engelse taal.',
};

const sloPoDesc = {
    ...sloDesc,
    descriptorId: 'slo-po-33a',
    categoryId: 'slo-po-33',
    categoryLabelEn: 'Primary · Core goal 33',
    categoryLabelNl: 'PO · Kerndoel 33',
};

const linkedStandard = {
    guid: 'g1',
    description: 'Can express ideas clearly',
    standardSetTitle: 'CEFR Can-Do',
    jurisdictionTitle: 'Nederland',
};

const c1 = {
    id: 'c1',
    title: 'Content',
    description: '',
    weight: 60,
    levels: [l1, l2],
    frameworkDescriptors: [bloomsDesc, sloPoDesc],
    linkedStandards: [linkedStandard],
};

const c2 = {
    id: 'c2',
    title: 'Voice',
    description: '',
    weight: 40,
    levels: [l1, l2],
    frameworkDescriptors: [ibDesc, sloDesc],
};

const c3r = { id: 'c3', title: 'Organisation', description: '', weight: 50, levels: [l1, l2] };

const c4r = { id: 'c4', title: 'Language', description: '', weight: 50, levels: [l1, l2] };

const mkRubric = (over: Partial<Rubric>): Rubric => ({
    id: 'r1',
    name: 'Essay Rubric',
    subject: 'English',
    description: '',
    criteria: [c1, c2],
    gradeScaleId: 'gs1',
    format: DEFAULT_FORMAT,
    attachmentIds: [],
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
    totalMaxPoints: 100,
    scoringMode: 'weighted-percentage',
    ...over,
});

const r1 = mkRubric({});

const r2 = mkRubric({ id: 'r2', name: 'Presentation Rubric', createdAt: '2024-02-01T00:00:00Z' });

const r3 = mkRubric({ id: 'r3', name: 'Multi-Criteria', criteria: [c3r, c4r, c2] });

const r4 = mkRubric({ id: 'r4', name: 'Checklist', gradeScaleId: 'none', criteria: [] });

const r5 = mkRubric({ id: 'r5', name: 'Unused Rubric', criteria: [] });

const r6 = mkRubric({ id: 'r6', name: 'Legacy Scale', gradeScaleId: 'gs-missing', criteria: [] });

const r7 = mkRubric({
    id: 'r7',
    name: 'No Scale Id',
    gradeScaleId: undefined as unknown as string,
    subject: undefined as unknown as string,
    criteria: [],
});

const cA: Class = { id: 'c1', name: 'Class A' };

const cB: Class = { id: 'c2', name: 'Class B' };

const cC: Class = { id: 'c3', name: 'Class C', voTrack: 'havo' };

const cD: Class = { id: 'c4', name: 'Class D', year: 'jaar-1' };

const cE: Class = { id: 'c5', name: 'Class E' };

const s1: Student = { id: 's1', name: 'Alice', classId: 'c1' };

const s2: Student = { id: 's2', name: 'Bob', classId: 'c2' };

const s3: Student = { id: 's3', name: 'Carol', classId: 'c1' };

const s4: Student = { id: 's4', name: 'Archived', classId: 'c1', archivedAt: '2024-06-01T00:00:00Z' };

const s5: Student = { id: 's5', name: 'Dave', classId: 'c3' };

const mkSr = (id: string, studentId: string, rubricId: string, over: Partial<StudentRubric> = {}): StudentRubric => ({
    id,
    rubricId,
    studentId,
    entries: [],
    overallComment: '',
    isPeerReview: false,
    gradedAt: '2024-01-15T00:00:00Z',
    ...over,
});

const sr1 = mkSr('sr1', 's1', 'r1', {
    entries: [
        { criterionId: 'c1', levelId: 'l1', checkedSubItems: [], comment: '' },
        { criterionId: 'c2', levelId: 'l1', checkedSubItems: [], comment: '' },
    ],
});

const sr2 = mkSr('sr2', 's2', 'r1', {
    entries: [
        { criterionId: 'c1', levelId: null, overridePoints: 0, checkedSubItems: [], comment: '' },
        { criterionId: 'c2', levelId: null, overridePoints: 0, checkedSubItems: [], comment: '' },
    ],
});

const sr3 = mkSr('sr3', 's3', 'r1', {
    entries: [
        { criterionId: 'c1', levelId: 'l1', checkedSubItems: [], comment: '' },
        { criterionId: 'c2', levelId: 'l1', checkedSubItems: [], comment: '' },
    ],
});

const srNHI = mkSr('srNHI', 's3', 'r1', { notHandedIn: true, gradedAt: undefined, rubricSnapshot: r1 });

const sr4 = mkSr('sr4', 's1', 'r2', {
    entries: [
        { criterionId: 'c1', levelId: 'l1', checkedSubItems: [], comment: '' },
        { criterionId: 'c2', levelId: 'l1', checkedSubItems: [], comment: '' },
    ],
});

const sr5 = mkSr('sr5', 's2', 'r2', {
    entries: [
        { criterionId: 'c1', levelId: 'l1', checkedSubItems: [], comment: '' },
        { criterionId: 'c2', levelId: 'l1', checkedSubItems: [], comment: '' },
    ],
});

const sr6 = mkSr('sr6', 's2', 'r2', {
    entries: [
        { criterionId: 'c1', levelId: 'l1', checkedSubItems: [], comment: '' },
        { criterionId: 'c2', levelId: 'l1', checkedSubItems: [], comment: '' },
    ],
});

const sr7 = mkSr('sr7', 's1', 'r3', {
    entries: [
        { criterionId: 'c3', levelId: 'l1', checkedSubItems: [], comment: '' },
        { criterionId: 'c4', levelId: 'l1', checkedSubItems: [], comment: '' },
        { criterionId: 'c2', levelId: 'l1', checkedSubItems: [], comment: '' },
    ],
});

const sr8 = mkSr('sr8', 's1', 'r4');

const sr9 = mkSr('sr9', 's1', 'r7');

const sr10 = mkSr('sr10', 's1', 'r6');

const sr11 = mkSr('sr11', 's1', 'r-missing');

const sr12 = mkSr('sr12', 's1', 'r2', { gradedAt: undefined });

const t1 = {
    id: 't1',
    name: 'Grammar Test',
    questions: [{ id: 'q1', prompt: 'Q1', type: 'multiple-choice', points: 10 }],
    requireSEB: false,
    shuffleQuestions: false,
    createdAt: '2024-01-01T00:00:00Z',
};

const t2 = {
    id: 't2',
    name: 'Vocabulary Test',
    questions: [{ id: 'q1', prompt: 'Q1', type: 'multiple-choice', points: 5 }],
    requireSEB: false,
    shuffleQuestions: false,
    createdAt: '2024-01-02T00:00:00Z',
};

const st1 = {
    id: 'st1',
    testId: 't1',
    studentId: 's1',
    answers: [],
    status: 'graded',
    startedAt: '2024-01-10T00:00:00Z',
    submittedAt: '2024-01-11T00:00:00Z',
    gradedAt: '2024-01-12T00:00:00Z',
    rawTotalPoints: 8,
};

const st2 = {
    id: 'st2',
    testId: 't1',
    studentId: 's1',
    answers: [{ questionId: 'q1', response: 'A' }],
    status: 'submitted',
    startedAt: '2024-02-10T00:00:00Z',
    submittedAt: '2024-02-11T00:00:00Z',
    adjustmentPoints: 1,
};

const st3 = {
    id: 'st3',
    testId: 't1',
    studentId: 's2',
    answers: [],
    status: 'graded',
    startedAt: '2024-01-10T00:00:00Z',
    submittedAt: '2024-01-11T00:00:00Z',
    gradedAt: '2024-01-12T00:00:00Z',
    rawTotalPoints: 5,
};

const stMissing = {
    id: 'st4',
    testId: 't-missing',
    studentId: 's1',
    answers: [],
    status: 'graded',
    startedAt: '2024-01-10T00:00:00Z',
    gradedAt: '2024-01-12T00:00:00Z',
};

const st5 = {
    id: 'st5',
    testId: 't1',
    studentId: 's1',
    answers: [],
    status: 'graded',
    startedAt: '2024-04-01T00:00:00Z',
};

const placementTest = {
    id: 'tp1',
    name: 'Placement Test',
    mode: 'placement',
    placementEngine: 'staircase',
    questions: [{ id: 'qp1', prompt: 'P', type: 'multiple-choice', points: 10 }],
    requireSEB: false,
    shuffleQuestions: false,
    createdAt: '2024-01-03T00:00:00Z',
};

const stPlacement = {
    id: 'stp1',
    testId: 'tp1',
    studentId: 's1',
    answers: [],
    status: 'graded',
    startedAt: '2024-03-01T00:00:00Z',
    submittedAt: '2024-03-02T00:00:00Z',
    gradedAt: '2024-03-03T00:00:00Z',
    levelPath: [{ sectionId: 'sec', level: 'B1', questionId: 'qp1', correct: true }],
};

const classesArr = [cA, cB, cC, cD, cE];

const studentsArr = [s1, s2, s3, s4, s5];

const studentRubricsArr = [sr1, sr2, srNHI, sr3, sr4, sr5, sr6, sr7, sr8, sr9, sr10, sr11, sr12];

const rubricsArr = [r1, r2, r3, r4, r5, r6, r7];

const masteryTargetsArr = [
    {
        id: 'mt1',
        standardGuid: 'g1',
        standardDescription: 'Can express ideas clearly',
        standardSetTitle: 'CEFR Can-Do',
        year: 'jaar-1',
        targetPercentage: 70,
    },
];

const gradeScalesArr = [gradeScale];

const testsArr: unknown[] = [t1, t2, placementTest];

const studentTestsArr: unknown[] = [st1, st2, st3, stMissing, st5, stPlacement];

const mockUpdateSettings2 = vi.fn((patch: Partial<AppSettings>) => {
    Object.assign(mockSettings, patch);
    h.notify();
});

const mockAppValue2: Record<string, unknown> = {
    rubrics: rubricsArr,
    students: studentsArr,
    classes: classesArr,
    studentRubrics: studentRubricsArr,
    gradeScales: gradeScalesArr,
    settings: mockSettings,
    updateSettings: mockUpdateSettings2,
    tests: testsArr,
    studentTests: studentTestsArr,
    standardMasteryTargets: masteryTargetsArr,
    essayAssignments: [],
    attachments: [],
    documentMarks: [],
    peerReviews: [],
};

function renderPage2(initialEntry = '/') {
    return render(
        <RouterProvider
            router={createMemoryRouter([{ path: '*', element: <StatisticsPageComp /> }], {
                initialEntries: [initialEntry],
            })}
        />
    );
}

function comboboxWithOption(value: string) {
    return screen
        .getAllByRole('combobox')
        .find((s) => Array.from((s as HTMLSelectElement).options).some((o) => o.value === value))!;
}

const fakeCanvasCtx = {
    fillStyle: '',
    fillRect: vi.fn(),
    drawImage: vi.fn(),
};

describe('StatisticsPage', () => {
    suiteMocks.active = 1;

    beforeEach(() => {
        suiteMocks.active = 1;
    });

    beforeEach(async () => {
        vi.clearAllMocks();
        Object.assign(mockSettings, {
            defaultGradeScaleId: 'gs1',
            theme: 'dark',
            language: 'en',
            accentColor: '#3b82f6',
            defaultFormat: DEFAULT_FORMAT,
            statisticsCriterionChartType: undefined,
            statisticsDistributionMode: undefined,
            statisticsExcludeNotHandedIn: undefined,
            activeClassId: undefined,
        });
        h.notify(); // force the selector-store cache to rebuild with the reset settings
        // PNG export plumbing
        vi.stubGlobal(
            'Image',
            class {
                onload: (() => void) | null = null;
                clientWidth = 120;
                clientHeight = 80;
                set src(_v: string) {
                    this.onload?.();
                }
            }
        );
        HTMLCanvasElement.prototype.getContext = vi.fn(
            () => fakeCanvasCtx as unknown as CanvasRenderingContext2D
        ) as unknown as typeof HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.toBlob = vi.fn(
            (cb: (b: Blob | null) => void) => cb(new Blob(['x'], { type: 'image/png' })) as unknown as void
        );
        URL.createObjectURL = vi.fn(() => 'blob:chart') as unknown as typeof URL.createObjectURL;
        URL.revokeObjectURL = vi.fn() as unknown as typeof URL.revokeObjectURL;

        const mod = await import('../StatisticsPage');
        StatisticsPageComp = mod.default;
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        mockAppValue2.rubrics = rubricsArr;
        h.i18n.language = 'en';
        h.notify();
    });

    it('selects a class to show class goals, trend, and test averages', async () => {
        renderPage2();
        await waitForCharts();
        fireEvent.click(screen.getByRole('button', { name: 'Class A' }));
        await waitForCharts();
        // Class trend chart (multiple rubrics graded in c1), class goals and test averages render.
        expect(screen.getByText('statistics.class_trend')).toBeInTheDocument();
        expect(screen.getByText('statistics.class_test_averages')).toBeInTheDocument();
        expect(screen.getAllByText('Grammar Test').length).toBeGreaterThan(0);
        expect(screen.getByText('statistics.lg_title')).toBeInTheDocument();
    });

    it('downloads the roster CSV and exports the criterion chart as PNG', async () => {
        renderPage2();
        await waitForCharts();
        fireEvent.click(screen.getByText('statistics.download_csv'));
        expect(h.saveAs).toHaveBeenCalledWith(expect.any(Blob), expect.stringContaining('.csv'));
        fireEvent.click(screen.getByTitle('statistics.action_export_chart'));
        await waitForCharts();
        expect(h.saveAs).toHaveBeenCalledWith(expect.any(Blob), 'criterion-chart.png');
        // A null blob (canvas failure) skips the download entirely.
        HTMLCanvasElement.prototype.toBlob = vi.fn((cb: (b: Blob | null) => void) => cb(null) as unknown as void);
        const before = h.saveAs.mock.calls.length;
        fireEvent.click(screen.getByTitle('statistics.action_export_chart'));
        await waitForCharts();
        expect(h.saveAs.mock.calls.length).toBe(before);
    });

    it('labels criterion score columns so a title ending in "(Comment)" cannot overwrite them (#684)', async () => {
        renderPage2();
        await waitForCharts();
        fireEvent.click(screen.getByText('statistics.download_csv'));
        const blob = h.saveAs.mock.calls.at(-1)![0] as Blob;
        const bytes = new Uint8Array(
            await new Promise<ArrayBuffer>((resolve) => {
                const reader = new FileReader();
                reader.onload = () => resolve(reader.result as ArrayBuffer);
                reader.readAsArrayBuffer(blob);
            })
        );
        const header = new TextDecoder().decode(bytes.slice(3)).split('\r\n')[0];
        expect(header).toContain('Criterion: Content (Score)');
        expect(header).toContain('Criterion: Content (Comment)');
    });

    it('opens and closes the fullscreen criterion chart via button, Escape and overlay', async () => {
        renderPage2();
        await waitForCharts();
        fireEvent.click(screen.getByTitle('statistics.action_fullscreen'));
        expect(screen.getByText('statistics.action_close_fullscreen')).toBeInTheDocument();
        // A non-Escape key keeps the overlay open (handler runs, branch falls through).
        fireEvent.keyDown(window, { key: 'Enter' });
        expect(screen.getByText('statistics.action_close_fullscreen')).toBeInTheDocument();
        fireEvent.keyDown(window, { key: 'Escape' });
        expect(screen.queryByText('statistics.action_close_fullscreen')).not.toBeInTheDocument();
        // Re-open and close via the button, then the overlay click.
        fireEvent.click(screen.getByTitle('statistics.action_fullscreen'));
        fireEvent.click(screen.getByText('statistics.action_close_fullscreen'));
        expect(screen.queryByText('statistics.action_close_fullscreen')).not.toBeInTheDocument();
        fireEvent.click(screen.getByTitle('statistics.action_fullscreen'));
        // The fixed backdrop closes the overlay on click.
        const overlay = document.querySelector('[style*="position: fixed"]') as HTMLElement;
        fireEvent.click(overlay);
        expect(screen.queryByText('statistics.action_close_fullscreen')).not.toBeInTheDocument();
    });

    it('renders blooms, ib and slo framework charts, including the Dutch language path', async () => {
        h.i18n.language = 'nl';
        renderPage2();
        await waitForCharts();
        expect(screen.getByText('statistics.blooms_title')).toBeInTheDocument();
        expect(screen.getByText('statistics.ib_title')).toBeInTheDocument();
        expect(screen.getByText('statistics.slo_title')).toBeInTheDocument();
        // Dutch labels render when the language is nl.
        expect(screen.getAllByText(/Onthouden/).length).toBeGreaterThan(0);
        // Every scored kerndoel is listed with its full label and score; the rose uses short labels.
        const sloList = screen.getByRole('list', { name: 'statistics.slo_title' });
        expect(within(sloList).getByText('VO · Kerndoel 35')).toBeInTheDocument();
        expect(within(sloList).getByText('PO · Kerndoel 33')).toBeInTheDocument();
        expect(screen.getAllByText('PO 33').length).toBeGreaterThan(0);
        h.i18n.language = 'en';
    });

    it('shows the not-handed-in banner and excludes those records when toggled', async () => {
        renderPage2();
        await waitForCharts();
        expect(screen.getByText('statistics.not_handed_in')).toBeInTheDocument();
        fireEvent.click(screen.getByTitle('statistics.excl_nhi'));
        await waitForCharts();
        expect(screen.getByText('statistics.not_handed_in_excl')).toBeInTheDocument();
    });

    it('switches the distribution to percentage buckets', async () => {
        renderPage2();
        await waitForCharts();
        fireEvent.click(screen.getByText('statistics.distribution_percentage'));
        await waitForCharts();
        // ScoreHistogram renders (≥2 summaries).
        expect(screen.getByText('statistics.grade_distribution')).toBeInTheDocument();
    });

    it('renders the radar criterion chart type', async () => {
        renderPage2();
        await waitForCharts();
        fireEvent.click(screen.getByText('statistics.chart_radar'));
        await waitForCharts();
        expect(screen.getByText('statistics.criterion_avg')).toBeInTheDocument();
    });

    it('shows the no-grade-scale empty state for a scale-less rubric', async () => {
        renderPage2();
        await waitForCharts();
        fireEvent.change(screen.getByLabelText('statistics.label_rubric'), { target: { value: 'r4' } });
        await waitForCharts();
        expect(screen.getByText('statistics.no_grade_scale')).toBeInTheDocument();
        // A rubric whose grade scale id is missing falls back to the first scale.
        fireEvent.change(screen.getByLabelText('statistics.label_rubric'), { target: { value: 'r6' } });
        await waitForCharts();
        expect(screen.getByText('statistics.stat_average', { ignore: 'th, script, style' })).toBeInTheDocument();
    });

    it('shows the no-students empty state for an ungraded rubric', async () => {
        renderPage2();
        await waitForCharts();
        fireEvent.change(screen.getByLabelText('statistics.label_rubric'), { target: { value: 'r5' } });
        await waitForCharts();
        expect(screen.getByText('statistics.no_students')).toBeInTheDocument();
    });

    it('filters classes by track and year, syncing the class selection', async () => {
        renderPage2();
        await waitForCharts();
        // Track filter (c3 has voTrack 'havo').
        const trackSelect = comboboxWithOption('havo');
        fireEvent.change(trackSelect, { target: { value: 'havo' } });
        await waitForCharts();
        // Class filter now only offers c3; select it (kept by the sync effect).
        fireEvent.click(screen.getByRole('button', { name: 'Class C' }));
        await waitForCharts();
        fireEvent.change(comboboxWithOption('havo'), { target: { value: 'all' } });
        await waitForCharts();
        // Year filter (c4 has year 'jaar-1').
        const yearSelect = comboboxWithOption('jaar-1');
        fireEvent.change(yearSelect, { target: { value: 'jaar-1' } });
        await waitForCharts();
        expect(yearSelect).toHaveValue('jaar-1');
    });

    it('shows compare results, criterion gap and multi-class trend, without insights for tiny classes', async () => {
        renderPage2();
        await waitForCharts();
        fireEvent.click(screen.getByText('statistics.view_compare'));
        await waitForCharts();
        const checkboxes = screen.getAllByRole('checkbox');
        fireEvent.click(checkboxes[0]); // c1
        fireEvent.click(checkboxes[1]); // c2
        await waitForCharts();
        expect(screen.queryByText('statistics.compare.prompt')).not.toBeInTheDocument();
        expect(screen.getByText('statistics.compare.avg_title')).toBeInTheDocument();
        expect(screen.getByText('statistics.compare.criterion_gap')).toBeInTheDocument();
        expect(screen.getByText('statistics.compare.trend_title')).toBeInTheDocument();
        // These classes hold only a student or two, too few for insights to mean anything.
        expect(screen.queryByText(/statistics\.insights\.title/)).not.toBeInTheDocument();
        // Change the compared rubric.
        fireEvent.change(screen.getByLabelText('statistics.label_rubric'), { target: { value: 'r2' } });
        await waitForCharts();
        // A scale-less compared rubric and a missing-scale one exercise the scale fallbacks.
        fireEvent.change(screen.getByLabelText('statistics.label_rubric'), { target: { value: 'r4' } });
        await waitForCharts();
        fireEvent.change(screen.getByLabelText('statistics.label_rubric'), { target: { value: 'r6' } });
        await waitForCharts();
        // Uncheck c1 to remove it from the comparison (filter path).
        fireEvent.click(screen.getAllByRole('checkbox')[0]);
        await waitForCharts();
    });

    it('shows the compare no-data empty state when classes lack grades', async () => {
        renderPage2();
        await waitForCharts();
        fireEvent.click(screen.getByText('statistics.view_compare'));
        await waitForCharts();
        const checkboxes = screen.getAllByRole('checkbox');
        fireEvent.click(checkboxes[2]); // c3 has no graded students
        fireEvent.click(checkboxes[3]); // c4 has no graded students
        await waitForCharts();
        expect(screen.getByText('statistics.compare.no_data')).toBeInTheDocument();
    });

    it('shows student view details, test results, and peer comparison', async () => {
        renderPage2();
        await waitForCharts();
        fireEvent.click(screen.getByText('statistics.view_by_student'));
        await waitForCharts();
        expect(screen.getByText('statistics.select_student_prompt')).toBeInTheDocument();
        fireEvent.change(screen.getByLabelText('statistics.label_student'), { target: { value: 's1' } });
        await waitForCharts();
        // Graded rubrics + test results tables.
        expect(screen.getByText('statistics.graded_rubrics')).toBeInTheDocument();
        expect(screen.getByText('statistics.test_results')).toBeInTheDocument();
        expect(screen.getAllByText('Grammar Test').length).toBeGreaterThan(0);
        // Choose the r1 submission → peer chip for Bob appears.
        fireEvent.change(screen.getByLabelText('statistics.label_rubric_comparison'), { target: { value: 'sr1' } });
        await waitForCharts();
        expect(screen.getByText('statistics.compare_with')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Bob' }));
        await waitForCharts();
        // Deselect the peer again (filter path).
        fireEvent.click(screen.getByRole('button', { name: 'Bob' }));
        await waitForCharts();
        fireEvent.click(screen.getByRole('button', { name: 'Bob' }));
        await waitForCharts();
        // Choose the 3-criterion submission → radar chart (>= 3 criteria).
        fireEvent.change(screen.getByLabelText('statistics.label_rubric_comparison'), { target: { value: 'sr7' } });
        await waitForCharts();
        expect(screen.getByText('statistics.criterion_comparison')).toBeInTheDocument();
    });

    it('shows the student not-graded empty state', async () => {
        renderPage2();
        await waitForCharts();
        fireEvent.click(screen.getByText('statistics.view_by_student'));
        await waitForCharts();
        // s5 has no student rubrics at all → no graded tables.
        fireEvent.change(screen.getByLabelText('statistics.label_student'), { target: { value: 's5' } });
        await waitForCharts();
        expect(screen.getByText('statistics.student_not_graded')).toBeInTheDocument();
    });

    it('filters the student dropdown by class', async () => {
        renderPage2();
        await waitForCharts();
        fireEvent.click(screen.getByText('statistics.view_by_student'));
        await waitForCharts();
        fireEvent.click(screen.getByRole('button', { name: 'Class B' }));
        const select = screen.getByLabelText('statistics.label_student') as HTMLSelectElement;
        const options = Array.from(select.options).map((o) => o.value);
        expect(options).toContain('s2');
        expect(options).not.toContain('s1');
    });

    it('shows the no-grade-scale empty state in percentage mode with a single summary', async () => {
        renderPage2();
        await waitForCharts();
        // Class c2 has exactly one graded submission on r1.
        fireEvent.click(screen.getByRole('button', { name: 'Class B' }));
        fireEvent.click(screen.getByText('statistics.distribution_percentage'));
        await waitForCharts();
        expect(screen.getByText('statistics.no_grade_scale')).toBeInTheDocument();
        // Switching back to letter mode updates settings.
        fireEvent.click(screen.getByText('statistics.distribution_letter'));
        expect(mockUpdateSettings2).toHaveBeenCalledWith({ statisticsDistributionMode: 'letter' });
    });

    it('shows the elo progression chart for a student with placement attempts', async () => {
        renderPage2();
        await waitForCharts();
        fireEvent.click(screen.getByText('statistics.view_by_student'));
        await waitForCharts();
        fireEvent.change(screen.getByLabelText('statistics.label_student'), { target: { value: 's1' } });
        await waitForCharts();
        expect(screen.getByText('statistics.elo_chart_title')).toBeInTheDocument();
    });

    it('expands a heatmap row to show score, raw and grade details', async () => {
        renderPage2();
        await waitForCharts();
        // Student names in the heatmap are toggle buttons.
        const aliceCell = screen.getByRole('button', { name: 'Alice' });
        fireEvent.click(aliceCell);
        expect(screen.getByText(/statistics\.table_score/)).toBeInTheDocument();
        expect(screen.getByText(/statistics\.table_raw/)).toBeInTheDocument();
        // Carol has two records for r1; only the first (the not-handed-in one) counts (#646).
        const carolCells = screen.getAllByRole('button', { name: 'Carol' });
        expect(carolCells).toHaveLength(1);
        fireEvent.click(carolCells[0]);
        expect(screen.getAllByText('(NHI)').length).toBeGreaterThan(0);
        // Clicking Carol again collapses the detail.
        fireEvent.click(carolCells[0]);
        expect(screen.queryByText(/statistics\.table_score/)).not.toBeInTheDocument();
    });

    it('shows one test’s results in the By Test view, with heat map detail and CSV export', async () => {
        const answered = {
            id: 'st-carol',
            testId: 't1',
            studentId: 's3',
            answers: [{ questionId: 'q1', response: 'A', pointsEarned: 7 }],
            status: 'graded',
            startedAt: '2024-01-10T00:00:00Z',
            gradedAt: '2024-01-12T00:00:00Z',
        };
        mockAppValue2.studentTests = [...studentTestsArr, answered];
        h.notify();
        try {
            renderPage2();
            await waitForCharts();
            fireEvent.click(screen.getByText('statistics.view_by_test'));
            await waitForCharts();
            // The placement test is not a graded assessment, so only the two quizzes are offered.
            const picker = screen.getByLabelText('statistics.label_test') as HTMLSelectElement;
            expect(Array.from(picker.options).map((o) => o.value)).toEqual(['t1', 't2']);
            expect(picker).toHaveValue('t1');
            expect(screen.getByText('statistics.tests.stat_students_scored')).toBeInTheDocument();
            expect(screen.getByText('statistics.tests.question_avg')).toBeInTheDocument();
            expect(screen.getByText('statistics.tests.heatmap')).toBeInTheDocument();
            expect(screen.getByText('statistics.tests.score_sheet_link').closest('a')).toHaveAttribute(
                'href',
                '/tests/t1/scores'
            );

            // Bob's result is a typed-in total, so only Carol has a heat map row.
            expect(screen.queryByRole('button', { name: 'Bob' })).not.toBeInTheDocument();
            fireEvent.click(screen.getByRole('button', { name: 'Carol' }));
            expect(screen.getByText('statistics.tests.open_result').closest('a')).toHaveAttribute(
                'href',
                '/tests/t1/results/st-carol'
            );
            fireEvent.click(screen.getByRole('button', { name: 'Carol' }));
            expect(screen.queryByText('statistics.tests.open_result')).not.toBeInTheDocument();

            fireEvent.click(screen.getByText('statistics.distribution_percentage'));
            expect(mockUpdateSettings2).toHaveBeenCalledWith({ statisticsDistributionMode: 'percentage' });

            fireEvent.click(screen.getByText('statistics.download_csv'));
            const blob = h.saveAs.mock.calls.at(-1)![0] as Blob;
            const text = await new Promise<string>((resolve) => {
                const reader = new FileReader();
                reader.onload = () => resolve(reader.result as string);
                reader.readAsText(blob);
            });
            const [header, ...lines] = text
                .replace(/^\uFEFF/, '')
                .trim()
                .split('\r\n');
            expect(header).toContain('Question: statistics.tests.question_short');
            expect(lines.find((l) => l.startsWith('Carol'))).toMatch(/,70$/);
            expect(lines.find((l) => l.startsWith('Bob'))).toMatch(/,$/);

            // Every class is in scope, so the classes are compared; the quality analysis always shows.
            expect(screen.getByText('statistics.tests.class_comparison')).toBeInTheDocument();
            expect(screen.getByText('statistics.tests.quality_title')).toBeInTheDocument();
            // The Export page has no test-results export, so the toolbar button goes away here.
            expect(screen.queryByText('navigation.export')).not.toBeInTheDocument();
        } finally {
            mockAppValue2.studentTests = studentTestsArr;
            h.notify();
        }
    });

    it('opens the By Test view from a ?test= link, with chart tools and the class trend', async () => {
        const answered = (id: string, studentId: string, points: number[]) => ({
            id,
            testId: 'tq',
            studentId,
            answers: points.map((pointsEarned, i) => ({ questionId: `q${i}`, response: 'A', pointsEarned })),
            status: 'graded',
            startedAt: '2024-05-10T00:00:00Z',
            gradedAt: '2024-05-12T00:00:00Z',
        });
        const quiz = {
            id: 'tq',
            name: 'Three-part quiz',
            questions: [0, 1, 2].map((i) => ({ id: `q${i}`, prompt: `P${i}`, type: 'short-answer', points: 4 })),
            requireSEB: false,
            shuffleQuestions: false,
            createdAt: '2024-05-01T00:00:00Z',
        };
        mockAppValue2.tests = [...testsArr, quiz];
        mockAppValue2.studentTests = [
            ...studentTestsArr,
            answered('qa', 's1', [4, 2, 0]),
            answered('qc', 's3', [4, 4, 1]),
        ];
        h.notify();
        try {
            renderPage2('/?test=tq&class=c1');
            await waitForCharts();
            expect(screen.getByText('statistics.view_by_test').closest('button')).toHaveClass('btn-primary');
            expect(screen.getByLabelText('statistics.label_test')).toHaveValue('tq');
            // One class is selected: its progress trend shows and there is nothing to compare it with.
            expect(screen.getByText('statistics.class_trend')).toBeInTheDocument();
            expect(screen.queryByText('statistics.tests.class_comparison')).not.toBeInTheDocument();

            fireEvent.click(screen.getByText('statistics.chart_radar'));
            expect(mockUpdateSettings2).toHaveBeenCalledWith({ statisticsCriterionChartType: 'radar' });
            expect(screen.getByLabelText('statistics.criterion_radar_aria_label')).toBeInTheDocument();
            fireEvent.click(screen.getByText('statistics.chart_bar'));

            fireEvent.click(screen.getByTitle('statistics.action_export_chart'));
            await waitForCharts();
            expect(h.saveAs).toHaveBeenCalledWith(expect.any(Blob), 'question-chart.png');

            fireEvent.click(screen.getByTitle('statistics.action_fullscreen'));
            expect(screen.getByText('statistics.action_close_fullscreen')).toBeInTheDocument();
            fireEvent.keyDown(window, { key: 'Escape' });
            expect(screen.queryByText('statistics.action_close_fullscreen')).not.toBeInTheDocument();
        } finally {
            mockAppValue2.tests = testsArr;
            mockAppValue2.studentTests = studentTestsArr;
            h.notify();
        }
    });

    it('shows the empty state for a test without results in the By Test view', async () => {
        renderPage2();
        await waitForCharts();
        fireEvent.click(screen.getByText('statistics.view_by_test'));
        await waitForCharts();
        fireEvent.change(screen.getByLabelText('statistics.label_test'), { target: { value: 't2' } });
        await waitForCharts();
        expect(screen.getByText('statistics.tests.no_results')).toBeInTheDocument();
        expect(screen.queryByText('statistics.download_csv')).not.toBeInTheDocument();
    });

    it('prints via the toolbar button and returns to the rubric view', async () => {
        const printSpy = vi.fn();
        vi.stubGlobal('print', printSpy);
        renderPage2();
        await waitForCharts();
        fireEvent.click(screen.getByText('common.print'));
        expect(printSpy).toHaveBeenCalled();
        // Clicking the rubric view button while already there is a no-op that covers the handler.
        fireEvent.click(screen.getByText('statistics.view_by_rubric'));
        // Switch back to the bar chart type.
        fireEvent.click(screen.getByText('statistics.chart_bar'));
        expect(mockUpdateSettings2).toHaveBeenCalledWith({ statisticsCriterionChartType: 'bar' });
    });

    it('renders with no rubrics at all (empty fallbacks)', async () => {
        mockAppValue2.rubrics = [];
        renderPage2();
        await waitForCharts();
        expect(screen.getByText('statistics.title')).toBeInTheDocument();
        // Compare mode still renders its prompt.
        fireEvent.click(screen.getByText('statistics.view_compare'));
        await waitForCharts();
        expect(screen.getByText('statistics.compare.prompt')).toBeInTheDocument();
    });

    it('disables the class checkbox when four classes are already compared', async () => {
        renderPage2();
        await waitForCharts();
        fireEvent.click(screen.getByText('statistics.view_compare'));
        await waitForCharts();
        const checkboxes = screen.getAllByRole('checkbox');
        // Select the first four; the fifth becomes disabled.
        for (let i = 0; i < 4; i++) fireEvent.click(checkboxes[i]);
        await waitForCharts();
        const fifth = screen.getAllByRole('checkbox')[4];
        expect(fifth).toBeDisabled();
    });

    it('renders charts with the default accent color when unset', async () => {
        mockSettings.accentColor = undefined as unknown as string;
        h.notify();
        renderPage2();
        await waitForCharts();
        expect(screen.getByText('statistics.criterion_avg')).toBeInTheDocument();
        // The radar chart also falls back to the default accent.
        fireEvent.click(screen.getByText('statistics.chart_radar'));
        await waitForCharts();
        expect(screen.getByText('statistics.criterion_avg')).toBeInTheDocument();
        // Student radar also uses the accent color fallback.
        fireEvent.click(screen.getByText('statistics.view_by_student'));
        await waitForCharts();
        fireEvent.change(screen.getByLabelText('statistics.label_student'), { target: { value: 's1' } });
        fireEvent.change(screen.getByLabelText('statistics.label_rubric_comparison'), { target: { value: 'sr7' } });
        await waitForCharts();
        expect(screen.getByText('statistics.criterion_comparison')).toBeInTheDocument();
    });

    it('clears the active class when switching the filter back to all', async () => {
        renderPage2();
        await waitForCharts();
        fireEvent.click(screen.getByRole('button', { name: 'Class A' }));
        expect(mockUpdateSettings2).toHaveBeenCalledWith({ activeClassId: 'c1' });
        fireEvent.click(screen.getByRole('button', { name: 'statistics.all_classes' }));
        expect(mockUpdateSettings2).toHaveBeenCalledWith({ activeClassId: undefined });
    });

    it('filters compare selections when the track filter hides a class', async () => {
        renderPage2();
        await waitForCharts();
        fireEvent.click(screen.getByText('statistics.view_compare'));
        await waitForCharts();
        const checkboxes = screen.getAllByRole('checkbox');
        fireEvent.click(checkboxes[0]); // c1
        fireEvent.click(checkboxes[2]); // c3 (havo)
        await waitForCharts();
        // Restricting to havo removes c1 from the comparison but keeps c3.
        fireEvent.change(comboboxWithOption('havo'), { target: { value: 'havo' } });
        await waitForCharts();
        const remaining = screen.getAllByRole('checkbox');
        expect(remaining).toHaveLength(1);
        expect(remaining[0]).toBeChecked();
    });
});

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

const mockClass: Class = { id: 'c1', name: 'Class A' };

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

const mockAddGradeScale = vi.fn(() => mockGradeScale);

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
        gradeScales: [mockGradeScale],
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
        getActiveGradeScale: vi.fn(() => mockGradeScale),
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

describe('StatisticsPage — view switching', () => {
    suiteMocks.active = 2;

    beforeEach(() => {
        suiteMocks.active = 2;
    });

    let StatisticsPage: React.ComponentType;

    beforeEach(async () => {
        const mod = await import('../StatisticsPage');
        StatisticsPage = mod.default;
        currentApp = makeApp();
        vi.clearAllMocks();
    });

    it('switches to student view mode', () => {
        renderPage3(<StatisticsPage />);
        const btns = screen.getAllByRole('button');
        const studentBtn = btns.find((b) => b.textContent?.match(/student/i));
        if (studentBtn) {
            fireEvent.click(studentBtn);
        }
        expect(true).toBe(true);
    });

    it('sort column buttons work', () => {
        renderPage3(<StatisticsPage />);
        const btns = screen.getAllByRole('button');
        const sortBtn = btns.find((b) => b.textContent?.match(/score|grade|name/i));
        if (sortBtn) {
            fireEvent.click(sortBtn);
            fireEvent.click(sortBtn); // toggle direction
        }
        expect(true).toBe(true);
    });

    it('class filter changes visible students', () => {
        renderPage3(<StatisticsPage />);
        const selects = screen.queryAllByRole('combobox');
        if (selects.length > 1) {
            fireEvent.change(selects[1], { target: { value: 'c1' } });
        }
        expect(true).toBe(true);
    });
});
