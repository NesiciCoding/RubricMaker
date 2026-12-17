import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Student, StudentRubric, StudentTest } from '../../types';
import { useConfirm } from '../useConfirm';
import { useToGradeWork } from '../useToGradeWork';
import { useDbStatus } from '../useDbStatus';
import { usePendingSync, retryPendingSync } from '../usePendingSync';
import { addToPendingQueue, loadPendingQueue, removePendingWrites, savePendingSyncError } from '../../store/storage';
import { storageSync } from '../../services/database';

// ─── Mocks ────────────────────────────────────────────────────────────────────

// Mutable state consumed by the store mock (useToGradeWork)
let mockStudents: Student[] = [];
let mockStudentRubrics: StudentRubric[] = [];
let mockStudentTests: StudentTest[] = [];
let mockThreshold = 7;

const makeAppContextMock = () => ({
    students: mockStudents,
    studentRubrics: mockStudentRubrics,
    studentTests: mockStudentTests,
    tests: [{ id: 't1', name: 'Unit test' }],
    settings: { overdueReminderThreshold: mockThreshold },
});
vi.mock('../../context/useStore', () => ({
    useStoreSelector: <T>(selector: (state: ReturnType<typeof makeAppContextMock>) => T): T =>
        selector(makeAppContextMock()),
}));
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

// Mutable unsub functions so we can verify cleanup
let mockUnsubSync = vi.fn();
let mockUnsubAuth = vi.fn();
let capturedAuthCallback: ((user: unknown) => void) | null = null;
let capturedSyncCallback: (() => void) | null = null;
let mockPendingSummary = { count: 0, oldestQueuedAt: null as string | null, lastError: null as string | null };
const { mockFlushPendingQueue } = vi.hoisted(() => ({ mockFlushPendingQueue: vi.fn(async () => {}) }));

vi.mock('../../services/database', () => ({
    storageSync: {
        subscribe: vi.fn((cb: () => void) => {
            capturedSyncCallback = cb;
            return mockUnsubSync;
        }),
        onAuthChange: vi.fn((cb: (user: unknown) => void) => {
            capturedAuthCallback = cb;
            return mockUnsubAuth;
        }),
        isConnected: vi.fn(() => false),
        getStatus: vi.fn(() => 'idle'),
        getLastSyncAt: vi.fn(() => null),
        getCurrentUserId: vi.fn(() => null),
        getPendingSyncSummary: vi.fn(() => mockPendingSummary),
        flushPendingQueue: mockFlushPendingQueue,
    },
}));

// ─── useConfirm ───────────────────────────────────────────────────────────────

describe('useConfirm', () => {
    it('starts with dialog closed', () => {
        const { result } = renderHook(() => useConfirm());
        expect(result.current.dialogProps.open).toBe(false);
    });

    it('confirm() opens the dialog with the provided options', async () => {
        const { result } = renderHook(() => useConfirm());
        act(() => {
            result.current.confirm({ title: 'Delete?', message: 'Are you sure?' });
        });
        expect(result.current.dialogProps.open).toBe(true);
        expect(result.current.dialogProps.title).toBe('Delete?');
        expect(result.current.dialogProps.message).toBe('Are you sure?');
    });

    it('handleConfirm resolves the promise with true and closes the dialog', async () => {
        const { result } = renderHook(() => useConfirm());
        let confirmPromise: Promise<boolean>;

        act(() => {
            confirmPromise = result.current.confirm({ title: 'T', message: 'M' });
        });

        act(() => {
            result.current.dialogProps.onConfirm();
        });

        expect(await confirmPromise!).toBe(true);
        expect(result.current.dialogProps.open).toBe(false);
    });

    it('handleCancel resolves the promise with false and closes the dialog', async () => {
        const { result } = renderHook(() => useConfirm());
        let confirmPromise: Promise<boolean>;

        act(() => {
            confirmPromise = result.current.confirm({ title: 'T', message: 'M' });
        });

        act(() => {
            result.current.dialogProps.onCancel();
        });

        expect(await confirmPromise!).toBe(false);
        expect(result.current.dialogProps.open).toBe(false);
    });

    it('passes optional confirmLabel, cancelLabel, and danger to dialogProps', async () => {
        const { result } = renderHook(() => useConfirm());
        act(() => {
            result.current.confirm({
                title: 'T',
                message: 'M',
                confirmLabel: 'Yes',
                cancelLabel: 'No',
                danger: false,
            });
        });
        expect(result.current.dialogProps.confirmLabel).toBe('Yes');
        expect(result.current.dialogProps.cancelLabel).toBe('No');
        expect(result.current.dialogProps.danger).toBe(false);
    });

    it('danger defaults to true when not specified', async () => {
        const { result } = renderHook(() => useConfirm());
        act(() => {
            result.current.confirm({ title: 'T', message: 'M' });
        });
        expect(result.current.dialogProps.danger).toBe(true);
    });
});

// ─── useToGradeWork ───────────────────────────────────────────────────────────

function daysAgo(n: number): string {
    return new Date(Date.now() - n * 86_400_000).toISOString();
}

describe('useToGradeWork', () => {
    beforeEach(() => {
        mockStudents = [];
        mockStudentRubrics = [];
        mockStudentTests = [];
        mockThreshold = 7;
    });

    it('has no work when nothing has been handed in', () => {
        mockStudents = [{ id: 's1', name: 'Alice', classId: 'c1' }];
        mockStudentRubrics = [{ id: 'sr1', rubricId: 'r1', studentId: 's1', gradedAt: daysAgo(30) } as StudentRubric];
        const { result } = renderHook(() => useToGradeWork());
        expect(result.current.total).toBe(0);
        expect(result.current.overdue).toEqual([]);
    });

    it('returns the configured threshold, defaulting to 7', () => {
        mockThreshold = 14;
        expect(renderHook(() => useToGradeWork()).result.current.threshold).toBe(14);
        mockThreshold = undefined as unknown as number;
        expect(renderHook(() => useToGradeWork()).result.current.threshold).toBe(7);
    });

    it('counts every hand-in and marks the ones past the threshold as overdue', () => {
        mockStudents = [
            { id: 's1', name: 'Alice', classId: 'c1' },
            { id: 's2', name: 'Bob', classId: 'c1' },
        ];
        mockStudentTests = [
            { id: 'st1', testId: 't1', studentId: 's1', status: 'submitted', submittedAt: daysAgo(9) } as StudentTest,
            { id: 'st2', testId: 't1', studentId: 's2', status: 'submitted', submittedAt: daysAgo(1) } as StudentTest,
        ];
        const { result } = renderHook(() => useToGradeWork());
        expect(result.current.total).toBe(2);
        expect(result.current.overdue.map((item) => item.studentId)).toEqual(['s1']);
    });
});

// ─── useDbStatus ─────────────────────────────────────────────────────────────

describe('useDbStatus', () => {
    beforeEach(() => {
        mockUnsubSync = vi.fn();
        mockUnsubAuth = vi.fn();
        capturedAuthCallback = null;
        capturedSyncCallback = null;
        mockPendingSummary = { count: 0, oldestQueuedAt: null, lastError: null };
        vi.clearAllMocks();
    });

    it('returns isConnected=false from the mocked storageSync', () => {
        const { result } = renderHook(() => useDbStatus());
        expect(result.current.isConnected).toBe(false);
    });

    it('returns status from storageSync', () => {
        const { result } = renderHook(() => useDbStatus());
        expect(result.current.status).toBe('idle');
    });

    it('returns null lastSyncAt and userId', () => {
        const { result } = renderHook(() => useDbStatus());
        expect(result.current.lastSyncAt).toBeNull();
        expect(result.current.userId).toBeNull();
    });

    it('starts with currentUser=null', () => {
        const { result } = renderHook(() => useDbStatus());
        expect(result.current.currentUser).toBeNull();
    });

    it('updates currentUser when the auth callback fires', () => {
        const { result } = renderHook(() => useDbStatus());
        const fakeUser = { id: 'u1', email: 'a@b.com' };
        act(() => {
            capturedAuthCallback!(fakeUser);
        });
        expect(result.current.currentUser).toEqual(fakeUser);
    });

    it('re-renders when a storage sync event fires', () => {
        const { result } = renderHook(() => useDbStatus());
        act(() => {
            capturedSyncCallback!();
        });
        expect(result.current.isConnected).toBe(false);
    });

    it('returns the pending sync summary from storageSync', () => {
        mockPendingSummary = { count: 2, oldestQueuedAt: '2026-01-01T10:00:00.000Z', lastError: 'offline' };
        const { result } = renderHook(() => useDbStatus());
        expect(result.current.pendingSync).toEqual(mockPendingSummary);
    });

    it('calls both unsub functions on unmount', () => {
        const { unmount } = renderHook(() => useDbStatus());
        unmount();
        expect(mockUnsubSync).toHaveBeenCalled();
        expect(mockUnsubAuth).toHaveBeenCalled();
    });
});

// ─── usePendingSync ──────────────────────────────────────────────────────────

describe('usePendingSync', () => {
    beforeEach(() => {
        localStorage.clear();
        mockFlushPendingQueue.mockClear();
    });

    it('reports queued changes and updates when the queue changes', () => {
        const { result } = renderHook(() => usePendingSync());
        expect(result.current).toEqual({ count: 0, oldestQueuedAt: null, lastError: null });

        act(() => {
            addToPendingQueue({ entity: 'rubric', action: 'upsert', payload: { id: 'r1' } });
        });
        expect(result.current.count).toBe(1);
        expect(result.current.oldestQueuedAt).toBeTruthy();

        act(() => {
            savePendingSyncError('offline');
        });
        expect(result.current.lastError).toBe('offline');

        act(() => {
            removePendingWrites(loadPendingQueue().map((op) => op.id));
        });
        expect(result.current).toEqual({ count: 0, oldestQueuedAt: null, lastError: null });
    });

    it('flushes the queue and returns the remaining count', async () => {
        addToPendingQueue({ entity: 'rubric', action: 'upsert', payload: { id: 'r1' } });
        await expect(retryPendingSync()).resolves.toBe(1);
        expect(storageSync.flushPendingQueue).toHaveBeenCalled();
    });
});
