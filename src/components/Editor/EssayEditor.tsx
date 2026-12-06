import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useEditor, EditorContent } from '@tiptap/react';
import type { AnyExtension, Editor } from '@tiptap/core';
import { DragHandle } from '@tiptap/extension-drag-handle-react';
import type { TableOfContentData } from '@tiptap/extension-table-of-contents';
import {
    getTipTapExtensions,
    TIPTAP_CONTENT_STYLES,
    createPlaceholderExtension,
    createTableOfContentsExtension,
    createImageEmbedExtension,
} from './tiptapExtensions';
import TableOfContentsSidebar from './TableOfContentsSidebar';
import {
    Bold,
    Italic,
    Underline as UnderlineIcon,
    Strikethrough,
    Superscript as SuperscriptIcon,
    Subscript as SubscriptIcon,
    AlignLeft,
    AlignCenter,
    AlignRight,
    AlignJustify,
    List,
    ListOrdered,
    ListChecks,
    Quote,
    Minus,
    Link2,
    Table as TableIcon,
    Highlighter,
    Undo2,
    Redo2,
    RemoveFormatting,
    Unlink,
    FileText,
    GripVertical,
} from 'lucide-react';
import CardGrip from '../ui/CardGrip';

// ── Constants ───────────────────────────────────────────────────────────────

/**
 * Page mode always paints a white A4 sheet, so its ink has to be fixed as well. Inheriting
 * `--text` from the theme put near-white text (#f1ebdf) on white paper in the default palette,
 * i.e. an unreadable page view. The compact editor keeps using theme colours — it sits on a
 * themed surface — so this applies to the page box only.
 */
const PAGE_INK = '#0f172a';

const FONT_FAMILIES = [
    { label: 'Inter (default)', value: '' },
    { label: 'Arial', value: 'Arial, sans-serif' },
    { label: 'Georgia', value: 'Georgia, serif' },
    { label: 'Times New Roman', value: "'Times New Roman', serif" },
    { label: 'Courier New', value: "'Courier New', monospace" },
];

const FONT_SIZES = ['', '8', '9', '10', '11', '12', '14', '16', '18', '20', '24', '28', '32', '36', '48', '72'];

const LINE_HEIGHTS = [
    { label: 'Line height', value: '' },
    { label: '1.0', value: '1.0' },
    { label: '1.15', value: '1.15' },
    { label: '1.25', value: '1.25' },
    { label: '1.5', value: '1.5' },
    { label: '1.75', value: '1.75' },
    { label: '2.0', value: '2.0' },
    { label: '2.5', value: '2.5' },
    { label: '3.0', value: '3.0' },
];

// ── Sub-components ──────────────────────────────────────────────────────────

interface EssayEditorProps {
    content: string;
    onChange: (html: string) => void;
    editable?: boolean;
    placeholder?: string;
    defaultPageMode?: boolean;
    /** Min-height of the compact (non-page-mode) editor area in px. Defaults to the essay-length 420. */
    minHeight?: number;
    /** Whether the A4 "page view" toggle is offered. Defaults to true; set false for short fields
     * (e.g. a question prompt) where a full simulated page makes no sense. */
    allowPageMode?: boolean;
    /** id of an external <label> describing this editor, forwarded to the content-editable region for screen readers. */
    ariaLabelledBy?: string;
    /** Names the textbox when no visible heading can be pointed at with `ariaLabelledBy`. */
    ariaLabel?: string;
    /** Language of the text written in the editor, for spellcheck and screen readers; defaults to the page language. */
    lang?: string;
    /** Additional TipTap extensions appended to the shared set (e.g. comment decorations). */
    extraExtensions?: AnyExtension[];
    /** Fired whenever page mode changes, so a caller can switch what it draws alongside the text
     * (e.g. the proofreading rail needs the page's margin; the compact view uses the list). */
    onPageModeChange?: (pageMode: boolean) => void;
    /** Fired with the underlying TipTap editor instance once created (and with null on unmount) —
     * lets a caller render something alongside this editor (e.g. a BubbleMenu) that needs direct
     * access to the instance, without this component having to know about that concern itself. */
    onEditorReady?: (editor: Editor | null) => void;
    /** Shows a drag handle for reordering blocks (roadmap Phase 26.4). Editable contexts only. */
    showDragHandle?: boolean;
    /** Shows a heading-outline sidebar alongside the editor (roadmap Phase 26.4). Editable contexts only. */
    showTableOfContents?: boolean;
    /** Lets dropped/pasted image files be embedded inline as data URIs (roadmap Phase 26.4) — teacher-authoring surfaces only, never student essay writing/answering. */
    allowImageEmbedding?: boolean;
}

function Divider() {
    return <div style={{ width: 1, height: 22, background: 'var(--border)', margin: '0 4px', flexShrink: 0 }} />;
}

interface ToolbarBtnProps {
    active?: boolean;
    onClick: () => void;
    title: string;
    disabled?: boolean;
    children: React.ReactNode;
}

function ToolbarBtn({ active, onClick, title, disabled, children }: ToolbarBtnProps) {
    return (
        <button
            type="button"
            title={title}
            aria-label={title}
            aria-pressed={active}
            disabled={disabled}
            onClick={onClick}
            style={{
                padding: '4px 6px',
                borderRadius: 5,
                border: 'none',
                cursor: disabled ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: active ? 'var(--accent-soft)' : 'transparent',
                color: active ? 'var(--accent-text)' : 'var(--text)',
                opacity: disabled ? 0.4 : 1,
                flexShrink: 0,
            }}
        >
            {children}
        </button>
    );
}

const selectStyle: React.CSSProperties = {
    fontSize: '0.82rem',
    padding: '3px 6px',
    borderRadius: 5,
    border: '1px solid var(--border)',
    background: 'var(--bg-card)',
    color: 'var(--text)',
    cursor: 'pointer',
    height: 28,
};

export default function EssayEditor({
    content,
    onChange,
    editable = true,
    placeholder,
    defaultPageMode = false,
    minHeight = 420,
    allowPageMode = true,
    ariaLabelledBy,
    ariaLabel,
    lang,
    extraExtensions,
    onPageModeChange,
    onEditorReady,
    showDragHandle = false,
    showTableOfContents = false,
    allowImageEmbedding = false,
}: EssayEditorProps) {
    const { t } = useTranslation();
    const colorInputRef = useRef<HTMLInputElement>(null);
    const highlightInputRef = useRef<HTMLInputElement>(null);
    const [showInvisibles, setShowInvisibles] = useState(false);
    const requestedPageMode = allowPageMode && defaultPageMode;
    const [pageMode, setPageMode] = useState(requestedPageMode);
    const lastRequestedPageMode = useRef(requestedPageMode);
    const lastTableInsertRef = useRef(0);
    const [tocData, setTocData] = useState<TableOfContentData>([]);

    // The prop is followed after mount, not just read at init: marks load asynchronously, and the
    // page sheet (with the margin rail's padding column) has to appear when they arrive. Only a
    // change of the requested mode overrides the manual toolbar toggle.
    useEffect(() => {
        if (lastRequestedPageMode.current === requestedPageMode) return;
        lastRequestedPageMode.current = requestedPageMode;
        setPageMode(requestedPageMode);
    }, [requestedPageMode]);

    useEffect(() => {
        onPageModeChange?.(pageMode);
    }, [onPageModeChange, pageMode]);

    const editor = useEditor({
        extensions: [
            ...getTipTapExtensions(),
            ...(placeholder ? [createPlaceholderExtension(placeholder)] : []),
            ...(showTableOfContents ? [createTableOfContentsExtension(setTocData)] : []),
            ...(allowImageEmbedding ? createImageEmbedExtension() : []),
            ...(extraExtensions ?? []),
        ],
        content,
        editable,
        onUpdate: ({ editor }) => onChange(editor.getHTML()),
        editorProps: {
            attributes: {
                class: 'essay-editor-content',
                ...(ariaLabelledBy ? { 'aria-labelledby': ariaLabelledBy } : {}),
                ...(!ariaLabelledBy && ariaLabel ? { 'aria-label': ariaLabel } : {}),
                ...(lang ? { lang } : {}),
            },
        },
    });

    // Sync the editable prop dynamically — TipTap only reads it at init time.
    useEffect(() => {
        if (editor && editor.isEditable !== editable) {
            editor.setEditable(editable ?? true);
        }
    }, [editor, editable]);

    useEffect(() => {
        onEditorReady?.(editor ?? null);
        return () => onEditorReady?.(null);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [editor]);

    if (!editor) return null;

    const handleInsertLink = () => {
        const prev = editor.getAttributes('link').href ?? '';
        const url = window.prompt('Enter link URL:', prev);
        if (url === null) return;
        if (url === '') {
            editor.chain().focus().unsetLink().run();
        } else {
            editor.chain().focus().setLink({ href: url }).run();
        }
    };

    const handleInsertTable = () => {
        // ponytail: guards against an autoclicker hammering this button — each table
        // insertion is a full ProseMirror doc re-render, so dozens per second cause
        // visible flicker. 300ms is well above human click cadence.
        const now = Date.now();
        if (now - lastTableInsertRef.current < 300) return;
        lastTableInsertRef.current = now;
        editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
    };

    const currentFontFamily = editor.getAttributes('textStyle').fontFamily ?? '';
    const currentFontSize = (editor.getAttributes('textStyle').fontSize as string | undefined)?.replace('pt', '') ?? '';
    const currentLineHeight =
        editor.getAttributes('paragraph').lineHeight ?? editor.getAttributes('heading').lineHeight ?? '';

    return (
        <div
            className="essay-editor"
            style={{
                border: '1px solid var(--border)',
                borderRadius: 10,
                overflow: 'hidden',
                background: 'var(--bg-card)',
                color: 'var(--text)',
            }}
        >
            {/* ── Toolbar ─────────────────────────────────────────────────── */}
            {editable && (
                <div
                    className="essay-editor-toolbar"
                    style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        gap: 2,
                        padding: '8px 10px',
                        borderBottom: '1px solid var(--border)',
                        background: 'var(--bg-elevated)',
                        rowGap: 6,
                    }}
                >
                    {/* ── History ── */}
                    <ToolbarBtn
                        onClick={() => editor.chain().focus().undo().run()}
                        title={`${t('editor.undo')} (Ctrl+Z)`}
                        disabled={!editor.can().undo()}
                    >
                        <Undo2 size={15} />
                    </ToolbarBtn>
                    <ToolbarBtn
                        onClick={() => editor.chain().focus().redo().run()}
                        title={`${t('editor.redo')} (Ctrl+Y)`}
                        disabled={!editor.can().redo()}
                    >
                        <Redo2 size={15} />
                    </ToolbarBtn>

                    <Divider />

                    {/* ── Paragraph / Heading ── */}
                    <select
                        value={
                            editor.isActive('heading', { level: 1 })
                                ? 'h1'
                                : editor.isActive('heading', { level: 2 })
                                  ? 'h2'
                                  : editor.isActive('heading', { level: 3 })
                                    ? 'h3'
                                    : 'p'
                        }
                        onChange={(e) => {
                            const v = e.target.value;
                            if (v === 'p') editor.chain().focus().setParagraph().run();
                            else
                                editor
                                    .chain()
                                    .focus()
                                    .toggleHeading({ level: parseInt(v[1]) as 1 | 2 | 3 })
                                    .run();
                        }}
                        style={selectStyle}
                        title={t('editor.paragraph_style')}
                        aria-label={t('editor.paragraph_style')}
                    >
                        <option value="p">Paragraph</option>
                        <option value="h1">Heading 1</option>
                        <option value="h2">Heading 2</option>
                        <option value="h3">Heading 3</option>
                    </select>

                    {/* ── Font Family ── */}
                    <select
                        value={currentFontFamily}
                        onChange={(e) => {
                            const v = e.target.value;
                            if (v === '') editor.chain().focus().unsetFontFamily().run();
                            else editor.chain().focus().setFontFamily(v).run();
                        }}
                        style={{ ...selectStyle, maxWidth: 140 }}
                        title={t('editor.font_family')}
                        aria-label={t('editor.font_family')}
                    >
                        {FONT_FAMILIES.map((f) => (
                            <option key={f.value} value={f.value}>
                                {f.label}
                            </option>
                        ))}
                    </select>

                    {/* ── Font Size ── */}
                    <select
                        value={currentFontSize}
                        onChange={(e) => {
                            const v = e.target.value;
                            if (v === '') editor.chain().focus().unsetFontSize().run();
                            else editor.chain().focus().setFontSize(`${v}pt`).run();
                        }}
                        style={{ ...selectStyle, width: 60 }}
                        title={t('editor.font_size')}
                        aria-label={t('editor.font_size')}
                    >
                        <option value="">Size</option>
                        {FONT_SIZES.filter((s) => s !== '').map((s) => (
                            <option key={s} value={s}>
                                {s}
                            </option>
                        ))}
                    </select>

                    <Divider />

                    {/* ── Character formatting ── */}
                    <ToolbarBtn
                        active={editor.isActive('bold')}
                        onClick={() => editor.chain().focus().toggleBold().run()}
                        title={`${t('editor.bold')} (Ctrl+B)`}
                    >
                        <Bold size={15} />
                    </ToolbarBtn>
                    <ToolbarBtn
                        active={editor.isActive('italic')}
                        onClick={() => editor.chain().focus().toggleItalic().run()}
                        title={`${t('editor.italic')} (Ctrl+I)`}
                    >
                        <Italic size={15} />
                    </ToolbarBtn>
                    <ToolbarBtn
                        active={editor.isActive('underline')}
                        onClick={() => editor.chain().focus().toggleUnderline().run()}
                        title={`${t('editor.underline')} (Ctrl+U)`}
                    >
                        <UnderlineIcon size={15} />
                    </ToolbarBtn>
                    <ToolbarBtn
                        active={editor.isActive('strike')}
                        onClick={() => editor.chain().focus().toggleStrike().run()}
                        title={t('editor.strikethrough')}
                    >
                        <Strikethrough size={15} />
                    </ToolbarBtn>
                    <ToolbarBtn
                        active={editor.isActive('superscript')}
                        onClick={() => editor.chain().focus().toggleSuperscript().run()}
                        title={t('editor.superscript')}
                    >
                        <SuperscriptIcon size={15} />
                    </ToolbarBtn>
                    <ToolbarBtn
                        active={editor.isActive('subscript')}
                        onClick={() => editor.chain().focus().toggleSubscript().run()}
                        title={t('editor.subscript')}
                    >
                        <SubscriptIcon size={15} />
                    </ToolbarBtn>

                    <Divider />

                    {/* ── Colour + highlight ── */}
                    <div
                        style={{ position: 'relative', display: 'flex', alignItems: 'center' }}
                        title={t('editor.text_colour')}
                    >
                        <button
                            type="button"
                            onClick={() => colorInputRef.current?.click()}
                            style={{
                                padding: '3px 6px',
                                borderRadius: 5,
                                border: 'none',
                                cursor: 'pointer',
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                gap: 1,
                                background: 'transparent',
                                color: 'var(--text)',
                                flexShrink: 0,
                            }}
                            title={t('editor.text_colour')}
                            aria-label={t('editor.text_colour')}
                        >
                            <span style={{ fontSize: 12, fontWeight: 700, lineHeight: 1, fontFamily: 'serif' }}>A</span>
                            <span
                                style={{
                                    width: 14,
                                    height: 3,
                                    borderRadius: 2,
                                    background: editor.getAttributes('textStyle').color ?? 'var(--text)',
                                }}
                            />
                        </button>
                        <input
                            ref={colorInputRef}
                            type="color"
                            // The button beside it opens this picker; a second, invisible tab stop
                            // would leave keyboard focus with nothing to show.
                            tabIndex={-1}
                            defaultValue="#000000"
                            style={{ position: 'absolute', opacity: 0, width: 0, height: 0, pointerEvents: 'none' }}
                            onChange={(e) => editor.chain().focus().setColor(e.target.value).run()}
                            title={t('editor.text_colour')}
                            aria-label={t('editor.text_colour')}
                        />
                    </div>
                    <div
                        style={{ position: 'relative', display: 'flex', alignItems: 'center' }}
                        title={t('editor.highlight_colour')}
                    >
                        <button
                            type="button"
                            onClick={() => {
                                if (editor.isActive('highlight')) {
                                    editor.chain().focus().unsetHighlight().run();
                                } else {
                                    highlightInputRef.current?.click();
                                }
                            }}
                            style={{
                                padding: '4px 6px',
                                borderRadius: 5,
                                border: 'none',
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                background: editor.isActive('highlight') ? 'var(--accent-soft)' : 'transparent',
                                color: 'var(--text)',
                                flexShrink: 0,
                            }}
                            title={t('editor.highlight')}
                            aria-label={t('editor.highlight')}
                            aria-pressed={editor.isActive('highlight')}
                        >
                            <Highlighter size={15} />
                        </button>
                        <input
                            ref={highlightInputRef}
                            type="color"
                            // The button beside it opens this picker; a second, invisible tab stop
                            // would leave keyboard focus with nothing to show.
                            tabIndex={-1}
                            defaultValue="#fde68a"
                            style={{ position: 'absolute', opacity: 0, width: 0, height: 0, pointerEvents: 'none' }}
                            onChange={(e) => editor.chain().focus().setHighlight({ color: e.target.value }).run()}
                            title={t('editor.highlight_colour')}
                            aria-label={t('editor.highlight_colour')}
                        />
                    </div>
                    <ToolbarBtn
                        onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()}
                        title={t('editor.clear_formatting')}
                    >
                        <RemoveFormatting size={15} />
                    </ToolbarBtn>

                    <Divider />

                    {/* ── Line Height ── */}
                    <select
                        value={currentLineHeight}
                        onChange={(e) => {
                            const v = e.target.value;
                            if (v === '') editor.chain().focus().unsetLineHeight().run();
                            else editor.chain().focus().setLineHeight(v).run();
                        }}
                        style={{ ...selectStyle, width: 100 }}
                        aria-label={t('editor.line_height')}
                        title={t('editor.line_height')}
                    >
                        {LINE_HEIGHTS.map((lh) => (
                            <option key={lh.value} value={lh.value}>
                                {lh.label}
                            </option>
                        ))}
                    </select>

                    {/* ── Alignment ── */}
                    <ToolbarBtn
                        active={editor.isActive({ textAlign: 'left' })}
                        onClick={() => editor.chain().focus().setTextAlign('left').run()}
                        title={t('editor.align_left')}
                    >
                        <AlignLeft size={15} />
                    </ToolbarBtn>
                    <ToolbarBtn
                        active={editor.isActive({ textAlign: 'center' })}
                        onClick={() => editor.chain().focus().setTextAlign('center').run()}
                        title={t('editor.align_centre')}
                    >
                        <AlignCenter size={15} />
                    </ToolbarBtn>
                    <ToolbarBtn
                        active={editor.isActive({ textAlign: 'right' })}
                        onClick={() => editor.chain().focus().setTextAlign('right').run()}
                        title={t('editor.align_right')}
                    >
                        <AlignRight size={15} />
                    </ToolbarBtn>
                    <ToolbarBtn
                        active={editor.isActive({ textAlign: 'justify' })}
                        onClick={() => editor.chain().focus().setTextAlign('justify').run()}
                        title={t('editor.justify')}
                    >
                        <AlignJustify size={15} />
                    </ToolbarBtn>

                    <Divider />

                    {/* ── Lists ── */}
                    <ToolbarBtn
                        active={editor.isActive('bulletList')}
                        onClick={() => editor.chain().focus().toggleBulletList().run()}
                        title={t('editor.bullet_list')}
                    >
                        <List size={15} />
                    </ToolbarBtn>
                    <ToolbarBtn
                        active={editor.isActive('orderedList')}
                        onClick={() => editor.chain().focus().toggleOrderedList().run()}
                        title={t('editor.ordered_list')}
                    >
                        <ListOrdered size={15} />
                    </ToolbarBtn>
                    <ToolbarBtn
                        active={editor.isActive('taskList')}
                        onClick={() => editor.chain().focus().toggleTaskList().run()}
                        title={t('editor.checklist')}
                    >
                        <ListChecks size={15} />
                    </ToolbarBtn>

                    <Divider />

                    {/* ── Block elements ── */}
                    <ToolbarBtn
                        active={editor.isActive('blockquote')}
                        onClick={() => editor.chain().focus().toggleBlockquote().run()}
                        title={t('editor.blockquote')}
                    >
                        <Quote size={15} />
                    </ToolbarBtn>
                    <ToolbarBtn
                        onClick={() => editor.chain().focus().setHorizontalRule().run()}
                        title={t('editor.horizontal_line')}
                    >
                        <Minus size={15} />
                    </ToolbarBtn>

                    <Divider />

                    {/* ── Link ── */}
                    <ToolbarBtn
                        active={editor.isActive('link')}
                        onClick={handleInsertLink}
                        title={`${t('editor.link')} (Ctrl+K)`}
                    >
                        <Link2 size={15} />
                    </ToolbarBtn>
                    {editor.isActive('link') && (
                        <ToolbarBtn
                            onClick={() => editor.chain().focus().unsetLink().run()}
                            title={t('editor.remove_link')}
                        >
                            <Unlink size={15} />
                        </ToolbarBtn>
                    )}

                    {/* ── Table ── */}
                    <ToolbarBtn onClick={handleInsertTable} title={t('editor.insert_table')}>
                        <TableIcon size={15} />
                    </ToolbarBtn>

                    <Divider />

                    {/* ── Show invisibles ── */}
                    <ToolbarBtn
                        active={showInvisibles}
                        onClick={() => {
                            setShowInvisibles((v) => !v);
                            editor.commands.toggleInvisibleCharacters();
                        }}
                        title={t('editor.show_formatting_marks')}
                    >
                        <span style={{ fontSize: 14, lineHeight: 1, fontFamily: 'serif', fontWeight: 400 }}>¶</span>
                    </ToolbarBtn>

                    {allowPageMode && (
                        <>
                            <Divider />

                            {/* ── A4 page mode ── */}
                            <ToolbarBtn
                                active={pageMode}
                                onClick={() => setPageMode((v) => !v)}
                                title={pageMode ? t('editor.switchToCompactView') : t('editor.switchToPageView')}
                            >
                                <FileText size={15} />
                            </ToolbarBtn>
                        </>
                    )}
                </div>
            )}

            {/* ── Editor area ── */}
            <div style={{ display: 'flex', alignItems: 'flex-start' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                    {pageMode ? (
                        // Deliberately hardcoded to a light "paper" look, matching the rest of this
                        // editor's chrome (toolbar, borders) — this component always renders like a
                        // white document regardless of app theme. Previously this used theme vars,
                        // which under the dark theme made the page background near-black while the
                        // text stayed the editor's hardcoded dark colour, i.e. unreadable.
                        <div
                            style={{
                                background: '#f1f5f9',
                                padding: '32px 24px',
                                minHeight: 500,
                            }}
                            className={showInvisibles ? 'show-invisibles' : ''}
                        >
                            <div
                                data-testid="essay-page"
                                data-essay-page=""
                                style={{
                                    width: '100%',
                                    maxWidth: 794,
                                    minHeight: 1123,
                                    margin: '0 auto',
                                    background: '#fff',
                                    color: PAGE_INK,
                                    boxShadow: '0 4px 24px rgba(0,0,0,0.14)',
                                    borderRadius: 2,
                                    padding: '96px 96px 96px',
                                    boxSizing: 'border-box',
                                }}
                            >
                                <EditorContent editor={editor} />
                            </div>
                        </div>
                    ) : (
                        <div
                            style={{ padding: '18px 22px', minHeight }}
                            className={showInvisibles ? 'show-invisibles' : ''}
                        >
                            <EditorContent editor={editor} />
                        </div>
                    )}
                </div>
                {editable && showTableOfContents && <TableOfContentsSidebar data={tocData} />}
            </div>

            {editable && showDragHandle && (
                <DragHandle editor={editor}>
                    {/* TipTap owns the drag, so this grip gets no `dragHandleProps` and therefore no
                        role — a name is carried by sr-only text rather than an invalid `aria-label`
                        on a role-less span (#697). `touch-action: none` lives on `.drag-handle` so
                        the wrapper's 4px padding cannot start a browser pan. */}
                    <CardGrip size={14} hitArea={false} style={{ padding: 2, margin: 0 }}>
                        <GripVertical size={14} aria-hidden="true" />
                        <span className="sr-only">{t('editor.dragToReorder')}</span>
                    </CardGrip>
                </DragHandle>
            )}

            {/* ── Table context controls (shown when cursor is inside a table) ── */}
            {editable && editor.isActive('table') && (
                <div
                    style={{
                        display: 'flex',
                        gap: 6,
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        padding: '8px 12px',
                        borderTop: '1px solid var(--border)',
                        background: 'var(--bg-elevated)',
                        fontSize: '0.75rem',
                    }}
                >
                    <span style={{ color: 'var(--text-muted)', fontWeight: 600, marginRight: 4 }}>Table:</span>
                    <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ fontSize: '0.72rem', padding: '2px 8px' }}
                        onClick={() => editor.chain().focus().addColumnAfter().run()}
                    >
                        + Column
                    </button>
                    <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ fontSize: '0.72rem', padding: '2px 8px' }}
                        onClick={() => editor.chain().focus().addRowAfter().run()}
                    >
                        + Row
                    </button>
                    <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ fontSize: '0.72rem', padding: '2px 8px' }}
                        onClick={() => editor.chain().focus().deleteColumn().run()}
                    >
                        − Column
                    </button>
                    <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ fontSize: '0.72rem', padding: '2px 8px' }}
                        onClick={() => editor.chain().focus().deleteRow().run()}
                    >
                        − Row
                    </button>
                    <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ fontSize: '0.72rem', padding: '2px 8px', color: 'var(--red-text)' }}
                        onClick={() => editor.chain().focus().deleteTable().run()}
                    >
                        Delete table
                    </button>
                </div>
            )}

            {/* ── Scoped styles ── */}
            <style>{`
                ${TIPTAP_CONTENT_STYLES}

                /* ── Show invisibles ── */
                .show-invisibles .essay-editor-content p::after { content: '¶'; color: var(--text-dim); font-weight: 400; margin-left: 2px; pointer-events: none; }
                .show-invisibles .essay-editor-content br::after { content: '↵'; color: var(--text-dim); pointer-events: none; }
                /* Page-scoped ink: the sheet is white in every theme, so these glyphs cannot
                   inherit the theme's tertiary text tone — but only inside the A4 page box;
                   the compact editor sits on a themed surface and keeps --text-dim above. */
                .show-invisibles [data-testid="essay-page"] .essay-editor-content p::after { color: var(--page-dim-ink, #475569); }
                .show-invisibles [data-testid="essay-page"] .essay-editor-content br::after { color: var(--page-dim-ink, #475569); }
            `}</style>
        </div>
    );
}
