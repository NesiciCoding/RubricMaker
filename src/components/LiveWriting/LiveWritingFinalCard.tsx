import { Eye, EyeOff, GraduationCap, Pencil, Undo2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import CefrBadge from '../CEFR/CefrBadge';
import { liveWritingSelfRatingKey } from '../../utils/liveWriting';
import type { LiveWritingFinalRow } from '../../utils/liveWritingFinals';
import type { LiveWritingFinalText } from '../../types';

export interface LiveWritingFinalCardProps {
    row: LiveWritingFinalRow;
    /** "Text 3", or the student's name once names are revealed. */
    label: string;
    /** A rubric is chosen and no bulk send is running. */
    canHandOff: boolean;
    busy: boolean;
    sending: boolean;
    onSpotlight: (text: LiveWritingFinalText) => void;
    onToggleHidden: (text: LiveWritingFinalText) => void;
    onReplace: (text: LiveWritingFinalText) => void;
    onSend: (text: LiveWritingFinalText) => void;
    onUnsend: (text: LiveWritingFinalText) => void;
}

const clamp = (lines: number) =>
    ({
        display: '-webkit-box',
        WebkitLineClamp: lines,
        WebkitBoxOrient: 'vertical',
        overflow: 'hidden',
        overflowWrap: 'anywhere',
    }) as const;

/**
 * One text in the finals gallery, read top to bottom the way a teacher scans it in front of the
 * class: who (anonymous label) and how it landed (votes, early CEFR estimate), the text itself, the
 * numbers, the student's own self-check, then where it stands for grading and what can be done.
 */
export default function LiveWritingFinalCard({
    row,
    label,
    canHandOff,
    busy,
    sending,
    onSpotlight,
    onToggleHidden,
    onReplace,
    onSend,
    onUnsend,
}: LiveWritingFinalCardProps) {
    const { t } = useTranslation();
    const { text } = row;
    const headingId = `live-final-${text.participantId}`;
    const sent = Boolean(text.gradingSubmissionId);
    const status = sent
        ? { label: t('liveWriting.finals_sent'), className: 'badge badge-green' }
        : sending
          ? { label: t('liveWriting.finals_sending'), className: 'badge badge-yellow' }
          : { label: t('liveWriting.finals_not_sent'), className: 'badge' };
    // Every card repeats the same four actions; the card's label tells them apart.
    const action = (name: string) => ({ title: name, 'aria-label': name, 'aria-describedby': headingId });

    return (
        <article
            aria-labelledby={headingId}
            data-testid="live-final-card"
            style={{
                border: '1px solid var(--border)',
                borderRadius: 12,
                padding: 16,
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
                background: 'var(--bg-card)',
                minWidth: 0,
            }}
        >
            <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <h3 id={headingId} className="item-heading" style={{ margin: 0, fontSize: '0.95rem', minWidth: 0 }}>
                    {label}
                </h3>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                    {text.cefrEstimate && (
                        <CefrBadge
                            level={text.cefrEstimate}
                            size="sm"
                            title={`${t('liveWriting.finals_cefr_short', { level: text.cefrEstimate })} · ${t('liveWriting.finals_cefr_early')}`}
                        />
                    )}
                    <span className="badge badge-purple" style={{ fontVariantNumeric: 'tabular-nums' }}>
                        {t('liveWriting.finals_vote_count', { count: text.votesReceived })}
                    </span>
                </div>
            </header>

            <p style={{ margin: 0, fontSize: '0.9rem', lineHeight: 1.5, ...clamp(3) }}>{row.excerpt}</p>

            <ul
                className="text-muted text-xs"
                aria-label={t('liveWriting.finals_card_meta_label')}
                style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexWrap: 'wrap', gap: '2px 12px' }}
            >
                <li style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {t('liveWriting.finals_card_stats', { words: text.wordCount, sentences: row.sentenceCount })}
                </li>
                <li style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {t('liveWriting.finals_card_avg', { avg: row.avgWordsPerSentence })}
                </li>
                <li>
                    {text.selfRating
                        ? t('liveWriting.finals_self_check_value', {
                              rating: t(liveWritingSelfRatingKey(text.selfRating)),
                          })
                        : t('liveWriting.finals_self_check_none')}
                </li>
            </ul>
            {text.selfNote && (
                <p className="text-muted text-xs" style={{ margin: 0, fontStyle: 'italic', ...clamp(2) }}>
                    “{text.selfNote}”
                </p>
            )}

            <footer
                style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 6,
                    marginTop: 'auto',
                    paddingTop: 8,
                    borderTop: '1px solid var(--border)',
                }}
            >
                <span
                    className={status.className}
                    style={sent || sending ? undefined : { border: '1px solid var(--border)' }}
                >
                    {status.label}
                </span>
                <div style={{ display: 'flex', flexWrap: 'wrap', marginLeft: 'auto' }}>
                    <button
                        type="button"
                        className="btn btn-ghost btn-icon btn-sm"
                        {...action(t('liveWriting.finals_spotlight'))}
                        onClick={() => onSpotlight(text)}
                    >
                        <Eye size={15} />
                    </button>
                    <button
                        type="button"
                        className="btn btn-ghost btn-icon btn-sm"
                        {...action(t('liveWriting.finals_hide'))}
                        disabled={busy}
                        onClick={() => onToggleHidden(text)}
                    >
                        <EyeOff size={15} />
                    </button>
                    <button
                        type="button"
                        className="btn btn-ghost btn-icon btn-sm"
                        {...action(t('liveWriting.finals_replace'))}
                        disabled={busy}
                        onClick={() => onReplace(text)}
                    >
                        <Pencil size={15} />
                    </button>
                    {sent ? (
                        <button
                            type="button"
                            className="btn btn-ghost btn-icon btn-sm"
                            {...action(t('liveWriting.finals_unsend'))}
                            disabled={busy || sending}
                            onClick={() => onUnsend(text)}
                        >
                            <Undo2 size={15} />
                        </button>
                    ) : (
                        <button
                            type="button"
                            className="btn btn-secondary btn-icon btn-sm"
                            {...action(t('liveWriting.finals_send'))}
                            disabled={!canHandOff || sending || text.wordCount === 0}
                            onClick={() => onSend(text)}
                        >
                            <GraduationCap size={15} />
                        </button>
                    )}
                </div>
            </footer>
        </article>
    );
}
