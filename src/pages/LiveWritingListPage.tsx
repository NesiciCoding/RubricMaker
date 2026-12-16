import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CopyPlus, Plus, Radio, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Topbar from '../components/Layout/Topbar';
import WritingTabs from '../components/Writing/WritingTabs';
import PageTour from '../components/Tour/PageTour';
import { usePageTourState } from '../hooks/usePageTourState';
import { EmptyState } from '../components/ui/EmptyState';
import { useToast } from '../hooks/useToast';
import { LiveWritingAdapter } from '../services/database/LiveWritingAdapter';
import type { LiveWritingSession } from '../types';
import { liveWritingStatusKey } from '../utils/liveWriting';

export default function LiveWritingListPage() {
    const { t } = useTranslation();
    const tour = usePageTourState('livelist');
    const navigate = useNavigate();
    const { showToast } = useToast();
    const adapter = useMemo(() => LiveWritingAdapter.forTeacher(), []);
    const [sessions, setSessions] = useState<LiveWritingSession[]>([]);
    const [loading, setLoading] = useState(true);
    const [failed, setFailed] = useState(false);
    const [busyId, setBusyId] = useState<string | null>(null);

    useEffect(() => {
        if (!adapter) {
            setLoading(false);
            return;
        }
        let alive = true;
        adapter
            .listSessions()
            .then((list) => {
                if (alive) setSessions(list);
            })
            .catch(() => {
                if (alive) setFailed(true);
            })
            .finally(() => {
                if (alive) setLoading(false);
            });
        return () => {
            alive = false;
        };
    }, [adapter]);

    async function duplicateSession(session: LiveWritingSession) {
        if (!adapter) return;
        setBusyId(session.id);
        try {
            const copy = await adapter.createSession({
                title: t('liveWriting.copy_suffix', { title: session.title }).slice(0, 200),
                prompt: session.prompt,
                imagePath: session.imagePath ?? '',
                classId: session.classId,
                minutesPerRound: session.minutesPerRound,
                roundCount: session.roundCount,
                minWords: session.minWords,
                maxWords: session.maxWords ?? null,
                scaffoldEnabled: session.scaffoldEnabled,
                scaffoldPrompts: session.scaffoldPrompts.slice(0, 3),
                liveLeaderboard: session.liveLeaderboard,
                lockAfterStart: session.lockAfterStart,
                peerVoting: session.peerVoting,
                portalJoin: session.portalJoin,
            });
            setSessions((current) => [copy, ...current]);
            showToast(t('liveWriting.duplicated_toast'), 'success');
        } catch {
            showToast(t('liveWriting.duplicate_failed'), 'error');
        } finally {
            setBusyId(null);
        }
    }

    async function deleteSession(session: LiveWritingSession) {
        if (!adapter) return;
        if (!window.confirm(t('liveWriting.delete_confirm', { title: session.title }))) return;
        setBusyId(session.id);
        try {
            await adapter.deleteSession(session.id);
            setSessions((current) => current.filter((item) => item.id !== session.id));
            showToast(t('liveWriting.deleted_toast'), 'success');
        } catch {
            showToast(t('liveWriting.delete_failed'), 'error');
        } finally {
            setBusyId(null);
        }
    }

    return (
        <>
            <PageTour {...tour.tourProps} tourId="livelist" />
            <Topbar
                title={t('writing.page_title')}
                actions={
                    <>
                        <button className="btn btn-ghost btn-sm" onClick={tour.start}>
                            {t('tutorial.page_tour_button')}
                        </button>
                        <button
                            className="btn btn-primary btn-sm"
                            data-tour="lwl-new"
                            onClick={() => navigate('/live/new')}
                        >
                            <Plus size={15} /> {t('liveWriting.new_session')}
                        </button>
                    </>
                }
            />
            <div className="page-content fade-in">
                <WritingTabs active="live" />
                <p className="text-muted" style={{ marginTop: -8, marginBottom: 20, maxWidth: 640 }}>
                    {t('liveWriting.subtitle')}
                </p>

                <div data-tour="lwl-sessions">
                    {!adapter ? (
                        <EmptyState icon={Radio} title={t('liveWriting.db_required')} titleLevel={2} />
                    ) : loading ? (
                        <p className="text-muted">{t('liveWriting.loading')}</p>
                    ) : failed ? (
                        <p className="text-muted" role="alert">
                            {t('liveWriting.load_failed')}
                        </p>
                    ) : sessions.length === 0 ? (
                        <EmptyState
                            icon={Radio}
                            title={t('liveWriting.no_sessions')}
                            titleLevel={2}
                            description={t('liveWriting.no_sessions_hint')}
                            action={{
                                label: t('liveWriting.new_session'),
                                icon: Plus,
                                onClick: () => navigate('/live/new'),
                            }}
                        />
                    ) : (
                        <div
                            style={{
                                display: 'grid',
                                gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
                                gap: 16,
                            }}
                        >
                            {sessions.map((session) => (
                                <div
                                    key={session.id}
                                    className="card"
                                    style={{ padding: 20, display: 'flex', flexDirection: 'column' }}
                                >
                                    <Link
                                        to={`/live/${session.id}`}
                                        style={{ color: 'inherit', textDecoration: 'none', flex: 1 }}
                                    >
                                        <div
                                            style={{
                                                display: 'flex',
                                                justifyContent: 'space-between',
                                                alignItems: 'flex-start',
                                                gap: 12,
                                            }}
                                        >
                                            <h2 className="item-heading" style={{ margin: 0 }}>
                                                {session.title}
                                            </h2>
                                            <span className="text-muted text-xs" style={{ whiteSpace: 'nowrap' }}>
                                                {t(liveWritingStatusKey(session.status))}
                                            </span>
                                        </div>
                                        <div className="text-muted text-xs" style={{ marginTop: 10 }}>
                                            {t('liveWriting.rounds_short', { count: session.roundCount })} ·{' '}
                                            {t('liveWriting.minutes_short', { count: session.minutesPerRound })}
                                        </div>
                                        <div
                                            className="text-muted text-xs"
                                            style={{ marginTop: 6, fontFamily: 'monospace', letterSpacing: 1 }}
                                        >
                                            {session.joinCode}
                                        </div>
                                    </Link>
                                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
                                        <button
                                            type="button"
                                            className="btn btn-ghost btn-sm"
                                            disabled={busyId === session.id}
                                            onClick={() => void duplicateSession(session)}
                                        >
                                            <CopyPlus size={14} /> {t('liveWriting.duplicate_session')}
                                        </button>
                                        <button
                                            type="button"
                                            className="btn btn-ghost btn-sm"
                                            disabled={busyId === session.id}
                                            onClick={() => void deleteSession(session)}
                                        >
                                            <Trash2 size={14} /> {t('liveWriting.delete_session')}
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </>
    );
}
