import React from 'react';
import { screen, fireEvent, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderWithRouter } from '../../test-utils/renderWithProviders';
import { DEFAULT_FORMAT } from '../../types';
import type { AppSettings, Class, EssayAssignment, EssaySubmission, Rubric, Student } from '../../types';

const mockSettings: AppSettings = {
    defaultGradeScaleId: 'gs1',
    theme: 'dark',
    language: 'en',
    accentColor: '#3b82f6',
    defaultFormat: DEFAULT_FORMAT,
};

const mockClasses: Class[] = [{ id: 'c1', name: 'Class A' }];
const mockStudents: Student[] = [{ id: 's1', name: 'Alice', classId: 'c1' }];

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
    totalMaxPoints: 0,
    scoringMode: 'weighted-percentage',
};

const mockAssignment: EssayAssignment = {
    rubricId: 'r1',
    studentId: 's1',
    teacherKey: 'tk1',
    title: 'My Essay',
    readOnlyAfterSubmit: true,
    createdAt: '2024-01-01T00:00:00Z',
};

const mockSubmission: EssaySubmission = {
    id: 'sub1',
    assignmentRubricId: 'r1',
    assignmentStudentId: 's1',
    teacherKey: 'tk1',
    contentHtml: '<p>hi</p>',
    wordCount: 1,
    submittedAt: '2024-01-02T00:00:00Z',
};

const mockNavigate = vi.fn();
const mockDeleteEssayGroup = vi.fn();
const mockUpdateEssayGroup = vi.fn();
const mockAddFolder = vi.fn();
const mockUpdateFolder = vi.fn();
const mockDeleteFolder = vi.fn();

let appOverrides: Record<string, unknown> = {};

// Stands in for the drag machinery so a test can start a drag and end it with a given reason.
const dnd = vi.hoisted(() => ({
    onDragEnd: null as unknown as (r: unknown) => void,
    onBeforeCapture: null as unknown as () => void,
}));

vi.mock('@hello-pangea/dnd', () => ({
    DragDropContext: ({
        children,
        onBeforeCapture,
        onDragEnd,
    }: {
        children: React.ReactNode;
        onBeforeCapture: () => void;
        onDragEnd: (r: unknown) => void;
    }) => {
        dnd.onDragEnd = onDragEnd;
        dnd.onBeforeCapture = onBeforeCapture;
        return React.createElement(React.Fragment, null, children);
    },
    Droppable: ({ children }: { children: (p: unknown, s: unknown) => React.ReactNode }) =>
        children({ innerRef: vi.fn(), droppableProps: {}, placeholder: null }, { isDraggingOver: false }),
    Draggable: ({ children }: { children: (p: unknown, s: unknown) => React.ReactNode }) =>
        children({ innerRef: vi.fn(), draggableProps: {}, dragHandleProps: {} }, { isDragging: false }),
}));

vi.mock('react-router-dom', async () => {
    const actual = await vi.importActual('react-router-dom');
    return { ...actual, useNavigate: () => mockNavigate };
});

const makeAppContextMock = () => ({
    essayAssignments: [mockAssignment],
    essaySubmissions: [mockSubmission],
    rubrics: [mockRubric],
    deleteEssayGroup: mockDeleteEssayGroup,
    updateEssayGroup: mockUpdateEssayGroup,
    folders: [] as { id: string; name: string; kind: string; createdAt: string }[],
    addFolder: mockAddFolder,
    updateFolder: mockUpdateFolder,
    deleteFolder: mockDeleteFolder,
    students: mockStudents,
    classes: mockClasses,
    settings: mockSettings,
    studentRubrics: [],
    ...appOverrides,
});
vi.mock('../../context/AppContext', () => ({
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
}));

let mockOnlineSubmissions = new Map<string, Set<string>>();
vi.mock('../../hooks/useOnlineEssaySubmissions', () => ({
    useOnlineEssaySubmissions: () => mockOnlineSubmissions,
}));

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: Record<string, unknown>) => (opts ? `${key}:${JSON.stringify(opts)}` : key),
        i18n: { language: 'en' },
    }),
}));

vi.mock('../../hooks/useDbStatus', () => ({
    useDbStatus: () => ({ isConnected: false, status: 'idle', lastSyncAt: null, userId: null, currentUser: null }),
}));

vi.mock('../../services/database', () => ({
    loadSupabaseConfig: vi.fn(() => null),
}));

describe('EssayListPage', () => {
    beforeEach(() => {
        appOverrides = {};
        mockOnlineSubmissions = new Map();
        mockNavigate.mockClear();
        mockDeleteEssayGroup.mockClear();
        mockUpdateEssayGroup.mockClear();
        mockAddFolder.mockClear();
        mockDeleteFolder.mockClear();
    });

    it('shows the empty state when there are no essays', async () => {
        appOverrides = { essayAssignments: [] };
        const { default: EssayListPage } = await import('../EssayListPage');
        renderWithRouter(<EssayListPage />);
        expect(screen.getByText('essays.no_essays')).toBeInTheDocument();
    });

    it('lists an essay group and navigates to edit it', async () => {
        const { default: EssayListPage } = await import('../EssayListPage');
        renderWithRouter(<EssayListPage />);
        expect(screen.getByText('My Essay')).toBeInTheDocument();
        // The edit button calls navigate(); the monitor action is a <Link> and doesn't.
        fireEvent.click(screen.getAllByText('tests.action_edit')[0]);
        expect(mockNavigate).toHaveBeenCalledWith('/essays/tk1');
    });

    it('navigates to the new essay builder', async () => {
        const { default: EssayListPage } = await import('../EssayListPage');
        renderWithRouter(<EssayListPage />);
        fireEvent.click(screen.getByText('essays.new_essay'));
        expect(mockNavigate).toHaveBeenCalledWith('/essays/new');
    });

    it('deletes an essay group after confirming', async () => {
        const { default: EssayListPage } = await import('../EssayListPage');
        renderWithRouter(<EssayListPage />);
        // handleDelete() awaits confirm() — act flushes the resulting state update.
        await act(async () => {
            fireEvent.click(screen.getByTitle('tests.action_delete'));
        });
        // ConfirmDialog uses t('common.delete') as the confirmLabel (our mock returns the key).
        const confirmBtn = screen.getByText('common.delete');
        expect(confirmBtn).toBeInTheDocument();
        // Clicking confirm resolves the useConfirm() Promise; act flushes the continuation.
        await act(async () => {
            fireEvent.click(confirmBtn);
        });
        expect(mockDeleteEssayGroup).toHaveBeenCalledWith('tk1');
    });

    it('says how many submissions go with the essay in the delete dialog (#710)', async () => {
        const { default: EssayListPage } = await import('../EssayListPage');
        renderWithRouter(<EssayListPage />);
        await act(async () => {
            fireEvent.click(screen.getByTitle('tests.action_delete'));
        });
        expect(screen.getByText(/^essays\.delete_essay_warning/)).toHaveTextContent('"count":1');
    });

    it('counts online hand-ins in the delete dialog the same way as the group card (#710)', async () => {
        appOverrides = { essaySubmissions: [] };
        mockOnlineSubmissions = new Map([['tk1', new Set(['s1'])]]);
        const { default: EssayListPage } = await import('../EssayListPage');
        renderWithRouter(<EssayListPage />);
        expect(screen.getByText('1/1')).toBeInTheDocument();
        await act(async () => {
            fireEvent.click(screen.getByTitle('tests.action_delete'));
        });
        expect(screen.getByText(/^essays\.delete_essay_warning/)).toHaveTextContent('"count":1');
    });
});

describe('EssayListPage folders', () => {
    const folder = { id: 'f1', name: 'Term 1', kind: 'essay', createdAt: '2024-01-01T00:00:00Z' };
    const secondEssay: EssayAssignment = {
        ...mockAssignment,
        studentId: 's2',
        teacherKey: 'tk2',
        title: 'Second Essay',
    };

    beforeEach(() => {
        appOverrides = {};
        mockOnlineSubmissions = new Map();
        mockAddFolder.mockReset();
        mockUpdateFolder.mockReset();
        mockDeleteFolder.mockReset();
    });

    it('counts the essays in a folder and filters the list when its tile is clicked', async () => {
        appOverrides = {
            essayAssignments: [{ ...mockAssignment, folderId: 'f1' }, secondEssay],
            folders: [folder],
        };
        const { default: EssayListPage } = await import('../EssayListPage');
        renderWithRouter(<EssayListPage />);

        expect(screen.getByText('folders.items_count:{"count":1}')).toBeInTheDocument();
        expect(screen.getByText('Second Essay')).toBeInTheDocument();

        fireEvent.click(screen.getByText('Term 1'));

        expect(screen.getByText('My Essay')).toBeInTheDocument();
        expect(screen.queryByText('Second Essay')).not.toBeInTheDocument();
    });

    it('says the folder is empty instead of showing the list-wide empty state', async () => {
        appOverrides = { essayAssignments: [secondEssay], folders: [folder] };
        const { default: EssayListPage } = await import('../EssayListPage');
        renderWithRouter(<EssayListPage />);

        fireEvent.click(screen.getByText('Term 1'));

        expect(screen.getByText('folders.empty')).toBeInTheDocument();
        expect(screen.queryByText('essays.no_essays')).not.toBeInTheDocument();
    });

    it('creates an essay folder from the folder bar', async () => {
        mockAddFolder.mockReturnValue({ ...folder, id: 'f-new', name: 'Term 2' });
        const { default: EssayListPage } = await import('../EssayListPage');
        renderWithRouter(<EssayListPage />);

        fireEvent.click(screen.getByText('folders.new_folder'));
        fireEvent.change(screen.getByLabelText('folders.folder_name'), { target: { value: 'Term 2' } });
        fireEvent.click(screen.getByText('folders.create'));

        // The kind keeps the essay tree separate from the rubric and test trees.
        expect(mockAddFolder).toHaveBeenCalledWith({ name: 'Term 2', kind: 'essay', displayOrder: 0 });
    });

    it('creates a subfolder inside the folder that is open and shows its path', async () => {
        appOverrides = { folders: [folder] };
        mockAddFolder.mockReturnValue({ ...folder, id: 'f-sub', name: 'Drafts', parentId: 'f1' });
        const { default: EssayListPage } = await import('../EssayListPage');
        renderWithRouter(<EssayListPage />);

        fireEvent.click(screen.getByText('Term 1'));
        expect(screen.getByRole('navigation', { name: 'folders.path_label' })).toBeInTheDocument();
        fireEvent.click(screen.getByText('folders.new_subfolder'));
        fireEvent.change(screen.getByLabelText('folders.folder_name'), { target: { value: 'Drafts' } });
        fireEvent.click(screen.getByText('folders.create'));

        expect(mockAddFolder).toHaveBeenCalledWith({ name: 'Drafts', kind: 'essay', parentId: 'f1', displayOrder: 0 });
    });

    it('moves a folder into another folder from its tile menu', async () => {
        const term2 = { ...folder, id: 'f2', name: 'Term 2' };
        appOverrides = { folders: [folder, term2] };
        const { default: EssayListPage } = await import('../EssayListPage');
        renderWithRouter(<EssayListPage />);

        fireEvent.click(screen.getAllByRole('button', { name: 'folders.move_to' })[1]);
        fireEvent.click(screen.getByRole('menuitem', { name: 'Term 1' }));

        expect(mockUpdateFolder).toHaveBeenCalledWith(expect.objectContaining({ id: 'f2', parentId: 'f1' }));
    });

    it('files an essay group on a real drop over a folder tile but not on a cancelled drag', async () => {
        const { default: EssayListPage } = await import('../EssayListPage');
        renderWithRouter(<EssayListPage />);

        const tile = document.createElement('div');
        tile.setAttribute('data-drop-folder-id', 'f1');
        const label = document.createElement('span');
        tile.appendChild(label);
        document.body.appendChild(tile);
        // jsdom has no layout, and with it no elementFromPoint at all; stand in for the hit test.
        Object.defineProperty(document, 'elementFromPoint', {
            configurable: true,
            writable: true,
            value: () => label,
        });

        const dragOntoTile = () => {
            act(() => dnd.onBeforeCapture());
            act(() => {
                window.dispatchEvent(new MouseEvent('mousemove', { clientX: 5, clientY: 5 }));
            });
        };

        // Escape ends the drag with reason CANCEL and a null destination; the pointer is still there.
        dragOntoTile();
        act(() => {
            dnd.onDragEnd({ source: { index: 0, droppableId: 'essay-list' }, destination: null, reason: 'CANCEL' });
        });
        expect(mockUpdateEssayGroup).not.toHaveBeenCalled();

        dragOntoTile();
        act(() => {
            dnd.onDragEnd({ source: { index: 0, droppableId: 'essay-list' }, destination: null, reason: 'DROP' });
        });
        expect(mockUpdateEssayGroup).toHaveBeenCalledWith('tk1', { folderId: 'f1' });

        Reflect.deleteProperty(document, 'elementFromPoint');
        tile.remove();
    });

    it('files an essay group from its own Move to menu and takes it out again from the All crumb', async () => {
        appOverrides = { essayAssignments: [mockAssignment], folders: [folder] };
        const { default: EssayListPage } = await import('../EssayListPage');
        const view = renderWithRouter(<EssayListPage />);

        // The tile's menu comes first; the card's follows.
        fireEvent.click(screen.getAllByRole('button', { name: 'folders.move_to' })[1]);
        fireEvent.click(screen.getByRole('menuitem', { name: 'Term 1' }));
        expect(mockUpdateEssayGroup).toHaveBeenCalledWith('tk1', { folderId: 'f1' });

        view.unmount();
        mockUpdateEssayGroup.mockClear();
        appOverrides = { essayAssignments: [{ ...mockAssignment, folderId: 'f1' }], folders: [folder] };
        renderWithRouter(<EssayListPage />);
        fireEvent.click(screen.getByText('Term 1'));
        act(() => {
            dnd.onDragEnd({
                source: { index: 0, droppableId: 'essay-list' },
                destination: { index: 0, droppableId: 'folder-drop:__root__' },
                reason: 'DROP',
            });
        });
        expect(mockUpdateEssayGroup).toHaveBeenCalledWith('tk1', { folderId: undefined });
    });

    it('reorders inside a folder, and a keyboard drop on a folder files instead of reordering', async () => {
        const third: EssayAssignment = { ...mockAssignment, studentId: 's3', teacherKey: 'tk3', title: 'Third' };
        appOverrides = {
            essayAssignments: [
                { ...mockAssignment, folderId: 'f1', displayOrder: 0 },
                { ...secondEssay, displayOrder: 1 },
                { ...third, folderId: 'f1', displayOrder: 2 },
            ],
            folders: [folder],
        };
        const { default: EssayListPage } = await import('../EssayListPage');
        renderWithRouter(<EssayListPage />);
        fireEvent.click(screen.getByText('Term 1'));

        act(() => {
            dnd.onDragEnd({
                source: { index: 1, droppableId: 'essay-list' },
                destination: { index: 0, droppableId: 'essay-list' },
                reason: 'DROP',
            });
        });
        // tk3 and tk1 swap slots 0 and 2; tk2, outside the folder, keeps slot 1.
        expect(mockUpdateEssayGroup).toHaveBeenCalledTimes(2);
        expect(mockUpdateEssayGroup).toHaveBeenCalledWith('tk3', { displayOrder: 0 });
        expect(mockUpdateEssayGroup).toHaveBeenCalledWith('tk1', { displayOrder: 2 });

        mockUpdateEssayGroup.mockClear();
        fireEvent.click(screen.getByRole('button', { name: /folders.all/ }));
        act(() => {
            dnd.onDragEnd({
                source: { index: 1, droppableId: 'essay-list' },
                destination: { index: 0, droppableId: 'folder-drop:f1' },
                reason: 'DROP',
            });
        });
        expect(mockUpdateEssayGroup).toHaveBeenCalledTimes(1);
        expect(mockUpdateEssayGroup).toHaveBeenCalledWith('tk2', { folderId: 'f1' });
    });

    it('deletes a folder without touching the essays inside it', async () => {
        appOverrides = {
            essayAssignments: [{ ...mockAssignment, folderId: 'f1' }],
            folders: [folder],
        };
        const { default: EssayListPage } = await import('../EssayListPage');
        renderWithRouter(<EssayListPage />);

        fireEvent.click(screen.getByLabelText('folders.delete'));
        await act(async () => {
            fireEvent.click(screen.getByText('common.delete'));
        });

        expect(mockDeleteFolder).toHaveBeenCalledWith('f1', 'essay');
        expect(mockDeleteEssayGroup).not.toHaveBeenCalled();
    });
});

function makeAssignment(
    id: string,
    teacherKey: string,
    studentId: string,
    opts: Partial<EssayAssignment> = {}
): EssayAssignment {
    return {
        rubricId: 'r1',
        studentId,
        teacherKey,
        title: `Essay ${id}`,
        readOnlyAfterSubmit: true,
        createdAt: '2024-01-01T00:00:00Z',
        ...opts,
    };
}

function makeSubmission(id: string, teacherKey: string, studentId: string): EssaySubmission {
    return {
        id,
        assignmentRubricId: 'r1',
        assignmentStudentId: studentId,
        teacherKey,
        contentHtml: '<p>hi</p>',
        wordCount: 1,
        submittedAt: '2024-01-02T00:00:00Z',
    };
}

const mockApp: Record<string, unknown> = {
    essayAssignments: [],
    essaySubmissions: [],
    rubrics: [mockRubric],
    classes: [],
    students: [],
    settings: mockSettings,
    studentRubrics: [],
    deleteEssayGroup: mockDeleteEssayGroup,
    updateEssayGroup: mockUpdateEssayGroup,
};

let PageComp: React.ComponentType;

function loadPage() {
    return renderWithRouter(<PageComp />);
}

describe('EssayListPage', () => {
    beforeEach(async () => {
        mockNavigate.mockClear();
        mockDeleteEssayGroup.mockClear();
        mockUpdateEssayGroup.mockClear();
        dnd.onDragEnd = null as unknown as (r: unknown) => void;
        appOverrides = mockApp;
        mockApp.essayAssignments = [];
        mockApp.essaySubmissions = [];
        mockApp.classes = [];
        mockApp.students = [];
        const mod = await import('../EssayListPage');
        PageComp = mod.default;
    });

    it('groups assignments by teacher key and renders the progress bar', () => {
        mockApp.students = [
            { id: 's1', name: 'Alice', classId: 'c1' },
            { id: 's2', name: 'Bob', classId: 'c1' },
        ];
        mockApp.essayAssignments = [makeAssignment('a1', 'tk1', 's1'), makeAssignment('a2', 'tk1', 's2')];
        mockApp.essaySubmissions = [makeSubmission('sub1', 'tk1', 's1')];
        loadPage();
        // One group with two rows — the title renders once.
        expect(screen.getAllByText('Essay a1').length).toBeGreaterThan(0);
        expect(screen.queryByText('Essay a2')).not.toBeInTheDocument();
        // 1 of 2 submitted → 50% progress.
        expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('50');
        // Edit icon, primary edit, and monitor link all target the group.
        fireEvent.click(screen.getByLabelText('tests.action_edit'));
        expect(mockNavigate).toHaveBeenLastCalledWith('/essays/tk1');
        fireEvent.click(screen.getByText('tests.action_edit'));
        expect(mockNavigate).toHaveBeenLastCalledWith('/essays/tk1');
        expect(screen.getByRole('link', { name: /essays.action_monitor/ })).toHaveAttribute(
            'href',
            '/essays/tk1/monitor'
        );
        expect(mockNavigate).toHaveBeenCalledTimes(2);
    });

    it('filters groups by cohort year', () => {
        mockApp.classes = [
            { id: 'c1', name: 'Class A', year: 'jaar-1' },
            { id: 'c2', name: 'Class B', year: 'jaar-2' },
        ];
        mockApp.students = [
            { id: 's1', name: 'Alice', classId: 'c1' },
            { id: 's2', name: 'Bob', classId: 'c2' },
        ];
        mockApp.essayAssignments = [makeAssignment('a1', 'tk1', 's1'), makeAssignment('a2', 'tk2', 's2')];
        loadPage();
        expect(screen.getByText('Essay a1')).toBeInTheDocument();
        expect(screen.getByText('Essay a2')).toBeInTheDocument();
        fireEvent.change(screen.getByLabelText('statistics.filters.year'), { target: { value: 'jaar-1' } });
        expect(screen.getByText('Essay a1')).toBeInTheDocument();
        expect(screen.queryByText('Essay a2')).not.toBeInTheDocument();
    });

    it('reorders groups via drag, skips unchanged orders, and ignores no-op drags', () => {
        mockApp.essayAssignments = [
            makeAssignment('a1', 'tk1', 's1', { displayOrder: 0 }),
            makeAssignment('a2', 'tk2', 's1', { displayOrder: 1 }),
            makeAssignment('a3', 'tk3', 's1', { displayOrder: 2 }),
        ];
        loadPage();
        expect(dnd.onDragEnd).not.toBeNull();
        // Move index 1 → 2: tk1 keeps order 0 (skip), tk3 gets 1, tk2 gets 2.
        dnd.onDragEnd({
            source: { droppableId: 'essay-list', index: 1 },
            destination: { droppableId: 'essay-list', index: 2 },
        });
        expect(mockUpdateEssayGroup).toHaveBeenCalledTimes(2);
        expect(mockUpdateEssayGroup).toHaveBeenCalledWith('tk3', { displayOrder: 1 });
        expect(mockUpdateEssayGroup).toHaveBeenCalledWith('tk2', { displayOrder: 2 });
        expect(mockUpdateEssayGroup).not.toHaveBeenCalledWith('tk1', expect.anything());
        // Same index and missing destination are no-ops.
        mockUpdateEssayGroup.mockClear();
        dnd.onDragEnd({
            source: { droppableId: 'essay-list', index: 0 },
            destination: { droppableId: 'essay-list', index: 0 },
        });
        dnd.onDragEnd({ source: { droppableId: 'essay-list', index: 0 }, destination: undefined });
        expect(mockUpdateEssayGroup).not.toHaveBeenCalled();
    });

    it('cancels the delete confirm and keeps the group', async () => {
        mockApp.essayAssignments = [makeAssignment('a1', 'tk1', 's1')];
        loadPage();
        fireEvent.click(screen.getByLabelText('tests.action_delete'));
        fireEvent.click(screen.getByText('common.cancel'));
        await waitFor(() => expect(mockDeleteEssayGroup).not.toHaveBeenCalled());
        // Confirm path deletes the group.
        fireEvent.click(screen.getByLabelText('tests.action_delete'));
        fireEvent.click(screen.getByText('common.delete'));
        await waitFor(() => expect(mockDeleteEssayGroup).toHaveBeenCalledWith('tk1'));
    });

    it('navigates to the new essay from the empty-state CTA', () => {
        loadPage();
        expect(screen.getByText('essays.no_essays')).toBeInTheDocument();
        // The empty-state CTA is the second 'new essay' button (after the Topbar action).
        fireEvent.click(screen.getAllByText('essays.new_essay')[1]);
        expect(mockNavigate).toHaveBeenCalledWith('/essays/new');
    });
});
