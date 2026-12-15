import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, PenLine } from 'lucide-react';
import type { MyPeerReviewAssignment } from '../../types';

interface Props {
    studentId: string;
    assignments: MyPeerReviewAssignment[];
}

/** The portal's list of classmates' work the student was asked to review (#1521). */
export function PortalPeerReviewsToWrite({ studentId, assignments }: Props) {
    const { t, i18n } = useTranslation();
    const dateFormat = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium' });
    const ordered = [...assignments].sort(
        (a, b) => Number(!!a.submittedAt) - Number(!!b.submittedAt) || (a.dueAt ?? '~').localeCompare(b.dueAt ?? '~')
    );
    return (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
            {ordered.map((a) => {
                const sent = !!a.submittedAt;
                return (
                    <li
                        key={a.id}
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 12,
                            flexWrap: 'wrap',
                            background: 'var(--bg)',
                            border: '1px solid var(--border)',
                            borderRadius: 10,
                            padding: '12px 14px',
                        }}
                    >
                        <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                            <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>
                                {t('portalPeerReview.review_of', { name: a.revieweeName })}
                            </div>
                            <div className="text-muted text-sm">
                                {a.rubricName}
                                {a.round > 1 && ` · ${t('peerReview.round_n', { n: a.round })}`}
                                {a.dueAt &&
                                    ` · ${t('portalPeerReview.due_on', { date: dateFormat.format(new Date(a.dueAt)) })}`}
                            </div>
                        </div>
                        {sent && (
                            <span className="badge badge-green" style={{ display: 'inline-flex', gap: 4 }}>
                                <CheckCircle2 size={13} aria-hidden="true" /> {t('portalPeerReview.sent')}
                            </span>
                        )}
                        <Link
                            to={`/portal/${studentId}/peer-review/${a.id}`}
                            className={sent ? 'btn btn-ghost btn-sm' : 'btn btn-primary btn-sm'}
                            aria-label={t(sent ? 'portalPeerReview.edit_label' : 'portalPeerReview.write_label', {
                                name: a.revieweeName,
                            })}
                        >
                            <PenLine size={14} aria-hidden="true" />{' '}
                            {sent ? t('portalPeerReview.edit') : t('portalPeerReview.write')}
                        </Link>
                    </li>
                );
            })}
        </ul>
    );
}
