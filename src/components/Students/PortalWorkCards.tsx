import type { CSSProperties, ReactNode } from 'react';
import { AlertTriangle, BookOpen, Clock, ExternalLink, FileText, ListChecks, Loader2, Lock } from 'lucide-react';
import type { TFunction } from 'i18next';
import type {
    StudentEssayAssignmentSummary,
    StudentTestAssignmentSummary,
    StudentUpcomingAssignment,
} from '../../types';

type TFunc = TFunction<'translation', undefined>;

export type WorkEntry =
    | { kind: 'essay'; key: string; row: StudentEssayAssignmentSummary }
    | { kind: 'test'; key: string; row: StudentTestAssignmentSummary };

export function WorkGroup({
    title,
    entries,
    buildEssayUrl,
    onOpenTest,
    onReviewDeck,
    openingTestKey,
    testOpenErrorKey,
    t,
}: {
    title: string;
    entries: WorkEntry[];
    buildEssayUrl: (row: StudentEssayAssignmentSummary) => string;
    onOpenTest: (row: StudentTestAssignmentSummary) => void;
    onReviewDeck: (row: StudentTestAssignmentSummary) => void;
    openingTestKey: string | null;
    testOpenErrorKey: string | null;
    t: TFunc;
}) {
    return (
        <div>
            <h3
                style={{
                    margin: '0 0 8px',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    color: 'var(--text-dim)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.03em',
                }}
            >
                {title}
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {entries.map((entry) =>
                    entry.kind === 'essay' ? (
                        <EssayCard key={entry.key} row={entry.row} href={buildEssayUrl(entry.row)} t={t} />
                    ) : (
                        <TestCard
                            key={entry.key}
                            row={entry.row}
                            onOpen={onOpenTest}
                            onReviewDeck={onReviewDeck}
                            opening={openingTestKey === entry.row.teacherKey}
                            openError={testOpenErrorKey === entry.row.teacherKey}
                            t={t}
                        />
                    )
                )}
            </div>
        </div>
    );
}

export function UpcomingGroup({
    title,
    entries,
    t,
}: {
    title: string;
    entries: StudentUpcomingAssignment[];
    t: TFunc;
}) {
    return (
        <div data-testid="portal-upcoming">
            <h3
                style={{
                    margin: '0 0 8px',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    color: 'var(--text-dim)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.03em',
                }}
            >
                {title}
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {entries.map((row) => (
                    <div
                        key={`${row.kind}-${row.teacherKey}`}
                        style={{
                            background: 'var(--bg)',
                            border: '1px dashed var(--border)',
                            borderRadius: 10,
                            padding: '14px 16px',
                            display: 'flex',
                            alignItems: 'flex-start',
                            gap: 14,
                        }}
                    >
                        <Lock size={18} style={{ color: 'var(--text-muted)', flexShrink: 0, marginTop: 2 }} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontWeight: 600, fontSize: '0.95rem', marginBottom: 4 }}>{row.title}</div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                                <span style={chipStyle('var(--bg-raised)', 'var(--text-muted)')}>
                                    {row.kind === 'test'
                                        ? t('studentPortal.upcoming_kind_test')
                                        : t('studentPortal.upcoming_kind_essay')}
                                </span>
                                {row.limitMinutes ? (
                                    <span style={chipStyle('var(--bg-raised)', 'var(--yellow)')}>
                                        <Clock size={11} style={{ verticalAlign: 'middle', marginRight: 3 }} />
                                        {t('studentPortal.essay_time', { n: row.limitMinutes })}
                                    </span>
                                ) : null}
                            </div>
                            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                {t('studentPortal.upcoming_opens', { date: new Date(row.opensAt).toLocaleString() })}
                                {row.expiresAt &&
                                    ` · ${t('studentPortal.essay_due', {
                                        date: new Date(row.expiresAt).toLocaleDateString(),
                                    })}`}
                            </div>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}

function TestCard({
    row,
    onOpen,
    onReviewDeck,
    opening,
    openError,
    t,
}: {
    row: StudentTestAssignmentSummary;
    onOpen: (row: StudentTestAssignmentSummary) => void;
    onReviewDeck: (row: StudentTestAssignmentSummary) => void;
    opening: boolean;
    openError: boolean;
    t: TFunc;
}) {
    const now = new Date();
    const expired = !!row.expiresAt && new Date(row.expiresAt) <= now;
    const dueSoon =
        !expired && !!row.expiresAt && new Date(row.expiresAt).getTime() - now.getTime() < 24 * 60 * 60 * 1000;
    const done = row.submission?.status === 'submitted' || row.submission?.status === 'graded';

    const chips: ReactNode[] = [];
    if (row.durationMinutes) {
        chips.push(
            <span key="time" style={chipStyle('var(--bg-raised)', 'var(--yellow)')}>
                <Clock size={11} style={{ verticalAlign: 'middle', marginRight: 3 }} />
                {t('studentPortal.test_duration', { n: row.durationMinutes })}
            </span>
        );
    }
    if (row.requireSEB) {
        chips.push(
            <span key="seb" style={chipStyle('var(--bg-raised)', 'var(--red)')}>
                <AlertTriangle size={11} style={{ verticalAlign: 'middle', marginRight: 3 }} />
                {t('studentPortal.test_seb_required')}
            </span>
        );
    }
    if (row.submission?.status === 'in_progress') {
        chips.push(
            <span key="status" style={chipStyle('var(--bg-raised)', 'var(--yellow)')}>
                {t('studentPortal.test_in_progress')}
            </span>
        );
    }

    return (
        <div
            style={{
                background: 'var(--bg)',
                border: '1px solid var(--border)',
                borderRadius: 10,
                padding: '14px 16px',
                display: 'flex',
                alignItems: 'flex-start',
                gap: 14,
            }}
        >
            <ListChecks
                size={18}
                style={{ color: done ? 'var(--green-text)' : 'var(--accent-text)', flexShrink: 0, marginTop: 2 }}
            />
            <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: '0.95rem', marginBottom: 4 }}>{row.testName}</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: chips.length ? 8 : 0 }}>
                    {chips}
                </div>
                {done ? (
                    <div style={{ fontSize: '0.8rem', color: 'var(--green-text)', fontWeight: 500 }}>
                        {t('studentPortal.test_submitted')}
                        {row.submission?.submittedAt
                            ? ` · ${new Date(row.submission.submittedAt).toLocaleDateString()}`
                            : ''}
                    </div>
                ) : (
                    row.expiresAt && (
                        <div
                            style={{
                                fontSize: '0.8rem',
                                color: expired
                                    ? 'var(--red-text)'
                                    : dueSoon
                                      ? 'var(--yellow-text)'
                                      : 'var(--text-muted)',
                                fontWeight: dueSoon || expired ? 600 : 400,
                            }}
                        >
                            {expired
                                ? t('studentPortal.test_expired')
                                : dueSoon
                                  ? t('studentPortal.test_due_soon')
                                  : t('studentPortal.test_due', {
                                        date: new Date(row.expiresAt).toLocaleDateString(),
                                    })}
                        </div>
                    )
                )}
                {openError && (
                    <div style={{ fontSize: '0.78rem', color: 'var(--red-text)', marginTop: 4 }}>
                        {t('studentPortal.test_open_error')}
                    </div>
                )}
                {done && row.testMode === 'practice' && (
                    <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => onReviewDeck(row)}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: 8 }}
                    >
                        <BookOpen size={13} /> {t('tests.taking.review_deck_button')}
                    </button>
                )}
            </div>
            {!expired && !done && (
                <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onOpen(row)}
                    disabled={opening}
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '7px 14px',
                        borderRadius: 7,
                        background: 'var(--accent)',
                        color: 'var(--bg)',
                        fontWeight: 600,
                        fontSize: '0.85rem',
                        border: 'none',
                        cursor: opening ? 'default' : 'pointer',
                        flexShrink: 0,
                        whiteSpace: 'nowrap',
                    }}
                >
                    {opening ? (
                        <Loader2 size={13} style={{ animation: 'spin 1s linear infinite' }} />
                    ) : (
                        <ExternalLink size={13} />
                    )}
                    {opening ? t('studentPortal.test_opening') : t('studentPortal.test_open')}
                </button>
            )}
        </div>
    );
}

function EssayCard({ row, href, t }: { row: StudentEssayAssignmentSummary; href: string; t: TFunc }) {
    const now = new Date();
    const expired = !!row.expiresAt && new Date(row.expiresAt) <= now;
    const dueSoon =
        !expired && !!row.expiresAt && new Date(row.expiresAt).getTime() - now.getTime() < 24 * 60 * 60 * 1000;

    const chips: ReactNode[] = [];
    if (row.minWords && row.maxWords) {
        chips.push(
            <span key="words" style={chipStyle('var(--accent-soft)', 'var(--accent)')}>
                {t('studentPortal.essay_words', { min: row.minWords, max: row.maxWords })}
            </span>
        );
    } else if (row.minWords) {
        chips.push(
            <span key="words" style={chipStyle('var(--accent-soft)', 'var(--accent)')}>
                {t('studentPortal.essay_words_min', { min: row.minWords })}
            </span>
        );
    } else if (row.maxWords) {
        chips.push(
            <span key="words" style={chipStyle('var(--accent-soft)', 'var(--accent)')}>
                {t('studentPortal.essay_words_max', { max: row.maxWords })}
            </span>
        );
    }
    if (row.timeLimitMinutes) {
        chips.push(
            <span key="time" style={chipStyle('var(--bg-raised)', 'var(--yellow)')}>
                <Clock size={11} style={{ verticalAlign: 'middle', marginRight: 3 }} />
                {t('studentPortal.essay_time', { n: row.timeLimitMinutes })}
            </span>
        );
    }
    if (row.requireSEB) {
        chips.push(
            <span key="seb" style={chipStyle('var(--bg-raised)', 'var(--red)')}>
                <AlertTriangle size={11} style={{ verticalAlign: 'middle', marginRight: 3 }} />
                {t('studentPortal.essay_seb_required')}
            </span>
        );
    }

    return (
        <div
            style={{
                background: 'var(--bg)',
                border: '1px solid var(--border)',
                borderRadius: 10,
                padding: '14px 16px',
                display: 'flex',
                alignItems: 'flex-start',
                gap: 14,
            }}
        >
            <FileText
                size={18}
                style={{
                    color: row.submission ? 'var(--green-text)' : 'var(--accent-text)',
                    flexShrink: 0,
                    marginTop: 2,
                }}
            />
            <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: '0.95rem', marginBottom: 4 }}>{row.title}</div>
                {row.prompt && (
                    <div
                        style={{
                            fontSize: '0.82rem',
                            color: 'var(--text-muted)',
                            marginBottom: 6,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                        }}
                    >
                        {row.prompt}
                    </div>
                )}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: chips.length ? 8 : 0 }}>
                    {chips}
                </div>
                {row.submission && (
                    <div style={{ fontSize: '0.8rem', color: 'var(--green-text)', fontWeight: 500 }}>
                        {t('studentPortal.essay_submitted_words', {
                            date: new Date(row.submission.submittedAt).toLocaleDateString(),
                            wordCount: row.submission.wordCount,
                        })}
                    </div>
                )}
                {!row.submission && row.expiresAt && (
                    <div
                        style={{
                            fontSize: '0.8rem',
                            color: expired ? 'var(--red-text)' : dueSoon ? 'var(--yellow-text)' : 'var(--text-muted)',
                            fontWeight: dueSoon || expired ? 600 : 400,
                        }}
                    >
                        {expired
                            ? t('studentPortal.essay_expired')
                            : dueSoon
                              ? t('studentPortal.essay_due_soon')
                              : t('studentPortal.essay_due', {
                                    date: new Date(row.expiresAt).toLocaleDateString(),
                                })}
                    </div>
                )}
            </div>
            {!expired && !row.submission && (
                <a
                    href={href}
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '7px 14px',
                        borderRadius: 7,
                        background: 'var(--accent)',
                        color: 'var(--bg)',
                        fontWeight: 600,
                        fontSize: '0.85rem',
                        textDecoration: 'none',
                        flexShrink: 0,
                        whiteSpace: 'nowrap',
                    }}
                >
                    <ExternalLink size={13} />
                    {t('studentPortal.essay_open')}
                </a>
            )}
        </div>
    );
}

function chipStyle(bgVar: string, colorVar: string): CSSProperties {
    return {
        display: 'inline-flex',
        alignItems: 'center',
        background: bgVar,
        color: colorVar,
        borderRadius: 4,
        padding: '2px 7px',
        fontSize: '0.75rem',
        fontWeight: 500,
    };
}
