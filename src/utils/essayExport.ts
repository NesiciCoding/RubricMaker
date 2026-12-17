import {
    Document,
    Packer,
    Paragraph,
    TextRun,
    HeadingLevel,
    PageBreak,
    Table,
    TableRow,
    TableCell,
    WidthType,
    BorderStyle,
    AlignmentType,
    LineRuleType,
    ExternalHyperlink,
    type ImageRun,
} from 'docx';
import { saveAs } from 'file-saver';
import DOMPurify from 'dompurify';
import i18n from 'i18next';
import { formatDate } from './dateFormat';
import type {
    EssayAssignment,
    EssaySubmission,
    Student,
    StudentRubric,
    Rubric,
    GradeScale,
    DocumentAnalysisResult,
    VocabularyItem,
    ExportTemplate,
    DocumentMark,
} from '../types';
import { buildDocxStyles, buildRubricGridDocxChildren } from './docxExport';
import { printForExport, buildRubricHTML } from './pdfExport';
import { sanitizeFilename } from './exportDataPrep';
import { saveZippedFiles } from './zipExport';
import { safeHref } from './safeUrl';
import {
    buildMarkedEssay,
    formatMarkLine,
    groupMarkList,
    markListParagraphLabel,
    markListTitle,
    type MarkListItem,
} from './markExport';

type EssayLike = Pick<EssayAssignment, 'title'>;

export function escapeHtml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// ponytail: walks only the tags EssayEditor's TipTap config actually emits (p, h1-3, strong/em/u/s,
// sup/sub, color/highlight/font/line-height spans, ul/ol/li incl. task lists, blockquote, hr, a, br,
// table, and the `dir` attribute from TipTap's text direction). Markdown has no native representation
// for paragraph text-align/line-height/direction, so those degrade silently there (DOCX carries them);
// everything else round-trips in both formats.
function parseEssayHtml(html: string): HTMLElement {
    const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
    return doc.body.firstElementChild as HTMLElement;
}

/** Reads a single CSS property out of an element's inline `style` attribute (raw string, not the computed/normalized CSSStyleDeclaration, so hex colors survive intact). */
function styleValue(el: HTMLElement, prop: string): string | undefined {
    const raw = el.getAttribute('style');
    if (!raw) return undefined;
    return new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`, 'i').exec(raw)?.[1]?.trim();
}

/** docx throws on anything but a 6-digit hex, so keywords like `inherit`/`transparent` are dropped and `rgb()`/3-digit hex are converted. */
export function cssColorToHex(value: string | null | undefined): string | undefined {
    const v = value?.trim();
    if (!v) return undefined;
    const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v)?.[1];
    if (hex) return hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex;
    const rgb = /^rgba?\(\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*(?:[,/]\s*[\d.%]+\s*)?\)$/i.exec(v);
    if (!rgb) return undefined;
    return rgb
        .slice(1, 4)
        .map((n) => Math.min(255, Number(n)).toString(16).padStart(2, '0'))
        .join('');
}

function inlineMarkdown(el: ChildNode): string {
    /* v8 ignore next -- DOM text nodes always have a string value, so the ?? '' is unreachable */
    if (el.nodeType === Node.TEXT_NODE) return el.textContent ?? '';
    const node = el as HTMLElement;
    const inner = Array.from(node.childNodes).map(inlineMarkdown).join('');
    switch (node.tagName) {
        case 'STRONG':
        case 'B':
            return `**${inner}**`;
        case 'EM':
        case 'I':
            return `_${inner}_`;
        case 'S':
        case 'STRIKE':
        case 'DEL':
            return `~~${inner}~~`;
        case 'U':
            return `<u>${inner}</u>`;
        case 'SUP':
            return `<sup>${inner}</sup>`;
        case 'SUB':
            return `<sub>${inner}</sub>`;
        case 'MARK': {
            const bg = styleValue(node, 'background-color') ?? node.getAttribute('data-color');
            return bg ? `<mark style="background-color: ${bg}">${inner}</mark>` : `==${inner}==`;
        }
        case 'A':
            return `[${inner}](${node.getAttribute('href') ?? ''})`;
        case 'BR':
            return '\n';
        case 'SPAN': {
            const color = styleValue(node, 'color');
            const fontFamily = styleValue(node, 'font-family');
            const fontSize = styleValue(node, 'font-size');
            const styles = [
                color && `color: ${color}`,
                fontFamily && `font-family: ${fontFamily}`,
                fontSize && `font-size: ${fontSize}`,
            ].filter(Boolean);
            return styles.length > 0 ? `<span style="${styles.join('; ')}">${inner}</span>` : inner;
        }
        default:
            return inner;
    }
}

function blockToMarkdown(node: Element, listDepth = 0): string {
    const tag = node.tagName;
    switch (tag) {
        case 'H1':
            return `# ${inlineMarkdown(node).trim()}\n\n`;
        case 'H2':
            return `## ${inlineMarkdown(node).trim()}\n\n`;
        case 'H3':
            return `### ${inlineMarkdown(node).trim()}\n\n`;
        case 'P':
            return `${inlineMarkdown(node).trim()}\n\n`;
        case 'BLOCKQUOTE':
            return `> ${inlineMarkdown(node).trim()}\n\n`;
        case 'HR':
            return `---\n\n`;
        case 'UL':
        case 'OL': {
            const isTaskList = node.getAttribute('data-type') === 'taskList';
            return (
                Array.from(node.children)
                    .map((li, i) => {
                        const marker = isTaskList
                            ? li.getAttribute('data-checked') === 'true'
                                ? '- [x]'
                                : '- [ ]'
                            : tag === 'OL'
                              ? `${i + 1}.`
                              : '-';
                        // Task items wrap their text in a <div>/<label>; strip those, keep nested lists out of scope.
                        /* v8 ignore next -- li.textContent is always a string, so the trailing ?? '' is unreachable */
                        const text = isTaskList
                            ? (li.querySelector('div')?.textContent?.trim() ?? li.textContent?.trim() ?? '')
                            : inlineMarkdown(li).trim();
                        return `${'  '.repeat(listDepth)}${marker} ${text}`;
                    })
                    .join('\n') + '\n\n'
            );
        }
        case 'TABLE': {
            const rows = Array.from(node.querySelectorAll('tr'));
            if (rows.length === 0) return '\n\n';
            const cellsOf = (row: Element) =>
                Array.from(row.children).map((cell) => {
                    /* v8 ignore next -- DOM textContent is always a string, so the ?? '' is unreachable */
                    const raw = cell.textContent?.trim() ?? '';
                    return raw.replace(/\\/g, '\\\\').replace(/\|/g, '\\|');
                });
            const header = cellsOf(rows[0]);
            const body = rows.slice(1).map(cellsOf);
            const lines = [
                `| ${header.join(' | ')} |`,
                `| ${header.map(() => '---').join(' | ')} |`,
                ...body.map((row) => `| ${row.join(' | ')} |`),
            ];
            return lines.join('\n') + '\n\n';
        }
        default:
            /* v8 ignore next -- DOM textContent is always a string, so the ?? '' is unreachable */
            return `${node.textContent?.trim() ?? ''}\n\n`;
    }
}

/** Converts EssayEditor's TipTap HTML output to Markdown. */
export function htmlToMarkdown(html: string): string {
    const root = parseEssayHtml(html);
    return Array.from(root.children)
        .map((child) => blockToMarkdown(child))
        .join('')
        .trim();
}

interface InlineStyle {
    bold: boolean;
    italics: boolean;
    underline: boolean;
    strike: boolean;
    superScript: boolean;
    subScript: boolean;
    color?: string;
    highlightFill?: string;
    font?: string;
    size?: number; // half-points
    hidden?: boolean;
    rtl?: boolean;
    images?: DocxImageMap;
}

/** Pre-fetched images by <img src>, so the synchronous converters can place each one in its own paragraph/cell/list item. A factory, because one ImageRun instance must not be reused for two occurrences. */
export type DocxImageMap = ReadonlyMap<string, () => ImageRun>;

const PLAIN_STYLE: InlineStyle = {
    bold: false,
    italics: false,
    underline: false,
    strike: false,
    superScript: false,
    subScript: false,
};

function plainStyle(images?: DocxImageMap): InlineStyle {
    return images ? { ...PLAIN_STYLE, images } : PLAIN_STYLE;
}

function ptToHalfPoints(size: string): number | undefined {
    const m = /^([\d.]+)\s*(px|pt)?$/i.exec(size.trim());
    if (!m) return undefined;
    const n = parseFloat(m[1]);
    if (!Number.isFinite(n)) return undefined;
    return n === 0 ? 0 : Math.max(2, Math.round(n * (m[2]?.toLowerCase() === 'px' ? 1.5 : 2)));
}

/** A block's own font-size is the base for its text; without it the paragraph's runs fall back to the document default and diverge from sibling blocks. */
function blockStyle(node: Element, parent?: Element, images?: DocxImageMap): InlineStyle {
    const fontSize =
        styleValue(node as HTMLElement, 'font-size') ?? (parent && styleValue(parent as HTMLElement, 'font-size'));
    const size = fontSize ? ptToHalfPoints(fontSize) : undefined;
    const base = isRtlBlock(node, parent) ? { ...plainStyle(images), rtl: true } : plainStyle(images);
    if (size === 0) return { ...base, hidden: true };
    return size ? { ...base, size } : base;
}

const FIRST_STRONG_CHAR =
    /[A-Za-z\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF\u0590-\u05FF\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
const RTL_CHAR = /[\u0590-\u05FF\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;

/**
 * TipTap writes the paragraph direction as `dir`, and `dir` is inherited, so a list item's paragraph takes the
 * list's direction. `auto` follows the first strong character, as browsers do.
 */
function isRtlBlock(node: Element, parent?: Element): boolean {
    const dir = (node.closest('[dir]') ?? parent?.closest('[dir]'))?.getAttribute('dir')?.toLowerCase();
    const cssDirection = styleValue(node as HTMLElement, 'direction')?.toLowerCase();
    if (dir === 'rtl' || cssDirection === 'rtl') return true;
    if (dir !== 'auto') return false;
    const first = FIRST_STRONG_CHAR.exec(node.textContent ?? '')?.[0];
    return !!first && RTL_CHAR.test(first);
}

export type DocxInline = TextRun | ImageRun | ExternalHyperlink;

function inlineDocxRuns(el: ChildNode, style: InlineStyle = PLAIN_STYLE): DocxInline[] {
    if (el.nodeType === Node.TEXT_NODE) {
        /* v8 ignore next -- a text node's value is always a string, so the ?? '' never fires */
        const text = el.textContent ?? '';
        /* v8 ignore next -- empty text nodes are never produced by HTML parsing */
        if (!text) return [];
        return [
            new TextRun({
                text,
                bold: style.bold,
                italics: style.italics,
                strike: style.strike,
                underline: style.underline ? {} : undefined,
                superScript: style.superScript || undefined,
                subScript: style.subScript || undefined,
                color: style.color,
                font: style.font,
                size: style.size,
                vanish: style.hidden || undefined,
                shading: style.highlightFill ? { fill: style.highlightFill } : undefined,
                rightToLeft: style.rtl || undefined,
            }),
        ];
    }
    const node = el as HTMLElement;
    const tag = node.tagName;
    if (tag === 'BR') return [new TextRun({ break: 1 })];
    if (tag === 'A') {
        const href = safeHref(node.getAttribute('href'));
        const color = cssColorToHex(styleValue(node, 'color')) ?? style.color ?? '0563C1';
        const linkStyle: InlineStyle = { ...style, underline: true, color };
        const runs = Array.from(node.childNodes).flatMap((child) => inlineDocxRuns(child, href ? linkStyle : style));
        return href && runs.length > 0 ? [new ExternalHyperlink({ link: href, children: runs })] : runs;
    }
    if (tag === 'IMG') {
        const image = style.images?.get(node.getAttribute('src') ?? '');
        return image ? [image()] : [];
    }

    const color = styleValue(node, 'color');
    const fontFamily = styleValue(node, 'font-family');
    const fontSize = styleValue(node, 'font-size');
    const parsedSize = fontSize ? ptToHalfPoints(fontSize) : undefined;
    const highlightBg =
        tag === 'MARK' ? (styleValue(node, 'background-color') ?? node.getAttribute('data-color')) : undefined;
    const next: InlineStyle = {
        bold: style.bold || tag === 'STRONG' || tag === 'B',
        italics: style.italics || tag === 'EM' || tag === 'I',
        underline: style.underline || tag === 'U',
        strike: style.strike || tag === 'S' || tag === 'STRIKE' || tag === 'DEL',
        superScript: style.superScript || tag === 'SUP',
        subScript: style.subScript || tag === 'SUB',
        color: cssColorToHex(color) ?? style.color,
        highlightFill: cssColorToHex(highlightBg) ?? style.highlightFill,
        font: fontFamily ? fontFamily.split(',')[0].replace(/['"]/g, '').trim() : style.font,
        size: parsedSize ? parsedSize : style.size,
        hidden: style.hidden || parsedSize === 0,
        rtl: style.rtl,
        images: style.images,
    };
    return Array.from(node.childNodes).flatMap((child) => inlineDocxRuns(child, next));
}

function blockAlignment(node: Element): (typeof AlignmentType)[keyof typeof AlignmentType] | undefined {
    switch (styleValue(node as HTMLElement, 'text-align')) {
        case 'center':
            return AlignmentType.CENTER;
        case 'right':
            return AlignmentType.RIGHT;
        case 'justify':
            return AlignmentType.JUSTIFIED;
        case 'left':
            return AlignmentType.LEFT;
        default:
            return undefined;
    }
}

function blockSpacing(
    node: Element,
    parent?: Element
): { line: number; lineRule: (typeof LineRuleType)[keyof typeof LineRuleType] } | undefined {
    const lineHeight =
        styleValue(node as HTMLElement, 'line-height') ?? (parent && styleValue(parent as HTMLElement, 'line-height'));
    const m = lineHeight ? /^([\d.]+)\s*(%|px|pt)?$/i.exec(lineHeight.trim()) : null;
    const n = m ? parseFloat(m[1]) : NaN;
    if (!n || !Number.isFinite(n)) return undefined;
    switch (m?.[2]?.toLowerCase()) {
        case '%':
            return { line: Math.round((n / 100) * 240), lineRule: LineRuleType.AUTO };
        case 'px':
            return { line: Math.round(n * 15), lineRule: LineRuleType.AT_LEAST };
        case 'pt':
            return { line: Math.round(n * 20), lineRule: LineRuleType.AT_LEAST };
        default:
            return { line: Math.round(n * 240), lineRule: LineRuleType.AUTO };
    }
}

const TABLE_CELL_BORDER = { style: BorderStyle.SINGLE, size: 1, color: 'D1D5DB' };
const TABLE_CELL_BORDERS = {
    top: TABLE_CELL_BORDER,
    bottom: TABLE_CELL_BORDER,
    left: TABLE_CELL_BORDER,
    right: TABLE_CELL_BORDER,
};

function tableToDocx(node: Element, images?: DocxImageMap): Table {
    const rows = Array.from(node.querySelectorAll('tr'));
    return new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: rows.map(
            (row) =>
                new TableRow({
                    children: Array.from(row.children).map((cell) => {
                        const isHeader = cell.tagName === 'TH';
                        const inner = cell.querySelector(':scope > p') ?? cell;
                        const innerParent = inner === cell ? node : cell;
                        return new TableCell({
                            borders: TABLE_CELL_BORDERS,
                            shading: isHeader ? { fill: 'F1F5F9' } : undefined,
                            children: [
                                new Paragraph({
                                    spacing: blockSpacing(inner, innerParent),
                                    bidirectional: isRtlBlock(inner, innerParent) || undefined,
                                    children: Array.from(cell.childNodes).flatMap((c) =>
                                        inlineDocxRuns(
                                            c,
                                            isHeader
                                                ? { ...blockStyle(inner, innerParent, images), bold: true }
                                                : blockStyle(inner, innerParent, images)
                                        )
                                    ),
                                }),
                            ],
                        });
                    }),
                })
        ),
    });
}

function taskListToDocx(node: Element, images?: DocxImageMap): Paragraph[] {
    return Array.from(node.children).map((li) => {
        const checked = li.getAttribute('data-checked') === 'true';
        const content = li.querySelector(':scope > div') ?? li;
        const liStyle = blockStyle(content, content === li ? node : li, images);
        return new Paragraph({
            indent: { left: 360 },
            spacing: blockSpacing(content, content === li ? node : li),
            bidirectional: liStyle.rtl || undefined,
            children: [
                new TextRun({
                    text: checked ? '☑ ' : '☐ ',
                    size: liStyle.size,
                    vanish: liStyle.hidden || undefined,
                    rightToLeft: liStyle.rtl || undefined,
                }),
                ...Array.from(content.childNodes).flatMap((c) => inlineDocxRuns(c, liStyle)),
            ],
        });
    });
}

/** Splits TipTap HTML into the inline runs of a leading plain paragraph (so a caller can prefix a label on the same line) and the remaining blocks. */
export function htmlToDocxLead(
    html: string,
    images?: DocxImageMap
): {
    leadRuns: DocxInline[];
    leadRtl?: boolean;
    leadSize?: number;
    leadSpacing?: ReturnType<typeof blockSpacing>;
    rest: (Paragraph | Table)[];
} {
    const root = parseEssayHtml(html);
    const first = root.firstElementChild;
    if (!first || first.tagName !== 'P') return { leadRuns: [], rest: htmlToDocxChildren(html, undefined, images) };
    const leadStyle = blockStyle(first, undefined, images);
    const leadRuns = Array.from(first.childNodes).flatMap((c) => inlineDocxRuns(c, leadStyle));
    const rest = htmlToDocxChildren(
        Array.from(root.children)
            .slice(1)
            .map((n) => n.outerHTML)
            .join(''),
        undefined,
        images
    );
    return { leadRuns, leadRtl: leadStyle.rtl, leadSize: leadStyle.size, leadSpacing: blockSpacing(first), rest };
}

/** Converts EssayEditor's TipTap HTML output to docx Paragraph/Table nodes. */
export function htmlToDocxChildren(html: string, spacingAfter?: number, images?: DocxImageMap): (Paragraph | Table)[] {
    const root = parseEssayHtml(html);
    const children: (Paragraph | Table)[] = [];
    for (const node of Array.from(root.children)) {
        const tag = node.tagName;
        const alignment = blockAlignment(node);
        const spacing = blockSpacing(node);
        const bidirectional = isRtlBlock(node) || undefined;
        if (tag === 'H1' || tag === 'H2' || tag === 'H3') {
            const heading =
                tag === 'H1' ? HeadingLevel.HEADING_1 : tag === 'H2' ? HeadingLevel.HEADING_2 : HeadingLevel.HEADING_3;
            children.push(
                new Paragraph({
                    heading,
                    alignment,
                    spacing,
                    bidirectional,
                    children: Array.from(node.childNodes).flatMap((c) =>
                        inlineDocxRuns(c, blockStyle(node, undefined, images))
                    ),
                })
            );
        } else if (tag === 'BLOCKQUOTE') {
            children.push(
                new Paragraph({
                    indent: { left: 360 },
                    spacing,
                    bidirectional,
                    children: Array.from(node.childNodes).flatMap((c) =>
                        inlineDocxRuns(c, { ...blockStyle(node, undefined, images), italics: true })
                    ),
                })
            );
        } else if (tag === 'HR') {
            children.push(new Paragraph({ text: '────────────', spacing: { before: 100, after: 100 } }));
        } else if (tag === 'UL' || tag === 'OL') {
            if (node.getAttribute('data-type') === 'taskList') {
                children.push(...taskListToDocx(node, images));
            } else {
                Array.from(node.children).forEach((li, i) => {
                    const bullet = tag === 'OL' ? `${i + 1}. ` : '• ';
                    const inner = li.querySelector(':scope > p') ?? li;
                    const liStyle = blockStyle(inner, inner === li ? node : li, images);
                    children.push(
                        new Paragraph({
                            indent: { left: 360 },
                            spacing: blockSpacing(inner, inner === li ? node : li),
                            bidirectional: liStyle.rtl || undefined,
                            children: [
                                new TextRun({
                                    text: bullet,
                                    size: liStyle.size,
                                    vanish: liStyle.hidden || undefined,
                                    rightToLeft: liStyle.rtl || undefined,
                                }),
                                ...Array.from(li.childNodes).flatMap((c) => inlineDocxRuns(c, liStyle)),
                            ],
                        })
                    );
                });
            }
        } else if (tag === 'TABLE') {
            children.push(tableToDocx(node, images));
        } else {
            const runs =
                tag === 'IMG'
                    ? inlineDocxRuns(node, plainStyle(images))
                    : Array.from(node.childNodes).flatMap((c) =>
                          inlineDocxRuns(c, blockStyle(node, undefined, images))
                      );
            // A paragraph that held nothing but an image that could not be loaded would print as a blank line.
            if (runs.length === 0 && (tag === 'IMG' || node.querySelector('img'))) continue;
            children.push(
                new Paragraph({
                    alignment,
                    bidirectional,
                    spacing: spacingAfter === undefined ? spacing : { ...spacing, after: spacingAfter },
                    children: runs,
                })
            );
        }
    }
    return children;
}

function essayHeaderLine(student: Student, submission: EssaySubmission): string {
    const date = formatDate(submission.submittedAt, i18n.language);
    const words = i18n.t('essay.words_count', { count: submission.wordCount });
    return `${student.name} · ${date} · ${words}`;
}

function essayDocxHeader(assignment: EssayLike, student: Student, submission: EssaySubmission): Paragraph[] {
    return [
        new Paragraph({ text: assignment.title, heading: HeadingLevel.HEADING_1, spacing: { after: 80 } }),
        new Paragraph({
            children: [new TextRun({ text: essayHeaderLine(student, submission), color: '6b7280', size: 20 })],
            spacing: { after: 240 },
        }),
    ];
}

/** The marks that belong to one essay: drawn on its attachment, or on its body via `essayId`. */
export function marksForSubmission(
    marks: readonly DocumentMark[],
    submission: Pick<EssaySubmission, 'id'>,
    attachmentId?: string
): DocumentMark[] {
    return marks.filter(
        (m) => (attachmentId !== undefined && m.attachmentId === attachmentId) || m.essayId === submission.id
    );
}

function markedEssay(submission: EssaySubmission, marks: readonly DocumentMark[]) {
    return buildMarkedEssay({ html: submission.contentHtml, marks });
}

function markListHtml(items: readonly MarkListItem[]): string {
    if (items.length === 0) return '';
    const groups = groupMarkList(items)
        .map(
            (group) =>
                `<li class="proof-mark-list-group" style="break-inside:avoid;margin:2px 0">` +
                `<p class="proof-mark-list-para" style="margin:0;font-size:11px;color:#6b6357">${escapeHtml(markListParagraphLabel(group.block))}</p>` +
                `<ul style="margin:0;padding:0 0 0 12px;list-style:none">${group.items
                    .map(
                        (item) =>
                            `<li class="proof-mark-list-item" style="font-size:12px;line-height:1.35">${escapeHtml(formatMarkLine(item))}</li>`
                    )
                    .join('')}</ul></li>`
        )
        .join('');
    return (
        `<section class="proof-mark-list proof-mark-list--print" style="margin-top:16px;color:#1e293b">` +
        `<h3 class="proof-mark-list-title" style="margin:0 0 6px;font-size:12px;font-weight:600">${escapeHtml(markListTitle(items.length))}</h3>` +
        `<ol style="margin:0;padding:0;list-style:none">${groups}</ol></section>`
    );
}

function markListDocxChildren(items: readonly MarkListItem[]): Paragraph[] {
    if (items.length === 0) return [];
    return [
        new Paragraph({
            text: markListTitle(items.length),
            heading: HeadingLevel.HEADING_3,
            spacing: { before: 240, after: 80 },
        }),
        ...groupMarkList(items).flatMap((group) => [
            new Paragraph({
                children: [new TextRun({ text: markListParagraphLabel(group.block), color: '6b6357', size: 20 })],
                spacing: { before: 80, after: 20 },
                keepNext: true,
            }),
            ...group.items.map(
                (item) =>
                    new Paragraph({
                        children: [new TextRun({ text: formatMarkLine(item), size: 22 })],
                        indent: { left: 240 },
                        spacing: { after: 20 },
                    })
            ),
        ]),
    ];
}

function markListMarkdown(items: readonly MarkListItem[]): string {
    if (items.length === 0) return '';
    const lines = groupMarkList(items).flatMap((group) => [
        `**${markListParagraphLabel(group.block)}**`,
        ...group.items.map((item) => `- ${formatMarkLine(item)}`),
    ]);
    return `\n\n### ${markListTitle(items.length)}\n\n${lines.join('\n')}`;
}

function essayHtmlHeader(
    assignment: EssayLike,
    student: Student,
    submission: EssaySubmission,
    marks: readonly DocumentMark[] = []
): string {
    const marked = markedEssay(submission, marks);
    return `
  <div class="print-page" style="page-break-after: always; color: #1e293b; background: #fff;">
    <h1 style="margin:0 0 4px;font-size:20px">${escapeHtml(assignment.title)}</h1>
    <div style="color:#6b7280;font-size:13px;margin-bottom:18px">${escapeHtml(essayHeaderLine(student, submission))}</div>
    ${DOMPurify.sanitize(marked.html)}${markListHtml(marked.listByParagraph)}
  </div>`;
}

function buildEssayMarkdown(
    assignment: EssayLike,
    student: Student,
    submission: EssaySubmission,
    marks: readonly DocumentMark[] = []
) {
    const list = markListMarkdown(markedEssay(submission, marks).listByParagraph);
    const md = `# ${assignment.title}\n\n_${essayHeaderLine(student, submission)}_\n\n${htmlToMarkdown(submission.contentHtml)}${list}\n`;
    return {
        name: `${sanitizeFilename(student.name)}_${sanitizeFilename(assignment.title)}.md`,
        blob: new Blob([md], { type: 'text/markdown' }),
    };
}

async function buildEssayDocx(
    assignment: EssayLike,
    student: Student,
    submission: EssaySubmission,
    styleTemplate?: ExportTemplate,
    marks: readonly DocumentMark[] = []
) {
    const marked = markedEssay(submission, marks);
    const doc = new Document({
        styles: buildDocxStyles(undefined, styleTemplate),
        sections: [
            {
                children: [
                    ...essayDocxHeader(assignment, student, submission),
                    ...htmlToDocxChildren(marked.html),
                    ...markListDocxChildren(marked.listByParagraph),
                ],
            },
        ],
    });
    return {
        name: `${sanitizeFilename(student.name)}_${sanitizeFilename(assignment.title)}.docx`,
        blob: await Packer.toBlob(doc),
    };
}

export async function exportEssayMarkdown(
    assignment: EssayLike,
    student: Student,
    submission: EssaySubmission,
    claimFilename: (name: string) => string = (name) => name,
    marks: readonly DocumentMark[] = []
) {
    const { name, blob } = buildEssayMarkdown(assignment, student, submission, marks);
    saveAs(blob, claimFilename(name));
}

export async function exportEssayDocx(
    assignment: EssayLike,
    student: Student,
    submission: EssaySubmission,
    styleTemplate?: ExportTemplate,
    claimFilename: (name: string) => string = (name) => name,
    marks: readonly DocumentMark[] = []
) {
    const { name, blob } = await buildEssayDocx(assignment, student, submission, styleTemplate, marks);
    saveAs(blob, claimFilename(name));
}

export async function exportEssayPdf(
    assignment: EssayLike,
    student: Student,
    submission: EssaySubmission,
    styleTemplate?: ExportTemplate,
    marks: readonly DocumentMark[] = []
) {
    await printForExport(essayHtmlHeader(assignment, student, submission, marks), 'portrait', undefined, styleTemplate);
}

interface EssayBatchEntry {
    assignment: EssayLike;
    student: Student;
    submission: EssaySubmission;
    /** This essay's own marks (see `marksForSubmission`); omitted means an unmarked export. */
    marks?: readonly DocumentMark[];
}

export async function exportEssaysBatch(
    entries: EssayBatchEntry[],
    format: 'markdown' | 'docx' | 'pdf',
    mode: 'separate' | 'combined',
    styleTemplate?: ExportTemplate,
    zipName?: string
) {
    // Scope batch downloads to the assignment (like the with-rubric batch already does) so two
    // class exports don't both land in Downloads as an identical `essays.zip`.
    const scope = entries[0] ? sanitizeFilename(entries[0].assignment.title) : 'essays';
    const zip = zipName ?? `${scope}.zip`;
    if (mode === 'separate') {
        // "Separate" only means separate files, not separate downloads: N saveAs() calls make the
        // browser prompt for (or block) everything after the first (#701). PDFs stay one dialog each —
        // the point of that mode is a print job per essay.
        if (format === 'pdf') {
            for (const { assignment, student, submission, marks } of entries) {
                await exportEssayPdf(assignment, student, submission, styleTemplate, marks);
            }
            return;
        }
        const files = [];
        for (const { assignment, student, submission, marks } of entries) {
            files.push(
                format === 'markdown'
                    ? buildEssayMarkdown(assignment, student, submission, marks)
                    : await buildEssayDocx(assignment, student, submission, styleTemplate, marks)
            );
        }
        await saveZippedFiles(files, zip);
        return;
    }

    if (format === 'markdown') {
        const md = entries
            .map(
                ({ assignment, student, submission, marks }) =>
                    `# ${assignment.title}\n\n_${essayHeaderLine(student, submission)}_\n\n${htmlToMarkdown(submission.contentHtml)}${markListMarkdown(markedEssay(submission, marks ?? []).listByParagraph)}`
            )
            .join('\n\n---\n\n');
        saveAs(new Blob([md], { type: 'text/markdown' }), `${scope}_batch.md`);
        return;
    }

    if (format === 'docx') {
        const children = entries.flatMap(({ assignment, student, submission, marks }, idx) => {
            const marked = markedEssay(submission, marks ?? []);
            return [
                ...(idx > 0 ? [new Paragraph({ children: [new PageBreak()] })] : []),
                ...essayDocxHeader(assignment, student, submission),
                ...htmlToDocxChildren(marked.html),
                ...markListDocxChildren(marked.listByParagraph),
            ];
        });
        const doc = new Document({ styles: buildDocxStyles(undefined, styleTemplate), sections: [{ children }] });
        const blob = await Packer.toBlob(doc);
        saveAs(blob, `${scope}_batch.docx`);
        return;
    }

    const html = entries
        .map(({ assignment, student, submission, marks }) => essayHtmlHeader(assignment, student, submission, marks))
        .join('');
    await printForExport(html, 'portrait', undefined, styleTemplate);
}

function analysisDocxChildren(analysis: DocumentAnalysisResult, vocabularyItems: VocabularyItem[]): Paragraph[] {
    const children: Paragraph[] = [
        new Paragraph({
            text: 'Grammar & Vocabulary Analysis',
            heading: HeadingLevel.HEADING_2,
            spacing: { before: 240, after: 120 },
        }),
    ];
    for (const item of analysis.detectedItems) {
        const phrase = vocabularyItems.find((v) => v.id === item.vocabularyItemId)?.phrase ?? item.vocabularyItemId;
        children.push(
            new Paragraph({
                children: [
                    new TextRun({ text: `${item.found ? '✓' : '✗'} ${phrase}`, bold: true }),
                    new TextRun(` — ${item.occurrences} occurrence(s)`),
                ],
            })
        );
    }
    if (analysis.grammarErrors.length > 0) {
        children.push(new Paragraph({ text: 'Grammar issues:', spacing: { before: 120 } }));
        for (const err of analysis.grammarErrors) {
            children.push(new Paragraph({ text: `• ${err.message}`, indent: { left: 360 } }));
        }
    }
    return children;
}

function analysisHtml(analysis: DocumentAnalysisResult, vocabularyItems: VocabularyItem[]): string {
    const vocabRows = analysis.detectedItems
        .map((item) => {
            const phrase = vocabularyItems.find((v) => v.id === item.vocabularyItemId)?.phrase ?? item.vocabularyItemId;
            return `<li>${item.found ? '✓' : '✗'} <strong>${escapeHtml(phrase)}</strong> — ${item.occurrences} occurrence(s)</li>`;
        })
        .join('');
    const grammarRows = analysis.grammarErrors.map((err) => `<li>${escapeHtml(err.message)}</li>`).join('');
    return `
    <div style="margin-top:18px;page-break-inside: avoid;">
      <h2 style="font-size:16px">Grammar &amp; Vocabulary Analysis</h2>
      ${vocabRows ? `<ul style="font-size:13px">${vocabRows}</ul>` : ''}
      ${grammarRows ? `<div style="font-size:13px"><strong>Grammar issues:</strong><ul>${grammarRows}</ul></div>` : ''}
    </div>`;
}

/** One student's essay, its graded rubric grid and (optionally) the grammar/vocabulary analysis. */
export interface EssayWithRubricEntry {
    assignment: EssayLike;
    student: Student;
    submission: EssaySubmission;
    studentRubric: StudentRubric;
    rubric: Rubric;
    scale: GradeScale | null;
    analysis?: DocumentAnalysisResult;
    /** This essay's own marks (see `marksForSubmission`); omitted means an unmarked export. */
    marks?: readonly DocumentMark[];
}

async function buildEssayWithRubricDocx(entry: EssayWithRubricEntry, styleTemplate?: ExportTemplate) {
    const { assignment, student, submission, studentRubric, rubric, scale, analysis } = entry;
    const vocabularyItems = rubric.vocabularyItems ?? [];
    const marked = markedEssay(submission, entry.marks ?? []);
    const children: (Paragraph | Table)[] = [
        ...essayDocxHeader(assignment, student, submission),
        ...htmlToDocxChildren(marked.html),
        ...markListDocxChildren(marked.listByParagraph),
        new Paragraph({ children: [new PageBreak()] }),
        ...buildRubricGridDocxChildren(rubric, studentRubric, scale, student),
        ...(analysis ? analysisDocxChildren(analysis, vocabularyItems) : []),
    ];
    const doc = new Document({
        styles: buildDocxStyles(rubric.format.fontFamily, styleTemplate),
        sections: [{ children }],
    });
    return {
        name: `${sanitizeFilename(student.name)}_${sanitizeFilename(assignment.title)}_with_rubric.docx`,
        blob: await Packer.toBlob(doc),
    };
}

function essayWithRubricHtml(entry: EssayWithRubricEntry): string {
    const { assignment, student, submission, studentRubric, rubric, scale, analysis } = entry;
    return (
        essayHtmlHeader(assignment, student, submission, entry.marks) +
        buildRubricHTML(studentRubric, rubric, student, scale) +
        (analysis ? analysisHtml(analysis, rubric.vocabularyItems ?? []) : '')
    );
}

/** Combined essay + graded rubric (+ optional grammar/vocabulary analysis) export. Markdown is intentionally not offered — a grade grid has no clean Markdown representation. */
export async function exportEssayWithRubric(
    assignment: EssayLike,
    student: Student,
    submission: EssaySubmission,
    studentRubric: StudentRubric,
    rubric: Rubric,
    scale: GradeScale | null,
    format: 'docx' | 'pdf',
    analysis?: DocumentAnalysisResult,
    styleTemplate?: ExportTemplate,
    marks: readonly DocumentMark[] = []
) {
    const entry: EssayWithRubricEntry = {
        assignment,
        student,
        submission,
        studentRubric,
        rubric,
        scale,
        analysis,
        marks,
    };

    if (format === 'docx') {
        const { name, blob } = await buildEssayWithRubricDocx(entry, styleTemplate);
        saveAs(blob, name);
        return;
    }

    await printForExport(essayWithRubricHtml(entry), 'portrait', rubric.format.fontFamily, styleTemplate);
}

/**
 * Batch counterpart of exportEssayWithRubric: the DOCX files come back as one zip and the PDFs go out
 * as a single print job, so a class export is one download or one dialog instead of one per student
 * (#701). Every essay in a batch shares the first rubric's font family for the print job.
 */
export async function exportEssaysWithRubricBatch(
    entries: EssayWithRubricEntry[],
    format: 'docx' | 'pdf',
    styleTemplate?: ExportTemplate,
    zipName = 'essays_with_rubric.zip'
) {
    if (entries.length === 0) return;

    if (format === 'docx') {
        const files = [];
        for (const entry of entries) files.push(await buildEssayWithRubricDocx(entry, styleTemplate));
        await saveZippedFiles(files, zipName);
        return;
    }

    const html = entries.map((entry) => essayWithRubricHtml(entry)).join('');
    await printForExport(html, 'portrait', entries[0].rubric.format.fontFamily, styleTemplate);
}
