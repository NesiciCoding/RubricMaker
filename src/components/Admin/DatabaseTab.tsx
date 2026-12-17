import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
    Check,
    ChevronDown,
    ChevronUp,
    Copy,
    Database,
    Download,
    ExternalLink,
    LogIn,
    LogOut,
    RefreshCw,
    Save,
    Share2,
    Trash2,
    Upload,
    User,
    UserMinus,
    Wifi,
    WifiOff,
} from 'lucide-react';
import type { ClassMember, RubricShare } from '../../types';
import type { DbUser } from '../../services/database/types';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import HelpPopover from '../ui/HelpPopover';
import { InlineSkeleton } from '../ui/Skeleton';
import LoginButtons from '../auth/LoginButtons';
import { loadSupabaseConfig, storageSync } from '../../services/database';
import { useAuthoring, useClasses, usePlatform } from '../../context/AppContext';
import { useConfirm } from '../../hooks/useConfirm';
import { useDbStatus } from '../../hooks/useDbStatus';
import { useToast } from '../../hooks/useToast';
import { formatDateTime } from '../../utils/dateFormat';

// ─── Database tab ─────────────────────────────────────────────────────────────

export default function DatabaseTab() {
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
                                    ? t('admin.last_synced', { date: formatDateTime(dbStatus.lastSyncAt) })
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
