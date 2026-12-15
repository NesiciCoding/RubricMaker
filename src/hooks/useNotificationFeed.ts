import { useCallback, useMemo } from 'react';
import { useEssays, useStudents } from '../context/AppContext';
import { useToGradeWork, type ToGradeWorkSummary } from './useToGradeWork';
import { groupMessageThreads, MessageThread } from '../utils/messageThreads';

/**
 * What the bell shows: the grading work from To grade (#1528), counted exactly as To grade counts
 * it, and unread student messages. The overdue reminder is a snooze on top of the work, not a
 * second list of it: hiding it leaves the work in To grade, and it comes back when more work
 * passes the threshold.
 *
 * Unread messages are deliberately not dismissible here: Message.readByTeacher is
 * already real, per-message, cross-device state, so "clearing" one is marking the
 * underlying message(s) read via markThreadRead/markAllMessagesRead, not a snooze.
 */

const OVERDUE_REMINDER_ID = 'to-grade';

export interface UnreadMessageNotification {
    id: string;
    studentId: string;
    studentName: string;
    unreadCount: number;
    thread: MessageThread;
}

export interface UseNotificationFeedResult {
    toGrade: ToGradeWorkSummary;
    /** Overdue items the teacher has not snoozed; empty once the reminder is hidden. */
    overdueReminder: ToGradeWorkSummary['overdue'];
    messageItems: UnreadMessageNotification[];
    count: number;
    hideOverdueReminder: () => void;
    markThreadRead: (item: UnreadMessageNotification) => void;
    markAllMessagesRead: () => void;
}

export function useNotificationFeed(): UseNotificationFeedResult {
    const toGrade = useToGradeWork();
    // Defaulted: NotificationBell renders on nearly every page, so older test doubles may not stub these.
    const { students = [] } = useStudents();
    const { messages = [], notificationDismissals = [], dismissNotification, markMessageReadByTeacher } = useEssays();

    const overdueFingerprint = toGrade.overdue.reduce(
        (newest, item) => (item.submittedAt > newest ? item.submittedAt : newest),
        ''
    );
    const reminderHidden = notificationDismissals.some(
        (d) => d.id === `overdue_grading:${OVERDUE_REMINDER_ID}` && d.fingerprint === overdueFingerprint
    );
    const overdueReminder = reminderHidden ? [] : toGrade.overdue;

    const hideOverdueReminder = useCallback(
        () => dismissNotification('overdue_grading', OVERDUE_REMINDER_ID, overdueFingerprint),
        [dismissNotification, overdueFingerprint]
    );

    const messageItems = useMemo<UnreadMessageNotification[]>(() => {
        // Only active students count: an archived student's thread stays readable in Messages but
        // must not keep the badge up.
        const active = students.filter((s) => !s.archivedAt);
        return groupMessageThreads(messages)
            .filter((t) => t.unreadByTeacher > 0 && active.some((s) => s.id === t.studentId))
            .map((thread) => ({
                id: `unread_message:${thread.studentId}__${thread.contextType}__${thread.contextId ?? ''}`,
                studentId: thread.studentId,
                studentName: active.find((s) => s.id === thread.studentId)?.name ?? thread.studentId,
                unreadCount: thread.unreadByTeacher,
                thread,
            }))
            .sort((a, b) => a.thread.lastMessage.createdAt.localeCompare(b.thread.lastMessage.createdAt));
    }, [messages, students]);

    const markThreadRead = useCallback(
        (item: UnreadMessageNotification) => {
            item.thread.messages
                .filter((m) => m.sender === 'student' && !m.readByTeacher)
                .forEach((m) => markMessageReadByTeacher(m.id));
        },
        [markMessageReadByTeacher]
    );

    const markAllMessagesRead = useCallback(() => {
        messageItems.forEach((item) => markThreadRead(item));
    }, [messageItems, markThreadRead]);

    return {
        toGrade,
        overdueReminder,
        messageItems,
        count: toGrade.total + messageItems.length,
        hideOverdueReminder,
        markThreadRead,
        markAllMessagesRead,
    };
}
