import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HardDrive } from 'lucide-react';
import { estimateUsage, type StorageEstimate } from '../../services/mediaStore';
import { persistState, requestPersistentStorage, type PersistState } from '../../services/persistentStorage';
import { formatFileSize } from '../../utils/attachmentLimits';
import SyncTallyDetails from './SyncTallyDetails';

const STATE_KEY: Record<PersistState, string> = {
    persisted: 'settings.device_storage_persisted',
    'not-persisted': 'settings.device_storage_not_persisted',
    unsupported: 'settings.device_storage_unsupported',
    unknown: 'settings.device_storage_unknown',
};

export default function DeviceStorageCard() {
    const { t } = useTranslation();
    const [state, setState] = useState<PersistState | null>(null);
    const [estimate, setEstimate] = useState<StorageEstimate | null>(null);
    const [declined, setDeclined] = useState(false);
    const [asking, setAsking] = useState(false);

    useEffect(() => {
        let cancelled = false;
        void Promise.all([persistState(), estimateUsage()]).then(([nextState, nextEstimate]) => {
            if (cancelled) return;
            setState(nextState);
            setEstimate(nextEstimate);
        });
        return () => {
            cancelled = true;
        };
    }, []);

    async function ask() {
        setAsking(true);
        const result = await requestPersistentStorage();
        setAsking(false);
        setState(result);
        setDeclined(result === 'not-persisted');
    }

    return (
        <div className="card" style={{ marginBottom: 24 }} data-testid="device-storage-card">
            <div className="card-header">
                <h2>{t('settings.device_storage_title')}</h2>
            </div>
            {state && (
                <p className="text-sm" style={{ marginTop: 0 }} role="status">
                    {t(STATE_KEY[state])}
                </p>
            )}
            {estimate && estimate.quota > 0 && (
                <p className="text-muted text-sm">
                    {t('settings.device_storage_usage', {
                        used: formatFileSize(estimate.usage),
                        quota: formatFileSize(estimate.quota),
                    })}
                </p>
            )}
            {(state === 'not-persisted' || state === 'unknown') && (
                <button className="btn btn-secondary btn-sm" onClick={() => void ask()} disabled={asking}>
                    <HardDrive size={14} aria-hidden="true" /> {t('settings.device_storage_action_keep')}
                </button>
            )}
            {declined && (
                <p className="text-muted text-sm" style={{ marginTop: 8 }}>
                    {t('settings.device_storage_declined')}
                </p>
            )}
            <p className="text-muted text-sm" style={{ marginTop: 12, marginBottom: 0 }}>
                {t('settings.device_storage_note')}
            </p>
            <SyncTallyDetails />
        </div>
    );
}
