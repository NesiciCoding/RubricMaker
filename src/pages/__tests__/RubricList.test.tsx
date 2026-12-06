import React from 'react';
import { screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderWithRouter } from '../../test-utils/renderWithProviders';
import { DEFAULT_FORMAT } from '../../types';
import { encodeRubricShareCode } from '../../utils/rubricImport';
import type { AppSettings, Class, Rubric, Student } from '../../types';

const mockRubric: Rubric = {
    id: 'r1',
    name: 'Essay Rubric',
    subject: 'English',
    description: 'A test rubric',
    criteria: [],
    gradeScaleId: 'gs1',
    format: DEFAULT_FORMAT,
    attachmentIds: [],
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
    totalMaxPoints: 100,
    scoringMode: 'weighted-percentage',
};

const mockSettings: AppSettings = {
    defaultGradeScaleId: 'gs1',
    theme: 'dark',
    language: 'en',
    accentColor: '#3b82f6',
    defaultFormat: DEFAULT_FORMAT,
};

const mockClass: Class = { id: 'c1', name: 'Class A' };
const mockStudent: Student = { id: 's1', name: 'Alice', classId: 'c1' };

const mockAddRubric = vi.fn(() => ({ ...mockRubric, id: 'new-r' }));
const mockUpdateRubric = vi.fn();
const mockDeleteRubric = vi.fn();
const mockCreateGroupStudentRubrics = vi.fn(() => [{ studentId: 's1' }]);
const mockNavigate = vi.fn();

// Stable refs to avoid infinite render loops via useMemo/useEffect deps.
const mockRubricsArr = [mockRubric];
const mockStudentsArr = [mockStudent];
const mockClassesArr = [mockClass];
const mockStudentRubricsArr: never[] = [];
const mockPeerReviewsArr: never[] = [];

const mockAppValue = {
    rubrics: mockRubricsArr,
    students: mockStudentsArr,
    classes: mockClassesArr,
    studentRubrics: mockStudentRubricsArr as unknown[],
    peerReviews: mockPeerReviewsArr as unknown[],
    settings: mockSettings,
    addRubric: mockAddRubric,
    updateRubric: mockUpdateRubric,
    deleteRubric: mockDeleteRubric,
    createGroupStudentRubrics: mockCreateGroupStudentRubrics,
    userTemplates: [],
};

vi.mock('../../context/AppContext', () => ({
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
}));

vi.mock('react-router-dom', async () => {
    const actual = await vi.importActual('react-router-dom');
    return { ...actual, useNavigate: () => mockNavigate };
});

vi.mock('../../hooks/useDbStatus', () => ({
    useDbStatus: () => ({ isConnected: false }),
}));

const mockShowToast = vi.hoisted(() =>
    vi.fn((_message: string, _type: string, _options: { durationMs: number; action: { onClick: () => void } }) => 42)
);
const mockDismissToast = vi.hoisted(() => vi.fn());
vi.mock('../../hooks/useToast', () => ({
    useToast: () => ({ showToast: mockShowToast, dismissToast: mockDismissToast }),
}));
const mockIsConnected = vi.hoisted(() => vi.fn(() => false));

vi.mock('../../services/database', () => ({
    storageSync: {
        isConnected: mockIsConnected,
        adapter: {
            fetchSharedRubrics: vi.fn().mockResolvedValue([]),
            fetchSchoolSharedRubrics: vi.fn().mockResolvedValue([]),
            fetchRubricShares: vi.fn().mockResolvedValue([]),
            shareRubricWithEmail: vi.fn(),
            unshareRubric: vi.fn(),
        },
    },
}));

vi.mock('@hello-pangea/dnd', () => ({
    DragDropContext: ({ children }: { children: React.ReactNode }) =>
        React.createElement(React.Fragment, null, children),
    Droppable: ({ children }: { children: (p: unknown) => React.ReactNode }) =>
        children({ innerRef: vi.fn(), droppableProps: {}, placeholder: null }),
    Draggable: ({ children }: { children: (p: unknown, s: unknown) => React.ReactNode }) =>
        children({ innerRef: vi.fn(), draggableProps: {}, dragHandleProps: {} }, { isDragging: false }),
}));

vi.mock('../../components/Rubric/ImportRubricModal', () => ({
    default: ({ onClose, onImport }: { onClose: () => void; onImport: (r: unknown) => void }) =>
        React.createElement(
            'div',
            { 'data-testid': 'import-modal' },
            React.createElement('button', { onClick: onClose }, 'Close Import'),
            React.createElement(
                'button',
                {
                    onClick: () =>
                        onImport({
                            name: 'Imported',
                            subject: 'Math',
                            description: '',
                            criteria: [],
                        }),
                },
                'Do Import'
            )
        ),
}));

vi.mock('../../components/CohortFilter', () => ({
    default: () => React.createElement('div', { 'data-testid': 'cohort-filter' }),
}));

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: string | Record<string, unknown>) => {
            if (typeof opts === 'string') return opts;
            if (opts && typeof opts === 'object') return `${key}:${JSON.stringify(opts)}`;
            return key;
        },
        i18n: { language: 'en' },
    }),
}));

let RubricListComp: React.ComponentType;

function renderPage() {
    return renderWithRouter(<RubricListComp />);
}

describe('RubricList', () => {
    beforeEach(async () => {
        mockAddRubric.mockClear();
        mockUpdateRubric.mockClear();
        mockDeleteRubric.mockClear();
        mockNavigate.mockClear();
        Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
        const mod = await import('../RubricList');
        RubricListComp = mod.default;
    });

    it('shows the empty state when there are no rubrics', async () => {
        // Temporarily override rubrics to empty for this test
        const orig = mockAppValue.rubrics;
        (mockAppValue as Record<string, unknown>).rubrics = [];
        renderPage();
        expect(screen.getByText('rubricList.no_rubrics')).toBeInTheDocument();
        (mockAppValue as Record<string, unknown>).rubrics = orig;
    });

    it('renders a rubric card', () => {
        renderPage();
        expect(screen.getByText('Essay Rubric')).toBeInTheDocument();
        // Subject appears in both the card and the subject filter select — use getAllByText.
        expect(screen.getAllByText('English').length).toBeGreaterThan(0);
    });

    it('filters rubrics by search text', () => {
        renderPage();
        const search = screen.getByPlaceholderText('rubricList.search_rubrics');
        fireEvent.change(search, { target: { value: 'No match' } });
        expect(screen.getByText('rubricList.no_rubrics')).toBeInTheDocument();
    });

    it('navigates to create a new rubric via the chooser', () => {
        renderPage();
        fireEvent.click(screen.getByText('rubricList.new_rubric'));
        expect(screen.getByText('rubricList.chooser_title')).toBeInTheDocument();
        fireEvent.click(screen.getByText('rubricList.chooser_blank_title'));
        expect(mockNavigate).toHaveBeenCalledWith('/rubrics/new');
        expect(screen.queryByText('rubricList.chooser_title')).not.toBeInTheDocument();
    });

    it('navigates to edit a rubric via the edit button', () => {
        renderPage();
        fireEvent.click(screen.getByTitle('rubricList.action_edit'));
        expect(mockNavigate).toHaveBeenCalledWith('/rubrics/r1');
    });

    it('duplicates a rubric', () => {
        renderPage();
        fireEvent.click(screen.getByTitle('rubricList.action_duplicate'));
        expect(mockAddRubric).toHaveBeenCalledWith(
            expect.objectContaining({ name: 'rubricList.copy_name:{"name":"Essay Rubric"}' })
        );
    });

    it('places a private copy right after its source and offers to open it (#707)', () => {
        const orig = mockAppValue.rubrics;
        (mockAppValue as Record<string, unknown>).rubrics = [
            { ...mockRubric, id: 'r1', sharing: { visibility: 'school', access: 'edit' }, displayOrder: 0 },
            { ...mockRubric, id: 'r2', name: 'Other Rubric', displayOrder: 1 },
        ];
        mockShowToast.mockClear();
        try {
            renderPage();
            fireEvent.click(screen.getAllByTitle('rubricList.action_duplicate')[0]);
            const copy = (mockAddRubric.mock.calls[0] as unknown[])[0] as Rubric;
            expect(copy.displayOrder).toBe(0.5);
            expect(copy).not.toHaveProperty('sharing');
            expect(mockUpdateRubric).not.toHaveBeenCalled();
            const [message, type, options] = mockShowToast.mock.calls[0];
            expect(message).toMatch(/^rubricList\.duplicated_toast/);
            expect(type).toBe('success');
            options.action.onClick();
            expect(mockNavigate).toHaveBeenCalledWith('/rubrics/new-r');
        } finally {
            (mockAppValue as Record<string, unknown>).rubrics = orig;
        }
    });

    it('names every card action and keeps a long title from crowding them out (#711)', () => {
        const orig = mockAppValue.rubrics;
        const longName = 'Beoordelingsrubric voor argumentatieve betogen in de bovenbouw havo en vwo';
        (mockAppValue as Record<string, unknown>).rubrics = [{ ...mockRubric, name: longName }];
        try {
            renderPage();
            for (const name of [
                'tooltips.copy_share_code',
                'tooltips.share_preview',
                'voTrack.differentiate_title',
                'rubricList.action_duplicate',
                'rubricList.action_edit',
                'rubricList.action_delete',
            ]) {
                expect(screen.getByRole('button', { name })).toBeInTheDocument();
            }
            const title = screen.getByRole('heading', { name: longName });
            expect(title).toHaveAttribute('title', longName);
            expect(title).not.toHaveClass('truncate');
            const actions = screen.getByRole('button', { name: 'rubricList.action_delete' }).parentElement!;
            expect(actions.style.flexWrap).toBe('wrap');
        } finally {
            (mockAppValue as Record<string, unknown>).rubrics = orig;
        }
    });

    it('imports a share code with its scoring settings, keeping its grade scale only if it exists here (#699)', () => {
        (mockAppValue as Record<string, unknown>).gradeScales = [
            { id: 'gs-here', name: 'Here', type: 'letter', ranges: [] },
        ];
        try {
            renderPage();
            const importCode = (gradeScaleId: string) => {
                fireEvent.click(screen.getByText('rubricList.code_import_button'));
                fireEvent.change(screen.getByPlaceholderText('tooltips.paste_share_code'), {
                    target: {
                        value: `\n  ${encodeRubricShareCode({ ...mockRubric, gradeScaleId, scoringMode: 'total-points', totalMaxPoints: 30 })}\n`,
                    },
                });
                fireEvent.click(screen.getByText('rubricList.code_import_submit'));
            };
            importCode('gs-here');
            expect(mockAddRubric).toHaveBeenLastCalledWith(
                expect.objectContaining({ gradeScaleId: 'gs-here', scoringMode: 'total-points', totalMaxPoints: 30 })
            );
            importCode('gs-elsewhere');
            expect(mockAddRubric).toHaveBeenLastCalledWith(
                expect.objectContaining({ gradeScaleId: mockSettings.defaultGradeScaleId })
            );
        } finally {
            delete (mockAppValue as Record<string, unknown>).gradeScales;
        }
    });

    it('imports a tiered share code with its tiers and bands', () => {
        const tiered = {
            tiers: [{ id: 't1', year: 'jaar-1' as const, track: 'havo' as const, label: 'Havo' }],
            bands: [
                { id: 'io', code: 'IO', label: 'In ontwikkeling', points: 0 },
                { id: 'b', code: 'B', label: 'Beheerst', points: 1 },
            ],
        };
        renderPage();
        fireEvent.click(screen.getByText('rubricList.code_import_button'));
        fireEvent.change(screen.getByPlaceholderText('tooltips.paste_share_code'), {
            target: { value: encodeRubricShareCode({ ...mockRubric, tiered }) },
        });
        fireEvent.click(screen.getByText('rubricList.code_import_submit'));
        expect(mockAddRubric).toHaveBeenLastCalledWith(expect.objectContaining({ tiered }));
    });

    it('deletes a rubric after confirming, at the latest when the page is left', async () => {
        const { unmount } = renderPage();
        await act(async () => {
            fireEvent.click(screen.getByTitle('rubricList.action_delete'));
        });
        const confirmBtn = screen.getByText('common.delete');
        await act(async () => {
            fireEvent.click(confirmBtn);
        });
        expect(screen.queryByTitle('rubricList.action_delete')).not.toBeInTheDocument();
        unmount();
        expect(mockDeleteRubric).toHaveBeenCalledWith('r1');
    });

    describe('undoable rubric delete (#683)', () => {
        async function confirmDelete() {
            await act(async () => {
                fireEvent.click(screen.getByTitle('rubricList.action_delete'));
            });
            expect(screen.getByText(/^rubricList\.delete_rubric_warning/)).toHaveTextContent('"count":0');
            await act(async () => {
                fireEvent.click(screen.getByText('common.delete'));
            });
        }

        beforeEach(() => {
            vi.useFakeTimers();
            mockShowToast.mockClear();
            mockDismissToast.mockClear();
        });
        afterEach(() => {
            vi.useRealTimers();
        });

        it('hides the rubric at once and deletes it, grades included, when the Undo toast runs out', async () => {
            renderPage();
            await confirmDelete();
            expect(screen.queryByText('Essay Rubric')).not.toBeInTheDocument();
            expect(mockDeleteRubric).not.toHaveBeenCalled();
            const [, , options] = mockShowToast.mock.calls[0];
            expect(options.durationMs).toBe(8000);
            act(() => {
                vi.advanceTimersByTime(8000);
            });
            expect(mockDeleteRubric).toHaveBeenCalledWith('r1');
        });

        it('brings the rubric back and never deletes it when Undo is pressed', async () => {
            const { unmount } = renderPage();
            await confirmDelete();
            const [, , options] = mockShowToast.mock.calls[0];
            act(() => options.action.onClick());
            expect(screen.getByText('Essay Rubric')).toBeInTheDocument();
            act(() => {
                vi.advanceTimersByTime(10000);
            });
            unmount();
            expect(mockDeleteRubric).not.toHaveBeenCalled();
        });

        it('closes the Undo toast once leaving the page has committed the delete', async () => {
            const { unmount } = renderPage();
            await confirmDelete();
            expect(mockDismissToast).not.toHaveBeenCalled();
            unmount();
            expect(mockDeleteRubric).toHaveBeenCalledWith('r1');
            expect(mockDismissToast).toHaveBeenCalledWith(42);
        });

        it('keeps reordering on while a rubric is hidden pending deletion', async () => {
            const original = mockAppValue.rubrics;
            mockAppValue.rubrics = [original[0], { ...original[0], id: 'r2', name: 'Other Rubric' }];
            try {
                renderPage();
                expect(screen.getAllByLabelText('folders.drag_handle')).toHaveLength(2);
                await act(async () => {
                    fireEvent.click(screen.getAllByTitle('rubricList.action_delete')[0]);
                });
                await act(async () => {
                    fireEvent.click(screen.getByText('common.delete'));
                });
                expect(screen.getByText('Other Rubric')).toBeInTheDocument();
                // The hidden rubric keeps its slot (reorderWithin), so the one left can still be dragged.
                expect(screen.getAllByLabelText('folders.drag_handle')).toHaveLength(1);
            } finally {
                mockAppValue.rubrics = original;
            }
        });

        it('queues the deletes for the next session when a connected tab is closed', async () => {
            localStorage.removeItem('rm_pending_sync');
            mockIsConnected.mockReturnValue(true);
            mockAppValue.studentRubrics = [
                { id: 'sr1', rubricId: 'r1' },
                { id: 'sr2', rubricId: 'other' },
            ];
            mockAppValue.peerReviews = [{ id: 'pr1', rubricId: 'r1' }];
            try {
                renderPage();
                await act(async () => {
                    fireEvent.click(screen.getByTitle('rubricList.action_delete'));
                });
                await act(async () => {
                    fireEvent.click(screen.getByText('common.delete'));
                });
                act(() => {
                    window.dispatchEvent(new Event('pagehide'));
                });
                const queued = JSON.parse(localStorage.getItem('rm_pending_sync') ?? '[]').map(
                    (q: { entity: string; action: string; entityId: string }) => `${q.entity}:${q.action}:${q.entityId}`
                );
                expect(queued).toEqual(['rubric:delete:r1', 'studentRubric:delete:sr1', 'peerReview:delete:pr1']);
                expect(mockDeleteRubric).toHaveBeenCalledWith('r1');
            } finally {
                mockIsConnected.mockReturnValue(false);
                mockAppValue.studentRubrics = mockStudentRubricsArr;
                mockAppValue.peerReviews = mockPeerReviewsArr;
                localStorage.removeItem('rm_pending_sync');
            }
        });

        it('commits a pending delete when the tab is closed or reloaded', async () => {
            const { unmount } = renderPage();
            await confirmDelete();
            expect(mockDeleteRubric).not.toHaveBeenCalled();
            act(() => {
                window.dispatchEvent(new Event('pagehide'));
            });
            expect(mockDeleteRubric).toHaveBeenCalledTimes(1);
            expect(mockDeleteRubric).toHaveBeenCalledWith('r1');
            act(() => {
                vi.advanceTimersByTime(10000);
            });
            unmount();
            expect(mockDeleteRubric).toHaveBeenCalledTimes(1);
        });
    });

    it('copies the share code to clipboard', async () => {
        renderPage();
        fireEvent.click(screen.getByTitle('tooltips.copy_share_code'));
        expect(navigator.clipboard.writeText).toHaveBeenCalled();
    });

    it('copies the preview link to clipboard', () => {
        renderPage();
        fireEvent.click(screen.getByTitle('tooltips.share_preview'));
        expect(navigator.clipboard.writeText).toHaveBeenCalled();
    });

    it('opens and closes the import modal', () => {
        renderPage();
        fireEvent.click(screen.getByText('rubricList.import_rubric'));
        expect(screen.getByTestId('import-modal')).toBeInTheDocument();
        fireEvent.click(screen.getByText('Close Import'));
        expect(screen.queryByTestId('import-modal')).not.toBeInTheDocument();
    });

    it('imports a rubric and navigates to the builder', () => {
        renderPage();
        fireEvent.click(screen.getByText('rubricList.import_rubric'));
        fireEvent.click(screen.getByText('Do Import'));
        expect(mockAddRubric).toHaveBeenCalledWith(expect.objectContaining({ name: 'Imported' }));
        expect(mockNavigate).toHaveBeenCalledWith('/rubrics/new-r');
    });

    it('opens the code import modal and closes it', () => {
        renderPage();
        fireEvent.click(screen.getByText('rubricList.code_import_button'));
        expect(screen.getByPlaceholderText('tooltips.paste_share_code')).toBeInTheDocument();
        // Close via aria-label — the code import close button is the only one rendered here.
        fireEvent.click(screen.getByLabelText('common.close'));
        expect(screen.queryByPlaceholderText('Paste share code here…')).not.toBeInTheDocument();
    });

    it('opens the differentiate modal and closes it', () => {
        renderPage();
        fireEvent.click(screen.getByTitle('voTrack.differentiate_title'));
        expect(screen.getByText('voTrack.differentiate_title')).toBeInTheDocument();
        fireEvent.click(screen.getByText('common.cancel'));
        expect(screen.queryByText('voTrack.differentiate_action')).not.toBeInTheDocument();
    });

    it('opens the group grading modal and shows the student list', () => {
        renderPage();
        fireEvent.click(screen.getByText('rubricList.action_group_grade'));
        expect(screen.getByText('rubricList.group_grade_title')).toBeInTheDocument();
        // The student should appear as a selectable checkbox row (also in Topbar dropdown).
        expect(screen.getAllByText('Alice').length).toBeGreaterThan(0);
        // The start button renders (with count=0 before any selection).
        expect(screen.getByText(/rubricList.group_grade_start_btn/)).toBeInTheDocument();
    });
});
