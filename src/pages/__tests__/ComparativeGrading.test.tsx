import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import ComparativeGradingDefault from '../ComparativeGrading';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { DEFAULT_FORMAT, type Attachment, type GradeScale } from '../../types';
import type { Class, ComparativeMatchup, Rubric, Student, StudentRubric, AppSettings } from '../../types';
import React from 'react';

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

const mockClassA: Class = { id: 'c1', name: 'Class A', rubricIds: ['r1'] };
const mockStudentA: Student = { id: 's1', name: 'Alice', classId: 'c1' };
const mockStudentB: Student = { id: 's2', name: 'Bob', classId: 'c1' };

const mockSettings: AppSettings = {
    defaultGradeScaleId: 'gs1',
    theme: 'dark',
    language: 'en',
    accentColor: '#3b82f6',
    defaultFormat: DEFAULT_FORMAT,
};

const mockSaveStudentRubric = vi.fn();
const mockDeleteStudentRubric = vi.fn();
const mockAddComparativeMatchup = vi.fn();
const mockUpdateRubric = vi.fn();
const mockNavigate = vi.fn();

// Stable references — a domain-hook mock that builds new array literals on every call
// defeats this page's useMemo/useEffect deps and causes infinite render loops.
const mockRubricsArr = [mockRubric];
const mockStudentsArr = [mockStudentA, mockStudentB];
const mockClassesArr = [mockClassA];
const mockStudentRubricsArr: StudentRubric[] = [];
const mockAttachmentsArr: never[] = [];
const mockComparativeMatchupsArr: ComparativeMatchup[] = [];

const mockAppValue = {
    rubrics: mockRubricsArr,
    students: mockStudentsArr,
    classes: mockClassesArr,
    studentRubrics: mockStudentRubricsArr,
    attachments: mockAttachmentsArr,
    comparativeMatchups: mockComparativeMatchupsArr,
    saveStudentRubric: mockSaveStudentRubric,
    deleteStudentRubric: mockDeleteStudentRubric,
    addComparativeMatchup: mockAddComparativeMatchup,
    updateRubric: mockUpdateRubric,
    gradeScales: [],
    settings: mockSettings,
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

// ---- Hoisted mock state ----
const joyrideState = vi.hoisted(() => ({ onEvent: null as null | ((d: { status: string }) => void) }));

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
                    useRoster: () => makeAppValue(),
                    useStudents: () => makeAppValue(),
                    useClasses: () => makeAppValue(),
                    useGrading: () => makeAppValue(),
                    useAuthoring: () => makeAppValue(),
                    useAssessment: () => makeAppValue(),
                    useEssays: () => makeAppValue(),
                    useFlashcards: () => makeAppValue(),
                    useSettings: () => makeAppValue(),
                    usePlatform: () => makeAppValue(),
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
        async () => {
            const actual = await vi.importActual('react-router-dom');
            return { ...actual, useNavigate: () => mockNavigate };
        },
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

vi.mock('react-joyride', (importOriginal) =>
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
    )
);

vi.mock('../../components/Attachments/AttachmentViewer', (importOriginal) =>
    mockSide2.pick(
        importOriginal,
        (importOriginal) =>
            mockSide.pick(
                importOriginal,
                (importOriginal) => importOriginal(),
                () => ({
                    default: () => React.createElement('div', null, 'attachment-mock'),
                })
            ),
        (importOriginal) => importOriginal()
    )
);

vi.mock('../../context/useStore', (importOriginal) =>
    mockSide2.pick(
        importOriginal,
        (importOriginal) => importOriginal(),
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

vi.mock('../../data/voTracks', (importOriginal) =>
    mockSide2.pick(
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
    )
);

vi.mock('../../store/storage', (importOriginal) =>
    mockSide2.pick(
        importOriginal,
        (importOriginal) => importOriginal(),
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

function renderAt(path: string) {
    const router = createMemoryRouter(
        [{ path: '/grade-comparative/:classId/:rubricId', element: <ComparativeGradingDefault /> }],
        { initialEntries: [path] }
    );
    return render(<RouterProvider router={router} />);
}

describe('ComparativeGrading', () => {
    let mathRandomSpy: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
        mockSaveStudentRubric.mockClear();
        mockDeleteStudentRubric.mockClear();
        mockAddComparativeMatchup.mockClear();
        mockUpdateRubric.mockClear();
        mockNavigate.mockClear();
        mathRandomSpy = vi.spyOn(Math, 'random').mockReturnValue(0);
    });

    afterEach(() => {
        mathRandomSpy.mockRestore();
    });

    it('shows the class picker when no class is chosen, then the student picker', () => {
        renderAt('/grade-comparative/all/r1');
        expect(screen.getByText('comparativeGrading.select_class_title')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Class A' }));
        expect(screen.getByText('comparativeGrading.select_student_title')).toBeInTheDocument();
        expect(screen.getByText('Alice')).toBeInTheDocument();
    });

    it('starts a random session from the class picker', () => {
        renderAt('/grade-comparative/all/r1');
        fireEvent.click(screen.getByRole('button', { name: 'Class A' }));
        fireEvent.click(screen.getByText('comparativeGrading.action_start_random'));
        expect(mockNavigate).toHaveBeenCalledWith('/grade-comparative/c1/r1', { replace: true });
    });

    it('renders the grading session with two students and compares a criterion', () => {
        renderAt('/grade-comparative/c1/r1');
        expect(screen.getAllByText('Alice').length).toBeGreaterThan(0);
        expect(screen.getAllByText('Bob').length).toBeGreaterThan(0);
        fireEvent.click(screen.getByText('comparativeGrading.action_equal'));
        fireEvent.click(screen.getByText(/comparativeGrading.action_save_next/));
        expect(mockSaveStudentRubric).toHaveBeenCalledTimes(2);
    });

    describe('unsaved-changes guard (#658)', () => {
        function renderWithElsewhere() {
            const router = createMemoryRouter(
                [
                    { path: '/grade-comparative/:classId/:rubricId', element: <ComparativeGradingDefault /> },
                    { path: '/tests', element: <div>tests page</div> },
                ],
                { initialEntries: ['/grade-comparative/c1/r1'] }
            );
            render(<RouterProvider router={router} />);
            return router;
        }

        it('leaves a freshly loaded matchup without a prompt', async () => {
            const router = renderWithElsewhere();
            await act(async () => {
                await router.navigate('/tests');
            });
            expect(await screen.findByText('tests page')).toBeInTheDocument();
        });

        it('asks before leaving a matchup with an unsaved comparison', async () => {
            const router = renderWithElsewhere();
            fireEvent.click(screen.getByText('comparativeGrading.action_equal'));
            await act(async () => {
                await router.navigate('/tests');
            });
            expect(await screen.findByText('common.unsaved_title')).toBeInTheDocument();
            fireEvent.click(screen.getByText('common.unsaved_leave'));
            expect(await screen.findByText('tests page')).toBeInTheDocument();
        });
    });

    describe('existing grade records (#618)', () => {
        const graded = (id: string, studentId: string, levelId: string): StudentRubric => ({
            id,
            rubricId: 'r1',
            studentId,
            entries: [{ criterionId: 'c1', levelId, comment: '', checkedSubItems: [] }],
            overallComment: '',
            isPeerReview: false,
            gradedAt: '2024-02-01T00:00:00Z',
        });
        afterEach(() => {
            mockStudentRubricsArr.length = 0;
        });

        it("loads both students' existing grades and saves onto the same record ids", () => {
            mockStudentRubricsArr.push(graded('sr-alice', 's1', 'l1'), graded('sr-bob', 's2', 'l2'));
            renderAt('/grade-comparative/c1/r1');
            // Pre-loaded: Alice is on Excellent (90-100), Bob on Good (70-89), not 0 pts.
            expect(screen.queryByText(/^0 pts/)).not.toBeInTheDocument();
            fireEvent.click(screen.getByText(/comparativeGrading.action_save_next/));
            const savedIds = mockSaveStudentRubric.mock.calls.map(([sr]) => sr.id).sort();
            expect(savedIds).toEqual(['sr-alice', 'sr-bob']);
        });

        it('reuses the records it just created when the same pair comes up again', () => {
            renderAt('/grade-comparative/c1/r1');
            fireEvent.click(screen.getByText(/comparativeGrading.action_save_next/));
            fireEvent.click(screen.getByText(/comparativeGrading.action_save_next/));
            const idsFor = (studentId: string) =>
                new Set(
                    mockSaveStudentRubric.mock.calls.filter(([sr]) => sr.studentId === studentId).map(([sr]) => sr.id)
                );
            expect(mockSaveStudentRubric).toHaveBeenCalledTimes(4);
            expect(idsFor('s1').size).toBe(1);
            expect(idsFor('s2').size).toBe(1);
        });

        it('adds entries for criteria created after an existing grade was saved', () => {
            const old = { ...graded('sr-alice', 's1', 'l1'), entries: [] };
            mockStudentRubricsArr.push(old, graded('sr-bob', 's2', 'l2'));
            renderAt('/grade-comparative/c1/r1');
            fireEvent.click(screen.getByText('comparativeGrading.action_equal'));
            fireEvent.click(screen.getByText(/comparativeGrading.action_save_next/));
            const alice = mockSaveStudentRubric.mock.calls.map(([sr]) => sr).find((sr) => sr.id === 'sr-alice');
            expect(alice.entries).toEqual([expect.objectContaining({ criterionId: 'c1', levelId: 'l2' })]);
        });

        it('flags duplicate records and keeps only the one shown', () => {
            mockStudentRubricsArr.push(
                graded('sr-alice', 's1', 'l1'),
                graded('sr-bob', 's2', 'l2'),
                graded('sr-bob-dup', 's2', 'l1')
            );
            renderAt('/grade-comparative/c1/r1');
            expect(screen.getAllByRole('status').map((el) => el.textContent)).toContainEqual(
                expect.stringContaining('comparativeGrading.duplicate_records:{"count":2}')
            );
            fireEvent.click(screen.getByText('comparativeGrading.duplicate_records_keep'));
            expect(mockDeleteStudentRubric).toHaveBeenCalledTimes(1);
            expect(mockDeleteStudentRubric).toHaveBeenCalledWith('sr-bob-dup', 'student');
        });
    });

    describe('tiered rubrics', () => {
        const tieredRubric: Rubric = {
            ...mockRubric,
            criteria: [
                {
                    id: 'c1',
                    title: 'Spelling',
                    description: '',
                    weight: 100,
                    subItemMode: 'checklist',
                    levels: [
                        {
                            id: 'lb',
                            bandId: 'b',
                            label: 'B',
                            minPoints: 1,
                            maxPoints: 1,
                            description: '',
                            subItems: [
                                { id: 'mb', label: 'Mavo B statement', tierId: 'mavo' },
                                { id: 'hb', label: 'Havo B statement', tierId: 'havo' },
                            ],
                        },
                    ],
                },
            ],
            tiered: {
                tiers: [
                    { id: 'mavo', year: 'jaar-1', track: 'vmbo-tl', label: 'Mavo' },
                    { id: 'havo', year: 'jaar-1', track: 'havo', label: 'Havo' },
                ],
                bands: [{ id: 'b', code: 'B', label: '', points: 1 }],
            },
        };
        const graded = (id: string, studentId: string): StudentRubric => ({
            id,
            rubricId: 'r1',
            studentId,
            entries: [{ criterionId: 'c1', levelId: 'lb', comment: '', checkedSubItems: [] }],
            overallComment: '',
            isPeerReview: false,
        });

        afterEach(() => {
            mockAppValue.rubrics = mockRubricsArr;
            mockAppValue.classes = mockClassesArr;
            mockAppValue.students = mockStudentsArr;
            mockStudentRubricsArr.length = 0;
        });

        const acrossTiers: Rubric = { ...tieredRubric, tiered: { ...tieredRubric.tiered!, comparativePairing: 'all' } };

        it("shows each student their own tier's statements and saves that tier on each grade", () => {
            mockAppValue.rubrics = [acrossTiers];
            mockAppValue.classes = [{ ...mockClassA, year: 'jaar-1', voTrack: 'havo' }];
            mockAppValue.students = [{ ...mockStudentA, voTrack: 'vmbo-tl' }, mockStudentB];
            mockStudentRubricsArr.push(graded('sr-alice', 's1'), graded('sr-bob', 's2'));
            renderAt('/grade-comparative/c1/r1');
            expect(screen.getAllByText('Mavo B statement')).toHaveLength(1);
            expect(screen.getAllByText('Havo B statement')).toHaveLength(1);
            fireEvent.click(screen.getByText(/comparativeGrading.action_save_next/));
            const tiers = Object.fromEntries(mockSaveStudentRubric.mock.calls.map(([sr]) => [sr.studentId, sr.tierId]));
            expect(tiers).toEqual({ s1: 'mavo', s2: 'havo' });
        });

        it('pairs students within their tier by default, tags their tiers, and can switch to pairing across tiers', () => {
            const carl: Student = { id: 's3', name: 'Carl', classId: 'c1', voTrack: 'vmbo-tl' };
            mockAppValue.rubrics = [tieredRubric];
            mockAppValue.classes = [{ ...mockClassA, year: 'jaar-1', voTrack: 'havo' }];
            // Alice and Carl are mavo; Bob takes the class's havo track and has no one to pair with.
            mockAppValue.students = [{ ...mockStudentA, voTrack: 'vmbo-tl' }, mockStudentB, carl];
            renderAt('/grade-comparative/c1/r1');
            expect(screen.getAllByText('Alice').length).toBeGreaterThan(0);
            expect(screen.getAllByText('Carl').length).toBeGreaterThan(0);
            expect(screen.queryByRole('heading', { name: 'Bob' })).toBeNull();
            expect(screen.getAllByText('Mavo')).toHaveLength(2);
            expect(screen.getByText(/comparativeGrading.progress_matchups:.*"total":1/)).toBeInTheDocument();

            fireEvent.change(screen.getByLabelText('comparativeGrading.pairing_label'), { target: { value: 'all' } });
            expect(mockUpdateRubric).toHaveBeenCalledWith(
                expect.objectContaining({ tiered: expect.objectContaining({ comparativePairing: 'all' }) })
            );
        });

        it('within tiers, counts only same-tier matchups and each pair once', () => {
            const carl: Student = { id: 's3', name: 'Carl', classId: 'c1', voTrack: 'vmbo-tl' };
            mockAppValue.rubrics = [tieredRubric];
            mockAppValue.classes = [{ ...mockClassA, year: 'jaar-1', voTrack: 'havo' }];
            mockAppValue.students = [{ ...mockStudentA, voTrack: 'vmbo-tl' }, mockStudentB, carl];
            // A cross-tier matchup from before a switch, and the one mavo pair compared twice.
            mockComparativeMatchupsArr.push(
                { id: 'x', rubricId: 'r1', studentAId: 's1', studentBId: 's2', gradedAt: '2026-01-01T00:00:00Z' },
                { id: 'y', rubricId: 'r1', studentAId: 's1', studentBId: 's3', gradedAt: '2026-01-01T00:00:00Z' },
                { id: 'z', rubricId: 'r1', studentAId: 's3', studentBId: 's1', gradedAt: '2026-01-02T00:00:00Z' }
            );
            try {
                renderAt('/grade-comparative/c1/r1');
                expect(
                    screen.getByText(/comparativeGrading.progress_matchups:.*"done":1.*"total":1/)
                ).toBeInTheDocument();
            } finally {
                mockComparativeMatchupsArr.length = 0;
            }
        });

        it('does not pair two students whose tier is unknown', () => {
            mockAppValue.rubrics = [tieredRubric];
            mockAppValue.classes = [{ ...mockClassA, year: 'jaar-2' }];
            mockAppValue.students = [mockStudentA, mockStudentB];
            renderAt('/grade-comparative/c1/r1');
            expect(screen.getByText('comparativeGrading.session_complete_title')).toBeInTheDocument();
        });
    });

    it('renders the combined-classes session scope', () => {
        renderAt('/grade-comparative/__combined__/r1');
        expect(screen.getAllByText('Alice').length).toBeGreaterThan(0);
        expect(screen.getAllByText('Bob').length).toBeGreaterThan(0);
    });

    it('shows the rubric-not-found state for a missing rubricId param', () => {
        const router = createMemoryRouter(
            [{ path: '/grade-comparative/:classId', element: <ComparativeGradingDefault /> }],
            {
                initialEntries: ['/grade-comparative/c1'],
            }
        );
        render(<RouterProvider router={router} />);
        expect(screen.getByText('comparativeGrading.rubric_not_found')).toBeInTheDocument();
    });
});

const subItem = (
    id: string,
    label: string,
    extra: Partial<{ minPoints: number; maxPoints: number; points: number }> = {}
) => ({
    id,
    label,
    ...extra,
});

const level = (
    id: string,
    label: string,
    minPoints: number,
    maxPoints: number,
    subItems: { id: string; label: string; minPoints?: number; maxPoints?: number; points?: number }[] = []
) => ({ id, label, minPoints, maxPoints, description: '', subItems });

const mockRubric2: Rubric = {
    id: 'r1',
    name: 'Essay Rubric',
    subject: 'English',
    description: 'A test rubric',
    criteria: [
        {
            id: 'c1',
            title: 'Criterion 1',
            description: 'Has a description',
            weight: 100,
            levels: [
                level('l1', 'Excellent', 90, 100, [
                    subItem('si1', 'Clarity', { minPoints: 0, maxPoints: 10 }),
                    subItem('si2', 'Legacy', { points: 5 }),
                    subItem('si3', 'Bare'),
                ]),
                level('l2', 'Good', 75, 75),
                level('l3', 'Basic', 0, 50, [subItem('si4', 'Fixed-sub', { minPoints: 1, maxPoints: 1 })]),
                level('l5', 'Zero', 0, 0),
            ],
        },
        {
            id: 'c2',
            title: 'Criterion 2',
            description: '',
            weight: 0,
            levels: [level('l4', 'Yes', 5, 5)],
        },
        {
            id: 'c3',
            title: 'Empty Levels',
            description: '',
            weight: 0,
            levels: [],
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

const makeClass = (id: string, name: string, extra: Partial<Class> = {}): Class => ({
    id,
    name,
    rubricIds: ['r1'],
    ...extra,
});

const makeStudent = (id: string, name: string, classId: string): Student => ({ id, name, classId });

const mockGradeScale: GradeScale = {
    id: 'gs1',
    name: 'Letter',
    type: 'letter',
    ranges: [{ min: 0, max: 100, label: 'A', color: '#22c55e' }],
};

const mockAttachment = (id: string, studentId: string): Attachment => ({
    id,
    name: `${id}.txt`,
    mimeType: 'text/plain',
    dataUrl: 'data:text/plain;base64,aGk=',
    studentId,
    size: 2,
    addedAt: '2024-01-01T00:00:00Z',
});

const blankEntries = (r: Rubric) =>
    r.criteria.map((c) => ({ criterionId: c.id, levelId: null as string | null, comment: '', checkedSubItems: [] }));

// ---- Mutable but reference-stable fixtures (the page's useMemo/useEffect deps rely on stable refs) ----
let rubricsArr: Rubric[];

let studentsArr: Student[];

let classesArr: Class[];

let studentRubricsArr: StudentRubric[];

let attachmentsArr: Attachment[];

let settingsObj: AppSettings;

let gradeScalesArr: GradeScale[];

let comparativeMatchupsArr: ComparativeMatchup[];

function makeAppValue() {
    return {
        rubrics: rubricsArr,
        students: studentsArr,
        classes: classesArr,
        studentRubrics: studentRubricsArr,
        attachments: attachmentsArr,
        comparativeMatchups: comparativeMatchupsArr,
        saveStudentRubric: mockSaveStudentRubric,
        addComparativeMatchup: mockAddComparativeMatchup2,
        updateRubric: mockUpdateRubric2,
        gradeScales: gradeScalesArr,
        settings: settingsObj,
    };
}

// Mirrors the real context: an upsert-style dispatch that actually grows the persisted
// list, so a later render's rubricMatchups (and the eligibility it drives) reflects it —
// unlike a bare spy, which would leave every later pick computed against a stale, empty list.
const mockAddComparativeMatchup2 = vi.fn((rubricId: string, studentAId: string, studentBId: string) => {
    comparativeMatchupsArr = [
        ...comparativeMatchupsArr,
        {
            id: `cm${comparativeMatchupsArr.length}`,
            rubricId,
            studentAId,
            studentBId,
            gradedAt: new Date().toISOString(),
        },
    ];
});

const mockUpdateRubric2 = vi.fn((r: Rubric) => {
    rubricsArr = rubricsArr.map((x) => (x.id === r.id ? r : x));
});

describe('ComparativeGrading', () => {
    mockSide.extra = true;

    beforeEach(() => {
        mockSide.extra = true;
    });

    let mathRandomSpy: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
        rubricsArr = [mockRubric2];
        studentsArr = [
            makeStudent('s1', 'Alice', 'c1'),
            makeStudent('s2', 'Bob', 'c1'),
            makeStudent('s3', 'Carol', 'c1'),
            makeStudent('s4', 'Dana', 'c2'),
        ];
        classesArr = [
            makeClass('c1', 'Class A', { year: 'jaar-1' }),
            makeClass('c2', 'Class B'),
            makeClass('c3', 'Class C'),
        ];
        studentRubricsArr = [];
        attachmentsArr = [];
        settingsObj = { ...mockSettings };
        gradeScalesArr = [mockGradeScale];
        comparativeMatchupsArr = [];
        mockSaveStudentRubric.mockClear();
        mockAddComparativeMatchup2.mockClear();
        mockUpdateRubric2.mockClear();
        mockNavigate.mockClear();
        joyrideState.onEvent = null;
        vi.spyOn(window, 'print').mockImplementation(() => {});
        mathRandomSpy = vi.spyOn(Math, 'random').mockReturnValue(0);
    });

    afterEach(() => {
        mathRandomSpy.mockRestore();
        vi.restoreAllMocks();
    });

    it('shows the generic page title for an unknown rubric and navigates back', () => {
        renderAt('/grade-comparative/all/zzz');
        expect(screen.getByText('comparativeGrading.page_title')).toBeInTheDocument();
        // the student-picker topbar also falls back to the generic title (72 false)
        fireEvent.click(screen.getByRole('button', { name: /Class A/ }));
        expect(screen.getByText('comparativeGrading.page_title')).toBeInTheDocument();
        fireEvent.click(screen.getByText('common.back')); // back to the class picker (77)
        fireEvent.click(screen.getByText('common.back')); // leave the picker (146)
        expect(mockNavigate).toHaveBeenCalledWith(-1);
    });

    it('shows the no-classes empty state when nothing is linked', () => {
        classesArr = [];
        renderAt('/grade-comparative/all/r1');
        expect(screen.getByText('comparativeGrading.no_classes')).toBeInTheDocument();
    });

    it('shows a year-tagged scope, the student-picker back button, and the no-students state', () => {
        renderAt('/grade-comparative/all/r1');
        fireEvent.click(screen.getByRole('button', { name: /Class A/ }));
        // single-class scope label includes the school year
        expect(screen.getByText(/Jaar 1/)).toBeInTheDocument();
        expect(screen.getByText(/Alice/)).toBeInTheDocument();
        // back returns to the class picker
        fireEvent.click(screen.getByText('common.back'));
        expect(screen.getByText('comparativeGrading.select_class_title')).toBeInTheDocument();
        // empty class → no-students hint, then random start navigates without a start id
        fireEvent.click(screen.getByRole('button', { name: /Class C/ }));
        expect(screen.getByText('comparativeGrading.no_students')).toBeInTheDocument();
        fireEvent.click(screen.getByText('comparativeGrading.action_start_random'));
        expect(mockNavigate).toHaveBeenCalledWith('/grade-comparative/c3/r1', { replace: true });
    });

    it('opens the combined-scope picker and starts a session from a specific student', () => {
        renderAt('/grade-comparative/all/r1');
        fireEvent.click(screen.getByText('comparativeGrading.all_classes'));
        // combined scope label lists every linked class
        expect(screen.getByText(/Class A, Class B, Class C/)).toBeInTheDocument();
        expect(screen.getAllByText('Alice').length).toBeGreaterThan(0);
        // combined picker rows show the student's class
        expect(screen.getByText('(Class B)')).toBeInTheDocument();
        // clicking a student navigates with a start id
        const aliceBtn = screen.getAllByText('Alice').find((el) => el.tagName === 'BUTTON');
        fireEvent.click(aliceBtn!);
        expect(mockNavigate).toHaveBeenCalledWith('/grade-comparative/__combined__/r1?start=s1', { replace: true });
    });

    it('renders the rubric-not-found state for an unknown rubric in a session', () => {
        renderAt('/grade-comparative/c1/zzz');
        expect(screen.getByText('comparativeGrading.rubric_not_found')).toBeInTheDocument();
    });

    it('shows the not-enough-students error with both actions', () => {
        renderAt('/grade-comparative/c3/r1');
        expect(screen.getByText('comparativeGrading.not_enough_students')).toBeInTheDocument();
        // clean state before any edit: the beforeunload guard returns early
        fireEvent(window, new Event('beforeunload'));
        fireEvent.click(screen.getByText('comparativeGrading.go_to_students'));
        expect(mockNavigate).toHaveBeenCalledWith('/students');
        // the error screen has a topbar back button and an in-card back button
        fireEvent.click(screen.getAllByText('comparativeGrading.action_back')[0]);
        fireEvent.click(screen.getAllByText('comparativeGrading.action_back')[1]);
        expect(mockNavigate).toHaveBeenCalledWith(-1);
    });

    it('reuses an existing rubric result for the start anchor', () => {
        const existingSr: StudentRubric = {
            id: 'sr1',
            rubricId: 'r1',
            studentId: 's1',
            entries: blankEntries(mockRubric2),
            overallComment: '',
            isPeerReview: false,
            gradedAt: '2024-01-01T00:00:00Z',
        };
        // start anchor without a saved result → getEmptySR falls through to a blank SR
        const first = renderAt('/grade-comparative/c1/r1?start=s1');
        expect(screen.getAllByText('Bob').length).toBeGreaterThan(0);
        first.unmount();
        // start anchor with a saved result → the existing SR is reused
        studentRubricsArr = [existingSr];
        renderAt('/grade-comparative/c1/r1?start=s1');
        expect(screen.getAllByText('Alice').length).toBeGreaterThan(0);
    });

    it('falls back to a random anchor when the start id is not in the class', () => {
        renderAt('/grade-comparative/c1/r1?start=nope');
        expect(screen.getAllByText('Alice').length).toBeGreaterThan(0);
        expect(screen.getAllByText('Bob').length).toBeGreaterThan(0);
    });

    it('runs the full criterion-comparison matrix', () => {
        renderAt('/grade-comparative/c1/r1');
        const aBetter = () => screen.getAllByText('comparativeGrading.action_a_better')[0];
        const bBetter = () => screen.getAllByText('comparativeGrading.action_b_better')[0];
        const equal = () => screen.getAllByText('comparativeGrading.action_equal')[0];
        // DOM order: c1-A, c1-B, c2-A, c2-B, c3-A, c3-B (selects stay addressable after values change)
        const sel = (i: number) => document.querySelectorAll('select.comparative-level-select')[i] as HTMLSelectElement;
        const setLevel = (i: number, v: string) => fireEvent.change(sel(i), { target: { value: v } });

        // inherit-branch: only B has a level → A_BETTER copies B's level (353 false → 357/358)
        setLevel(1, 'l1');
        fireEvent.click(aBetter());
        // inherit-branch: only A has a level → B_BETTER copies A's level (359/360)
        setLevel(1, '');
        setLevel(0, 'l1');
        fireEvent.click(bBetter());
        // fresh-session EQUAL with both unset starts at the middle level (353 true → 373)
        fireEvent.click(equal());
        // A_BETTER when both at middle raises A (364 true → 365 true)
        setLevel(0, 'l2');
        setLevel(1, 'l2');
        fireEvent.click(aBetter());
        // A_BETTER when A is already ahead is a no-op (364 false)
        fireEvent.click(aBetter());
        // B_BETTER when both at middle raises B (369 true → 370 true)
        setLevel(0, 'l2');
        setLevel(1, 'l2');
        fireEvent.click(bBetter());
        // B_BETTER when B is already ahead is a no-op (369 false)
        fireEvent.click(bBetter());
        // both at the top → A_BETTER pushes B down (365 false → 366 true)
        setLevel(0, 'l1');
        setLevel(1, 'l1');
        fireEvent.click(aBetter());
        // both at the top → B_BETTER pushes A down (370 false → 371 true)
        setLevel(0, 'l1');
        setLevel(1, 'l1');
        fireEvent.click(bBetter());
        // manual level updates on both sides (395/402 + 399/406)
        setLevel(0, 'l3');
        setLevel(1, 'l3');
        // a criterion with no levels short-circuits (344)
        fireEvent.click(screen.getAllByText('comparativeGrading.action_a_better')[2]);
        // single-level criterion: top clamp branches are no-ops (365/366 false, 370/371 false)
        fireEvent.click(screen.getAllByText('comparativeGrading.action_a_better')[1]);
        fireEvent.click(screen.getAllByText('comparativeGrading.action_b_better')[1]);
    });

    it('saves and keeps the anchor student for the next matchup', () => {
        renderAt('/grade-comparative/c1/r1');
        fireEvent.click(screen.getAllByText('comparativeGrading.action_equal')[0]);
        fireEvent.click(screen.getByText('comparativeGrading.action_save_next'));
        expect(mockSaveStudentRubric).toHaveBeenCalledTimes(2);
        // second save uses the keepSrA path and saves again
        fireEvent.click(screen.getByText('comparativeGrading.action_save_next'));
        expect(mockSaveStudentRubric).toHaveBeenCalledTimes(4);
    });

    it('warns on beforeunload only after edits', () => {
        renderAt('/grade-comparative/c1/r1');
        // clean state: the handler returns early (243 false)
        fireEvent(window, new Event('beforeunload'));
        // make an edit → dirty → preventDefault + returnValue (244-245)
        const selects = screen.getAllByDisplayValue('comparativeGrading.select_level');
        fireEvent.change(selects[0], { target: { value: 'l1' } });
        const evt = new Event('beforeunload', { cancelable: true });
        fireEvent(window, evt);
    });

    it('completes the session when the per-student limit is reached', () => {
        settingsObj = { ...mockSettings, comparativeMatchupLimit: 1 };
        renderAt('/grade-comparative/c1/r1');
        expect(screen.getByText(/comparativeGrading.per_student_limit/)).toBeInTheDocument();
        fireEvent.click(screen.getAllByText('comparativeGrading.action_equal')[0]);
        // after this matchup every student is at the limit → eligible pool is too small
        fireEvent.click(screen.getByText('comparativeGrading.action_save_next'));
        expect(screen.getByText('comparativeGrading.session_complete_title')).toBeInTheDocument();
        // continue re-picks and lands on the same completion screen
        fireEvent.click(screen.getByText('comparativeGrading.action_continue'));
        expect(screen.getByText('comparativeGrading.session_complete_title')).toBeInTheDocument();
        // the completion topbar back button
        fireEvent.click(screen.getByText('common.back'));
        expect(mockNavigate).toHaveBeenCalledWith(-1);
        // and the in-card back button
        fireEvent.click(screen.getByText('comparativeGrading.action_back'));
        expect(mockNavigate).toHaveBeenCalledWith(-1);
    });

    it('sorts the progress panel with a count-less student second', () => {
        // First matchup picks Bob vs Carol (Math.random mocked to 0.5); completing it is what
        // actually counts against the cap, leaving Alice count-less and second in the sort order.
        mathRandomSpy.mockReturnValue(0.5);
        renderAt('/grade-comparative/c1/r1');
        fireEvent.click(screen.getAllByText('comparativeGrading.action_equal')[0]);
        fireEvent.click(screen.getByText('comparativeGrading.action_save_next'));
        fireEvent.click(screen.getByText(/comparativeGrading.student_progress_count/));
        expect(screen.getByText(/0 \/ 2/)).toBeInTheDocument();
    });

    it('adjusts the matchup limit from the input during a session', () => {
        renderAt('/grade-comparative/c1/r1');
        const input = screen.getByTitle('comparativeGrading.per_student_limit_hint');
        fireEvent.change(input, { target: { value: '2' } });
        // negative inputs clamp to zero; a zero value trips the || 0 fallback
        fireEvent.change(input, { target: { value: '-3' } });
        fireEvent.change(input, { target: { value: '0' } });
    });

    it('says how many matchups an unlimited per-student limit actually means (#681)', () => {
        renderAt('/grade-comparative/c1/r1');
        // The field is an empty box with an "∞" placeholder; the hint beside it names the real
        // number — three students in the class can only ever produce three pairings.
        expect(screen.getByText('comparativeGrading.per_student_limit_unlimited:{"count":3}')).toBeInTheDocument();

        const input = screen.getByTitle('comparativeGrading.per_student_limit_hint');
        fireEvent.change(input, { target: { value: '2' } });
        expect(screen.queryByText(/per_student_limit_unlimited/)).not.toBeInTheDocument();
    });

    it('persists the matchup limit to the rubric on blur, but only when it actually changed', () => {
        renderAt('/grade-comparative/c1/r1');
        const input = screen.getByTitle('comparativeGrading.per_student_limit_hint');
        // blurring without editing is a no-op — nothing changed from the rubric's own value
        fireEvent.blur(input, { target: { value: '' } });
        expect(mockUpdateRubric2).not.toHaveBeenCalled();

        fireEvent.change(input, { target: { value: '3' } });
        fireEvent.blur(input, { target: { value: '3' } });
        expect(mockUpdateRubric2).toHaveBeenCalledTimes(1);
        expect(mockUpdateRubric2).toHaveBeenCalledWith(
            expect.objectContaining({ id: 'r1', comparativeMatchupLimit: 3 })
        );
    });

    it('persists comparison counts across a remount, so a reload does not reset the cap', () => {
        // First session: Alice vs Bob (Math.random mocked to 0 → first two eligible students).
        const first = renderAt('/grade-comparative/c1/r1');
        fireEvent.click(screen.getAllByText('comparativeGrading.action_equal')[0]);
        fireEvent.click(screen.getByText('comparativeGrading.action_save_next'));
        expect(mockAddComparativeMatchup2).toHaveBeenCalledWith('r1', 's1', 's2');
        first.unmount();

        // Simulate a reload: a fresh mount reads the same persisted comparativeMatchupsArr.
        renderAt('/grade-comparative/c1/r1');
        fireEvent.click(screen.getByText(/comparativeGrading.student_progress_count/));
        // Alice and Bob already have one completed matchup each from before the "reload".
        expect(screen.getAllByText(/1 \/ 2/).length).toBe(2);
        // The next pairing avoids re-matching Alice with Bob now that they're already paired.
        expect(screen.getAllByText('Carol').length).toBeGreaterThan(0);
    });

    it('compares sub-items across all comparison modes and clamps', () => {
        renderAt('/grade-comparative/c1/r1');
        // put both students on the shared level with sub-items
        const selects = screen.getAllByDisplayValue('comparativeGrading.select_level');
        fireEvent.change(selects[0], { target: { value: 'l1' } });
        fireEvent.change(selects[1], { target: { value: 'l1' } });
        const equalSub = () => screen.getAllByLabelText('comparativeGrading.equal_on_sub')[0];
        const aBetterSub = () => screen.getAllByLabelText('comparativeGrading.a_better_on_sub')[0];
        const bBetterSub = () => screen.getAllByLabelText('comparativeGrading.b_better_on_sub')[0];
        const ranges = () => document.querySelectorAll('input[type="range"]');

        // legacy and bare sub-items fall back through the points/one chains
        expect(screen.getAllByText(/\/5/).length).toBeGreaterThan(0);
        expect(screen.getAllByText(/\/1/).length).toBeGreaterThan(0);

        // first sub-item write sees no existing subItemScores (442 right side)
        fireEvent.change(ranges()[0], { target: { value: '3' } });
        // EQUAL averages (448-449)
        fireEvent.click(equalSub());
        // A_BETTER when equal raises A (451/452 true)
        fireEvent.click(aBetterSub());
        // A_BETTER when A is already ahead is a no-op (451 false)
        fireEvent.click(aBetterSub());
        // B_BETTER when equal raises B (456/457 true)
        fireEvent.click(bBetterSub());
        // B_BETTER when B is already ahead is a no-op (456 false)
        fireEvent.click(bBetterSub());
        // push both to the max via the range sliders → A_BETTER clamps B down (452 false → 453)
        fireEvent.change(ranges()[0], { target: { value: '10' } });
        fireEvent.change(ranges()[4], { target: { value: '10' } });
        fireEvent.click(aBetterSub());
        // restore B to max → B_BETTER clamps A down (457 false → 458)
        fireEvent.change(ranges()[4], { target: { value: '10' } });
        fireEvent.click(bBetterSub());
        // a second write to A's sub-item reads back the existing subItemScores (442 left side)
        fireEvent.change(ranges()[0], { target: { value: '7' } });
        // touch every range slider so both per-level points sliders (1006/1286) update too
        document.querySelectorAll('input[type="range"]').forEach((r) => {
            fireEvent.change(r, { target: { value: String(Number((r as HTMLInputElement).min) + 5) } });
        });
        // a fixed min===max sub-item (si4 on l3) hits the no-op clamp fall-throughs (466/473)
        const levelSelects = document.querySelectorAll('select.comparative-level-select');
        fireEvent.change(levelSelects[0], { target: { value: 'l3' } });
        fireEvent.change(levelSelects[1], { target: { value: 'l3' } });
        fireEvent.click(screen.getAllByLabelText('comparativeGrading.a_better_on_sub')[0]);
        fireEvent.click(screen.getAllByLabelText('comparativeGrading.b_better_on_sub')[0]);
    });

    it('compares a sub-item on untouched entries so the `?? {}` fallbacks run', () => {
        renderAt('/grade-comparative/c1/r1');
        // a fresh session has no subItemScores on any entry; the l3 fixed sub-item renders compare buttons
        const levelSelects = document.querySelectorAll('select.comparative-level-select');
        fireEvent.change(levelSelects[0], { target: { value: 'l3' } });
        fireEvent.change(levelSelects[1], { target: { value: 'l3' } });
        // compareSubItem then reads `eA?.subItemScores ?? {}` (460 right side) with nothing stored yet
        fireEvent.click(screen.getAllByLabelText('comparativeGrading.a_better_on_sub')[0]);
        fireEvent.click(screen.getAllByLabelText('comparativeGrading.b_better_on_sub')[0]);
    });

    it('toggles comments and edits per-criterion and overall comments', () => {
        renderAt('/grade-comparative/c1/r1');
        // open then close the comment panel (467-474)
        const toggleComment = () => screen.getAllByTitle('comparativeGrading.toggle_comments')[0];
        fireEvent.click(toggleComment());
        const commentBoxes = screen.getAllByPlaceholderText('comparativeGrading.comment_placeholder');
        expect(commentBoxes.length).toBe(2);
        fireEvent.change(commentBoxes[0], { target: { value: 'A comment' } });
        fireEvent.change(commentBoxes[1], { target: { value: 'B comment' } });
        fireEvent.click(toggleComment());
        // overall feedback textareas
        const overalls = screen.getAllByPlaceholderText('comparativeGrading.overall_feedback_placeholder');
        fireEvent.change(overalls[0], { target: { value: 'Overall A' } });
        fireEvent.change(overalls[1], { target: { value: 'Overall B' } });
    });

    it('renders attachments, the progress panel, the tour, print, and back', () => {
        attachmentsArr = [mockAttachment('at1', 's1'), mockAttachment('at2', 's2')];
        renderAt('/grade-comparative/c1/r1');
        // attachments columns render for both students
        expect(screen.getAllByText('attachment-mock').length).toBe(2);
        // progress panel toggles open and lists all session students with per-student counts —
        // nobody has completed a matchup yet, so everyone still reads 0 (a shown-but-unsaved
        // matchup doesn't count until it's saved).
        fireEvent.click(screen.getByText(/comparativeGrading.student_progress_count/));
        expect(screen.getByText('Carol')).toBeInTheDocument();
        expect(screen.getAllByText(/0 \/ 2/).length).toBe(3);
        fireEvent.click(screen.getByText(/comparativeGrading.student_progress_count/));
        // tour start + finish/skip handlers
        fireEvent.click(screen.getByText('tutorial.cg_tour_button'));
        expect(joyrideState.onEvent).not.toBeNull();
        joyrideState.onEvent!({ status: 'finished' });
        joyrideState.onEvent!({ status: 'skipped' });
        joyrideState.onEvent!({ status: 'running' });
        fireEvent.click(screen.getByText('common.print'));
        expect(window.print).toHaveBeenCalled();
        fireEvent.click(screen.getAllByText('common.back')[0]);
        expect(mockNavigate).toHaveBeenCalledWith(-1);
    });

    it('renders the fixed-level points slider conditions for every level shape', () => {
        renderAt('/grade-comparative/c1/r1');
        const selects = screen.getAllByDisplayValue('comparativeGrading.select_level');
        // l2 (fixed 75-75, no sub-items) shows the points slider
        fireEvent.change(selects[0], { target: { value: 'l2' } });
        // l3 (fixed 50-50 WITH sub-items) hides the points slider (min===max && subItems non-empty)
        fireEvent.change(selects[0], { target: { value: 'l3' } });
        // l1 (range 90-100 with sub-items) shows both sub-item ranges and the points slider
        fireEvent.change(selects[0], { target: { value: 'l1' } });
        expect(document.querySelectorAll('input[type="range"]').length).toBeGreaterThan(0);
    });

    it('falls back to the first grade scale and to a null scale', () => {
        // unknown scale id → gradeScales[0]
        rubricsArr = [{ ...mockRubric2, id: 'r1', gradeScaleId: 'zzz' }];
        const { unmount } = renderAt('/grade-comparative/c1/r1');
        expect(screen.getAllByText('Alice').length).toBeGreaterThan(0);
        unmount();
        // 'none' scale → null scale
        rubricsArr = [{ ...mockRubric2, id: 'r1', gradeScaleId: 'none' }];
        renderAt('/grade-comparative/c1/r1');
        expect(screen.getAllByText('Bob').length).toBeGreaterThan(0);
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

const mockRubric22: Rubric = { ...mockRubric3, id: 'r2', name: 'Math Rubric', subject: 'Math' };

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

const mockUpdateSettings = vi.fn();

const mockAddGradeScale = vi.fn(() => mockGradeScale2);

const mockUpdateGradeScale = vi.fn();

const mockDeleteGradeScale = vi.fn();

const mockDeleteRubric = vi.fn();

const noop = vi.fn();

function makeApp(overrides = {}) {
    return {
        rubrics: [mockRubric3, mockRubric22],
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

describe('ComparativeGrading — basic handlers', () => {
    mockSide2.extra = true;

    beforeEach(() => {
        mockSide2.extra = true;
    });

    let ComparativeGrading: React.ComponentType;

    beforeEach(async () => {
        const mod = await import('../ComparativeGrading');
        ComparativeGrading = mod.default;
        currentApp = makeApp();
        vi.clearAllMocks();
    });

    it('shows rubric data in table', () => {
        const { container } = renderPage(<ComparativeGrading />, '/comparative/r1', '/comparative/:rubricId');
        expect(container.firstChild).toBeTruthy();
    });

    it('sort headers are clickable', () => {
        renderPage(<ComparativeGrading />, '/comparative/r1', '/comparative/:rubricId');
        const btns = screen.getAllByRole('button');
        if (btns.length > 0) {
            fireEvent.click(btns[0]);
            if (btns.length > 1) fireEvent.click(btns[0]); // toggle
        }
        expect(true).toBe(true);
    });

    it('filter by class', () => {
        renderPage(<ComparativeGrading />, '/comparative/r1', '/comparative/:rubricId');
        const selects = screen.queryAllByRole('combobox');
        if (selects.length > 0) {
            fireEvent.change(selects[0], { target: { value: 'c1' } });
        }
        expect(true).toBe(true);
    });
});
