import { useMemo, useState } from 'react';
import DOMPurify from 'dompurify';
import { Eye, EyeOff, FileDown, RefreshCw, Send, Sparkles, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { LiveWritingFinalText, LiveWritingSessionStatus, Rubric } from '../../types';
import Modal from '../ui/Modal';
import { Skeleton, SkeletonText } from '../ui/Skeleton';
import { liveWritingSelfRatingKey } from '../../utils/liveWriting';
import {
    buildFinalRows,
    medianCefr,
    medianWordCount,
    sortGalleryRows,
    type FinalsGallerySort,
    type LiveWritingFinalRow,
} from '../../utils/liveWritingFinals';
import LiveWritingFinalCard from './LiveWritingFinalCard';
import LiveWritingFinalsTable from './LiveWritingFinalsTable';

interface Props {
    roundIndex: number;
    roundCount: number;
    status: LiveWritingSessionStatus;
    texts: LiveWritingFinalText[];
    rubrics: Pick<Rubric, 'id' | 'name'>[];
    rubricId: string;
    busy: boolean;
    failed: boolean;
    /** The first fetch of this round's texts has not come back yet. */
    loading?: boolean;
    sendingParticipantIds: Set<string>;
    sendingAll: boolean;
    onRubricChange: (rubricId: string) => void;
    onToggleHidden: (text: LiveWritingFinalText) => void;
    onReplace: (text: LiveWritingFinalText, replacementText: string) => void;
    onSendToGrading: (text: LiveWritingFinalText) => void;
    onUnsendFromGrading: (text: LiveWritingFinalText) => void;
    onSendAllToGrading: (texts: LiveWritingFinalText[]) => void;
    onAnotherRound: () => void;
}

function csvCell(value: string | number | boolean | undefined): string {
    const text = value === undefined ? '' : String(value);
    // Untrusted student text stays out of spreadsheet formulas: a leading =, +, -, @, tab or CR is
    // neutralised with a quote prefix (numbers and booleans are left alone).
    const safe = typeof value === 'string' && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
    return `"${safe.replace(/"/g, '""')}"`;
}

function downloadCsv(filename: string, rows: (string | number | boolean | undefined)[][]): void {
    const csv = rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
}

export default function LiveWritingFinalsPanel({
    roundIndex,
    roundCount,
    status,
    texts,
    rubrics,
    rubricId,
    busy,
    failed,
    loading = false,
    sendingParticipantIds,
    sendingAll,
    onRubricChange,
    onToggleHidden,
    onReplace,
    onSendToGrading,
    onUnsendFromGrading,
    onSendAllToGrading,
    onAnotherRound,
}: Props) {
    const { t } = useTranslation();
    const [revealNames, setRevealNames] = useState(false);
    const [showHidden, setShowHidden] = useState(false);
    const [sortMode, setSortMode] = useState<FinalsGallerySort>('votes');
    const [spotlight, setSpotlight] = useState<LiveWritingFinalText | null>(null);
    const [replaceTarget, setReplaceTarget] = useState<LiveWritingFinalText | null>(null);
    const [replaceDraft, setReplaceDraft] = useState('');

    const rows = useMemo(() => buildFinalRows(texts), [texts]);
    const handedInRows = rows.filter((row) => Boolean(row.text.handedInAt));
    const visibleRows = handedInRows.filter((row) => !row.text.hidden && row.text.wordCount > 0);
    const hiddenRows = handedInRows.filter((row) => row.text.hidden);
    const galleryRows = sortGalleryRows(visibleRows, sortMode);

    const selfChecks = handedInRows.filter((row) => row.text.selfRating).length;
    const happy = handedInRows.filter((row) => row.text.selfRating === 'happy').length;
    const neutral = handedInRows.filter((row) => row.text.selfRating === 'neutral').length;
    const unhappy = handedInRows.filter((row) => row.text.selfRating === 'unhappy').length;
    const votes = handedInRows.reduce((total, row) => total + row.text.votesReceived, 0);
    const unsent = visibleRows.filter((row) => !row.text.gradingSubmissionId).map((row) => row.text);
    const sentCount = handedInRows.filter((row) => row.text.gradingSubmissionId).length;
    const classCefr = medianCefr(visibleRows);
    const canHandOff = Boolean(rubricId) && !busy && !sendingAll;
    const numberById = new Map(rows.map((row) => [row.text.participantId, row.number] as const));
    const labelFor = (text: LiveWritingFinalText) =>
        revealNames
            ? text.displayName
            : t('liveWriting.finals_text_label', { number: numberById.get(text.participantId) ?? 1 });
    const labelForRow = (row: LiveWritingFinalRow) => labelFor(row.text);
    const spotlightRow = spotlight ? rows.find((row) => row.text.participantId === spotlight.participantId) : undefined;
    const showSkeleton = loading && texts.length === 0 && !failed;

    function beginReplace(text: LiveWritingFinalText) {
        setReplaceTarget(text);
        const withBreaks = text.contentHtml
            .replace(/<br\s*\/?>/gi, '\n')
            .replace(/<\/(p|h[1-6]|li|blockquote)>/gi, '</$1>\n');
        setReplaceDraft(
            DOMPurify.sanitize(withBreaks, { ALLOWED_TAGS: [], KEEP_CONTENT: true })
                .replace(/[ \t]+/g, ' ')
                .trim()
        );
    }

    function saveReplacement() {
        if (!replaceTarget || replaceDraft.trim() === '') return;
        onReplace(replaceTarget, replaceDraft.trim());
        setReplaceTarget(null);
        setReplaceDraft('');
    }

    function exportCsv() {
        downloadCsv(`live-writing-round-${roundIndex}.csv`, [
            [
                t('liveWriting.finals_student'),
                t('liveWriting.finals_student_id'),
                t('liveWriting.finals_words'),
                t('liveWriting.finals_votes'),
                t('liveWriting.finals_self_check'),
                t('liveWriting.finals_self_note'),
                t('liveWriting.finals_cefr'),
                t('liveWriting.finals_hidden'),
                t('liveWriting.finals_handed_in'),
                t('liveWriting.finals_grading_status'),
            ],
            ...texts.map((text) => [
                text.displayName,
                text.studentId,
                text.wordCount,
                text.votesReceived,
                text.selfRating ? t(liveWritingSelfRatingKey(text.selfRating)) : '',
                text.selfNote ?? '',
                text.cefrEstimate ?? '',
                text.hidden ? t('liveWriting.finals_yes') : t('liveWriting.finals_no'),
                text.handedInAt,
                text.gradingSubmissionId ? t('liveWriting.finals_sent') : t('liveWriting.finals_not_sent'),
            ]),
        ]);
    }

    return (
        <section
            className="card"
            style={{ padding: 'clamp(14px, 4vw, 24px)', marginTop: 20 }}
            aria-labelledby="live-finals-title"
            aria-busy={showSkeleton || undefined}
        >
            <div
                style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: 16,
                    alignItems: 'flex-start',
                    flexWrap: 'wrap',
                }}
            >
                <div>
                    <h2 id="live-finals-title" className="item-heading" style={{ margin: 0 }}>
                        <Sparkles size={17} /> {t('liveWriting.finals_title', { round: roundIndex })}
                    </h2>
                    <p className="text-muted text-xs" style={{ margin: '5px 0 0' }}>
                        {t('liveWriting.finals_intro')}
                    </p>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRevealNames((v) => !v)}>
                        {revealNames ? <EyeOff size={15} /> : <Eye size={15} />}
                        {revealNames ? t('liveWriting.finals_hide_names') : t('liveWriting.finals_reveal_names')}
                    </button>
                    <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={exportCsv}
                        disabled={texts.length === 0}
                    >
                        <FileDown size={15} /> {t('liveWriting.finals_csv')}
                    </button>
                </div>
            </div>

            {failed && (
                <p className="text-muted" role="alert" style={{ margin: '12px 0 0' }}>
                    {t('liveWriting.finals_load_failed')}
                </p>
            )}

            {showSkeleton ? (
                <FinalsSkeleton label={t('liveWriting.finals_loading')} />
            ) : (
                <>
                    <dl
                        style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 140px), 1fr))',
                            gap: 10,
                            margin: '18px 0 0',
                        }}
                    >
                        {(
                            [
                                [t('liveWriting.finals_stat_participants'), String(texts.length)],
                                [t('liveWriting.finals_stat_finalists'), String(visibleRows.length)],
                                [t('liveWriting.finals_stat_words'), String(medianWordCount(visibleRows))],
                                [
                                    t('liveWriting.finals_stat_cefr'),
                                    classCefr ?? '—',
                                    t('liveWriting.finals_cefr_early'),
                                ],
                                [
                                    t('liveWriting.finals_stat_self_checks'),
                                    `${selfChecks}/${texts.length}`,
                                    t('liveWriting.finals_stat_self_breakdown', { happy, neutral, unhappy }),
                                ],
                                [t('liveWriting.finals_stat_votes'), String(votes)],
                                [t('liveWriting.finals_stat_sent'), `${sentCount}/${visibleRows.length}`],
                            ] as [string, string, string?][]
                        ).map(([label, value, hint]) => (
                            <div
                                key={label}
                                style={{
                                    border: '1px solid var(--border)',
                                    borderRadius: 10,
                                    padding: '10px 12px',
                                    background: 'var(--bg-elevated)',
                                    display: 'flex',
                                    flexDirection: 'column',
                                }}
                            >
                                <dt className="text-muted text-xs">{label}</dt>
                                <dd
                                    style={{
                                        margin: 0,
                                        fontSize: '1.35rem',
                                        fontWeight: 700,
                                        fontVariantNumeric: 'tabular-nums',
                                        order: -1,
                                    }}
                                >
                                    {value}
                                </dd>
                                {hint && (
                                    <dd className="text-muted text-xs" style={{ margin: '2px 0 0' }}>
                                        {hint}
                                    </dd>
                                )}
                            </div>
                        ))}
                    </dl>

                    <div
                        style={{
                            display: 'flex',
                            gap: 10,
                            alignItems: 'end',
                            flexWrap: 'wrap',
                            marginTop: 20,
                            paddingTop: 18,
                            borderTop: '1px solid var(--border)',
                        }}
                    >
                        <div style={{ minWidth: 0, flex: '1 1 260px' }}>
                            <label htmlFor="live-finals-rubric" style={{ display: 'block', marginBottom: 5 }}>
                                {t('liveWriting.finals_rubric')}
                            </label>
                            <select
                                id="live-finals-rubric"
                                className="input"
                                value={rubricId}
                                onChange={(event) => onRubricChange(event.target.value)}
                            >
                                <option value="">{t('liveWriting.finals_select_rubric')}</option>
                                {rubrics.map((rubric) => (
                                    <option key={rubric.id} value={rubric.id}>
                                        {rubric.name}
                                    </option>
                                ))}
                            </select>
                            {rubrics.length === 0 && (
                                <p className="text-muted text-xs" style={{ margin: '5px 0 0' }}>
                                    {t('liveWriting.finals_no_rubrics')}
                                </p>
                            )}
                        </div>
                        <div style={{ minWidth: 0, flex: '0 1 180px' }}>
                            <label htmlFor="live-finals-sort" style={{ display: 'block', marginBottom: 5 }}>
                                {t('liveWriting.finals_sort')}
                            </label>
                            <select
                                id="live-finals-sort"
                                className="input"
                                value={sortMode}
                                onChange={(event) => setSortMode(event.target.value as FinalsGallerySort)}
                            >
                                <option value="votes">{t('liveWriting.finals_sort_votes')}</option>
                                <option value="words">{t('liveWriting.finals_sort_words')}</option>
                                <option value="time">{t('liveWriting.finals_sort_time')}</option>
                            </select>
                        </div>
                        <button
                            type="button"
                            className="btn btn-primary"
                            disabled={!canHandOff || unsent.length === 0}
                            onClick={() => onSendAllToGrading(unsent)}
                        >
                            <Send size={15} />
                            {sendingAll
                                ? t('liveWriting.finals_sending')
                                : t('liveWriting.finals_send_all', { count: unsent.length })}
                        </button>
                    </div>
                    {!rubricId && visibleRows.length > 0 && (
                        <p className="text-muted text-xs" style={{ margin: '8px 0 0' }}>
                            {t('liveWriting.finals_rubric_required')}
                        </p>
                    )}

                    {galleryRows.length === 0 ? (
                        <p
                            className="text-muted"
                            style={{
                                margin: '18px 0 0',
                                padding: '18px 16px',
                                border: '1px dashed var(--border)',
                                borderRadius: 12,
                                textAlign: 'center',
                            }}
                        >
                            {t('liveWriting.finals_empty')}
                        </p>
                    ) : (
                        <div
                            style={{
                                display: 'grid',
                                gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 260px), 1fr))',
                                gap: 12,
                                marginTop: 18,
                            }}
                        >
                            {galleryRows.map((row) => (
                                <LiveWritingFinalCard
                                    key={row.text.participantId}
                                    row={row}
                                    label={labelForRow(row)}
                                    canHandOff={canHandOff}
                                    busy={busy}
                                    sending={sendingParticipantIds.has(row.text.participantId)}
                                    onSpotlight={setSpotlight}
                                    onToggleHidden={onToggleHidden}
                                    onReplace={beginReplace}
                                    onSend={onSendToGrading}
                                    onUnsend={onUnsendFromGrading}
                                />
                            ))}
                        </div>
                    )}

                    {rows.length > 0 && (
                        <div style={{ marginTop: 22, paddingTop: 18, borderTop: '1px solid var(--border)' }}>
                            <h3
                                id="live-finals-table-title"
                                className="item-heading"
                                style={{ fontSize: '0.95rem', margin: '0 0 10px' }}
                            >
                                {t('liveWriting.finals_table_title')}
                            </h3>
                            <div style={{ overflowX: 'auto' }}>
                                <LiveWritingFinalsTable
                                    rows={rows}
                                    labelFor={labelForRow}
                                    revealNames={revealNames}
                                    sendingParticipantIds={sendingParticipantIds}
                                    labelledBy="live-finals-table-title"
                                />
                            </div>
                        </div>
                    )}
                </>
            )}

            {hiddenRows.length > 0 && (
                <div style={{ marginTop: 20, paddingTop: 16, borderTop: '1px solid var(--border)' }}>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowHidden((v) => !v)}>
                        {showHidden ? <EyeOff size={14} /> : <Eye size={14} />}
                        {t('liveWriting.finals_show_hidden', { count: hiddenRows.length })}
                    </button>
                    {showHidden && (
                        <div style={{ display: 'grid', gap: 6, marginTop: 10 }}>
                            {hiddenRows.map(({ text }) => (
                                <div
                                    key={text.participantId}
                                    style={{
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                        alignItems: 'center',
                                        gap: 10,
                                        padding: '8px 10px',
                                        border: '1px dashed var(--border)',
                                        borderRadius: 8,
                                    }}
                                >
                                    <span>{labelFor(text)}</span>
                                    <button
                                        type="button"
                                        className="btn btn-ghost btn-sm"
                                        disabled={busy}
                                        onClick={() => onToggleHidden(text)}
                                    >
                                        {t('liveWriting.finals_unhide')}
                                    </button>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {status === 'finals' && roundIndex < roundCount && (
                <div style={{ marginTop: 20, paddingTop: 16, borderTop: '1px solid var(--border)' }}>
                    <button type="button" className="btn btn-secondary" disabled={busy} onClick={onAnotherRound}>
                        <RefreshCw size={15} /> {t('liveWriting.finals_another_round')}
                    </button>
                </div>
            )}

            {replaceTarget && (
                <Modal titleId="live-finals-replace-title" onClose={() => setReplaceTarget(null)} maxWidth={680}>
                    <div className="modal-header">
                        <h3 id="live-finals-replace-title" className="item-heading" style={{ margin: 0 }}>
                            {t('liveWriting.finals_replace_title', { text: labelFor(replaceTarget) })}
                        </h3>
                        <button
                            type="button"
                            className="btn btn-ghost btn-icon"
                            aria-label={t('common.close')}
                            onClick={() => setReplaceTarget(null)}
                        >
                            <X size={18} />
                        </button>
                    </div>
                    <div className="modal-body">
                        <p className="text-muted text-xs" style={{ margin: '6px 0 12px' }}>
                            {t('liveWriting.finals_replace_help')}
                        </p>
                        <textarea
                            className="input"
                            rows={10}
                            value={replaceDraft}
                            onChange={(event) => setReplaceDraft(event.target.value)}
                            aria-label={t('liveWriting.finals_replace_label')}
                            style={{ resize: 'vertical' }}
                        />
                    </div>
                    <div className="modal-footer">
                        <button type="button" className="btn btn-ghost" onClick={() => setReplaceTarget(null)}>
                            {t('liveWriting.finals_replace_cancel')}
                        </button>
                        <button
                            type="button"
                            className="btn btn-primary"
                            disabled={replaceDraft.trim() === ''}
                            onClick={saveReplacement}
                        >
                            {t('liveWriting.finals_replace_save')}
                        </button>
                    </div>
                </Modal>
            )}

            {spotlight && spotlightRow && (
                <Modal
                    titleId="live-finals-spotlight-title"
                    onClose={() => setSpotlight(null)}
                    maxWidth={760}
                    style={{ maxHeight: '88vh' }}
                >
                    <div className="modal-header">
                        <div>
                            <h3 id="live-finals-spotlight-title" className="item-heading" style={{ margin: 0 }}>
                                {labelFor(spotlight)}
                            </h3>
                            <p className="text-muted text-xs" style={{ margin: '5px 0 0' }}>
                                {t('liveWriting.finals_spotlight_stats', {
                                    words: spotlight.wordCount,
                                    sentences: spotlightRow.sentenceCount,
                                    avg: spotlightRow.avgWordsPerSentence,
                                    votes: spotlight.votesReceived,
                                })}
                            </p>
                        </div>
                        <button
                            type="button"
                            className="btn btn-ghost btn-icon btn-sm"
                            aria-label={t('liveWriting.finals_close_spotlight')}
                            onClick={() => setSpotlight(null)}
                        >
                            <X size={16} />
                        </button>
                    </div>
                    <div className="modal-body" style={{ overflowY: 'auto' }}>
                        <div
                            style={{ marginTop: 6, lineHeight: 1.7, fontSize: '1.02rem' }}
                            dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(spotlight.contentHtml) }}
                        />
                        <p className="text-muted text-xs" style={{ margin: '18px 0 0' }}>
                            {t('liveWriting.finals_cefr_disclaimer')}
                        </p>
                    </div>
                </Modal>
            )}
        </section>
    );
}

/** The shape of the finals view (summary tiles, then text cards) while the first fetch runs. */
function FinalsSkeleton({ label }: { label: string }) {
    return (
        <div data-testid="live-finals-skeleton" style={{ marginTop: 18 }}>
            <p role="status" className="sr-only">
                {label}
            </p>
            <div
                style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 140px), 1fr))',
                    gap: 10,
                }}
            >
                {Array.from({ length: 4 }, (_, i) => (
                    <Skeleton key={i} height={62} borderRadius={10} />
                ))}
            </div>
            <div
                style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 260px), 1fr))',
                    gap: 12,
                    marginTop: 18,
                }}
            >
                {Array.from({ length: 3 }, (_, i) => (
                    <div
                        key={i}
                        aria-hidden="true"
                        style={{
                            border: '1px solid var(--border)',
                            borderRadius: 12,
                            padding: 16,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 12,
                        }}
                    >
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                            <Skeleton width="35%" height="1rem" />
                            <Skeleton width="22%" height="1rem" borderRadius={99} />
                        </div>
                        <SkeletonText lines={3} />
                        <Skeleton width="70%" height="0.7rem" />
                        <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: 8 }}>
                            <Skeleton width="25%" height="1.3rem" borderRadius={99} />
                            <Skeleton width="45%" height="1.3rem" />
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}
