import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Send, Trash2, Users } from 'lucide-react';
import type { Class, PeerReviewAssignment, Student, StudentRubric } from '../../types';
import { PeerReviewAssignmentAdapter } from '../../services/database/PeerReviewAssignmentAdapter';
import { useDbStatus } from '../../hooks/useDbStatus';
import { useToast } from '../../hooks/useToast';
import { pairPeerReviewers } from '../../utils/peerReviewPairing';
import { peerReviewPath } from '../../utils/rubricPaths';
import { formatDate } from '../../utils/dateFormat';

type Status = 'waiting' | 'submitted' | 'released';

interface Props {
    rubricId: string;
    roster: Student[];
    peerReviews: StudentRubric[];
    classById: Map<string, Class>;
    studentById: Map<string, Student>;
    herePath: string;
}

const STATUS_BADGE: Record<Status, string> = {
    waiting: 'badge badge-yellow',
    submitted: 'badge badge-blue',
    released: 'badge badge-green',
};

/**
 * Lets students review each other in the portal (#1521): pair reviewers within each class, follow
 * who has sent their review, and release reviews to the classmates they are about. Cloud only,
 * because the portal is.
 */
export function PeerReviewAssignPanel({ rubricId, roster, peerReviews, classById, studentById, herePath }: Props) {
    const { t, i18n } = useTranslation();
    const { showToast } = useToast();
    const { isConnected, userId } = useDbStatus();
    const [assignments, setAssignments] = useState<PeerReviewAssignment[] | null>(null);
    const [loadFailed, setLoadFailed] = useState(false);
    const [busy, setBusy] = useState(false);
    const [releasedNow, setReleasedNow] = useState<Set<string>>(new Set());
    const [round, setRound] = useState(1);
    const [perStudent, setPerStudent] = useState(1);
    const [anonymous, setAnonymous] = useState(true);
    const [instructions, setInstructions] = useState('');
    const [dueDate, setDueDate] = useState('');

    const load = useCallback(async () => {
        const adapter = PeerReviewAssignmentAdapter.connected();
        if (!adapter) return;
        try {
            const list = await adapter.listForRubric(rubricId);
            setAssignments(list);
            setLoadFailed(false);
            if (list.length > 0) setRound(Math.max(...list.map((a) => a.round)));
        } catch {
            setLoadFailed(true);
        }
    }, [rubricId]);

    useEffect(() => {
        if (isConnected) void load();
    }, [isConnected, load]);

    const reviewByAssignment = useMemo(() => {
        const map = new Map<string, StudentRubric>();
        for (const pr of peerReviews) if (pr.peerAssignmentId) map.set(pr.peerAssignmentId, pr);
        return map;
    }, [peerReviews]);

    const statusOf = (a: PeerReviewAssignment): Status => {
        const review = reviewByAssignment.get(a.id);
        if (!review) return 'waiting';
        return review.peerReleasedAt || releasedNow.has(review.id) ? 'released' : 'submitted';
    };

    const name = (id: string) => studentById.get(id)?.name ?? t('peerAssign.unknown_student');

    const assign = async () => {
        const adapter = PeerReviewAssignmentAdapter.connected();
        if (!adapter || !userId || !assignments) return;
        const groups = new Map<string, string[]>();
        for (const s of roster) {
            const key = s.classId ?? '';
            groups.set(key, [...(groups.get(key) ?? []), s.id]);
        }
        const fresh = pairPeerReviewers(
            [...groups.values()],
            {
                rubricId,
                round,
                reviewersPerStudent: perStudent,
                anonymous,
                instructions,
                dueAt: dueDate ? new Date(`${dueDate}T23:59:00`).toISOString() : undefined,
            },
            assignments
        );
        if (fresh.length === 0) {
            showToast(t('peerAssign.nothing_new'), 'info');
            return;
        }
        setBusy(true);
        try {
            await adapter.save(userId, fresh);
            setAssignments([...assignments, ...fresh]);
            showToast(t('peerAssign.assigned', { count: fresh.length }), 'success');
        } catch {
            showToast(t('peerAssign.save_failed'), 'error');
        } finally {
            setBusy(false);
        }
    };

    const release = async (reviewIds: string[]) => {
        const adapter = PeerReviewAssignmentAdapter.connected();
        if (!adapter || reviewIds.length === 0) return;
        setBusy(true);
        try {
            const done = await adapter.release(reviewIds);
            setReleasedNow((prev) => new Set([...prev, ...done]));
            showToast(t('peerAssign.released', { count: done.length }), 'success');
        } catch {
            showToast(t('peerAssign.save_failed'), 'error');
        } finally {
            setBusy(false);
        }
    };

    const remove = async (id: string) => {
        const adapter = PeerReviewAssignmentAdapter.connected();
        if (!adapter || !assignments) return;
        setBusy(true);
        try {
            await adapter.remove([id]);
            setAssignments(assignments.filter((a) => a.id !== id));
        } catch {
            showToast(t('peerAssign.save_failed'), 'error');
        } finally {
            setBusy(false);
        }
    };

    if (!isConnected) {
        return (
            <section className="card" aria-labelledby="peer-assign-heading" style={{ marginBottom: 16 }}>
                <h2 id="peer-assign-heading" className="card-heading" style={{ marginTop: 0 }}>
                    {t('peerAssign.title')}
                </h2>
                <p className="text-muted text-sm" style={{ margin: 0 }}>
                    {t('peerAssign.offline')}
                </p>
            </section>
        );
    }

    const sorted = [...(assignments ?? [])].sort(
        (a, b) => b.round - a.round || name(a.reviewerStudentId).localeCompare(name(b.reviewerStudentId), i18n.language)
    );
    const submitted = sorted.filter((a) => statusOf(a) === 'submitted');

    return (
        <section className="card" aria-labelledby="peer-assign-heading" style={{ marginBottom: 16 }}>
            <h2 id="peer-assign-heading" className="card-heading" style={{ marginTop: 0 }}>
                {t('peerAssign.title')}
            </h2>
            <p className="text-muted text-sm" style={{ marginTop: 0 }}>
                {t('peerAssign.intro')}
            </p>

            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <div className="form-group" style={{ margin: 0 }}>
                    <label htmlFor="peer-assign-round">{t('peerReview.round_label')}</label>
                    <input
                        id="peer-assign-round"
                        type="number"
                        min={1}
                        max={50}
                        value={round}
                        onChange={(e) => setRound(Math.min(50, Math.max(1, Number(e.target.value) || 1)))}
                        style={{ width: 80 }}
                    />
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                    <label htmlFor="peer-assign-count">{t('peerAssign.per_student')}</label>
                    <select
                        id="peer-assign-count"
                        value={perStudent}
                        onChange={(e) => setPerStudent(Number(e.target.value))}
                    >
                        {[1, 2, 3].map((n) => (
                            <option key={n} value={n}>
                                {n}
                            </option>
                        ))}
                    </select>
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                    <label htmlFor="peer-assign-due">{t('peerAssign.due')}</label>
                    <input
                        id="peer-assign-due"
                        type="date"
                        value={dueDate}
                        onChange={(e) => setDueDate(e.target.value)}
                    />
                </div>
                <label style={{ display: 'flex', gap: 6, alignItems: 'center', paddingBottom: 8 }}>
                    <input type="checkbox" checked={anonymous} onChange={(e) => setAnonymous(e.target.checked)} />
                    {t('peerAssign.anonymous')}
                </label>
            </div>
            <div className="form-group" style={{ marginTop: 12 }}>
                <label htmlFor="peer-assign-instructions">{t('peerAssign.instructions')}</label>
                <textarea
                    id="peer-assign-instructions"
                    rows={2}
                    maxLength={2000}
                    value={instructions}
                    onChange={(e) => setInstructions(e.target.value)}
                    placeholder={t('peerAssign.instructions_placeholder')}
                />
            </div>
            <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => void assign()}
                disabled={busy || !assignments || roster.length < 2}
            >
                <Users size={15} /> {t('peerAssign.assign')}
            </button>

            {loadFailed && (
                <p role="alert" className="text-sm" style={{ color: 'var(--red-text)', marginBottom: 0 }}>
                    {t('peerAssign.load_failed')}
                </p>
            )}

            {sorted.length > 0 && (
                <>
                    <div
                        style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            marginTop: 20,
                            gap: 12,
                            flexWrap: 'wrap',
                        }}
                    >
                        <h3 style={{ margin: 0, fontSize: '1rem' }}>{t('peerAssign.list_title')}</h3>
                        <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() =>
                                void release(submitted.flatMap((a) => reviewByAssignment.get(a.id)?.id ?? []))
                            }
                            disabled={busy || submitted.length === 0}
                        >
                            <Send size={15} /> {t('peerAssign.release_all', { count: submitted.length })}
                        </button>
                    </div>
                    <div style={{ overflowX: 'auto', marginTop: 8 }}>
                        <table className="data-table">
                            <thead>
                                <tr>
                                    <th scope="col">{t('peerAssign.col_reviewer')}</th>
                                    <th scope="col">{t('peerAssign.col_reviewee')}</th>
                                    <th scope="col">{t('peerReview.round_label')}</th>
                                    <th scope="col">{t('peerAssign.col_status')}</th>
                                    <th scope="col">{t('common.actions')}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {sorted.map((a) => {
                                    const status = statusOf(a);
                                    const review = reviewByAssignment.get(a.id);
                                    const reviewee = studentById.get(a.revieweeStudentId);
                                    return (
                                        <tr key={a.id}>
                                            <td>{name(a.reviewerStudentId)}</td>
                                            <td>
                                                {name(a.revieweeStudentId)}
                                                {reviewee?.classId && (
                                                    <span className="text-muted text-sm">
                                                        {' '}
                                                        · {classById.get(reviewee.classId)?.name ?? ''}
                                                    </span>
                                                )}
                                            </td>
                                            <td>{a.round}</td>
                                            <td>
                                                <span className={STATUS_BADGE[status]}>
                                                    {t(`peerAssign.status_${status}`)}
                                                </span>
                                                {status === 'waiting' && a.dueAt && (
                                                    <span className="text-muted text-sm">
                                                        {' '}
                                                        {t('peerAssign.due_on', {
                                                            date: formatDate(a.dueAt, i18n.language, {
                                                                dateStyle: 'medium',
                                                            }),
                                                        })}
                                                    </span>
                                                )}
                                            </td>
                                            <td>
                                                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                                    {review ? (
                                                        <>
                                                            <Link
                                                                to={peerReviewPath(rubricId, a.revieweeStudentId, {
                                                                    reviewerId: a.reviewerStudentId,
                                                                    origin: herePath,
                                                                })}
                                                                className="btn btn-ghost btn-sm"
                                                                aria-label={t('peerAssign.read_label', {
                                                                    reviewer: name(a.reviewerStudentId),
                                                                    reviewee: name(a.revieweeStudentId),
                                                                })}
                                                            >
                                                                {t('peerAssign.read')}
                                                            </Link>
                                                            {status === 'submitted' && (
                                                                <button
                                                                    type="button"
                                                                    className="btn btn-secondary btn-sm"
                                                                    onClick={() => void release([review.id])}
                                                                    disabled={busy}
                                                                    aria-label={t('peerAssign.release_label', {
                                                                        reviewer: name(a.reviewerStudentId),
                                                                        reviewee: name(a.revieweeStudentId),
                                                                    })}
                                                                >
                                                                    {t('peerAssign.release')}
                                                                </button>
                                                            )}
                                                        </>
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            className="btn btn-ghost btn-sm"
                                                            onClick={() => void remove(a.id)}
                                                            disabled={busy}
                                                            aria-label={t('peerAssign.remove_label', {
                                                                reviewer: name(a.reviewerStudentId),
                                                                reviewee: name(a.revieweeStudentId),
                                                            })}
                                                        >
                                                            <Trash2 size={14} aria-hidden="true" />
                                                        </button>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </>
            )}
        </section>
    );
}
