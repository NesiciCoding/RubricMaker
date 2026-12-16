import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Send } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '../components/ui/EmptyState';
import PageTour from '../components/Tour/PageTour';
import { loadDb } from '../services/database/lazyDb';
import { usePageTourState } from '../hooks/usePageTourState';
import { useToast } from '../hooks/useToast';
import type { MyPeerReviewAssignment } from '../types';

const COMMENT_MAX = 5000;
const OVERALL_MAX = 10000;

interface Draft {
    levels: Record<string, string | null>;
    comments: Record<string, string>;
    overall: string;
}

function draftFrom(a: MyPeerReviewAssignment): Draft {
    const levels: Record<string, string | null> = {};
    const comments: Record<string, string> = {};
    for (const e of a.entries ?? []) {
        levels[e.criterionId] = e.levelId;
        comments[e.criterionId] = e.comment;
    }
    return { levels, comments, overall: a.overallComment ?? '' };
}

/**
 * A student writes the peer review a teacher assigned them (#1521). The server checks they are the
 * assigned reviewer and only keeps levels that belong to the rubric; the teacher reads the review
 * before the classmate sees it.
 */
export default function StudentPeerReviewPage() {
    const { studentId, assignmentId } = useParams<{ studentId: string; assignmentId: string }>();
    const { t, i18n } = useTranslation();
    const tour = usePageTourState('studentpeerreview');
    const navigate = useNavigate();
    const { showToast } = useToast();
    const [assignment, setAssignment] = useState<MyPeerReviewAssignment | null | undefined>(undefined);
    const [failed, setFailed] = useState(false);
    const [draft, setDraft] = useState<Draft>({ levels: {}, comments: {}, overall: '' });
    const [sending, setSending] = useState(false);
    const [sendError, setSendError] = useState(false);

    const backPath = `/portal/${studentId}?tab=assignments`;

    useEffect(() => {
        let cancelled = false;
        loadDb()
            .then(async ({ PeerReviewAssignmentAdapter }) => {
                const adapter = PeerReviewAssignmentAdapter.connected();
                if (!adapter) return null;
                const mine = await adapter.listMine();
                return mine.find((a) => a.id === assignmentId && a.reviewerStudentId === studentId) ?? null;
            })
            .then((found) => {
                if (cancelled) return;
                setAssignment(found);
                if (found) setDraft(draftFrom(found));
            })
            .catch(() => !cancelled && setFailed(true));
        return () => {
            cancelled = true;
        };
    }, [assignmentId, studentId]);

    const submit = async (e: FormEvent) => {
        e.preventDefault();
        if (!assignment) return;
        setSending(true);
        setSendError(false);
        try {
            const { PeerReviewAssignmentAdapter } = await loadDb();
            const adapter = PeerReviewAssignmentAdapter.connected();
            if (!adapter) throw new Error('offline');
            await adapter.submit(
                assignment.id,
                assignment.criteria.map((c) => ({
                    criterionId: c.id,
                    levelId: draft.levels[c.id] ?? null,
                    comment: draft.comments[c.id] ?? '',
                })),
                draft.overall
            );
            showToast(t('portalPeerReview.sent_toast', { name: assignment.revieweeName }), 'success');
            navigate(backPath);
        } catch {
            setSendError(true);
        } finally {
            setSending(false);
        }
    };

    const answered = assignment ? assignment.criteria.filter((c) => draft.levels[c.id]).length : 0;
    const dateFormat = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium' });

    return (
        <div style={{ maxWidth: 820, margin: '0 auto', padding: '24px 16px' }}>
            <PageTour {...tour.tourProps} />
            <div
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    marginBottom: 16,
                }}
            >
                <Link to={backPath} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <ArrowLeft size={16} /> {t('portalPeerReview.back')}
                </Link>
                <button type="button" className="btn btn-ghost btn-sm" onClick={tour.start}>
                    {t('tutorial.page_tour_button')}
                </button>
            </div>
            {failed ? (
                <p role="alert">{t('portalPeerReview.load_failed')}</p>
            ) : assignment === undefined ? (
                <p role="status">{t('portalPeerReview.loading')}</p>
            ) : assignment === null ? (
                <EmptyState
                    title={t('portalPeerReview.not_found_title')}
                    description={t('portalPeerReview.not_found_body')}
                />
            ) : (
                <form onSubmit={(e) => void submit(e)}>
                    <div data-tour="spr-intro">
                        <h1 style={{ marginTop: 0 }}>
                            {t('portalPeerReview.review_of', { name: assignment.revieweeName })}
                        </h1>
                        <p className="text-muted" style={{ marginTop: 0 }}>
                            {assignment.rubricName}
                            {assignment.round > 1 && ` · ${t('peerReview.round_n', { n: assignment.round })}`}
                            {assignment.dueAt &&
                                ` · ${t('portalPeerReview.due_on', { date: dateFormat.format(new Date(assignment.dueAt)) })}`}
                        </p>
                        {assignment.instructions && (
                            <div className="card" style={{ whiteSpace: 'pre-wrap', marginBottom: 16 }}>
                                <h2 style={{ marginTop: 0, fontSize: '1rem' }}>{t('portalPeerReview.instructions')}</h2>
                                {assignment.instructions}
                            </div>
                        )}
                        <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
                            {assignment.anonymous
                                ? t('portalPeerReview.privacy_anonymous', { name: assignment.revieweeName })
                                : t('portalPeerReview.privacy_named', { name: assignment.revieweeName })}
                        </p>
                        {assignment.releasedAt && (
                            <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
                                {t('portalPeerReview.released_note')}
                            </p>
                        )}
                    </div>

                    <div data-tour="spr-criteria">
                        {assignment.criteria.map((c) => (
                            <fieldset
                                key={c.id}
                                className="card"
                                style={{ marginBottom: 16, border: '1px solid var(--border)' }}
                            >
                                <legend style={{ fontWeight: 600, padding: '0 6px' }}>{c.title}</legend>
                                {c.description && (
                                    <p className="text-muted text-sm" style={{ marginTop: 0 }}>
                                        {c.description}
                                    </p>
                                )}
                                <div style={{ display: 'grid', gap: 8 }}>
                                    {c.levels.map((l) => (
                                        <label
                                            key={l.id}
                                            style={{
                                                display: 'flex',
                                                gap: 8,
                                                alignItems: 'flex-start',
                                                padding: '8px 10px',
                                                borderRadius: 8,
                                                border: '1px solid var(--border)',
                                                background:
                                                    draft.levels[c.id] === l.id ? 'var(--bg-panel)' : 'transparent',
                                                cursor: 'pointer',
                                            }}
                                        >
                                            <input
                                                type="radio"
                                                name={`level-${c.id}`}
                                                value={l.id}
                                                checked={draft.levels[c.id] === l.id}
                                                onChange={() =>
                                                    setDraft((d) => ({
                                                        ...d,
                                                        levels: { ...d.levels, [c.id]: l.id },
                                                    }))
                                                }
                                                style={{ marginTop: 3 }}
                                            />
                                            <span>
                                                <span style={{ fontWeight: 600 }}>{l.label}</span>
                                                {l.description && (
                                                    <span className="text-muted text-sm" style={{ display: 'block' }}>
                                                        {l.description}
                                                    </span>
                                                )}
                                            </span>
                                        </label>
                                    ))}
                                </div>
                                <div className="form-group" style={{ marginTop: 12, marginBottom: 0 }}>
                                    <label htmlFor={`comment-${c.id}`}>{t('portalPeerReview.comment_label')}</label>
                                    <textarea
                                        id={`comment-${c.id}`}
                                        rows={3}
                                        maxLength={COMMENT_MAX}
                                        value={draft.comments[c.id] ?? ''}
                                        onChange={(e) =>
                                            setDraft((d) => ({
                                                ...d,
                                                comments: { ...d.comments, [c.id]: e.target.value },
                                            }))
                                        }
                                    />
                                </div>
                            </fieldset>
                        ))}
                    </div>

                    <div className="form-group" data-tour="spr-overall">
                        <label htmlFor="peer-review-overall">{t('portalPeerReview.overall_label')}</label>
                        <textarea
                            id="peer-review-overall"
                            rows={4}
                            maxLength={OVERALL_MAX}
                            value={draft.overall}
                            onChange={(e) => setDraft((d) => ({ ...d, overall: e.target.value }))}
                        />
                    </div>

                    {sendError && (
                        <p role="alert" style={{ color: 'var(--red-text)' }}>
                            {t('portalPeerReview.send_failed')}
                        </p>
                    )}
                    <div
                        data-tour="spr-submit"
                        style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}
                    >
                        <button type="submit" className="btn btn-primary" disabled={sending}>
                            <Send size={15} aria-hidden="true" />{' '}
                            {assignment.submittedAt ? t('portalPeerReview.send_again') : t('portalPeerReview.send')}
                        </button>
                        <span className="text-muted text-sm">
                            {t('portalPeerReview.progress', { done: answered, total: assignment.criteria.length })}
                        </span>
                    </div>
                </form>
            )}
        </div>
    );
}
