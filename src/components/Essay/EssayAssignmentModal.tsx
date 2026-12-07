import React, { useState, useCallback, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { X, Copy, Download, Check, FileText, Database, AlertCircle, Radio, Save } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { encodeEssayAssignment, buildShareUrl } from '../../utils/shareCode';
import { downloadSebConfig } from '../../utils/sebConfig';
import { nanoid } from '../../utils/nanoid';
import Modal from '../ui/Modal';
import type { EssayAssignment, EssayTemplate } from '../../types';
import { useDbStatus } from '../../hooks/useDbStatus';
import { loadSupabaseConfig } from '../../services/database';
import { fromLocalDatetimeInput, toLocalDatetimeInput } from '../../utils/dateInput';
import { validateEssayConfig } from '../../utils/essayUtils';
import { isAssignmentWindowInvalid } from '../../utils/assignmentWindow';

interface Props {
    rubricId: string;
    rubricName: string;
    studentId: string;
    studentName: string;
    onClose: () => void;
    onOpenSlipSheet: (assignment: EssayAssignment, classStudents: { id: string; name: string }[]) => void;
    onSaveAssignment?: (assignment: EssayAssignment) => Promise<{ success: boolean; error?: string }>;
    onAssignToStudents?: (assignment: EssayAssignment, classStudents: { id: string; name: string }[]) => void;
    classStudents: { id: string; name: string }[];
    teacherKey?: string;
    initialValues?: Partial<
        Pick<
            EssayAssignment,
            | 'title'
            | 'prompt'
            | 'minWords'
            | 'maxWords'
            | 'timeLimitMinutes'
            | 'requireSEB'
            | 'readOnlyAfterSubmit'
            | 'expiresAt'
            | 'opensAt'
            | 'contentLanguage'
        >
    >;
    savedTemplate?: EssayTemplate;
    onSaveTemplate?: (template: EssayTemplate) => void;
    /** 'class' when the assignment is being handed to a whole class, so the header does not name
     *  whichever student happens to be first in the class list (#697). */
    assignmentScope?: 'student' | 'class';
}

export default function EssayAssignmentModal({
    rubricId,
    rubricName,
    studentId,
    studentName,
    onClose,
    onOpenSlipSheet,
    onSaveAssignment,
    onAssignToStudents,
    classStudents,
    teacherKey: teacherKeyProp,
    initialValues,
    savedTemplate,
    onSaveTemplate,
    assignmentScope = 'student',
}: Props) {
    const { t } = useTranslation();
    const dbStatus = useDbStatus();
    const config = loadSupabaseConfig();

    const [title, setTitle] = useState(savedTemplate?.title ?? initialValues?.title ?? rubricName);
    const [prompt, setPrompt] = useState(savedTemplate?.prompt ?? initialValues?.prompt ?? '');
    const [minWords, setMinWords] = useState(
        savedTemplate?.minWords?.toString() ?? (initialValues?.minWords ? String(initialValues.minWords) : '')
    );
    const [maxWords, setMaxWords] = useState(
        savedTemplate?.maxWords?.toString() ?? (initialValues?.maxWords ? String(initialValues.maxWords) : '')
    );
    const [timeLimitMinutes, setTimeLimitMinutes] = useState(
        savedTemplate?.timeLimitMinutes?.toString() ??
            (initialValues?.timeLimitMinutes ? String(initialValues.timeLimitMinutes) : '')
    );
    const [requireSEB, setRequireSEB] = useState(savedTemplate?.requireSEB ?? initialValues?.requireSEB ?? false);
    const [readOnlyAfterSubmit, setReadOnlyAfterSubmit] = useState(
        savedTemplate?.readOnlyAfterSubmit ?? initialValues?.readOnlyAfterSubmit ?? true
    );
    const originalExpiresAt = savedTemplate?.expiresAt ?? initialValues?.expiresAt;
    const [expiresAt, setExpiresAt] = useState(originalExpiresAt ? toLocalDatetimeInput(originalExpiresAt) : '');
    const originalOpensAt = savedTemplate?.opensAt ?? initialValues?.opensAt;
    const [opensAt, setOpensAt] = useState(originalOpensAt ? toLocalDatetimeInput(originalOpensAt) : '');
    // BCP-47 base code; '' means the default (English). Saved on the assignment (#956).
    const [contentLanguage, setContentLanguage] = useState(
        savedTemplate?.contentLanguage ?? initialValues?.contentLanguage ?? ''
    );
    // On by default when connected — but only when this modal instance can actually save
    // the row (onSaveAssignment). Without that, embedding credentials just hands out a
    // "DB mode" link for a row that never gets persisted (see handleAssignToStudents).
    const [embedDb, setEmbedDb] = useState(dbStatus.isConnected && !!onSaveAssignment);
    const [copied, setCopied] = useState(false);
    // Fingerprint of the last successfully persisted row. `saved` is derived: any
    // edit after a save (e.g. picking a content language) flips it back to false,
    // re-enabling the manual button and re-triggering the auto-save below — so the
    // short-code link can never serve a stale database row.
    const [savedFingerprint, setSavedFingerprint] = useState<string | null>(null);
    const [saveError, setSaveError] = useState('');
    const [saving, setSaving] = useState(false);
    const [templateSaved, setTemplateSaved] = useState(false);

    const generatedTeacherKey = React.useMemo(() => nanoid(), []);
    const teacherKey = teacherKeyProp ?? generatedTeacherKey;
    // Stable across renders: the row is upserted by teacherKey, and the share link
    // embeds this timestamp — regenerating it per keystroke would change the link
    // (and the stored created_at) on every edit.
    const createdAt = React.useMemo(() => new Date().toISOString(), []);

    const buildAssignment = useCallback(
        (sid: string): EssayAssignment => {
            const base: EssayAssignment = {
                rubricId,
                studentId: sid,
                teacherKey,
                title,
                prompt: prompt || undefined,
                minWords: minWords ? parseInt(minWords, 10) : undefined,
                maxWords: maxWords ? parseInt(maxWords, 10) : undefined,
                timeLimitMinutes: timeLimitMinutes ? parseInt(timeLimitMinutes, 10) : undefined,
                requireSEB,
                readOnlyAfterSubmit,
                createdAt,
                expiresAt: fromLocalDatetimeInput(expiresAt, originalExpiresAt),
                opensAt: fromLocalDatetimeInput(opensAt, originalOpensAt),
                contentLanguage: contentLanguage || undefined,
            };
            // Embed Supabase credentials so the student page can submit directly to the DB —
            // only when there's a way to actually persist this row (onSaveAssignment).
            if (embedDb && dbStatus.isConnected && config && onSaveAssignment) {
                base.supabaseUrl = config.supabaseUrl;
                base.supabaseAnonKey = config.supabaseAnonKey;
            }
            return base;
        },
        [
            rubricId,
            teacherKey,
            title,
            prompt,
            minWords,
            maxWords,
            timeLimitMinutes,
            requireSEB,
            readOnlyAfterSubmit,
            createdAt,
            expiresAt,
            originalExpiresAt,
            opensAt,
            originalOpensAt,
            contentLanguage,
            embedDb,
            dbStatus.isConnected,
            config,
            onSaveAssignment,
        ]
    );

    // Stable-field fingerprint of the row persisted above (excludes credentials and
    // createdAt, which never change for this modal instance). Compared against the
    // last saved fingerprint to detect post-save edits.
    const assignmentFingerprint = useMemo(() => {
        const a = buildAssignment(studentId);
        return JSON.stringify({
            rubricId: a.rubricId,
            studentId: a.studentId,
            teacherKey: a.teacherKey,
            title: a.title,
            prompt: a.prompt,
            minWords: a.minWords,
            maxWords: a.maxWords,
            timeLimitMinutes: a.timeLimitMinutes,
            requireSEB: a.requireSEB,
            readOnlyAfterSubmit: a.readOnlyAfterSubmit,
            expiresAt: a.expiresAt,
            opensAt: a.opensAt,
            contentLanguage: a.contentLanguage,
        });
    }, [buildAssignment, studentId]);
    const saved = savedFingerprint !== null && savedFingerprint === assignmentFingerprint;

    const limitErrors = validateEssayConfig({ minWords, maxWords, timeLimitMinutes });
    const windowInvalid = isAssignmentWindowInvalid(
        fromLocalDatetimeInput(opensAt, originalOpensAt),
        fromLocalDatetimeInput(expiresAt, originalExpiresAt)
    );
    // Every action that hands out or saves the assignment is blocked by either problem.
    const limitsInvalid = Object.keys(limitErrors).length > 0 || windowInvalid;

    const essayUrl = buildShareUrl('essay', encodeEssayAssignment(buildAssignment(studentId)));

    const handleCopyLink = useCallback(() => {
        navigator.clipboard.writeText(essayUrl).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 2500);
        });
    }, [essayUrl]);

    const handleSaveToDb = useCallback(async () => {
        if (!onSaveAssignment) return;
        setSaving(true);
        setSaveError('');
        try {
            const assignment = buildAssignment(studentId);
            const result = await onSaveAssignment(assignment);
            if (result.success) {
                setSavedFingerprint(assignmentFingerprint);
            } else {
                setSaveError(result.error ?? t('essay_assignment.save_error_fallback'));
            }
        } catch {
            setSaveError(t('essay_assignment.save_error_fallback'));
        } finally {
            setSaving(false);
        }
    }, [onSaveAssignment, buildAssignment, studentId, assignmentFingerprint, t]);

    // Auto-save as soon as a DB-mode link becomes shareable, and re-save whenever
    // the teacher edits anything afterwards (the upsert is keyed by teacherKey, so
    // this updates the same row the short-code link resolves). The link/SEB
    // config/slip sheet are all generated eagerly from `essayUrl` above (and the
    // raw link is also shown in a copyable input), so without this a post-save
    // edit — e.g. picking a content language — would leave the student facing a
    // stale database row. Only the fingerprint re-arms the save: `saving` and
    // the handler are intentionally excluded (both change identity around each
    // save, which would refire the effect into a save loop on persistent errors).
    useEffect(() => {
        if (embedDb && onSaveAssignment && !saved && !saving && !limitsInvalid) {
            void handleSaveToDb();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [embedDb, limitsInvalid, assignmentFingerprint]);

    const handleDownloadSEB = useCallback(() => {
        downloadSebConfig(essayUrl, `essay-${studentName}`);
    }, [essayUrl, studentName]);

    const handlePrintSlips = useCallback(() => {
        const assignment = buildAssignment(studentId);
        onOpenSlipSheet(assignment, classStudents);
        onClose();
    }, [buildAssignment, studentId, classStudents, onOpenSlipSheet, onClose]);

    const handleAssignToStudents = useCallback(() => {
        if (!onAssignToStudents) return;
        // essay_assignments rows are 1:1 with a single teacherKey server-side, but this
        // fan-out reuses one teacherKey across every student in the class — a "DB mode"
        // link here would point every student at a row that can only ever belong to one
        // of them. buildAssignment() never embeds credentials without onSaveAssignment
        // (which EssayBuilderPage doesn't pass), so these links always use the
        // always-working offline/local-code flow instead.
        const assignment = buildAssignment(studentId);
        onAssignToStudents(assignment, classStudents);
        onClose();
    }, [onAssignToStudents, buildAssignment, studentId, classStudents, onClose]);

    const handleSaveTemplate = useCallback(() => {
        if (!onSaveTemplate) return;
        const template: EssayTemplate = {
            id: savedTemplate?.id ?? nanoid(),
            rubricId,
            title,
            prompt: prompt || undefined,
            minWords: minWords ? parseInt(minWords, 10) : undefined,
            maxWords: maxWords ? parseInt(maxWords, 10) : undefined,
            timeLimitMinutes: timeLimitMinutes ? parseInt(timeLimitMinutes, 10) : undefined,
            requireSEB,
            readOnlyAfterSubmit,
            expiresAt: fromLocalDatetimeInput(expiresAt, originalExpiresAt),
            opensAt: fromLocalDatetimeInput(opensAt, originalOpensAt),
            createdAt: savedTemplate?.createdAt ?? new Date().toISOString(),
            contentLanguage: contentLanguage || undefined,
        };
        onSaveTemplate(template);
        setTemplateSaved(true);
        setTimeout(() => setTemplateSaved(false), 2500);
    }, [
        onSaveTemplate,
        savedTemplate,
        rubricId,
        title,
        prompt,
        minWords,
        maxWords,
        timeLimitMinutes,
        requireSEB,
        readOnlyAfterSubmit,
        expiresAt,
        originalExpiresAt,
        opensAt,
        originalOpensAt,
        contentLanguage,
    ]);

    return (
        <Modal titleId="essay-assignment-title" onClose={onClose} maxWidth={560}>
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
                    <FileText size={18} style={{ color: 'var(--accent-text)' }} aria-hidden="true" />
                    <h2 id="essay-assignment-title" style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>
                        {assignmentScope === 'class'
                            ? t('essay_assignment.modal_title_class', { count: classStudents.length })
                            : t('essay_assignment.modal_title', { name: studentName })}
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
                    gap: 14,
                    maxHeight: '70vh',
                    overflowY: 'auto',
                }}
            >
                {/* Title */}
                <div className="form-group" style={{ marginBottom: 0 }}>
                    <label htmlFor="ea-title">{t('essay_assignment.title_label')}</label>
                    <input
                        id="ea-title"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder={t('essay_assignment.title_placeholder')}
                    />
                </div>

                {/* Prompt */}
                <div className="form-group" style={{ marginBottom: 0 }}>
                    <label htmlFor="ea-prompt">
                        {t('essay_assignment.prompt_label')}{' '}
                        <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>
                            ({t('essay_assignment.optional')})
                        </span>
                    </label>
                    <textarea
                        id="ea-prompt"
                        value={prompt}
                        onChange={(e) => setPrompt(e.target.value)}
                        rows={3}
                        placeholder={t('essay_assignment.prompt_placeholder')}
                        style={{ resize: 'vertical' }}
                    />
                </div>

                {/* Word limits + time */}
                <div style={{ display: 'flex', gap: 12 }}>
                    <div className="form-group" style={{ marginBottom: 0, flex: 1 }}>
                        <label htmlFor="ea-min-words">
                            {t('essay_assignment.min_words_label')}{' '}
                            <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>
                                ({t('essay_assignment.opt')})
                            </span>
                        </label>
                        <input
                            id="ea-min-words"
                            type="number"
                            min={1}
                            step={1}
                            value={minWords}
                            onChange={(e) => setMinWords(e.target.value)}
                            placeholder={t('essay_assignment.number_placeholder')}
                            aria-invalid={!!limitErrors.minWords || undefined}
                            aria-describedby={limitErrors.minWords ? 'ea-min-words-error' : undefined}
                        />
                        {limitErrors.minWords && (
                            <div
                                id="ea-min-words-error"
                                role="alert"
                                className="text-xs"
                                style={{ color: 'var(--red-text)', marginTop: 4 }}
                            >
                                {t(limitErrors.minWords)}
                            </div>
                        )}
                    </div>
                    <div className="form-group" style={{ marginBottom: 0, flex: 1 }}>
                        <label htmlFor="ea-max-words">
                            {t('essay_assignment.max_words_label')}{' '}
                            <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>
                                ({t('essay_assignment.opt')})
                            </span>
                        </label>
                        <input
                            id="ea-max-words"
                            type="number"
                            min={1}
                            step={1}
                            value={maxWords}
                            onChange={(e) => setMaxWords(e.target.value)}
                            placeholder={t('essay_assignment.number_placeholder')}
                            aria-invalid={!!limitErrors.maxWords || undefined}
                            aria-describedby={limitErrors.maxWords ? 'ea-max-words-error' : undefined}
                        />
                        {limitErrors.maxWords && (
                            <div
                                id="ea-max-words-error"
                                role="alert"
                                className="text-xs"
                                style={{ color: 'var(--red-text)', marginTop: 4 }}
                            >
                                {t(limitErrors.maxWords)}
                            </div>
                        )}
                    </div>
                    <div className="form-group" style={{ marginBottom: 0, flex: 1 }}>
                        <label htmlFor="ea-time-limit">
                            {t('essay_assignment.time_limit_label')}{' '}
                            <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>
                                ({t('essay_assignment.opt')})
                            </span>
                        </label>
                        <input
                            id="ea-time-limit"
                            type="number"
                            min={1}
                            step={1}
                            value={timeLimitMinutes}
                            onChange={(e) => setTimeLimitMinutes(e.target.value)}
                            placeholder={t('essay_assignment.number_placeholder')}
                            aria-invalid={!!limitErrors.timeLimitMinutes || undefined}
                            aria-describedby={limitErrors.timeLimitMinutes ? 'ea-time-limit-error' : undefined}
                        />
                        {limitErrors.timeLimitMinutes && (
                            <div
                                id="ea-time-limit-error"
                                role="alert"
                                className="text-xs"
                                style={{ color: 'var(--red-text)', marginTop: 4 }}
                            >
                                {t(limitErrors.timeLimitMinutes)}
                            </div>
                        )}
                    </div>
                </div>

                {/* Content language — drives read-aloud voices and `lang` attributes (#956) */}
                <div className="form-group" style={{ marginBottom: 0 }}>
                    <label htmlFor="ea-content-language">{t('essay_assignment.content_language_label')}</label>
                    <select
                        id="ea-content-language"
                        value={contentLanguage}
                        onChange={(e) => setContentLanguage(e.target.value)}
                    >
                        <option value="">{t('essay_assignment.content_language_default')}</option>
                        <option value="en">{t('settings.language_en')}</option>
                        <option value="nl">{t('settings.language_nl')}</option>
                        <option value="fr">{t('settings.language_fr')}</option>
                        <option value="de">{t('settings.language_de')}</option>
                        <option value="es">{t('settings.language_es')}</option>
                    </select>
                    <p className="text-muted text-xs" style={{ marginTop: 4, marginBottom: 0 }}>
                        {t('essay_assignment.content_language_help')}
                    </p>
                </div>

                {/* Toggles */}
                <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
                    <label
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            cursor: 'pointer',
                            fontSize: '0.875rem',
                        }}
                    >
                        <input
                            type="checkbox"
                            checked={requireSEB}
                            onChange={(e) => setRequireSEB(e.target.checked)}
                            style={{ accentColor: 'var(--accent)' }}
                        />
                        {t('essay_assignment.require_seb_label')}
                    </label>
                    <label
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            cursor: 'pointer',
                            fontSize: '0.875rem',
                        }}
                    >
                        <input
                            type="checkbox"
                            checked={readOnlyAfterSubmit}
                            onChange={(e) => setReadOnlyAfterSubmit(e.target.checked)}
                            style={{ accentColor: 'var(--accent)' }}
                        />
                        {t('essay_assignment.lock_after_submit_label')}
                    </label>
                </div>

                {/* Availability window: start */}
                <div className="form-group" style={{ marginBottom: 0 }}>
                    <label htmlFor="ea-opens-at">
                        {t('essay_assignment.opens_at_label')}{' '}
                        <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>
                            ({t('essay_assignment.opens_at_help')})
                        </span>
                    </label>
                    <input
                        id="ea-opens-at"
                        type="datetime-local"
                        value={opensAt}
                        onChange={(e) => setOpensAt(e.target.value)}
                        style={{ width: '100%' }}
                        aria-invalid={windowInvalid || undefined}
                        aria-describedby={windowInvalid ? 'ea-window-error' : undefined}
                    />
                    {windowInvalid && (
                        <div
                            id="ea-window-error"
                            role="alert"
                            className="text-xs"
                            style={{ color: 'var(--red-text)', marginTop: 4 }}
                        >
                            {t('essay_assignment.window_invalid')}
                        </div>
                    )}
                </div>

                {/* Expiry */}
                <div className="form-group" style={{ marginBottom: 0 }}>
                    <label htmlFor="ea-expires-at">
                        {t('essay_assignment.deadline_label')}{' '}
                        <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>
                            ({t('essay_assignment.deadline_help')})
                        </span>
                    </label>
                    <input
                        id="ea-expires-at"
                        type="datetime-local"
                        value={expiresAt}
                        onChange={(e) => setExpiresAt(e.target.value)}
                        style={{ width: '100%' }}
                    />
                </div>

                {/* DB integration toggle — only meaningful when this modal instance can
                    persist the row (onSaveAssignment); otherwise the embedded credentials
                    would just be dead weight (see buildAssignment / handleAssignToStudents). */}
                {dbStatus.isConnected && !!onSaveAssignment && (
                    <div
                        style={{
                            background: 'color-mix(in srgb, var(--accent) 8%, transparent)',
                            border: '1px solid color-mix(in srgb, var(--accent) 30%, transparent)',
                            borderRadius: 8,
                            padding: '10px 14px',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 8,
                        }}
                    >
                        <label
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 8,
                                cursor: 'pointer',
                                fontSize: '0.875rem',
                                fontWeight: 600,
                            }}
                        >
                            <input
                                type="checkbox"
                                checked={embedDb}
                                onChange={(e) => setEmbedDb(e.target.checked)}
                                style={{ accentColor: 'var(--accent)' }}
                            />
                            <Database size={13} style={{ color: 'var(--accent-text)' }} />
                            {t('essay_assignment.db_embed_label')}
                        </label>
                        {embedDb && (
                            <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
                                {t('essay_assignment.db_embed_help')}
                            </p>
                        )}
                    </div>
                )}

                {/* Save to DB action */}
                {dbStatus.isConnected && embedDb && onSaveAssignment && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <button
                            className="btn btn-secondary btn-sm"
                            onClick={handleSaveToDb}
                            disabled={saving || saved || limitsInvalid}
                        >
                            {saved ? (
                                <>
                                    <Check size={13} /> {t('essay_assignment.saved_to_db')}
                                </>
                            ) : saving ? (
                                t('essay_assignment.saving')
                            ) : (
                                <>
                                    <Database size={13} /> {t('essay_assignment.save_to_db')}
                                </>
                            )}
                        </button>
                        {saveError && (
                            <span
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 4,
                                    color: 'var(--red-text)',
                                    fontSize: '0.8rem',
                                }}
                            >
                                <AlertCircle size={12} /> {saveError}
                            </span>
                        )}
                    </div>
                )}

                {/* Generated URL */}
                <div className="form-group" style={{ marginBottom: 0 }}>
                    <label htmlFor="ea-essay-link">{t('essay_assignment.essay_link_label')}</label>
                    <div style={{ display: 'flex', gap: 8 }}>
                        <input
                            id="ea-essay-link"
                            readOnly
                            value={limitsInvalid ? '' : essayUrl}
                            style={{
                                flex: 1,
                                fontFamily: 'monospace',
                                fontSize: '0.75rem',
                                color: 'var(--text-muted)',
                            }}
                        />
                        <button
                            className="btn btn-secondary btn-sm"
                            onClick={handleCopyLink}
                            disabled={limitsInvalid}
                            style={{ flexShrink: 0 }}
                        >
                            {copied ? <Check size={14} /> : <Copy size={14} />}
                            {copied ? t('essay_assignment.copied') : t('essay_assignment.copy')}
                        </button>
                    </div>
                </div>

                {/* Live monitor — only meaningful once the assignment is saved to the DB */}
                {saved && (
                    <Link
                        to={`/essays/${teacherKey}/monitor`}
                        className="btn btn-secondary btn-sm"
                        style={{ alignSelf: 'flex-start' }}
                    >
                        <Radio size={14} /> {t('tests.monitor.action_monitor')}
                    </Link>
                )}
            </div>

            {/* Footer */}
            <div
                style={{
                    padding: '14px 20px',
                    borderTop: '1px solid var(--border)',
                    display: 'flex',
                    gap: 8,
                    flexWrap: 'wrap',
                    justifyContent: 'flex-end',
                }}
            >
                {onSaveTemplate && (
                    <button
                        className="btn btn-secondary btn-sm"
                        onClick={handleSaveTemplate}
                        disabled={limitsInvalid}
                        title={t('essay_assignment.save_template_title')}
                    >
                        {templateSaved ? (
                            <>
                                <Check size={14} /> {t('essay_assignment.template_saved')}
                            </>
                        ) : (
                            <>
                                <Save size={14} /> {t('essay_assignment.save_template')}
                            </>
                        )}
                    </button>
                )}
                {classStudents.length > 1 && (
                    <button className="btn btn-secondary btn-sm" onClick={handlePrintSlips} disabled={limitsInvalid}>
                        {t('essay_assignment.print_slips', { count: classStudents.length })}
                    </button>
                )}
                <button className="btn btn-secondary btn-sm" onClick={handleDownloadSEB} disabled={limitsInvalid}>
                    <Download size={14} /> {t('essay_assignment.download_seb')}
                </button>
                <button className="btn btn-secondary btn-sm" onClick={handleCopyLink} disabled={limitsInvalid}>
                    {copied ? <Check size={14} /> : <Copy size={14} />}
                    {copied ? t('essay_assignment.link_copied') : t('essay_assignment.copy_link')}
                </button>
                {onAssignToStudents && (
                    <button
                        className="btn btn-primary btn-sm"
                        onClick={handleAssignToStudents}
                        disabled={limitsInvalid}
                    >
                        {t('essays.assign_to_students')}
                    </button>
                )}
            </div>
        </Modal>
    );
}
