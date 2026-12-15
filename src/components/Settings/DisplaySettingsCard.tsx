import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useStoreActions, useStoreSelector } from '../../context/useStore';
import { resolveUserRole } from '../../utils/userRole';
import { THEME_BUNDLES, ACCENT_PRESETS } from '../../data/themes';

export default function DisplaySettingsCard() {
    const { t } = useTranslation();
    const settings = useStoreSelector((s) => s.settings);
    const { updateSettings } = useStoreActions();
    const role = resolveUserRole(settings.userRole);
    const isUserPlus = role === 'admin' || role === 'teacher';
    const [accentInput, setAccentInput] = useState(settings.accentColor || '#37b49c');
    const [accentError, setAccentError] = useState(false);

    function handleAccentChange(val: string) {
        setAccentInput(val);
        const valid = /^#[0-9A-Fa-f]{6}$/.test(val);
        setAccentError(!valid);
        if (valid) updateSettings({ accentColor: val, colorPreset: undefined });
    }

    return (
        <>
            {/* Display */}
            <div data-tour="set-display" className="card" style={{ marginBottom: 24 }}>
                <h2 className="card-heading" style={{ marginBottom: 16 }}>
                    {t('settings.general')}
                </h2>
                <div className="grid-2" style={{ gap: 16 }}>
                    <div className="form-group">
                        <label htmlFor="setting-theme">{t('settings.theme')}</label>
                        <select
                            id="setting-theme"
                            value={settings.theme}
                            onChange={(e) => updateSettings({ theme: e.target.value as 'light' | 'dark' })}
                        >
                            <option value="dark">{t('settings.theme_dark')}</option>
                            <option value="light">{t('settings.theme_light')}</option>
                        </select>
                    </div>
                    {isUserPlus && (
                        <div className="form-group">
                            <label htmlFor="setting-accent-text">{t('settings.accent_color_label')}</label>
                            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                                <input
                                    type="color"
                                    aria-label={t('settings.accent_color_label') + ' (picker)'}
                                    value={/^#[0-9A-Fa-f]{6}$/.test(accentInput) ? accentInput : '#37b49c'}
                                    onChange={(e) => handleAccentChange(e.target.value)}
                                    style={{
                                        width: 36,
                                        height: 32,
                                        padding: 2,
                                        border: '1px solid var(--border)',
                                        borderRadius: 5,
                                    }}
                                />
                                <input
                                    id="setting-accent-text"
                                    type="text"
                                    value={accentInput}
                                    onChange={(e) => handleAccentChange(e.target.value)}
                                    aria-describedby={accentError ? 'accent-error' : undefined}
                                    aria-invalid={accentError ? 'true' : undefined}
                                    style={{
                                        width: 100,
                                        borderColor: accentError ? 'var(--red)' : undefined,
                                    }}
                                />
                            </div>
                            {accentError && (
                                <div
                                    id="accent-error"
                                    className="text-xs"
                                    style={{ color: 'var(--red-text)', marginTop: 4 }}
                                >
                                    {t('settings.accent_color_invalid')}
                                </div>
                            )}
                            <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                                {ACCENT_PRESETS.map(({ id, color }) => (
                                    <button
                                        key={id}
                                        title={t(`settings.preset_${id}`, id)}
                                        aria-label={`${t('settings.accent_color_label')}: ${t(`settings.preset_${id}`, id)}`}
                                        onClick={() => handleAccentChange(color)}
                                        style={{
                                            width: 22,
                                            height: 22,
                                            borderRadius: '50%',
                                            background: color,
                                            border:
                                                accentInput === color && !settings.colorPreset
                                                    ? '2.5px solid var(--text)'
                                                    : '2px solid transparent',
                                            cursor: 'pointer',
                                            padding: 0,
                                            boxShadow:
                                                accentInput === color && !settings.colorPreset
                                                    ? `0 0 0 1px ${color}`
                                                    : 'none',
                                            transition: 'border 0.15s',
                                        }}
                                    />
                                ))}
                            </div>
                        </div>
                    )}
                    {isUserPlus && (
                        <div className="form-group" style={{ gridColumn: '1 / -1' }}>
                            <label>{t('settings.theme_bundles_label')}</label>
                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
                                {THEME_BUNDLES.map((bundle) => {
                                    const active = settings.colorPreset === bundle.id;
                                    return (
                                        <button
                                            key={bundle.id}
                                            title={t(`settings.theme_bundle_${bundle.id}`)}
                                            onClick={() => {
                                                updateSettings({
                                                    accentColor: bundle.accentColor,
                                                    uiFontFamily: bundle.uiFontFamily,
                                                    colorPreset: bundle.id,
                                                    defaultFormat: {
                                                        ...settings.defaultFormat,
                                                        fontFamily: bundle.exportFontFamily,
                                                        headerColor: bundle.exportHeaderColor,
                                                    },
                                                });
                                                setAccentInput(bundle.accentColor);
                                                setAccentError(false);
                                            }}
                                            style={{
                                                display: 'flex',
                                                alignItems: 'center',
                                                gap: 8,
                                                padding: '6px 12px',
                                                borderRadius: 8,
                                                border: active
                                                    ? `2px solid ${bundle.accentColor}`
                                                    : '2px solid var(--border)',
                                                background: active ? `${bundle.accentColor}15` : 'var(--bg-elevated)',
                                                cursor: 'pointer',
                                                fontFamily: `'${bundle.uiFontFamily}', system-ui, sans-serif`,
                                                fontSize: '0.85rem',
                                                fontWeight: active ? 700 : 500,
                                                color: active ? bundle.accentColor : 'var(--text)',
                                                transition: 'all 0.15s',
                                            }}
                                        >
                                            <span
                                                style={{
                                                    width: 12,
                                                    height: 12,
                                                    borderRadius: '50%',
                                                    background: bundle.accentColor,
                                                    flexShrink: 0,
                                                }}
                                            />
                                            {t(`settings.theme_bundle_${bundle.id}`)}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                    {isUserPlus && (
                        <div className="form-group">
                            <label htmlFor="setting-ui-font">{t('settings.ui_font_label')}</label>
                            <select
                                id="setting-ui-font"
                                value={settings.uiFontFamily || 'Inter'}
                                onChange={(e) =>
                                    updateSettings({
                                        uiFontFamily: e.target.value as import('../../types').UiFontFamily,
                                    })
                                }
                                style={{
                                    fontFamily: settings.uiFontFamily
                                        ? `'${settings.uiFontFamily}', system-ui, sans-serif`
                                        : undefined,
                                }}
                            >
                                {[
                                    { key: 'Inter', label: 'Inter (default)' },
                                    { key: 'Nunito', label: 'Nunito — friendly, rounded' },
                                    { key: 'Source Sans 3', label: 'Source Sans 3 — clean, neutral' },
                                    { key: 'Lato', label: 'Lato — professional' },
                                    { key: 'Roboto', label: 'Roboto — modern' },
                                ].map(({ key, label }) => (
                                    <option key={key} value={key}>
                                        {label}
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}
                </div>
            </div>
        </>
    );
}
