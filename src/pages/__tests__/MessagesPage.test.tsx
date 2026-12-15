import { screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderWithRouter } from '../../test-utils/renderWithProviders';
import type { AppSettings, Message, Student } from '../../types';
import { DEFAULT_FORMAT } from '../../types';

const mockSettings: AppSettings = {
    defaultGradeScaleId: 'gs1',
    theme: 'dark',
    language: 'en',
    accentColor: '#3b82f6',
    defaultFormat: DEFAULT_FORMAT,
    notifyStudentsOnMessage: false,
};

const mockStudents: Student[] = [{ id: 's1', name: 'Alice', classId: 'c1' }];

const mockMessages: Message[] = [
    {
        id: 'm1',
        studentId: 's1',
        contextType: 'rubric',
        contextId: 'r1',
        contextLabel: 'Essay Rubric',
        sender: 'student',
        body: 'Why did I lose points on argument?',
        createdAt: '2024-01-01T10:00:00Z',
        readByTeacher: false,
        readByStudent: true,
    },
];

const mockSendMessage = vi.fn();
const mockMarkMessageReadByTeacher = vi.fn();
const mockNotifyStudentMessage = vi.fn();

let appOverrides: Record<string, unknown> = {};

const makeAppContextMock = () => ({
    messages: mockMessages,
    students: mockStudents,
    studentRubrics: [],
    settings: mockSettings,
    sendMessage: mockSendMessage,
    markMessageReadByTeacher: mockMarkMessageReadByTeacher,
    notifyStudentMessage: mockNotifyStudentMessage,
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

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: Record<string, unknown>) => (opts ? `${key}:${JSON.stringify(opts)}` : key),
        i18n: { language: 'en' },
    }),
}));

describe('MessagesPage', () => {
    beforeEach(() => {
        appOverrides = {};
        mockSendMessage.mockClear();
        mockMarkMessageReadByTeacher.mockClear();
        mockNotifyStudentMessage.mockClear();
    });

    it('shows the empty state when there are no messages', async () => {
        appOverrides = { messages: [] };
        const { default: MessagesPage } = await import('../MessagesPage');
        renderWithRouter(<MessagesPage />);
        expect(screen.getByText('messages.inbox_empty')).toBeInTheDocument();
    });

    it('lists a thread and expanding it marks the unread student message as read', async () => {
        const { default: MessagesPage } = await import('../MessagesPage');
        renderWithRouter(<MessagesPage />);
        expect(screen.getByText('Alice')).toBeInTheDocument();
        fireEvent.click(screen.getByText('Alice'));
        expect(mockMarkMessageReadByTeacher).toHaveBeenCalledWith('m1');
    });

    it('sends a reply within the thread context', async () => {
        const { default: MessagesPage } = await import('../MessagesPage');
        renderWithRouter(<MessagesPage />);
        fireEvent.click(screen.getByText('Alice'));
        const textarea = screen.getByPlaceholderText('messages.compose_placeholder');
        fireEvent.change(textarea, { target: { value: 'Here is why...' } });
        fireEvent.click(screen.getByText('messages.send_button'));
        expect(mockSendMessage).toHaveBeenCalledWith(
            expect.objectContaining({
                studentId: 's1',
                contextType: 'rubric',
                contextId: 'r1',
                sender: 'teacher',
                body: 'Here is why...',
            })
        );
        expect(mockNotifyStudentMessage).not.toHaveBeenCalled();
    });

    it('notifies the student on reply when the setting is enabled', async () => {
        appOverrides = { settings: { ...mockSettings, notifyStudentsOnMessage: true } };
        const { default: MessagesPage } = await import('../MessagesPage');
        renderWithRouter(<MessagesPage />);
        fireEvent.click(screen.getByText('Alice'));
        fireEvent.change(screen.getByPlaceholderText('messages.compose_placeholder'), {
            target: { value: 'Reply text' },
        });
        fireEvent.click(screen.getByText('messages.send_button'));
        expect(mockNotifyStudentMessage).toHaveBeenCalledWith('s1', 'Essay Rubric', 'Reply text');
    });

    it('starts a new general thread with a selected student', async () => {
        const { default: MessagesPage } = await import('../MessagesPage');
        renderWithRouter(<MessagesPage />);
        fireEvent.click(screen.getByText('messages.new_thread_button'));
        fireEvent.change(screen.getByLabelText('messages.select_student'), { target: { value: 's1' } });
        fireEvent.change(screen.getByPlaceholderText('messages.compose_placeholder'), {
            target: { value: 'Checking in' },
        });
        fireEvent.click(screen.getByText('messages.send_button'));
        expect(mockSendMessage).toHaveBeenCalledWith(
            expect.objectContaining({
                studentId: 's1',
                contextType: 'general',
                contextId: null,
                sender: 'teacher',
                body: 'Checking in',
            })
        );
    });

    describe('finding a thread', () => {
        const bobMessage: Message = {
            id: 'm2',
            studentId: 's2',
            contextType: 'general',
            contextId: null,
            contextLabel: null,
            sender: 'student',
            body: 'Unrelated note about the trip',
            createdAt: '2024-02-01T10:00:00Z',
            readByTeacher: true,
            readByStudent: true,
        };

        function withTwoThreads() {
            appOverrides = {
                students: [...mockStudents, { id: 's2', name: 'Bob', classId: 'c1' }],
                messages: [...mockMessages, bobMessage],
            };
        }

        it('filters threads by message body', async () => {
            withTwoThreads();
            const { default: MessagesPage } = await import('../MessagesPage');
            renderWithRouter(<MessagesPage />);
            expect(screen.getByText('Bob')).toBeInTheDocument();

            fireEvent.change(screen.getByPlaceholderText('messages.search_placeholder'), {
                target: { value: 'argument' },
            });

            expect(screen.getByText('Alice')).toBeInTheDocument();
            expect(screen.queryByText('Bob')).not.toBeInTheDocument();
        });

        it('filters threads by student name', async () => {
            withTwoThreads();
            const { default: MessagesPage } = await import('../MessagesPage');
            renderWithRouter(<MessagesPage />);

            fireEvent.change(screen.getByPlaceholderText('messages.search_placeholder'), {
                target: { value: 'bob' },
            });

            expect(screen.getByText('Bob')).toBeInTheDocument();
            expect(screen.queryByText('Alice')).not.toBeInTheDocument();
        });

        it('shows only unread threads when the unread filter is on', async () => {
            withTwoThreads();
            const { default: MessagesPage } = await import('../MessagesPage');
            renderWithRouter(<MessagesPage />);

            fireEvent.click(screen.getByLabelText('messages.filter_unread_only'));

            expect(screen.getByText('Alice')).toBeInTheDocument();
            expect(screen.queryByText('Bob')).not.toBeInTheDocument();
        });

        it('filters threads by context', async () => {
            withTwoThreads();
            const { default: MessagesPage } = await import('../MessagesPage');
            renderWithRouter(<MessagesPage />);

            fireEvent.change(screen.getByLabelText('messages.filter_context_label'), {
                target: { value: 'general' },
            });

            expect(screen.getByText('Bob')).toBeInTheDocument();
            expect(screen.queryByText('Alice')).not.toBeInTheDocument();
        });

        it('explains an empty result instead of claiming the inbox is empty', async () => {
            withTwoThreads();
            const { default: MessagesPage } = await import('../MessagesPage');
            renderWithRouter(<MessagesPage />);

            fireEvent.change(screen.getByPlaceholderText('messages.search_placeholder'), {
                target: { value: 'nothing matches this' },
            });

            expect(screen.getByText('messages.no_matches')).toBeInTheDocument();
            expect(screen.queryByText('messages.inbox_empty')).not.toBeInTheDocument();
        });

        it('formats dates through the app locale rather than the browser default', async () => {
            const { default: MessagesPage } = await import('../MessagesPage');
            renderWithRouter(<MessagesPage />);

            expect(screen.queryByText(/2024-01-01T10:00:00Z/)).not.toBeInTheDocument();
            expect(screen.getByText(/Jan 1, 2024/)).toBeInTheDocument();
        });
    });
});

describe('MessagesPage', () => {
    const mockSettings: AppSettings = {
        defaultGradeScaleId: 'gs1',
        theme: 'dark',
        language: 'en',
        accentColor: '#3b82f6',
        defaultFormat: DEFAULT_FORMAT,
        notifyStudentsOnMessage: true,
    };

    const mockArchivedStudents: Student[] = [];

    const mockMessages: Message[] = [
        {
            id: 'm1',
            studentId: 's1',
            contextType: 'rubric',
            contextId: 'r1',
            contextLabel: 'Essay Rubric',
            sender: 'student',
            body: 'Why did I lose points?',
            createdAt: '2024-01-01T10:00:00Z',
            readByTeacher: false,
            readByStudent: true,
        },
        {
            id: 'm2',
            studentId: 's1',
            contextType: 'rubric',
            contextId: 'r1',
            contextLabel: 'Essay Rubric',
            sender: 'teacher',
            body: 'Here is why.',
            createdAt: '2024-01-01T11:00:00Z',
            readByTeacher: true,
            readByStudent: false,
        },
        // unknown student + no context id/label → fallbacks
        {
            id: 'm3',
            studentId: 'ghost',
            contextType: 'general',
            contextId: null,
            contextLabel: null,
            sender: 'student',
            body: 'Hello there',
            createdAt: '2024-01-02T10:00:00Z',
            readByTeacher: false,
            readByStudent: true,
        },
        // essay thread without a context label and already-read student message
        {
            id: 'm4',
            studentId: 's1',
            contextType: 'essay',
            contextId: 'e1',
            contextLabel: null,
            sender: 'student',
            body: 'Essay note',
            createdAt: '2024-01-03T10:00:00Z',
            readByTeacher: true,
            readByStudent: true,
        },
    ];

    const makeInboxState = () => ({
        messages: mockMessages,
        students: mockStudents,
        archivedStudents: mockArchivedStudents,
        studentRubrics: [],
        settings: mockSettings,
        sendMessage: mockSendMessage,
        markMessageReadByTeacher: mockMarkMessageReadByTeacher,
        notifyStudentMessage: mockNotifyStudentMessage,
    });

    beforeEach(() => {
        mockSendMessage.mockClear();
        mockMarkMessageReadByTeacher.mockClear();
        mockNotifyStudentMessage.mockClear();
        appOverrides = makeInboxState();
    });

    it('expands and collapses threads, renders teacher/student bubbles and fallback labels', async () => {
        const { default: MessagesPage } = await import('../MessagesPage');
        renderWithRouter(<MessagesPage />);

        // An unknown student gets a translated label instead of the raw id (#665).
        expect(screen.getByText('messages.unknown_student')).toBeInTheDocument();
        expect(screen.queryByText('ghost')).toBeNull();
        // The context filter options carry the same labels as the thread badges.
        expect(screen.getAllByText('messages.context_general').length).toBeGreaterThan(0);
        expect(screen.getAllByText('messages.context_essay').length).toBeGreaterThan(0);

        // target the rubric thread explicitly (Alice appears in two thread headers)
        const rubricThreadButton = screen.getByText('Essay Rubric').closest('button') as HTMLElement;
        fireEvent.click(rubricThreadButton);
        expect(mockMarkMessageReadByTeacher).toHaveBeenCalledWith('m1');
        expect(screen.getAllByText('Here is why.').length).toBeGreaterThan(0); // preview + bubble
        expect(screen.getAllByText('Why did I lose points?').length).toBeGreaterThan(0);

        // collapse the same thread (expandedKey === key arm) — the reply box disappears
        fireEvent.click(rubricThreadButton);
        expect(screen.queryByPlaceholderText('messages.compose_placeholder')).not.toBeInTheDocument();

        // re-expand — the thread opens again (the read/unread split is already
        // covered by m1 unread + the essay note read on the first expansion)
        fireEvent.click(rubricThreadButton);
        expect(screen.getAllByText('Here is why.').length).toBeGreaterThan(0);
    });

    it('labels an archived student by name instead of their id (#665)', async () => {
        mockArchivedStudents.push({ id: 'ghost', name: 'Gina', classId: 'c1', archivedAt: '2026-01-01T00:00:00Z' });
        try {
            const { default: MessagesPage } = await import('../MessagesPage');
            renderWithRouter(<MessagesPage />);
            expect(screen.getByText('messages.archived_student:{"name":"Gina"}')).toBeInTheDocument();
        } finally {
            mockArchivedStudents.length = 0;
        }
    });

    it('starts a new general thread with notifications on and cancels it', async () => {
        const { default: MessagesPage } = await import('../MessagesPage');
        renderWithRouter(<MessagesPage />);

        fireEvent.click(screen.getByText('messages.new_thread_button'));
        fireEvent.change(screen.getByLabelText('messages.select_student'), { target: { value: 's1' } });
        fireEvent.change(screen.getByPlaceholderText('messages.compose_placeholder'), {
            target: { value: 'General check-in' },
        });
        fireEvent.click(screen.getByText('messages.send_button'));
        expect(mockSendMessage).toHaveBeenCalledWith(
            expect.objectContaining({
                studentId: 's1',
                contextType: 'general',
                contextId: null,
                contextLabel: null,
                sender: 'teacher',
                body: 'General check-in',
            })
        );
        // notify path in sendNewThread (null context label)
        expect(mockNotifyStudentMessage).toHaveBeenCalledWith('s1', null, 'General check-in');
        // the composer closes and resets
        expect(screen.queryByLabelText('messages.select_student')).not.toBeInTheDocument();

        // cancel button closes the new-thread composer
        fireEvent.click(screen.getByText('messages.new_thread_button'));
        fireEvent.click(screen.getByText('common.cancel'));
        expect(screen.queryByLabelText('messages.select_student')).not.toBeInTheDocument();
    });

    it('replies inside an expanded thread and notifies the student', async () => {
        const { default: MessagesPage } = await import('../MessagesPage');
        renderWithRouter(<MessagesPage />);

        // expand the rubric thread and type a reply
        fireEvent.click(screen.getByText('Essay Rubric').closest('button') as HTMLElement);
        fireEvent.change(screen.getByPlaceholderText('messages.compose_placeholder'), {
            target: { value: 'You can improve it.' },
        });
        fireEvent.click(screen.getByText('messages.send_button'));
        expect(mockSendMessage).toHaveBeenCalledWith(
            expect.objectContaining({
                studentId: 's1',
                contextType: 'rubric',
                contextId: 'r1',
                contextLabel: 'Essay Rubric',
                sender: 'teacher',
                body: 'You can improve it.',
            })
        );
        // notify path inside sendReply with the thread's context label
        expect(mockNotifyStudentMessage).toHaveBeenCalledWith('s1', 'Essay Rubric', 'You can improve it.');
    });

    it('skips the student notification when disabled', async () => {
        mockSettings.notifyStudentsOnMessage = false;
        try {
            const { default: MessagesPage } = await import('../MessagesPage');
            renderWithRouter(<MessagesPage />);

            fireEvent.click(screen.getByText('Essay Rubric').closest('button') as HTMLElement);
            fireEvent.change(screen.getByPlaceholderText('messages.compose_placeholder'), {
                target: { value: 'Quiet reply' },
            });
            fireEvent.click(screen.getByText('messages.send_button'));
            expect(mockSendMessage).toHaveBeenCalled();
            expect(mockNotifyStudentMessage).not.toHaveBeenCalled();

            // same false arm inside sendNewThread (collapse the thread first so
            // only the new-thread composer's textarea is present)
            fireEvent.click(screen.getByText('Essay Rubric').closest('button') as HTMLElement);
            fireEvent.click(screen.getByText('messages.new_thread_button'));
            fireEvent.change(screen.getByLabelText('messages.select_student'), { target: { value: 's1' } });
            fireEvent.change(screen.getByPlaceholderText('messages.compose_placeholder'), {
                target: { value: 'Quiet new thread' },
            });
            fireEvent.click(screen.getByText('messages.send_button'));
            expect(mockSendMessage).toHaveBeenCalled();
            expect(mockNotifyStudentMessage).not.toHaveBeenCalled();
        } finally {
            mockSettings.notifyStudentsOnMessage = true;
        }
    });

    it('shows the empty inbox state when there are no threads', async () => {
        const original = mockMessages.splice(0, mockMessages.length);
        try {
            const { default: MessagesPage } = await import('../MessagesPage');
            renderWithRouter(<MessagesPage />);
            expect(screen.getByText('messages.inbox_empty')).toBeInTheDocument();
            expect(screen.getByText('messages.inbox_empty_desc')).toBeInTheDocument();
        } finally {
            mockMessages.push(...original);
        }
    });
});
