import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RotateCcw, Trash2, UserMinus } from 'lucide-react';
import type { EssayAssignment } from '../../types';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { useAssessment, useAuthoring, useClasses, useEssays, useGrading, useStudents } from '../../context/AppContext';
import { useConfirm } from '../../hooks/useConfirm';
import { useToast } from '../../hooks/useToast';
import { formatDate } from '../../utils/dateFormat';

// ─── Archive tab ─────────────────────────────────────────────────────────────

export default function ArchiveTab() {
    const { t } = useTranslation();
    const { confirm, dialogProps: confirmDialogProps } = useConfirm();
    const { archivedStudents, restoreStudent, anonymizeStudent, eraseStudent, students } = useStudents();
    const { showToast } = useToast();
    const [erasingId, setErasingId] = useState<string | null>(null);
    const { classes } = useClasses();
    const { deletedStudentRubrics, restoreStudentRubric } = useGrading();

    const { rubrics, archivedRubrics, restoreRubric } = useAuthoring();
    const { archivedTests, restoreTest } = useAssessment();
    const { archivedEssayAssignments, restoreEssayGroup } = useEssays();

    // Essay rows are one per assigned student; the archive lists and restores the whole group at once.
    const archivedEssayGroups = new Map<string, EssayAssignment>();
    for (const a of archivedEssayAssignments) {
        if (!archivedEssayGroups.has(a.teacherKey)) archivedEssayGroups.set(a.teacherKey, a);
    }
    const hasArchivedMaterials = archivedRubrics.length > 0 || archivedTests.length > 0 || archivedEssayGroups.size > 0;

    const classMap = new Map(classes.map((c) => [c.id, c.name]));
    const studentMap = new Map([...students, ...archivedStudents].map((s) => [s.id, s.name]));
    const rubricMap = new Map(rubrics.map((r) => [r.id, r.name]));

    async function handleAnonymize(id: string) {
        const ok = await confirm({
            title: t('admin.anonymize_confirm_title'),
            message: t('admin.anonymize_confirm'),
        });
        if (!ok) return;
        anonymizeStudent(id);
    }

    async function handleErase(id: string, name: string) {
        const ok = await confirm({
            title: t('admin.erase_confirm_title'),
            message: t('admin.erase_confirm', { name }),
            confirmLabel: t('admin.erase_btn'),
        });
        if (!ok) return;
        setErasingId(id);
        try {
            const result = await eraseStudent(id);
            if (!result.success) {
                showToast(
                    result.error === 'offline'
                        ? t('admin.erase_offline')
                        : t('admin.erase_failed', { error: result.error ?? t('common.unknown_error') }),
                    'error'
                );
            } else if (result.leftoverFiles > 0 || result.deviceFilesLeft > 0) {
                if (result.leftoverFiles > 0)
                    showToast(t('admin.erase_partial', { n: result.leftoverFiles }), 'warning');
                if (result.deviceFilesLeft > 0)
                    showToast(t('admin.erase_device_partial', { n: result.deviceFilesLeft }), 'warning');
            } else {
                showToast(t('admin.erase_success'), 'success');
            }
        } finally {
            setErasingId(null);
        }
    }

    if (archivedStudents.length === 0 && deletedStudentRubrics.length === 0 && !hasArchivedMaterials) {
        return (
            <div style={{ textAlign: 'center', padding: '40px 0', color: 'var(--text-muted)' }}>
                {t('admin.archive_empty')}
            </div>
        );
    }

    return (
        <div>
            {hasArchivedMaterials && (
                <div style={{ marginBottom: 32 }}>
                    <h3 style={{ fontSize: '1rem', marginBottom: 4 }}>{t('admin.archived_materials_title')}</h3>
                    <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)', marginBottom: 16 }}>
                        {t('admin.archived_materials_desc')}
                    </p>
                    <table className="data-table">
                        <thead>
                            <tr>
                                <th>{t('admin.audit_col_time')}</th>
                                <th>{t('admin.col_name')}</th>
                                <th>{t('admin.archived_col_kind')}</th>
                                <th className="sr-only">{t('common.actions')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {archivedRubrics.map((r) => (
                                <tr key={`rubric-${r.id}`}>
                                    <td
                                        style={{
                                            color: 'var(--text-muted)',
                                            fontSize: '0.8rem',
                                            whiteSpace: 'nowrap',
                                        }}
                                    >
                                        {r.archivedAt ? formatDate(r.archivedAt) : '—'}
                                    </td>
                                    <td>{r.name}</td>
                                    <td style={{ color: 'var(--text-muted)' }}>{t('admin.archived_kind_rubric')}</td>
                                    <td style={{ display: 'flex', justifyContent: 'flex-end' }}>
                                        <button
                                            className="btn btn-ghost btn-sm"
                                            onClick={() => restoreRubric(r.id)}
                                            title={t('admin.btn_restore')}
                                        >
                                            <RotateCcw size={14} /> {t('admin.btn_restore')}
                                        </button>
                                    </td>
                                </tr>
                            ))}
                            {archivedTests.map((test) => (
                                <tr key={`test-${test.id}`}>
                                    <td
                                        style={{
                                            color: 'var(--text-muted)',
                                            fontSize: '0.8rem',
                                            whiteSpace: 'nowrap',
                                        }}
                                    >
                                        {test.archivedAt ? formatDate(test.archivedAt) : '—'}
                                    </td>
                                    <td>{test.name}</td>
                                    <td style={{ color: 'var(--text-muted)' }}>{t('admin.archived_kind_test')}</td>
                                    <td style={{ display: 'flex', justifyContent: 'flex-end' }}>
                                        <button
                                            className="btn btn-ghost btn-sm"
                                            onClick={() => restoreTest(test.id)}
                                            title={t('admin.btn_restore')}
                                        >
                                            <RotateCcw size={14} /> {t('admin.btn_restore')}
                                        </button>
                                    </td>
                                </tr>
                            ))}
                            {[...archivedEssayGroups.values()].map((group) => (
                                <tr key={`essay-${group.teacherKey}`}>
                                    <td
                                        style={{
                                            color: 'var(--text-muted)',
                                            fontSize: '0.8rem',
                                            whiteSpace: 'nowrap',
                                        }}
                                    >
                                        {group.archivedAt ? formatDate(group.archivedAt) : '—'}
                                    </td>
                                    <td>{group.title}</td>
                                    <td style={{ color: 'var(--text-muted)' }}>{t('admin.archived_kind_essay')}</td>
                                    <td style={{ display: 'flex', justifyContent: 'flex-end' }}>
                                        <button
                                            className="btn btn-ghost btn-sm"
                                            onClick={() => restoreEssayGroup(group.teacherKey)}
                                            title={t('admin.btn_restore')}
                                        >
                                            <RotateCcw size={14} /> {t('admin.btn_restore')}
                                        </button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
            {deletedStudentRubrics.length > 0 && (
                <div style={{ marginBottom: 32 }}>
                    <h3 style={{ fontSize: '1rem', marginBottom: 4 }}>{t('admin.deleted_grades_title')}</h3>
                    <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)', marginBottom: 16 }}>
                        {t('admin.deleted_grades_desc')}
                    </p>
                    <table className="data-table">
                        <thead>
                            <tr>
                                <th>{t('admin.audit_col_time')}</th>
                                <th>{t('admin.col_name')}</th>
                                <th>{t('admin.deleted_grades_col_rubric')}</th>
                                <th className="sr-only">{t('common.actions')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {deletedStudentRubrics.map((sr) => (
                                <tr key={sr.id}>
                                    <td
                                        style={{ color: 'var(--text-muted)', fontSize: '0.8rem', whiteSpace: 'nowrap' }}
                                    >
                                        {sr.deletedAt ? formatDate(sr.deletedAt) : '—'}
                                    </td>
                                    <td>{studentMap.get(sr.studentId) ?? '—'}</td>
                                    <td style={{ color: 'var(--text-muted)' }}>{rubricMap.get(sr.rubricId) ?? '—'}</td>
                                    <td style={{ display: 'flex', justifyContent: 'flex-end' }}>
                                        <button
                                            className="btn btn-ghost btn-sm"
                                            onClick={() => restoreStudentRubric(sr.id)}
                                            title={t('admin.btn_restore')}
                                        >
                                            <RotateCcw size={14} /> {t('admin.btn_restore')}
                                        </button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
            {archivedStudents.length > 0 && (
                <>
                    <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)', marginBottom: 16 }}>
                        {t('admin.archive_desc')}
                    </p>
                    <table className="data-table">
                        <thead>
                            <tr>
                                <th>{t('admin.audit_col_time')}</th>
                                <th>{t('admin.col_name')}</th>
                                <th>{t('admin.col_class')}</th>
                                <th className="sr-only">{t('common.actions')}</th>
                            </tr>
                        </thead>
                        <tbody>
                            {archivedStudents.map((s) => (
                                <tr key={s.id}>
                                    <td
                                        style={{ color: 'var(--text-muted)', fontSize: '0.8rem', whiteSpace: 'nowrap' }}
                                    >
                                        {s.archivedAt ? formatDate(s.archivedAt) : '—'}
                                    </td>
                                    <td>
                                        <span style={{ fontWeight: 500 }}>{s.name}</span>
                                        {s.anonymizedAt && (
                                            <span
                                                style={{
                                                    marginLeft: 6,
                                                    fontSize: '0.75rem',
                                                    color: 'var(--text-muted)',
                                                }}
                                            >
                                                ({t('admin.anonymized_badge')})
                                            </span>
                                        )}
                                    </td>
                                    <td style={{ color: 'var(--text-muted)' }}>{classMap.get(s.classId) ?? '—'}</td>
                                    <td
                                        style={{
                                            display: 'flex',
                                            gap: 6,
                                            justifyContent: 'flex-end',
                                            flexWrap: 'wrap',
                                        }}
                                    >
                                        {!s.anonymizedAt && (
                                            <>
                                                <button
                                                    className="btn btn-ghost btn-sm"
                                                    onClick={() => restoreStudent(s.id)}
                                                    title={t('admin.btn_restore')}
                                                >
                                                    <RotateCcw size={14} /> {t('admin.btn_restore')}
                                                </button>
                                                <button
                                                    className="btn btn-ghost btn-sm"
                                                    style={{ color: 'var(--red, #ef4444)' }}
                                                    onClick={() => handleAnonymize(s.id)}
                                                    title={t('admin.anonymize_btn')}
                                                >
                                                    <UserMinus size={14} /> {t('admin.anonymize_btn')}
                                                </button>
                                            </>
                                        )}
                                        <button
                                            className="btn btn-ghost btn-sm"
                                            style={{ color: 'var(--red, #ef4444)' }}
                                            disabled={erasingId !== null}
                                            onClick={() => handleErase(s.id, s.name)}
                                            title={t('admin.erase_btn')}
                                        >
                                            <Trash2 size={14} />{' '}
                                            {erasingId === s.id ? t('admin.erase_in_progress') : t('admin.erase_btn')}
                                        </button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </>
            )}
            <ConfirmDialog {...confirmDialogProps} />
        </div>
    );
}
