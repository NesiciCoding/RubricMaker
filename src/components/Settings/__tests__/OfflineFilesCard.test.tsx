import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Attachment } from '../../../types';
import OfflineFilesCard from '../OfflineFilesCard';

const mocks = vi.hoisted(() => ({
    connected: true,
    state: {} as Record<string, unknown>,
    planPrefetch: vi.fn(),
    prefetchAttachments: vi.fn(),
}));

vi.mock('../../../hooks/useDbStatus', () => ({ useDbStatus: () => ({ isConnected: mocks.connected }) }));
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

beforeEach(() => {
    vi.clearAllMocks();
    mocks.connected = true;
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
        mocks.planPrefetch.mockResolvedValue({ files: [], bytes: 0, overCap: 0, overCapBytes: 0 });
        render(<OfflineFilesCard />);
        expect(screen.getByText(/offline_files_intro/).textContent).toContain('"scope":"3A"');

        fireEvent.click(screen.getByRole('button', { name: /offline_files_action_check/ }));

        expect(await screen.findByText('settings.offline_files_none_missing')).toBeInTheDocument();
        expect(mocks.planPrefetch.mock.calls[0][0].map((a: Attachment) => a.id)).toEqual(['a']);
    });

    it('says "all your classes" when no class is active', () => {
        mocks.state = { ...mocks.state, settings: {} };
        render(<OfflineFilesCard />);
        expect(screen.getByText(/offline_files_intro/).textContent).toContain('settings.offline_files_scope_all');
    });

    it('shows the estimate and the cap, then downloads and reports what it kept', async () => {
        const plan = { files: [file('a', 's1')], bytes: 2 * 1024 * 1024, overCap: 2, overCapBytes: 600 * 1024 * 1024 };
        mocks.planPrefetch.mockResolvedValue(plan);
        let finish: (r: unknown) => void = () => {};
        mocks.prefetchAttachments.mockImplementation(
            (_files: Attachment[], { onProgress }: { onProgress: (d: number, t: number) => void }) => {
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
        expect(mocks.prefetchAttachments).toHaveBeenCalledWith(plan.files, expect.anything());

        await act(async () => finish({ kept: 1, failed: 0, stopped: false }));
        expect(screen.getByText(/offline_files_kept/).textContent).toContain('"count":1');
        expect(screen.queryByText(/offline_files_failed/)).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: /offline_files_action_check/ })).toBeInTheDocument();
    });

    it('stops a run on request and says files are missing when some failed', async () => {
        mocks.planPrefetch.mockResolvedValue({ files: [file('a', 's1')], bytes: 1, overCap: 0, overCapBytes: 0 });
        let signal: AbortSignal | undefined;
        mocks.prefetchAttachments.mockImplementation(
            (_files: Attachment[], opts: { signal: AbortSignal }) =>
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
});
