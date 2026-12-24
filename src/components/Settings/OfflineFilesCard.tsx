import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Search, Square } from 'lucide-react';
import { useStoreSelector } from '../../context/useStore';
import { useDbStatus } from '../../hooks/useDbStatus';
import {
    planPrefetch,
    prefetchAttachments,
    PREFETCH_CAP_BYTES,
    type PrefetchPlan,
    type PrefetchResult,
} from '../../services/offlinePrefetch';
import { attachmentsForActiveClasses } from '../../utils/offlineFileScope';
import { formatFileSize } from '../../utils/attachmentLimits';

type Phase =
    | { kind: 'idle' }
    | { kind: 'checking'; token: object }
    | { kind: 'planned'; plan: PrefetchPlan }
    | { kind: 'downloading'; done: number; total: number }
    | { kind: 'done'; result: PrefetchResult };

/** Downloads the cloud files of the current classes so they open without a connection. */
export default function OfflineFilesCard() {
    const { t } = useTranslation();
    const { isConnected, userId } = useDbStatus();
    const { attachments, students, classes, rubrics, activeClassId } = useStoreSelector((s) => ({
        attachments: s.attachments,
        students: s.students,
        classes: s.classes,
        rubrics: s.rubrics,
        activeClassId: s.settings.activeClassId,
    }));
    const candidates = useMemo(
        () =>
            isConnected ? attachmentsForActiveClasses({ attachments, students, classes, rubrics, activeClassId }) : [],
        [isConnected, attachments, students, classes, rubrics, activeClassId]
    );
    // Another class, a wider roster, a deleted, archived or re-uploaded file or another account makes a plan stale.
    const scopeKey = useMemo(
        () =>
            candidates
                .map((a) => `${a.id}\u0001${a.storagePath ?? ''}`)
                .sort()
                .join('\u0000') + `\u0002${userId ?? ''}`,
        [candidates, userId]
    );
    const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
    const [seenScope, setSeenScope] = useState(scopeKey);
    const abort = useRef<AbortController | null>(null);

    useEffect(() => () => abort.current?.abort(), []);

    // Discarded rather than hidden, so returning to the same scope never brings an old plan or check back.
    if (seenScope !== scopeKey) {
        setSeenScope(scopeKey);
        if (phase.kind === 'planned' || phase.kind === 'checking') setPhase({ kind: 'idle' });
    }

    if (!isConnected) return null;

    const activeClass = classes.find((c) => c.id === activeClassId);
    const scope = activeClass?.name ?? t('settings.offline_files_scope_all');

    async function check() {
        const token = {};
        setPhase({ kind: 'checking', token });
        const plan = await planPrefetch(candidates, userId);
        setPhase((current) =>
            current.kind === 'checking' && current.token === token
                ? plan
                    ? { kind: 'planned', plan }
                    : { kind: 'idle' }
                : current
        );
    }

    async function keep(plan: PrefetchPlan) {
        if (plan.owner !== userId) return setPhase({ kind: 'idle' });
        const controller = new AbortController();
        abort.current = controller;
        setPhase({ kind: 'downloading', done: 0, total: plan.files.length });
        const result = await prefetchAttachments(plan, {
            signal: controller.signal,
            onProgress: (done, total) => {
                if (!controller.signal.aborted) setPhase({ kind: 'downloading', done, total });
            },
        });
        if (abort.current === controller) abort.current = null;
        setPhase({ kind: 'done', result });
    }

    const busy = phase.kind === 'checking' || phase.kind === 'downloading';

    return (
        <div className="card" style={{ marginBottom: 24 }} data-testid="offline-files-card">
            <div className="card-header">
                <h2>{t('settings.offline_files_title')}</h2>
            </div>
            <p className="text-muted text-sm" style={{ marginTop: 0 }}>
                {t('settings.offline_files_intro', { scope })}
            </p>

            <div role="status">
                {phase.kind === 'planned' &&
                    phase.plan.files.length === 0 &&
                    phase.plan.overCap === 0 &&
                    phase.plan.unavailable === 0 && (
                        <p className="text-sm">{t('settings.offline_files_none_missing')}</p>
                    )}
                {phase.kind === 'planned' && phase.plan.files.length > 0 && (
                    <p className="text-sm">
                        {t('settings.offline_files_missing', {
                            count: phase.plan.files.length,
                            size: formatFileSize(phase.plan.bytes),
                        })}
                    </p>
                )}
                {phase.kind === 'planned' && phase.plan.overCap > 0 && (
                    <p className="text-muted text-sm">
                        {t('settings.offline_files_over_cap', {
                            count: phase.plan.overCap,
                            size: formatFileSize(phase.plan.overCapBytes),
                            cap: formatFileSize(PREFETCH_CAP_BYTES),
                        })}
                    </p>
                )}
                {phase.kind === 'planned' && phase.plan.unavailable > 0 && (
                    <p className="text-muted text-sm">
                        {t('settings.offline_files_unavailable', { count: phase.plan.unavailable })}
                    </p>
                )}
                {phase.kind === 'downloading' && (
                    <p className="text-sm">
                        {t('settings.offline_files_progress', { done: phase.done, total: phase.total })}
                    </p>
                )}
                {phase.kind === 'done' && (
                    <>
                        <p className="text-sm">{t('settings.offline_files_kept', { count: phase.result.kept })}</p>
                        {phase.result.stopped && (
                            <p className="text-muted text-sm">{t('settings.offline_files_stopped')}</p>
                        )}
                        {!phase.result.stopped && phase.result.failed > 0 && (
                            <p className="text-muted text-sm">
                                {t('settings.offline_files_failed', { count: phase.result.failed })}
                            </p>
                        )}
                    </>
                )}
            </div>

            {phase.kind === 'downloading' && (
                <progress
                    value={phase.done}
                    max={phase.total}
                    aria-label={t('settings.offline_files_progress_label')}
                    style={{ width: '100%', marginBottom: 8 }}
                />
            )}

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {phase.kind === 'planned' && phase.plan.files.length > 0 ? (
                    <button className="btn btn-primary btn-sm" onClick={() => void keep(phase.plan)}>
                        <Download size={14} aria-hidden="true" />{' '}
                        {t('settings.offline_files_action_keep', { count: phase.plan.files.length })}
                    </button>
                ) : phase.kind === 'downloading' ? (
                    <button className="btn btn-secondary btn-sm" onClick={() => abort.current?.abort()}>
                        <Square size={14} aria-hidden="true" /> {t('settings.offline_files_action_stop')}
                    </button>
                ) : (
                    <button className="btn btn-secondary btn-sm" onClick={() => void check()} disabled={busy}>
                        <Search size={14} aria-hidden="true" /> {t('settings.offline_files_action_check')}
                    </button>
                )}
            </div>
        </div>
    );
}
