import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RotateCcw } from 'lucide-react';
import { loadHydrateTally, onHydrateTallyChange, saveHydrateTally } from '../../store/storage';
import { tallyTotals, type CollectionTally } from '../../services/database/hydrateReport';
import { formatDate } from '../../utils/dateFormat';

const COLLECTION_LABEL: Record<string, string> = {
    studentRubrics: 'settings.sync_tally_collection_grades',
    peerReviews: 'settings.sync_tally_collection_peer_reviews',
    students: 'settings.sync_tally_collection_students',
    classes: 'settings.sync_tally_collection_classes',
    selfAssessments: 'settings.sync_tally_collection_self_assessments',
    speakingSessions: 'settings.sync_tally_collection_speaking_sessions',
    analysisResults: 'settings.sync_tally_collection_analysis_results',
    attachments: 'settings.sync_tally_collection_attachments',
};

function fullCount(c: CollectionTally, only?: (reason: string) => boolean): number {
    return Object.entries(c.full).reduce((n, [reason, count]) => (only && !only(reason) ? n : n + (count ?? 0)), 0);
}

const storageFull = (reason: string) => reason === 'write-dropped' || reason === 'write-trimmed';

/**
 * How each sync on this device went since the counts were last reset: collections topped up from what
 * the device already held, or downloaded in full, and how often a full download was caused by storage
 * too full to keep the device copy (#1563 item 0).
 */
export default function SyncTallyDetails() {
    const { t } = useTranslation();
    const [tally, setTally] = useState(loadHydrateTally);

    // A reconnect can finish another sync while Settings stays open.
    useEffect(() => onHydrateTallyChange(() => setTally(loadHydrateTally())), []);

    if (!tally || tally.hydrates === 0) return null;
    const totals = tallyTotals(tally);
    const rows = Object.entries(tally.collections);

    function reset() {
        saveHydrateTally(null);
        setTally(null);
    }

    return (
        <details style={{ marginTop: 12 }} data-testid="sync-tally">
            <summary className="text-sm" style={{ cursor: 'pointer' }}>
                {t('settings.sync_tally_title')}
            </summary>
            <p className="text-sm">
                {t('settings.sync_tally_summary', {
                    count: tally.hydrates,
                    since: formatDate(tally.since),
                    delta: totals.delta,
                    full: totals.full,
                })}
            </p>
            {totals.storageFull > 0 && (
                <p className="text-sm" role="status">
                    {t('settings.sync_tally_storage_full', { count: totals.storageFull })}
                </p>
            )}
            <table className="text-sm" style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 8 }}>
                <thead>
                    <tr>
                        <th scope="col" style={{ textAlign: 'left' }}>
                            {t('settings.sync_tally_col_collection')}
                        </th>
                        <th scope="col" style={{ textAlign: 'right' }}>
                            {t('settings.sync_tally_col_topped_up')}
                        </th>
                        <th scope="col" style={{ textAlign: 'right' }}>
                            {t('settings.sync_tally_col_full')}
                        </th>
                        <th scope="col" style={{ textAlign: 'right' }}>
                            {t('settings.sync_tally_col_storage_full')}
                        </th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map(([id, c]) => (
                        <tr key={id}>
                            <th scope="row" style={{ textAlign: 'left', fontWeight: 'normal' }}>
                                {COLLECTION_LABEL[id] ? t(COLLECTION_LABEL[id]) : id}
                            </th>
                            <td style={{ textAlign: 'right' }}>{c.delta}</td>
                            <td style={{ textAlign: 'right' }}>{fullCount(c)}</td>
                            <td style={{ textAlign: 'right' }}>{fullCount(c, storageFull)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
            <p className="text-muted text-sm">{t('settings.sync_tally_note')}</p>
            <button className="btn btn-secondary btn-sm" onClick={reset}>
                <RotateCcw size={14} aria-hidden="true" /> {t('settings.sync_tally_action_reset')}
            </button>
        </details>
    );
}
