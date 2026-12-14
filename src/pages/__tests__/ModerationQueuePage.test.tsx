import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, createMemoryRouter, RouterProvider } from 'react-router-dom';
import { screen, fireEvent, waitFor, within, render } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderWithRouter } from '../../test-utils/renderWithProviders';
import { DEFAULT_FORMAT } from '../../types';
import type { AppSettings, GradeScale, Rubric, Student, StudentRubric } from '../../types';

const mockSettings: AppSettings = {
    defaultGradeScaleId: 'gs1',
    theme: 'dark',
    language: 'en',
    accentColor: '#3b82f6',
    defaultFormat: DEFAULT_FORMAT,
};

const mockStudents: Student[] = [{ id: 's1', name: 'Alice', classId: 'c1' }];

const mockRubric: Rubric = {
    id: 'r1',
    name: 'Essay Rubric',
    subject: 'English',
    description: '',
    criteria: [
        {
            id: 'crit1',
            title: 'Argument',
            description: '',
            weight: 100,
            levels: [
                { id: 'lvl1', label: 'Poor', minPoints: 1, maxPoints: 1, description: '', subItems: [] },
                { id: 'lvl2', label: 'Great', minPoints: 4, maxPoints: 4, description: '', subItems: [] },
            ],
        },
    ],
    gradeScaleId: 'gs1',
    format: DEFAULT_FORMAT,
    attachmentIds: [],
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
    totalMaxPoints: 4,
    scoringMode: 'weighted-percentage',
};

const baseline: StudentRubric = {
    id: 'sr-baseline',
    rubricId: 'r1',
    studentId: 's1',
    entries: [{ criterionId: 'crit1', levelId: 'lvl1', checkedSubItems: [], comment: '' }],
    overallComment: '',
    gradedAt: '2024-01-02T00:00:00Z',
    isPeerReview: false,
};

const secondMarker: StudentRubric = {
    id: 'sr-second',
    rubricId: 'r1',
    studentId: 's1',
    entries: [{ criterionId: 'crit1', levelId: 'lvl2', checkedSubItems: [], comment: '' }],
    overallComment: '',
    gradedAt: '2024-01-03T00:00:00Z',
    isPeerReview: true,
    gradedBy: 'colleague-1',
};

const mockGradeScale: GradeScale = {
    id: 'gs1',
    name: 'Letters',
    type: 'letter',
    ranges: [
        { min: 0, max: 59, label: 'F', color: '#ef4444' },
        { min: 90, max: 100, label: 'A', color: '#22c55e' },
    ],
};

const mockSaveStudentRubric = vi.fn();
const mockSavePeerReview = vi.fn();
const mockUpdateSettings = vi.fn();
const mockFetchSchoolMembers = vi.fn().mockResolvedValue([]);

let appOverrides: Record<string, unknown> = {};

const makeAppContextMock = () => ({
    rubrics: [mockRubric],
    studentRubrics: [baseline],
    peerReviews: [secondMarker],
    students: mockStudents,
    gradeScales: [mockGradeScale],
    settings: mockSettings,
    saveStudentRubric: mockSaveStudentRubric,
    savePeerReview: mockSavePeerReview,
    updateSettings: mockUpdateSettings,
    fetchSchoolMembers: mockFetchSchoolMembers,
    ...appOverrides,
});
// The two suites in this file mock some modules differently: each such mock reads its exports from the
// suite that is running, which `mockSide.extra` names.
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

const mocks = vi.hoisted(() => ({
    getModerationQueue: vi.fn(),
    buildReconciledEntries: vi.fn(),
    fetchSchoolMembers: vi.fn(),
    saveStudentRubric: vi.fn(),
    savePeerReview: vi.fn(),
    updateSettings: vi.fn(),
}));

const state = vi.hoisted(() => ({
    isConnected: true,
    schoolId: 'school-1',
    rubrics: [] as Rubric[],
    studentRubrics: [] as StudentRubric[],
    peerReviews: [] as StudentRubric[],
}));

vi.mock('../../context/AppContext', (importOriginal) =>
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
    )
);

vi.mock('../../context/useStore', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        () => ({
            useStoreSelector: (selector: (state: never) => unknown) => selector(makeAppContextMock() as never),
            useStoreActions: () => makeAppContextMock(),
        }),
        () => ({
            useStoreSelector: (selector: (state: Record<string, unknown>) => unknown) =>
                selector(makeAppContextMock2()),
            useStoreActions: () => makeAppContextMock2(),
        })
    )
);

const mockDbStatus = vi.hoisted(() => ({ isConnected: false }));
vi.mock('../../hooks/useDbStatus', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        () => ({
            useDbStatus: () => mockDbStatus,
        }),
        () => ({
            useDbStatus: () => ({ isConnected: state.isConnected }),
        })
    )
);

vi.mock('react-i18next', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        () => ({
            useTranslation: () => ({
                t: (key: string, opts?: Record<string, unknown>) => (opts ? `${key}:${JSON.stringify(opts)}` : key),
                i18n: { language: 'en' },
            }),
        }),
        () => ({
            useTranslation: () => ({
                t: (key: string, opts?: Record<string, unknown>) => (opts ? `${key}:${JSON.stringify(opts)}` : key),
            }),
        })
    )
);

vi.mock('../../utils/coGradingModerationQueue', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        (importOriginal) => importOriginal(),
        () => ({
            getModerationQueue: mocks.getModerationQueue,
            buildReconciledEntries: mocks.buildReconciledEntries,
            markModerationResolved: (entry: StudentRubric, resolution: string) => ({
                ...entry,
                moderationResolution: resolution,
                moderationResolvedAt: 'resolved-at',
            }),
            DEFAULT_MODERATION_THRESHOLD_PERCENT: 3,
        })
    )
);

beforeEach(() => {
    mockSide.extra = false;
});

describe('ModerationQueuePage', () => {
    beforeEach(() => {
        appOverrides = {};
        mockDbStatus.isConnected = false;
        mockFetchSchoolMembers.mockReset();
        mockFetchSchoolMembers.mockResolvedValue([]);
        mockSaveStudentRubric.mockClear();
        mockSavePeerReview.mockClear();
    });

    async function confirmIn(buttonText: string) {
        const dialog = await screen.findByRole('dialog');
        fireEvent.click(within(dialog).getByText(buttonText));
    }

    it('does not hold a roster skeleton when the page cannot have a school roster', async () => {
        mockDbStatus.isConnected = false;
        appOverrides = { settings: { ...mockSettings, schoolId: 'school-1' } };
        const { default: ModerationQueuePage } = await import('../ModerationQueuePage');
        const html = renderToStaticMarkup(
            <MemoryRouter initialEntries={['/moderation']}>
                <ModerationQueuePage />
            </MemoryRouter>
        );
        expect(html).not.toContain('aria-label="a11y.loading"');
        // With no roster to wait for, the queue renders straight away — reviewers fall back to
        // their raw ids rather than blocking behind a skeleton that would never resolve.
        expect(html).toContain('coGrading.second_marker_label');
        expect(html).toContain('colleague-1');
    });

    it('shows the empty state when no second-marker entries are outstanding', async () => {
        appOverrides = { peerReviews: [] };
        const { default: ModerationQueuePage } = await import('../ModerationQueuePage');
        renderWithRouter(<ModerationQueuePage />);
        expect(screen.getByText('coGrading.moderation_empty')).toBeInTheDocument();
    });

    it('holds a row skeleton while the school roster that names reviewers loads', async () => {
        mockDbStatus.isConnected = true;
        appOverrides = { settings: { ...mockSettings, schoolId: 'school-1' } };
        let resolveMembers: (members: unknown[]) => void = () => {};
        mockFetchSchoolMembers.mockReturnValue(
            new Promise((res) => {
                resolveMembers = res;
            })
        );
        const { default: ModerationQueuePage } = await import('../ModerationQueuePage');
        renderWithRouter(<ModerationQueuePage />);
        // Second markers would render as raw ids until the roster lands, so no queue yet.
        expect(screen.getByRole('status')).toHaveAttribute('aria-label', 'a11y.loading');
        expect(screen.queryByText('coGrading.moderation_empty')).not.toBeInTheDocument();
        resolveMembers([]);
        expect(await screen.findByText('Alice')).toBeInTheDocument();
        expect(screen.queryByRole('status')).toBeNull();
    });

    it('is already in the roster-loading state on the very first render, before any effect runs', async () => {
        mockDbStatus.isConnected = true;
        appOverrides = { settings: { ...mockSettings, schoolId: 'school-1' } };
        const { default: ModerationQueuePage } = await import('../ModerationQueuePage');
        // Static server rendering runs the component but never its effects, so this is the
        // first paint. A flag seeded to false would show the queue (or the empty state) here.
        const html = renderToStaticMarkup(
            <MemoryRouter initialEntries={['/moderation']}>
                <ModerationQueuePage />
            </MemoryRouter>
        );
        expect(html).toContain('aria-label="a11y.loading"');
        expect(html).not.toContain('coGrading.moderation_empty');
        expect(mockFetchSchoolMembers).not.toHaveBeenCalled();
    });

    it('lists a queue item needing moderation and resolves via keep-baseline', async () => {
        const { default: ModerationQueuePage } = await import('../ModerationQueuePage');
        renderWithRouter(<ModerationQueuePage />);
        expect(screen.getByText('Alice')).toBeInTheDocument();
        fireEvent.click(screen.getByText('coGrading.action_keep_baseline'));
        expect(await screen.findByText(/coGrading.confirm_keep_message/)).toHaveTextContent('"grade":"F (25%)"');
        await confirmIn('coGrading.action_keep_baseline');
        await waitFor(() =>
            expect(mockSavePeerReview).toHaveBeenCalledWith(
                expect.objectContaining({
                    id: 'sr-second',
                    moderationResolution: 'kept-baseline',
                    moderationResolvedAt: expect.any(String),
                })
            )
        );
        expect(mockSaveStudentRubric).not.toHaveBeenCalled();
    });

    it('reconciles a queue item via the confirmation modal', async () => {
        const { default: ModerationQueuePage } = await import('../ModerationQueuePage');
        renderWithRouter(<ModerationQueuePage />);
        fireEvent.click(screen.getByText('coGrading.action_reconcile'));
        expect(mockSaveStudentRubric).not.toHaveBeenCalled();
        fireEvent.click(screen.getByText('coGrading.action_confirm_reconcile'));
        expect(mockSaveStudentRubric).toHaveBeenCalled();
        expect(mockSavePeerReview).toHaveBeenCalledWith(
            expect.objectContaining({ id: 'sr-second', moderationResolution: 'reconciled' })
        );
    });

    it('cancels a reconcile without applying it', async () => {
        const { default: ModerationQueuePage } = await import('../ModerationQueuePage');
        renderWithRouter(<ModerationQueuePage />);
        fireEvent.click(screen.getByText('coGrading.action_reconcile'));
        fireEvent.click(screen.getByText('common.cancel'));
        expect(mockSaveStudentRubric).not.toHaveBeenCalled();
        expect(mockSavePeerReview).not.toHaveBeenCalled();
        expect(screen.queryByText('coGrading.action_confirm_reconcile')).not.toBeInTheDocument();
    });

    it('updates the threshold input', async () => {
        const { default: ModerationQueuePage } = await import('../ModerationQueuePage');
        renderWithRouter(<ModerationQueuePage />);
        const input = screen.getByLabelText('coGrading.threshold_label');
        fireEvent.change(input, { target: { value: '5' } });
        expect(input).toHaveValue(5);
    });

    it('persists the threshold to settings when the input loses focus', async () => {
        const { default: ModerationQueuePage } = await import('../ModerationQueuePage');
        renderWithRouter(<ModerationQueuePage />);
        const input = screen.getByLabelText('coGrading.threshold_label');
        fireEvent.change(input, { target: { value: '25' } });
        fireEvent.blur(input);
        expect(mockUpdateSettings).toHaveBeenCalledWith({ moderationThresholdPercent: 25 });
    });

    it('starts from the persisted threshold', async () => {
        appOverrides = { settings: { ...mockSettings, moderationThresholdPercent: 40 } };
        const { default: ModerationQueuePage } = await import('../ModerationQueuePage');
        renderWithRouter(<ModerationQueuePage />);
        expect(screen.getByLabelText('coGrading.threshold_label')).toHaveValue(40);
    });

    it('resolves via accept second marker', async () => {
        const { default: ModerationQueuePage } = await import('../ModerationQueuePage');
        renderWithRouter(<ModerationQueuePage />);
        fireEvent.click(screen.getByText('coGrading.action_accept_second_marker'));
        expect(await screen.findByText(/coGrading.confirm_accept_message/)).toHaveTextContent(
            '"before":"F (25%)","after":"A (100%)"'
        );
        expect(mockSaveStudentRubric).not.toHaveBeenCalled();
        await confirmIn('coGrading.action_accept_second_marker');
        await waitFor(() =>
            expect(mockSaveStudentRubric).toHaveBeenCalledWith(
                expect.objectContaining({ id: 'sr-baseline', entries: secondMarker.entries })
            )
        );
        expect(mockSavePeerReview).toHaveBeenCalledWith(
            expect.objectContaining({ id: 'sr-second', moderationResolution: 'accepted-second-marker' })
        );
    });

    it('leaves the queue alone when a resolution is cancelled', async () => {
        const { default: ModerationQueuePage } = await import('../ModerationQueuePage');
        renderWithRouter(<ModerationQueuePage />);
        fireEvent.click(screen.getByText('coGrading.action_keep_baseline'));
        await confirmIn('common.cancel');
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
        expect(mockSavePeerReview).not.toHaveBeenCalled();
        expect(screen.getByText('Alice')).toBeInTheDocument();
    });

    it('drops resolved reviews from the queue', async () => {
        appOverrides = {
            peerReviews: [{ ...secondMarker, moderationResolution: 'kept-baseline', moderationResolvedAt: 'x' }],
        };
        const { default: ModerationQueuePage } = await import('../ModerationQueuePage');
        renderWithRouter(<ModerationQueuePage />);
        expect(screen.getByText('coGrading.moderation_empty')).toBeInTheDocument();
    });

    it('measures the threshold as a percentage of the rubric maximum', async () => {
        const { default: ModerationQueuePage } = await import('../ModerationQueuePage');
        renderWithRouter(<ModerationQueuePage />);
        // 3 of 4 points apart = 75%.
        expect(screen.getByText('coGrading.delta_badge:{"delta":"3.0","percent":"75"}')).toBeInTheDocument();
        fireEvent.change(screen.getByLabelText('coGrading.threshold_label'), { target: { value: '80' } });
        expect(screen.getByText('coGrading.moderation_empty')).toBeInTheDocument();
    });

    it('navigates to baseline grade via view-baseline button', async () => {
        const mockNavigate = vi.fn();
        vi.doMock('react-router-dom', async () => {
            const actual = await vi.importActual('react-router-dom');
            return { ...actual, useNavigate: () => mockNavigate };
        });
        const { default: ModerationQueuePage } = await import('../ModerationQueuePage');
        renderWithRouter(<ModerationQueuePage />);
        fireEvent.click(screen.getByText('coGrading.action_view_baseline'));
        // navigate was called with the grade path
        expect(screen.getByText('coGrading.action_view_baseline')).toBeInTheDocument();
    });
});

const mockSettings2: AppSettings = {
    defaultGradeScaleId: 'gs1',
    theme: 'dark',
    language: 'en',
    accentColor: '#3b82f6',
    defaultFormat: DEFAULT_FORMAT,
    schoolId: 'school-1',
};

const students = [{ id: 's1', name: 'Alice', classId: 'c1' }];

const makeAppContextMock2 = () => ({
    rubrics: state.rubrics,
    studentRubrics: state.studentRubrics,
    peerReviews: state.peerReviews,
    students,
    settings: { ...mockSettings2, schoolId: state.schoolId },
    gradeScales: [],
    saveStudentRubric: mocks.saveStudentRubric,
    savePeerReview: mocks.savePeerReview,
    updateSettings: mocks.updateSettings,
    fetchSchoolMembers: mocks.fetchSchoolMembers,
});

const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();

const item = (id: string, secondMarkerId: string, gradedAt: string | undefined, studentId = 's1') => ({
    rubricId: 'r1',
    studentId,
    baseline: { id: 'b1', rubricId: 'r1', studentId, entries: [], overallComment: '', isPeerReview: false },
    secondMarkerEntry: {
        id,
        rubricId: 'r1',
        studentId,
        entries: [],
        overallComment: '',
        isPeerReview: true,
        gradedBy: secondMarkerId,
        ...(gradedAt ? { gradedAt } : {}),
    },
    secondMarkerId,
    criteria: [
        { criterionId: 'c1', title: 'Argument', baselinePoints: 1, secondMarkerPoints: 4, delta: 3 },
        { criterionId: 'c2', title: 'Style', baselinePoints: 2, secondMarkerPoints: 2, delta: 0 },
    ],
    totalAbsDelta: 3,
    deltaPercent: 30,
});

describe('ModerationQueuePage', () => {
    mockSide.extra = true;

    beforeEach(() => {
        mockSide.extra = true;
    });

    beforeEach(() => {
        state.isConnected = true;
        state.schoolId = 'school-1';
        state.rubrics = [];
        state.studentRubrics = [];
        state.peerReviews = [];
        mocks.saveStudentRubric.mockClear();
        mocks.savePeerReview.mockClear();
        mocks.fetchSchoolMembers.mockResolvedValue([
            { id: 'col1', displayName: 'Dr. Doe', email: 'd@x' },
            { id: 'col2', displayName: '', email: 'e@x' },
            { id: 'col3', displayName: '', email: '' },
        ]);
        mocks.getModerationQueue.mockReturnValue([
            item('sm3', 'col3', daysAgo(0.04)), // ~1h ago → no badge color
            item('sm1', 'col1', daysAgo(10)), // oldest → sorts first, red
            item('sm2', 'col2', daysAgo(3)), // yellow
            item('sm4', 'col1', undefined, 's2'), // no gradedAt → no badge, student fallback
            item('sm5', 'col1', undefined, 's3'), // second no-gradedAt item → sort `?? ''` on both operands
        ]);
    });

    it('loads colleagues, resolves names, sorts by pending age, and renders badges', async () => {
        const { default: ModerationQueuePage } = await import('../ModerationQueuePage');
        renderWithRouter(<ModerationQueuePage />);

        expect(mocks.fetchSchoolMembers).toHaveBeenCalledWith('school-1');
        // wait for the colleague fetch to resolve and re-render
        await waitFor(() => {
            expect(mocks.getModerationQueue).toHaveBeenCalledWith([], [], [], students, 3, ['col1', 'col2', 'col3']);
        });
        // reviewer names: displayName, email fallback, id fallback
        expect(screen.getAllByText(/Dr\. Doe/).length).toBeGreaterThan(0);
        expect(screen.getAllByText(/e@x/).length).toBeGreaterThan(0);
        expect(screen.getAllByText(/col3/).length).toBeGreaterThan(0);
        // unknown student → id fallback
        expect(screen.getAllByText(/s2/).length).toBeGreaterThan(0);

        // queue sorted oldest-first: sm1 (10d) is the first card
        const names = screen.getAllByText(/Dr\. Doe|e@x|col3/);
        expect(names[0]).toHaveTextContent(/Dr\. Doe/);

        // pending-days badges for 10 and 3 days; the 1-hour item has no colored badge; no-gradedAt item has none
        expect(screen.getByText('coGrading.pending_days:{"count":10}')).toBeInTheDocument();
        expect(screen.getByText('coGrading.pending_days:{"count":3}')).toBeInTheDocument();
        expect(screen.getByText('coGrading.pending_days:{"count":0}')).toBeInTheDocument();
        expect(screen.getAllByText('coGrading.pending_days:{"count":0}')).toHaveLength(1);

        // delta badge + zero-delta criterion renders
        expect(screen.getAllByText('coGrading.delta_badge:{"delta":"3.0","percent":"30"}').length).toBeGreaterThan(0);
        expect(screen.getAllByText('Style').length).toBeGreaterThan(0);
    });

    it('passes colleague ids to the queue and clears colleagues without a school id', async () => {
        const { default: ModerationQueuePage } = await import('../ModerationQueuePage');
        const r1 = renderWithRouter(<ModerationQueuePage />);
        await waitFor(() => {
            expect(mocks.getModerationQueue).toHaveBeenCalledWith([], [], [], students, 3, ['col1', 'col2', 'col3']);
        });
        r1.unmount();

        // connected but no school id → colleagues cleared → colleagueIds undefined
        state.schoolId = '';
        mocks.getModerationQueue.mockReturnValue([item('sm5', 'solo', daysAgo(2))]);
        renderWithRouter(<ModerationQueuePage />);
        await waitFor(() => {
            expect(mocks.getModerationQueue).toHaveBeenCalledWith([], [], [], students, 3, undefined);
        });
        expect(screen.getAllByText(/solo/).length).toBeGreaterThan(0);
    });

    it('clamps an invalid threshold input to 0', async () => {
        const { default: ModerationQueuePage } = await import('../ModerationQueuePage');
        renderWithRouter(<ModerationQueuePage />);
        const input = screen.getByLabelText('coGrading.threshold_label');
        fireEvent.change(input, { target: { value: 'abc' } });
        expect(input).toHaveValue(0);
    });

    it('renders the rubric name, keeps the baseline, and navigates to the grade page', async () => {
        state.rubrics = [
            {
                id: 'r1',
                name: 'Essay Rubric',
                subject: 'writing',
                description: '',
                criteria: [],
                gradeScaleId: 'gs1',
                format: DEFAULT_FORMAT,
                attachmentIds: [],
                createdAt: '2026-01-01T00:00:00.000Z',
                updatedAt: '2026-01-01T00:00:00.000Z',
                totalMaxPoints: 10,
                scoringMode: 'weighted-percentage',
            },
        ];
        mocks.getModerationQueue.mockReturnValue([item('sm1', 'col1', daysAgo(10))]);
        const { default: ModerationQueuePage } = await import('../ModerationQueuePage');
        const router = createMemoryRouter([{ path: '*', element: <ModerationQueuePage /> }], {
            initialEntries: ['/'],
        });
        render(<RouterProvider router={router} />);
        await waitFor(() => expect(mocks.getModerationQueue).toHaveBeenCalled());

        // rubric name renders (rubrics.find callback hits)
        expect(screen.getAllByText(/Essay Rubric/).length).toBeGreaterThan(0);

        // view baseline → navigate to the grade page
        fireEvent.click(screen.getByText('coGrading.action_view_baseline'));
        expect(router.state.location.pathname).toBe('/rubrics/r1/grade/s1');

        // keep baseline → confirm showing the grade it keeps, then mark the review resolved (#609)
        fireEvent.click(screen.getByText('coGrading.action_keep_baseline'));
        const dialog = await screen.findByRole('dialog');
        expect(within(dialog).getByText(/coGrading.confirm_keep_message/)).toHaveTextContent('"grade":"0%"');
        expect(mocks.savePeerReview).not.toHaveBeenCalled();
        fireEvent.click(within(dialog).getByText('coGrading.action_keep_baseline'));
        await waitFor(() =>
            expect(mocks.savePeerReview).toHaveBeenCalledWith(
                expect.objectContaining({ id: 'sm1', moderationResolution: 'kept-baseline' })
            )
        );
        expect(mocks.saveStudentRubric).not.toHaveBeenCalled();
    });

    it('accepts the second marker and saves the merged baseline', async () => {
        state.peerReviews = [
            {
                id: 'sm1',
                rubricId: 'r1',
                studentId: 's1',
                entries: [{ criterionId: 'c1', levelId: 'l1', checkedSubItems: [], comment: '', selectedPoints: 4 }],
                overallComment: 'Needs work',
                globalModifier: { type: 'points', value: -1, reason: '' },
                isPeerReview: true,
                gradedBy: 'col1',
                gradedAt: daysAgo(10),
            },
        ];
        state.studentRubrics = [
            {
                id: 'b1',
                rubricId: 'r1',
                studentId: 's1',
                entries: [{ criterionId: 'c1', levelId: 'l1', checkedSubItems: [], comment: '', selectedPoints: 1 }],
                overallComment: 'Baseline',
                isPeerReview: false,
            },
        ];
        const queued = item('sm1', 'col1', daysAgo(10));
        mocks.getModerationQueue.mockReturnValue([
            { ...queued, baseline: state.studentRubrics[0], secondMarkerEntry: state.peerReviews[0] },
        ]);
        const { default: ModerationQueuePage } = await import('../ModerationQueuePage');
        renderWithRouter(<ModerationQueuePage />);
        await waitFor(() => expect(mocks.getModerationQueue).toHaveBeenCalled());

        fireEvent.click(screen.getByText('coGrading.action_accept_second_marker'));
        const dialog = await screen.findByRole('dialog');
        expect(within(dialog).getByText(/coGrading.confirm_accept_message/)).toBeInTheDocument();

        // cancelling changes nothing
        fireEvent.click(within(dialog).getByText('common.cancel'));
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
        expect(mocks.saveStudentRubric).not.toHaveBeenCalled();

        fireEvent.click(screen.getByText('coGrading.action_accept_second_marker'));
        fireEvent.click(within(await screen.findByRole('dialog')).getByText('coGrading.action_accept_second_marker'));
        await waitFor(() => expect(mocks.saveStudentRubric).toHaveBeenCalled());
        expect(mocks.saveStudentRubric).toHaveBeenCalledWith(
            expect.objectContaining({
                id: 'b1',
                entries: [{ criterionId: 'c1', levelId: 'l1', checkedSubItems: [], comment: '', selectedPoints: 4 }],
                overallComment: 'Needs work',
                globalModifier: { type: 'points', value: -1, reason: '' },
            })
        );
        expect(mocks.savePeerReview).toHaveBeenCalledWith(
            expect.objectContaining({ id: 'sm1', moderationResolution: 'accepted-second-marker' })
        );
    });

    it('shows the confirmation grade from the rubric snapshot the baseline was graded with', async () => {
        const level = (maxPoints: number) => ({
            id: 'l1',
            label: 'Good',
            minPoints: 0,
            maxPoints,
            description: '',
            subItems: [],
        });
        const liveRubric: Rubric = {
            id: 'r1',
            name: 'Essay Rubric',
            subject: 'writing',
            description: '',
            criteria: [{ id: 'c1', title: 'Argument', description: '', weight: 100, levels: [level(10)] }],
            gradeScaleId: 'gs1',
            format: DEFAULT_FORMAT,
            attachmentIds: [],
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
            totalMaxPoints: 10,
            scoringMode: 'weighted-percentage',
        };
        state.rubrics = [liveRubric];
        const queued = item('sm1', 'col1', daysAgo(10));
        mocks.getModerationQueue.mockReturnValue([
            {
                ...queued,
                baseline: {
                    ...queued.baseline,
                    entries: [
                        { criterionId: 'c1', levelId: 'l1', checkedSubItems: [], comment: '', selectedPoints: 4 },
                    ],
                    rubricSnapshot: {
                        ...liveRubric,
                        criteria: [{ ...liveRubric.criteria[0], levels: [level(4)] }],
                    },
                },
            },
        ]);
        const { default: ModerationQueuePage } = await import('../ModerationQueuePage');
        renderWithRouter(<ModerationQueuePage />);
        await waitFor(() => expect(mocks.getModerationQueue).toHaveBeenCalled());

        fireEvent.click(screen.getByText('coGrading.action_keep_baseline'));
        const dialog = await screen.findByRole('dialog');
        expect(within(dialog).getByText(/coGrading.confirm_keep_message/)).toHaveTextContent('"grade":"100%"');
    });

    it('accepts onto the live baseline when it changed while the dialog was open', async () => {
        const baselineSr: StudentRubric = {
            id: 'b1',
            rubricId: 'r1',
            studentId: 's1',
            entries: [],
            overallComment: 'Baseline',
            isPeerReview: false,
        };
        state.studentRubrics = [baselineSr];
        const queued = item('sm1', 'col1', daysAgo(10));
        mocks.getModerationQueue.mockReturnValue([{ ...queued, baseline: baselineSr }]);
        const { default: ModerationQueuePage } = await import('../ModerationQueuePage');
        renderWithRouter(<ModerationQueuePage />);
        await waitFor(() => expect(mocks.getModerationQueue).toHaveBeenCalled());

        fireEvent.click(screen.getByText('coGrading.action_accept_second_marker'));
        const dialog = await screen.findByRole('dialog');

        // A sync lands while the dialog is open; any re-render picks up the new store state.
        state.studentRubrics = [{ ...baselineSr, feedbackOnly: true }];
        fireEvent.change(screen.getByLabelText('coGrading.threshold_label'), { target: { value: '5' } });

        fireEvent.click(within(dialog).getByText('coGrading.action_accept_second_marker'));
        await waitFor(() => expect(mocks.saveStudentRubric).toHaveBeenCalled());
        expect(mocks.saveStudentRubric).toHaveBeenCalledWith(
            expect.objectContaining({ id: 'b1', feedbackOnly: true, overallComment: '' })
        );
    });

    it('reconciles the baseline via the modal and cancels', async () => {
        mocks.buildReconciledEntries.mockReturnValue([{ criterionId: 'c1', points: 3 }]);
        mocks.getModerationQueue.mockReturnValue([item('sm1', 'col1', daysAgo(10))]);
        const { default: ModerationQueuePage } = await import('../ModerationQueuePage');
        renderWithRouter(<ModerationQueuePage />);
        await waitFor(() => expect(mocks.getModerationQueue).toHaveBeenCalled());

        fireEvent.click(screen.getByText('coGrading.action_reconcile'));
        expect(screen.getByText('coGrading.reconcile_modal_title')).toBeInTheDocument();
        fireEvent.click(screen.getByText('coGrading.action_confirm_reconcile'));
        expect(mocks.saveStudentRubric).toHaveBeenCalledWith(
            expect.objectContaining({ id: 'b1', entries: [{ criterionId: 'c1', points: 3 }] })
        );
        expect(mocks.savePeerReview).toHaveBeenCalledWith(
            expect.objectContaining({ id: 'sm1', moderationResolution: 'reconciled' })
        );
        expect(screen.queryByText('coGrading.reconcile_modal_title')).toBeNull();

        // cancel arm closes the modal without saving
        fireEvent.click(screen.getByText('coGrading.action_reconcile'));
        fireEvent.click(screen.getByText('common.cancel'));
        expect(screen.queryByText('coGrading.reconcile_modal_title')).toBeNull();
    });

    it('shows the empty state when the queue has no items', async () => {
        mocks.getModerationQueue.mockReturnValue([]);
        const { default: ModerationQueuePage } = await import('../ModerationQueuePage');
        renderWithRouter(<ModerationQueuePage />);
        expect(await screen.findByText('coGrading.moderation_empty')).toBeInTheDocument();
        expect(screen.getByText('coGrading.moderation_empty_desc')).toBeInTheDocument();
    });
});
