import React from 'react';
import { screen, waitFor, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderWithRouter } from '../../../test-utils/renderWithProviders';
import { DEFAULT_FORMAT } from '../../../types';
import type { AppSettings, Class, Student, Test as RmTest } from '../../../types';
import { toLocalDatetimeInput } from '../../../utils/dateInput';

const mockDbStatus = vi.hoisted(() => ({ isConnected: false }));
const { mockWriteText } = vi.hoisted(() => ({ mockWriteText: vi.fn() }));

const baseSettings: AppSettings = {
    defaultGradeScaleId: 'gs1',
    theme: 'dark',
    language: 'en',
    accentColor: '#3b82f6',
    defaultFormat: DEFAULT_FORMAT,
};

const mockClassA: Class = { id: 'c1', name: 'Class A' };
const mockClassB: Class = { id: 'c2', name: 'Class B' };
const mockStudents: Student[] = [
    { id: 's1', name: 'Alice', classId: 'c1' },
    { id: 's2', name: 'Bob', classId: 'c1' },
    { id: 's3', name: 'Carla', classId: 'c2' },
];

const mockTest: RmTest = {
    id: 't1',
    name: 'Vocabulary Quiz',
    questions: [{ id: 'q1', prompt: 'Q1', type: 'open', points: 1 }],
    requireSEB: true,
    shuffleQuestions: false,
    durationMinutes: 30,
    createdAt: '2024-01-01T00:00:00Z',
};

const mockSaveTestAssignment = vi.fn().mockResolvedValue({ success: true });
const mockFetchTestAssignmentTeacherKeys = vi.fn().mockResolvedValue({});
const mockFetchTestAssignmentWindows = vi.fn().mockResolvedValue({});
const mockOnAssignClass = vi.fn();
const mockOnUnassignClass = vi.fn();

// Mutated per test — the module-level mock reads the same object.
const mockState = {
    students: mockStudents,
    classes: [mockClassA, mockClassB],
    settings: { ...baseSettings, activeClassId: 'c1' },
    saveTestAssignment: mockSaveTestAssignment,
    fetchTestAssignmentTeacherKeys: mockFetchTestAssignmentTeacherKeys,
    fetchTestAssignmentWindows: mockFetchTestAssignmentWindows,
};

vi.mock('../../../context/AppContext', () => ({
    useRoster: () => mockState,
    useStudents: () => mockState,
    useClasses: () => mockState,
    useGrading: () => mockState,
    useAuthoring: () => mockState,
    useAssessment: () => mockState,
    useEssays: () => mockState,
    useFlashcards: () => mockState,
    useSettings: () => mockState,
    usePlatform: () => mockState,
}));

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, params?: Record<string, unknown>) => {
            if (params) return `${key}:${JSON.stringify(params)}`;
            return key;
        },
        i18n: { language: 'en', changeLanguage: vi.fn() },
    }),
}));

vi.mock('../../../hooks/useDbStatus', () => ({
    useDbStatus: () => ({
        isConnected: mockDbStatus.isConnected,
        status: 'idle',
        lastSyncAt: null,
        userId: null,
        currentUser: null,
    }),
}));

vi.mock('../../../services/database', () => ({
    loadSupabaseConfig: vi.fn(() => ({ supabaseUrl: 'https://x.supabase.co', supabaseAnonKey: 'anon-key' })),
}));

function selectClass(classId: string) {
    fireEvent.change(screen.getByLabelText('tests.assignment_class_label'), { target: { value: classId } });
}

describe('TestAssignmentModal coverage', () => {
    let TestAssignmentModalComp: React.ComponentType<{
        test: RmTest;
        onClose: () => void;
        ownerId?: string;
        onAssignClass: (classId: string) => void;
        onUnassignClass: (classId: string) => void;
    }>;

    beforeEach(async () => {
        mockDbStatus.isConnected = false;
        mockSaveTestAssignment.mockClear();
        mockSaveTestAssignment.mockResolvedValue({ success: true });
        mockOnAssignClass.mockClear();
        mockOnUnassignClass.mockClear();
        mockWriteText.mockReset();
        mockWriteText.mockResolvedValue(undefined);
        Object.defineProperty(navigator, 'clipboard', {
            value: { writeText: mockWriteText },
            configurable: true,
        });
        mockState.students = mockStudents;
        mockClassA.testIds = ['t1'];
        mockClassB.testIds = ['t1'];
        mockState.classes = [mockClassA, mockClassB];
        mockState.settings = { ...baseSettings, activeClassId: 'c1' };
        const mod = await import('../TestAssignmentModal');
        TestAssignmentModalComp = mod.default;
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    function renderModal(ownerId?: string) {
        renderWithRouter(
            <TestAssignmentModalComp
                test={mockTest}
                ownerId={ownerId}
                onAssignClass={mockOnAssignClass}
                onUnassignClass={mockOnUnassignClass}
                onClose={vi.fn()}
            />
        );
    }

    it('does not preselect the remembered active class', () => {
        renderModal();
        expect(screen.getByLabelText('tests.assignment_class_label')).toHaveValue('');
        // Its links (and its students) stay hidden until a class is picked.
        expect(screen.queryByLabelText('tests.assignment_link_for:{"name":"Alice"}')).not.toBeInTheDocument();
    });

    it('shows the empty picker when there is no class and no students', () => {
        mockState.classes = [];
        mockState.students = [];
        renderModal();
        expect(screen.getByLabelText('tests.assignment_class_label')).toHaveValue('');
        expect(screen.queryByText('tests.assignment_link_class')).not.toBeInTheDocument();
        expect(screen.queryByText('comparativeGrading.no_classes')).not.toBeInTheDocument();
    });

    it('shows no student links until the test is assigned to the chosen class', () => {
        mockClassA.testIds = [];
        renderModal();
        selectClass('c1');
        expect(screen.queryByLabelText('tests.assignment_link_for:{"name":"Alice"}')).not.toBeInTheDocument();
        fireEvent.click(screen.getByText('tests.assignment_link_class'));
        expect(mockOnAssignClass).toHaveBeenCalledWith('c1');
    });

    it('prefills the deadline from the test due date and re-saves on edit', async () => {
        mockDbStatus.isConnected = true;
        const dueTest: RmTest = { ...mockTest, dueDate: '2024-06-15T10:00:00Z' };
        renderWithRouter(
            <TestAssignmentModalComp
                test={dueTest}
                onAssignClass={mockOnAssignClass}
                onUnassignClass={mockOnUnassignClass}
                onClose={vi.fn()}
            />
        );

        // The times belong to a class, so they appear once one is picked.
        await waitFor(() => expect(screen.getByLabelText('tests.assignment_class_label')).not.toBeDisabled());
        selectClass('c1');
        const deadline = screen.getByLabelText(/tests\.assignment_deadline_label/);
        const input = deadline.closest('div')!.querySelector('input') as HTMLInputElement;
        expect(input.value).toBe(toLocalDatetimeInput('2024-06-15T10:00:00Z'));

        // Editing the deadline re-saves each student with the new expiry.
        await waitFor(() => expect(mockSaveTestAssignment).toHaveBeenCalled());
        fireEvent.change(input, { target: { value: '2024-06-20T09:00:00' } });
        await waitFor(() =>
            expect(mockSaveTestAssignment).toHaveBeenLastCalledWith(
                expect.objectContaining({ expiresAt: new Date('2024-06-20T09:00:00').toISOString() })
            )
        );
    });

    it('saves a colleague’s test assignments under the test owner', async () => {
        mockDbStatus.isConnected = true;
        renderModal('ann');
        selectClass('c1');
        await waitFor(() => expect(mockSaveTestAssignment).toHaveBeenCalled());
        expect(mockSaveTestAssignment).toHaveBeenCalledWith(expect.objectContaining({ ownerId: 'ann' }));
    });

    it('only lets a colleague’s test links be copied once their assignment rows are saved', async () => {
        mockDbStatus.isConnected = true;
        mockSaveTestAssignment.mockResolvedValue({ success: false, error: 'rls' });
        renderModal('ann');
        selectClass('c1');
        await waitFor(() => expect(mockSaveTestAssignment).toHaveBeenCalled());
        await waitFor(() => expect(screen.getAllByRole('button', { name: /essay_assignment.copy/ })[0]).toBeDisabled());
        mockSaveTestAssignment.mockResolvedValue({ success: true });
    });

    it('saves my own test without an owner override', async () => {
        mockDbStatus.isConnected = true;
        renderModal();
        selectClass('c1');
        await waitFor(() => expect(mockSaveTestAssignment).toHaveBeenCalled());
        expect(mockSaveTestAssignment.mock.calls[0][0]).not.toHaveProperty('ownerId');
    });

    it('counts failed saves and shows the partial-error message', async () => {
        mockDbStatus.isConnected = true;
        mockSaveTestAssignment.mockResolvedValue({ success: false });
        renderModal();
        selectClass('c1');
        expect(await screen.findByText('tests.assignment_save_partial_error:{"count":2}')).toBeInTheDocument();
    });

    it('copies a single link and reverts after 2.5s', async () => {
        vi.useFakeTimers();
        renderModal();
        selectClass('c1');
        fireEvent.click(screen.getAllByText('essay_assignment.copy')[0]);
        await act(async () => {});
        expect(mockWriteText).toHaveBeenCalledTimes(1);
        expect(screen.getAllByText('essay_assignment.copied').length).toBe(1);
        act(() => {
            vi.advanceTimersByTime(2500);
        });
        expect(screen.getAllByText('essay_assignment.copy')).toHaveLength(2);
    });

    it('handles clipboard failures for both copy actions', async () => {
        mockWriteText.mockRejectedValue(new Error('denied'));
        renderModal();
        selectClass('c1');
        // Single copy: falls back to the default label.
        fireEvent.click(screen.getAllByText('essay_assignment.copy')[0]);
        await waitFor(() => expect(mockWriteText).toHaveBeenCalledTimes(1));
        expect(screen.getAllByText('essay_assignment.copy').length).toBe(2);
        // Copy all: same fallback.
        fireEvent.click(screen.getByText('tests.copy_all_links:{"count":2}'));
        await waitFor(() => expect(mockWriteText).toHaveBeenCalledTimes(2));
        expect(screen.getByText('tests.copy_all_links:{"count":2}')).toBeInTheDocument();
    });

    it('copies all links and shows the copied state', async () => {
        vi.useFakeTimers();
        renderModal();
        selectClass('c1');
        fireEvent.click(screen.getByText('tests.copy_all_links:{"count":2}'));
        await act(async () => {});
        expect(mockWriteText).toHaveBeenCalledTimes(1);
        expect(screen.getByText('essay_assignment.copied')).toBeInTheDocument();
        // The copied text contains each student's name and link.
        const text = mockWriteText.mock.calls[0][0] as string;
        expect(text).toContain('Alice');
        expect(text).toContain('Bob');
        expect(text).toContain('#/test/');
        act(() => {
            vi.advanceTimersByTime(2500);
        });
        expect(screen.getByText('tests.copy_all_links:{"count":2}')).toBeInTheDocument();
    });

    it('unchecks DB embedding to fall back to embedded-test links', async () => {
        mockDbStatus.isConnected = true;
        mockSaveTestAssignment.mockResolvedValue({ success: true });
        renderModal();
        selectClass('c1');
        await waitFor(() => expect(mockSaveTestAssignment).toHaveBeenCalled());
        expect(screen.getByText('tests.assignment_db_embed_help')).toBeInTheDocument();

        const toggle = screen.getByRole('checkbox');
        fireEvent.click(toggle);
        // DB block collapses; links now embed the full test instead of the supabase config.
        expect(screen.queryByText('tests.assignment_db_embed_help')).not.toBeInTheDocument();
        const input = screen.getByLabelText('tests.assignment_link_for:{"name":"Alice"}') as HTMLInputElement;
        const { decodeTestAssignment } = await import('../../../utils/shareCode');
        const decoded = decodeTestAssignment(input.value.split('#/test/')[1]);
        expect(decoded?.test).toEqual(mockTest);
        expect(decoded?.supabaseUrl).toBeUndefined();
    });
});
