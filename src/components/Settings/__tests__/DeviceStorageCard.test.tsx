import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import DeviceStorageCard from '../DeviceStorageCard';

const mocks = vi.hoisted(() => ({
    persistState: vi.fn(),
    requestPersistentStorage: vi.fn(),
    estimateUsage: vi.fn(),
}));

vi.mock('../../../services/persistentStorage', () => ({
    persistState: mocks.persistState,
    requestPersistentStorage: mocks.requestPersistentStorage,
}));

vi.mock('../../../services/mediaStore', () => ({ estimateUsage: mocks.estimateUsage }));

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, vars?: Record<string, string>) => (vars ? `${key} ${JSON.stringify(vars)}` : key),
    }),
}));

describe('DeviceStorageCard', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.estimateUsage.mockResolvedValue({ usage: 3 * 1024 * 1024, quota: 2 * 1024 * 1024 * 1024 });
    });

    it('shows that the data is kept and how much space is used, without the ask button', async () => {
        mocks.persistState.mockResolvedValue('persisted');
        render(<DeviceStorageCard />);
        expect(await screen.findByText('settings.device_storage_persisted')).toBeInTheDocument();
        expect(screen.getByText(/settings\.device_storage_usage/).textContent).toContain('"used":"3.0 MB"');
        expect(screen.getByText(/settings\.device_storage_usage/).textContent).toContain('"quota":"2.0 GB"');
        expect(screen.queryByRole('button')).not.toBeInTheDocument();
    });

    it('asks the browser on request and says when it declined', async () => {
        mocks.persistState.mockResolvedValue('not-persisted');
        mocks.requestPersistentStorage.mockResolvedValue('not-persisted');
        render(<DeviceStorageCard />);
        fireEvent.click(await screen.findByRole('button', { name: /device_storage_action_keep/ }));
        expect(await screen.findByText('settings.device_storage_declined')).toBeInTheDocument();
        expect(mocks.requestPersistentStorage).toHaveBeenCalledTimes(1);
    });

    it('says the answer is unknown, not refused, when the browser throws, and keeps the button', async () => {
        mocks.persistState.mockResolvedValue('not-persisted');
        mocks.requestPersistentStorage.mockResolvedValue('unknown');
        render(<DeviceStorageCard />);
        fireEvent.click(await screen.findByRole('button', { name: /device_storage_action_keep/ }));
        expect(await screen.findByText('settings.device_storage_unknown')).toBeInTheDocument();
        expect(screen.queryByText('settings.device_storage_declined')).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: /device_storage_action_keep/ })).toBeEnabled();
    });

    it('drops the button once the browser agrees', async () => {
        mocks.persistState.mockResolvedValue('not-persisted');
        mocks.requestPersistentStorage.mockResolvedValue('persisted');
        render(<DeviceStorageCard />);
        fireEvent.click(await screen.findByRole('button', { name: /device_storage_action_keep/ }));
        expect(await screen.findByText('settings.device_storage_persisted')).toBeInTheDocument();
        expect(screen.queryByRole('button')).not.toBeInTheDocument();
    });

    it('leaves out the usage line when the browser gives no quota', async () => {
        mocks.persistState.mockResolvedValue('unsupported');
        mocks.estimateUsage.mockResolvedValue({ usage: 0, quota: 0 });
        render(<DeviceStorageCard />);
        expect(await screen.findByText('settings.device_storage_unsupported')).toBeInTheDocument();
        expect(screen.queryByText(/settings\.device_storage_usage/)).not.toBeInTheDocument();
    });
});
