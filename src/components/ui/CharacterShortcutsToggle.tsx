import { useTranslation } from 'react-i18next';
import { useSettings } from '../../context/AppContext';
import { characterKeyShortcutsEnabled } from '../../utils/characterKeyShortcuts';

/** The WCAG 2.1.4 switch, shown in Settings and next to every list of single-key shortcuts. */
export default function CharacterShortcutsToggle() {
    const { t } = useTranslation();
    const { settings, updateSettings } = useSettings();
    return (
        <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, cursor: 'pointer', userSelect: 'none' }}>
            <input
                type="checkbox"
                data-testid="character-shortcuts-toggle"
                checked={characterKeyShortcutsEnabled(settings)}
                onChange={(e) => updateSettings({ characterKeyShortcuts: e.target.checked })}
                style={{ accentColor: 'var(--accent)', marginTop: 3 }}
            />
            <div>
                <div style={{ fontWeight: 500 }}>{t('settings.character_shortcuts_label')}</div>
                <div className="text-xs text-muted" style={{ marginTop: 2 }}>
                    {t('settings.character_shortcuts_help')}
                </div>
            </div>
        </label>
    );
}
