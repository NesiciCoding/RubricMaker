import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronUp, Loader, Plus, School, Trash2 } from 'lucide-react';
import type { School as SchoolType } from '../../types';
import type { DbUser } from '../../services/database/types';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { InlineSkeleton } from '../ui/Skeleton';
import { usePlatform } from '../../context/AppContext';
import { useConfirm } from '../../hooks/useConfirm';
import { useDbStatus } from '../../hooks/useDbStatus';
import { useToast } from '../../hooks/useToast';

// ─── Schools tab ──────────────────────────────────────────────────────────────

export default function SchoolsTab() {
    const { t } = useTranslation();
    const dbStatus = useDbStatus();
    const { confirm, dialogProps: confirmDialogProps } = useConfirm();
    const { fetchSchools, createSchool, updateSchool, deleteSchool, fetchSchoolMembers, removeSchoolMember } =
        usePlatform();
    const { showToast } = useToast();

    const [schools, setSchools] = useState<SchoolType[]>([]);
    const [loading, setLoading] = useState(true);
    const [expandedSchool, setExpandedSchool] = useState<string | null>(null);
    const [members, setMembers] = useState<Record<string, (DbUser & { joinedAt: string })[]>>({});
    const [newName, setNewName] = useState('');
    const [newRetention, setNewRetention] = useState(3);
    const [creating, setCreating] = useState(false);
    const [editRetention, setEditRetention] = useState<Record<string, number>>({});

    const load = useCallback(async () => {
        if (!dbStatus.isConnected) {
            setLoading(false);
            return;
        }
        setLoading(true);
        try {
            const list = await fetchSchools();
            setSchools(list);
        } catch (err) {
            console.error('[AdminPage] fetchSchools failed', err);
        } finally {
            setLoading(false);
        }
    }, [fetchSchools, dbStatus.isConnected]);

    useEffect(() => {
        load();
    }, [load]);

    async function handleCreate() {
        if (!newName.trim()) return;
        const retention = Math.round(newRetention);
        if (!Number.isFinite(retention) || retention < 1 || retention > 20) return;
        setCreating(true);
        const s = await createSchool(newName.trim(), retention);
        if (s) {
            setNewName('');
            setNewRetention(3);
            showToast(t('admin.school_created'), 'success');
            await load();
        } else {
            showToast(t('admin.school_create_failed'), 'error');
        }
        setCreating(false);
    }

    async function handleUpdateRetention(schoolId: string) {
        const years = editRetention[schoolId];
        if (!years || !Number.isFinite(years) || years < 1 || years > 20) return;
        const result = await updateSchool(schoolId, { retentionYears: Math.round(years) });
        showToast(
            result.success ? t('admin.retention_saved') : t('admin.retention_save_failed'),
            result.success ? 'success' : 'error'
        );
        await load();
    }

    async function handleDelete(schoolId: string) {
        const ok = await confirm({
            title: t('admin.btn_delete_confirm_title'),
            message: t('admin.btn_delete_confirm'),
        });
        if (!ok) return;
        const result = await deleteSchool(schoolId);
        showToast(
            result.success ? t('admin.school_deleted') : t('admin.school_delete_failed'),
            result.success ? 'success' : 'error'
        );
        await load();
    }

    async function handleExpand(schoolId: string) {
        if (expandedSchool === schoolId) {
            setExpandedSchool(null);
            return;
        }
        setExpandedSchool(schoolId);
        if (!members[schoolId]) {
            const m = await fetchSchoolMembers(schoolId);
            setMembers((prev) => ({ ...prev, [schoolId]: m }));
        }
    }

    async function handleRemoveMember(schoolId: string, member: DbUser) {
        const ok = await confirm({
            title: t('admin.remove_member_confirm_title'),
            message: t('admin.remove_member_confirm', { name: member.displayName ?? member.email ?? member.id }),
            confirmLabel: t('admin.btn_remove_member'),
            cancelLabel: t('common.cancel'),
            danger: true,
        });
        if (!ok) return;
        const result = await removeSchoolMember(schoolId, member.id);
        showToast(
            result.success ? t('admin.member_removed') : t('admin.member_remove_failed'),
            result.success ? 'success' : 'error'
        );
        const m = await fetchSchoolMembers(schoolId);
        setMembers((prev) => ({ ...prev, [schoolId]: m }));
    }

    if (!dbStatus.isConnected)
        return (
            <div style={{ padding: '24px 0', display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 480 }}>
                <p style={{ fontWeight: 600, color: 'var(--text)' }}>{t('admin.schools_offline_title')}</p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>{t('admin.schools_offline_body')}</p>
            </div>
        );

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Create form */}
            <div className="card" style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                <div style={{ flex: '1 1 200px' }}>
                    <label
                        style={{
                            fontSize: '0.8rem',
                            fontWeight: 600,
                            color: 'var(--text-muted)',
                            display: 'block',
                            marginBottom: 4,
                        }}
                    >
                        {t('admin.school_name_label')}
                    </label>
                    <input
                        className="input"
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                        placeholder={t('admin.school_name_placeholder')}
                    />
                </div>
                <div style={{ flex: '0 0 120px' }}>
                    <label
                        style={{
                            fontSize: '0.8rem',
                            fontWeight: 600,
                            color: 'var(--text-muted)',
                            display: 'block',
                            marginBottom: 4,
                        }}
                    >
                        {t('admin.retention_label')}
                    </label>
                    <input
                        className="input"
                        type="number"
                        min={1}
                        max={20}
                        value={newRetention}
                        onChange={(e) => setNewRetention(Number(e.target.value))}
                    />
                </div>
                <button
                    className="btn btn-primary btn-sm"
                    style={{ display: 'flex', alignItems: 'center', gap: 6 }}
                    onClick={handleCreate}
                    disabled={creating || !newName.trim()}
                >
                    {creating ? <Loader size={13} className="spin" /> : <Plus size={13} />}
                    {creating ? t('admin.btn_creating') : t('admin.btn_create_school')}
                </button>
            </div>

            {loading && <InlineSkeleton rows={3} label={t('admin.schools_loading')} />}
            {!loading && schools.length === 0 && (
                <p style={{ color: 'var(--text-muted)' }}>{t('admin.schools_empty')}</p>
            )}

            {schools.map((s) => (
                <div key={s.id} className="card" style={{ padding: 0, overflow: 'hidden' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px' }}>
                        <School size={16} style={{ color: 'var(--accent-text)', flexShrink: 0 }} />
                        <div style={{ flex: 1 }}>
                            <div style={{ fontWeight: 600, color: 'var(--text)', fontSize: '0.95rem' }}>{s.name}</div>
                            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: 2 }}>
                                ID: <code style={{ fontFamily: 'monospace' }}>{s.id}</code>
                            </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <input
                                className="input"
                                type="number"
                                min={1}
                                max={20}
                                style={{ width: 60, fontSize: '0.8rem', padding: '4px 8px' }}
                                defaultValue={s.retentionYears}
                                onChange={(e) =>
                                    setEditRetention((prev) => ({ ...prev, [s.id]: Number(e.target.value) }))
                                }
                                title={t('admin.retention_label')}
                            />
                            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                                {t('admin.retention_label').split(' ').pop()}
                            </span>
                            <button className="btn btn-secondary btn-sm" onClick={() => handleUpdateRetention(s.id)}>
                                {t('admin.btn_save')}
                            </button>
                            <button
                                className="btn btn-secondary btn-sm"
                                onClick={() => handleExpand(s.id)}
                                aria-label={
                                    expandedSchool === s.id
                                        ? t('admin.btn_collapse_members')
                                        : t('admin.btn_expand_members')
                                }
                            >
                                {expandedSchool === s.id ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                            </button>
                            <button
                                className="btn btn-secondary btn-sm"
                                onClick={() => handleDelete(s.id)}
                                aria-label={t('admin.btn_delete')}
                            >
                                <Trash2 size={13} style={{ color: '#dc2626' }} />
                            </button>
                        </div>
                    </div>

                    {expandedSchool === s.id && (
                        <div style={{ padding: '0 16px 16px', borderTop: '1px solid var(--border)' }}>
                            <p
                                style={{
                                    margin: '12px 0 8px',
                                    fontSize: '0.8rem',
                                    fontWeight: 600,
                                    color: 'var(--text-muted)',
                                }}
                            >
                                {t('admin.members_title', { school: s.name })}
                            </p>
                            {!members[s.id] && <InlineSkeleton rows={3} label={t('admin.members_loading')} />}
                            {members[s.id]?.length === 0 && (
                                <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                                    {t('admin.members_empty')}
                                </p>
                            )}
                            {members[s.id]?.map((m) => (
                                <div
                                    key={m.id}
                                    style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: 10,
                                        padding: '6px 0',
                                        borderBottom: '1px solid var(--border)',
                                    }}
                                >
                                    <span style={{ flex: 1, fontSize: '0.875rem', color: 'var(--text)' }}>
                                        {m.email ?? m.id}
                                    </span>
                                    <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                                        {t(`admin.role_${m.role}`)}
                                    </span>
                                    <button
                                        className="btn btn-secondary btn-sm"
                                        onClick={() => handleRemoveMember(s.id, m)}
                                    >
                                        {t('admin.btn_remove_member')}
                                    </button>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            ))}
            <ConfirmDialog {...confirmDialogProps} />
        </div>
    );
}
