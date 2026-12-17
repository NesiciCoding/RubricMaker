import { useState, useCallback, useEffect } from 'react';
import {
    X,
    Upload,
    CheckCircle,
    Database,
    RefreshCw,
    FileText,
    Trash2,
    AlertTriangle,
    TrendingDown,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { decodeEssaySubmission } from '../../utils/shareCode';
import { formatDate, formatDateTime } from '../../utils/dateFormat';
import Modal from '../ui/Modal';
import { InlineSkeleton } from '../ui/Skeleton';
import type { Attachment } from '../../types';
import { useDbStatus } from '../../hooks/useDbStatus';

type Tab = 'code' | 'database';

interface DbSubmission {
    id: string;
    studentEmail: string | null;
    wordCount: number;
    wordLimitStatus: 'ok' | 'under' | 'over' | null;
    submittedAt: string;
    storagePath: string;
}

interface Props {
    rubricId: string;
    studentId: string;
    studentName: string;
    /** The teacherKey of the active assignment — used to query DB submissions */
    teacherKey?: string;
    onImport: (attachment: Omit<Attachment, 'id' | 'addedAt'>) => void;
    onClose: () => void;
    onFetchSubmissions?: (teacherKey: string) => Promise<DbSubmission[]>;
    onGetSignedUrl?: (storagePath: string) => Promise<string | null>;
    onDeleteSubmission?: (id: string, storagePath: string) => Promise<{ success: boolean; error?: string }>;
}

export default function EssayImportModal({
    rubricId,
    studentId,
    studentName,
    teacherKey,
    onImport,
    onClose,
    onFetchSubmissions,
    onGetSignedUrl,
    onDeleteSubmission,
}: Props) {
    const { t, i18n } = useTranslation();
    const dbStatus = useDbStatus();
    const hasDb = dbStatus.isConnected && !!onFetchSubmissions;

    const [tab, setTab] = useState<Tab>(hasDb ? 'database' : 'code');
    const [code, setCode] = useState('');
    const [error, setError] = useState('');
    const [imported, setImported] = useState(false);
    const [meta, setMeta] = useState<{
        wordCount: number;
        submittedAt: string;
        wordLimitStatus?: 'ok' | 'under' | 'over' | null;
    } | null>(null);

    // DB tab state
    const [submissions, setSubmissions] = useState<DbSubmission[]>([]);
    const [loadingDb, setLoadingDb] = useState(false);
    const [importingId, setImportingId] = useState<string | null>(null);
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const [dbError, setDbError] = useState('');

    const loadSubmissions = useCallback(async () => {
        /* v8 ignore next -- only invoked when hasDb (which requires onFetchSubmissions) */
        if (!hasDb || !onFetchSubmissions) return;
        setLoadingDb(true);
        setDbError('');
        try {
            const rows = await onFetchSubmissions(teacherKey ?? '');
            setSubmissions(rows);
        } catch {
            setDbError(t('essay.import_db_load_failed'));
        } finally {
            setLoadingDb(false);
        }
    }, [hasDb, teacherKey, onFetchSubmissions, t]);

    useEffect(() => {
        if (tab === 'database' && hasDb) loadSubmissions();
    }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps

    // ── Code-paste import ─────────────────────────────────────────────────────

    const handleImportCode = useCallback(() => {
        setError('');
        const submission = decodeEssaySubmission(code.trim());
        if (!submission) {
            setError(t('essay.import_invalid_code'));
            return;
        }
        if (submission.assignmentRubricId !== rubricId || submission.assignmentStudentId !== studentId) {
            setError(t('essay.import_wrong_student'));
            return;
        }
        const dateStr = formatDate(submission.submittedAt, i18n.language);
        const filename = `Essay – ${studentName} – ${dateStr}.html`;
        const dataUrl = `data:text/html;base64,${btoa(unescape(encodeURIComponent(submission.contentHtml)))}`;
        onImport({
            name: filename,
            mimeType: 'text/html',
            dataUrl,
            rubricId,
            studentId,
            size: submission.contentHtml.length,
        });
        setMeta({
            wordCount: submission.wordCount,
            submittedAt: submission.submittedAt,
            wordLimitStatus: submission.wordLimitStatus,
        });
        setImported(true);
    }, [code, rubricId, studentId, studentName, onImport, i18n.language, t]);

    // ── DB import ─────────────────────────────────────────────────────────────

    const handleImportFromDb = useCallback(
        async (sub: DbSubmission) => {
            if (!onGetSignedUrl) return;
            setImportingId(sub.id);
            setDbError('');
            try {
                const url = await onGetSignedUrl(sub.storagePath);
                if (!url) {
                    setDbError(t('essay.import_no_url'));
                    setImportingId(null);
                    return;
                }
                const res = await fetch(url);
                if (!res.ok) throw new Error(`Failed to download essay: ${res.status}`);
                const html = await res.text();
                const dateStr = formatDate(sub.submittedAt, i18n.language);
                const who = sub.studentEmail ?? studentName;
                const filename = `Essay – ${who} – ${dateStr}.html`;
                const dataUrl = `data:text/html;base64,${btoa(unescape(encodeURIComponent(html)))}`;
                onImport({ name: filename, mimeType: 'text/html', dataUrl, rubricId, studentId, size: html.length });
                setMeta({
                    wordCount: sub.wordCount,
                    submittedAt: sub.submittedAt,
                    wordLimitStatus: sub.wordLimitStatus,
                });
                setImported(true);
            } catch {
                setDbError(t('essay.import_download_failed'));
            } finally {
                setImportingId(null);
            }
        },
        [onGetSignedUrl, rubricId, studentId, studentName, onImport, i18n.language, t]
    );

    const handleDelete = useCallback(
        async (sub: DbSubmission) => {
            /* v8 ignore next -- delete button only renders when onDeleteSubmission is provided */
            if (!onDeleteSubmission) return;
            const who = sub.studentEmail ?? t('essay.import_anonymous');
            if (!confirm(t('essay.import_delete_confirm', { who }))) return;
            setDeletingId(sub.id);
            const result = await onDeleteSubmission(sub.id, sub.storagePath);
            setDeletingId(null);
            if (result.success) {
                setSubmissions((prev) => prev.filter((s) => s.id !== sub.id));
            } else {
                setDbError(t('essay.import_delete_failed', { error: result.error }));
            }
        },
        [onDeleteSubmission, t]
    );

    // ── Shared success screen ─────────────────────────────────────────────────

    if (imported && meta) {
        return (
            <Modal titleId="essay-import-title" onClose={onClose} maxWidth={500}>
                <div
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '16px 20px',
                        borderBottom: '1px solid var(--border)',
                    }}
                >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Upload size={18} style={{ color: 'var(--accent-text)' }} aria-hidden="true" />
                        <h2 id="essay-import-title" style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>
                            {t('essay.import_title', { name: studentName })}
                        </h2>
                    </div>
                    <button className="btn btn-ghost btn-icon btn-sm" onClick={onClose} aria-label={t('common.close')}>
                        <X size={16} />
                    </button>
                </div>
                <div
                    style={{
                        padding: 20,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: 12,
                        textAlign: 'center',
                    }}
                >
                    <CheckCircle size={40} style={{ color: 'var(--green-text)' }} />
                    <div style={{ fontWeight: 700, fontSize: '1rem', color: 'var(--green-text)' }}>
                        {t('essay.import_success')}
                    </div>
                    <div style={{ fontSize: '0.875rem', color: 'var(--text-muted)' }}>
                        {t('essay.import_success_meta', {
                            count: meta.wordCount,
                            date: formatDateTime(meta.submittedAt, i18n.language),
                        })}
                    </div>
                    {meta.wordLimitStatus === 'over' && (
                        <div
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 6,
                                fontSize: '0.8rem',
                                fontWeight: 600,
                                color: 'var(--red-text)',
                                background: 'color-mix(in srgb, var(--red) 10%, transparent)',
                                border: '1px solid var(--red)',
                                borderRadius: 6,
                                padding: '4px 10px',
                            }}
                        >
                            <AlertTriangle size={13} /> {t('essay.word_limit_over')}
                        </div>
                    )}
                    {meta.wordLimitStatus === 'under' && (
                        <div
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 6,
                                fontSize: '0.8rem',
                                fontWeight: 600,
                                color: 'var(--yellow-text)',
                                background: 'color-mix(in srgb, var(--yellow) 10%, transparent)',
                                border: '1px solid var(--yellow)',
                                borderRadius: 6,
                                padding: '4px 10px',
                            }}
                        >
                            <TrendingDown size={13} /> {t('essay.word_limit_under')}
                        </div>
                    )}
                    <p style={{ fontSize: '0.8rem', color: 'var(--text-dim)', margin: 0 }}>
                        {t('essay.import_success_note')}
                    </p>
                    <button className="btn btn-primary btn-sm" onClick={onClose}>
                        {t('common.close')}
                    </button>
                </div>
            </Modal>
        );
    }

    return (
        <Modal titleId="essay-import-title" onClose={onClose} maxWidth={520}>
            {/* Header */}
            <div
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '16px 20px',
                    borderBottom: '1px solid var(--border)',
                }}
            >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Upload size={18} style={{ color: 'var(--accent-text)' }} aria-hidden="true" />
                    <h2 id="essay-import-title" style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>
                        {t('essay.import_title', { name: studentName })}
                    </h2>
                </div>
                <button className="btn btn-ghost btn-icon btn-sm" onClick={onClose} aria-label={t('common.close')}>
                    <X size={16} />
                </button>
            </div>

            {/* Tab bar — only shown when DB is available */}
            {hasDb && (
                <div
                    style={{
                        display: 'flex',
                        borderBottom: '1px solid var(--border)',
                        background: 'var(--bg-elevated)',
                    }}
                >
                    {(['database', 'code'] as Tab[]).map((tabKey) => (
                        <button
                            key={tabKey}
                            onClick={() => setTab(tabKey)}
                            style={{
                                flex: 1,
                                padding: '10px 0',
                                border: 'none',
                                background: 'none',
                                fontWeight: tab === tabKey ? 700 : 400,
                                color: tab === tabKey ? 'var(--accent-text)' : 'var(--text-muted)',
                                borderBottom: tab === tabKey ? '2px solid var(--accent)' : '2px solid transparent',
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: 6,
                                fontSize: '0.875rem',
                            }}
                        >
                            {tabKey === 'database' ? (
                                <>
                                    <Database size={13} /> {t('essay.import_tab_database')}
                                </>
                            ) : (
                                <>
                                    <FileText size={13} /> {t('essay.import_tab_code')}
                                </>
                            )}
                        </button>
                    ))}
                </div>
            )}

            <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
                {/* ── Database tab ── */}
                {tab === 'database' && hasDb && (
                    <>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                            <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--text-muted)' }}>
                                {t('essay.import_db_hint')}
                            </p>
                            <button
                                className="btn btn-ghost btn-icon btn-sm"
                                title={t('common.refresh')}
                                aria-label={t('common.refresh')}
                                onClick={loadSubmissions}
                                disabled={loadingDb}
                            >
                                <RefreshCw
                                    size={13}
                                    style={{ animation: loadingDb ? 'spin 1s linear infinite' : undefined }}
                                />
                            </button>
                        </div>

                        {dbError && (
                            <div
                                style={{
                                    padding: '8px 12px',
                                    background: 'color-mix(in srgb, var(--red) 10%, transparent)',
                                    border: '1px solid var(--red)',
                                    borderRadius: 8,
                                    fontSize: '0.8rem',
                                    color: 'var(--red-text)',
                                }}
                            >
                                {dbError}
                            </div>
                        )}

                        {loadingDb ? (
                            <InlineSkeleton rows={3} />
                        ) : submissions.length === 0 ? (
                            <div
                                style={{
                                    textAlign: 'center',
                                    padding: '24px 0',
                                    color: 'var(--text-muted)',
                                    fontSize: '0.875rem',
                                }}
                            >
                                {t('essay.import_db_empty')}
                            </div>
                        ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                {submissions.map((sub) => (
                                    <div
                                        key={sub.id}
                                        style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: 10,
                                            background: 'var(--bg-elevated)',
                                            borderRadius: 8,
                                            padding: '10px 12px',
                                        }}
                                    >
                                        <div style={{ flex: 1, minWidth: 0 }}>
                                            <div
                                                style={{
                                                    fontSize: '0.875rem',
                                                    fontWeight: 600,
                                                    overflow: 'hidden',
                                                    textOverflow: 'ellipsis',
                                                    whiteSpace: 'nowrap',
                                                }}
                                            >
                                                {sub.studentEmail ?? t('essay.import_anonymous')}
                                            </div>
                                            <div
                                                style={{
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    gap: 6,
                                                    flexWrap: 'wrap',
                                                    fontSize: '0.75rem',
                                                    color: 'var(--text-muted)',
                                                }}
                                            >
                                                <span>
                                                    {t('essay.import_submission_meta', {
                                                        count: sub.wordCount,
                                                        date: formatDateTime(sub.submittedAt, i18n.language),
                                                    })}
                                                </span>
                                                {sub.wordLimitStatus === 'over' && (
                                                    <span
                                                        style={{
                                                            display: 'inline-flex',
                                                            alignItems: 'center',
                                                            gap: 3,
                                                            fontWeight: 600,
                                                            color: 'var(--red-text)',
                                                            background:
                                                                'color-mix(in srgb, var(--red) 10%, transparent)',
                                                            border: '1px solid var(--red)',
                                                            borderRadius: 4,
                                                            padding: '1px 6px',
                                                        }}
                                                    >
                                                        <AlertTriangle size={10} /> {t('essay.word_limit_over')}
                                                    </span>
                                                )}
                                                {sub.wordLimitStatus === 'under' && (
                                                    <span
                                                        style={{
                                                            display: 'inline-flex',
                                                            alignItems: 'center',
                                                            gap: 3,
                                                            fontWeight: 600,
                                                            color: 'var(--yellow-text)',
                                                            background:
                                                                'color-mix(in srgb, var(--yellow) 10%, transparent)',
                                                            border: '1px solid var(--yellow)',
                                                            borderRadius: 4,
                                                            padding: '1px 6px',
                                                        }}
                                                    >
                                                        <TrendingDown size={10} /> {t('essay.word_limit_under')}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                        <button
                                            className="btn btn-primary btn-sm"
                                            disabled={!!importingId || !!deletingId}
                                            onClick={() => handleImportFromDb(sub)}
                                        >
                                            {importingId === sub.id
                                                ? t('essay.import_action_busy')
                                                : t('essay.import_action')}
                                        </button>
                                        {onDeleteSubmission && (
                                            <button
                                                className="btn btn-ghost btn-icon btn-sm"
                                                style={{ color: 'var(--red-text)' }}
                                                title={t('tooltips.delete_submission')}
                                                aria-label={t('tooltips.delete_submission')}
                                                disabled={!!importingId || !!deletingId}
                                                onClick={() => handleDelete(sub)}
                                            >
                                                {deletingId === sub.id ? '…' : <Trash2 size={13} />}
                                            </button>
                                        )}
                                    </div>
                                ))}
                            </div>
                        )}
                        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                            <button className="btn btn-secondary btn-sm" onClick={onClose}>
                                {t('common.cancel')}
                            </button>
                        </div>
                    </>
                )}

                {/* ── Code-paste tab ── */}
                {tab === 'code' && (
                    <>
                        <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--text-muted)' }}>
                            {t('essay.import_code_hint')}
                        </p>
                        <div className="form-group" style={{ marginBottom: 0 }}>
                            <label>{t('essay.submission_code_label')}</label>
                            <textarea
                                value={code}
                                onChange={(e) => {
                                    setCode(e.target.value);
                                    setError('');
                                }}
                                rows={5}
                                placeholder={t('tooltips.paste_submission_code')}
                                style={{ fontFamily: 'monospace', fontSize: '0.78rem', resize: 'vertical' }}
                            />
                        </div>
                        {error && (
                            <div
                                style={{
                                    padding: '8px 12px',
                                    background: 'color-mix(in srgb, var(--red) 10%, transparent)',
                                    border: '1px solid var(--red)',
                                    borderRadius: 8,
                                    fontSize: '0.8rem',
                                    color: 'var(--red-text)',
                                }}
                            >
                                {error}
                            </div>
                        )}
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                            <button className="btn btn-secondary btn-sm" onClick={onClose}>
                                {t('common.cancel')}
                            </button>
                            <button
                                className="btn btn-primary btn-sm"
                                onClick={handleImportCode}
                                disabled={!code.trim()}
                            >
                                <Upload size={14} /> {t('essay.import_action_essay')}
                            </button>
                        </div>
                    </>
                )}
            </div>
        </Modal>
    );
}
