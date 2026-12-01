import React, { useRef, useState } from 'react';
import { Download, Plus, RotateCcw, Trash2, Upload } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { saveAs } from 'file-saver';
import { useSettings } from '../../context/AppContext';
import { getVocabThemeCategories } from '../../data/vocabThemes';
import {
    addVocabCategory,
    addVocabTheme,
    parseVocabThemesJson,
    removeVocabCategory,
    removeVocabTheme,
    updateVocabCategory,
    updateVocabTheme,
} from '../../utils/vocabThemeEdit';
import type { VocabThemeCategory } from '../../types';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { useConfirm } from '../../hooks/useConfirm';
import { useToast } from '../../hooks/useToast';

/** Commits on blur rather than per keystroke, so typing a name doesn't sync a settings write per letter. */
function CommitInput({
    value,
    onCommit,
    label,
    placeholder,
}: {
    value: string;
    onCommit: (next: string) => void;
    label: string;
    placeholder?: string;
}) {
    return (
        <input
            key={value}
            className="input"
            aria-label={label}
            placeholder={placeholder}
            defaultValue={value}
            style={{ width: '100%', minWidth: 0 }}
            onBlur={(e) => {
                const next = e.target.value.trim();
                if (next && next !== value) onCommit(next);
                else e.target.value = value;
            }}
        />
    );
}

function AddRow({
    placeholder,
    buttonLabel,
    onAdd,
}: {
    placeholder: string;
    buttonLabel: string;
    onAdd: (name: string) => void;
}) {
    const [name, setName] = useState('');
    const submit = () => {
        if (!name.trim()) return;
        onAdd(name);
        setName('');
    };
    return (
        <div style={{ display: 'flex', gap: 8 }}>
            <input
                className="input"
                aria-label={placeholder}
                placeholder={placeholder}
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => {
                    if (e.key === 'Enter') submit();
                }}
                style={{ flex: 1, minWidth: 0 }}
            />
            <button type="button" className="btn btn-secondary btn-sm" onClick={submit} disabled={!name.trim()}>
                <Plus size={14} aria-hidden="true" /> {buttonLabel}
            </button>
        </div>
    );
}

export default function VocabThemesSettings() {
    const { t } = useTranslation();
    const { settings, updateSettings } = useSettings();
    const { confirm, dialogProps } = useConfirm();
    const { showToast } = useToast();
    const fileRef = useRef<HTMLInputElement>(null);

    const categories = getVocabThemeCategories(settings.vocabThemes);
    const isCustom = settings.vocabThemes !== undefined;
    const save = (next: VocabThemeCategory[]) => updateSettings({ vocabThemes: next });

    async function handleReset() {
        const ok = await confirm({
            title: t('settings.vocab_themes_reset'),
            message: t('settings.vocab_themes_reset_confirm'),
            confirmLabel: t('settings.vocab_themes_reset'),
        });
        if (ok) updateSettings({ vocabThemes: undefined });
    }

    function handleExport() {
        const json = JSON.stringify({ vocabThemes: categories }, null, 2);
        saveAs(new Blob([json], { type: 'application/json' }), 'vocabulary-themes.json');
    }

    async function handleImport(file: File | undefined) {
        if (!file) return;
        const parsed = parseVocabThemesJson(await file.text());
        if (!parsed) {
            showToast(t('settings.vocab_themes_import_invalid'), 'error');
            return;
        }
        save(parsed);
        showToast(t('settings.vocab_themes_import_success', { count: parsed.length }), 'success');
    }

    return (
        <div className="card" style={{ marginBottom: 24 }}>
            <div className="card-header">
                <div>
                    <h2 style={{ margin: 0 }}>{t('settings.vocab_themes_title')}</h2>
                    <p className="text-muted text-sm" style={{ marginTop: 4, marginBottom: 0 }}>
                        {t('settings.vocab_themes_help')}
                    </p>
                    {!isCustom && (
                        <p className="text-muted text-xs" style={{ marginTop: 4, marginBottom: 0 }}>
                            {t('settings.vocab_themes_using_defaults')}
                        </p>
                    )}
                </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 12 }}>
                {categories.map((cat) => (
                    <div
                        key={cat.id}
                        style={{
                            border: '1px solid var(--border)',
                            borderLeft: `4px solid ${cat.color}`,
                            borderRadius: 8,
                            padding: 12,
                        }}
                    >
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                            <input
                                type="color"
                                aria-label={t('settings.vocab_category_color', { name: cat.labelEn })}
                                value={cat.color}
                                onChange={(e) =>
                                    save(updateVocabCategory(categories, cat.id, { color: e.target.value }))
                                }
                                style={{ width: 32, height: 32, padding: 0, border: 'none', background: 'none' }}
                            />
                            <div style={{ flex: '1 1 160px' }}>
                                <CommitInput
                                    value={cat.labelEn}
                                    label={t('settings.vocab_category_name', { name: cat.labelEn })}
                                    onCommit={(labelEn) => save(updateVocabCategory(categories, cat.id, { labelEn }))}
                                />
                            </div>
                            <div style={{ flex: '1 1 160px' }}>
                                <CommitInput
                                    value={cat.labelNl}
                                    label={t('settings.vocab_category_name_nl', { name: cat.labelEn })}
                                    placeholder={t('settings.vocab_name_nl_placeholder')}
                                    onCommit={(labelNl) => save(updateVocabCategory(categories, cat.id, { labelNl }))}
                                />
                            </div>
                            <button
                                type="button"
                                className="btn btn-ghost btn-sm btn-icon"
                                aria-label={t('settings.vocab_category_remove', { name: cat.labelEn })}
                                onClick={() => save(removeVocabCategory(categories, cat.id))}
                            >
                                <Trash2 size={14} />
                            </button>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, margin: '10px 0 10px 40px' }}>
                            {cat.items.map((item) => (
                                <div key={item.id} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                                    <CommitInput
                                        value={item.labelEn}
                                        label={t('settings.vocab_theme_name', { name: item.labelEn })}
                                        onCommit={(labelEn) => save(updateVocabTheme(categories, item.id, { labelEn }))}
                                    />
                                    <CommitInput
                                        value={item.labelNl}
                                        label={t('settings.vocab_theme_name_nl', { name: item.labelEn })}
                                        placeholder={t('settings.vocab_name_nl_placeholder')}
                                        onCommit={(labelNl) => save(updateVocabTheme(categories, item.id, { labelNl }))}
                                    />
                                    <button
                                        type="button"
                                        className="btn btn-ghost btn-sm btn-icon"
                                        aria-label={t('settings.vocab_theme_remove', { name: item.labelEn })}
                                        onClick={() => save(removeVocabTheme(categories, item.id))}
                                    >
                                        <Trash2 size={14} />
                                    </button>
                                </div>
                            ))}
                        </div>
                        <div style={{ marginLeft: 40 }}>
                            <AddRow
                                placeholder={t('settings.vocab_theme_add_placeholder', { name: cat.labelEn })}
                                buttonLabel={t('settings.vocab_theme_add')}
                                onAdd={(name) => save(addVocabTheme(categories, cat.id, name))}
                            />
                        </div>
                    </div>
                ))}
            </div>

            <div style={{ marginTop: 16 }}>
                <AddRow
                    placeholder={t('settings.vocab_category_add_placeholder')}
                    buttonLabel={t('settings.vocab_category_add')}
                    onAdd={(name) => save(addVocabCategory(categories, name))}
                />
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 16 }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={handleExport}>
                    <Download size={14} aria-hidden="true" /> {t('settings.vocab_themes_export')}
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => fileRef.current?.click()}>
                    <Upload size={14} aria-hidden="true" /> {t('settings.vocab_themes_import')}
                </button>
                <input
                    ref={fileRef}
                    type="file"
                    accept="application/json,.json"
                    aria-label={t('settings.vocab_themes_import_file')}
                    hidden
                    onChange={(e) => {
                        void handleImport(e.target.files?.[0]);
                        e.target.value = '';
                    }}
                />
                {isCustom && (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={handleReset}>
                        <RotateCcw size={14} aria-hidden="true" /> {t('settings.vocab_themes_reset')}
                    </button>
                )}
            </div>
            <ConfirmDialog {...dialogProps} />
        </div>
    );
}
