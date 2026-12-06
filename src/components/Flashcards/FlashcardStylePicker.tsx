import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronRight, RotateCcw } from 'lucide-react';
import type { FlashcardStyle, FlashcardStyleFont, FlashcardStylePresetId } from '../../types';
import { FLASHCARD_STYLE_FONTS, FLASHCARD_STYLE_PRESETS, getFlashcardStylePreset } from '../../data/flashcardStyles';
import {
    flashcardFontStack,
    flashcardStyleContrast,
    flashcardSurfaceStyle,
    isFlashcardStyleEdited,
} from '../../utils/flashcardStyle';
import { AA_NORMAL, AAA_NORMAL } from '../../utils/contrastCheck';

export interface FlashcardStylePickerProps {
    /** The deck's resolved style. */
    value: FlashcardStyle;
    onChange: (style: FlashcardStyle) => void;
}

/** Starting colours when a teacher leaves the theme colours on a card that had none of its own. */
const CUSTOM_COLOR_SEED = { background: '#ffffff', text: '#1e293b', accent: '#4f46e5' };

const label = { fontWeight: 600 } as const;
const field = { display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 } as const;

/** Preset card looks plus the settings each one is made of, editable per deck. */
export default function FlashcardStylePicker({ value, onChange }: FlashcardStylePickerProps) {
    const { t } = useTranslation();
    const id = useId();
    const [open, setOpen] = useState(false);
    const edited = isFlashcardStyleEdited(value);
    const contrast = flashcardStyleContrast(value);

    const presetName: Record<FlashcardStylePresetId, string> = {
        classic: t('flashcards.style_preset_classic'),
        'index-card': t('flashcards.style_preset_index_card'),
        chalkboard: t('flashcards.style_preset_chalkboard'),
        bold: t('flashcards.style_preset_bold'),
        storybook: t('flashcards.style_preset_storybook'),
        night: t('flashcards.style_preset_night'),
    };
    const fontName = (font: FlashcardStyleFont) => (font === 'theme' ? t('flashcards.style_font_theme') : font);

    function patch(change: Partial<FlashcardStyle>) {
        onChange({ ...value, ...change });
    }

    const select = <K extends 'textSize' | 'align' | 'corners' | 'border' | 'pattern'>(
        key: K,
        text: string,
        options: { value: FlashcardStyle[K]; label: string }[]
    ) => (
        <div style={field}>
            <label className="text-sm" htmlFor={`${id}-${key}`} style={label}>
                {text}
            </label>
            <select
                id={`${id}-${key}`}
                className="input"
                value={value[key]}
                onChange={(e) => patch({ [key]: e.target.value } as Partial<FlashcardStyle>)}
            >
                {options.map((o) => (
                    <option key={o.value} value={o.value}>
                        {o.label}
                    </option>
                ))}
            </select>
        </div>
    );

    const colorInput = (key: 'background' | 'text' | 'accent', text: string) => (
        <div style={field}>
            <label className="text-sm" htmlFor={`${id}-color-${key}`} style={label}>
                {text}
            </label>
            <input
                id={`${id}-color-${key}`}
                type="color"
                value={value.colors?.[key] ?? CUSTOM_COLOR_SEED[key]}
                onChange={(e) => patch({ colors: { ...(value.colors ?? CUSTOM_COLOR_SEED), [key]: e.target.value } })}
                style={{ width: '100%', minHeight: 44, padding: 2, cursor: 'pointer' }}
            />
        </div>
    );

    return (
        <section
            className="card"
            aria-labelledby={`${id}-heading`}
            data-testid="flashcard-style-picker"
            style={{ marginBottom: 20 }}
        >
            <h2 id={`${id}-heading`} className="card-heading" style={{ marginTop: 0, marginBottom: 4 }}>
                {t('flashcards.style_heading')}
            </h2>
            <p className="text-muted text-sm" style={{ marginTop: 0 }}>
                {t('flashcards.style_intro')}
            </p>

            <div
                role="group"
                aria-label={t('flashcards.style_presets_label')}
                style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(112px, 1fr))', gap: 10 }}
            >
                {FLASHCARD_STYLE_PRESETS.map((preset) => {
                    const active = value.presetId === preset.presetId;
                    const name = presetName[preset.presetId];
                    return (
                        <button
                            key={preset.presetId}
                            type="button"
                            aria-pressed={active}
                            data-preset={preset.presetId}
                            onClick={() => onChange(preset)}
                            style={{
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 6,
                                padding: 6,
                                borderRadius: 10,
                                border: active ? '2px solid var(--accent)' : '2px solid transparent',
                                background: active ? 'var(--bg-elevated)' : 'transparent',
                                color: 'var(--text)',
                                cursor: 'pointer',
                                font: 'inherit',
                            }}
                        >
                            <span
                                aria-hidden="true"
                                className="card"
                                style={{
                                    ...flashcardSurfaceStyle(preset),
                                    display: 'block',
                                    padding: '14px 10px',
                                    fontSize: '1.3rem',
                                    fontWeight: 700,
                                    lineHeight: 1.2,
                                    width: '100%',
                                    boxSizing: 'border-box',
                                }}
                            >
                                {t('flashcards.style_sample')}
                            </span>
                            <span className="text-sm" style={{ fontWeight: active ? 700 : 500, textAlign: 'center' }}>
                                {active && edited ? t('flashcards.style_edited', { name }) : name}
                            </span>
                        </button>
                    );
                })}
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
                <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    aria-expanded={open}
                    aria-controls={`${id}-custom`}
                    onClick={() => setOpen((o) => !o)}
                >
                    {open ? (
                        <ChevronDown size={14} aria-hidden="true" />
                    ) : (
                        <ChevronRight size={14} aria-hidden="true" />
                    )}
                    {t('flashcards.style_customise')}
                </button>
                {edited && (
                    <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => onChange(getFlashcardStylePreset(value.presetId))}
                    >
                        <RotateCcw size={14} aria-hidden="true" />
                        {t('flashcards.style_reset', { name: presetName[value.presetId] })}
                    </button>
                )}
            </div>

            {open && (
                <div id={`${id}-custom`} style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <label
                        className="text-sm"
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            minHeight: 44,
                            textTransform: 'none',
                            letterSpacing: 'normal',
                            color: 'var(--text)',
                        }}
                    >
                        <input
                            type="checkbox"
                            checked={!value.colors}
                            onChange={(e) => {
                                if (e.target.checked) {
                                    const { colors: _colors, ...rest } = value;
                                    onChange(rest);
                                } else {
                                    patch({
                                        colors: getFlashcardStylePreset(value.presetId).colors ?? CUSTOM_COLOR_SEED,
                                    });
                                }
                            }}
                        />
                        {t('flashcards.style_theme_colors')}
                    </label>
                    {value.colors && (
                        <>
                            <div
                                style={{
                                    display: 'grid',
                                    gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
                                    gap: 12,
                                }}
                            >
                                {colorInput('background', t('flashcards.style_background'))}
                                {colorInput('text', t('flashcards.style_text'))}
                                {colorInput('accent', t('flashcards.style_accent'))}
                            </div>
                            {contrast !== null && (
                                <p
                                    className="text-sm"
                                    aria-live="polite"
                                    data-testid="flashcard-style-contrast"
                                    style={{
                                        margin: 0,
                                        color: contrast >= AA_NORMAL ? 'var(--text-muted)' : 'var(--red-text)',
                                    }}
                                >
                                    {t(
                                        contrast >= AAA_NORMAL
                                            ? 'flashcards.style_contrast_aaa'
                                            : contrast >= AA_NORMAL
                                              ? 'flashcards.style_contrast_aa'
                                              : 'flashcards.style_contrast_low',
                                        { ratio: contrast.toFixed(1) }
                                    )}
                                </p>
                            )}
                        </>
                    )}
                    <div
                        style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
                            gap: 12,
                        }}
                    >
                        <div style={field}>
                            <label className="text-sm" htmlFor={`${id}-font`} style={label}>
                                {t('flashcards.style_font')}
                            </label>
                            <select
                                id={`${id}-font`}
                                className="input"
                                value={value.font}
                                onChange={(e) => patch({ font: e.target.value as FlashcardStyleFont })}
                            >
                                {FLASHCARD_STYLE_FONTS.map((font) => (
                                    <option key={font} value={font} style={{ fontFamily: flashcardFontStack(font) }}>
                                        {fontName(font)}
                                    </option>
                                ))}
                            </select>
                        </div>
                        {select('textSize', t('flashcards.style_size'), [
                            { value: 'small', label: t('flashcards.style_size_small') },
                            { value: 'medium', label: t('flashcards.style_size_medium') },
                            { value: 'large', label: t('flashcards.style_size_large') },
                        ])}
                        {select('align', t('flashcards.style_align'), [
                            { value: 'center', label: t('flashcards.style_align_center') },
                            { value: 'start', label: t('flashcards.style_align_start') },
                        ])}
                        {select('corners', t('flashcards.style_corners'), [
                            { value: 'square', label: t('flashcards.style_corners_square') },
                            { value: 'rounded', label: t('flashcards.style_corners_rounded') },
                            { value: 'round', label: t('flashcards.style_corners_round') },
                        ])}
                        {select('border', t('flashcards.style_border'), [
                            { value: 'none', label: t('flashcards.style_border_none') },
                            { value: 'thin', label: t('flashcards.style_border_thin') },
                            { value: 'thick', label: t('flashcards.style_border_thick') },
                        ])}
                        {select('pattern', t('flashcards.style_pattern'), [
                            { value: 'none', label: t('flashcards.style_pattern_none') },
                            { value: 'lines', label: t('flashcards.style_pattern_lines') },
                            { value: 'grid', label: t('flashcards.style_pattern_grid') },
                            { value: 'dots', label: t('flashcards.style_pattern_dots') },
                        ])}
                    </div>
                </div>
            )}
        </section>
    );
}
