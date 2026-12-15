import { fireEvent, render, screen, within } from '@testing-library/react';
import { axe } from 'jest-axe';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
    ModerationPendingNotification,
    OverdueGradingNotification,
    UnreadMessageNotification,
} from '../../../hooks/useNotificationFeed';

const feed = vi.hoisted(() => ({
    overdueItems: [] as OverdueGradingNotification[],
    messageItems: [] as UnreadMessageNotification[],
    moderationItems: [] as ModerationPendingNotification[],
    dismiss: vi.fn(),
    dismissAll: vi.fn(),
    markThreadRead: vi.fn(),
    markAllMessagesRead: vi.fn(),
}));

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: Record<string, unknown>) => (opts?.name ? `${key}:${String(opts.name)}` : key),
    }),
}));

vi.mock('../../../hooks/useNotificationFeed', () => ({
    useNotificationFeed: () => ({
        ...feed,
        items: [...feed.overdueItems, ...feed.messageItems, ...feed.moderationItems],
        count: feed.overdueItems.length + feed.messageItems.length + feed.moderationItems.length,
        threshold: 7,
    }),
}));

function overdue(n: number): OverdueGradingNotification {
    return {
        id: `o${n}`,
        sortKey: `${n}`,
        type: 'overdue_grading',
        entityId: `test:t${n}`,
        fingerprint: 'f',
        kind: 'test',
        title: `Test ${n}`,
        waitingCount: 2,
        daysSince: 9,
        path: `/tests/t${n}/grade`,
    };
}

function message(n: number): UnreadMessageNotification {
    return {
        id: `m${n}`,
        sortKey: `${n}`,
        type: 'unread_message',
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
    feed.overdueItems = [];
    feed.messageItems = [];
    feed.moderationItems = [];
});

describe('NotificationBell', () => {
    it('lists every item, not just the first five', async () => {
        feed.overdueItems = Array.from({ length: 8 }, (_, i) => overdue(i + 1));
        await renderAt();
        fireEvent.click(screen.getByRole('button', { name: 'notifications.bell_title' }));
        expect(within(panel()).getByText('Test 8')).toBeInTheDocument();
    });

    it('dismisses one overdue item without opening it', async () => {
        feed.overdueItems = [overdue(1), overdue(2)];
        await renderAt();
        fireEvent.click(screen.getByRole('button', { name: 'notifications.bell_title' }));
        fireEvent.click(within(panel()).getByRole('button', { name: 'notifications.dismiss_item:Test 2' }));
        expect(feed.dismiss).toHaveBeenCalledWith(feed.overdueItems[1]);
        expect(screen.getByTestId('where')).toHaveTextContent(/^\/$/);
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

    it('opens an item and closes the panel', async () => {
        feed.overdueItems = [overdue(1)];
        await renderAt();
        fireEvent.click(screen.getByRole('button', { name: 'notifications.bell_title' }));
        fireEvent.click(within(panel()).getByRole('button', { name: /^Test 1/ }));
        expect(screen.getByTestId('where')).toHaveTextContent('/tests/t1/grade');
        expect(screen.queryByRole('region', { name: 'notifications.panel_label' })).not.toBeInTheDocument();
    });

    it('links to the messages inbox', async () => {
        await renderAt();
        fireEvent.click(screen.getByRole('button', { name: 'notifications.bell_title' }));
        fireEvent.click(within(panel()).getByRole('button', { name: 'notifications.open_messages' }));
        expect(screen.getByTestId('where')).toHaveTextContent('/messages');
    });

    it('opens itself for a link to the old Notifications page and tidies the address', async () => {
        feed.overdueItems = [overdue(1)];
        await renderAt('/messages?notifications=open');
        expect(panel()).toBeInTheDocument();
        expect(screen.getByTestId('where')).toHaveTextContent(/^\/messages$/);
    });

    it('has no axe violations with the panel open', async () => {
        feed.overdueItems = [overdue(1)];
        feed.messageItems = [message(1)];
        await renderAt();
        fireEvent.click(screen.getByRole('button', { name: 'notifications.bell_title' }));
        expect((await axe(panel())).violations.map((v) => v.id)).toEqual([]);
    });
});
