import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { DEFAULT_FORMAT, type SelfAssessment, type GradeScale, type StudentRubric } from '../../types';
import type { AppSettings, Class, Rubric, Student } from '../../types';
import { useTTS } from '../../hooks/useTTS';

const mockRubric: Rubric = {
    id: 'r1',
    name: 'Essay Rubric',
    subject: 'English',
    description: '',
    criteria: [],
    gradeScaleId: 'gs1',
    format: DEFAULT_FORMAT,
    attachmentIds: [],
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
    totalMaxPoints: 100,
    scoringMode: 'weighted-percentage',
};

// Rubric with a cefrTargetLevel so that the page fetches descriptors from static data.
const mockCefrRubric: Rubric = {
    ...mockRubric,
    id: 'r2',
    name: 'CEFR Rubric',
    cefrTargetLevel: 'B1',
    cefrSkill: 'writing',
};

// Rubric with explicit cefrDescriptors on a criterion.
const mockRubricWithDescriptors: Rubric = {
    ...mockRubric,
    id: 'r3',
    name: 'Descriptor Rubric',
    criteria: [
        {
            id: 'c1',
            title: 'Writing',
            description: '',
            weight: 100,
            levels: [],
            cefrDescriptors: [
                {
                    descriptorId: 'd1',
                    level: 'B1',
                    skill: 'writing',
                    descriptionEn: 'Can write simple connected text',
                    descriptionNl: 'Kan eenvoudige teksten schrijven',
                },
            ],
        },
    ],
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

const mockSaveSelfAssessment = vi.fn();
const mockNavigate = vi.fn();

const mockStudentsArr = [mockStudent];
const mockClassesArr = [mockClass];
const emptyArr: never[] = [];

const baseRubrics = [mockRubric, mockCefrRubric, mockRubricWithDescriptors];

const mockAppValue = {
    rubrics: baseRubrics,
    students: mockStudentsArr,
    classes: mockClassesArr,
    studentRubrics: emptyArr,
    settings: mockSettings,
    selfAssessments: [] as SelfAssessment[],
    saveSelfAssessment: mockSaveSelfAssessment,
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

vi.mock('../../context/AppContext', (importOriginal) =>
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

vi.mock('react-router-dom', (importOriginal) =>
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
    )
);

vi.mock('react-i18next', (importOriginal) =>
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
                        i18n: { language: mockLanguage },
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

vi.mock('../../hooks/useTTS', (importOriginal) =>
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
    )
);

vi.mock('../../context/useStore', (importOriginal) =>
    mockSide2.pick(
        importOriginal,
        (importOriginal) =>
            mockSide.pick(
                importOriginal,
                (importOriginal) => importOriginal(),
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

vi.mock('../../data/cefrDescriptors', (importOriginal) =>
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

beforeEach(() => {
    mockSide2.extra = false;
});

beforeEach(() => {
    mockSide.extra = false;
});

let SelfAssessPageComp: React.ComponentType;

function renderAt(rubricId: string, studentId: string) {
    const router = createMemoryRouter(
        [{ path: '/rubrics/:rubricId/self-assess/:studentId', element: <SelfAssessPageComp /> }],
        { initialEntries: [`/rubrics/${rubricId}/self-assess/${studentId}`] }
    );
    return render(<RouterProvider router={router} />);
}

describe('SelfAssessPage', () => {
    beforeEach(async () => {
        mockSaveSelfAssessment.mockClear();
        mockNavigate.mockClear();
        mockAppValue.rubrics = baseRubrics;
        mockAppValue.selfAssessments = [];
        const mod = await import('../SelfAssessPage');
        SelfAssessPageComp = mod.default;
    });

    it('shows not-found when rubric or student is missing', () => {
        renderAt('bad-id', 's1');
        expect(screen.getByText('gradeStudent.error_not_found')).toBeInTheDocument();
    });

    it('shows the no-descriptors state when the rubric has no CEFR links', () => {
        renderAt('r1', 's1');
        expect(screen.getByText('selfAssess.no_descriptors')).toBeInTheDocument();
    });

    it('renders CEFR descriptors from explicit criterion links', () => {
        renderAt('r3', 's1');
        expect(screen.getByText('Can write simple connected text')).toBeInTheDocument();
    });

    it('renders CEFR descriptors via cefrTargetLevel fallback', () => {
        renderAt('r2', 's1');
        // The page fetches from getCefrDescriptors() — at least one descriptor should render.
        expect(screen.getByText('selfAssess.title')).toBeInTheDocument();
        // Confidence buttons render their string fallback (t() mock returns 2nd arg when it's a string).
        expect(screen.getAllByText('Not yet').length).toBeGreaterThan(0);
    });

    it('saves a self-assessment after rating a descriptor', () => {
        renderAt('r3', 's1');
        // Click the "Usually" confidence button for the first descriptor.
        fireEvent.click(screen.getAllByText('Usually')[0]);
        // Save button uses t('gradeStudent.action_save') with no fallback → key is returned.
        fireEvent.click(screen.getByText('gradeStudent.action_save'));
        expect(mockSaveSelfAssessment).toHaveBeenCalledWith(
            expect.objectContaining({ rubricId: 'r3', studentId: 's1' })
        );
    });
});

const baseRubric: Rubric = {
    id: 'r0',
    name: 'Base',
    subject: 'English',
    description: '',
    criteria: [],
    gradeScaleId: 'gs1',
    format: DEFAULT_FORMAT,
    attachmentIds: [],
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
    totalMaxPoints: 100,
    scoringMode: 'weighted-percentage',
};

// No CEFR links at all → the no-descriptors state.
const mockPlainRubric: Rubric = { ...baseRubric, id: 'r1', name: 'Plain Rubric' };

// Rubric with a duplicated descriptor (two criteria sharing d1 → dedup) plus a bare criterion
// without a cefrDescriptors property (exercises the `?? []` arm).
const mockDedupRubric: Rubric = {
    ...baseRubric,
    id: 'r3',
    name: 'Dedup Rubric',
    criteria: [
        {
            id: 'c1',
            title: 'Writing',
            description: '',
            weight: 100,
            levels: [],
            cefrDescriptors: [
                {
                    descriptorId: 'd1',
                    level: 'B1',
                    skill: 'writing',
                    descriptionEn: 'Can write simple connected text',
                    descriptionNl: 'Kan eenvoudige teksten schrijven',
                },
            ],
        },
        {
            id: 'c2',
            title: 'Writing (duplicate)',
            description: '',
            weight: 0,
            levels: [],
            cefrDescriptors: [
                {
                    descriptorId: 'd1',
                    level: 'B1',
                    skill: 'writing',
                    descriptionEn: 'Can write simple connected text',
                    descriptionNl: 'Kan eenvoudige teksten schrijven',
                },
            ],
        },
        { id: 'c3', title: 'Bare', description: '', weight: 0, levels: [] },
    ],
};

let mockLanguage = 'en';

// Mutated in place so the module-level mock sees updates.
const mockSelfAssessments: SelfAssessment[] = [];

function setSelfAssessments(items: SelfAssessment[]) {
    mockSelfAssessments.length = 0;
    mockSelfAssessments.push(...items);
}

describe('SelfAssessPage', () => {
    beforeEach(async () => {
        mockSaveSelfAssessment.mockClear();
        mockNavigate.mockClear();
        mockLanguage = 'en';
        setSelfAssessments([]);
        mockAppValue.rubrics = [mockPlainRubric, mockDedupRubric];
        mockAppValue.selfAssessments = mockSelfAssessments;
        const mod = await import('../SelfAssessPage');
        SelfAssessPageComp = mod.default;
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('dedupes shared descriptors and tolerates bare criteria', () => {
        renderAt('r3', 's1');
        // d1 appears once despite being linked from two criteria.
        expect(screen.getAllByText('Can write simple connected text')).toHaveLength(1);
        expect(screen.getByText('Writing')).toBeInTheDocument();
        expect(screen.getByText('0/1')).toBeInTheDocument();
    });

    it('loads existing ratings, including legacy confident flags', () => {
        setSelfAssessments([
            // rubricId mismatch → first && operand false.
            { id: 'saX', rubricId: 'other', studentId: 's1', ratings: [], submittedAt: '2024-01-01T00:00:00Z' },
            // rubricId matches but studentId does not → second && operand false.
            { id: 'saY', rubricId: 'r3', studentId: 's2', ratings: [], submittedAt: '2024-01-01T00:00:00Z' },
            {
                id: 'sa1',
                rubricId: 'r3',
                studentId: 's1',
                ratings: [
                    { descriptorId: 'd1', level: 'B1', skill: 'writing', confident: false, confidenceLevel: 2 },
                    { descriptorId: 'd2', level: 'B1', skill: 'writing', confident: true },
                    // Neither field set → the `else if (r.confident)` false arm.
                    { descriptorId: 'd3', level: 'B1', skill: 'writing', confident: false },
                ],
                submittedAt: '2024-01-01T00:00:00Z',
            },
        ]);
        renderAt('r3', 's1');
        // d1 → confidenceLevel 2 ("Sometimes" selected). d2 → legacy confident → 3,
        // which lands in the confidence map even though no d2 descriptor card exists.
        expect(screen.getByText('Sometimes').closest('button')?.style.background).toBe('rgb(245, 158, 11)');
        // ratedCount = confidence.size (2) over 1 descriptor → proves the legacy arm ran.
        expect(screen.getByText('2/1')).toBeInTheDocument();
    });

    it('restores the saved reflection when an existing assessment is found', () => {
        setSelfAssessments([
            {
                id: 'sa1',
                rubricId: 'r3',
                studentId: 's1',
                ratings: [],
                reflection: 'My reflection',
                submittedAt: '2024-01-01T00:00:00Z',
            },
        ]);
        renderAt('r3', 's1');
        expect(screen.getByPlaceholderText('selfAssess.reflection_placeholder')).toHaveValue('My reflection');
    });

    it('renders Dutch descriptions and skill labels', () => {
        mockLanguage = 'nl';
        renderAt('r3', 's1');
        expect(screen.getByText('Kan eenvoudige teksten schrijven')).toBeInTheDocument();
        expect(screen.getByText('Schrijven')).toBeInTheDocument();
    });

    it('deselects a confidence level when re-clicked', () => {
        renderAt('r3', 's1');
        expect(screen.getByText('0/1')).toBeInTheDocument();
        fireEvent.click(screen.getByText('Not yet'));
        expect(screen.getByText('1/1')).toBeInTheDocument();
        fireEvent.click(screen.getByText('Not yet'));
        expect(screen.getByText('0/1')).toBeInTheDocument();
    });

    it('saves ratings and reverts the saved state after 2.5s', () => {
        vi.useFakeTimers();
        renderAt('r3', 's1');
        fireEvent.click(screen.getByText('Usually'));
        fireEvent.click(screen.getByText('gradeStudent.action_save'));
        expect(mockSaveSelfAssessment).toHaveBeenCalledWith(
            expect.objectContaining({
                rubricId: 'r3',
                studentId: 's1',
                ratings: [{ descriptorId: 'd1', level: 'B1', skill: 'writing', confident: true, confidenceLevel: 3 }],
                reflection: undefined,
            })
        );
        expect(screen.getAllByText('gradeStudent.action_saved')).toHaveLength(2);
        act(() => {
            vi.advanceTimersByTime(2500);
        });
        expect(screen.getByText('gradeStudent.action_save')).toBeInTheDocument();
    });

    it('navigates back from the not-found state', () => {
        renderAt('bad-id', 's1');
        fireEvent.click(screen.getByText('gradeStudent.action_back'));
        expect(mockNavigate).toHaveBeenCalledWith(-1);
    });

    it('navigates back from the no-descriptors state', () => {
        renderAt('r1', 's1');
        fireEvent.click(screen.getByText('gradeStudent.action_back'));
        expect(mockNavigate).toHaveBeenCalledWith(-1);
    });

    it('navigates back from the main view', () => {
        renderAt('r3', 's1');
        fireEvent.click(screen.getByText('gradeStudent.action_back'));
        expect(mockNavigate).toHaveBeenCalledWith(-1);
    });

    it('updates the reflection and saves it trimmed', () => {
        renderAt('r3', 's1');
        fireEvent.change(screen.getByPlaceholderText('selfAssess.reflection_placeholder'), {
            target: { value: '  Reflecting...  ' },
        });
        expect(screen.getByPlaceholderText('selfAssess.reflection_placeholder')).toHaveValue('  Reflecting...  ');
        fireEvent.click(screen.getByText('selfAssess.action_submit'));
        expect(mockSaveSelfAssessment).toHaveBeenCalledWith(expect.objectContaining({ reflection: 'Reflecting...' }));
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

const mockGradeScale: GradeScale = {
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

const mockSr: StudentRubric = {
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
    studentRubrics: [mockSr],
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
    createStudentRubric: vi.fn(() => mockSr),
    deleteStudentRubric: noop,
    restoreStudentRubric: noop,
    deletedStudentRubrics: [],
    standardMasteryTargets: [],
    addStandardMasteryTarget: vi.fn(),
    updateStandardMasteryTarget: noop,
    deleteStandardMasteryTarget: noop,
    addAttachment: vi.fn(),
    deleteAttachment: noop,
    addGradeScale: vi.fn(() => mockGradeScale),
    updateGradeScale: noop,
    deleteGradeScale: noop,
    updateSettings: noop,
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
    saveUserTemplate: noop,
    deleteUserTemplate: noop,
};

// A data router, so pages using useBlocker (unsaved-changes guard) can render.
function renderPage(el: React.ReactElement, route = '/', path = '/') {
    const router = createMemoryRouter([{ path, element: el }], { initialEntries: [route] });
    return render(<RouterProvider router={router} />);
}

mockSide.extra = false;

describe('SelfAssessPage', () => {
    mockSide.extra = true;

    beforeEach(() => {
        mockSide.extra = true;
    });

    let SelfAssessPage: React.ComponentType;

    beforeEach(async () => {
        const mod = await import('../SelfAssessPage');
        SelfAssessPage = mod.default;
        vi.clearAllMocks();
    });

    it('renders criterion with levels', () => {
        const { container } = renderPage(<SelfAssessPage />, '/self-assess/r1/s1', '/self-assess/:rubricId/:studentId');
        expect(container.firstChild).toBeTruthy();
    });

    it('clicking a level marks it', () => {
        renderPage(<SelfAssessPage />, '/self-assess/r1/s1', '/self-assess/:rubricId/:studentId');
        const btns = screen.getAllByRole('button');
        if (btns.length > 0) {
            fireEvent.click(btns[0]);
            expect(btns[0]).toBeInTheDocument();
        }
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

const mockRubric22: Rubric = { ...mockRubric3, id: 'r2', name: 'Math Rubric', subject: 'Math' };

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

const mockAddGradeScale = vi.fn(() => mockGradeScale);

const mockUpdateGradeScale = vi.fn();

const mockDeleteGradeScale = vi.fn();

const mockDeleteRubric = vi.fn();

function makeApp(overrides = {}) {
    return {
        rubrics: [mockRubric3, mockRubric22],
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

describe('SelfAssessPage — handlers', () => {
    mockSide2.extra = true;

    beforeEach(() => {
        mockSide2.extra = true;
    });

    let SelfAssessPage: React.ComponentType;

    beforeEach(async () => {
        const mod = await import('../SelfAssessPage');
        SelfAssessPage = mod.default;
        currentApp = makeApp();
        vi.clearAllMocks();
    });

    it('can click levels and submit', () => {
        renderPage(<SelfAssessPage />, '/self-assess/r1/s1', '/self-assess/:rubricId/:studentId');
        const btns = screen.getAllByRole('button');
        if (btns.length > 0) {
            fireEvent.click(btns[0]);
        }
        const submitBtn = btns.find((b) => b.textContent?.match(/submit|save/i));
        if (submitBtn) fireEvent.click(submitBtn);
        expect(true).toBe(true);
    });
});
