import { fireEvent, render, screen, within } from '@testing-library/react';
import { axe } from 'jest-axe';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { UnreadMessageNotification } from '../../../hooks/useNotificationFeed';
import type { ToGradeItem } from '../../../utils/toGrade';
import type { ModerationQueueItem } from '../../../utils/coGradingModerationQueue';

const feed = vi.hoisted(() => ({
    items: [] as ToGradeItem[],
    disputes: [] as ModerationQueueItem[],
    overdueReminder: [] as ToGradeItem[],
    messageItems: [] as UnreadMessageNotification[],
    hideOverdueReminder: vi.fn(),
    markThreadRead: vi.fn(),
    markAllMessagesRead: vi.fn(),
}));

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: Record<string, unknown>) => (opts?.name ? `${key}:${String(opts.name)}` : key),
    }),
}));

vi.mock('../../../hooks/useNotificationFeed', () => ({
    useNotificationFeed: () => {
        const total = feed.items.length + feed.disputes.length;
        return {
            ...feed,
            toGrade: { items: feed.items, disputes: feed.disputes, total, overdue: feed.overdueReminder, threshold: 7 },
            count: total + feed.messageItems.length,
        };
    },
}));

function item(n: number): ToGradeItem {
    return {
        kind: 'test',
        groupKey: 'test:t1',
        groupTitle: 'Test 1',
        studentId: `s${n}`,
        submittedAt: '2026-01-01',
        testId: 't1',
        studentTestId: `st${n}`,
    };
}

function message(n: number): UnreadMessageNotification {
    return {
        id: `m${n}`,
        studentId: `s${n}`,
        studentName: `Student ${n}`,
        unreadCount: 1,
        thread: {} as UnreadMessageNotification['thread'],
    };
}

function Where() {
    const { pathname, search } = useLocation();
    return <span data-testid="where">{`${pathname}${search}`}</span>;
}

async function renderAt(url = '/') {
    const { default: NotificationBell } = await import('../NotificationBell');
    const router = createMemoryRouter(
        [
            {
                path: '*',
                element: (
                    <>
                        <NotificationBell />
                        <Where />
                    </>
                ),
            },
        ],
        { initialEntries: [url] }
    );
    render(<RouterProvider router={router} />);
}

const panel = () => screen.getByRole('region', { name: 'notifications.panel_label' });

beforeEach(() => {
    vi.clearAllMocks();
    feed.items = [];
    feed.disputes = [];
    feed.overdueReminder = [];
    feed.messageItems = [];
});

describe('NotificationBell', () => {
    it('shows the To grade count, disputed second marks included, and opens To grade (#1528)', async () => {
        feed.items = [item(1), item(2)];
        feed.disputes = [{} as ModerationQueueItem];
        await renderAt();
        expect(screen.getByRole('button', { name: 'notifications.bell_title' })).toHaveTextContent('3');
        fireEvent.click(screen.getByRole('button', { name: 'notifications.bell_title' }));
        const row = within(panel()).getByRole('button', { name: /navigation\.to_grade/ });
        expect(row).toHaveTextContent('3');
        expect(row).toHaveTextContent('notifications.to_grade_disputes');
        fireEvent.click(row);
        expect(screen.getByTestId('where')).toHaveTextContent(/^\/to-grade$/);
        expect(screen.queryByRole('region', { name: 'notifications.panel_label' })).not.toBeInTheDocument();
    });

    it('shows the overdue reminder and hides it without leaving the page', async () => {
        feed.items = [item(1)];
        feed.overdueReminder = [item(1)];
        await renderAt();
        fireEvent.click(screen.getByRole('button', { name: 'notifications.bell_title' }));
        expect(within(panel()).getByText('notifications.overdue_reminder')).toBeInTheDocument();
        fireEvent.click(within(panel()).getByRole('button', { name: 'notifications.hide_overdue_reminder' }));
        expect(feed.hideOverdueReminder).toHaveBeenCalled();
        expect(screen.getByTestId('where')).toHaveTextContent(/^\/$/);
    });

    it('offers no reminder to hide when nothing is overdue', async () => {
        feed.items = [item(1)];
        await renderAt();
        fireEvent.click(screen.getByRole('button', { name: 'notifications.bell_title' }));
        expect(within(panel()).queryByText('notifications.overdue_reminder')).not.toBeInTheDocument();
        expect(
            within(panel()).queryByRole('button', { name: 'notifications.hide_overdue_reminder' })
        ).not.toBeInTheDocument();
    });

    it('says all is up to date when there is no work and no message', async () => {
        await renderAt();
        fireEvent.click(screen.getByRole('button', { name: 'notifications.bell_title' }));
        expect(within(panel()).getByText('notifications.all_up_to_date')).toBeInTheDocument();
    });

    it('marks one thread read, or all of them, from the messages section', async () => {
        feed.messageItems = [message(1), message(2)];
        await renderAt();
        fireEvent.click(screen.getByRole('button', { name: 'notifications.bell_title' }));
        fireEvent.click(within(panel()).getByRole('button', { name: 'notifications.mark_item_read:Student 1' }));
        expect(feed.markThreadRead).toHaveBeenCalledWith(feed.messageItems[0]);
        fireEvent.click(within(panel()).getByRole('button', { name: 'notifications.mark_all_read' }));
        expect(feed.markAllMessagesRead).toHaveBeenCalled();
    });

    it('links to the messages inbox', async () => {
        await renderAt();
        fireEvent.click(screen.getByRole('button', { name: 'notifications.bell_title' }));
        fireEvent.click(within(panel()).getByRole('button', { name: 'notifications.open_messages' }));
        expect(screen.getByTestId('where')).toHaveTextContent('/messages');
    });

    it('opens itself for a link to the old Notifications page and tidies the address', async () => {
        feed.items = [item(1)];
        await renderAt('/messages?notifications=open');
        expect(panel()).toBeInTheDocument();
        expect(screen.getByTestId('where')).toHaveTextContent(/^\/messages$/);
    });

    it('has no axe violations with the panel open', async () => {
        feed.items = [item(1)];
        feed.overdueReminder = [item(1)];
        feed.disputes = [{} as ModerationQueueItem];
        feed.messageItems = [message(1)];
        await renderAt();
        fireEvent.click(screen.getByRole('button', { name: 'notifications.bell_title' }));
        expect((await axe(panel())).violations.map((v) => v.id)).toEqual([]);
    });
});
