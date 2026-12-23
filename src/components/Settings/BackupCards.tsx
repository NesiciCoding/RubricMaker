import React, { useState } from 'react';
import { saveAs } from 'file-saver';
import { useTranslation, Trans } from 'react-i18next';
import { Download, Upload, AlertCircle, Sparkles } from 'lucide-react';
import Modal from '../ui/Modal';
import { usePlatform } from '../../context/AppContext';
import { useStoreSelector } from '../../context/useStore';
import { useToast } from '../../hooks/useToast';
import type { StoreData } from '../../store/storage';
import { diffRestoredSettings, hasIgnoredProtectedSettings, type SettingChange } from '../../utils/backupSettings';
import {
    createBackupArchive,
    parseBackupFile,
    restoreBackupRecordings,
    stageBackupFiles,
    type BackupAttachmentFile,
    type BackupRecordingFile,
} from '../../utils/backupArchive';
import BackupSettingsChanges from './BackupSettingsChanges';

const selectStore = (state: StoreData) => state;

function useBackupDownload() {
    const { t } = useTranslation();
    const { showToast } = useToast();
    // Read the live store, not the localStorage cache: connected sessions skip that cache.
    const store = useStoreSelector(selectStore);
    return async () => {
        try {
            const { blob, filename, missingFiles } = await createBackupArchive(store);
            saveAs(blob, filename);
            if (missingFiles > 0) {
                showToast(t('settings.backup_export_missing', { count: missingFiles }), 'warning');
            }
        } catch {
            showToast(t('toast.export_error'), 'error');
        }
    };
}

export function BackupRestoreCard() {
    const { t } = useTranslation();
    const { showToast } = useToast();
    const { importBackup } = usePlatform();
    const downloadBackup = useBackupDownload();
    const {
        students: allStudents,
        classes,
        studentRubrics: allStudentRubrics,
        rubrics,
        settings,
    } = useStoreSelector((s) => ({
        students: s.students,
        classes: s.classes,
        studentRubrics: s.studentRubrics,
        rubrics: s.rubrics,
        settings: s.settings,
    }));
    // The preview compares against the live roster and grades, as the roster domain hooks count them.
    const students = React.useMemo(() => allStudents.filter((s) => !s.archivedAt), [allStudents]);
    const studentRubrics = React.useMemo(() => allStudentRubrics.filter((sr) => !sr.deletedAt), [allStudentRubrics]);
    // Backup import preview — holds parsed JSON + summary until user confirms
    interface BackupSummary {
        rubrics: number;
        students: number;
        classes: number;
        studentRubrics: number;
        settingsChanges: SettingChange[];
        ignoredProtectedSettings: boolean;
    }
    const [backupPreview, setBackupPreview] = useState<{
        json: string;
        recordings: BackupRecordingFile[];
        attachments: BackupAttachmentFile[];
        exportTemplates: BackupAttachmentFile[];
        summary: BackupSummary;
    } | null>(null);

    async function handleBackupImport(e: React.ChangeEvent<HTMLInputElement>) {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        try {
            const parsed = await parseBackupFile(file);
            const data = parsed.data;
            if (!data || typeof data !== 'object' || Array.isArray(data)) {
                showToast(t('toast.import_error'), 'error');
                return;
            }
            const backupSettings =
                data.settings && typeof data.settings === 'object' && !Array.isArray(data.settings)
                    ? (data.settings as Record<string, unknown>)
                    : null;
            setBackupPreview({
                json: parsed.json,
                recordings: parsed.recordings,
                attachments: parsed.attachments,
                exportTemplates: parsed.exportTemplates,
                summary: {
                    rubrics: data.rubrics !== undefined && Array.isArray(data.rubrics) ? data.rubrics.length : 0,
                    students: data.students !== undefined && Array.isArray(data.students) ? data.students.length : 0,
                    classes: data.classes !== undefined && Array.isArray(data.classes) ? data.classes.length : 0,
                    studentRubrics:
                        data.studentRubrics !== undefined && Array.isArray(data.studentRubrics)
                            ? data.studentRubrics.length
                            : 0,
                    settingsChanges: backupSettings ? diffRestoredSettings(settings, backupSettings) : [],
                    ignoredProtectedSettings: backupSettings
                        ? hasIgnoredProtectedSettings(settings, backupSettings)
                        : false,
                },
            });
        } catch {
            showToast(t('toast.import_error'), 'error');
        }
    }

    async function confirmImportBackup() {
        /* v8 ignore next -- the confirm button only renders inside the preview modal */
        if (!backupPreview) return;
        try {
            await restoreBackupRecordings(backupPreview.recordings);
            const json = await stageBackupFiles(backupPreview.json, backupPreview);
            const ok = await importBackup(json);
            if (ok) {
                showToast(t('toast.import_success'), 'success');
                setBackupPreview(null);
            } else {
                showToast(t('toast.import_error'), 'error');
                setBackupPreview(null);
            }
        } catch {
            showToast(t('toast.import_error'), 'error');
            setBackupPreview(null);
        }
    }

    return (
        <>
            {/* Backup — full (export + import) */}
            <div className="card" style={{ marginBottom: 24 }}>
                <h2 style={{ marginBottom: 16 }}>{t('settings.backup_restore')}</h2>
                <div style={{ display: 'flex', gap: 12 }}>
                    <button className="btn btn-secondary" onClick={() => void downloadBackup()}>
                        <Download size={16} aria-hidden="true" /> {t('settings.action_export_backup')}
                    </button>
                    <label className="btn btn-secondary" style={{ cursor: 'pointer' }}>
                        <Upload size={16} aria-hidden="true" /> {t('settings.action_import_backup')}
                        <input
                            type="file"
                            accept=".json,.zip,application/json,application/zip,application/x-zip-compressed"
                            onChange={handleBackupImport}
                            style={{ display: 'none' }}
                        />
                    </label>
                </div>
                <p className="text-muted text-sm" style={{ marginTop: 12 }}>
                    {t('settings.backup_help')}
                </p>
                <div
                    style={{
                        marginTop: 10,
                        padding: '8px 12px',
                        background: 'color-mix(in srgb, var(--yellow) 10%, transparent)',
                        border: '1px solid color-mix(in srgb, var(--yellow) 40%, transparent)',
                        borderRadius: 8,
                        fontSize: '0.8rem',
                        color: 'var(--text-muted)',
                    }}
                >
                    <AlertCircle
                        size={12}
                        style={{ display: 'inline', verticalAlign: 'middle', marginRight: 6 }}
                        aria-hidden="true"
                    />
                    <Trans i18nKey="settings.import_backup_warning">
                        Importing a backup will <strong>overwrite all current data</strong>. This action cannot be
                        undone.
                    </Trans>
                </div>
            </div>
            {/* Backup import preview / confirmation */}
            {backupPreview && (
                <Modal titleId="backup-preview-title" onClose={() => setBackupPreview(null)} maxWidth={480}>
                    <div className="modal-header">
                        <h3 id="backup-preview-title" style={{ margin: 0 }}>
                            {t('settings.backup_preview_title')}
                        </h3>
                        <button
                            className="btn btn-ghost btn-icon btn-sm"
                            onClick={() => setBackupPreview(null)}
                            aria-label={t('common.cancel')}
                        >
                            ✕
                        </button>
                    </div>
                    <div style={{ padding: '20px 24px' }}>
                        <p className="text-muted" style={{ marginBottom: 16, fontSize: '0.9rem' }}>
                            {t('settings.backup_preview_subtitle')}
                        </p>

                        {/* Summary table: current vs backup */}
                        <table
                            aria-label={t('settings.backup_preview_table_label')}
                            style={{
                                width: '100%',
                                borderCollapse: 'collapse',
                                fontSize: '0.875rem',
                                marginBottom: 20,
                            }}
                        >
                            <thead>
                                <tr>
                                    <th
                                        style={{
                                            textAlign: 'left',
                                            padding: '6px 8px',
                                            borderBottom: '1px solid var(--border)',
                                            color: 'var(--text-muted)',
                                        }}
                                    ></th>
                                    <th
                                        style={{
                                            textAlign: 'right',
                                            padding: '6px 8px',
                                            borderBottom: '1px solid var(--border)',
                                            color: 'var(--text-muted)',
                                        }}
                                    >
                                        {t('settings.backup_preview_current')}
                                    </th>
                                    <th
                                        style={{
                                            textAlign: 'right',
                                            padding: '6px 8px',
                                            borderBottom: '1px solid var(--border)',
                                            color: 'var(--accent-text)',
                                            fontWeight: 700,
                                        }}
                                    >
                                        {t('settings.backup_preview_backup')}
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {(
                                    [
                                        [
                                            t('settings.backup_preview_rubrics'),
                                            rubrics.length,
                                            backupPreview.summary.rubrics,
                                        ],
                                        [
                                            t('settings.backup_preview_students'),
                                            students.length,
                                            backupPreview.summary.students,
                                        ],
                                        [
                                            t('settings.backup_preview_classes'),
                                            classes.length,
                                            backupPreview.summary.classes,
                                        ],
                                        [
                                            t('settings.backup_preview_grades'),
                                            studentRubrics.length,
                                            backupPreview.summary.studentRubrics,
                                        ],
                                    ] as [string, number, number][]
                                ).map(([label, current, backup]) => (
                                    <tr key={label}>
                                        <td style={{ padding: '6px 8px', color: 'var(--text)' }}>{label}</td>
                                        <td
                                            style={{
                                                padding: '6px 8px',
                                                textAlign: 'right',
                                                color: 'var(--text-muted)',
                                            }}
                                        >
                                            {current}
                                        </td>
                                        <td
                                            style={{
                                                padding: '6px 8px',
                                                textAlign: 'right',
                                                fontWeight: 600,
                                                color: backup !== current ? 'var(--accent-text)' : 'var(--text)',
                                            }}
                                        >
                                            {backup}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>

                        <BackupSettingsChanges
                            changes={backupPreview.summary.settingsChanges}
                            ignoredProtected={backupPreview.summary.ignoredProtectedSettings}
                        />

                        <div
                            style={{
                                padding: '10px 12px',
                                background: 'color-mix(in srgb, var(--red) 10%, transparent)',
                                border: '1px solid color-mix(in srgb, var(--red) 30%, transparent)',
                                borderRadius: 8,
                                fontSize: '0.8rem',
                                color: 'var(--text-muted)',
                                marginBottom: 20,
                            }}
                        >
                            <AlertCircle
                                size={12}
                                style={{ display: 'inline', verticalAlign: 'middle', marginRight: 6 }}
                                aria-hidden="true"
                            />
                            {t('settings.backup_preview_warning')}
                        </div>

                        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                            <button className="btn btn-ghost" onClick={() => setBackupPreview(null)}>
                                {t('common.cancel')}
                            </button>
                            <button className="btn btn-danger" onClick={confirmImportBackup}>
                                {t('settings.action_confirm_import')}
                            </button>
                        </div>
                    </div>
                </Modal>
            )}
        </>
    );
}

export function BackupExportCard() {
    const { t } = useTranslation();
    const downloadBackup = useBackupDownload();

    return (
        <>
            {/* Backup export (non-destructive — safe for teachers) */}
            <div className="card">
                <h2 style={{ marginBottom: 16 }}>{t('settings.backup_restore')}</h2>
                <div style={{ display: 'flex', gap: 12 }}>
                    <button className="btn btn-secondary" onClick={() => void downloadBackup()}>
                        <Download size={16} aria-hidden="true" /> {t('settings.action_export_backup')}
                    </button>
                </div>
                <p className="text-muted text-sm" style={{ marginTop: 12 }}>
                    {t('settings.backup_help')}
                </p>
            </div>
        </>
    );
}

export function SampleDataCard() {
    const { t } = useTranslation();
    async function loadSampleData() {
        // On demand: the card only renders in dev builds, and the demo dataset (including the
        // proof-mark essay fixture) must not land in the production chunk.
        const { seedDemoData } = await import('../../utils/seedDemoData');
        seedDemoData();
        window.location.reload();
    }
    return (
        <div className="card" style={{ marginBottom: 24 }}>
            <h2 style={{ marginBottom: 16 }}>{t('settings.dev_sample_title')}</h2>
            <button className="btn btn-secondary" onClick={() => void loadSampleData()}>
                <Sparkles size={16} aria-hidden="true" /> {t('settings.dev_sample_load')}
            </button>
            <p className="text-muted text-sm" style={{ marginTop: 12 }}>
                {t('settings.dev_sample_desc')}
            </p>
        </div>
    );
}
