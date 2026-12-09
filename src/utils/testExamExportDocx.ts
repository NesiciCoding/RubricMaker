/** CITO-style exam document rendering (DOCX), mirroring docxExport.ts's pattern. */
import { dialogueBookletLines } from './dialogue';
import { isScoredType, isSentenceCombining } from '../../supabase/functions/_shared/testScoring';
import { CONFIDENCE_LABEL_KEYS, CONFIDENCE_LEVELS, canDoText } from './canDoRating';
import { TWO_PART_KEYS, twoPartSubQuestion } from './twoPart';
import {
    Document,
    Packer,
    Paragraph,
    Table,
    TableRow,
    TableCell,
    TextRun,
    ImageRun,
    WidthType,
    HeadingLevel,
    PageBreak,
    BorderStyle,
    HeightRule,
    type ITableCellBorders,
    TabStopType,
    AlignmentType,
} from 'docx';
import { saveAs } from 'file-saver';
import i18n from 'i18next';
import type { Student, Test, TestQuestion } from '../types';
import { buildDocxStyles } from './docxExport';
import {
    hasRichContent,
    promptToHtml,
    sanitizeFilename,
    stripHtmlKeepLineBreaks,
    stripHtmlTags,
} from './exportDataPrep';
import { htmlToDocxChildren, htmlToDocxLead, type DocxImageMap } from './essayExport';
import { isRichClozePrompt, plainQuestionPromptText, renderClozeSegments, type ClozeSegment } from './clozeParse';
import { clozeTableRows, effectiveClozeLayout } from './clozeLayout';
import { richClozeHtmlWithBlanks } from './clozeHtml';
import { parseInlineScript } from './inlineScript';
import { calcTestMaxPoints } from './testCalc';
import { examPapers } from './variantDelivery';
import { numberLineTicks } from './numberLineScale';
import {
    ANSWER_LINE_SPACING_MM,
    CHOICE_CELL_GAP_MM,
    CHOICE_CELL_WIDTH_MM,
    GRID_CELL_MM,
    GRID_ROW_LABEL_MM,
    GRID_ROW_MM,
    gridRowLetters,
    NUMERIC_LINE_MM,
    LONG_ANSWER_HEIGHT_MM,
    isListening,
    listeningNote,
    paperInstructions,
    type PaperInstruction,
    answerKeyText,
    answerSheetGeometry,
    categorizeBookletData,
    imageLabelBookletData,
    numberLineBookletMarkers,
    clozeBookletParts,
    clozeDropdownBookletData,
    groupQuestionsBySection,
    hotTextMirrorParts,
    matchingBookletData,
    matrixBookletData,
    vocabBookletWords,
    rateCriterionLine,
    rateSampleBookletData,
    gjtBookletSentences,
    ratingScaleBookletData,
    paradigmBookletData,
    bankBookletTiles,
    builderBookletTiles,
    errorBookletParts,
    proofreadBookletText,
    optionLetter,
    orderingBookletItems,
    partialCreditLadder,
    EXAM_BASE_FONT_PT,
    EXAM_BASE_LINE_SPACING,
    type AnswerSpaceSpec,
    type TestExamExportOptions,
} from './testExamContent';

/** 1mm in docx twips (1/1440 inch, 1mm = 1/25.4 inch). */
const MM_TO_TWIPS = 56.6929;

const HTML_BLOCK_TAGS = new Set(['P', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'DIV']);

/**
 * Single document-order pass collecting one text segment per "run" of inline content: a block
 * boundary (entering or leaving a block element) flushes whatever inline text has accumulated so
 * far as its own segment, so text that surrounds a nested block — e.g.
 * `<blockquote>Before<p>Inside</p>After</blockquote>` — comes out in source order ("Before",
 * "Inside", "After") instead of the nested block's text being reordered around it. A plain `<div>`
 * (which `querySelectorAll('p, li, ...')` would miss) is included via the same block-boundary
 * flush, and a passage with no block tags at all still produces one segment from the trailing flush.
 */
export function collectParagraphTexts(root: Element): string[] {
    const texts: string[] = [];
    let buffer = '';
    const flush = () => {
        const text = buffer.replace(/\s+/g, ' ').trim();
        if (text) texts.push(text);
        buffer = '';
    };
    const walk = (node: ChildNode) => {
        if (node.nodeType === Node.TEXT_NODE) {
            buffer += node.textContent ?? '';
            return;
        }
        if (node.nodeType !== Node.ELEMENT_NODE) return;
        const el = node as Element;
        const isBlock = HTML_BLOCK_TAGS.has(el.tagName);
        if (isBlock) flush();
        el.childNodes.forEach(walk);
        if (isBlock) flush();
    };
    root.childNodes.forEach(walk);
    flush();
    return texts;
}

const tx = (key: string, opts?: Record<string, unknown>) =>
    opts ? i18n.t(`tests.export.exam.${key}`, opts) : i18n.t(`tests.export.exam.${key}`);

const CELL_BORDER: ITableCellBorders = {
    top: { style: BorderStyle.SINGLE, size: 2, color: '000000' },
    bottom: { style: BorderStyle.SINGLE, size: 2, color: '000000' },
    left: { style: BorderStyle.SINGLE, size: 2, color: '000000' },
    right: { style: BorderStyle.SINGLE, size: 2, color: '000000' },
};

const NO_BORDER: ITableCellBorders = {
    top: { style: BorderStyle.NONE },
    bottom: { style: BorderStyle.NONE },
    left: { style: BorderStyle.NONE },
    right: { style: BorderStyle.NONE },
};

/** One-cell shaded table used as a full-width black subject banner, matching the print/HTML rendering. */
function docLabelWithVersion(label: string, versionLabel?: string): string {
    return versionLabel ? `${label} — ${versionLabel}` : label;
}

function blackBannerTable(text: string): Table {
    return new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
            new TableRow({
                children: [
                    new TableCell({
                        shading: { fill: '000000' },
                        borders: NO_BORDER,
                        children: [
                            new Paragraph({
                                alignment: 'right',
                                children: [new TextRun({ text, bold: true, color: 'FFFFFF' })],
                            }),
                        ],
                    }),
                ],
            }),
        ],
    });
}

const LIGHT_BORDER: ITableCellBorders = {
    top: { style: BorderStyle.SINGLE, size: 2, color: 'd1d5db' },
    bottom: { style: BorderStyle.SINGLE, size: 2, color: 'd1d5db' },
    left: { style: BorderStyle.SINGLE, size: 2, color: 'd1d5db' },
    right: { style: BorderStyle.SINGLE, size: 2, color: 'd1d5db' },
};

/** Bordered Name / Class / Date fill-in row for a booklet/attachment cover, so a page can still be attributed to a student if it's separated from the answer sheet. */
function nameClassDateTable(): Table {
    const field = (label: string) =>
        new TableCell({
            borders: LIGHT_BORDER,
            margins: { top: 100, bottom: 100, left: 120, right: 120 },
            children: [
                new Paragraph({ children: [new TextRun({ text: label, size: 16, color: '6b7280' })] }),
                new Paragraph({
                    border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: '000000' } },
                    spacing: { before: 120 },
                    children: [new TextRun({ text: ' ' })],
                }),
            ],
        });
    return new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
            new TableRow({
                children: [field(tx('candidate_name')), field(tx('cover_class_label')), field(tx('cover_date_label'))],
            }),
        ],
    });
}

function coverParagraphs(test: Test, docLabel: string, includeNameBox = false): (Paragraph | Table)[] {
    const totalQuestions = test.questions.length;
    const totalPoints = calcTestMaxPoints(test);
    const summaryLines: Paragraph[] = [];
    if (totalQuestions > 0) {
        summaryLines.push(new Paragraph({ text: tx('question_count_line', { count: totalQuestions }) }));
    }
    if (totalPoints > 0) {
        summaryLines.push(new Paragraph({ text: tx('points_count_line', { points: totalPoints }) }));
    }
    if (test.durationMinutes) {
        summaryLines.push(new Paragraph({ text: tx('duration_line', { minutes: test.durationMinutes }) }));
    }
    return [
        new Paragraph({ text: docLabel, alignment: 'right' }),
        new Paragraph({
            children: [new TextRun({ text: String(new Date().getFullYear()), bold: true, size: 56 })],
            alignment: 'right',
            spacing: { after: 120 },
        }),
        blackBannerTable(test.name),
        ...(includeNameBox ? [new Paragraph({ text: '', spacing: { before: 200 } }), nameClassDateTable()] : []),
        new Paragraph({ text: '', spacing: { before: includeNameBox ? 200 : 400 } }),
        ...summaryLines,
        new Paragraph({ children: [new PageBreak()] }),
    ];
}

function audioNoteParagraph(note: PaperInstruction): Paragraph {
    return instructionParagraph(tx(note.key, note.params));
}

function sectionDivider(title: string): Paragraph {
    return new Paragraph({ text: title, heading: HeadingLevel.HEADING_2, spacing: { before: 200, after: 100 } });
}

function clozeRuns(question: TestQuestion): TextRun[] {
    return clozeBookletParts(question).flatMap((p) =>
        p.blankNumber
            ? [new TextRun({ text: `(${p.blankNumber})`, bold: true, underline: {} })]
            : p.text.split('\n').map((line, i) => new TextRun({ text: line, break: i > 0 ? 1 : undefined }))
    );
}

/** A plain cloze in the table layout: each line a row, cells split at `|`, the first line a shaded header. */
function clozeTable(question: TestQuestion): Table | null {
    if (question.type !== 'cloze' || isRichClozePrompt(question.prompt)) return null;
    if (effectiveClozeLayout(question.clozeLayout) !== 'table') return null;
    const rows = clozeTableRows(renderClozeSegments(stripHtmlKeepLineBreaks(question.prompt)));
    if (rows.length === 0) return null;
    const runs = (segments: ClozeSegment[], bold: boolean) =>
        segments.map((segment) =>
            segment.type === 'gap'
                ? new TextRun({ text: `(${segment.gap.index + 1})`, bold: true, underline: {} })
                : new TextRun({ text: segment.text, bold })
        );
    const header = rows.length > 1;
    return new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: rows.map(
            (row, r) =>
                new TableRow({
                    tableHeader: header && r === 0,
                    children: row.map(
                        (cell) =>
                            new TableCell({
                                borders: CELL_BORDER,
                                shading: header && r === 0 ? { fill: 'f1f5f9' } : undefined,
                                children: [new Paragraph({ children: runs(cell, header && r === 0) })],
                            })
                    ),
                })
        ),
    });
}

/** Option / item text as runs, with `_{sub}` and `^{sup}` as real sub- and superscript. */
function scriptRuns(text: string): TextRun[] {
    return parseInlineScript(text).map(
        (part) =>
            new TextRun({
                text: part.text,
                subScript: part.kind === 'sub' || undefined,
                superScript: part.kind === 'sup' || undefined,
            })
    );
}

/** A small picture run for a matching / ordering / categorize item, or nothing when it has none or cannot be loaded. */
async function itemImageRuns(url: string | undefined): Promise<ImageRun[]> {
    if (!url) return [];
    const run = await questionImageRun(url, 90);
    return run ? [run] : [];
}

async function matchingTable(question: TestQuestion): Promise<Table> {
    const data = matchingBookletData(question);
    const leftParagraphs = await Promise.all(
        data.left.map(
            async (t, i) =>
                new Paragraph({
                    children: [
                        new TextRun(`${i + 1}.  `),
                        ...(await itemImageRuns(data.leftImages[i])),
                        ...scriptRuns(t),
                    ],
                })
        )
    );
    const leftCell = new TableCell({
        borders: NO_BORDER,
        width: { size: 50, type: WidthType.PERCENTAGE },
        children: leftParagraphs,
    });
    const rightCell = new TableCell({
        borders: NO_BORDER,
        width: { size: 50, type: WidthType.PERCENTAGE },
        children: data.rightOptions.map(
            (o) =>
                new Paragraph({
                    children: [new TextRun({ text: `${o.letter}  `, bold: true }), ...scriptRuns(o.text)],
                })
        ),
    });
    return new Table({
        rows: [new TableRow({ children: [leftCell, rightCell] })],
        width: { size: 100, type: WidthType.PERCENTAGE },
    });
}

async function orderingParagraphs(question: TestQuestion): Promise<Paragraph[]> {
    return Promise.all(
        orderingBookletItems(question).map(
            async (it) =>
                new Paragraph({
                    children: [
                        new TextRun({ text: `${it.letter}  `, bold: true }),
                        ...(await itemImageRuns(it.imageUrl)),
                        ...scriptRuns(it.text),
                    ],
                    indent: { left: 360 },
                })
        )
    );
}

/** Mirrors numberedFragmentHtml: superscript number, underlined fragment; plain text when unnumbered. */
function numberedFragmentRuns(number: number | undefined, text: string): TextRun[] {
    return number === undefined
        ? [new TextRun({ text })]
        : [new TextRun({ text: `${number}`, bold: true, superScript: true }), new TextRun({ text, underline: {} })];
}

/** Mirrors instructionHtml: body size, near-black, italic. */
function instructionParagraph(text: string): Paragraph {
    return new Paragraph({
        children: [new TextRun({ text, italics: true, color: '1e293b' })],
        spacing: { before: 60, after: 60 },
    });
}

/** Mirrors gridTableHtml: items as rows, lettered answer columns as headers, shaded cells (answers go on the answer sheet). */
async function gridTable(
    rows: { text: string; imageUrl?: string }[],
    columns: { letter: string; text: string }[],
    rowLetters?: string[][]
): Promise<Table> {
    const header = new TableRow({
        tableHeader: true,
        children: [
            new TableCell({ borders: CELL_BORDER, children: [new Paragraph('')] }),
            ...columns.map(
                (c) =>
                    new TableCell({
                        borders: CELL_BORDER,
                        children: [
                            new Paragraph({
                                alignment: 'center',
                                children: [new TextRun({ text: c.letter, bold: true })],
                            }),
                            new Paragraph({ alignment: 'center', children: scriptRuns(c.text) }),
                        ],
                    })
            ),
        ],
    });
    const body = await Promise.all(
        rows.map(
            async (r, i) =>
                new TableRow({
                    cantSplit: true,
                    children: [
                        new TableCell({
                            borders: CELL_BORDER,
                            children: [
                                new Paragraph({
                                    children: [
                                        new TextRun(`${i + 1}.  `),
                                        ...(await itemImageRuns(r.imageUrl)),
                                        ...scriptRuns(r.text),
                                    ],
                                }),
                            ],
                        }),
                        ...columns.map(
                            (c) =>
                                new TableCell({
                                    borders: CELL_BORDER,
                                    ...(rowLetters && !rowLetters[i]?.includes(c.letter)
                                        ? {}
                                        : { shading: { fill: 'f1f5f9' } }),
                                    width: { size: Math.round(18 * MM_TO_TWIPS), type: WidthType.DXA },
                                    children: [
                                        new Paragraph(rowLetters && !rowLetters[i]?.includes(c.letter) ? '–' : ''),
                                    ],
                                })
                        ),
                    ],
                })
        )
    );
    return new Table({ rows: [header, ...body] });
}

async function categorizeBlocks(question: TestQuestion): Promise<(Paragraph | Table)[]> {
    const data = categorizeBookletData(question);
    return [
        await gridTable(
            data.items.map((text, i) => ({ text, imageUrl: data.itemImages[i] })),
            data.categories
        ),
    ];
}

async function matrixBlocks(question: TestQuestion): Promise<(Paragraph | Table)[]> {
    const data = matrixBookletData(question);
    return [
        await gridTable(
            data.rows.map((text) => ({ text })),
            data.columns
        ),
    ];
}

async function rateSampleBlocks(question: TestQuestion): Promise<(Paragraph | Table)[]> {
    const data = rateSampleBookletData(question);
    const widest = data.criteria.reduce(
        (a, b) => (b.levels.length > a.length ? b.levels : a),
        [] as { letter: string }[]
    );
    return [
        ...(data.sample ? [new Paragraph({ children: [new TextRun(data.sample)], spacing: { after: 80 } })] : []),
        await gridTable(
            data.criteria.map((criterion) => ({
                text: rateCriterionLine(criterion),
            })),
            widest.map((level) => ({ letter: level.letter, text: '' })),
            data.criteria.map((criterion) => criterion.levels.map((l) => l.letter))
        ),
    ];
}

async function gjtBlocks(question: TestQuestion): Promise<(Paragraph | Table)[]> {
    return [
        await gridTable(
            gjtBookletSentences(question).map((text) => ({ text })),
            [
                { letter: 'A', text: tx('gjt_correct') },
                { letter: 'B', text: tx('gjt_incorrect') },
            ]
        ),
    ];
}

async function vocabChecklistBlocks(question: TestQuestion): Promise<(Paragraph | Table)[]> {
    return [
        await gridTable(
            vocabBookletWords(question).map((text) => ({ text })),
            [
                { letter: 'A', text: tx('vocab_yes') },
                { letter: 'B', text: tx('vocab_no') },
            ]
        ),
    ];
}

/** Mirrors paradigmBookletHtml: given cells as text, each gap a shaded cell with its part number. */
function paradigmBlocks(question: TestQuestion): (Paragraph | Table)[] {
    const data = paradigmBookletData(question);
    const header = new TableRow({
        tableHeader: true,
        children: data.columns.map(
            (label) =>
                new TableCell({
                    borders: CELL_BORDER,
                    children: [new Paragraph({ children: scriptRuns(label) })],
                })
        ),
    });
    const body = data.rows.map(
        (row) =>
            new TableRow({
                cantSplit: true,
                children: row.map((c) =>
                    'text' in c
                        ? new TableCell({
                              borders: CELL_BORDER,
                              children: [new Paragraph({ children: scriptRuns(c.text) })],
                          })
                        : new TableCell({
                              borders: CELL_BORDER,
                              shading: { fill: 'f1f5f9' },
                              width: { size: Math.round(25 * MM_TO_TWIPS), type: WidthType.DXA },
                              children: [
                                  new Paragraph({
                                      children: [new TextRun({ text: `(${c.number})`, bold: true, size: 18 })],
                                  }),
                              ],
                          })
                ),
            })
    );
    return [new Table({ rows: [header, ...body] })];
}

/** Image MIME types docx can embed directly; WebP is converted to PNG, anything else (e.g. svg) is skipped rather than crash the export. */
const DOCX_IMAGE_TYPE: Record<string, 'jpg' | 'png' | 'gif' | 'bmp'> = {
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/png': 'png',
    'image/gif': 'gif',
    'image/bmp': 'bmp',
};

/**
 * Fetches a question's image (data URI or URL) and wraps it as a docx ImageRun, scaled to a
 * consistent max width. Returns null on any failure (unsupported format, network/CORS error) so
 * the export still completes with the rest of the question's text intact — the HTML booklet
 * renders `imageUrl` directly (browsers decode/display it natively), but docx needs the raw bytes,
 * a known MIME type, and explicit pixel dimensions up front.
 */
/** A hung image request would otherwise block buildBookletChildren (and the whole zip) indefinitely. */
const IMAGE_FETCH_TIMEOUT_MS = 8000;

interface FetchedDocxImage {
    type: 'jpg' | 'png' | 'gif' | 'bmp';
    data: ArrayBuffer;
    width: number;
    height: number;
}

/** Something drawn over a picture before it is embedded, in the picture's own pixels. */
type ImageOverlay = (context: CanvasRenderingContext2D, width: number, height: number) => void;

/**
 * docx cannot embed WebP, but the browser can decode it: redraw the bitmap on a canvas and take PNG bytes.
 * The same path draws an overlay (an image-labelling item's numbered zones) into the picture.
 */
async function bitmapToPng(bitmap: ImageBitmap, overlay?: ImageOverlay): Promise<ArrayBuffer | null> {
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.drawImage(bitmap, 0, 0);
    overlay?.(context, bitmap.width, bitmap.height);
    const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    return png ? png.arrayBuffer() : null;
}

async function fetchDocxImage(
    imageUrl: string,
    maxWidthPx: number,
    overlay?: ImageOverlay
): Promise<FetchedDocxImage | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), IMAGE_FETCH_TIMEOUT_MS);
    try {
        const blob = await fetch(imageUrl, { signal: controller.signal }).then((r) => r.blob());
        const direct = DOCX_IMAGE_TYPE[blob.type];
        if (!direct && blob.type !== 'image/webp') return null;
        const bitmap = await createImageBitmap(blob);
        const redraw = !direct || !!overlay;
        const converted = redraw ? await bitmapToPng(bitmap, overlay) : null;
        if (redraw && !converted) return null;
        const scale = Math.min(1, maxWidthPx / bitmap.width);
        return {
            type: redraw ? 'png' : (direct ?? 'png'),
            data: converted ?? (await blob.arrayBuffer()),
            width: Math.round(bitmap.width * scale),
            height: Math.round(bitmap.height * scale),
        };
    } catch {
        return null;
    } finally {
        clearTimeout(timer);
    }
}

// altText === '' marks the image decorative (docx has no dedicated flag for this, unlike the HTML
// export's alt=""): an explicit empty name/description tells Word the image carries no information,
// rather than leaving docProps unset the way an image nobody passed altText to does.
const docxImageRun = ({ type, data, width, height }: FetchedDocxImage, altText?: string) =>
    new ImageRun({
        type,
        data,
        transformation: { width, height },
        ...(altText !== undefined ? { altText: { name: altText, description: altText } } : {}),
    });

async function questionImageRun(
    imageUrl: string,
    maxWidthPx = 380,
    altText?: string,
    overlay?: ImageOverlay
): Promise<ImageRun | null> {
    const image = await fetchDocxImage(imageUrl, maxWidthPx, overlay);
    return image ? docxImageRun(image, altText) : null;
}

/** Numbered zone markers, black on white so they read on any picture and in black-and-white print. */
function imageLabelOverlay(question: TestQuestion): ImageOverlay {
    const { zones } = imageLabelBookletData(question);
    return (context, width, height) => {
        const unit = Math.max(2, Math.round(width / 160));
        const badge = unit * 7;
        context.font = `bold ${Math.round(badge * 0.7)}px sans-serif`;
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        for (const zone of zones) {
            const x = (zone.rect.x / 100) * width;
            const y = (zone.rect.y / 100) * height;
            context.setLineDash([unit * 3, unit * 2]);
            context.lineWidth = unit;
            context.strokeStyle = '#000';
            context.strokeRect(x, y, (zone.rect.w / 100) * width, (zone.rect.h / 100) * height);
            context.setLineDash([]);
            context.fillStyle = '#fff';
            context.beginPath();
            context.arc(x + badge / 2, y + badge / 2, badge / 2, 0, Math.PI * 2);
            context.fill();
            context.stroke();
            context.fillStyle = '#000';
            context.fillText(String(zone.number), x + badge / 2, y + badge / 2);
        }
    };
}

/** Fetches every <img> in a rich-text fragment up front (the converters are synchronous); an image that can't be loaded is simply absent from the map. */
async function loadDocxImages(html: string): Promise<DocxImageMap> {
    const root = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html').body;
    const sources = new Set(
        Array.from(root.querySelectorAll('img'))
            .map((img) => img.getAttribute('src'))
            .filter((src): src is string => !!src)
    );
    const images = new Map<string, () => ImageRun>();
    await Promise.all(
        Array.from(sources).map(async (src) => {
            const image = await fetchDocxImage(src, 380);
            if (image) images.set(src, () => docxImageRun(image));
        })
    );
    return images;
}

/** Rich-text passage → docx blocks, keeping bold/italic/highlight/lists/tables and images in place. */
export async function richPassageToDocx(html: string, spacingAfter = 120): Promise<(Paragraph | Table)[]> {
    const normalized = promptToHtml(html);
    return htmlToDocxChildren(normalized, spacingAfter, await loadDocxImages(normalized));
}

/** Question prompt → the first paragraph's inline runs (so the point/number label can share its line) plus the remaining blocks. */
export async function richPromptToDocx(html: string): Promise<ReturnType<typeof htmlToDocxLead>> {
    const normalized = promptToHtml(html);
    return htmlToDocxLead(normalized, await loadDocxImages(normalized));
}

function dialogueParagraphs(question: TestQuestion): Paragraph[] {
    const { situation, lines } = dialogueBookletLines(question.dialogue);
    if (lines.length === 0) return [];
    return [
        ...(situation
            ? [new Paragraph({ children: [new TextRun({ text: situation, italics: true })], spacing: { after: 60 } })]
            : []),
        ...lines.map(
            (line) =>
                new Paragraph({
                    children: [
                        new TextRun({ text: `${line.speaker}: `, bold: true }),
                        new TextRun(line.gap ? '_'.repeat(40) : line.text),
                    ],
                    spacing: { after: 40 },
                })
        ),
    ];
}

async function questionParagraphs(question: TestQuestion, number: number): Promise<(Paragraph | Table)[]> {
    const isCloze = question.type === 'cloze' || question.type === 'cloze-dropdown' || question.type === 'cloze-bank';
    const intro = isCloze && question.clozeIntro ? await richPromptToDocx(question.clozeIntro) : null;
    const richCloze =
        isCloze && isRichClozePrompt(question.prompt)
            ? await richPromptToDocx(
                  richClozeHtmlWithBlanks(question.prompt, (index) => `<u><strong>(${index + 1})</strong></u>`)
              )
            : null;
    const rich = isCloze ? (intro ?? richCloze) : await richPromptToDocx(plainQuestionPromptText(question));
    const table = clozeTable(question);
    const promptRuns = rich ? rich.leadRuns : table ? [] : clozeRuns(question);

    const blocks: (Paragraph | Table)[] = [
        new Paragraph({
            bidirectional: rich?.leadRtl || undefined,
            children: [
                ...(isScoredType(question)
                    ? [
                          new TextRun({
                              text: `${tx('point_label', { count: question.points })}  `,
                              color: '6b7280',
                              size: 18,
                          }),
                      ]
                    : []),
                new TextRun({ text: `${number}  `, bold: true, size: rich?.leadSize }),
                ...promptRuns,
            ],
            spacing: { ...rich?.leadSpacing, after: 60 },
        }),
        ...(rich?.rest ?? []),
        ...dialogueParagraphs(question),
        ...(table && !intro ? [table] : []),
        ...(intro
            ? richCloze
                ? [
                      new Paragraph({
                          bidirectional: richCloze.leadRtl || undefined,
                          children: richCloze.leadRuns,
                          spacing: { ...richCloze.leadSpacing, after: 60 },
                      }),
                      ...richCloze.rest,
                  ]
                : table
                  ? [table]
                  : [new Paragraph({ children: clozeRuns(question), spacing: { after: 60 } })]
            : []),
        ...(isListening(question) ? [audioNoteParagraph(listeningNote(question.maxPlays))] : []),
        ...paperInstructions(question).map((line) => instructionParagraph(tx(line.key, line.params))),
    ];

    if (question.imageUrl) {
        const overlay = question.type === 'image-label' ? imageLabelOverlay(question) : undefined;
        const imageRun = await questionImageRun(question.imageUrl, 380, tx('question_image_alt'), overlay);
        if (imageRun) blocks.push(new Paragraph({ children: [imageRun], spacing: { after: 80 } }));
    }

    switch (question.type) {
        case 'multiple-choice':
        case 'multiple-response':
            for (const [i, o] of (question.options ?? []).entries()) {
                blocks.push(
                    new Paragraph({
                        children: [new TextRun({ text: `${optionLetter(i)}  `, bold: true }), ...scriptRuns(o.text)],
                        indent: { left: 360 },
                    })
                );
                const optionImage = o.imageUrl
                    ? await questionImageRun(o.imageUrl, 160, o.text ? '' : tx('option_image_alt'))
                    : null;
                if (optionImage) blocks.push(new Paragraph({ children: [optionImage], indent: { left: 360 } }));
            }
            break;
        case 'true-false':
            blocks.push(
                new Paragraph({
                    children: [
                        new TextRun({ text: 'A  ', bold: true }),
                        new TextRun(question.trueLabel?.trim() || tx('true')),
                    ],
                    indent: { left: 360 },
                }),
                new Paragraph({
                    children: [
                        new TextRun({ text: 'B  ', bold: true }),
                        new TextRun(question.falseLabel?.trim() || tx('false')),
                    ],
                    indent: { left: 360 },
                })
            );
            break;
        case 'proofread':
            blocks.push(
                new Paragraph({
                    children: proofreadBookletText(question)
                        .split('\n')
                        .map((line, i) => new TextRun({ text: line, break: i > 0 ? 1 : undefined })),
                    spacing: { after: 60 },
                })
            );
            break;
        case 'error-correction':
            blocks.push(
                new Paragraph({
                    children: errorBookletParts(question).flatMap((p) => numberedFragmentRuns(p.number, p.text)),
                    spacing: { after: 60 },
                })
            );
            break;
        case 'sentence-builder':
            blocks.push(
                new Paragraph({
                    children: builderBookletTiles(question).map((t) => new TextRun(`${t.text}    `)),
                    indent: { left: 360 },
                })
            );
            break;
        case 'key-word-transformation':
            if (isSentenceCombining(question)) {
                (question.combineSources ?? [])
                    .filter((source) => source.trim())
                    .forEach((source, i) =>
                        blocks.push(
                            new Paragraph({
                                children: [new TextRun(`${i + 1}. ${source}`)],
                                indent: { left: 360 },
                            })
                        )
                    );
            }
            blocks.push(
                new Paragraph({
                    children: [new TextRun({ text: (question.keyWord ?? '').toUpperCase(), bold: true })],
                    indent: { left: 360 },
                    border: {
                        top: { style: BorderStyle.SINGLE, size: 8, color: '000000' },
                        bottom: { style: BorderStyle.SINGLE, size: 8, color: '000000' },
                        left: { style: BorderStyle.SINGLE, size: 8, color: '000000' },
                        right: { style: BorderStyle.SINGLE, size: 8, color: '000000' },
                    },
                }),
                new Paragraph({ text: question.gappedSentence ?? '', indent: { left: 360 }, spacing: { before: 80 } })
            );
            break;
        case 'translation':
            blocks.push(
                new Paragraph({
                    text: stripHtmlTags(question.translationSource ?? ''),
                    indent: { left: 360 },
                    spacing: { before: 80 },
                    border: { left: { style: BorderStyle.SINGLE, size: 12, color: '000000', space: 6 } },
                })
            );
            break;
        case 'cloze-bank':
            blocks.push(
                new Paragraph({
                    children: bankBookletTiles(question).flatMap((t) => [
                        new TextRun({ text: `${t.letter} `, bold: true }),
                        new TextRun(`${t.text}    `),
                    ]),
                    indent: { left: 360 },
                })
            );
            break;
        case 'cloze-dropdown':
            // One lettered option line per gap, matching the HTML booklet and the key's letters.
            for (const gap of clozeDropdownBookletData(question)) {
                blocks.push(
                    new Paragraph({
                        children: [
                            new TextRun({ text: `(${gap.number})  `, bold: true }),
                            ...gap.options.flatMap((o) => [
                                new TextRun({ text: `${o.letter} `, bold: true }),
                                new TextRun(`${o.text}    `),
                            ]),
                        ],
                        indent: { left: 360 },
                    })
                );
            }
            break;
        case 'matrix':
            blocks.push(...(await matrixBlocks(question)));
            break;
        case 'vocab-checklist':
            blocks.push(...(await vocabChecklistBlocks(question)));
            break;
        case 'rate-sample':
            blocks.push(...(await rateSampleBlocks(question)));
            break;
        case 'grammaticality-judgement':
            blocks.push(...(await gjtBlocks(question)));
            break;
        case 'read-aloud':
            blocks.push(
                new Paragraph({
                    children: [new TextRun({ text: question.readAloudPassage ?? '', size: 28 })],
                    spacing: { before: 120, line: 360 },
                })
            );
            break;
        case 'paradigm-table':
            blocks.push(...paradigmBlocks(question));
            break;
        case 'matching':
            blocks.push(await matchingTable(question));
            break;
        case 'ordering':
            blocks.push(...(await orderingParagraphs(question)));
            break;
        case 'categorize':
            blocks.push(...(await categorizeBlocks(question)));
            break;
        case 'image-label': {
            const { labels } = imageLabelBookletData(question);
            if (labels.length > 0) {
                blocks.push(
                    new Paragraph({
                        children: labels.flatMap((label) => [
                            new TextRun({ text: `${label.letter}  `, bold: true }),
                            new TextRun({ text: `${label.text}      ` }),
                        ]),
                        spacing: { after: 60 },
                    })
                );
            }
            break;
        }
        case 'number-line':
            blocks.push(
                ...numberLineBookletMarkers(question).map(
                    (marker) =>
                        new Paragraph({
                            children: [
                                new TextRun({ text: `${marker.number}.  `, bold: true }),
                                new TextRun({
                                    text: marker.label || tx('number_line_marker', { number: marker.number }),
                                }),
                            ],
                            spacing: { after: 40 },
                        })
                )
            );
            break;
        case 'hot-text':
            blocks.push(
                new Paragraph({
                    children: hotTextMirrorParts(question).flatMap((p) => numberedFragmentRuns(p.number, p.text)),
                    spacing: { after: 60 },
                })
            );
            break;
        case 'rating-scale': {
            const { statements, points } = ratingScaleBookletData(question);
            const scale = points.map((p) => `\u25EF ${p.value}${p.anchor ? ` (${p.anchor})` : ''}`).join('    ');
            statements.forEach((text, i) =>
                blocks.push(
                    new Paragraph({ children: [new TextRun({ text: `${i + 1}. ${text}` })] }),
                    new Paragraph({ children: [new TextRun({ text: scale, size: 20 })], spacing: { after: 80 } })
                )
            );
            break;
        }
        case 'can-do-rating': {
            const boxes = CONFIDENCE_LEVELS.map((level) => `\u2610 ${i18n.t(CONFIDENCE_LABEL_KEYS[level])}`).join(
                '    '
            );
            for (const descriptor of question.canDoDescriptors ?? []) {
                blocks.push(
                    new Paragraph({ children: [new TextRun({ text: canDoText(descriptor, i18n.language) })] }),
                    new Paragraph({ children: [new TextRun({ text: boxes, size: 20 })], spacing: { after: 80 } })
                );
            }
            break;
        }
        case 'audio-response':
            blocks.push(
                new Paragraph({
                    children: [
                        new TextRun({ text: tx('recorded_answer_note'), italics: true, size: 18, color: '6b7280' }),
                    ],
                })
            );
            break;
        case 'two-part':
            for (const part of TWO_PART_KEYS) {
                const sub = twoPartSubQuestion(question, part);
                blocks.push(
                    new Paragraph({
                        children: [
                            new TextRun({ text: tx(`two_part_${part}`), bold: true }),
                            ...(sub.prompt ? [new TextRun(`  ${sub.prompt}`)] : []),
                        ],
                        spacing: { before: 120, after: 40 },
                    })
                );
                if (sub.type === 'hot-text') {
                    blocks.push(
                        new Paragraph({
                            children: hotTextMirrorParts(sub).flatMap((p) => numberedFragmentRuns(p.number, p.text)),
                            spacing: { after: 60 },
                        })
                    );
                } else {
                    for (const [i, o] of (sub.options ?? []).entries()) {
                        blocks.push(
                            new Paragraph({
                                children: [
                                    new TextRun({ text: `${optionLetter(i)}  `, bold: true }),
                                    ...scriptRuns(o.text),
                                ],
                                indent: { left: 360 },
                            })
                        );
                    }
                }
            }
            break;
        default:
            // short-answer / open / numeric: no extra booklet content — writing space lives on the answer sheet.
            break;
    }

    return blocks;
}

/** Wraps one question's content in a light bordered card, matching answerSpaceHtml()'s question card in the HTML renderer. */
function questionCard(blocks: (Paragraph | Table)[]): Table {
    return new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
            new TableRow({
                children: [
                    new TableCell({
                        borders: LIGHT_BORDER,
                        margins: { top: 120, bottom: 120, left: 140, right: 140 },
                        children: blocks,
                    }),
                ],
            }),
        ],
    });
}

/** The teacher-written header/intro/footer (rich text); nothing when it is blank, so an untouched field leaves no empty paragraph. */
async function printTextBlocks(html: string | undefined): Promise<(Paragraph | Table)[]> {
    return html && hasRichContent(html) ? richPassageToDocx(html, 120) : [];
}

async function coverWithPrintText(test: Test, label: string): Promise<(Paragraph | Table)[]> {
    const cover = coverParagraphs(test, label, true);
    // Intro goes inside the cover page, i.e. before its trailing PageBreak paragraph.
    return [
        ...(await printTextBlocks(test.printHeader)),
        ...cover.slice(0, -1),
        ...(await printTextBlocks(test.printIntro)),
        cover[cover.length - 1],
    ];
}

async function buildBookletChildren(test: Test, options: TestExamExportOptions): Promise<(Paragraph | Table)[]> {
    const children: (Paragraph | Table)[] = [
        ...(await coverWithPrintText(test, docLabelWithVersion(tx('booklet_subtitle'), options.versionLabel))),
    ];
    for (const group of groupQuestionsBySection(test)) {
        if (group.section) {
            children.push(sectionDivider(group.section.title));
            if (isListening(group.section)) children.push(audioNoteParagraph(listeningNote(group.section.maxPlays)));
            if (options.attachmentMode === 'inline' && group.section.content) {
                children.push(...(await richPassageToDocx(group.section.content, 120)));
            }
        }
        for (const { question, number } of group.questions) {
            children.push(questionCard(await questionParagraphs(question, number)));
            children.push(new Paragraph({ text: '', spacing: { after: 80 } }));
        }
    }
    children.push(...(await printTextBlocks(test.printFooter)));
    return children;
}

async function buildAttachmentChildren(test: Test, options: TestExamExportOptions): Promise<(Paragraph | Table)[]> {
    const children: (Paragraph | Table)[] = [
        ...(await coverWithPrintText(test, docLabelWithVersion(tx('attachment_subtitle'), options.versionLabel))),
    ];
    const groups = groupQuestionsBySection(test).filter((g) => g.section?.content);
    for (const [i, group] of groups.entries()) {
        if (!group.section?.content) continue;
        if (i > 0) children.push(new Paragraph({ children: [new PageBreak()] }));
        children.push(sectionDivider(group.section.title));
        children.push(...(await richPassageToDocx(group.section.content, 200)));
    }
    children.push(...(await printTextBlocks(test.printFooter)));
    return children;
}

/**
 * Compact bordered box row — one cell per option letter — approximating the HTML rendering's
 * empty bubbles (docx has no true circle primitive). Cells use a fixed DXA (absolute twips)
 * width and are separated by an unbordered CHOICE_CELL_GAP_MM spacer cell, so every
 * MC/true-false/multiple-response question's bubble sits at the same width/pitch as the HTML
 * renderer and examScanRegions.ts's choiceCellRects() — a scanning pipeline can then assume one
 * constant cell geometry across the whole answer sheet instead of recomputing it per question.
 */
function choiceAnswerTable(letters: string[]): Table {
    const cellWidthTwips = Math.round(CHOICE_CELL_WIDTH_MM * MM_TO_TWIPS);
    const gapWidthTwips = Math.round(CHOICE_CELL_GAP_MM * MM_TO_TWIPS);
    const cells = letters.map(
        (l) =>
            new TableCell({
                borders: CELL_BORDER,
                width: { size: cellWidthTwips, type: WidthType.DXA },
                children: [
                    new Paragraph({
                        alignment: 'center',
                        children: [new TextRun({ text: l, bold: true })],
                    }),
                ],
            })
    );
    const spacer = () =>
        new TableCell({ borders: NO_BORDER, width: { size: gapWidthTwips, type: WidthType.DXA }, children: [] });
    const children = cells.flatMap((cell, i) => (i === 0 ? [cell] : [spacer(), cell]));
    return new Table({
        rows: [new TableRow({ children })],
        width: {
            size: cellWidthTwips * letters.length + gapWidthTwips * Math.max(0, letters.length - 1),
            type: WidthType.DXA,
        },
    });
}

/** A row of lettered bubbles per item, numbered, with GRID_ROW_MM between row starts — mirrors the HTML grid. */
function gridAnswerTable(space: AnswerSpaceSpec): Table {
    const columns = (space.optionLetters ?? []).length;
    const rowCount = space.gridRows ?? 0;
    const cellTwips = Math.round(GRID_CELL_MM * MM_TO_TWIPS);
    const gapTwips = Math.round(CHOICE_CELL_GAP_MM * MM_TO_TWIPS);
    const labelTwips = Math.round(GRID_ROW_LABEL_MM * MM_TO_TWIPS);
    const blank = (width: number) =>
        new TableCell({ borders: NO_BORDER, width: { size: width, type: WidthType.DXA }, children: [] });
    const bubble = (letter: string) =>
        new TableCell({
            borders: CELL_BORDER,
            width: { size: cellTwips, type: WidthType.DXA },
            children: [new Paragraph({ alignment: 'center', children: [new TextRun({ text: letter, size: 16 })] })],
        });
    // Every row gets the full column count so Word lines the cells up; a dropdown gap with fewer
    // options leaves its last columns blank.
    const cells = (letterAt: (column: number) => TableCell) =>
        Array.from({ length: columns }, (_, i) => [...(i === 0 ? [] : [blank(gapTwips)]), letterAt(i)]).flat();
    const bubbleRow = (row: number) => {
        const rowLetters = gridRowLetters(space, row);
        return new TableRow({
            height: { value: cellTwips, rule: HeightRule.EXACT },
            cantSplit: true,
            children: [
                new TableCell({
                    borders: NO_BORDER,
                    width: { size: labelTwips, type: WidthType.DXA },
                    children: [
                        new Paragraph({ children: [new TextRun({ text: String(row + 1), bold: true, size: 20 })] }),
                    ],
                }),
                ...cells((i) => (rowLetters[i] === undefined ? blank(cellTwips) : bubble(rowLetters[i]))),
            ],
        });
    };
    const gapRow = () =>
        new TableRow({
            height: { value: Math.round((GRID_ROW_MM - GRID_CELL_MM) * MM_TO_TWIPS), rule: HeightRule.EXACT },
            children: [blank(labelTwips), ...cells(() => blank(cellTwips))],
        });
    const rows = Array.from({ length: rowCount }, (_, i) => [bubbleRow(i), gapRow()]).flat();
    return new Table({
        rows: rows.length > 0 ? rows : [gapRow()],
        width: {
            size: labelTwips + cellTwips * columns + gapTwips * Math.max(0, columns - 1),
            type: WidthType.DXA,
        },
    });
}

/**
 * Ruled writing box for a 'long' open-answer question: a bordered table with one thin row per
 * ANSWER_LINE_SPACING_MM, each carrying a bottom rule, so handwriting stays on straight lines
 * instead of drifting — easier for a teacher to read and far more reliable for OCR than a single
 * blank cell.
 */
function longAnswerTable(): Table {
    const rowCount = Math.max(1, Math.round(LONG_ANSWER_HEIGHT_MM / ANSWER_LINE_SPACING_MM));
    const rowHeightTwips = Math.round(ANSWER_LINE_SPACING_MM * MM_TO_TWIPS);
    const rows = Array.from({ length: rowCount }, (_, i) => {
        const isFirst = i === 0;
        const isLast = i === rowCount - 1;
        return new TableRow({
            height: { value: rowHeightTwips, rule: HeightRule.EXACT },
            children: [
                new TableCell({
                    borders: {
                        top: isFirst ? CELL_BORDER.top : { style: BorderStyle.NONE },
                        bottom: isLast ? CELL_BORDER.bottom : { style: BorderStyle.SINGLE, size: 4, color: '6b7280' },
                        left: CELL_BORDER.left,
                        right: CELL_BORDER.right,
                    },
                    children: [new Paragraph({ text: '' })],
                }),
            ],
        });
    });
    return new Table({ rows, width: { size: 100, type: WidthType.PERCENTAGE } });
}

const LINE_BORDER = { style: BorderStyle.SINGLE, size: 8, color: '000000' } as const;

/**
 * A line to mark by hand, drawn with table borders so it needs no picture: an empty row to write
 * marker numbers in, a row whose bottom border is the line and whose cell edges are its ticks, and the
 * tick labels under them. Cell widths follow the ticks' percent positions, as in the HTML sheet.
 */
function numberLineAnswerTable(space: AnswerSpaceSpec): Table {
    const ticks = space.numberLine ? numberLineTicks(space.numberLine) : [];
    // Ticks closer than half a percent share a cell edge; a zero-width cell would not render.
    const kept = ticks.filter(
        (tick, i) => i === 0 || i === ticks.length - 1 || tick.percent - ticks[i - 1].percent >= 0.5
    );
    const segments = kept
        .slice(0, -1)
        .map((tick, i) => ({ start: tick, width: Math.round((kept[i + 1].percent - tick.percent) * 100) / 100 }));
    const last = kept[kept.length - 1];
    const cell = (width: number, borders: ITableCellBorders, children: Paragraph[]) =>
        new TableCell({ borders, width: { size: width, type: WidthType.PERCENTAGE }, children });
    const height = (mm: number) => ({ value: Math.round(mm * MM_TO_TWIPS), rule: HeightRule.EXACT });
    const tickLabel = (text: string, alignment?: (typeof AlignmentType)[keyof typeof AlignmentType]) =>
        new Paragraph({ alignment, children: [new TextRun({ text, size: 18 })] });
    return new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
            new TableRow({
                height: height(8),
                children: segments.map((segment) => cell(segment.width, NO_BORDER, [new Paragraph({ text: '' })])),
            }),
            new TableRow({
                height: height(5),
                children: segments.map((segment, i) =>
                    cell(
                        segment.width,
                        {
                            ...NO_BORDER,
                            left: LINE_BORDER,
                            bottom: LINE_BORDER,
                            ...(i === segments.length - 1 ? { right: LINE_BORDER } : {}),
                        },
                        [new Paragraph({ text: '' })]
                    )
                ),
            }),
            new TableRow({
                children: segments.map((segment, i) =>
                    cell(segment.width, NO_BORDER, [
                        tickLabel(segment.start.text),
                        ...(i === segments.length - 1 && last ? [tickLabel(last.text, AlignmentType.RIGHT)] : []),
                    ])
                ),
            }),
        ],
    });
}

function numericAnswerTable(unit?: string): Table {
    const lineTwips = Math.round(NUMERIC_LINE_MM * MM_TO_TWIPS);
    const unitTwips = Math.round(25 * MM_TO_TWIPS);
    return new Table({
        rows: [
            new TableRow({
                children: [
                    new TableCell({
                        borders: CELL_BORDER,
                        width: { size: lineTwips, type: WidthType.DXA },
                        children: [new Paragraph({ text: '' })],
                    }),
                    ...(unit
                        ? [
                              new TableCell({
                                  borders: NO_BORDER,
                                  width: { size: unitTwips, type: WidthType.DXA },
                                  children: [new Paragraph({ text: ` ${unit}` })],
                              }),
                          ]
                        : []),
                ],
            }),
        ],
        width: { size: lineTwips + (unit ? unitTwips : 0), type: WidthType.DXA },
    });
}

/**
 * N independent ruled lines as one table (optionally numbered in a leading column). A table, not
 * consecutive bordered Paragraphs: Word/LibreOffice silently merges adjacent paragraphs that carry
 * the same border into a single rule under the LAST one, so two "two-line" or N-line answer spaces
 * built from Paragraph borders render as just one visible line — a table's per-row borders don't
 * merge that way, so every line actually shows.
 */
function ruledLinesTable(n: number, numbered: boolean): Table {
    const rows = Array.from({ length: n }, (_, i) => {
        const lineCell = new TableCell({
            borders: { ...NO_BORDER, bottom: { style: BorderStyle.SINGLE, size: 4, color: '000000' } },
            width: { size: numbered ? 92 : 100, type: WidthType.PERCENTAGE },
            children: [new Paragraph({ text: '' })],
        });
        if (!numbered) return new TableRow({ children: [lineCell] });
        const numberCell = new TableCell({
            borders: NO_BORDER,
            width: { size: 8, type: WidthType.PERCENTAGE },
            children: [new Paragraph({ children: [new TextRun({ text: String(i + 1), color: '6b7280', size: 18 })] })],
        });
        return new TableRow({ children: [numberCell, lineCell] });
    });
    return new Table({ rows, width: { size: 100, type: WidthType.PERCENTAGE } });
}

/** Renders one question's answer space per its AnswerSpaceSpec, mirroring answerSpaceHtml() in testExamExportHtml.ts. */
function answerSpaceChildren(space: AnswerSpaceSpec): (Paragraph | Table)[] {
    switch (space.kind) {
        case 'choice':
            return [choiceAnswerTable(space.optionLetters ?? [])];
        case 'short':
            return [ruledLinesTable(2, false)];
        case 'grid':
            return [gridAnswerTable(space)];
        case 'lines':
            return [ruledLinesTable(space.lineCount ?? 1, false)];
        case 'long':
            return [longAnswerTable()];
        case 'numeric':
            return [numericAnswerTable(space.unit)];
        case 'subitems':
            return [ruledLinesTable(space.subItemCount ?? 1, true)];
        case 'number-line':
            return space.numberLine ? [numberLineAnswerTable(space)] : [ruledLinesTable(1, false)];
        case 'none':
        default:
            return [
                new Paragraph({
                    children: [
                        new TextRun({ text: tx('recorded_answer_note'), italics: true, size: 18, color: '6b7280' }),
                    ],
                }),
            ];
    }
}

async function answerSheetChildren(
    test: Test,
    student?: Student,
    versionLabel?: string,
    classNames?: Record<string, string>
): Promise<(Paragraph | Table)[]> {
    const className = student ? classNames?.[student.classId] : undefined;
    const blocks = answerSheetGeometry(test).flatMap((block) => [
        new Paragraph({
            children: [new TextRun({ text: String(block.number), bold: true })],
            spacing: { before: 160 },
        }),
        ...answerSpaceChildren(block.space),
        // Hairline divider between answer blocks, matching answerBlockHtml()'s border-bottom in the HTML renderer.
        new Paragraph({
            text: '',
            border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: 'e5e7eb' } },
            spacing: { before: 80 },
        }),
    ]);

    return [
        ...(await printTextBlocks(test.printHeader)),
        new Paragraph({
            text: docLabelWithVersion(tx('answer_sheet_title'), versionLabel),
            heading: HeadingLevel.HEADING_1,
            alignment: 'right',
        }),
        blackBannerTable(test.name),
        new Paragraph({
            children: [
                new TextRun({ text: `${tx('candidate_name')}: `, bold: true }),
                new TextRun(student?.name ?? '______________________'),
                new TextRun({ text: `\t${tx('cover_class_label')}: `, bold: true }),
                new TextRun(className ?? '__________'),
            ],
            tabStops: [{ type: TabStopType.LEFT, position: 5400 }],
            spacing: { before: 200, after: 200 },
        }),
        ...blocks,
        ...(await printTextBlocks(test.printFooter)),
    ];
}

function gradingTableRows(test: Test): TableRow[] {
    const groups = groupQuestionsBySection(test);
    const rows: TableRow[] = [];
    let rowIndex = 0;
    const cell = (children: Paragraph[], size: number, shaded: boolean) =>
        new TableCell({
            borders: CELL_BORDER,
            width: { size, type: WidthType.PERCENTAGE },
            // Zebra striping (a light, print-safe gray) so a long key stays easy to track row by row.
            ...(shaded ? { shading: { fill: 'F8FAFC' } } : {}),
            children,
        });

    for (const group of groups) {
        if (group.section) {
            rows.push(
                new TableRow({
                    children: [
                        new TableCell({
                            columnSpan: 3,
                            borders: { ...NO_BORDER, bottom: { style: BorderStyle.SINGLE, size: 6, color: '000000' } },
                            children: [
                                new Paragraph({
                                    children: [new TextRun({ text: group.section.title, bold: true })],
                                    spacing: { before: 200 },
                                }),
                            ],
                        }),
                    ],
                })
            );
        }
        for (const { question, number } of group.questions) {
            const ladder = partialCreditLadder(question);
            const correct = answerKeyText(question);
            const questionPara = [
                new Paragraph({ children: [new TextRun({ text: String(number), bold: true })] }),
                new Paragraph({
                    children: [
                        new TextRun({
                            text: tx('max_score_short', { points: question.points }),
                            size: 16,
                            color: '6b7280',
                        }),
                    ],
                }),
            ];
            const answerPara = [
                new Paragraph({
                    children: [new TextRun({ text: correct || tx('open_answer'), italics: !correct })],
                }),
            ];
            // Built with alignment set at construction time — Paragraph is a class instance, so
            // spreading it (`{...p, alignment}`) does NOT copy its content, only its own enumerable
            // fields, silently producing an empty paragraph. That bug previously left this column blank.
            const scoresPara = ladder
                ? ladder.map(
                      (r) =>
                          new Paragraph({
                              alignment: 'right',
                              children: [
                                  new TextRun({
                                      text: `${tx('if_n_correct', { n: r.correct })}: ${r.points}`,
                                      size: 18,
                                  }),
                              ],
                          })
                  )
                : [new Paragraph({ alignment: 'right', children: [new TextRun({ text: String(question.points) })] })];

            const shaded = rowIndex % 2 === 1;
            rowIndex++;
            rows.push(
                new TableRow({
                    children: [
                        cell(questionPara, 15, shaded),
                        cell(answerPara, 55, shaded),
                        cell(scoresPara, 30, shaded),
                    ],
                })
            );
        }
    }
    return rows;
}

function buildGradingSheetChildren(test: Test, versionLabel?: string): (Paragraph | Table)[] {
    const headerRow = new TableRow({
        children: [
            new TableCell({
                borders: CELL_BORDER,
                width: { size: 15, type: WidthType.PERCENTAGE },
                children: [new Paragraph({ children: [new TextRun({ text: tx('question_col'), bold: true })] })],
            }),
            new TableCell({
                borders: CELL_BORDER,
                width: { size: 55, type: WidthType.PERCENTAGE },
                children: [new Paragraph({ children: [new TextRun({ text: tx('answer_col'), bold: true })] })],
            }),
            new TableCell({
                borders: CELL_BORDER,
                width: { size: 30, type: WidthType.PERCENTAGE },
                children: [new Paragraph({ children: [new TextRun({ text: tx('scores_col'), bold: true })] })],
            }),
        ],
    });
    const table = new Table({
        rows: [headerRow, ...gradingTableRows(test)],
        width: { size: 100, type: WidthType.PERCENTAGE },
    });
    return [...coverParagraphs(test, docLabelWithVersion(tx('grading_sheet_subtitle'), versionLabel)), table];
}

async function buildDocxBlob(children: (Paragraph | Table)[], options: TestExamExportOptions): Promise<Blob> {
    const doc = new Document({
        styles: buildDocxStyles(options.fontFamily, options.styleTemplate, {
            fontSize: options.fontSize ?? EXAM_BASE_FONT_PT,
            lineSpacing: options.lineSpacing ?? EXAM_BASE_LINE_SPACING,
        }),
        sections: [{ children }],
    });
    return Packer.toBlob(doc);
}

interface ExportExamDocxOptions extends TestExamExportOptions {
    students?: Student[];
}

/**
 * Exports the booklet, (optionally) attachment, one answer-sheet doc (one page per student), and
 * the grading sheet as a single .zip of .docx files. Bundling into one zip — rather than several
 * sequential saveAs() calls — avoids Chrome's "wants to download multiple files" block, which
 * silently drops every download after the first when a page triggers more than one without an
 * intervening user gesture.
 */
/**
 * Exports the booklet, (optionally) attachment, and one answer-sheet doc (one page per student) —
 * the documents meant to reach students — bundled into a single .zip when there's more than one
 * file (see the module doc comment on why sequential downloads get silently dropped otherwise).
 * Deliberately excludes the grading sheet: bundling the answer key alongside student-facing
 * materials risks disclosing it if the whole archive is shared or handed out as a unit. Export the
 * grading key separately via exportExamGradingKeyDocx().
 */
export async function exportExamDocx(test: Test, options: ExportExamDocxOptions): Promise<void> {
    const base = sanitizeFilename(test.name);
    // A test with easier-cloze variants needs one paper per set of questions; see examPapers().
    const papers = examPapers(test, options.students);
    const files: { name: string; blob: Blob }[] = [];
    for (const [index, paper] of papers.entries()) {
        const prefix = papers.length > 1 ? `${base}-paper${index + 1}` : base;
        files.push(...(await examPaperFiles(paper.test, options, paper.students, prefix)));
    }

    if (files.length === 1) {
        saveAs(files[0].blob, files[0].name);
        return;
    }
    const JSZip = (await import('jszip')).default;
    const zip = new JSZip();
    for (const file of files) zip.file(file.name, file.blob);
    const zipBlob = await zip.generateAsync({ type: 'blob' });
    saveAs(zipBlob, `${base}-exam.zip`);
}

async function examPaperFiles(
    test: Test,
    options: ExportExamDocxOptions,
    students: Student[],
    prefix: string
): Promise<{ name: string; blob: Blob }[]> {
    const files: { name: string; blob: Blob }[] = [
        {
            name: `${prefix}-booklet.docx`,
            blob: await buildDocxBlob(await buildBookletChildren(test, options), options),
        },
    ];
    if (options.attachmentMode === 'separate') {
        files.push({
            name: `${prefix}-attachment.docx`,
            blob: await buildDocxBlob(await buildAttachmentChildren(test, options), options),
        });
    }
    const answerChildren: (Paragraph | Table)[] =
        students.length > 0
            ? (
                  await Promise.all(
                      students.map(async (s, i) => [
                          ...(i > 0 ? [new Paragraph({ children: [new PageBreak()] })] : []),
                          ...(await answerSheetChildren(test, s, options.versionLabel, options.classNames)),
                      ])
                  )
              ).flat()
            : await answerSheetChildren(test, undefined, options.versionLabel, options.classNames);
    files.push({ name: `${prefix}-answer-sheet.docx`, blob: await buildDocxBlob(answerChildren, options) });
    return files;
}

/** Exports only the grading key — kept as an explicit, separate action from exportExamDocx() so a teacher never bundles it with student-facing materials by default. */
export async function exportExamGradingKeyDocx(test: Test, options: TestExamExportOptions): Promise<void> {
    const blob = await buildDocxBlob(buildGradingSheetChildren(test, options.versionLabel), options);
    saveAs(blob, `${sanitizeFilename(test.name)}-grading-sheet.docx`);
}
