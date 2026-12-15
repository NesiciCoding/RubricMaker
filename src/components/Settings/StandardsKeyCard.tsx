import { useTranslation, Trans } from 'react-i18next';
import { AlertCircle, ExternalLink, Key } from 'lucide-react';
import { useSettings } from '../../context/AppContext';
import { STANDARDS_KEY_SECTION_ID } from '../../utils/standardsKeyLink';

/**
 * The Common Standards Project API key. It is stored in the teacher's own settings, so every
 * teacher sets it here rather than an administrator setting it once for the school.
 */
export default function StandardsKeyCard() {
    const { t } = useTranslation();
    const { settings, updateSettings } = useSettings();

    return (
        <div
            className="card"
            id={STANDARDS_KEY_SECTION_ID}
            style={{ borderLeft: '4px solid var(--accent)', scrollMarginTop: 80 }}
        >
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 16 }}>
                <Key size={20} style={{ color: 'var(--accent-text)' }} aria-hidden="true" />
                <h2 style={{ margin: 0 }}>{t('settings.standards_integration')}</h2>
            </div>
            <p className="text-muted text-sm" style={{ marginBottom: 16 }}>
                <Trans i18nKey="settings.standards_help_1">
                    To link standards (CCSS, NGSS, etc.) from the <strong>Common Standards Project</strong>, you need a
                    free API key.
                </Trans>
            </p>
            <div className="form-group">
                <label htmlFor="settings-standards-key">{t('settings.standards_api_key')}</label>
                <input
                    id="settings-standards-key"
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
                            commonstandardsproject.com/developers <ExternalLink size={10} aria-hidden="true" />
                        </a>
                    </li>
                    <li>{t('settings.standards_setup_2')}</li>
                    <li>
                        <Trans i18nKey="settings.standards_setup_3" values={{ origin: window.location.origin }}>
                            <strong>Important:</strong> Add this app's URL (<code>{window.location.origin}</code>) to
                            the <strong>Allowed Origins</strong> list on their dashboard, or requests will be blocked by
                            CORS.
                        </Trans>
                    </li>
                </ol>
            </div>
        </div>
    );
}
