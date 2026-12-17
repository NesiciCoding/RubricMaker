import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Key, Loader, Save } from 'lucide-react';
import type { DbUser } from '../../services/database/types';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { TableSkeleton } from '../ui/Skeleton';
import { usePlatform } from '../../context/AppContext';
import { useConfirm } from '../../hooks/useConfirm';
import { useDbStatus } from '../../hooks/useDbStatus';
import { useToast } from '../../hooks/useToast';
import { isLastAdminError } from '../../utils/roleChangeError';
import { storageSync } from '../../services/database';

// ─── Users tab ───────────────────────────────────────────────────────────────

// Mirrors the 8 to 72 byte rule in admin_set_user_password (migration 108); bcrypt ignores bytes past 72.
function isValidPassword(password: string): boolean {
    return password.length >= 8 && new TextEncoder().encode(password).length <= 72;
}

export default function UsersTab() {
    const { t } = useTranslation();
    const { fetchAllUsers, updateUserRole, getCurrentDatabaseUserId } = usePlatform();
    const { confirm, dialogProps: confirmDialogProps } = useConfirm();

    const { showToast } = useToast();
    const dbStatus = useDbStatus();
    const [users, setUsers] = useState<DbUser[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState<string | null>(null);
    const [currentUserId] = useState<string | null>(() => getCurrentDatabaseUserId());
    const [pwUserId, setPwUserId] = useState<string | null>(null);
    const [pw, setPw] = useState('');
    const [pwConfirmEmail, setPwConfirmEmail] = useState(true);
    const [pwBusy, setPwBusy] = useState(false);

    useEffect(() => {
        if (!dbStatus.isConnected) {
            setLoading(false);
            return;
        }
        setLoading(true);
        let cancelled = false;
        (async () => {
            try {
                const u = await fetchAllUsers();
                if (!cancelled) setUsers(u);
            } catch (err) {
                console.error('[AdminPage] fetchAllUsers failed', err);
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [fetchAllUsers, dbStatus.isConnected]);

    async function handleRoleChange(user: DbUser, newRole: 'admin' | 'teacher' | 'student') {
        const ok = await confirm({
            title: t('admin.role_change_confirm_title'),
            message: t('admin.role_change_confirm', {
                name: user.displayName ?? user.email ?? '—',
                role: t(`admin.role_${newRole}`),
            }),
        });
        if (!ok) return;
        setSaving(user.id);
        const result = await updateUserRole(user.id, newRole);
        if (result.success) {
            setUsers((prev) => prev.map((u) => (u.id === user.id ? { ...u, role: newRole } : u)));
            showToast(
                t('admin.role_change_done', {
                    name: user.displayName ?? user.email ?? '—',
                    role: t(`admin.role_${newRole}`),
                }),
                'success'
            );
        } else if (isLastAdminError(result.error)) {
            showToast(t('admin.role_last_admin'), 'error');
        } else {
            showToast(result.error ?? t('common.unknown_error'), 'error');
        }
        setSaving(null);
    }

    function openPasswordForm(userId: string) {
        setPwUserId(pwUserId === userId ? null : userId);
        setPw('');
        setPwConfirmEmail(true);
    }

    async function handleSetPassword(user: DbUser) {
        if (!user.email) return;
        setPwBusy(true);
        const result = await storageSync.adapter.adminSetUserPassword(user.email, pw, pwConfirmEmail);
        setPwBusy(false);
        if (result.success) {
            showToast(t('admin.set_password_done', { name: user.displayName ?? user.email }), 'success');
            setPwUserId(null);
            setPw('');
        } else {
            showToast(t('admin.set_password_failed', { error: result.error ?? t('common.unknown_error') }), 'error');
        }
    }

    if (!dbStatus.isConnected)
        return (
            <div style={{ padding: '24px 0', display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 480 }}>
                <p style={{ fontWeight: 600, color: 'var(--text)' }}>{t('admin.users_offline_title')}</p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>{t('admin.users_offline_body')}</p>
            </div>
        );
    if (loading) return <TableSkeleton rows={6} label={t('admin.users_loading')} />;
    if (users.length === 0) return <p style={{ color: 'var(--text-muted)' }}>{t('admin.users_empty')}</p>;

    return (
        <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                    <tr style={{ borderBottom: '1px solid var(--border)' }}>
                        {['col_email', 'col_name', 'col_role', 'col_actions'].map((k) => (
                            <th
                                key={k}
                                style={{
                                    padding: '8px 12px',
                                    textAlign: 'left',
                                    fontSize: '0.8rem',
                                    fontWeight: 600,
                                    color: 'var(--text-muted)',
                                    textTransform: 'uppercase',
                                    letterSpacing: '0.04em',
                                }}
                            >
                                {t(`admin.${k}`)}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {users.map((u) => (
                        <React.Fragment key={u.id}>
                            <tr style={{ borderBottom: '1px solid var(--border)' }}>
                                <td style={{ padding: '10px 12px', fontSize: '0.875rem', color: 'var(--text)' }}>
                                    {u.email ?? '—'}
                                </td>
                                <td style={{ padding: '10px 12px', fontSize: '0.875rem', color: 'var(--text)' }}>
                                    {u.displayName ?? '—'}
                                </td>
                                <td style={{ padding: '10px 12px' }}>
                                    {saving === u.id ? (
                                        <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                            {t('admin.role_saving')}
                                        </span>
                                    ) : (
                                        <select
                                            className="input"
                                            style={{ fontSize: '0.8rem', padding: '4px 8px' }}
                                            value={u.role}
                                            disabled={u.id === currentUserId}
                                            onChange={(e) =>
                                                handleRoleChange(u, e.target.value as 'admin' | 'teacher' | 'student')
                                            }
                                        >
                                            <option value="admin">{t('admin.role_admin')}</option>
                                            <option value="teacher">{t('admin.role_teacher')}</option>
                                            <option value="student">{t('admin.role_student')}</option>
                                        </select>
                                    )}
                                </td>
                                <td style={{ padding: '10px 12px' }}>
                                    <button
                                        className="btn btn-secondary btn-sm"
                                        disabled={!u.email}
                                        aria-expanded={pwUserId === u.id}
                                        onClick={() => openPasswordForm(u.id)}
                                    >
                                        <Key size={14} aria-hidden="true" /> {t('admin.set_password')}
                                    </button>
                                </td>
                            </tr>
                            {pwUserId === u.id && (
                                <tr style={{ borderBottom: '1px solid var(--border)' }}>
                                    <td colSpan={4} style={{ padding: '12px' }}>
                                        <form
                                            onSubmit={(e) => {
                                                e.preventDefault();
                                                void handleSetPassword(u);
                                            }}
                                            style={{ display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 480 }}
                                        >
                                            <p style={{ margin: 0, fontWeight: 600, color: 'var(--text)' }}>
                                                {t('admin.set_password_title', { name: u.displayName ?? u.email })}
                                            </p>
                                            <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                                {t('admin.set_password_hint')}
                                            </p>
                                            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                                                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                                    {t('admin.set_password_label')}
                                                </span>
                                                <input
                                                    className="input"
                                                    type="password"
                                                    autoComplete="new-password"
                                                    value={pw}
                                                    onChange={(e) => setPw(e.target.value)}
                                                />
                                            </label>
                                            <label
                                                style={{
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    gap: 8,
                                                    fontSize: '0.875rem',
                                                }}
                                            >
                                                <input
                                                    type="checkbox"
                                                    checked={pwConfirmEmail}
                                                    onChange={(e) => setPwConfirmEmail(e.target.checked)}
                                                />
                                                {t('admin.set_password_confirm_email')}
                                            </label>
                                            <div style={{ display: 'flex', gap: 8 }}>
                                                <button
                                                    type="submit"
                                                    className="btn btn-primary btn-sm"
                                                    disabled={pwBusy || !isValidPassword(pw)}
                                                >
                                                    {pwBusy ? (
                                                        <Loader size={14} aria-hidden="true" />
                                                    ) : (
                                                        <Save size={14} aria-hidden="true" />
                                                    )}{' '}
                                                    {t('admin.set_password')}
                                                </button>
                                                <button
                                                    type="button"
                                                    className="btn btn-ghost btn-sm"
                                                    onClick={() => setPwUserId(null)}
                                                >
                                                    {t('common.cancel')}
                                                </button>
                                            </div>
                                        </form>
                                    </td>
                                </tr>
                            )}
                        </React.Fragment>
                    ))}
                </tbody>
            </table>
            <ConfirmDialog {...confirmDialogProps} />
        </div>
    );
}
