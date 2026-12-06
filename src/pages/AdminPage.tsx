import React, { useState, useEffect, useCallback } from 'react';
import PageTour from '../components/Tour/PageTour';
import { usePageTourState } from '../hooks/usePageTourState';
import Papa from 'papaparse';
import { CSV_UNPARSE_OPTIONS } from '../utils/csvOptions';
import { downloadCsv } from '../utils/csvDownload';
import { isLastAdminError } from '../utils/roleChangeError';
import { useTranslation, Trans } from 'react-i18next';
import {
    Users,
    School,
    Database,
    Clock,
    Loader,
    Plus,
    Trash2,
    ChevronDown,
    ChevronUp,
    Key,
    Save,
    Upload,
    Download,
    Wifi,
    WifiOff,
    Check,
    Copy,
    Share2,
    User,
    RefreshCw,
    LogIn,
    LogOut,
    ExternalLink,
    AlertCircle,
    AlertTriangle,
    UserMinus,
    Plug,
    Search,
    ScrollText,
    Filter,
    Archive,
    RotateCcw,
} from 'lucide-react';
import Topbar from '../components/Layout/Topbar';
import HelpPopover from '../components/ui/HelpPopover';
import {
    useAssessment,
    useAuthoring,
    useClasses,
    useEssays,
    useGrading,
    usePlatform,
    useSettings,
    useStudents,
} from '../context/AppContext';
import { useToast } from '../hooks/useToast';
import { useDbStatus } from '../hooks/useDbStatus';
import { loadSupabaseConfig, storageSync } from '../services/database';
import { auditActorLabel, formatAuditDetails } from '../utils/auditFormat';
import LoginButtons from '../components/auth/LoginButtons';
import { useConfirm } from '../hooks/useConfirm';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { InlineSkeleton, TableSkeleton } from '../components/ui/Skeleton';
import type { DbUser } from '../services/database/types';
import type {
    School as SchoolType,
    RubricShare,
    ClassMember,
    AuditCategory,
    AuditRow,
    EssayAssignment,
} from '../types';

type Tab = 'users' | 'schools' | 'database' | 'integrations' | 'data' | 'retention' | 'audit' | 'archive';

// ─── Users tab ───────────────────────────────────────────────────────────────

// Mirrors the 8 to 72 byte rule in admin_set_user_password (migration 108); bcrypt ignores bytes past 72.
function isValidPassword(password: string): boolean {
    return password.length >= 8 && new TextEncoder().encode(password).length <= 72;
}

export function UsersTab() {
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

// ─── Schools tab ──────────────────────────────────────────────────────────────

export function SchoolsTab() {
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

// ─── Database tab ─────────────────────────────────────────────────────────────

function DatabaseTab() {
    const { t } = useTranslation();
    const { classes } = useClasses();

    const { rubrics } = useAuthoring();
    const {
        connectDatabase,
        connectForOAuth,
        signOutFromDatabase,
        pushAllToDatabase,
        pullFromDatabase,
        updateMyProfile,
        fetchAllUsers,
    } = usePlatform();

    const { showToast } = useToast();
    // Named apart from window.confirm, which the pull button below still uses.
    const { confirm: confirmDialog, dialogProps: confirmDialogProps } = useConfirm();
    const dbStatus = useDbStatus();

    const existingConfig = loadSupabaseConfig();
    const [dbUrl, setDbUrl] = useState(
        existingConfig?.supabaseUrl ?? (import.meta.env.VITE_SUPABASE_URL as string) ?? ''
    );
    const [dbKey, setDbKey] = useState(
        existingConfig?.supabaseAnonKey ?? (import.meta.env.VITE_SUPABASE_ANON_KEY as string) ?? ''
    );
    const [dbConnecting, setDbConnecting] = useState(false);
    const [supabaseReady, setSupabaseReady] = useState(!!existingConfig);
    const [showAdvancedConnect, setShowAdvancedConnect] = useState(!existingConfig);

    const [dbSyncing, setDbSyncing] = useState(false);
    const [displayNameInput, setDisplayNameInput] = useState(dbStatus.currentUser?.displayName ?? '');
    const [savingDisplayName, setSavingDisplayName] = useState(false);
    const [dbEmail, setDbEmail] = useState('');
    const [dbOtp, setDbOtp] = useState('');
    const [otpSent, setOtpSent] = useState(false);
    const [userIdCopied, setUserIdCopied] = useState(false);

    // Rubric sharing
    const [shareRubricId, setShareRubricId] = useState('');
    const [shareTargetUser, setShareTargetUser] = useState('');
    const [shareMode, setShareMode] = useState<'read' | 'edit'>('read');
    const [rubricShares, setRubricShares] = useState<RubricShare[]>([]);
    const [loadingRubricShares, setLoadingRubricShares] = useState(false);
    const [allDbUsers, setAllDbUsers] = useState<DbUser[]>([]);

    // Class sharing
    const [shareClassId, setShareClassId] = useState('');
    const [shareClassTargetUser, setShareClassTargetUser] = useState('');
    const [shareClassRole, setShareClassRole] = useState<'viewer' | 'editor'>('viewer');
    const [classMembers, setClassMembers] = useState<ClassMember[]>([]);
    const [loadingClassMembers, setLoadingClassMembers] = useState(false);

    useEffect(() => {
        let cancelled = false;
        if (!shareRubricId || !dbStatus.isConnected) {
            setRubricShares([]);
            return;
        }
        setLoadingRubricShares(true);
        storageSync.adapter
            .fetchRubricShares(shareRubricId)
            .then((shares) => {
                if (!cancelled) setRubricShares(shares);
            })
            .catch((err) => console.error('Failed to fetch rubric shares:', err))
            .finally(() => {
                if (!cancelled) setLoadingRubricShares(false);
            });
        return () => {
            cancelled = true;
        };
    }, [shareRubricId, dbStatus.isConnected]);

    useEffect(() => {
        let cancelled = false;
        if (!shareClassId || !dbStatus.isConnected) {
            setClassMembers([]);
            return;
        }
        setLoadingClassMembers(true);
        storageSync.adapter
            .fetchClassMembers(shareClassId)
            .then((members) => {
                if (!cancelled) setClassMembers(members);
            })
            .catch((err) => console.error('Failed to fetch class members:', err))
            .finally(() => {
                if (!cancelled) setLoadingClassMembers(false);
            });
        return () => {
            cancelled = true;
        };
    }, [shareClassId, dbStatus.isConnected]);

    useEffect(() => {
        if (!dbStatus.isConnected) return;
        fetchAllUsers()
            .then((users) => setAllDbUsers(users))
            .catch((err) => console.error('Failed to fetch users for sharing:', err));
    }, [dbStatus.isConnected, fetchAllUsers]);

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24, maxWidth: 720 }}>
            {/* ── Connection status ── */}
            <div className="card" style={{ borderLeft: '4px solid var(--accent)' }}>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 16 }}>
                    <Database size={20} style={{ color: 'var(--accent-text)' }} aria-hidden="true" />
                    <h3 style={{ margin: 0 }}>{t('admin.db_title')}</h3>
                    <HelpPopover title={t('help.lww_title')}>{t('help.lww_body')}</HelpPopover>
                    <span
                        style={{
                            marginLeft: 'auto',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                            fontSize: '0.8rem',
                        }}
                    >
                        {dbStatus.isConnected ? (
                            <>
                                <Wifi size={14} style={{ color: 'var(--green-text)' }} aria-hidden="true" />
                                <span style={{ color: 'var(--green-text)' }}>{t('admin.connected')}</span>
                            </>
                        ) : (
                            <>
                                <WifiOff size={14} style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
                                <span style={{ color: 'var(--text-muted)' }}>{t('admin.not_connected')}</span>
                            </>
                        )}
                    </span>
                </div>

                {dbStatus.isConnected ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                        {/* Sync info */}
                        <div
                            style={{
                                background: 'var(--bg-elevated)',
                                borderRadius: 8,
                                padding: '12px 16px',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 8,
                            }}
                        >
                            <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                                {dbStatus.lastSyncAt
                                    ? t('admin.last_synced', { date: new Date(dbStatus.lastSyncAt).toLocaleString() })
                                    : t('admin.not_synced')}
                            </div>
                            {dbStatus.userId && (
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.8rem' }}>
                                    <span style={{ color: 'var(--text-muted)' }}>{t('admin.your_user_id')}</span>
                                    <code
                                        style={{
                                            background: 'var(--bg)',
                                            padding: '2px 6px',
                                            borderRadius: 4,
                                            fontSize: '0.75rem',
                                            maxWidth: 200,
                                            overflow: 'hidden',
                                            textOverflow: 'ellipsis',
                                            whiteSpace: 'nowrap',
                                        }}
                                    >
                                        {dbStatus.userId}
                                    </code>
                                    <button
                                        className="btn btn-ghost btn-icon btn-sm"
                                        title={t('tooltips.copy_user_id')}
                                        aria-label={t('tooltips.copy_user_id')}
                                        onClick={() => {
                                            navigator.clipboard.writeText(dbStatus.userId!);
                                            setUserIdCopied(true);
                                            setTimeout(() => setUserIdCopied(false), 2000);
                                        }}
                                    >
                                        {userIdCopied ? (
                                            <Check size={12} aria-hidden="true" />
                                        ) : (
                                            <Copy size={12} aria-hidden="true" />
                                        )}
                                    </button>
                                </div>
                            )}
                        </div>

                        {/* Display name */}
                        <div style={{ background: 'var(--bg-elevated)', borderRadius: 8, padding: '12px 16px' }}>
                            <div style={{ fontSize: '0.85rem', fontWeight: 600, marginBottom: 8 }}>
                                {t('admin.display_name')}
                            </div>
                            <div style={{ display: 'flex', gap: 8 }}>
                                <input
                                    type="text"
                                    value={displayNameInput}
                                    onChange={(e) => setDisplayNameInput(e.target.value)}
                                    placeholder={t('tooltips.admin_name_placeholder')}
                                    style={{ flex: 1 }}
                                />
                                <button
                                    className="btn btn-secondary btn-sm"
                                    disabled={savingDisplayName}
                                    onClick={async () => {
                                        setSavingDisplayName(true);
                                        const result = await updateMyProfile({
                                            displayName: displayNameInput.trim() || undefined,
                                        });
                                        setSavingDisplayName(false);
                                        showToast(
                                            result.success
                                                ? t('admin.display_name_saved')
                                                : t('admin.error_generic', { error: result.error }),
                                            result.success ? 'success' : 'error'
                                        );
                                    }}
                                >
                                    <Save size={13} aria-hidden="true" />{' '}
                                    {savingDisplayName ? t('admin.saving') : t('common.save')}
                                </button>
                            </div>
                        </div>

                        {/* Sign in with email (for sharing) */}
                        {!dbStatus.currentUser?.email && (
                            <div style={{ background: 'var(--bg-elevated)', borderRadius: 8, padding: '12px 16px' }}>
                                <div style={{ fontSize: '0.85rem', fontWeight: 600, marginBottom: 8 }}>
                                    {t('admin.signin_email_title')}
                                </div>
                                {!otpSent ? (
                                    <div style={{ display: 'flex', gap: 8 }}>
                                        <input
                                            type="email"
                                            placeholder="your@email.com"
                                            value={dbEmail}
                                            onChange={(e) => setDbEmail(e.target.value)}
                                            style={{ flex: 1 }}
                                        />
                                        <button
                                            className="btn btn-secondary btn-sm"
                                            onClick={async () => {
                                                const { error } = await storageSync.adapter.signInWithEmail(dbEmail);
                                                if (error) showToast(error, 'error');
                                                else {
                                                    setOtpSent(true);
                                                    showToast(t('admin.check_email'), 'success');
                                                }
                                            }}
                                        >
                                            <LogIn size={14} aria-hidden="true" /> {t('admin.send_code')}
                                        </button>
                                    </div>
                                ) : (
                                    <div style={{ display: 'flex', gap: 8 }}>
                                        <input
                                            type="text"
                                            inputMode="numeric"
                                            autoComplete="one-time-code"
                                            placeholder={t('admin.otp_code_placeholder')}
                                            value={dbOtp}
                                            onChange={(e) => setDbOtp(e.target.value.replace(/\D/g, ''))}
                                            maxLength={8}
                                            style={{ flex: 1 }}
                                        />
                                        <button
                                            className="btn btn-primary btn-sm"
                                            disabled={dbOtp.trim().length < 8}
                                            onClick={async () => {
                                                const { error } = await storageSync.adapter.verifyOtp(
                                                    dbEmail.trim(),
                                                    dbOtp.trim()
                                                );
                                                if (error) showToast(error, 'error');
                                                else {
                                                    setOtpSent(false);
                                                    setDbOtp('');
                                                    showToast(t('admin.signed_in'), 'success');
                                                }
                                            }}
                                        >
                                            <Check size={14} aria-hidden="true" /> {t('admin.verify')}
                                        </button>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Push / Pull / Sign out */}
                        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                            <button
                                className="btn btn-secondary"
                                disabled={dbSyncing}
                                onClick={async () => {
                                    setDbSyncing(true);
                                    try {
                                        const result = await pushAllToDatabase();
                                        showToast(
                                            result.success
                                                ? t('admin.pushed_ok')
                                                : t('admin.push_failed', { error: result.error }),
                                            result.success ? 'success' : 'error'
                                        );
                                    } catch (err) {
                                        console.error('Push to database failed:', err);
                                        showToast(t('admin.push_failed_unexpected'), 'error');
                                    } finally {
                                        setDbSyncing(false);
                                    }
                                }}
                            >
                                <Upload size={15} aria-hidden="true" />{' '}
                                {dbSyncing ? t('admin.pushing') : t('admin.push_local')}
                            </button>
                            <button
                                className="btn btn-secondary"
                                disabled={dbSyncing}
                                onClick={async () => {
                                    if (!confirm(t('admin.pull_confirm'))) return;
                                    setDbSyncing(true);
                                    try {
                                        await pullFromDatabase();
                                    } finally {
                                        setDbSyncing(false);
                                    }
                                }}
                            >
                                <Download size={15} aria-hidden="true" /> {t('admin.pull_local')}
                            </button>
                            <button
                                className="btn btn-ghost"
                                style={{ marginLeft: 'auto' }}
                                onClick={async () => {
                                    await signOutFromDatabase();
                                    showToast(t('admin.signed_out'), 'info');
                                }}
                            >
                                <LogOut size={14} aria-hidden="true" /> {t('admin.sign_out')}
                            </button>
                        </div>

                        {/* Sharing — only visible when signed in with a real (email-backed) account */}
                        {dbStatus.currentUser?.email && (
                            <div
                                style={{
                                    borderTop: '1px solid var(--border)',
                                    paddingTop: 16,
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: 20,
                                }}
                            >
                                {/* Rubric sharing */}
                                <div>
                                    <div
                                        style={{
                                            fontSize: '0.85rem',
                                            fontWeight: 600,
                                            marginBottom: 10,
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: 6,
                                        }}
                                    >
                                        <Share2 size={13} aria-hidden="true" />
                                        {t('settings.sharing_rubric_title')}
                                    </div>
                                    {allDbUsers.filter((u) => u.id !== dbStatus.userId).length === 0 ? (
                                        <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                            {t('settings.sharing_no_users')}
                                        </p>
                                    ) : (
                                        <>
                                            <div
                                                style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}
                                            >
                                                <select
                                                    value={shareRubricId}
                                                    onChange={(e) => {
                                                        setShareRubricId(e.target.value);
                                                        setShareTargetUser('');
                                                    }}
                                                    style={{ flex: 2, minWidth: 140 }}
                                                >
                                                    <option value="">{t('settings.sharing_select_rubric')}</option>
                                                    {rubrics.map((r) => (
                                                        <option key={r.id} value={r.id}>
                                                            {r.name}
                                                        </option>
                                                    ))}
                                                </select>
                                                <select
                                                    value={shareTargetUser}
                                                    onChange={(e) => setShareTargetUser(e.target.value)}
                                                    style={{ flex: 3, minWidth: 160 }}
                                                    disabled={!shareRubricId}
                                                >
                                                    <option value="">{t('settings.sharing_select_colleague')}</option>
                                                    {allDbUsers
                                                        .filter(
                                                            (u) =>
                                                                u.id !== dbStatus.userId &&
                                                                !rubricShares.some((s) => s.userId === u.id)
                                                        )
                                                        .map((u) => (
                                                            <option key={u.id} value={u.id}>
                                                                {u.displayName ?? u.email ?? u.id}
                                                            </option>
                                                        ))}
                                                </select>
                                                <select
                                                    value={shareMode}
                                                    onChange={(e) => setShareMode(e.target.value as 'read' | 'edit')}
                                                    style={{ width: 110 }}
                                                    disabled={!shareRubricId}
                                                >
                                                    <option value="read">{t('settings.sharing_mode_read')}</option>
                                                    <option value="edit">{t('settings.sharing_mode_edit')}</option>
                                                </select>
                                                <button
                                                    className="btn btn-primary btn-sm"
                                                    disabled={!shareRubricId || !shareTargetUser}
                                                    onClick={async () => {
                                                        const result = await storageSync.adapter.shareRubric(
                                                            shareRubricId,
                                                            shareTargetUser,
                                                            shareMode
                                                        );
                                                        if (result.success) {
                                                            showToast(t('settings.sharing_success'), 'success');
                                                            setShareTargetUser('');
                                                            const updated =
                                                                await storageSync.adapter.fetchRubricShares(
                                                                    shareRubricId
                                                                );
                                                            setRubricShares(updated);
                                                        } else {
                                                            showToast(
                                                                t('settings.sharing_failed', { error: result.error }),
                                                                'error'
                                                            );
                                                        }
                                                    }}
                                                >
                                                    {t('settings.sharing_btn_share')}
                                                </button>
                                            </div>
                                            {shareRubricId && (
                                                <div>
                                                    <div
                                                        style={{
                                                            fontSize: '0.75rem',
                                                            color: 'var(--text-muted)',
                                                            marginBottom: 6,
                                                        }}
                                                    >
                                                        {t('settings.sharing_current')}
                                                    </div>
                                                    {loadingRubricShares ? (
                                                        <InlineSkeleton
                                                            rows={2}
                                                            label={t('settings.sharing_loading_shares')}
                                                        />
                                                    ) : rubricShares.length === 0 ? (
                                                        <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                                            {t('settings.sharing_no_shares')}
                                                        </p>
                                                    ) : (
                                                        <div
                                                            style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
                                                        >
                                                            {rubricShares.map((s) => (
                                                                <div
                                                                    key={s.userId}
                                                                    style={{
                                                                        display: 'flex',
                                                                        alignItems: 'center',
                                                                        gap: 8,
                                                                        padding: '6px 10px',
                                                                        background: 'var(--bg-elevated)',
                                                                        borderRadius: 6,
                                                                        border: '1px solid var(--border)',
                                                                    }}
                                                                >
                                                                    <User
                                                                        size={12}
                                                                        aria-hidden="true"
                                                                        style={{
                                                                            color: 'var(--text-muted)',
                                                                            flexShrink: 0,
                                                                        }}
                                                                    />
                                                                    <span style={{ flex: 1, fontSize: '0.82rem' }}>
                                                                        {s.displayName ?? s.email ?? s.userId}
                                                                    </span>
                                                                    <span
                                                                        style={{
                                                                            fontSize: '0.75rem',
                                                                            color: 'var(--text-muted)',
                                                                        }}
                                                                    >
                                                                        {s.mode === 'edit'
                                                                            ? t('settings.sharing_mode_edit')
                                                                            : t('settings.sharing_mode_read')}
                                                                    </span>
                                                                    <button
                                                                        className="btn btn-ghost btn-icon btn-sm"
                                                                        title={t('settings.sharing_btn_remove')}
                                                                        aria-label={t('settings.sharing_btn_remove')}
                                                                        onClick={async () => {
                                                                            const result =
                                                                                await storageSync.adapter.unshareRubric(
                                                                                    shareRubricId,
                                                                                    s.userId
                                                                                );
                                                                            if (result.success) {
                                                                                showToast(
                                                                                    t('settings.sharing_removed'),
                                                                                    'success'
                                                                                );
                                                                                setRubricShares((prev) =>
                                                                                    prev.filter(
                                                                                        (x) => x.userId !== s.userId
                                                                                    )
                                                                                );
                                                                            }
                                                                        }}
                                                                    >
                                                                        <UserMinus size={13} aria-hidden="true" />
                                                                    </button>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                        </>
                                    )}
                                </div>

                                {/* Class sharing */}
                                <div>
                                    <div
                                        style={{
                                            fontSize: '0.85rem',
                                            fontWeight: 600,
                                            marginBottom: 10,
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: 6,
                                        }}
                                    >
                                        <Share2 size={13} aria-hidden="true" />
                                        {t('settings.sharing_class_title')}
                                    </div>
                                    {allDbUsers.filter((u) => u.id !== dbStatus.userId).length === 0 ? (
                                        <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                            {t('settings.sharing_no_users')}
                                        </p>
                                    ) : (
                                        <>
                                            <div
                                                style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}
                                            >
                                                <select
                                                    value={shareClassId}
                                                    onChange={(e) => {
                                                        setShareClassId(e.target.value);
                                                        setShareClassTargetUser('');
                                                    }}
                                                    style={{ flex: 2, minWidth: 140 }}
                                                >
                                                    <option value="">{t('settings.sharing_select_class')}</option>
                                                    {classes.map((c) => (
                                                        <option key={c.id} value={c.id}>
                                                            {c.name}
                                                        </option>
                                                    ))}
                                                </select>
                                                <select
                                                    value={shareClassTargetUser}
                                                    onChange={(e) => setShareClassTargetUser(e.target.value)}
                                                    style={{ flex: 3, minWidth: 160 }}
                                                    disabled={!shareClassId}
                                                >
                                                    <option value="">{t('settings.sharing_select_colleague')}</option>
                                                    {allDbUsers
                                                        .filter(
                                                            (u) =>
                                                                u.id !== dbStatus.userId &&
                                                                !classMembers.some((m) => m.userId === u.id)
                                                        )
                                                        .map((u) => (
                                                            <option key={u.id} value={u.id}>
                                                                {u.displayName ?? u.email ?? u.id}
                                                            </option>
                                                        ))}
                                                </select>
                                                <select
                                                    value={shareClassRole}
                                                    onChange={(e) =>
                                                        setShareClassRole(e.target.value as 'viewer' | 'editor')
                                                    }
                                                    style={{ width: 110 }}
                                                    disabled={!shareClassId}
                                                >
                                                    <option value="viewer">{t('settings.sharing_role_viewer')}</option>
                                                    <option value="editor">{t('settings.sharing_role_editor')}</option>
                                                </select>
                                                <button
                                                    className="btn btn-primary btn-sm"
                                                    disabled={!shareClassId || !shareClassTargetUser}
                                                    onClick={async () => {
                                                        const result = await storageSync.adapter.addClassMember(
                                                            shareClassId,
                                                            shareClassTargetUser,
                                                            shareClassRole
                                                        );
                                                        if (result.success) {
                                                            showToast(t('settings.sharing_success'), 'success');
                                                            setShareClassTargetUser('');
                                                            const updated =
                                                                await storageSync.adapter.fetchClassMembers(
                                                                    shareClassId
                                                                );
                                                            setClassMembers(updated);
                                                        } else {
                                                            showToast(
                                                                t('settings.sharing_failed', { error: result.error }),
                                                                'error'
                                                            );
                                                        }
                                                    }}
                                                >
                                                    {t('settings.sharing_btn_share')}
                                                </button>
                                            </div>
                                            {shareClassId && (
                                                <div>
                                                    <div
                                                        style={{
                                                            fontSize: '0.75rem',
                                                            color: 'var(--text-muted)',
                                                            marginBottom: 6,
                                                        }}
                                                    >
                                                        {t('settings.sharing_class_members')}
                                                    </div>
                                                    {loadingClassMembers ? (
                                                        <InlineSkeleton
                                                            rows={2}
                                                            label={t('settings.sharing_loading_members')}
                                                        />
                                                    ) : classMembers.length === 0 ? (
                                                        <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                                            {t('settings.sharing_no_members')}
                                                        </p>
                                                    ) : (
                                                        <div
                                                            style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
                                                        >
                                                            {classMembers.map((m) => (
                                                                <div
                                                                    key={m.userId}
                                                                    style={{
                                                                        display: 'flex',
                                                                        alignItems: 'center',
                                                                        gap: 8,
                                                                        padding: '6px 10px',
                                                                        background: 'var(--bg-elevated)',
                                                                        borderRadius: 6,
                                                                        border: '1px solid var(--border)',
                                                                    }}
                                                                >
                                                                    <User
                                                                        size={12}
                                                                        aria-hidden="true"
                                                                        style={{
                                                                            color: 'var(--text-muted)',
                                                                            flexShrink: 0,
                                                                        }}
                                                                    />
                                                                    <span style={{ flex: 1, fontSize: '0.82rem' }}>
                                                                        {m.displayName ?? m.email ?? m.userId}
                                                                    </span>
                                                                    <span
                                                                        style={{
                                                                            fontSize: '0.75rem',
                                                                            color: 'var(--text-muted)',
                                                                        }}
                                                                    >
                                                                        {m.role === 'editor'
                                                                            ? t('settings.sharing_role_editor')
                                                                            : t('settings.sharing_role_viewer')}
                                                                    </span>
                                                                    <button
                                                                        className="btn btn-ghost btn-icon btn-sm"
                                                                        title={t('settings.sharing_btn_remove')}
                                                                        aria-label={t('settings.sharing_btn_remove')}
                                                                        onClick={async () => {
                                                                            const result =
                                                                                await storageSync.adapter.removeClassMember(
                                                                                    shareClassId,
                                                                                    m.userId
                                                                                );
                                                                            if (result.success) {
                                                                                showToast(
                                                                                    t('settings.sharing_removed'),
                                                                                    'success'
                                                                                );
                                                                                setClassMembers((prev) =>
                                                                                    prev.filter(
                                                                                        (x) => x.userId !== m.userId
                                                                                    )
                                                                                );
                                                                            }
                                                                        }}
                                                                    >
                                                                        <UserMinus size={13} aria-hidden="true" />
                                                                    </button>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                        </>
                                    )}
                                </div>
                            </div>
                        )}

                        {/* Danger zone */}
                        <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
                            <button
                                className="btn btn-ghost btn-sm"
                                style={{ color: 'var(--red-text)', fontSize: '0.8rem' }}
                                onClick={async () => {
                                    const ok = await confirmDialog({
                                        title: t('admin.delete_all_db_title'),
                                        message: t('admin.delete_all_db_message'),
                                        confirmLabel: t('admin.delete_all_db_confirm'),
                                        danger: true,
                                    });
                                    if (!ok) return;
                                    const result = await storageSync.adapter.deleteAllMyData();
                                    if (result.success) showToast(t('admin.delete_all_db_success'), 'success');
                                    else
                                        showToast(
                                            t('admin.delete_all_db_failed', {
                                                items: result.failed.join(', ') || result.error,
                                            }),
                                            'error'
                                        );
                                }}
                            >
                                <Trash2 size={13} aria-hidden="true" /> {t('admin.delete_all_db_button')}
                            </button>
                        </div>
                    </div>
                ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                        <p className="text-muted text-sm" style={{ margin: 0 }}>
                            {t('admin.signin_prompt')}
                        </p>
                        <LoginButtons
                            supabaseReady={supabaseReady}
                            onNeedConfig={() => setShowAdvancedConnect(true)}
                            onEmailSuccess={() => showToast(t('admin.signed_in_reconnect'), 'success')}
                        />
                        <div>
                            <button
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 6,
                                    background: 'none',
                                    border: 'none',
                                    cursor: 'pointer',
                                    color: 'var(--text-muted)',
                                    fontSize: '0.8rem',
                                    padding: '2px 0',
                                }}
                                onClick={() => setShowAdvancedConnect((o) => !o)}
                            >
                                {showAdvancedConnect ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                                {t('admin.selfhost_toggle')}
                            </button>
                            {showAdvancedConnect && (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 10 }}>
                                    <p className="text-muted text-sm" style={{ margin: 0 }}>
                                        {t('admin.selfhost_run')} <code>supabase start</code>{' '}
                                        {t('admin.selfhost_or_custom')}{' '}
                                        <a
                                            href="https://supabase.com"
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            style={{ color: 'var(--accent-text)' }}
                                        >
                                            supabase.com <ExternalLink size={10} />
                                        </a>
                                        .
                                    </p>
                                    <div className="form-group">
                                        <label>{t('admin.supabase_url')}</label>
                                        <input
                                            type="text"
                                            value={dbUrl}
                                            onChange={(e) => setDbUrl(e.target.value)}
                                            placeholder="https://your-project.supabase.co"
                                        />
                                    </div>
                                    <div className="form-group">
                                        <label>{t('admin.anon_key')}</label>
                                        <input
                                            type="password"
                                            value={dbKey}
                                            onChange={(e) => setDbKey(e.target.value)}
                                            placeholder="eyJhbGciOi…"
                                            autoComplete="off"
                                        />
                                    </div>
                                    <div style={{ display: 'flex', gap: 8 }}>
                                        <button
                                            className="btn btn-secondary btn-sm"
                                            disabled={!dbUrl.trim() || !dbKey.trim() || dbConnecting}
                                            onClick={async () => {
                                                setDbConnecting(true);
                                                const ok = await connectForOAuth({
                                                    supabaseUrl: dbUrl,
                                                    supabaseAnonKey: dbKey,
                                                });
                                                setDbConnecting(false);
                                                if (ok) {
                                                    setSupabaseReady(true);
                                                    setShowAdvancedConnect(false);
                                                    showToast(t('admin.configured'), 'success');
                                                } else showToast(t('admin.connect_failed'), 'error');
                                            }}
                                        >
                                            {dbConnecting ? (
                                                <>
                                                    <RefreshCw size={13} className="spin" /> {t('admin.connecting')}
                                                </>
                                            ) : (
                                                <>
                                                    <Database size={13} /> {t('admin.set_instance')}
                                                </>
                                            )}
                                        </button>
                                        <button
                                            className="btn btn-primary btn-sm"
                                            disabled={!dbUrl.trim() || !dbKey.trim() || dbConnecting}
                                            onClick={async () => {
                                                setDbConnecting(true);
                                                const ok = await connectDatabase({
                                                    supabaseUrl: dbUrl,
                                                    supabaseAnonKey: dbKey,
                                                });
                                                setDbConnecting(false);
                                                showToast(
                                                    ok ? t('admin.connected_ok') : t('admin.connect_failed'),
                                                    ok ? 'success' : 'error'
                                                );
                                            }}
                                        >
                                            {dbConnecting ? (
                                                <>
                                                    <RefreshCw size={13} className="spin" /> {t('admin.connecting')}
                                                </>
                                            ) : (
                                                <>
                                                    <Database size={13} /> {t('admin.connect_sync_anon')}
                                                </>
                                            )}
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                )}
            </div>
            <ConfirmDialog {...confirmDialogProps} />
        </div>
    );
}

// ─── Integrations tab ─────────────────────────────────────────────────────────

function IntegrationsTab() {
    const { t } = useTranslation();
    const { settings, updateSettings } = useSettings();

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24, maxWidth: 680 }}>
            {/* Standards Integration */}
            <div className="card" style={{ borderLeft: '4px solid var(--accent)' }}>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 16 }}>
                    <Key size={20} style={{ color: 'var(--accent-text)' }} aria-hidden="true" />
                    <h3 style={{ margin: 0 }}>{t('settings.standards_integration')}</h3>
                </div>
                <p className="text-muted text-sm" style={{ marginBottom: 16 }}>
                    <Trans i18nKey="settings.standards_help_1">
                        To link standards (CCSS, NGSS, etc.) from the <strong>Common Standards Project</strong>, you
                        need a free API key.
                    </Trans>
                </p>
                <div className="form-group">
                    <label htmlFor="admin-standards-key">{t('settings.standards_api_key')}</label>
                    <input
                        id="admin-standards-key"
                        type="password"
                        value={settings.standardsApiKey ?? ''}
                        onChange={(e) => updateSettings({ standardsApiKey: e.target.value })}
                        placeholder={t('settings.standards_api_placeholder')}
                        autoComplete="off"
                    />
                </div>
                <div
                    style={{
                        marginTop: 16,
                        background: 'var(--bg-elevated)',
                        padding: 12,
                        borderRadius: 8,
                        fontSize: '0.85rem',
                    }}
                >
                    <div style={{ fontWeight: 600, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <AlertCircle size={14} aria-hidden="true" /> {t('settings.standards_setup_instructions')}
                    </div>
                    <ol style={{ paddingLeft: 20, margin: 0, lineHeight: 1.6 }}>
                        <li>
                            {t('settings.standards_setup_1')}{' '}
                            <a
                                href="https://commonstandardsproject.com/developers"
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{ color: 'var(--accent-text)' }}
                            >
                                commonstandardsproject.com/developers <ExternalLink size={10} />
                            </a>
                        </li>
                        <li>{t('settings.standards_setup_2')}</li>
                        <li>
                            <Trans i18nKey="settings.standards_setup_3" values={{ origin: window.location.origin }}>
                                <strong>Important:</strong> Add this app's URL (<code>{window.location.origin}</code>)
                                to the <strong>Allowed Origins</strong> list on their dashboard, or requests will be
                                blocked by CORS.
                            </Trans>
                        </li>
                    </ol>
                </div>
            </div>
        </div>
    );
}

// ─── Data tab (student anonymization) ────────────────────────────────────────

export function DataTab() {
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

// ─── Retention tab ────────────────────────────────────────────────────────────

export function RetentionTab() {
    const { t } = useTranslation();
    const dbStatus = useDbStatus();
    return (
        <div style={{ maxWidth: 560, display: 'flex', flexDirection: 'column', gap: 24 }}>
            <div>
                <p style={{ color: 'var(--text)', lineHeight: 1.6 }}>
                    {dbStatus.isConnected ? t('admin.retention_desc') : t('admin.retention_desc_local')}
                </p>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem', marginTop: 8 }}>
                    {t('admin.retention_per_school')}
                </p>
            </div>

            <div
                className="card"
                style={{
                    borderLeft: '3px solid #f59e0b',
                    display: 'flex',
                    gap: 12,
                    alignItems: 'flex-start',
                }}
            >
                <AlertTriangle size={18} style={{ color: '#f59e0b', flexShrink: 0, marginTop: 2 }} />
                <div>
                    <p style={{ margin: '0 0 4px', fontWeight: 600, color: 'var(--text)', fontSize: '0.9rem' }}>
                        {t('admin.anon_auth_title')}
                    </p>
                    <p style={{ margin: '0 0 8px', color: 'var(--text-muted)', fontSize: '0.85rem', lineHeight: 1.5 }}>
                        {t('admin.anon_auth_desc')}
                    </p>
                    <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.82rem', lineHeight: 1.5 }}>
                        {t('admin.anon_auth_hint')}
                    </p>
                </div>
            </div>
        </div>
    );
}

// ─── Audit tab ───────────────────────────────────────────────────────────────

const CATEGORY_COLORS: Record<AuditCategory, string> = {
    admin: '#ef4444',
    grade: '#3b82f6',
    export: '#8b5cf6',
    auth: '#f59e0b',
};

function AuditTab() {
    const { t } = useTranslation();
    const dbStatus = useDbStatus();
    const [rows, setRows] = useState<AuditRow[]>([]);
    const [loading, setLoading] = useState(true);
    const [category, setCategory] = useState<AuditCategory | 'all'>('all');
    const [page, setPage] = useState(0);
    const PAGE_SIZE = 50;

    useEffect(() => {
        if (!dbStatus.isConnected) {
            setLoading(false);
            return;
        }
        setLoading(true);
        const client = storageSync.adapter.getClient();
        if (!client) {
            setLoading(false);
            return;
        }
        let cancelled = false;
        const query = (columns: string) => {
            let q = client
                .from('audit_logs')
                .select(columns)
                .order('created_at', { ascending: false })
                .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);
            if (category !== 'all') q = q.eq('category', category);
            return q;
        };
        // Embed the actor's profile; fall back to the bare rows if the embed is unavailable.
        void query('*, actor:profiles!audit_logs_actor_id_fkey(display_name, email)')
            .then((res) => (res.error ? query('*') : res))
            .then(
                ({ data, error }) => {
                    if (cancelled) return;
                    if (error) console.warn('[audit] fetch failed', error.message);
                    setRows((data as unknown as AuditRow[]) ?? []);
                    setLoading(false);
                },
                (err: unknown) => {
                    if (cancelled) return;
                    console.warn('[audit] fetch error', err);
                    setLoading(false);
                }
            );
        return () => {
            cancelled = true;
        };
    }, [dbStatus.isConnected, category, page]);

    function exportCsv() {
        const header = [
            'timestamp',
            'category',
            'action',
            'entity_type',
            'entity_id',
            'actor_id',
            'actor_name',
            'actor_email',
            'details',
        ];
        const csv = Papa.unparse(
            [
                header,
                ...rows.map((r) => [
                    r.created_at,
                    r.category,
                    r.action,
                    r.entity_type ?? '',
                    r.entity_id ?? '',
                    r.actor_id ?? '',
                    r.actor?.display_name ?? '',
                    r.actor?.email ?? '',
                    r.details ? JSON.stringify(r.details) : '',
                ]),
            ],
            CSV_UNPARSE_OPTIONS
        );
        downloadCsv(csv, `audit_log_${new Date().toISOString().slice(0, 10)}.csv`);
    }

    if (!dbStatus.isConnected) {
        return <p style={{ color: 'var(--text-muted)' }}>{t('admin.db_required')}</p>;
    }

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <Filter size={14} style={{ color: 'var(--text-muted)' }} />
                {(['all', 'admin', 'grade', 'export', 'auth'] as const).map((c) => (
                    <button
                        key={c}
                        className={`btn btn-sm ${category === c ? 'btn-primary' : 'btn-ghost'}`}
                        onClick={() => {
                            setCategory(c);
                            setPage(0);
                        }}
                    >
                        {c === 'all' ? t('common.all') : t(`admin.audit_category_${c}`)}
                    </button>
                ))}
                <button className="btn btn-sm btn-ghost" onClick={exportCsv} style={{ marginLeft: 'auto' }}>
                    <Download size={13} /> {t('common.export_csv')}
                </button>
            </div>

            {loading ? (
                <TableSkeleton
                    rows={8}
                    columnWidths={['14%', '12%', '28%', '18%', '16%', '12%']}
                    label={t('admin.audit_loading')}
                />
            ) : rows.length === 0 ? (
                <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>{t('admin.audit_empty')}</p>
            ) : (
                <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                        <thead>
                            <tr style={{ borderBottom: '1px solid var(--border)', color: 'var(--text-muted)' }}>
                                <th style={{ textAlign: 'left', padding: '6px 8px' }}>{t('admin.audit_col_time')}</th>
                                <th style={{ textAlign: 'left', padding: '6px 8px' }}>
                                    {t('admin.audit_col_category')}
                                </th>
                                <th style={{ textAlign: 'left', padding: '6px 8px' }}>{t('admin.audit_col_action')}</th>
                                <th style={{ textAlign: 'left', padding: '6px 8px' }}>{t('admin.audit_col_entity')}</th>
                                <th style={{ textAlign: 'left', padding: '6px 8px' }}>{t('admin.audit_col_actor')}</th>
                                <th style={{ textAlign: 'left', padding: '6px 8px' }}>
                                    {t('admin.audit_col_details')}
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((r) => (
                                <tr key={r.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                                    <td
                                        style={{ padding: '6px 8px', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}
                                    >
                                        {new Date(r.created_at).toLocaleString()}
                                    </td>
                                    <td style={{ padding: '6px 8px' }}>
                                        <span
                                            style={{
                                                background: `${CATEGORY_COLORS[r.category]}20`,
                                                color: CATEGORY_COLORS[r.category],
                                                border: `1px solid ${CATEGORY_COLORS[r.category]}40`,
                                                borderRadius: 4,
                                                padding: '1px 6px',
                                                fontSize: '0.78rem',
                                                fontWeight: 600,
                                            }}
                                        >
                                            {t(`admin.audit_category_${r.category}`)}
                                        </span>
                                    </td>
                                    <td style={{ padding: '6px 8px' }}>{r.action}</td>
                                    <td
                                        style={{
                                            padding: '6px 8px',
                                            color: 'var(--text-muted)',
                                            fontSize: '0.8rem',
                                            wordBreak: 'break-all',
                                        }}
                                    >
                                        {r.entity_type && `${r.entity_type}${r.entity_id ? ` / ${r.entity_id}` : ''}`}
                                    </td>
                                    <td
                                        style={{ padding: '6px 8px', fontSize: '0.8rem' }}
                                        title={r.actor_id ?? undefined}
                                    >
                                        {auditActorLabel(r) ??
                                            (r.actor_id ? r.actor_id : t('admin.audit_actor_system'))}
                                    </td>
                                    <td
                                        style={{
                                            padding: '6px 8px',
                                            color: 'var(--text-muted)',
                                            fontSize: '0.8rem',
                                            wordBreak: 'break-word',
                                        }}
                                    >
                                        {formatAuditDetails(r.details)}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            {(page > 0 || rows.length === PAGE_SIZE) && (
                <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
                    {page > 0 && (
                        <button className="btn btn-sm btn-ghost" onClick={() => setPage((p) => p - 1)}>
                            {t('common.prev')}
                        </button>
                    )}
                    {rows.length === PAGE_SIZE && (
                        <button className="btn btn-sm btn-ghost" onClick={() => setPage((p) => p + 1)}>
                            {t('common.next')}
                        </button>
                    )}
                </div>
            )}
        </div>
    );
}

// ─── Archive tab ─────────────────────────────────────────────────────────────

export function ArchiveTab() {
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
            } else if (result.leftoverFiles > 0) {
                showToast(t('admin.erase_partial', { n: result.leftoverFiles }), 'warning');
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
                                        {r.archivedAt ? new Date(r.archivedAt).toLocaleDateString() : '—'}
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
                                        {test.archivedAt ? new Date(test.archivedAt).toLocaleDateString() : '—'}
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
                                        {group.archivedAt ? new Date(group.archivedAt).toLocaleDateString() : '—'}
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
                                        {sr.deletedAt ? new Date(sr.deletedAt).toLocaleDateString() : '—'}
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
                                        {s.archivedAt ? new Date(s.archivedAt).toLocaleDateString() : '—'}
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

// ─── Admin page ───────────────────────────────────────────────────────────────

export default function AdminPage() {
    const { t } = useTranslation();
    const tour = usePageTourState('admin');
    const [tab, setTab] = useState<Tab>('users');

    const tabs: { id: Tab; label: string; Icon: React.ElementType }[] = [
        { id: 'users', label: t('admin.tab_users'), Icon: Users },
        { id: 'schools', label: t('admin.tab_schools'), Icon: School },
        { id: 'database', label: t('admin.tab_database'), Icon: Database },
        { id: 'integrations', label: t('admin.tab_integrations'), Icon: Plug },
        { id: 'data', label: t('admin.tab_data'), Icon: Clock },
        { id: 'retention', label: t('admin.tab_retention'), Icon: Clock },
        { id: 'audit', label: t('admin.tab_audit'), Icon: ScrollText },
        { id: 'archive', label: t('admin.tab_archive'), Icon: Archive },
    ];

    return (
        <>
            <PageTour {...tour.tourProps} />
            <Topbar
                title={t('admin.title')}
                actions={
                    <button className="btn btn-ghost btn-sm" onClick={tour.start}>
                        {t('tutorial.page_tour_button')}
                    </button>
                }
            />

            <div className="page-content fade-in">
                <div
                    data-tour="admin-tabs"
                    style={{
                        display: 'flex',
                        gap: 4,
                        marginBottom: 24,
                        borderBottom: '1px solid var(--border)',
                        paddingBottom: 0,
                        flexWrap: 'wrap',
                    }}
                >
                    {tabs.map(({ id, label, Icon }) => (
                        <button
                            key={id}
                            onClick={() => setTab(id)}
                            style={{
                                background: 'none',
                                border: 'none',
                                borderBottom: tab === id ? '2px solid var(--accent)' : '2px solid transparent',
                                padding: '8px 16px',
                                cursor: 'pointer',
                                fontWeight: tab === id ? 600 : 400,
                                color: tab === id ? 'var(--accent-text)' : 'var(--text-muted)',
                                display: 'flex',
                                alignItems: 'center',
                                gap: 6,
                                fontSize: '0.9rem',
                                transition: 'color 0.15s',
                            }}
                        >
                            <Icon size={15} />
                            {label}
                        </button>
                    ))}
                </div>

                <div data-tour="admin-content">
                    {tab === 'users' && <UsersTab />}
                    {tab === 'schools' && <SchoolsTab />}
                    {tab === 'database' && <DatabaseTab />}
                    {tab === 'integrations' && <IntegrationsTab />}
                    {tab === 'data' && <DataTab />}
                    {tab === 'retention' && <RetentionTab />}
                    {tab === 'audit' && <AuditTab />}
                    {tab === 'archive' && <ArchiveTab />}
                </div>
            </div>
        </>
    );
}
