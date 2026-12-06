import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Printer, ZoomIn, ZoomOut } from 'lucide-react';
import type { Test } from '../../types';
import TiptapEditor from '../Editor/TiptapEditor';
import {
    DEFAULT_TEST_PREVIEW_OPTIONS,
    TEST_PREVIEW_BASE_MARGIN_MM,
    buildTestPreviewHtml,
    buildTestPreviewSections,
    type TestPreviewOptions,
    type TestPreviewScope,
} from '../../utils/testExamExportHtml';
import { withoutBrowserPrintChrome } from '../../utils/pdfExport';
import { EXAM_PAGE_MM } from '../../utils/testExamContent';

export type PrintTextFields = Pick<Test, 'printHeader' | 'printIntro' | 'printFooter'>;

interface Props {
    test: Test;
    onChange: (patch: PrintTextFields) => void;
    /** Question open in the builder — narrows the print scope to it, together with its section. */
    questionId?: string;
    /** Section of the open question, for the section print scope. */
    sectionId?: string;
}

const MM_TO_PX = 96 / 25.4;
const PAGE_WIDTH_PX = Math.round(EXAM_PAGE_MM.width * MM_TO_PX);
const PAGE_HEIGHT_PX = Math.round(EXAM_PAGE_MM.height * MM_TO_PX);
const PAGE_PADDING_PX = Math.round(15 * MM_TO_PX);
const RENDER_DEBOUNCE_MS = 250;
/** Printable band per printed page: A4 height minus the header/footer spacer bands. */
const PRINT_CONTENT_HEIGHT_PX = Math.round((EXAM_PAGE_MM.height - 2 * TEST_PREVIEW_BASE_MARGIN_MM) * MM_TO_PX);

const SCOPE_KEYS: Record<TestPreviewScope, string> = {
    all: 'tests.a4_scope_all',
    section: 'tests.a4_scope_section',
    question: 'tests.a4_scope_question',
};
const SCALES = [1, 0.95, 0.9, 0.85, 0.8];
const MARGINS_MM = [10, 15, 20];

function useDebounced<T>(value: T, delay: number): T {
    const [debounced, setDebounced] = useState(value);
    useEffect(() => {
        const timer = setTimeout(() => setDebounced(value), delay);
        return () => clearTimeout(timer);
    }, [value, delay]);
    return debounced;
}

/** Scale that makes the A4 page fit the pane width, never enlarging past 100%. */
function useFitScale(ref: React.RefObject<HTMLElement | null>): number {
    const [scale, setScale] = useState(1);
    useEffect(() => {
        const el = ref.current;
        const Observer = (globalThis as { ResizeObserver?: new (callback: () => void) => ResizeObserver })
            .ResizeObserver;
        /* v8 ignore next -- ResizeObserver is missing in the jsdom test environment */
        if (!el || !Observer) return;
        const observer = new Observer(() => {
            setScale(Math.min(1, Math.max(0.3, (el.clientWidth - 24) / PAGE_WIDTH_PX)));
        });
        observer.observe(el);
        return () => observer.disconnect();
    }, [ref]);
    return scale;
}

/**
 * Printed page count, measured on the real print document.
 *
 * The measurement runs in a hidden iframe that is written exactly like printHtml's document
 * (`@page margin: 0`, body side padding, the same content), because the app's own stylesheet does
 * not apply to the print frame — measuring the on-screen sheet overstated a 4-page test by two
 * pages. Dividing by an A4 page's printable band (height minus the header/footer spacers) then gives
 * the PDF's page count; `page-break-inside: avoid` cards can still shift by one page, which is the
 * stated tolerance.
 */
function usePageCount(ref: React.RefObject<HTMLIFrameElement | null>, printDocument: string): number {
    const [pages, setPages] = useState(1);
    useEffect(() => {
        const doc = ref.current?.contentDocument;
        /* v8 ignore next -- a browser without iframe documents cannot measure the print flow */
        if (!doc) return;
        doc.open();
        doc.write(printDocument);
        doc.close();
        let cancelled = false;
        let attempts = 0;
        // The sheet's layout height is what the print paginator sees (it already reflects the print
        // size's zoom), so it is divided as-is. A frame that has not laid out yet reads 0 — retry
        // briefly rather than reporting a one-page test.
        const measure = () => {
            if (cancelled) return;
            const sheet = doc.querySelector<HTMLElement>('.print-page');
            const height = sheet?.scrollHeight || doc.body?.scrollHeight || 0;
            if (height > 0) {
                setPages(Math.max(1, Math.ceil(height / PRINT_CONTENT_HEIGHT_PX)));
                return;
            }
            attempts += 1;
            if (attempts < 20) setTimeout(measure, 30);
        };
        const frame = requestAnimationFrame(measure);
        return () => {
            cancelled = true;
            cancelAnimationFrame(frame);
        };
    }, [ref, printDocument]);
    return pages;
}

export default function TestA4Preview({ test, onChange, questionId, sectionId }: Props) {
    const { t } = useTranslation();
    const [options, setOptions] = useState<TestPreviewOptions>(DEFAULT_TEST_PREVIEW_OPTIONS);
    const [zoomStep, setZoomStep] = useState(0);
    const viewportRef = useRef<HTMLDivElement>(null);
    const measureRef = useRef<HTMLIFrameElement>(null);
    const fit = useFitScale(viewportRef);
    const scale = Math.min(1.5, Math.max(0.3, fit + zoomStep * 0.1));
    // The page is a miniature of the printed sheet, but its editing chrome is not: the toolbar is
    // counter-scaled back to authored size so its buttons stay 26px on screen (WCAG 2.5.8) at any
    // fit scale, while the page content keeps the print scale. The print-size control zooms the whole
    // sheet too, so the preview shows what the paper will look like.
    const sheetScale = scale * options.scale;
    const pageStyle = { zoom: sheetScale, '--a4-zoom': 1 / sheetScale } as React.CSSProperties;

    const settled = useDebounced(test, RENDER_DEBOUNCE_MS);
    const focus = useMemo(() => ({ questionId, sectionId }), [questionId, sectionId]);
    const sections = useMemo(() => buildTestPreviewSections(settled, options, focus), [settled, options, focus]);
    // The document printHtml() builds for this preview, measured as-is: no app stylesheets, the same
    // zero @page margin and body padding, and the chosen print size already zoomed in.
    const printDocument = useMemo(
        () =>
            `<!doctype html><html><head><style>@page { size: portrait; margin: 0 } html { overflow: hidden } body { margin: 0; padding: 0 ${TEST_PREVIEW_BASE_MARGIN_MM}mm }</style></head><body>${withoutBrowserPrintChrome(
                buildTestPreviewHtml(settled, options, focus)
            )}</body></html>`,
        [settled, options, focus]
    );
    const pageCount = usePageCount(measureRef, printDocument);

    const setOption = <K extends keyof TestPreviewOptions>(key: K, value: TestPreviewOptions[K]) =>
        setOptions((o) => ({ ...o, [key]: value }));

    const print = async () => {
        const { printHtml } = await import('../../utils/pdfExport');
        await printHtml(
            withoutBrowserPrintChrome(buildTestPreviewHtml(test, options, focus)),
            'portrait',
            undefined,
            undefined,
            { hideBrowserChrome: true, waitForPrintDialog: true }
        );
    };

    const editor = (label: string, field: keyof PrintTextFields, placeholder: string) => (
        <div className="a4-preview-editable" data-testid={`a4-${field}`}>
            <span className="a4-preview-editable-label">{label}</span>
            <TiptapEditor
                content={test[field] ?? ''}
                onChange={(html) => onChange({ [field]: html === '<p></p>' ? undefined : html })}
                placeholder={placeholder}
            />
        </div>
    );

    const scopedOut = (options.scope === 'question' && !questionId) || (options.scope === 'section' && !sectionId);

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                <strong style={{ marginRight: 'auto' }}>{t('tests.a4_preview_title')}</strong>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.8rem' }}>
                    <input
                        type="checkbox"
                        checked={options.answerKey}
                        onChange={(e) => setOption('answerKey', e.target.checked)}
                    />
                    {t('tests.a4_answer_key')}
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.8rem' }}>
                    <input
                        type="checkbox"
                        checked={options.showPoints}
                        onChange={(e) => setOption('showPoints', e.target.checked)}
                    />
                    {t('tests.a4_show_points')}
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.8rem' }}>
                    <span className="text-muted text-xs">{t('tests.a4_print_scope')}</span>
                    <select
                        data-testid="a4-scope"
                        aria-label={t('tests.a4_print_scope')}
                        value={options.scope}
                        onChange={(e) => setOption('scope', e.target.value as TestPreviewScope)}
                        style={{ fontSize: '0.8rem' }}
                    >
                        {(Object.keys(SCOPE_KEYS) as TestPreviewScope[]).map((scopeOption) => (
                            <option
                                key={scopeOption}
                                value={scopeOption}
                                disabled={
                                    (scopeOption === 'question' && !questionId) ||
                                    (scopeOption === 'section' && !sectionId)
                                }
                            >
                                {t(SCOPE_KEYS[scopeOption])}
                            </option>
                        ))}
                    </select>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.8rem' }}>
                    <span className="text-muted text-xs">{t('tests.a4_scale')}</span>
                    <select
                        data-testid="a4-scale"
                        aria-label={t('tests.a4_scale')}
                        value={options.scale}
                        onChange={(e) => setOption('scale', Number(e.target.value))}
                        style={{ fontSize: '0.8rem' }}
                    >
                        {SCALES.map((value) => (
                            <option key={value} value={value}>
                                {Math.round(value * 100)}%
                            </option>
                        ))}
                    </select>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.8rem' }}>
                    <span className="text-muted text-xs">{t('tests.a4_margin')}</span>
                    <select
                        data-testid="a4-margin"
                        aria-label={t('tests.a4_margin')}
                        value={options.marginMm}
                        onChange={(e) => setOption('marginMm', Number(e.target.value))}
                        style={{ fontSize: '0.8rem' }}
                    >
                        {MARGINS_MM.map((value) => (
                            <option key={value} value={value}>
                                {value} mm
                            </option>
                        ))}
                    </select>
                </label>
                <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    data-testid="a4-zoom-out"
                    aria-label={t('tests.a4_zoom_out')}
                    onClick={() => setZoomStep((z) => z - 1)}
                >
                    <ZoomOut size={14} />
                </button>
                <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    data-testid="a4-zoom-in"
                    aria-label={t('tests.a4_zoom_in')}
                    onClick={() => setZoomStep((z) => z + 1)}
                >
                    <ZoomIn size={14} />
                </button>
                <button type="button" className="btn btn-primary btn-sm" onClick={print}>
                    <Printer size={14} /> {t('tests.a4_print')}
                </button>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className="text-muted text-xs" aria-live="polite" data-testid="a4-page-count">
                    {t('tests.a4_page_count', { count: pageCount })}
                </span>
                {scopedOut && <span className="text-muted text-xs">{t('tests.a4_scope_unavailable')}</span>}
            </div>
            <div
                ref={viewportRef}
                style={{
                    overflow: 'auto',
                    maxHeight: 'calc(100vh - 170px)',
                    padding: 12,
                    borderRadius: 8,
                    background: 'var(--bg-elevated)',
                    border: '1px solid var(--border)',
                }}
            >
                <style>{`
                    .a4-page {
                        box-sizing: border-box;
                        position: relative;
                        width: ${PAGE_WIDTH_PX}px;
                        min-height: ${PAGE_HEIGHT_PX}px;
                        padding: ${PAGE_PADDING_PX}px;
                        margin: 0 auto;
                        background-color: #fff;
                        background-image: repeating-linear-gradient(to bottom, transparent 0, transparent ${PAGE_HEIGHT_PX - 2}px, #cbd5e1 ${PAGE_HEIGHT_PX - 2}px, #cbd5e1 ${PAGE_HEIGHT_PX}px);
                        color: #1e293b;
                        box-shadow: 0 2px 12px rgba(0, 0, 0, 0.25);
                        font-size: 13px;
                    }
                    .a4-page-break { position: absolute; left: 0; right: 0; height: 0; border-top: 2px dashed #ef4444; pointer-events: none; }
                    .a4-page-break span { position: absolute; right: 8px; top: -15px; padding: 0 4px; background: #fff; color: #b91c1c; font-size: 10px; font-weight: 600; }
                    .a4-preview-editable { position: relative; margin: 6px 0; border: 1px dashed #cbd5e1; border-radius: 4px; padding: 4px 6px; }
                    .a4-preview-editable:focus-within { border-color: var(--focus-ring); }
                    .a4-preview-editable-label { position: absolute; top: -9px; left: 8px; padding: 0 4px; background: #fff; font-size: 10px; color: #475569; text-transform: uppercase; letter-spacing: 0.04em; }
                    .a4-page .tiptap-editor-content { color: #1e293b; min-height: 28px; padding: 6px 8px; font-size: 13px; }
                    .a4-page .tiptap-toolbar { zoom: var(--a4-zoom, 1); }
                `}</style>
                <iframe
                    ref={measureRef}
                    aria-hidden="true"
                    tabIndex={-1}
                    title=""
                    data-testid="a4-print-frame"
                    className="a4-print-frame"
                    style={{
                        position: 'absolute',
                        left: -10000,
                        top: 0,
                        width: PAGE_WIDTH_PX,
                        height: 1,
                        border: 0,
                        visibility: 'hidden',
                    }}
                />
                <div style={{ width: PAGE_WIDTH_PX * scale, margin: '0 auto' }}>
                    <div className="a4-page" data-testid="a4-page" style={pageStyle}>
                        {Array.from({ length: pageCount - 1 }, (_, index) => (
                            <div
                                key={index}
                                className="a4-page-break"
                                data-testid={`a4-page-break-${index + 1}`}
                                aria-hidden="true"
                                style={{ top: PAGE_HEIGHT_PX * (index + 1) }}
                            >
                                <span>{t('tests.a4_page_label', { number: index + 2 })}</span>
                            </div>
                        ))}
                        {editor(t('tests.a4_header_label'), 'printHeader', t('tests.a4_header_placeholder'))}
                        <div dangerouslySetInnerHTML={{ __html: sections.top }} />
                        {editor(t('tests.a4_intro_label'), 'printIntro', t('tests.a4_intro_placeholder'))}
                        <div dangerouslySetInnerHTML={{ __html: sections.questions }} />
                        {editor(t('tests.a4_footer_label'), 'printFooter', t('tests.a4_footer_placeholder'))}
                    </div>
                </div>
            </div>
            <p className="text-muted text-xs" style={{ margin: 0 }}>
                {t('tests.a4_preview_hint')}
            </p>
        </div>
    );
}
