import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { BookmarkPlus, ChevronDown, ChevronRight, Pencil, RotateCcw, Save, Trash2 } from 'lucide-react';
import type {
    AppSettings,
    FlashcardStyle,
    FlashcardStyleFont,
    FlashcardStylePresetId,
    SavedFlashcardStyle,
} from '../../types';
import { FLASHCARD_STYLE_FONTS, FLASHCARD_STYLE_PRESETS } from '../../data/flashcardStyles';
import {
    flashcardFontStack,
    flashcardStyleContrast,
    flashcardSurfaceStyle,
    isFlashcardStyleEdited,
} from '../../utils/flashcardStyle';
import {
    MAX_FLASHCARD_STYLE_NAME,
    MAX_SAVED_FLASHCARD_STYLES,
    applySavedFlashcardStyle,
    deleteSavedFlashcardStyle,
    flashcardStyleOrigin,
    renameSavedFlashcardStyle,
    saveFlashcardStyle,
    updateSavedFlashcardStyle,
} from '../../utils/flashcardSavedStyles';
import { AA_NORMAL, AAA_NORMAL } from '../../utils/contrastCheck';
import { useConfirm } from '../../hooks/useConfirm';
import { ConfirmDialog } from '../ui/ConfirmDialog';

export type FlashcardStyleLibraryPatch = Pick<AppSettings, 'flashcardSavedStyles' | 'flashcardDefaultStyleId'>;

export interface FlashcardStylePickerProps {
    /** The deck's resolved style. */
    value: FlashcardStyle;
    onChange: (style: FlashcardStyle) => void;
    /** The teacher's saved styles, already validated. */
    savedStyles?: SavedFlashcardStyle[];
    /** The saved style new decks start with. */
    defaultStyleId?: string;
    /** Saves a change to the saved styles or the default in the teacher's settings. Without it, My styles is hidden. */
    onLibraryChange?: (patch: FlashcardStyleLibraryPatch) => void;
    /** Overrides the intro under the heading, e.g. where there is no card preview. */
    intro?: string;
    /** The section heading's level, so the picker fits the outline it sits in (default 2). */
    headingLevel?: 2 | 3;
}

/** Starting colours when a teacher leaves the theme colours on a card that had none of its own. */
const CUSTOM_COLOR_SEED = { background: '#ffffff', text: '#1e293b', accent: '#4f46e5' };

const label = { fontWeight: 600 } as const;
const field = { display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 } as const;

const tileGrid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(112px, 1fr))', gap: 10 } as const;

/** Preset card looks, the teacher's own saved looks, and the settings each one is made of, editable per deck. */
export default function FlashcardStylePicker({
    value,
    onChange,
    savedStyles = [],
    defaultStyleId,
    onLibraryChange,
    intro,
    headingLevel = 2,
}: FlashcardStylePickerProps) {
    const Heading = headingLevel === 3 ? 'h3' : 'h2';
    const SubHeading = headingLevel === 3 ? 'h4' : 'h3';
    const library = !!onLibraryChange;
    const { t } = useTranslation();
    const id = useId();
    const { confirm, dialogProps } = useConfirm();
    const [open, setOpen] = useState(false);
    const [naming, setNaming] = useState<'new' | 'rename' | null>(null);
    const [name, setName] = useState('');
    const nameInput = useRef<HTMLInputElement>(null);
    const origin = flashcardStyleOrigin(value, savedStyles);
    const edited = isFlashcardStyleEdited(value, origin.base);
    const contrast = flashcardStyleContrast(value);
    const libraryFull = savedStyles.length >= MAX_SAVED_FLASHCARD_STYLES;

    useEffect(() => {
        if (naming) nameInput.current?.focus();
    }, [naming]);

    const presetName: Record<FlashcardStylePresetId, string> = {
        classic: t('flashcards.style_preset_classic'),
        'index-card': t('flashcards.style_preset_index_card'),
        chalkboard: t('flashcards.style_preset_chalkboard'),
        bold: t('flashcards.style_preset_bold'),
        storybook: t('flashcards.style_preset_storybook'),
        night: t('flashcards.style_preset_night'),
    };
    const fontName = (font: FlashcardStyleFont) => (font === 'theme' ? t('flashcards.style_font_theme') : font);

    const baseName = origin.saved ? origin.saved.name : presetName[value.presetId];

    function patch(change: Partial<FlashcardStyle>) {
        onChange({ ...value, ...change });
    }

    function startNaming(mode: 'new' | 'rename') {
        setName(mode === 'rename' && origin.saved ? origin.saved.name : '');
        setNaming(mode);
    }

    function submitName(e: FormEvent) {
        e.preventDefault();
        if (!name.trim()) return;
        if (naming === 'rename' && origin.saved) {
            onLibraryChange?.({ flashcardSavedStyles: renameSavedFlashcardStyle(savedStyles, origin.saved.id, name) });
        } else {
            const result = saveFlashcardStyle(savedStyles, name, value);
            if (!result) return;
            onLibraryChange?.({ flashcardSavedStyles: result.list });
            onChange(applySavedFlashcardStyle(result.saved));
        }
        setNaming(null);
    }

    async function deleteSaved(saved: SavedFlashcardStyle) {
        const ok = await confirm({
            title: t('flashcards.style_delete_title'),
            message: t('flashcards.style_delete_warning', { name: saved.name }),
            confirmLabel: t('common.delete'),
        });
        if (!ok) return;
        onLibraryChange?.(
            deleteSavedFlashcardStyle(
                { flashcardSavedStyles: savedStyles, flashcardDefaultStyleId: defaultStyleId },
                saved.id
            )
        );
        const { savedStyleId: _savedStyleId, ...look } = value;
        onChange(look);
    }

    const tile = (key: string, style: FlashcardStyle, tileName: string, active: boolean, onClick: () => void) => (
        <button
            key={key}
            type="button"
            aria-pressed={active}
            data-style-tile={key}
            onClick={onClick}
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
                minWidth: 0,
            }}
        >
            <span
                aria-hidden="true"
                className="card"
                style={{
                    ...flashcardSurfaceStyle(style),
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
            <span
                className="text-sm"
                style={{ fontWeight: active ? 700 : 500, textAlign: 'center', overflowWrap: 'anywhere' }}
            >
                {active && edited ? t('flashcards.style_edited', { name: tileName }) : tileName}
            </span>
        </button>
    );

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
            <Heading id={`${id}-heading`} className="card-heading" style={{ marginTop: 0, marginBottom: 4 }}>
                {t('flashcards.style_heading')}
            </Heading>
            <p className="text-muted text-sm" style={{ marginTop: 0 }}>
                {intro ?? t('flashcards.style_intro')}
            </p>

            <div role="group" aria-label={t('flashcards.style_presets_label')} style={tileGrid}>
                {FLASHCARD_STYLE_PRESETS.map((preset) =>
                    tile(
                        preset.presetId,
                        preset,
                        presetName[preset.presetId],
                        !origin.saved && value.presetId === preset.presetId,
                        () => onChange(preset)
                    )
                )}
            </div>

            {library && (
                <>
                    <SubHeading id={`${id}-mine`} className="text-sm" style={{ margin: '16px 0 8px', fontWeight: 700 }}>
                        {t('flashcards.style_mine_heading')}
                    </SubHeading>
                    {savedStyles.length === 0 ? (
                        <p className="text-muted text-sm" style={{ margin: 0 }}>
                            {t('flashcards.style_mine_empty')}
                        </p>
                    ) : (
                        <div role="group" aria-labelledby={`${id}-mine`} style={tileGrid}>
                            {savedStyles.map((saved) =>
                                tile(
                                    saved.id,
                                    saved.style,
                                    saved.id === defaultStyleId
                                        ? t('flashcards.style_mine_default_name', { name: saved.name })
                                        : saved.name,
                                    origin.saved?.id === saved.id,
                                    () => onChange(applySavedFlashcardStyle(saved))
                                )
                            )}
                        </div>
                    )}
                </>
            )}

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
                        onClick={() => onChange(origin.saved ? applySavedFlashcardStyle(origin.saved) : origin.base)}
                    >
                        <RotateCcw size={14} aria-hidden="true" />
                        {t('flashcards.style_reset', { name: baseName })}
                    </button>
                )}
                {library && origin.saved && edited && (
                    <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() =>
                            onLibraryChange?.({
                                flashcardSavedStyles: updateSavedFlashcardStyle(savedStyles, origin.saved!.id, value),
                            })
                        }
                    >
                        <Save size={14} aria-hidden="true" />
                        {t('flashcards.style_update', { name: origin.saved.name })}
                    </button>
                )}
                {library && (!origin.saved || edited) && !libraryFull && (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => startNaming('new')}>
                        <BookmarkPlus size={14} aria-hidden="true" />
                        {t('flashcards.style_save_as')}
                    </button>
                )}
                {library && origin.saved && (
                    <>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => startNaming('rename')}>
                            <Pencil size={14} aria-hidden="true" />
                            {t('flashcards.style_rename', { name: origin.saved.name })}
                        </button>
                        <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => void deleteSaved(origin.saved!)}
                        >
                            <Trash2 size={14} aria-hidden="true" />
                            {t('flashcards.style_delete', { name: origin.saved.name })}
                        </button>
                    </>
                )}
            </div>
            {library && libraryFull && (!origin.saved || edited) && (
                <p className="text-muted text-sm" style={{ margin: '8px 0 0' }}>
                    {t('flashcards.style_library_full', { max: MAX_SAVED_FLASHCARD_STYLES })}
                </p>
            )}
            {library && origin.saved && (
                <label
                    className="text-sm"
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        minHeight: 44,
                        marginTop: 4,
                        textTransform: 'none',
                        letterSpacing: 'normal',
                        color: 'var(--text)',
                    }}
                >
                    <input
                        type="checkbox"
                        checked={defaultStyleId === origin.saved.id}
                        onChange={(e) =>
                            onLibraryChange?.({
                                flashcardDefaultStyleId: e.target.checked ? origin.saved!.id : undefined,
                            })
                        }
                    />
                    {t('flashcards.style_default_toggle', { name: origin.saved.name })}
                </label>
            )}
            {naming && (
                <form
                    onSubmit={submitName}
                    style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap', marginTop: 12 }}
                >
                    <div style={{ ...field, flex: '1 1 220px' }}>
                        <label className="text-sm" htmlFor={`${id}-name`} style={label}>
                            {t(naming === 'rename' ? 'flashcards.style_rename_label' : 'flashcards.style_name_label')}
                        </label>
                        <input
                            ref={nameInput}
                            id={`${id}-name`}
                            className="input"
                            value={name}
                            maxLength={MAX_FLASHCARD_STYLE_NAME}
                            onChange={(e) => setName(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Escape') setNaming(null);
                            }}
                        />
                    </div>
                    <button type="submit" className="btn btn-primary btn-sm" disabled={!name.trim()}>
                        {t('common.save')}
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setNaming(null)}>
                        {t('common.cancel')}
                    </button>
                </form>
            )}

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
                                    patch({ colors: origin.base.colors ?? CUSTOM_COLOR_SEED });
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
            <ConfirmDialog {...dialogProps} />
        </section>
    );
}
