import React, { useState, useEffect } from 'react';
import PageTour from '../components/Tour/PageTour';
import { usePageTourState } from '../hooks/usePageTourState';
import { useNavigate, Link, useLocation, useSearchParams } from 'react-router-dom';
import SharingControl from '../components/Sharing/SharingControl';
import { PRIVATE_SHARING } from '../utils/materialSharing';
import { resolvePassThreshold } from '../utils/passThreshold';
import { useTranslation, Trans } from 'react-i18next';
import {
    AlertCircle,
    MessageSquare,
    Globe,
    PlayCircle,
    Shield,
    Lock,
    User,
    GraduationCap,
    BookOpen,
    Keyboard,
    Settings,
    Eye,
    EyeOff,
    Sparkles,
} from 'lucide-react';
import CommentBankModal from '../components/Comments/CommentBankModal';
import Modal from '../components/ui/Modal';
import LanguageSelect from '../components/ui/LanguageSelect';
import CharacterShortcutsToggle from '../components/ui/CharacterShortcutsToggle';
import Topbar from '../components/Layout/Topbar';
import { useStoreActions, useStoreSelector } from '../context/useStore';
import { useToast } from '../hooks/useToast';
import { useConfirm } from '../hooks/useConfirm';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { isLocalMode } from '../store/storage';
import { useDbStatus } from '../hooks/useDbStatus';
import type { AppSettings, GradeScale, UserRole } from '../types';
import { resolveUserRole } from '../utils/userRole';
import AccountPasswordCard from '../components/Settings/AccountPasswordCard';
import { hashPin, verifyPin, isHashed } from '../utils/pinHash';
import GradeScalesCard from '../components/Settings/GradeScalesCard';
import MasteryColorsCard from '../components/Settings/MasteryColorsCard';
import MasteryTargetsCard from '../components/Settings/MasteryTargetsCard';
import StandardsKeyCard from '../components/Settings/StandardsKeyCard';
import ExportTemplatesCard from '../components/Settings/ExportTemplatesCard';
import DisplaySettingsCard from '../components/Settings/DisplaySettingsCard';
import AdminPasswordCard from '../components/Settings/AdminPasswordCard';
import { BackupExportCard, BackupRestoreCard } from '../components/Settings/BackupCards';

type Tab = 'general' | 'teaching' | 'administration';

function isSettingsTab(value: string | null): value is Tab {
    return value === 'general' || value === 'teaching' || value === 'administration';
}

// ─── Role helpers ──────────────────────────────────────────────────────────────

const ROLE_META: Record<
    UserRole,
    { labelKey: string; icon: React.ReactNode; badgeClass: string; descriptionKey: string }
> = {
    admin: {
        labelKey: 'settings.role_admin_label',
        icon: <Shield size={13} />,
        badgeClass: 'role-badge-admin',
        descriptionKey: 'settings.role_admin_description',
    },
    teacher: {
        labelKey: 'settings.role_teacher_label',
        icon: <User size={13} />,
        badgeClass: 'role-badge-teacher',
        descriptionKey: 'settings.role_teacher_description',
    },
    student: {
        labelKey: 'settings.role_student_label',
        icon: <GraduationCap size={13} />,
        badgeClass: 'role-badge-student',
        descriptionKey: 'settings.role_student_description',
    },
};

/**
 * Render the settings page with tabs for General, Teaching, and Administration, including role-based access,
 * admin PIN gating, grade scale and template management, localization, database connection and sync controls,
 * rubric/class sharing, user role management, and backup export/import.
 *
 * @returns The settings page UI as a JSX element
 */
export default function SettingsPage() {
    const { t } = useTranslation();
    const tour = usePageTourState('settings');
    const navigate = useNavigate();
    const { gradeScales, commentBank, settings } = useStoreSelector((s) => ({
        gradeScales: s.gradeScales,
        commentBank: s.commentBank,
        settings: s.settings,
    }));
    const { updateSettings } = useStoreActions();

    const { showToast } = useToast();
    const { confirm, dialogProps: confirmDialogProps } = useConfirm();
    const dbStatus = useDbStatus();

    // ─── Role state ─────────────────────────────────────────────────────────────
    const role = resolveUserRole(settings.userRole);
    const isAdmin = role === 'admin';
    const isUserPlus = role === 'admin' || role === 'teacher'; // teaching features

    const [searchParams, setSearchParams] = useSearchParams();
    const location = useLocation();
    const requestedTab = searchParams.get('tab');
    const [activeTab, setActiveTab] = useState<Tab>(isSettingsTab(requestedTab) ? requestedTab : 'general');

    // A link such as /settings?tab=teaching#settings-standards opens the tab and brings the card into view.
    useEffect(() => {
        const id = location.hash.slice(1);
        if (!id) return;
        requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: 'start' }));
    }, [location.hash, activeTab]);

    // Downgrade active tab when role changes to one that can't see it
    useEffect(() => {
        if (!isUserPlus && activeTab !== 'general') setActiveTab('general');
    }, [isUserPlus, activeTab]);

    // Role switch dialog (password-protected admin access)
    const [showPinDialog, setShowPinDialog] = useState(false);
    const [pendingRole, setPendingRole] = useState<UserRole | null>(null);
    const [pinInput, setPinInput] = useState('');
    const [pinError, setPinError] = useState(false);
    const [showPin, setShowPin] = useState(false);

    // ─── Existing state ──────────────────────────────────────────────────────────
    const [showCommentBank, setShowCommentBank] = useState(false);

    // ─── Role switch helpers ─────────────────────────────────────────────────────

    async function requestRoleSwitch(newRole: UserRole) {
        if (newRole === role) return;
        if (
            newRole === 'student' &&
            !(await confirm({
                title: t('settings.switch_to_student_title'),
                message: t(
                    isLocalMode() ? 'settings.switch_to_student_message_local' : 'settings.switch_to_student_message'
                ),
                confirmLabel: t('settings.switch_to_student_confirm'),
            }))
        ) {
            return;
        }
        if (newRole === 'admin' && settings.adminPin) {
            setPendingRole(newRole);
            setPinInput('');
            setPinError(false);
            setShowPinDialog(true);
        } else {
            applyRoleSwitch(newRole);
        }
    }

    function applyRoleSwitch(newRole: UserRole) {
        updateSettings({ userRole: newRole });
        showToast(t('settings.role_changed_to', { role: t(ROLE_META[newRole].labelKey) }), 'success');
    }

    async function confirmPinAndSwitch(targetRole: UserRole | null = pendingRole) {
        const stored = settings.adminPin;
        /* v8 ignore next -- only reachable when adminPin is set and pendingRole is non-null */
        if (!stored || !targetRole) return;
        const ok = await verifyPin(pinInput, stored);
        if (ok) {
            // Upgrade legacy plaintext PIN to hashed on first successful use
            if (!isHashed(stored)) updateSettings({ adminPin: await hashPin(pinInput) });
            setShowPinDialog(false);
            applyRoleSwitch(targetRole);
            setPendingRole(null);
        } else {
            setPinError(true);
        }
    }

    // ─── Other handlers ──────────────────────────────────────────────────────────

    async function handleLoadSampleData() {
        // On demand: the button only renders in dev builds, and the demo dataset (including the
        // proof-mark essay fixture) must not land in the production Settings chunk.
        const { seedDemoData } = await import('../utils/seedDemoData');
        seedDemoData();
        window.location.reload();
    }

    function getScaleName(gs: GradeScale): string {
        const key = `settings.scale_name_${gs.id.replace(/-/g, '_')}`;
        const translated = t(key);
        return translated !== key ? translated : gs.name;
    }

    // ─── Tab navigation helper ───────────────────────────────────────────────────

    function handleTabClick(tab: Tab) {
        /* v8 ignore next -- the Teaching tab only renders when isUserPlus */
        if (tab === 'teaching' && !isUserPlus) return; // student can't reach Teaching
        setActiveTab(tab);
        setSearchParams(tab === 'general' ? {} : { tab }, { replace: true });
    }

    // ─── Render ──────────────────────────────────────────────────────────────────

    return (
        <>
            <PageTour {...tour.tourProps} />
            <ConfirmDialog {...confirmDialogProps} />
            <Topbar
                title={t('settings.title')}
                actions={
                    <button className="btn btn-ghost btn-sm" onClick={tour.start}>
                        {t('tutorial.page_tour_button')}
                    </button>
                }
            />
            <div className="page-content fade-in" style={{ maxWidth: 900 }}>
                {/* Tab bar */}
                <nav
                    data-tour="set-tabs"
                    className="settings-tabs"
                    aria-label={t('a11y.settings_sections')}
                    role="tablist"
                >
                    <button
                        role="tab"
                        className={`settings-tab${activeTab === 'general' ? ' active' : ''}`}
                        onClick={() => handleTabClick('general')}
                        aria-selected={activeTab === 'general'}
                    >
                        <Settings size={15} aria-hidden="true" /> {t('settings.tab_general')}
                    </button>

                    {isUserPlus && (
                        <button
                            role="tab"
                            className={`settings-tab${activeTab === 'teaching' ? ' active' : ''}`}
                            onClick={() => handleTabClick('teaching')}
                            aria-selected={activeTab === 'teaching'}
                        >
                            <BookOpen size={15} aria-hidden="true" /> {t('settings.tab_teaching')}
                        </button>
                    )}

                    <button
                        role="tab"
                        className={`settings-tab${activeTab === 'administration' ? ' active' : ''}${!isAdmin ? ' tab-locked' : ''}`}
                        onClick={() => handleTabClick('administration')}
                        aria-selected={activeTab === 'administration'}
                        aria-label={
                            !isAdmin ? t('settings.tab_administration_locked') : t('settings.tab_administration')
                        }
                    >
                        {isAdmin ? <Shield size={15} aria-hidden="true" /> : <Lock size={15} aria-hidden="true" />}
                        {t('settings.tab_administration')}
                    </button>
                </nav>

                {/* ── GENERAL TAB ─────────────────────────────────────────────── */}
                {activeTab === 'general' && (
                    <>
                        {/* Role & Access */}
                        <div
                            className="card"
                            style={{
                                marginBottom: 24,
                                borderLeft: `4px solid ${isAdmin ? 'var(--accent)' : isUserPlus ? 'var(--green)' : 'var(--yellow)'}`,
                            }}
                        >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
                                {isAdmin ? (
                                    <Shield size={20} style={{ color: 'var(--accent-text)' }} aria-hidden="true" />
                                ) : isUserPlus ? (
                                    <User size={20} style={{ color: 'var(--green-text)' }} aria-hidden="true" />
                                ) : (
                                    <GraduationCap
                                        size={20}
                                        style={{ color: 'var(--yellow-text)' }}
                                        aria-hidden="true"
                                    />
                                )}
                                <h2 className="card-heading" style={{ margin: 0 }}>
                                    {t('settings.role_access')}
                                </h2>
                                <span className={`role-badge ${ROLE_META[role].badgeClass}`} style={{ marginLeft: 4 }}>
                                    {ROLE_META[role].icon} {t(ROLE_META[role].labelKey)}
                                </span>
                            </div>

                            <p className="text-muted text-sm" style={{ marginBottom: 16 }}>
                                {t(ROLE_META[role].descriptionKey)}
                            </p>

                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                {(['admin', 'teacher', 'student'] as UserRole[]).map((r) => (
                                    <button
                                        key={r}
                                        className={`btn btn-sm ${role === r ? 'btn-primary' : 'btn-ghost'}`}
                                        onClick={() => requestRoleSwitch(r)}
                                        style={{ display: 'flex', alignItems: 'center', gap: 6 }}
                                    >
                                        {r === 'admin' && <Shield size={13} aria-hidden="true" />}
                                        {r === 'teacher' && <User size={13} aria-hidden="true" />}
                                        {r === 'student' && <GraduationCap size={13} aria-hidden="true" />}
                                        {t(ROLE_META[r].labelKey)}
                                        {r === 'admin' && settings.adminPin && role !== 'admin' && (
                                            <Lock
                                                size={11}
                                                aria-label={t('settings.admin_password_required')}
                                                style={{ marginLeft: 2 }}
                                            />
                                        )}
                                    </button>
                                ))}
                            </div>

                            {!settings.adminPin && (
                                <p className="text-muted text-xs" style={{ marginTop: 12 }}>
                                    <AlertCircle
                                        size={11}
                                        style={{ display: 'inline', verticalAlign: 'middle', marginRight: 4 }}
                                        aria-hidden="true"
                                    />
                                    <Trans i18nKey="settings.admin_no_pin_warning">
                                        No admin password is set — anyone can switch to Administrator. Set a password in
                                        the{' '}
                                        <button
                                            className="btn btn-ghost btn-sm"
                                            style={{ padding: '0 4px', fontSize: 'inherit' }}
                                            onClick={() => {
                                                if (isAdmin) setActiveTab('administration');
                                                else requestRoleSwitch('admin');
                                            }}
                                        >
                                            Administration tab
                                        </button>{' '}
                                        to restrict access.
                                    </Trans>
                                </p>
                            )}
                        </div>

                        <AccountPasswordCard />

                        <DisplaySettingsCard />

                        {/* Localization */}
                        <div className="card" style={{ marginBottom: 24, borderLeft: '4px solid var(--accent)' }}>
                            <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 16 }}>
                                <Globe size={20} style={{ color: 'var(--accent-text)' }} aria-hidden="true" />
                                <h2 className="card-heading" style={{ margin: 0 }}>
                                    {t('navigation.localization') || 'Localization'}
                                </h2>
                            </div>
                            <div className="form-group">
                                <label htmlFor="setting-language">{t('settings.language_selection')}</label>
                                <LanguageSelect id="setting-language" />
                            </div>
                            <p className="text-muted text-sm" style={{ marginTop: 12 }}>
                                {t('settings.language_help')}
                            </p>
                        </div>

                        {/* Cambridge English exam labels */}
                        <div className="card" style={{ marginBottom: 24 }}>
                            <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 16 }}>
                                <GraduationCap size={20} style={{ color: 'var(--accent-text)' }} aria-hidden="true" />
                                <h2 className="card-heading" style={{ margin: 0 }}>
                                    {t('cambridge.settings_section_title')}
                                </h2>
                            </div>
                            <label
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 10,
                                    cursor: 'pointer',
                                    userSelect: 'none',
                                }}
                            >
                                <input
                                    type="checkbox"
                                    checked={!!settings.showCambridgeLabels}
                                    onChange={(e) => updateSettings({ showCambridgeLabels: e.target.checked })}
                                    style={{ accentColor: 'var(--accent)' }}
                                />
                                <div>
                                    <div style={{ fontWeight: 500 }}>{t('cambridge.show_labels_setting')}</div>
                                    <div className="text-xs text-muted" style={{ marginTop: 2 }}>
                                        {t('cambridge.show_labels_help')}
                                    </div>
                                </div>
                            </label>
                            <div className="form-group" style={{ marginTop: 16 }}>
                                <label htmlFor="setting-cefr-threshold">
                                    {t('settings.cefr_achieve_threshold_label')}
                                </label>
                                <input
                                    id="setting-cefr-threshold"
                                    type="number"
                                    min="1"
                                    max="100"
                                    value={settings.cefrAchieveThreshold ?? 70}
                                    onChange={(e) =>
                                        updateSettings({
                                            cefrAchieveThreshold: Math.min(
                                                100,
                                                Math.max(1, parseInt(e.target.value) || 70)
                                            ),
                                        })
                                    }
                                    style={{ maxWidth: 120 }}
                                />
                                <div className="text-muted text-xs" style={{ marginTop: 4 }}>
                                    {t('settings.cefr_achieve_threshold_help')}
                                </div>
                            </div>
                        </div>

                        {/* Dyslexia-friendly reading mode */}
                        <div className="card" style={{ marginBottom: 24 }}>
                            <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 16 }}>
                                <BookOpen size={20} style={{ color: 'var(--accent-text)' }} aria-hidden="true" />
                                <h2 className="card-heading" style={{ margin: 0 }}>
                                    {t('settings.dyslexia_section_title')}
                                </h2>
                            </div>
                            <label
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 10,
                                    cursor: 'pointer',
                                    userSelect: 'none',
                                }}
                            >
                                <input
                                    type="checkbox"
                                    checked={!!settings.dyslexiaFriendlyMode}
                                    onChange={(e) => updateSettings({ dyslexiaFriendlyMode: e.target.checked })}
                                    style={{ accentColor: 'var(--accent)' }}
                                />
                                <div>
                                    <div style={{ fontWeight: 500 }}>{t('settings.dyslexia_mode_label')}</div>
                                    <div className="text-xs text-muted" style={{ marginTop: 2 }}>
                                        {t('settings.dyslexia_mode_help')}
                                    </div>
                                </div>
                            </label>
                        </div>

                        {/* Single-key shortcuts (WCAG 2.1.4) */}
                        <div className="card" style={{ marginBottom: 24 }}>
                            <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 16 }}>
                                <Keyboard size={20} style={{ color: 'var(--accent-text)' }} aria-hidden="true" />
                                <h2 className="card-heading" style={{ margin: 0 }}>
                                    {t('settings.keyboard_section_title')}
                                </h2>
                            </div>
                            <CharacterShortcutsToggle />
                        </div>

                        {/* School highlights wall display */}
                        <div className="card" style={{ marginBottom: 24 }}>
                            <h2 className="card-heading" style={{ marginBottom: 16 }}>
                                {t('settings.school_highlights_section_title')}
                            </h2>
                            <label
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 10,
                                    cursor: 'pointer',
                                    userSelect: 'none',
                                }}
                            >
                                <input
                                    type="checkbox"
                                    checked={settings.shareSchoolHighlights !== false}
                                    onChange={(e) => updateSettings({ shareSchoolHighlights: e.target.checked })}
                                    style={{ accentColor: 'var(--accent)' }}
                                />
                                <div>
                                    <div style={{ fontWeight: 500 }}>{t('settings.school_highlights_label')}</div>
                                    <div className="text-xs text-muted" style={{ marginTop: 2 }}>
                                        {t('settings.school_highlights_help')}
                                    </div>
                                </div>
                            </label>
                        </div>

                        {/* Student portal scoping */}
                        <div className="card" style={{ marginBottom: 24 }}>
                            <h2 className="card-heading" style={{ marginBottom: 16 }}>
                                {t('settings.portal_scope_section_title')}
                            </h2>
                            <label
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 10,
                                    cursor: 'pointer',
                                    userSelect: 'none',
                                }}
                            >
                                <input
                                    type="checkbox"
                                    checked={settings.portalScopeAssignmentsToClass !== false}
                                    onChange={(e) =>
                                        updateSettings({ portalScopeAssignmentsToClass: e.target.checked })
                                    }
                                    style={{ accentColor: 'var(--accent)' }}
                                />
                                <div>
                                    <div style={{ fontWeight: 500 }}>{t('settings.portal_scope_label')}</div>
                                    <div className="text-xs text-muted" style={{ marginTop: 2 }}>
                                        {t('settings.portal_scope_help')}
                                    </div>
                                </div>
                            </label>
                        </div>

                        {/* Guided tour */}
                        <div data-tour="set-tutorial" className="card">
                            <h2 className="card-heading" style={{ marginBottom: 16 }}>
                                {t('tutorial.restart_section_title')}
                            </h2>
                            <button
                                className="btn btn-secondary"
                                onClick={() => {
                                    updateSettings({ hasSeenTutorial: false });
                                    navigate('/');
                                }}
                            >
                                <PlayCircle size={16} aria-hidden="true" /> {t('tutorial.restart_button')}
                            </button>
                        </div>
                    </>
                )}

                {/* ── TEACHING TAB ─────────────────────────────────────────────── */}
                {activeTab === 'teaching' && isUserPlus && (
                    <>
                        {/* Grading preferences */}
                        <div className="card" style={{ marginBottom: 24 }}>
                            <h2 className="card-heading" style={{ marginBottom: 16 }}>
                                {t('settings.general')}
                            </h2>
                            <div className="grid-2" style={{ gap: 16 }}>
                                <div className="form-group">
                                    <label htmlFor="setting-grade-scale">{t('settings.default_grade_scale')}</label>
                                    <select
                                        id="setting-grade-scale"
                                        value={settings.defaultGradeScaleId}
                                        onChange={(e) => updateSettings({ defaultGradeScaleId: e.target.value })}
                                    >
                                        {gradeScales.map((gs) => (
                                            <option key={gs.id} value={gs.id}>
                                                {getScaleName(gs)}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div className="form-group">
                                    <label htmlFor="setting-pass-threshold">{t('settings.pass_threshold_label')}</label>
                                    <input
                                        id="setting-pass-threshold"
                                        type="number"
                                        min={1}
                                        max={100}
                                        value={resolvePassThreshold(settings.passThreshold)}
                                        onChange={(e) => {
                                            const n = Number(e.target.value);
                                            if (Number.isFinite(n) && n >= 1 && n <= 100)
                                                updateSettings({ passThreshold: n });
                                        }}
                                    />
                                    <p className="text-muted text-xs" style={{ marginTop: 4 }}>
                                        {t('settings.pass_threshold_hint')}
                                    </p>
                                </div>
                                <div className="form-group">
                                    <label htmlFor="setting-grammar-variant">
                                        {t('settings.grammar_variant_label')}
                                    </label>
                                    <select
                                        id="setting-grammar-variant"
                                        value={settings.grammarEnglishVariant ?? 'en-US'}
                                        onChange={(e) =>
                                            updateSettings({
                                                grammarEnglishVariant: e.target
                                                    .value as AppSettings['grammarEnglishVariant'],
                                            })
                                        }
                                    >
                                        <option value="en-US">{t('settings.grammar_variant_us')}</option>
                                        <option value="en-GB">{t('settings.grammar_variant_gb')}</option>
                                    </select>
                                    <div className="text-muted text-xs" style={{ marginTop: 4 }}>
                                        {t('settings.grammar_variant_help')}
                                    </div>
                                </div>
                                <div className="form-group" style={{ gridColumn: '1 / -1' }}>
                                    <label
                                        htmlFor="setting-matchup-limit"
                                        style={{ display: 'flex', alignItems: 'center', gap: 8 }}
                                    >
                                        {t('settings.comparisons_limit_label')}
                                        <span className="badge badge-blue">
                                            {settings.comparativeMatchupLimit && settings.comparativeMatchupLimit > 0
                                                ? settings.comparativeMatchupLimit
                                                : t('settings.comparisons_limit_infinite')}
                                        </span>
                                    </label>
                                    <input
                                        id="setting-matchup-limit"
                                        type="number"
                                        min="0"
                                        placeholder={t('settings.comparisons_limit_placeholder')}
                                        value={settings.comparativeMatchupLimit || ''}
                                        onChange={(e) =>
                                            updateSettings({ comparativeMatchupLimit: parseInt(e.target.value) || 0 })
                                        }
                                        style={{ maxWidth: 200 }}
                                    />
                                    <div className="text-muted text-xs" style={{ marginTop: 4 }}>
                                        {t('settings.comparisons_limit_help')}
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Grade notification (Supabase mode only) */}
                        {dbStatus.isConnected && (
                            <div className="card" style={{ marginBottom: 24 }}>
                                <h2 style={{ marginBottom: 12 }}>
                                    {t('settings.notify_students_title', 'Student Notifications')}
                                </h2>
                                <label
                                    style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: 10,
                                        cursor: 'pointer',
                                        userSelect: 'none',
                                    }}
                                >
                                    <input
                                        type="checkbox"
                                        checked={!!settings.notifyStudentsOnGrade}
                                        onChange={(e) => updateSettings({ notifyStudentsOnGrade: e.target.checked })}
                                        style={{ accentColor: 'var(--accent)' }}
                                    />
                                    <div>
                                        <div style={{ fontWeight: 500 }}>
                                            {t('settings.notify_on_grade_label', 'Notify students when graded')}
                                        </div>
                                        <div className="text-xs text-muted" style={{ marginTop: 2 }}>
                                            {t(
                                                'settings.notify_on_grade_help',
                                                'Sends an email to the student when you save a grade. Requires SMTP to be configured in your Supabase project.'
                                            )}
                                        </div>
                                    </div>
                                </label>
                                <label
                                    style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: 10,
                                        cursor: 'pointer',
                                        userSelect: 'none',
                                        marginTop: 14,
                                    }}
                                >
                                    <input
                                        type="checkbox"
                                        checked={!!settings.notifyStudentsOnMessage}
                                        onChange={(e) => updateSettings({ notifyStudentsOnMessage: e.target.checked })}
                                        style={{ accentColor: 'var(--accent)' }}
                                    />
                                    <div>
                                        <div style={{ fontWeight: 500 }}>
                                            {t('settings.notify_on_message_label', 'Notify students on message reply')}
                                        </div>
                                        <div className="text-xs text-muted" style={{ marginTop: 2 }}>
                                            {t(
                                                'settings.notify_on_message_help',
                                                'Sends an email to the student when you reply to or start a message thread. Requires SMTP to be configured in your Supabase project.'
                                            )}
                                        </div>
                                    </div>
                                </label>
                            </div>
                        )}

                        {/* Teacher email digest (Supabase mode only, pg_cron-driven) — three independent
                            per-category opt-ins (roadmap 30.2), matching the three sources the in-app
                            Notification Center surfaces. */}
                        {dbStatus.isConnected && (
                            <div className="card" style={{ marginBottom: 24 }}>
                                <h2 style={{ marginBottom: 4 }}>{t('settings.digest_title', 'Email Digest')}</h2>
                                <div className="text-xs text-muted" style={{ marginBottom: 12 }}>
                                    {t(
                                        'settings.digest_intro',
                                        'Runs nightly via a scheduled job; requires the server-side digest job and SMTP to be set up (self-hosted deployments only, see docs/SELF_HOSTING_OPS.md).'
                                    )}
                                </div>

                                <label
                                    style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: 10,
                                        cursor: 'pointer',
                                        userSelect: 'none',
                                    }}
                                >
                                    <input
                                        type="checkbox"
                                        checked={!!settings.digestOverdueGradingEnabled}
                                        onChange={(e) =>
                                            updateSettings({ digestOverdueGradingEnabled: e.target.checked })
                                        }
                                        style={{ accentColor: 'var(--accent)' }}
                                    />
                                    <div>
                                        <div style={{ fontWeight: 500 }}>
                                            {t('settings.digest_overdue_label', 'Overdue grading')}
                                        </div>
                                        <div className="text-xs text-muted" style={{ marginTop: 2 }}>
                                            {t(
                                                'settings.digest_overdue_help',
                                                'Sends you an email when students have gone ungraded past your overdue threshold.'
                                            )}
                                        </div>
                                    </div>
                                </label>

                                <label
                                    style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: 10,
                                        cursor: 'pointer',
                                        userSelect: 'none',
                                        marginTop: 14,
                                    }}
                                >
                                    <input
                                        type="checkbox"
                                        checked={!!settings.digestUnreadMessagesEnabled}
                                        onChange={(e) =>
                                            updateSettings({ digestUnreadMessagesEnabled: e.target.checked })
                                        }
                                        style={{ accentColor: 'var(--accent)' }}
                                    />
                                    <div>
                                        <div style={{ fontWeight: 500 }}>
                                            {t('settings.digest_messages_label', 'Unread student messages')}
                                        </div>
                                        <div className="text-xs text-muted" style={{ marginTop: 2 }}>
                                            {t(
                                                'settings.digest_messages_help',
                                                'Sends you an email when students have sent messages you haven’t read yet.'
                                            )}
                                        </div>
                                    </div>
                                </label>

                                <label
                                    style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: 10,
                                        cursor: 'pointer',
                                        userSelect: 'none',
                                        marginTop: 14,
                                    }}
                                >
                                    <input
                                        type="checkbox"
                                        checked={!!settings.digestEmailEnabled}
                                        onChange={(e) => updateSettings({ digestEmailEnabled: e.target.checked })}
                                        style={{ accentColor: 'var(--accent)' }}
                                    />
                                    <div>
                                        <div style={{ fontWeight: 500 }}>
                                            {t('settings.digest_label', 'Pending moderation disputes')}
                                        </div>
                                        <div className="text-xs text-muted" style={{ marginTop: 2 }}>
                                            {t(
                                                'settings.digest_help',
                                                'Sends you an email when you have pending second-marker disputes on the Moderation Queue.'
                                            )}
                                        </div>
                                    </div>
                                </label>
                            </div>
                        )}

                        {/* Default sharing of rubrics, tests and their folders (migration 095) */}
                        <div className="card" style={{ marginBottom: 24 }}>
                            <div className="card-header">
                                <h2>{t('sharing.settings_title')}</h2>
                            </div>
                            <p className="text-muted text-sm" style={{ marginTop: 0 }}>
                                {t('sharing.settings_desc')}
                            </p>
                            <SharingControl
                                value={settings.materialSharing ?? PRIVATE_SHARING}
                                onChange={(next) => updateSettings({ materialSharing: next ?? PRIVATE_SHARING })}
                            />
                        </div>

                        {/* Overdue Reminder Threshold */}
                        <div className="card" style={{ marginBottom: 24 }}>
                            <div className="card-header">
                                <h2>{t('settings.overdue_reminder')}</h2>
                            </div>
                            <div className="form-group">
                                <label htmlFor="setting-overdue-threshold">
                                    {t('settings.overdue_threshold_label')}
                                </label>
                                <input
                                    id="setting-overdue-threshold"
                                    type="number"
                                    min="1"
                                    max="365"
                                    value={settings.overdueReminderThreshold ?? 7}
                                    onChange={(e) =>
                                        updateSettings({
                                            overdueReminderThreshold: Math.max(1, parseInt(e.target.value) || 7),
                                        })
                                    }
                                    style={{ maxWidth: 120 }}
                                />
                                <div className="text-muted text-xs" style={{ marginTop: 4 }}>
                                    {t('settings.overdue_threshold_help')}
                                </div>
                            </div>
                        </div>

                        <StandardsKeyCard />

                        <MasteryTargetsCard />

                        {/* Comment Bank */}
                        <div
                            className="card"
                            style={{
                                marginBottom: 24,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                            }}
                        >
                            <div>
                                <h2 style={{ margin: 0 }}>{t('settings.comment_bank')}</h2>
                                <p className="text-muted text-sm" style={{ marginTop: 4 }}>
                                    {t('settings.comment_bank_help').replace('{{count}}', String(commentBank.length))}
                                </p>
                            </div>
                            <button className="btn btn-secondary" onClick={() => setShowCommentBank(true)}>
                                <MessageSquare size={16} aria-hidden="true" /> {t('settings.action_manage_comments')}
                            </button>
                        </div>

                        <GradeScalesCard />

                        <MasteryColorsCard />

                        <ExportTemplatesCard />

                        <BackupExportCard />
                    </>
                )}

                {/* ── ADMINISTRATION TAB ───────────────────────────────────────── */}
                {activeTab === 'administration' && (
                    <>
                        {/* Gate: non-admin sees lock screen */}
                        {!isAdmin ? (
                            <div className="card">
                                <div className="admin-locked-card">
                                    <Lock size={40} style={{ color: 'var(--text-dim)' }} aria-hidden="true" />
                                    <h2 style={{ margin: 0 }}>{t('settings.admin_access_required')}</h2>
                                    <p className="text-muted text-sm" style={{ maxWidth: 400 }}>
                                        {t('settings.admin_access_desc')}
                                    </p>
                                    {settings.adminPin ? (
                                        <div
                                            style={{
                                                display: 'flex',
                                                flexDirection: 'column',
                                                gap: 10,
                                                width: '100%',
                                                maxWidth: 300,
                                            }}
                                        >
                                            <div className="form-group" style={{ marginBottom: 0 }}>
                                                <label htmlFor="admin-unlock-pin">
                                                    {t('settings.admin_password_label')}
                                                </label>
                                                <div style={{ display: 'flex', gap: 8 }}>
                                                    <input
                                                        id="admin-unlock-pin"
                                                        type={showPin ? 'text' : 'password'}
                                                        value={pinInput}
                                                        onChange={(e) => {
                                                            setPinInput(e.target.value);
                                                            setPinError(false);
                                                        }}
                                                        onKeyDown={(e) => {
                                                            if (e.key === 'Enter') {
                                                                void confirmPinAndSwitch('admin');
                                                            }
                                                        }}
                                                        placeholder={t('tooltips.enter_admin_password')}
                                                        aria-invalid={pinError ? 'true' : undefined}
                                                        style={{ flex: 1 }}
                                                        autoFocus
                                                    />
                                                    <button
                                                        className="btn btn-ghost btn-icon btn-sm"
                                                        onClick={() => setShowPin((p) => !p)}
                                                        aria-label={
                                                            showPin
                                                                ? t('settings.admin_hide_password')
                                                                : t('settings.admin_show_password')
                                                        }
                                                    >
                                                        {showPin ? <EyeOff size={14} /> : <Eye size={14} />}
                                                    </button>
                                                </div>
                                                {pinError && (
                                                    <div
                                                        className="text-xs"
                                                        style={{ color: 'var(--red-text)', marginTop: 4 }}
                                                    >
                                                        {t('settings.admin_incorrect_password')}
                                                    </div>
                                                )}
                                            </div>
                                            <button
                                                className="btn btn-primary"
                                                onClick={() => void confirmPinAndSwitch('admin')}
                                            >
                                                <Shield size={15} aria-hidden="true" /> {t('settings.admin_switch_to')}
                                            </button>
                                        </div>
                                    ) : (
                                        <button className="btn btn-primary" onClick={() => applyRoleSwitch('admin')}>
                                            <Shield size={15} aria-hidden="true" /> {t('settings.admin_switch_to')}
                                        </button>
                                    )}
                                </div>
                            </div>
                        ) : (
                            <>
                                {/* Admin Dashboard link */}
                                <div
                                    className="card"
                                    style={{ marginBottom: 24, display: 'flex', alignItems: 'center', gap: 16 }}
                                >
                                    <Shield
                                        size={20}
                                        style={{ color: 'var(--accent-text)', flexShrink: 0 }}
                                        aria-hidden="true"
                                    />
                                    <div style={{ flex: 1 }}>
                                        <div style={{ fontWeight: 600, marginBottom: 2 }}>{t('admin.title')}</div>
                                        <p className="text-muted text-sm" style={{ margin: 0 }}>
                                            {t('settings.admin_card_desc')}
                                        </p>
                                    </div>
                                    <Link
                                        to="/admin"
                                        className="btn btn-primary btn-sm"
                                        style={{ textDecoration: 'none', flexShrink: 0 }}
                                    >
                                        {t('settings.open_admin_dashboard', 'Open')}
                                    </Link>
                                </div>

                                <BackupRestoreCard />

                                {/* Dev-only: seed demo data for design/UX review — never shown in production builds */}
                                {import.meta.env.DEV && (
                                    <div className="card" style={{ marginBottom: 24 }}>
                                        <h2 style={{ marginBottom: 16 }}>{t('settings.dev_sample_title')}</h2>
                                        <button className="btn btn-secondary" onClick={handleLoadSampleData}>
                                            <Sparkles size={16} aria-hidden="true" /> {t('settings.dev_sample_load')}
                                        </button>
                                        <p className="text-muted text-sm" style={{ marginTop: 12 }}>
                                            {t('settings.dev_sample_desc')}
                                        </p>
                                    </div>
                                )}

                                <AdminPasswordCard />

                                {/* Role management summary */}
                                <div className="card">
                                    <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 16 }}>
                                        <User size={20} style={{ color: 'var(--accent-text)' }} aria-hidden="true" />
                                        <h2 style={{ margin: 0 }}>{t('settings.role_reference')}</h2>
                                    </div>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                                        {(['admin', 'teacher', 'student'] as UserRole[]).map((r) => (
                                            <div
                                                key={r}
                                                style={{
                                                    display: 'flex',
                                                    alignItems: 'flex-start',
                                                    gap: 12,
                                                    padding: '12px 14px',
                                                    background: 'var(--bg-elevated)',
                                                    borderRadius: 10,
                                                    border:
                                                        role === r
                                                            ? '1.5px solid var(--accent)'
                                                            : '1px solid var(--border)',
                                                }}
                                            >
                                                <span
                                                    className={`role-badge ${ROLE_META[r].badgeClass}`}
                                                    style={{ flexShrink: 0, marginTop: 1 }}
                                                >
                                                    {ROLE_META[r].icon} {t(ROLE_META[r].labelKey)}
                                                </span>
                                                <p className="text-muted text-sm" style={{ margin: 0 }}>
                                                    {t(ROLE_META[r].descriptionKey)}
                                                </p>
                                                {role === r && (
                                                    <span
                                                        className="badge badge-blue"
                                                        style={{ marginLeft: 'auto', flexShrink: 0 }}
                                                    >
                                                        {t('settings.role_current')}
                                                    </span>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </>
                        )}
                    </>
                )}
            </div>

            {/* ── Modals & dialogs ─────────────────────────────────────────── */}

            {showCommentBank && <CommentBankModal onClose={() => setShowCommentBank(false)} />}

            {/* Role-switch password dialog */}
            {showPinDialog && (
                <Modal
                    titleId="pin-dialog-title"
                    onClose={() => {
                        setShowPinDialog(false);
                        setPinInput('');
                        setPinError(false);
                    }}
                    maxWidth={380}
                >
                    <div className="modal-header">
                        <h3 id="pin-dialog-title" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                            <Shield size={16} style={{ color: 'var(--accent-text)' }} aria-hidden="true" />{' '}
                            {t('settings.admin_switch_to')}
                        </h3>
                        <button
                            className="btn btn-ghost btn-icon btn-sm"
                            onClick={() => {
                                setShowPinDialog(false);
                                setPinInput('');
                                setPinError(false);
                            }}
                            aria-label={t('common.close')}
                        >
                            ✕
                        </button>
                    </div>
                    <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 14 }}>
                        <p className="text-muted text-sm" style={{ margin: 0 }}>
                            {t('settings.admin_pin_dialog_desc')}
                        </p>
                        <div className="form-group" style={{ marginBottom: 0 }}>
                            <label htmlFor="pin-dialog-input">{t('settings.admin_password_label')}</label>
                            <div style={{ display: 'flex', gap: 8 }}>
                                <input
                                    id="pin-dialog-input"
                                    type={showPin ? 'text' : 'password'}
                                    value={pinInput}
                                    onChange={(e) => {
                                        setPinInput(e.target.value);
                                        setPinError(false);
                                    }}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') confirmPinAndSwitch();
                                    }}
                                    aria-invalid={pinError ? 'true' : undefined}
                                    aria-describedby={pinError ? 'pin-error' : undefined}
                                    style={{ flex: 1 }}
                                    autoFocus
                                />
                                <button
                                    className="btn btn-ghost btn-icon btn-sm"
                                    onClick={() => setShowPin((p) => !p)}
                                    aria-label={
                                        showPin ? t('settings.admin_hide_password') : t('settings.admin_show_password')
                                    }
                                >
                                    {showPin ? <EyeOff size={14} /> : <Eye size={14} />}
                                </button>
                            </div>
                            {pinError && (
                                <div
                                    id="pin-error"
                                    className="text-xs"
                                    style={{ color: 'var(--red-text)', marginTop: 4 }}
                                >
                                    {t('settings.admin_pin_incorrect')}
                                </div>
                            )}
                        </div>
                        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                            <button
                                className="btn btn-ghost"
                                onClick={() => {
                                    setShowPinDialog(false);
                                    setPinInput('');
                                    setPinError(false);
                                }}
                            >
                                {t('common.cancel')}
                            </button>
                            <button className="btn btn-primary" onClick={() => void confirmPinAndSwitch()}>
                                <Shield size={14} aria-hidden="true" /> {t('common.confirm')}
                            </button>
                        </div>
                    </div>
                </Modal>
            )}
        </>
    );
}
