import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { SessionRecording } from '../../../types';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (k: string, fbOrOpts?: string | Record<string, unknown>) => {
            if (typeof fbOrOpts === 'string') return fbOrOpts;
            return fbOrOpts ? `${k}:${JSON.stringify(fbOrOpts)}` : k;
        },
    }),
}));

const { mockStart, mockStop, mockStatusRef, mockPutBlob, mockEstimateUsage } = vi.hoisted(() => ({
    mockStart: vi.fn(),
    mockStop: vi.fn(),
    mockStatusRef: { current: 'idle' as 'idle' | 'recording' | 'stopped' | 'error' },
    mockPutBlob: vi.fn(async () => ({})),
    mockEstimateUsage: vi.fn(async () => ({ usage: 0, quota: 1_000_000_000 })),
}));

vi.mock('../../../hooks/useMediaRecorder', () => ({
    useMediaRecorder: () => ({
        status: mockStatusRef.current,
        recordingKey: null,
        error: null,
        start: mockStart,
        stop: mockStop,
    }),
}));

vi.mock('../../../services/mediaStore', () => ({
    putBlob: mockPutBlob,
    estimateUsage: mockEstimateUsage,
}));

import RecordingControls from '../RecordingControls';

const mocks = vi.hoisted(() => ({
    showToast: vi.fn(),
    createObjectURL: vi.fn(),
    revokeObjectURL: vi.fn(),
}));

vi.mock('../../../hooks/useToast', () => ({
    useToast: () => ({ showToast: mocks.showToast }),
}));
import React from 'react';

describe('RecordingControls', () => {
    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;

    beforeEach(() => {
        mockStatusRef.current = 'idle';
        mockStart.mockReset();
        mockStop.mockReset();
        mockPutBlob.mockClear();
        mockEstimateUsage.mockReset().mockResolvedValue({ usage: 0, quota: 1_000_000_000 });
        URL.createObjectURL = vi.fn(() => 'blob:mock-url');
        URL.revokeObjectURL = vi.fn();
    });

    afterEach(() => {
        URL.createObjectURL = originalCreateObjectURL;
        URL.revokeObjectURL = originalRevokeObjectURL;
    });

    it('renders record buttons and disables video when sync is not configured', () => {
        render(<RecordingControls recordings={[]} onChange={vi.fn()} syncConfigured={false} />);
        expect(screen.getByText('recordings.record_audio')).toBeInTheDocument();
        const videoBtn = screen.getByText('recordings.record_video').closest('button');
        expect(videoBtn).toBeDisabled();
        expect(screen.getByText('recordings.local_only_warning')).toBeInTheDocument();
    });

    it('enables video recording when sync is configured', () => {
        render(<RecordingControls recordings={[]} onChange={vi.fn()} syncConfigured={true} />);
        const videoBtn = screen.getByText('recordings.record_video').closest('button');
        expect(videoBtn).not.toBeDisabled();
        expect(screen.queryByText('recordings.local_only_warning')).not.toBeInTheDocument();
    });

    it('blocks starting a recording when quota headroom is too low', async () => {
        mockEstimateUsage.mockResolvedValue({ usage: 999_950_000, quota: 1_000_000_000 }); // 50KB headroom
        render(<RecordingControls recordings={[]} onChange={vi.fn()} syncConfigured={false} />);
        fireEvent.click(screen.getByText('recordings.record_audio'));
        await waitFor(() => expect(mockEstimateUsage).toHaveBeenCalled());
        expect(mockStart).not.toHaveBeenCalled();
    });

    it('starts a recording when there is enough headroom', async () => {
        mockStart.mockResolvedValue(true);
        render(<RecordingControls recordings={[]} onChange={vi.fn()} syncConfigured={false} />);
        fireEvent.click(screen.getByText('recordings.record_audio'));
        await waitFor(() => expect(mockStart).toHaveBeenCalledWith({ video: false }));
    });

    it('saves the blob and appends metadata on stop', async () => {
        mockStatusRef.current = 'recording';
        mockStop.mockResolvedValue({ blob: new Blob(['x'], { type: 'audio/webm' }), mimeType: 'audio/webm' });
        const onChange = vi.fn();
        render(<RecordingControls recordings={[]} onChange={onChange} syncConfigured={false} />);
        fireEvent.click(screen.getByText('recordings.stop_recording'));
        await waitFor(() => expect(mockPutBlob).toHaveBeenCalled());
        await waitFor(() => expect(onChange).toHaveBeenCalled());
        const newRecordings = onChange.mock.calls[0][0] as SessionRecording[];
        expect(newRecordings).toHaveLength(1);
        expect(newRecordings[0].mediaType).toBe('audio');
        expect(newRecordings[0].mimeType).toBe('audio/webm');
    });

    it('keeps the recording available for retry/download when saving fails', async () => {
        mockStatusRef.current = 'recording';
        mockStop.mockResolvedValue({ blob: new Blob(['x'], { type: 'audio/webm' }), mimeType: 'audio/webm' });
        mockPutBlob.mockRejectedValueOnce(new Error('quota exceeded')).mockResolvedValueOnce({});
        const onChange = vi.fn();
        render(<RecordingControls recordings={[]} onChange={onChange} syncConfigured={false} />);

        fireEvent.click(screen.getByText('recordings.stop_recording'));
        await waitFor(() => expect(mockPutBlob).toHaveBeenCalledTimes(1));
        expect(onChange).not.toHaveBeenCalled();

        const downloadLink = await screen.findByText('recordings.download');
        expect(downloadLink.closest('a')).toHaveAttribute('href', 'blob:mock-url');

        fireEvent.click(screen.getByText('recordings.retry_save'));
        await waitFor(() => expect(mockPutBlob).toHaveBeenCalledTimes(2));
        await waitFor(() => expect(onChange).toHaveBeenCalled());
        expect(screen.queryByText('recordings.retry_save')).not.toBeInTheDocument();
    });

    it('discards a too-large recording without saving', async () => {
        mockStatusRef.current = 'recording';
        const bigBlob = { size: 60 * 1024 * 1024, type: 'audio/webm' } as unknown as Blob;
        mockStop.mockResolvedValue({ blob: bigBlob, mimeType: 'audio/webm' });
        const onChange = vi.fn();
        render(<RecordingControls recordings={[]} onChange={onChange} syncConfigured={false} />);
        fireEvent.click(screen.getByText('recordings.stop_recording'));
        await waitFor(() => expect(mockStop).toHaveBeenCalled());
        expect(mockPutBlob).not.toHaveBeenCalled();
        expect(onChange).not.toHaveBeenCalled();
    });

    it('lists existing recordings and discards on click', () => {
        const recordings: SessionRecording[] = [
            {
                id: 'rec1',
                mediaType: 'audio',
                mimeType: 'audio/webm',
                durationSec: 12,
                sizeBytes: 1000,
                createdAt: '2024-01-01T00:00:00.000Z',
            },
        ];
        const onChange = vi.fn();
        render(<RecordingControls recordings={recordings} onChange={onChange} syncConfigured={false} />);
        expect(screen.getByText(/recordings.type_audio/)).toBeInTheDocument();
        fireEvent.click(screen.getByLabelText('recordings.discard'));
        expect(onChange).toHaveBeenCalledWith([]);
    });
});

describe('RecordingControls', () => {
    beforeEach(() => {
        mockStatusRef.current = 'idle';
        mockPutBlob.mockResolvedValue({});
        mockEstimateUsage.mockResolvedValue({ quota: 0, usage: 0 });
        mockStart.mockResolvedValue(true);
        mockStop.mockResolvedValue({ blob: new Blob(['x'], { type: 'audio/webm' }), mimeType: 'audio/webm' });
        vi.stubGlobal('URL', {
            ...URL,
            createObjectURL: mocks.createObjectURL,
            revokeObjectURL: mocks.revokeObjectURL,
        });
        mocks.createObjectURL.mockReturnValue('blob:mock');
    });

    afterEach(() => {
        vi.clearAllMocks();
        vi.unstubAllGlobals();
    });

    function renderControls(overrides: Partial<React.ComponentProps<typeof RecordingControls>> = {}) {
        return render(<RecordingControls recordings={[]} onChange={vi.fn()} syncConfigured={false} {...overrides} />);
    }

    it('warns when sync is not configured and disables video recording', () => {
        renderControls();
        expect(screen.getByText('recordings.local_only_warning')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /recordings.record_video/ })).toBeDisabled();
    });

    it('records audio and persists the recording on stop', async () => {
        const onChange = vi.fn();
        const r = renderControls({ onChange, syncConfigured: true });
        const rerenderRecording = () =>
            r.rerender(<RecordingControls recordings={[]} onChange={onChange} syncConfigured />);

        fireEvent.click(screen.getByRole('button', { name: /recordings.record_audio/ }));
        await act(async () => undefined);
        expect(mockStart).toHaveBeenCalledWith({ video: false });

        // flip the recorder into recording state and re-render
        mockStatusRef.current = 'recording';
        rerenderRecording();
        fireEvent.click(screen.getByRole('button', { name: /recordings.stop_recording/ }));
        await act(async () => undefined);
        expect(mockStop).toHaveBeenCalledTimes(1);
        expect(mockPutBlob).toHaveBeenCalled();
        expect(onChange).toHaveBeenCalledWith([
            expect.objectContaining({
                mediaType: 'audio',
                mimeType: 'audio/webm',
                durationSec: expect.any(Number),
                synced: false,
            }),
        ]);
    });

    it('records video with a duration when sync is configured', async () => {
        const onChange = vi.fn();
        const r = renderControls({ onChange, syncConfigured: true });
        const rerenderRecording = () =>
            r.rerender(<RecordingControls recordings={[]} onChange={onChange} syncConfigured />);
        fireEvent.click(screen.getByRole('button', { name: /recordings.record_video/ }));
        await act(async () => undefined);
        expect(mockStart).toHaveBeenCalledWith({ video: true });

        mockStatusRef.current = 'recording';
        rerenderRecording();
        fireEvent.click(screen.getByRole('button', { name: /recordings.stop_recording/ }));
        await act(async () => undefined);
        expect(onChange).toHaveBeenCalledWith([expect.objectContaining({ mediaType: 'video' })]);
    });

    it('blocks video when sync is missing, warns on quota, and reports start errors', async () => {
        renderControls();
        // quota warning path (audio)
        mockEstimateUsage.mockResolvedValueOnce({ quota: 100, usage: 90 }); // 10MB headroom < 60MB
        fireEvent.click(screen.getByRole('button', { name: /recordings.record_audio/ }));
        await act(async () => undefined);
        expect(mocks.showToast).toHaveBeenCalledWith('recordings.quota_warning', 'warning');
        expect(mockStart).not.toHaveBeenCalled();

        // start error path
        mockEstimateUsage.mockResolvedValueOnce({ quota: 0, usage: 0 });
        mockStart.mockResolvedValueOnce(false);
        fireEvent.click(screen.getByRole('button', { name: /recordings.record_audio/ }));
        await act(async () => undefined);
        expect(mocks.showToast).toHaveBeenCalledWith('recordings.start_error', 'error');
    });

    it('rejects oversized recordings and retries failed saves', async () => {
        const onChange = vi.fn();
        const bigBlob = new Blob([new ArrayBuffer(51 * 1024 * 1024)]);
        mockStop.mockResolvedValueOnce({ blob: bigBlob, mimeType: 'video/mp4' });
        const r = renderControls({ onChange, syncConfigured: true });
        const rerenderRecording = () =>
            r.rerender(<RecordingControls recordings={[]} onChange={onChange} syncConfigured />);

        mockStatusRef.current = 'recording';
        rerenderRecording();
        fireEvent.click(screen.getByRole('button', { name: /recordings.stop_recording/ }));
        await act(async () => undefined);
        expect(mocks.showToast).toHaveBeenCalledWith('recordings.too_large_warning', 'warning');
        expect(mockPutBlob).not.toHaveBeenCalled();

        // save failure → pending alert with retry, download, and discard
        mockPutBlob.mockRejectedValueOnce(new Error('storage down'));
        mockStop.mockResolvedValueOnce({ blob: new Blob(['y'], { type: 'audio/webm' }), mimeType: 'audio/webm' });
        fireEvent.click(screen.getByRole('button', { name: /recordings.stop_recording/ }));
        expect(await screen.findByRole('alert')).toBeInTheDocument();
        expect(screen.getByText('recordings.save_error')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: /recordings.download/ })).toHaveAttribute('href', 'blob:mock');

        // retry succeeds
        mockPutBlob.mockResolvedValueOnce({});
        fireEvent.click(screen.getByRole('button', { name: /recordings.retry_save/ }));
        await act(async () => undefined);
        expect(onChange).toHaveBeenCalled();

        // discard the pending recording
        mockPutBlob.mockRejectedValueOnce(new Error('again'));
        mockStop.mockResolvedValueOnce({ blob: new Blob(['z'], { type: 'audio/webm' }), mimeType: 'audio/webm' });
        fireEvent.click(screen.getByRole('button', { name: /recordings.stop_recording/ }));
        expect(await screen.findByRole('alert')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'recordings.discard' }));
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('handles a null stop result and mime types without a slash', async () => {
        const onChange = vi.fn();
        const r = renderControls({ onChange, syncConfigured: true });
        const rerenderRecording = () =>
            r.rerender(<RecordingControls recordings={[]} onChange={onChange} syncConfigured />);

        // stop resolves null → nothing persisted
        mockStop.mockResolvedValueOnce(null);
        mockStatusRef.current = 'recording';
        rerenderRecording();
        fireEvent.click(screen.getByRole('button', { name: /recordings.stop_recording/ }));
        await act(async () => undefined);
        expect(mockPutBlob).not.toHaveBeenCalled();
        expect(onChange).not.toHaveBeenCalled();

        // mime without a slash → the `?? 'webm'` download extension fallback
        mockPutBlob.mockRejectedValueOnce(new Error('down'));
        mockStop.mockResolvedValueOnce({ blob: new Blob(['z'], { type: 'audio' }), mimeType: 'audio' });
        fireEvent.click(screen.getByRole('button', { name: /recordings.stop_recording/ }));
        expect(await screen.findByRole('alert')).toBeInTheDocument();
        const link = screen.getByRole('link', { name: /recordings.download/ });
        expect(link.getAttribute('download')).toMatch(/\.webm$/);
        expect(link.getAttribute('href')).toBe('blob:mock');
    });

    it('lists recordings and discards one via the row button', () => {
        const onChange = vi.fn();
        const existing: SessionRecording[] = [
            {
                id: 'r1',
                mediaType: 'audio',
                mimeType: 'audio/webm',
                durationSec: 12,
                sizeBytes: 100,
                createdAt: '2024-01-01T00:00:00Z',
                synced: false,
            },
            {
                id: 'r2',
                mediaType: 'video',
                mimeType: 'video/webm',
                durationSec: 3,
                sizeBytes: 200,
                createdAt: '2024-01-01T00:00:00Z',
                synced: true,
            },
        ];
        renderControls({ recordings: existing, onChange });
        expect(screen.getByText(/recordings.type_audio/)).toBeInTheDocument();
        expect(screen.getByText(/recordings.type_video/)).toBeInTheDocument();
        expect(screen.getAllByText(/recordings.duration_seconds/)).toHaveLength(2);

        fireEvent.click(screen.getAllByRole('button', { name: 'recordings.discard' })[0]);
        expect(onChange).toHaveBeenCalledWith([existing[1]]);
    });
});
