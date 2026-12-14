import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Save, Trash2, AlertCircle, Lock, Eye, EyeOff } from 'lucide-react';
import { useStoreActions, useStoreSelector } from '../../context/useStore';
import { useToast } from '../../hooks/useToast';
import { hashPin, verifyPin } from '../../utils/pinHash';

export default function AdminPasswordCard() {
    const { t } = useTranslation();
    const { showToast } = useToast();
    const settings = useStoreSelector((s) => s.settings);
    const { updateSettings } = useStoreActions();
    // Admin password management (in Administration tab)
    type PinSetupMode = 'idle' | 'setting' | 'changing' | 'removing';
    const [pinSetupMode, setPinSetupMode] = useState<PinSetupMode>('idle');
    const [newPin, setNewPin] = useState('');
    const [confirmPin, setConfirmPin] = useState('');
    const [currentPinVerify, setCurrentPinVerify] = useState('');
    const [pinSetupError, setPinSetupError] = useState('');
    const [showNewPin, setShowNewPin] = useState(false);

    // ─── Admin password helpers ──────────────────────────────────────────────────

    async function handleSaveNewPin() {
        if (!newPin) {
            setPinSetupError(t('settings.admin_err_empty'));
            return;
        }
        if (newPin !== confirmPin) {
            setPinSetupError(t('settings.admin_err_mismatch'));
            return;
        }
        if (pinSetupMode === 'changing') {
            /* v8 ignore next -- the Change button only renders when adminPin is set */
            const ok = await verifyPin(currentPinVerify, settings.adminPin ?? '');
            if (!ok) {
                setPinSetupError(t('settings.admin_err_current'));
                return;
            }
        }
        updateSettings({ adminPin: await hashPin(newPin) });
        showToast(t('settings.admin_password_saved'), 'success');
        resetPinSetup();
    }

    async function handleRemovePin() {
        /* v8 ignore next -- the Remove button only renders when adminPin is set */
        const ok = await verifyPin(currentPinVerify, settings.adminPin ?? '');
        if (!ok) {
            setPinSetupError(t('settings.admin_err_current'));
            return;
        }
        updateSettings({ adminPin: undefined });
        showToast(t('settings.admin_password_removed'), 'info');
        resetPinSetup();
    }

    function resetPinSetup() {
        setPinSetupMode('idle');
        setNewPin('');
        setConfirmPin('');
        setCurrentPinVerify('');
        setPinSetupError('');
    }
    return (
        <>
            {/* Admin password */}
            <div className="card" style={{ marginBottom: 24, borderLeft: '4px solid var(--accent)' }}>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 16 }}>
                    <Lock size={20} style={{ color: 'var(--accent-text)' }} aria-hidden="true" />
                    <div>
                        <h2 style={{ margin: 0 }}>{t('settings.admin_password_heading')}</h2>
                        <p className="text-muted text-xs" style={{ marginTop: 2 }}>
                            {settings.adminPin ? t('settings.admin_pw_set_desc') : t('settings.admin_pw_none_desc')}
                        </p>
                    </div>
                    {settings.adminPin && (
                        <span className="badge badge-green" style={{ marginLeft: 'auto' }}>
                            {t('settings.admin_protected')}
                        </span>
                    )}
                </div>

                {pinSetupMode === 'idle' ? (
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        {!settings.adminPin ? (
                            <button
                                className="btn btn-primary btn-sm"
                                onClick={() => {
                                    setPinSetupMode('setting');
                                    setPinSetupError('');
                                }}
                            >
                                <Lock size={14} aria-hidden="true" /> {t('settings.admin_set_password')}
                            </button>
                        ) : (
                            <>
                                <button
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => {
                                        setPinSetupMode('changing');
                                        setPinSetupError('');
                                    }}
                                >
                                    <Save size={14} aria-hidden="true" /> {t('settings.admin_change_password')}
                                </button>
                                <button
                                    className="btn btn-ghost btn-sm"
                                    style={{ color: 'var(--red-text)' }}
                                    onClick={() => {
                                        setPinSetupMode('removing');
                                        setPinSetupError('');
                                    }}
                                >
                                    <Trash2 size={14} aria-hidden="true" /> {t('settings.admin_remove_password')}
                                </button>
                            </>
                        )}
                    </div>
                ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxWidth: 340 }}>
                        <h3 style={{ margin: 0, fontSize: '0.9rem' }}>
                            {pinSetupMode === 'setting'
                                ? t('settings.admin_set_password_title')
                                : pinSetupMode === 'changing'
                                  ? t('settings.admin_change_password_title')
                                  : t('settings.admin_remove_password_title')}
                        </h3>

                        {(pinSetupMode === 'changing' || pinSetupMode === 'removing') && (
                            <div className="form-group" style={{ marginBottom: 0 }}>
                                <label htmlFor="admin-current-pin">{t('settings.admin_current_password')}</label>
                                <input
                                    id="admin-current-pin"
                                    type="password"
                                    value={currentPinVerify}
                                    onChange={(e) => {
                                        setCurrentPinVerify(e.target.value);
                                        setPinSetupError('');
                                    }}
                                    autoComplete="current-password"
                                    autoFocus
                                />
                            </div>
                        )}

                        {pinSetupMode !== 'removing' && (
                            <>
                                <div className="form-group" style={{ marginBottom: 0 }}>
                                    <label htmlFor="admin-new-pin">{t('settings.admin_new_password')}</label>
                                    <div style={{ display: 'flex', gap: 8 }}>
                                        <input
                                            id="admin-new-pin"
                                            type={showNewPin ? 'text' : 'password'}
                                            value={newPin}
                                            onChange={(e) => {
                                                setNewPin(e.target.value);
                                                setPinSetupError('');
                                            }}
                                            autoComplete="new-password"
                                            autoFocus={pinSetupMode === 'setting'}
                                            style={{ flex: 1 }}
                                        />
                                        <button
                                            className="btn btn-ghost btn-icon btn-sm"
                                            onClick={() => setShowNewPin((p) => !p)}
                                            aria-label={
                                                showNewPin
                                                    ? t('settings.admin_hide_password')
                                                    : t('settings.admin_show_password')
                                            }
                                        >
                                            {showNewPin ? <EyeOff size={14} /> : <Eye size={14} />}
                                        </button>
                                    </div>
                                </div>
                                <div className="form-group" style={{ marginBottom: 0 }}>
                                    <label htmlFor="admin-confirm-pin">{t('settings.admin_confirm_password')}</label>
                                    <input
                                        id="admin-confirm-pin"
                                        type="password"
                                        value={confirmPin}
                                        onChange={(e) => {
                                            setConfirmPin(e.target.value);
                                            setPinSetupError('');
                                        }}
                                        autoComplete="new-password"
                                    />
                                </div>
                            </>
                        )}

                        {pinSetupError && (
                            <div className="text-xs" style={{ color: 'var(--red-text)' }}>
                                {pinSetupError}
                            </div>
                        )}

                        <p className="text-muted text-xs">
                            <AlertCircle
                                size={11}
                                style={{
                                    display: 'inline',
                                    verticalAlign: 'middle',
                                    marginRight: 4,
                                }}
                                aria-hidden="true"
                            />
                            {t('settings.admin_pw_disclaimer')}
                        </p>

                        <div style={{ display: 'flex', gap: 8 }}>
                            <button className="btn btn-ghost btn-sm" onClick={resetPinSetup}>
                                {t('common.cancel')}
                            </button>
                            {pinSetupMode === 'removing' ? (
                                <button className="btn btn-danger btn-sm" onClick={handleRemovePin}>
                                    {t('settings.admin_remove_password')}
                                </button>
                            ) : (
                                <button className="btn btn-primary btn-sm" onClick={handleSaveNewPin}>
                                    {t('settings.admin_save_password')}
                                </button>
                            )}
                        </div>
                    </div>
                )}
            </div>
        </>
    );
}
