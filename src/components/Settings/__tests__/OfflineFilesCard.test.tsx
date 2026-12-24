import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Attachment } from '../../../types';
import OfflineFilesCard from '../OfflineFilesCard';

const mocks = vi.hoisted(() => ({
    connected: true,
    userId: 'teacher-1' as string | null,
    state: {} as Record<string, unknown>,
    planPrefetch: vi.fn(),
    prefetchAttachments: vi.fn(),
}));

vi.mock('../../../hooks/useDbStatus', () => ({
    useDbStatus: () => ({ isConnected: mocks.connected, userId: mocks.userId }),
}));
vi.mock('../../../context/useStore', () => ({
    useStoreSelector: (select: (s: Record<string, unknown>) => unknown) => select(mocks.state),
}));
vi.mock('../../../services/offlinePrefetch', () => ({
    PREFETCH_CAP_BYTES: 500 * 1024 * 1024,
    planPrefetch: mocks.planPrefetch,
    prefetchAttachments: mocks.prefetchAttachments,
}));
vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, vars?: Record<string, unknown>) => (vars ? `${key} ${JSON.stringify(vars)}` : key),
    }),
}));

const file = (id: string, studentId: string): Attachment => ({
    id,
    name: `${id}.pdf`,
    mimeType: 'application/pdf',
    dataUrl: '',
    storagePath: `u/${id}`,
    size: 2 * 1024 * 1024,
    addedAt: '2026-01-01T00:00:00.000Z',
    studentId,
});

const plan = (files: Attachment[], extra: Record<string, unknown> = {}) => ({
    files,
    bytes: 0,
    overCap: 0,
    overCapBytes: 0,
    unavailable: 0,
    owner: 'teacher-1',
    ...extra,
});

beforeEach(() => {
    vi.clearAllMocks();
    mocks.connected = true;
    mocks.userId = 'teacher-1';
    mocks.state = {
        attachments: [file('a', 's1'), file('b', 's2')],
        students: [
            { id: 's1', name: 'Ann', classId: 'c1' },
            { id: 's2', name: 'Bo', classId: 'c2' },
        ],
        classes: [
            { id: 'c1', name: '3A' },
            { id: 'c2', name: '3B' },
        ],
        rubrics: [],
        settings: { activeClassId: 'c1' },
    };
});

describe('OfflineFilesCard', () => {
    it('is hidden without a cloud connection', () => {
        mocks.connected = false;
        const { container } = render(<OfflineFilesCard />);
        expect(container).toBeEmptyDOMElement();
    });

    it('names the active class and checks only its files', async () => {
        mocks.planPrefetch.mockResolvedValue(plan([]));
        render(<OfflineFilesCard />);
        expect(screen.getByText(/offline_files_intro/).textContent).toContain('"scope":"3A"');

        fireEvent.click(screen.getByRole('button', { name: /offline_files_action_check/ }));

        expect(await screen.findByText('settings.offline_files_none_missing')).toBeInTheDocument();
        expect(mocks.planPrefetch.mock.calls[0][0].map((a: Attachment) => a.id)).toEqual(['a']);
        expect(mocks.planPrefetch.mock.calls[0][1]).toBe('teacher-1');
    });

    it('says "all your classes" when no class is active', () => {
        mocks.state = { ...mocks.state, settings: {} };
        render(<OfflineFilesCard />);
        expect(screen.getByText(/offline_files_intro/).textContent).toContain('settings.offline_files_scope_all');
    });

    it('shows the estimate and the cap, then downloads and reports what it kept', async () => {
        const planned = plan([file('a', 's1')], {
            bytes: 2 * 1024 * 1024,
            overCap: 2,
            overCapBytes: 600 * 1024 * 1024,
        });
        mocks.planPrefetch.mockResolvedValue(planned);
        let finish: (r: unknown) => void = () => {};
        mocks.prefetchAttachments.mockImplementation(
            (_plan: unknown, { onProgress }: { onProgress: (d: number, t: number) => void }) => {
                onProgress(0, 1);
                return new Promise((resolve) => (finish = resolve));
            }
        );
        render(<OfflineFilesCard />);
        fireEvent.click(screen.getByRole('button', { name: /offline_files_action_check/ }));

        expect((await screen.findByText(/offline_files_missing/)).textContent).toContain('"size":"2.0 MB"');
        expect(screen.getByText(/offline_files_over_cap/).textContent).toContain('"cap":"500.0 MB"');

        fireEvent.click(screen.getByRole('button', { name: /offline_files_action_keep/ }));
        expect(await screen.findByText(/offline_files_progress /)).toBeInTheDocument();
        expect(screen.getByRole('progressbar')).toBeInTheDocument();
        expect(mocks.prefetchAttachments).toHaveBeenCalledWith(planned, expect.anything());

        await act(async () => finish({ kept: 1, failed: 0, stopped: false }));
        expect(screen.getByText(/offline_files_kept/).textContent).toContain('"count":1');
        expect(screen.queryByText(/offline_files_failed/)).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: /offline_files_action_check/ })).toBeInTheDocument();
    });

    it('stops a run on request and says files are missing when some failed', async () => {
        mocks.planPrefetch.mockResolvedValue(plan([file('a', 's1')], { bytes: 1 }));
        let signal: AbortSignal | undefined;
        mocks.prefetchAttachments.mockImplementation(
            (_plan: unknown, opts: { signal: AbortSignal }) =>
                new Promise((resolve) => {
                    signal = opts.signal;
                    opts.signal.addEventListener('abort', () => resolve({ kept: 0, failed: 0, stopped: true }));
                })
        );
        render(<OfflineFilesCard />);
        fireEvent.click(screen.getByRole('button', { name: /offline_files_action_check/ }));
        fireEvent.click(await screen.findByRole('button', { name: /offline_files_action_keep/ }));
        fireEvent.click(await screen.findByRole('button', { name: /offline_files_action_stop/ }));

        expect(await screen.findByText('settings.offline_files_stopped')).toBeInTheDocument();
        expect(signal?.aborted).toBe(true);

        mocks.prefetchAttachments.mockResolvedValue({ kept: 0, failed: 1, stopped: false });
        fireEvent.click(screen.getByRole('button', { name: /offline_files_action_check/ }));
        fireEvent.click(await screen.findByRole('button', { name: /offline_files_action_keep/ }));
        expect((await screen.findByText(/offline_files_failed/)).textContent).toContain('"count":1');
    });

    it('says which files no download can bring, instead of calling everything present', async () => {
        mocks.planPrefetch.mockResolvedValue(plan([], { unavailable: 2 }));
        render(<OfflineFilesCard />);
        fireEvent.click(screen.getByRole('button', { name: /offline_files_action_check/ }));

        expect((await screen.findByText(/offline_files_unavailable/)).textContent).toContain('"count":2');
        expect(screen.queryByText('settings.offline_files_none_missing')).not.toBeInTheDocument();
    });

    it('drops a plan once the class or roster in scope changes, and ignores a check that finishes after', async () => {
        mocks.planPrefetch.mockResolvedValue(plan([file('a', 's1')], { bytes: 1 }));
        const { rerender } = render(<OfflineFilesCard />);
        fireEvent.click(screen.getByRole('button', { name: /offline_files_action_check/ }));
        await screen.findByRole('button', { name: /offline_files_action_keep/ });

        mocks.state = { ...mocks.state, settings: { activeClassId: 'c2' } };
        rerender(<OfflineFilesCard />);
        expect(screen.queryByRole('button', { name: /offline_files_action_keep/ })).not.toBeInTheDocument();

        let finish: (p: unknown) => void = () => {};
        mocks.planPrefetch.mockReturnValueOnce(new Promise((r) => (finish = r)));
        fireEvent.click(screen.getByRole('button', { name: /offline_files_action_check/ }));
        mocks.state = { ...mocks.state, settings: {} };
        rerender(<OfflineFilesCard />);
        await act(async () => finish(plan([file('b', 's2')], { bytes: 1 })));

        expect(screen.queryByRole('button', { name: /offline_files_action_keep/ })).not.toBeInTheDocument();
        expect(mocks.prefetchAttachments).not.toHaveBeenCalled();
    });

    it('does not bring a plan or a check back when the scope returns to what it was', async () => {
        mocks.planPrefetch.mockResolvedValue(plan([file('a', 's1')], { bytes: 1 }));
        const { rerender } = render(<OfflineFilesCard />);
        fireEvent.click(screen.getByRole('button', { name: /offline_files_action_check/ }));
        await screen.findByRole('button', { name: /offline_files_action_keep/ });

        const scopeA = mocks.state;
        mocks.state = { ...scopeA, settings: { activeClassId: 'c2' } };
        rerender(<OfflineFilesCard />);
        mocks.state = scopeA;
        rerender(<OfflineFilesCard />);
        expect(screen.queryByRole('button', { name: /offline_files_action_keep/ })).not.toBeInTheDocument();

        let finish: (p: unknown) => void = () => {};
        mocks.planPrefetch.mockReturnValueOnce(new Promise((r) => (finish = r)));
        fireEvent.click(screen.getByRole('button', { name: /offline_files_action_check/ }));
        mocks.state = { ...scopeA, settings: { activeClassId: 'c2' } };
        rerender(<OfflineFilesCard />);
        mocks.state = scopeA;
        rerender(<OfflineFilesCard />);
        await act(async () => finish(plan([file('a', 's1')], { bytes: 1 })));

        expect(screen.queryByRole('button', { name: /offline_files_action_keep/ })).not.toBeInTheDocument();
    });

    it('drops a plan when a file in it was uploaded again under another path', async () => {
        mocks.planPrefetch.mockResolvedValue(plan([file('a', 's1')], { bytes: 1 }));
        const { rerender } = render(<OfflineFilesCard />);
        fireEvent.click(screen.getByRole('button', { name: /offline_files_action_check/ }));
        await screen.findByRole('button', { name: /offline_files_action_keep/ });

        mocks.state = { ...mocks.state, attachments: [{ ...file('a', 's1'), storagePath: 'u/a-2' }, file('b', 's2')] };
        rerender(<OfflineFilesCard />);

        expect(screen.queryByRole('button', { name: /offline_files_action_keep/ })).not.toBeInTheDocument();
    });

    it('offers no plan made under another account, nor one whose check saw the account change', async () => {
        mocks.planPrefetch.mockResolvedValue(plan([file('a', 's1')], { bytes: 1 }));
        const { rerender } = render(<OfflineFilesCard />);
        fireEvent.click(screen.getByRole('button', { name: /offline_files_action_check/ }));
        await screen.findByRole('button', { name: /offline_files_action_keep/ });

        mocks.userId = 'teacher-2';
        rerender(<OfflineFilesCard />);
        expect(screen.queryByRole('button', { name: /offline_files_action_keep/ })).not.toBeInTheDocument();

        mocks.planPrefetch.mockResolvedValue(null);
        fireEvent.click(screen.getByRole('button', { name: /offline_files_action_check/ }));
        expect(await screen.findByRole('button', { name: /offline_files_action_check/ })).toBeEnabled();
        expect(mocks.prefetchAttachments).not.toHaveBeenCalled();
    });
});
