import React from 'react';
import { screen, waitFor, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderWithRouter } from '../../../test-utils/renderWithProviders';
import { DEFAULT_FORMAT } from '../../../types';
import type { AppSettings, Class, Student, Test as RmTest } from '../../../types';
import { decodeTestAssignment } from '../../../utils/shareCode';

const mockDbStatus = vi.hoisted(() => ({ isConnected: false }));

const mockSettings: AppSettings = {
    defaultGradeScaleId: 'gs1',
    theme: 'dark',
    language: 'en',
    accentColor: '#3b82f6',
    defaultFormat: DEFAULT_FORMAT,
    activeClassId: 'c1',
};

const mockClass: Class = { id: 'c1', name: 'Class A', testIds: ['t1'] };
const mockClass2: Class = { id: 'c2', name: 'Class B', testIds: ['t1'] };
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

const classAStudents = mockStudents.filter((s) => s.classId === 'c1');

const mockSaveTestAssignment = vi.fn().mockResolvedValue({ success: true });
const mockFetchTestAssignmentTeacherKeys = vi.fn().mockResolvedValue({});
const mockFetchTestAssignmentWindows = vi.fn().mockResolvedValue({});
const mockUpdateTest = vi.fn();

const makeAppContextMock = () => ({
    students: mockStudents,
    classes: [mockClass, mockClass2],
    settings: mockSettings,
    saveTestAssignment: mockSaveTestAssignment,
    fetchTestAssignmentTeacherKeys: mockFetchTestAssignmentTeacherKeys,
    fetchTestAssignmentWindows: mockFetchTestAssignmentWindows,
    updateTest: mockUpdateTest,
});
vi.mock('../../../context/AppContext', () => ({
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

describe('TestAssignmentModal', () => {
    beforeEach(() => {
        mockDbStatus.isConnected = false;
        mockSaveTestAssignment.mockClear();
        mockUpdateTest.mockClear();
        mockClass.testIds = ['t1'];
        mockClass2.testIds = ['t1'];
    });

    it('generates per-student share links that decode back to a valid TestAssignmentPayload with distinct teacherKeys', async () => {
        const { default: TestAssignmentModal } = await import('../TestAssignmentModal');
        renderWithRouter(<TestAssignmentModal test={mockTest} onClose={vi.fn()} {...modalCallbacks()} />);

        selectClass('c1');

        const teacherKeys = new Set<string>();
        for (const student of classAStudents) {
            const input = screen.getByLabelText(
                `tests.assignment_link_for:{"name":"${student.name}"}`
            ) as HTMLInputElement;
            const url = input.value;
            expect(url).toContain('#/test/');

            const code = url.split('#/test/')[1];
            const decoded = decodeTestAssignment(code);

            expect(decoded).not.toBeNull();
            expect(decoded?.testId).toBe('t1');
            expect(decoded?.studentId).toBe(student.id);
            expect(decoded?.teacherKey).toBeTruthy();
            expect(decoded?.requireSEB).toBe(true);
            expect(decoded?.durationMinutes).toBe(30);
            teacherKeys.add(decoded!.teacherKey);
        }
        // Each student's row must have its own id — a shared key would let one DB row
        // (test_assignments is 1:1 per teacherKey) silently overwrite another's assignment.
        expect(teacherKeys.size).toBe(classAStudents.length);
    });

    it("snapshots a student's time accommodation into their own share link only", async () => {
        const { default: TestAssignmentModal } = await import('../TestAssignmentModal');
        mockStudents[1].timeAccommodation = 'extra';
        try {
            renderWithRouter(<TestAssignmentModal test={mockTest} onClose={vi.fn()} {...modalCallbacks()} />);
            selectClass('c1');
            const link = (name: string) =>
                decodeTestAssignment(
                    (
                        screen.getByLabelText(`tests.assignment_link_for:{"name":"${name}"}`) as HTMLInputElement
                    ).value.split('#/test/')[1]
                );
            expect(link('Bob')?.timeAccommodation).toBe('extra');
            expect(link('Alice')?.timeAccommodation).toBeUndefined();
        } finally {
            delete mockStudents[1].timeAccommodation;
        }
    });

    it('keeps option feedback out of offline links unless the test is practice', async () => {
        const { default: TestAssignmentModal } = await import('../TestAssignmentModal');
        const withFeedback: RmTest = {
            ...mockTest,
            questions: [
                {
                    id: 'q1',
                    prompt: 'Q1',
                    type: 'multiple-choice',
                    points: 1,
                    options: [{ id: 'o1', text: 'A', isCorrect: true, feedback: 'Because.' }],
                },
            ],
        };
        const decodedOptions = (test: RmTest) => {
            const view = renderWithRouter(<TestAssignmentModal test={test} onClose={vi.fn()} {...modalCallbacks()} />);
            selectClass('c1');
            const input = screen.getByLabelText('tests.assignment_link_for:{"name":"Alice"}') as HTMLInputElement;
            const options = decodeTestAssignment(input.value.split('#/test/')[1])?.test?.questions[0].options;
            view.unmount();
            return options;
        };
        expect(decodedOptions({ ...withFeedback, mode: 'assessment' })?.[0]).not.toHaveProperty('feedback');
        expect(decodedOptions(withFeedback)?.[0]).not.toHaveProperty('feedback');
        expect(decodedOptions({ ...withFeedback, mode: 'practice' })?.[0].feedback).toBe('Because.');
    });

    it('saves one test_assignments row per student when DB embedding is enabled', async () => {
        mockDbStatus.isConnected = true;
        const { default: TestAssignmentModal } = await import('../TestAssignmentModal');
        renderWithRouter(<TestAssignmentModal test={mockTest} onClose={vi.fn()} {...modalCallbacks()} />);

        // Merely opening the dialog must not assign anything — not even to the active class.
        expect(mockSaveTestAssignment).not.toHaveBeenCalled();

        selectClass('c1');
        await waitFor(() => expect(mockSaveTestAssignment).toHaveBeenCalledTimes(classAStudents.length));

        const savedStudentIds = mockSaveTestAssignment.mock.calls.map(([a]) => a.studentId).sort();
        expect(savedStudentIds).toEqual(classAStudents.map((s) => s.id).sort());
        const savedKeys = new Set(mockSaveTestAssignment.mock.calls.map(([a]) => a.teacherKey));
        expect(savedKeys.size).toBe(classAStudents.length);
    });

    it('keeps a separate start time per class', async () => {
        mockDbStatus.isConnected = true;
        const { default: TestAssignmentModal } = await import('../TestAssignmentModal');
        renderWithRouter(<TestAssignmentModal test={mockTest} onClose={vi.fn()} {...modalCallbacks()} />);
        await waitFor(() => expect(screen.getByLabelText('tests.assignment_class_label')).not.toBeDisabled());
        const opensInput = () => screen.getByLabelText(/essay_assignment\.opens_at_label/) as HTMLInputElement;

        selectClass('c1');
        await waitFor(() => expect(mockSaveTestAssignment).toHaveBeenCalledTimes(2));
        fireEvent.change(opensInput(), { target: { value: '2026-03-02T08:30' } });
        await waitFor(() => expect(mockSaveTestAssignment).toHaveBeenCalledTimes(4));
        const classA = new Date('2026-03-02T08:30').toISOString();
        expect(mockSaveTestAssignment.mock.calls.slice(2).map(([a]) => [a.studentId, a.opensAt])).toEqual([
            ['s1', classA],
            ['s2', classA],
        ]);

        selectClass('c2');
        expect(opensInput().value).toBe('');

        fireEvent.change(opensInput(), { target: { value: '2026-03-02T10:00' } });
        await waitFor(() =>
            expect(mockSaveTestAssignment).toHaveBeenLastCalledWith(
                expect.objectContaining({ studentId: 's3', opensAt: new Date('2026-03-02T10:00').toISOString() })
            )
        );

        selectClass('c1');
        expect(opensInput().value).toBe('2026-03-02T08:30');
        expect(mockUpdateTest).not.toHaveBeenCalled();
    });

    it('reopens a class with the times its saved rows hold, and re-saves them unchanged', async () => {
        mockDbStatus.isConnected = true;
        mockFetchTestAssignmentWindows.mockResolvedValueOnce({
            s1: { opensAt: '2026-03-02T08:30:00.000Z', expiresAt: '2026-03-02T09:30:00.000Z' },
            s2: { opensAt: '2026-03-02T08:30:00.000Z', expiresAt: '2026-03-02T09:30:00.000Z' },
            s3: { opensAt: '2026-03-04T12:00:00.000Z', expiresAt: null },
        });
        const { default: TestAssignmentModal } = await import('../TestAssignmentModal');
        renderWithRouter(<TestAssignmentModal test={mockTest} onClose={vi.fn()} {...modalCallbacks()} />);
        await waitFor(() => expect(screen.getByLabelText('tests.assignment_class_label')).not.toBeDisabled());

        selectClass('c1');
        await waitFor(() => expect(mockSaveTestAssignment).toHaveBeenCalledTimes(2));
        for (const [a] of mockSaveTestAssignment.mock.calls) {
            expect(a.opensAt).toBe('2026-03-02T08:30:00.000Z');
            expect(a.expiresAt).toBe('2026-03-02T09:30:00.000Z');
        }

        selectClass('c2');
        await waitFor(() => expect(mockSaveTestAssignment).toHaveBeenCalledTimes(3));
        expect(mockSaveTestAssignment.mock.calls[2][0]).toMatchObject({
            studentId: 's3',
            opensAt: '2026-03-04T12:00:00.000Z',
            expiresAt: undefined,
        });
    });

    it('keeps the seconds of a saved time the teacher did not edit', async () => {
        mockDbStatus.isConnected = true;
        mockFetchTestAssignmentWindows.mockResolvedValueOnce({
            s1: { opensAt: '2026-03-02T08:30:45.000Z', expiresAt: '2026-03-02T09:30:15.000Z' },
            s2: { opensAt: '2026-03-02T08:30:45.000Z', expiresAt: '2026-03-02T09:30:15.000Z' },
        });
        const { default: TestAssignmentModal } = await import('../TestAssignmentModal');
        renderWithRouter(<TestAssignmentModal test={mockTest} onClose={vi.fn()} {...modalCallbacks()} />);
        await waitFor(() => expect(screen.getByLabelText('tests.assignment_class_label')).not.toBeDisabled());
        selectClass('c1');
        await waitFor(() => expect(mockSaveTestAssignment).toHaveBeenCalledTimes(2));
        expect(mockSaveTestAssignment.mock.calls[0][0]).toMatchObject({
            opensAt: '2026-03-02T08:30:45.000Z',
            expiresAt: '2026-03-02T09:30:15.000Z',
        });
    });

    it('saves a time again when it is changed back after a later save', async () => {
        mockDbStatus.isConnected = true;
        const { default: TestAssignmentModal } = await import('../TestAssignmentModal');
        renderWithRouter(<TestAssignmentModal test={mockTest} onClose={vi.fn()} {...modalCallbacks()} />);
        await waitFor(() => expect(screen.getByLabelText('tests.assignment_class_label')).not.toBeDisabled());
        const opensInput = () => screen.getByLabelText(/essay_assignment\.opens_at_label/) as HTMLInputElement;
        selectClass('c1');
        await waitFor(() => expect(mockSaveTestAssignment).toHaveBeenCalledTimes(2));
        fireEvent.change(opensInput(), { target: { value: '2026-03-02T11:00' } });
        await waitFor(() => expect(mockSaveTestAssignment).toHaveBeenCalledTimes(4));
        fireEvent.change(opensInput(), { target: { value: '2026-03-02T10:00' } });
        await waitFor(() => expect(mockSaveTestAssignment).toHaveBeenCalledTimes(6));
        fireEvent.change(opensInput(), { target: { value: '2026-03-02T11:00' } });
        await waitFor(() => expect(mockSaveTestAssignment).toHaveBeenCalledTimes(8));
        expect(mockSaveTestAssignment.mock.calls[7][0].opensAt).toBe(new Date('2026-03-02T11:00').toISOString());
    });

    it('keeps assigning paused behind a retry when the saved times fail to load', async () => {
        mockDbStatus.isConnected = true;
        mockFetchTestAssignmentWindows.mockRejectedValueOnce(new Error('offline'));
        const { default: TestAssignmentModal } = await import('../TestAssignmentModal');
        renderWithRouter(<TestAssignmentModal test={mockTest} onClose={vi.fn()} {...modalCallbacks()} />);
        expect(await screen.findByText('tests.assignment_windows_load_failed')).toBeInTheDocument();
        expect(screen.getByLabelText('tests.assignment_class_label')).toBeDisabled();
        expect(mockSaveTestAssignment).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'tests.assignment_windows_retry' }));
        await waitFor(() => expect(screen.getByLabelText('tests.assignment_class_label')).not.toBeDisabled());
        expect(screen.queryByText('tests.assignment_windows_load_failed')).not.toBeInTheDocument();
    });

    it('reads the saved times before saving anything when the dialog connects after opening', async () => {
        mockDbStatus.isConnected = false;
        mockFetchTestAssignmentWindows.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({
            s1: { opensAt: '2026-03-02T08:30:00.000Z', expiresAt: null },
            s2: { opensAt: '2026-03-02T08:30:00.000Z', expiresAt: null },
        });
        const { default: TestAssignmentModal } = await import('../TestAssignmentModal');
        const props = { test: mockTest, onClose: vi.fn(), ...modalCallbacks() };
        // Re-renders the dialog in place, so it reads the new connection state without remounting.
        function Harness() {
            const [, setTick] = React.useState(0);
            return (
                <>
                    <button type="button" onClick={() => setTick((n) => n + 1)}>
                        rerender
                    </button>
                    <TestAssignmentModal {...props} />
                </>
            );
        }
        renderWithRouter(<Harness />);
        selectClass('c1');

        mockDbStatus.isConnected = true;
        fireEvent.click(screen.getByText('rerender'));
        expect(await screen.findByText('tests.assignment_windows_load_failed')).toBeInTheDocument();
        fireEvent.click(screen.getByText('essay_assignment.db_embed_label').closest('label')!.querySelector('input')!);
        const saveAll = screen.getByRole('button', { name: 'tests.assignment_save_all_to_db' });
        expect(saveAll).toBeDisabled();
        fireEvent.click(saveAll);
        await act(async () => {});
        expect(mockSaveTestAssignment).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'tests.assignment_windows_retry' }));
        await waitFor(() => expect(mockSaveTestAssignment).toHaveBeenCalledTimes(2));
        for (const [a] of mockSaveTestAssignment.mock.calls) expect(a.opensAt).toBe('2026-03-02T08:30:00.000Z');
    });

    it('blocks a deadline that is not after the start time', async () => {
        const { default: TestAssignmentModal } = await import('../TestAssignmentModal');
        renderWithRouter(<TestAssignmentModal test={mockTest} onClose={vi.fn()} {...modalCallbacks()} />);
        selectClass('c1');

        fireEvent.change(screen.getByLabelText(/essay_assignment\.opens_at_label/), {
            target: { value: '2026-03-02T08:30' },
        });
        const input = screen.getByLabelText('tests.assignment_link_for:{"name":"Alice"}') as HTMLInputElement;
        expect(decodeTestAssignment(input.value.split('#/test/')[1])?.opensAt).toBe(
            new Date('2026-03-02T08:30').toISOString()
        );

        fireEvent.change(screen.getByLabelText(/tests\.assignment_deadline_label/), {
            target: { value: '2020-01-01T00:00' },
        });
        expect(screen.getByRole('alert')).toHaveTextContent('essay_assignment.window_invalid');
        expect(screen.getAllByRole('button', { name: /essay_assignment\.copy$/ })[0]).toBeDisabled();
    });

    it('keeps a stable teacherKey per student when the class dropdown is switched back and forth', async () => {
        mockDbStatus.isConnected = true;
        const { default: TestAssignmentModal } = await import('../TestAssignmentModal');
        renderWithRouter(<TestAssignmentModal test={mockTest} onClose={vi.fn()} {...modalCallbacks()} />);

        selectClass('c1');
        await waitFor(() => expect(mockSaveTestAssignment).toHaveBeenCalledTimes(classAStudents.length));
        const firstVisitKey = mockSaveTestAssignment.mock.calls.find(([a]) => a.studentId === 's1')?.[0]?.teacherKey;
        expect(firstVisitKey).toBeTruthy();

        selectClass('c2');
        await waitFor(() => expect(mockSaveTestAssignment).toHaveBeenCalledTimes(mockStudents.length));

        // Class B has 1 student. The saved-progress count must read against class B alone
        // (1/1), not the lifetime total across every class saved so far this session (3/1).
        expect(screen.getByText('tests.assignment_saved_count:{"saved":1,"total":1}')).toBeInTheDocument();

        selectClass('c1');
        await waitFor(() => expect(screen.getByLabelText('tests.assignment_class_label')).toHaveValue('c1'));

        // Revisiting class A must not re-save its students (they're already persisted),
        // and the link shown must still point at the exact row that was saved the first
        // time — in DB mode the share code IS the bare teacherKey (see shareCode.ts).
        expect(mockSaveTestAssignment).toHaveBeenCalledTimes(mockStudents.length);
        const input = screen.getByLabelText('tests.assignment_link_for:{"name":"Alice"}') as HTMLInputElement;
        const code = input.value.split('#/test/')[1];
        expect(code).toBe(firstVisitKey);
    });

    it('reuses a persisted teacherKey so a reopened modal hands out the SAME link', async () => {
        mockDbStatus.isConnected = true;
        mockFetchTestAssignmentTeacherKeys.mockResolvedValueOnce({ s1: 'persisted-key-s1' });
        const { default: TestAssignmentModal } = await import('../TestAssignmentModal');
        renderWithRouter(<TestAssignmentModal test={mockTest} onClose={vi.fn()} {...modalCallbacks()} />);

        selectClass('c1');

        // Displayed link for the student with a persisted row must be that exact key,
        // not a freshly-minted nanoid.
        await waitFor(() => {
            const input = screen.getByLabelText('tests.assignment_link_for:{"name":"Alice"}') as HTMLInputElement;
            expect(input.value.split('#/test/')[1]).toBe('persisted-key-s1');
        });

        // The auto-save must upsert that same row (same id), not create a duplicate.
        await waitFor(() => expect(mockSaveTestAssignment).toHaveBeenCalledTimes(classAStudents.length));
        const s1Save = mockSaveTestAssignment.mock.calls.find(([a]) => a.studentId === 's1')?.[0];
        expect(s1Save?.teacherKey).toBe('persisted-key-s1');
    });

    it('offers to assign a class the test is not linked to yet', async () => {
        mockClass.testIds = [];
        const onAssignClass = vi.fn();
        const onUnassignClass = vi.fn();
        const { default: TestAssignmentModal } = await import('../TestAssignmentModal');
        renderWithRouter(
            <TestAssignmentModal
                test={mockTest}
                onClose={vi.fn()}
                onAssignClass={onAssignClass}
                onUnassignClass={onUnassignClass}
            />
        );

        // Nothing is assigned until a class is named.
        expect(screen.queryByText('tests.assignment_link_class')).not.toBeInTheDocument();
        selectClass('c1');

        expect(screen.getByText('tests.assignment_not_linked')).toBeInTheDocument();
        expect(screen.queryByLabelText('tests.assignment_link_for:{"name":"Alice"}')).not.toBeInTheDocument();
        fireEvent.click(screen.getByText('tests.assignment_link_class'));
        expect(onAssignClass).toHaveBeenCalledWith('c1');
    });

    it('offers to unassign a class the test is already linked to', async () => {
        const onUnassignClass = vi.fn();
        const { default: TestAssignmentModal } = await import('../TestAssignmentModal');
        renderWithRouter(
            <TestAssignmentModal
                test={mockTest}
                onClose={vi.fn()}
                onAssignClass={vi.fn()}
                onUnassignClass={onUnassignClass}
            />
        );
        selectClass('c1');
        expect(screen.getByText('tests.assignment_linked_class')).toBeInTheDocument();
        fireEvent.click(screen.getByText('tests.assignment_unlink_class'));
        expect(onUnassignClass).toHaveBeenCalledWith('c1');
    });
});

function modalCallbacks() {
    return { onAssignClass: vi.fn(), onUnassignClass: vi.fn() };
}
