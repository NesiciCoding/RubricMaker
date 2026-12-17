import { useEffect, useState } from 'react';
import { getPendingSyncSummary, subscribePendingSync, type PendingSyncSummary } from '../store/storage';

export function usePendingSync(): PendingSyncSummary {
    const [summary, setSummary] = useState<PendingSyncSummary>(() => getPendingSyncSummary());

    useEffect(() => {
        const update = () => setSummary(getPendingSyncSummary());
        update();
        return subscribePendingSync(update);
    }, []);

    return summary;
}

export async function retryPendingSync(): Promise<number> {
    const { storageSync } = await import('../services/database');
    await storageSync.flushPendingQueue();
    return getPendingSyncSummary().count;
}
