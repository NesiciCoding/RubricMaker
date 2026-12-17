import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Search, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { useClasses, useStudents } from '../../context/AppContext';
import { useConfirm } from '../../hooks/useConfirm';
import { useToast } from '../../hooks/useToast';

// ─── Data tab (student anonymization) ────────────────────────────────────────

export default function DataTab() {
    const { t } = useTranslation();
    const { confirm, dialogProps: confirmDialogProps } = useConfirm();
    const { students, anonymizeStudent, deleteStudent } = useStudents();
    const { classes } = useClasses();
    const { showToast } = useToast();

    const [search, setSearch] = useState('');
    const [classFilter, setClassFilter] = useState('');

    const q = search.trim().toLowerCase();
    const filtered = students.filter(
        (s) =>
            (!classFilter || s.classId === classFilter) &&
            (!q || s.name.toLowerCase().includes(q) || (s.email ?? '').toLowerCase().includes(q))
    );

    async function handleAnonymize(id: string) {
        const ok = await confirm({
            title: t('admin.anonymize_confirm_title'),
            message: t('admin.anonymize_confirm'),
        });
        if (!ok) return;
        anonymizeStudent(id);
        showToast(t('admin.anonymize_done'), 'success');
    }

    async function handleDelete(id: string) {
        const ok = await confirm({
            title: t('admin.delete_student_confirm_title'),
            message: t('admin.delete_student_confirm'),
        });
        if (!ok) return;
        deleteStudent(id);
        showToast(t('admin.delete_student_done'), 'success');
    }

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ position: 'relative', maxWidth: 360 }}>
                <Search
                    size={14}
                    style={{
                        position: 'absolute',
                        left: 10,
                        top: '50%',
                        transform: 'translateY(-50%)',
                        color: 'var(--text-muted)',
                        pointerEvents: 'none',
                    }}
                />
                <input
                    className="input"
                    style={{ paddingLeft: 32, width: '100%', boxSizing: 'border-box' }}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={t('admin.data_search_placeholder')}
                    aria-label={t('admin.data_search_placeholder')}
                />
            </div>
            <select
                className="input"
                style={{ maxWidth: 360 }}
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                aria-label={t('admin.data_class_filter')}
            >
                <option value="">{t('admin.data_all_classes')}</option>
                {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                        {c.name}
                    </option>
                ))}
            </select>

            {filtered.length === 0 && (
                <p style={{ color: 'var(--text-muted)' }}>
                    {students.length === 0 ? t('admin.data_empty') : t('admin.data_no_results')}
                </p>
            )}

            {filtered.map((s) => (
                <div
                    key={s.id}
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                        padding: '10px 0',
                        borderBottom: '1px solid var(--border)',
                    }}
                >
                    <div style={{ flex: 1 }}>
                        <span style={{ fontWeight: 500, color: 'var(--text)', fontSize: '0.875rem' }}>{s.name}</span>
                        {s.email && (
                            <span style={{ marginLeft: 8, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                {s.email}
                            </span>
                        )}
                    </div>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        {s.anonymizedAt ? (
                            <span
                                style={{
                                    fontSize: '0.75rem',
                                    color: '#64748b',
                                    background: 'var(--bg-panel)',
                                    border: '1px solid var(--border)',
                                    borderRadius: 4,
                                    padding: '2px 8px',
                                }}
                            >
                                {t('admin.anonymized_badge')}
                            </span>
                        ) : (
                            <button
                                className="btn btn-secondary btn-sm"
                                style={{ color: '#dc2626' }}
                                onClick={() => handleAnonymize(s.id)}
                            >
                                {t('admin.anonymize_btn')}
                            </button>
                        )}
                        <button
                            className="btn btn-secondary btn-sm"
                            style={{ color: '#dc2626' }}
                            onClick={() => handleDelete(s.id)}
                            aria-label={t('admin.delete_student_btn')}
                        >
                            <Trash2 size={13} />
                        </button>
                    </div>
                </div>
            ))}
            <ConfirmDialog {...confirmDialogProps} />
        </div>
    );
}
