/** CITO-style exam document rendering (HTML -> browser print-to-PDF), mirroring pdfExport.ts's pattern. */
import i18n from 'i18next';
import { dialogueBookletLines } from './dialogue';
import { numberLineTicks } from './numberLineScale';
import { isScoredType, isSentenceCombining } from '../../supabase/functions/_shared/testScoring';
import { CONFIDENCE_LABEL_KEYS, CONFIDENCE_LEVELS, canDoText } from './canDoRating';
import { TWO_PART_KEYS, twoPartSubQuestion } from './twoPart';
import DOMPurify from 'dompurify';
import QRCode from 'qrcode';
import type { Student, Test, TestQuestion } from '../types';
import { PRINT_MARGIN_MM, printHtml, withoutBrowserPrintChrome } from './pdfExport';
import { safeImgSrc } from './safeMediaSrc';
import { inlineScriptHtml } from './inlineScript';
import {
    escapeHtml,
    hasRichContent,
    promptToHtml,
    sanitizeFilename,
    stripHtmlKeepLineBreaks,
    stripHtmlTags,
} from './exportDataPrep';
import { isRichClozePrompt, plainQuestionPromptText, renderClozeSegments, type ClozeSegment } from './clozeParse';
import { clozeLines, clozeTableRows, effectiveClozeLayout } from './clozeLayout';
import { richClozeHtmlWithBlanks } from './clozeHtml';
import { calcTestMaxPoints } from './testCalc';
import { examPapers } from './variantDelivery';
import {
    ANSWER_BLOCK_PADDING_MM,
    ANSWER_LINE_SPACING_MM,
    ANSWER_NUMBER_LINE_MM,
    ANSWER_SHEET_CONTINUATION_MM,
    ANSWER_SHEET_FIRST_BLOCK_MM,
    ANSWER_SHEET_FOOTER_MM,
    CHOICE_CELL_GAP_MM,
    CHOICE_CELL_WIDTH_MM,
    LONG_ANSWER_HEIGHT_MM,
    answerKeyText,
    answerSheetPageCount,
    answerSheetPageMargins,
    answerSheetPages,
    answerSheetQrPayload,
    categorizeBookletData,
    imageLabelBookletData,
    numberLineBookletMarkers,
    bankBookletTiles,
    builderBookletTiles,
    errorBookletParts,
    proofreadBookletText,
    clozeBookletParts,
    clozeDropdownBookletData,
    DEFAULT_EXAM_EXPORT_OPTIONS,
    EXAM_PAGE_MM,
    fiducialMarkers,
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
    optionLetter,
    orderingBookletItems,
    partialCreditLadder,
    SCAN_QR_INSET_MM,
    SCAN_QR_SIZE_MM,
    SUBITEM_LINE_MM,
    subItemCount,
    GRID_CELL_MM,
    GRID_ROW_LABEL_MM,
    GRID_ROW_MM,
    gridRowLetters,
    NUMERIC_LINE_MM,
    NUMBER_LINE_BLOCK_MM,
    WRITING_LINE_MM,
    isListening,
    listeningNote,
    paperInstructions,
    type PaperInstruction,
    EXAM_BASE_FONT_PT,
    EXAM_BASE_LINE_SPACING,
    type AnswerBlockGeometry,
    type AnswerSpaceSpec,
    type TestExamExportOptions,
} from './testExamContent';

const tx = (key: string, opts?: Record<string, unknown>) =>
    opts ? i18n.t(`tests.export.exam.${key}`, opts) : i18n.t(`tests.export.exam.${key}`);

const BLANK_STYLE = 'display:inline-block;border-bottom:1px solid #000;min-width:50px;text-align:center;padding:0 4px';
/** A gap a student writes a word into on the sheet itself, rather than on a separate answer sheet. */
const WRITE_IN_BLANK_STYLE = `${BLANK_STYLE};min-width:32mm;text-align:left`;
/** Line pitch for handwriting on the A4 Printed test. */
const WRITE_IN_LINE_MM = 8;

function clozeBookletHtml(question: TestQuestion, writeIn = false): string {
    const style = writeIn && question.type === 'cloze' ? WRITE_IN_BLANK_STYLE : BLANK_STYLE;
    if (isRichClozePrompt(question.prompt)) {
        // Formatted text keeps its formatting; each gap becomes the numbered blank.
        return richClozeHtmlWithBlanks(question.prompt, (index) => `<span style="${style}">(${index + 1})</span>`);
    }
    const segmentHtml = (segment: ClozeSegment) =>
        segment.type === 'gap' ? `<span style="${style}">(${segment.gap.index + 1})</span>` : escapeHtml(segment.text);
    const layout = question.type === 'cloze' ? effectiveClozeLayout(question.clozeLayout) : 'prose';
    if (layout === 'table') {
        const [head, ...rows] = clozeTableRows(renderClozeSegments(stripHtmlKeepLineBreaks(question.prompt)));
        const cell = (tag: 'th' | 'td', segments: ClozeSegment[]) =>
            `<${tag} style="border:1px solid #000;padding:3px 8px;text-align:left;vertical-align:top${tag === 'th' ? ';background:#f1f5f9' : ''}">${segments.map(segmentHtml).join('')}</${tag}>`;
        const headHtml = head && rows.length > 0 ? `<tr>${head.map((c) => cell('th', c)).join('')}</tr>` : '';
        const bodyRows = rows.length > 0 ? rows : head ? [head] : [];
        return `<table style="border-collapse:collapse;white-space:normal">${headHtml}${bodyRows
            .map((row) => `<tr>${row.map((c) => cell('td', c)).join('')}</tr>`)
            .join('')}</table>`;
    }
    if (layout === 'notes') {
        return `<div style="border-left:0.6mm solid #000;padding-left:4mm;white-space:normal">${clozeLines(
            renderClozeSegments(stripHtmlKeepLineBreaks(question.prompt))
        )
            .map((line) => `<div>${line.map(segmentHtml).join('')}</div>`)
            .join('')}</div>`;
    }
    return clozeBookletParts(question)
        .map((p) => (p.blankNumber ? `<span style="${style}">(${p.blankNumber})</span>` : escapeHtml(p.text)))
        .join('');
}

/** Option / item text with `_{sub}` and `^{sup}` printed as real sub- and superscript. */
function scriptHtml(text: string): string {
    return inlineScriptHtml(text, escapeHtml);
}

/** A small picture beside a matching / ordering / categorize item; an unsafe or missing URL prints nothing. */
function itemImageHtml(url: string | undefined): string {
    const src = safeImgSrc(url);
    return src
        ? `<img src="${escapeHtml(src)}" alt="" style="max-width:90px;max-height:60px;vertical-align:middle;margin-right:6px" />`
        : '';
}

function matchingBookletHtml(question: TestQuestion): string {
    const data = matchingBookletData(question);
    const left = data.left
        .map((t, i) => `<div style="margin:2px 0">${i + 1}. ${itemImageHtml(data.leftImages[i])}${scriptHtml(t)}</div>`)
        .join('');
    const right = data.rightOptions
        .map((o) => `<div style="margin:2px 0"><strong>${o.letter}</strong>&nbsp;&nbsp;${scriptHtml(o.text)}</div>`)
        .join('');
    return `<div style="margin-top:6px;display:flex;gap:24px">
    <div style="flex:1">${left}</div>
    <div style="flex:1">${right}</div>
  </div>`;
}

function orderingBookletHtml(question: TestQuestion): string {
    const items = orderingBookletItems(question);
    return `<div style="margin-top:6px">${items
        .map(
            (it) =>
                `<div style="margin:2px 0"><strong>${it.letter}</strong>&nbsp;&nbsp;${itemImageHtml(it.imageUrl)}${scriptHtml(it.text)}</div>`
        )
        .join('')}</div>`;
}

/** A selectable passage fragment on paper: its number in superscript, the fragment underlined. */
function numberedFragmentHtml(number: number, text: string): string {
    return `<sup style="font-weight:700">${number}</sup><span style="text-decoration:underline">${escapeHtml(text)}</span>`;
}

/** The markers a student places, numbered as they write them beside their strokes on the answer sheet's line. */
function combineSourcesHtml(question: TestQuestion): string {
    const sources = (question.combineSources ?? []).filter((source) => source.trim());
    if (sources.length === 0) return '';
    return `<ol style="margin:6px 0 0;padding-left:24px">${sources
        .map((source) => `<li>${escapeHtml(source)}</li>`)
        .join('')}</ol>`;
}

function numberLineBookletHtml(question: TestQuestion): string {
    const markers = numberLineBookletMarkers(question);
    if (markers.length === 0) return '';
    return `<ol style="margin:6px 0 0;padding-left:20px">${markers
        .map((marker) => `<li>${escapeHtml(marker.label || tx('number_line_marker', { number: marker.number }))}</li>`)
        .join('')}</ol>`;
}

/**
 * A line to mark by hand: its ends and labels as ticks, with room above to draw a stroke and write a
 * marker's number. Positions are in percent so the ticks stay true at any print width.
 */
function numberLineAnswerHtml(space: AnswerSpaceSpec): string {
    const ticks = space.numberLine ? numberLineTicks(space.numberLine) : [];
    const tickHtml = ticks
        .map(
            (tick) =>
                `<div style="position:absolute;left:${tick.percent}%;top:12mm;transform:translateX(-50%);text-align:center"><div style="width:0;height:5mm;margin:0 auto;border-left:0.4mm solid #000"></div><div style="font-size:9pt;white-space:nowrap;line-height:1.2">${escapeHtml(tick.text)}</div></div>`
        )
        .join('');
    return `<div style="position:relative;height:${NUMBER_LINE_BLOCK_MM - 8}mm;margin:0 8mm"><div style="position:absolute;left:0;right:0;top:14.3mm;border-top:0.4mm solid #000"></div>${tickHtml}</div>`;
}

function hotTextBookletHtml(question: TestQuestion): string {
    const marked = hotTextMirrorParts(question)
        .map((p) => (p.number === undefined ? escapeHtml(p.text) : numberedFragmentHtml(p.number, p.text)))
        .join('');
    return `<div style="margin-top:6px;padding:8px 12px;background:#f8fafc;border-left:3px solid #94a3b8;line-height:1.7">${marked}</div>`;
}

/** Instructions are read before answering, so they print at body size and near-black, not as small grey help text. */
function instructionHtml(text: string): string {
    return `<div style="margin-top:4px;font-size:0.95em;font-style:italic;color:#1e293b">${escapeHtml(text)}</div>`;
}

function paperInstructionsHtml(question: TestQuestion): string {
    return paperInstructions(question)
        .map((line) => instructionHtml(tx(line.key, line.params)))
        .join('');
}

/**
 * Items as rows, lettered answer columns as headers. On a sheet that is written on, the cells are
 * blank tick boxes; in a booklet whose answers go on the answer sheet they are shaded, so they read
 * as a table rather than a place to answer. Past a few columns the 18 mm cells would run off the
 * page, so the table then spans the text width and shares it out, wrapping the column headings.
 */
const GRID_TABLE_FIXED_COLUMNS = 6;

function gridTableHtml(
    rows: { text: string; imageUrl?: string }[],
    columns: { letter: string; text: string }[],
    writeIn: boolean,
    rowLetters?: string[][]
): string {
    const fixed = columns.length <= GRID_TABLE_FIXED_COLUMNS;
    const cell = 'border:1px solid #000;padding:3px 6px';
    const tick = `${cell};${fixed ? 'width:18mm;' : ''}${writeIn ? '' : 'background:#f1f5f9;-webkit-print-color-adjust:exact;print-color-adjust:exact'}`;
    const columnWidth = fixed ? 'min-width:18mm' : 'overflow-wrap:anywhere';
    const header = `<tr><th style="${cell}${fixed ? '' : ';width:30%'}"></th>${columns
        .map(
            (c) =>
                `<th style="${cell};text-align:center;font-weight:400;${columnWidth}"><strong>${c.letter}</strong><br>${scriptHtml(c.text)}</th>`
        )
        .join('')}</tr>`;
    const body = rows
        .map(
            (r, i) =>
                `<tr><td style="${cell}">${i + 1}.&nbsp;${itemImageHtml(r.imageUrl)}${scriptHtml(r.text)}</td>${columns
                    .map((c) =>
                        rowLetters && !rowLetters[i]?.includes(c.letter)
                            ? `<td style="${cell};text-align:center;color:#64748b">–</td>`
                            : `<td style="${tick}"></td>`
                    )
                    .join('')}</tr>`
        )
        .join('');
    const layout = fixed ? '' : ';width:100%;table-layout:fixed';
    return `<table style="margin-top:6px;border-collapse:collapse;page-break-inside:avoid${layout}">${header}${body}</table>`;
}

/**
 * The picture with a numbered marker on each zone, placed in percent so they stay on their zones at
 * any print size, then the lettered labels to write from (labels mode). Markers are black on white so
 * they read on any picture and in black-and-white print.
 */
function imageLabelBookletHtml(question: TestQuestion): string {
    const data = imageLabelBookletData(question);
    const src = safeImgSrc(question.imageUrl);
    const markers = data.zones
        .map(
            (zone) =>
                `<div style="position:absolute;left:${zone.rect.x}%;top:${zone.rect.y}%;width:${zone.rect.w}%;height:${zone.rect.h}%;border:0.4mm dashed #000;box-sizing:border-box"><span style="position:absolute;left:0;top:0;min-width:5mm;height:5mm;line-height:5mm;padding:0 1mm;background:#fff;border:0.3mm solid #000;border-radius:2.5mm;font-weight:700;font-size:10pt;text-align:center">${zone.number}</span></div>`
        )
        .join('');
    const picture = src
        ? `<div style="margin:8px 0;position:relative;display:inline-block;line-height:0;page-break-inside:avoid"><img src="${escapeHtml(src)}" alt="${escapeHtml(tx('question_image_alt'))}" style="display:block;max-width:100%;max-height:260px" />${markers}</div>`
        : '';
    const labels = data.labels.length
        ? `<div style="margin-top:6px;padding:6px 10px;border:1px dashed #94a3b8">${data.labels
              .map(
                  (label) =>
                      `<span style="display:inline-block;margin:2px 14px 2px 0"><strong>${label.letter}</strong>&nbsp;&nbsp;${escapeHtml(label.text)}</span>`
              )
              .join('')}</div>`
        : '';
    return `${picture}${labels}`;
}

function categorizeBookletHtml(question: TestQuestion, writeIn: boolean): string {
    const data = categorizeBookletData(question);
    return `${gridTableHtml(
        data.items.map((text, i) => ({ text, imageUrl: data.itemImages[i] })),
        data.categories,
        writeIn
    )}`;
}

function matrixBookletHtml(question: TestQuestion, writeIn: boolean): string {
    const data = matrixBookletData(question);
    return `${gridTableHtml(
        data.rows.map((text) => ({ text })),
        data.columns,
        writeIn
    )}`;
}

function dialogueBookletHtml(question: TestQuestion): string {
    const { situation, lines } = dialogueBookletLines(question.dialogue);
    if (lines.length === 0) return '';
    const gap = '<span style="display:inline-block;min-width:60%;border-bottom:1px solid #000">&nbsp;</span>';
    const rows = lines
        .map(
            (line) =>
                `<li style="margin:2px 0"><strong>${escapeHtml(line.speaker)}:</strong> ${line.gap ? gap : escapeHtml(line.text)}</li>`
        )
        .join('');
    const intro = situation ? `<p style="margin:0 0 4px;font-style:italic">${escapeHtml(situation)}</p>` : '';
    return `<div style="margin:6px 0">${intro}<ol style="list-style:none;margin:0;padding:0">${rows}</ol></div>`;
}

function rateSampleBookletHtml(question: TestQuestion, writeIn: boolean): string {
    const data = rateSampleBookletData(question);
    const widest = data.criteria.reduce(
        (a, b) => (b.levels.length > a.length ? b.levels : a),
        [] as { letter: string }[]
    );
    const sample = data.sample
        ? `<div style="margin-top:6px;padding:8px;border:1px solid #94a3b8;white-space:pre-wrap">${escapeHtml(data.sample)}</div>`
        : '';
    return `${sample}${gridTableHtml(
        data.criteria.map((criterion) => ({
            text: rateCriterionLine(criterion),
        })),
        widest.map((level) => ({ letter: level.letter, text: '' })),
        writeIn,
        data.criteria.map((criterion) => criterion.levels.map((l) => l.letter))
    )}`;
}

function gjtBookletHtml(question: TestQuestion, writeIn: boolean): string {
    return gridTableHtml(
        gjtBookletSentences(question).map((text) => ({ text })),
        [
            { letter: 'A', text: tx('gjt_correct') },
            { letter: 'B', text: tx('gjt_incorrect') },
        ],
        writeIn
    );
}

function vocabChecklistBookletHtml(question: TestQuestion, writeIn: boolean): string {
    return gridTableHtml(
        vocabBookletWords(question).map((text) => ({ text })),
        [
            { letter: 'A', text: tx('vocab_yes') },
            { letter: 'B', text: tx('vocab_no') },
        ],
        writeIn
    );
}

/** The table with given cells printed and each gap a numbered blank: answered on the sheet, or in the cell when written in. */
function paradigmBookletHtml(question: TestQuestion, writeIn: boolean): string {
    const data = paradigmBookletData(question);
    const cell = 'border:1px solid #000;padding:3px 6px;vertical-align:top';
    const header = `<tr>${data.columns.map((label) => `<th style="${cell};text-align:left">${scriptHtml(label)}</th>`).join('')}</tr>`;
    const body = data.rows
        .map(
            (row) =>
                `<tr>${row
                    .map((c) =>
                        'text' in c
                            ? `<td style="${cell}">${scriptHtml(c.text)}</td>`
                            : `<td style="${cell};${writeIn ? `min-width:32mm;height:${WRITE_IN_LINE_MM}mm` : 'background:#f1f5f9;-webkit-print-color-adjust:exact;print-color-adjust:exact'}"><span style="font-size:10px;font-weight:700">(${c.number})</span></td>`
                    )
                    .join('')}</tr>`
        )
        .join('');
    return `<table style="margin-top:6px;border-collapse:collapse;page-break-inside:avoid">${header}${body}</table>`;
}

const RICH_CONTENT_CSS =
    '<style>.exam-rich p{margin:0 0 4px}.exam-rich p:empty{min-height:1em}.exam-rich mark{-webkit-print-color-adjust:exact;print-color-adjust:exact}.exam-rich ul,.exam-rich ol{margin:2px 0;padding-left:20px}.exam-rich img{max-width:100%;height:auto;max-height:220px}</style>';

function richPromptHtml(question: TestQuestion): string {
    return `${RICH_CONTENT_CSS}<div class="exam-rich">${DOMPurify.sanitize(promptToHtml(plainQuestionPromptText(question)))}</div>`;
}

interface QuestionBodyFlags {
    answerKey?: boolean;
    hidePoints?: boolean;
    /** The sheet is written on (A4 Printed test), so each question gets its own answer space. */
    writeIn?: boolean;
}

function writeInLinesHtml(count: number): string {
    return `<div style="margin-top:6px">${ruledLinesHtml(count, WRITE_IN_LINE_MM)}</div>`;
}

/** Labelled boxes to write one letter or number in; `joiner` goes between boxes (an arrow for an order). */
function writeInBoxesHtml(labels: string[], joiner = ''): string {
    const box = (label: string) =>
        `<span style="display:inline-flex;align-items:center;gap:4px"><span style="font-size:11px;font-weight:700">${escapeHtml(label)}</span><span style="display:inline-block;box-sizing:border-box;width:9mm;height:9mm;border:1px solid #000"></span></span>`;
    return `<div style="margin-top:8px;display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px">${labels
        .map(box)
        .join(joiner ? `<span aria-hidden="true">${joiner}</span>` : '')}</div>`;
}

function numberedWriteInLinesHtml(count: number): string {
    return `<div style="margin-top:6px">${Array.from(
        { length: count },
        (_, i) =>
            `<div style="display:flex;gap:8px;align-items:flex-end;height:${WRITE_IN_LINE_MM}mm"><span style="width:16px;font-size:11px;font-weight:700;line-height:1">${i + 1}</span><span style="flex:1;border-bottom:0.25mm solid #000"></span></div>`
    ).join('')}</div>`;
}

const numbers = (count: number) => Array.from({ length: count }, (_, i) => String(i + 1));

/** Where a student writes the answer when the question sheet is also the answer sheet. */
function writeInHtml(question: TestQuestion): string {
    switch (question.type) {
        case 'short-answer':
        case 'sentence-builder':
            return writeInLinesHtml(2);
        case 'key-word-transformation':
            return writeInLinesHtml(1);
        case 'dictation':
            return writeInLinesHtml(3);
        case 'open':
            return writeInLinesHtml(10);
        case 'marking-points':
            return writeInLinesHtml(6);
        case 'numeric':
            return `<div style="margin-top:8px;display:flex;align-items:flex-end;gap:6px"><span style="display:inline-block;width:45mm;height:${WRITE_IN_LINE_MM}mm;border-bottom:0.25mm solid #000"></span>${
                question.numericUnit?.trim() ? `<span>${escapeHtml(question.numericUnit.trim())}</span>` : ''
            }</div>`;
        case 'matching':
        case 'cloze-bank':
        case 'cloze-dropdown':
            return writeInBoxesHtml(numbers(subItemCount(question) ?? 0));
        case 'ordering':
            return writeInBoxesHtml(numbers(subItemCount(question) ?? 0), '→');
        case 'hot-text':
            return writeInBoxesHtml(numbers(subItemCount(question) ?? 0).map(() => ''));
        case 'image-label':
            // Hotspot numbers are circled on the picture itself; labels get a box per zone number.
            return question.imageLabelMode === 'hotspot' ? '' : writeInBoxesHtml(numbers(subItemCount(question) ?? 0));
        case 'error-correction':
            return numberedWriteInLinesHtml(subItemCount(question) ?? 0);
        default:
            // Choice questions are answered by circling a printed letter; cloze and paradigm tables are written in their gaps;
            // categorize and matrix get tick cells in their tables; audio is recorded.
            return '';
    }
}

function questionBodyHtml(
    question: TestQuestion,
    number: number,
    options: TestExamExportOptions,
    flags: QuestionBodyFlags = {}
): string {
    const isCloze = question.type === 'cloze' || question.type === 'cloze-dropdown' || question.type === 'cloze-bank';
    const prompt = isCloze
        ? `${question.clozeIntro ? `${RICH_CONTENT_CSS}<div class="exam-rich" style="margin-bottom:6px">${DOMPurify.sanitize(promptToHtml(question.clozeIntro))}</div>` : ''}${
              isRichClozePrompt(question.prompt)
                  ? `${RICH_CONTENT_CSS}<div class="exam-rich" style="line-height:1.8">${clozeBookletHtml(question, flags.writeIn)}</div>`
                  : `<div style="line-height:1.8;white-space:pre-line">${clozeBookletHtml(question, flags.writeIn)}</div>`
          }`
        : richPromptHtml(question);
    let extra = '';

    if (isListening(question)) extra += audioNoteHtml(listeningNote(question.maxPlays));
    extra += dialogueBookletHtml(question);
    extra += paperInstructionsHtml(question);
    if (question.imageUrl && question.type !== 'image-label') {
        extra += `<div style="margin:8px 0"><img src="${escapeHtml(question.imageUrl)}" alt="${escapeHtml(tx('question_image_alt'))}" style="max-width:100%;max-height:220px" /></div>`;
    }

    switch (question.type) {
        case 'multiple-choice':
        case 'multiple-response':
            extra += `<div style="margin-top:6px">${(question.options ?? [])
                .map(
                    (o, i) =>
                        `<div style="margin:3px 0"><strong>${optionLetter(i)}</strong>&nbsp;&nbsp;${scriptHtml(o.text)}${
                            o.imageUrl
                                ? `<div style="margin:4px 0 4px 22px"><img src="${escapeHtml(o.imageUrl)}" alt="${o.text ? '' : escapeHtml(tx('option_image_alt'))}" style="max-width:100%;max-height:120px" /></div>`
                                : ''
                        }</div>`
                )
                .join('')}</div>`;
            break;
        case 'true-false':
            extra += `<div style="margin-top:6px"><div><strong>A</strong>&nbsp;&nbsp;${escapeHtml(question.trueLabel?.trim() || tx('true'))}</div><div><strong>B</strong>&nbsp;&nbsp;${escapeHtml(question.falseLabel?.trim() || tx('false'))}</div></div>`;
            break;
        case 'proofread':
            extra += `<div style="margin-top:6px;padding:8px;background:#f8fafc;border-left:3px solid #94a3b8;line-height:1.8;white-space:pre-line">${escapeHtml(proofreadBookletText(question))}</div>`;
            break;
        case 'error-correction':
            extra += `<div style="margin-top:6px;padding:8px;background:#f8fafc;border-left:3px solid #94a3b8;line-height:1.8;white-space:pre-line">${errorBookletParts(
                question
            )
                .map((p) => (p.number ? numberedFragmentHtml(p.number, p.text) : escapeHtml(p.text)))
                .join('')}</div>`;
            break;
        case 'sentence-builder':
            extra += `<div style="margin-top:6px;padding:6px 10px;border:1px dashed #94a3b8">${builderBookletTiles(
                question
            )
                .map((t) => `<span style="display:inline-block;margin:2px 10px 2px 0">${escapeHtml(t.text)}</span>`)
                .join('')}</div>`;
            break;
        case 'key-word-transformation':
            if (isSentenceCombining(question)) extra += combineSourcesHtml(question);
            extra += `<div style="margin-top:6px"><span style="display:inline-block;padding:2px 12px;border:2px solid #000;font-weight:700;text-transform:uppercase">${escapeHtml(question.keyWord ?? '')}</span><div style="margin-top:6px">${escapeHtml(question.gappedSentence ?? '')}</div></div>`;
            break;
        case 'translation': {
            const lang = question.translationSourceLanguage
                ? ` lang="${escapeHtml(question.translationSourceLanguage)}"`
                : '';
            extra += `<div${lang} style="margin-top:6px;padding:6px 10px;border-left:3px solid #000">${escapeHtml(
                stripHtmlTags(question.translationSource ?? '')
            )}</div>`;
            break;
        }
        case 'cloze-bank':
            extra += `<div style="margin-top:6px;padding:6px 10px;border:1px dashed #94a3b8">${bankBookletTiles(
                question
            )
                .map(
                    (t) =>
                        `<span style="display:inline-block;margin:2px 10px 2px 0"><strong>${t.letter}</strong>&nbsp;${escapeHtml(t.text)}</span>`
                )
                .join('')}</div>`;
            break;
        case 'cloze-dropdown':
            // A paper dropdown has no chevron, so each gap's choices are printed as a lettered list —
            // the same choice grammar as a multiple-choice question, one line per gap.
            extra += `<div style="margin-top:6px">${clozeDropdownBookletData(question)
                .map(
                    (gap) =>
                        `<div style="margin:3px 0"><strong>(${gap.number})</strong>&nbsp;&nbsp;${gap.options
                            .map(
                                (o) =>
                                    `<span style="display:inline-block;margin-right:14px"><strong>${o.letter}</strong>&nbsp;&nbsp;${scriptHtml(o.text)}</span>`
                            )
                            .join('')}</div>`
                )
                .join('')}</div>`;
            break;
        case 'matrix':
            extra += matrixBookletHtml(question, !!flags.writeIn);
            break;
        case 'rate-sample':
            extra += rateSampleBookletHtml(question, !!flags.writeIn);
            break;
        case 'vocab-checklist':
            extra += vocabChecklistBookletHtml(question, !!flags.writeIn);
            break;
        case 'grammaticality-judgement':
            extra += gjtBookletHtml(question, !!flags.writeIn);
            break;
        case 'read-aloud':
            extra += `<p style="margin-top:6px;padding:8px;border:1px solid #94a3b8;font-size:15px;line-height:1.8;white-space:pre-wrap">${escapeHtml(question.readAloudPassage ?? '')}</p>`;
            break;
        case 'paradigm-table':
            extra += paradigmBookletHtml(question, !!flags.writeIn);
            break;
        case 'matching':
            extra += matchingBookletHtml(question);
            break;
        case 'ordering':
            extra += orderingBookletHtml(question);
            break;
        case 'categorize':
            extra += categorizeBookletHtml(question, !!flags.writeIn);
            break;
        case 'hot-text':
            extra += hotTextBookletHtml(question);
            break;
        case 'image-label':
            extra += imageLabelBookletHtml(question);
            break;
        case 'number-line':
            extra += numberLineBookletHtml(question);
            break;
        case 'audio-response':
            extra += `<div style="margin-top:4px;font-size:11px;color:#6b7280;font-style:italic">${tx('recorded_answer_note')}</div>`;
            break;
        case 'two-part':
            extra += TWO_PART_KEYS.map((part) => {
                const sub = twoPartSubQuestion(question, part);
                const body =
                    sub.type === 'hot-text'
                        ? hotTextBookletHtml(sub)
                        : `<div style="margin-top:4px">${(sub.options ?? [])
                              .map(
                                  (o, i) =>
                                      `<div style="margin:3px 0"><strong>${optionLetter(i)}</strong>&nbsp;&nbsp;${scriptHtml(o.text)}</div>`
                              )
                              .join('')}</div>`;
                return `<div style="margin-top:8px"><div><strong>${escapeHtml(tx(`two_part_${part}`))}</strong>${
                    sub.prompt ? `&nbsp;&nbsp;${escapeHtml(sub.prompt)}` : ''
                }</div>${body}</div>`;
            }).join('');
            break;
        case 'rating-scale': {
            const { statements, points } = ratingScaleBookletData(question);
            const scale = points
                .map(
                    (p) =>
                        `<span style="display:inline-block;min-width:44px;margin-right:10px;text-align:center;vertical-align:top"><span style="display:inline-block;width:20px;height:20px;line-height:20px;border:1px solid #000;border-radius:50%">${p.value}</span>${
                            p.anchor ? `<br><span style="font-size:11px">${escapeHtml(p.anchor)}</span>` : ''
                        }</span>`
                )
                .join('');
            extra += statements
                .map(
                    (text, i) =>
                        `<div style="margin-top:8px"><div>${i + 1}. ${escapeHtml(text)}</div><div style="margin-top:4px">${scale}</div></div>`
                )
                .join('');
            break;
        }
        case 'can-do-rating': {
            const boxes = CONFIDENCE_LEVELS.map(
                (level) =>
                    `<span style="margin-right:14px;white-space:nowrap">&#9744; ${escapeHtml(i18n.t(CONFIDENCE_LABEL_KEYS[level]))}</span>`
            ).join('');
            extra += (question.canDoDescriptors ?? [])
                .map(
                    (d) =>
                        `<div style="margin-top:8px"><div>${escapeHtml(canDoText(d, i18n.language))}</div><div style="margin-top:2px;font-size:12px">${boxes}</div></div>`
                )
                .join('');
            break;
        }
        default:
            // short-answer / open / numeric: the prompt is self-sufficient — writing space lives on the answer sheet, not the booklet.
            break;
    }

    if (flags.writeIn) extra += writeInHtml(question);

    const key = flags.answerKey ? answerKeyText(question) : '';
    if (key) {
        extra += `<div style="margin-top:6px;padding:4px 8px;background:#dcfce7;border-left:3px solid #16a34a;font-size:12px;color:#14532d"><strong>${tx('answer_key_label')}:</strong> ${escapeHtml(key)}</div>`;
    }

    return `<div style="margin-bottom:10px;padding:10px 12px;border:1px solid #d1d5db;border-radius:6px;page-break-inside:avoid">
    <div style="display:flex;gap:8px">
      <div style="width:40px;flex-shrink:0;font-size:10px;color:#6b7280;padding-top:2px">${flags.hidePoints || !isScoredType(question) ? '' : tx('point_label', { count: question.points })}</div>
      <div style="width:20px;flex-shrink:0;font-weight:700;font-size:12px">${number}</div>
      <div style="flex:1">${prompt}${extra}</div>
    </div>
  </div>`;
}

function blackBannerHtml(text: string): string {
    return `<div style="background:#000;color:#fff;font-weight:700;font-size:13px;padding:8px 14px;text-align:right;margin:28px 0 0">${escapeHtml(text)}</div>`;
}

/** Bordered Name / Class / Date fill-in box for a booklet/attachment cover, so a page can still be attributed to a student if it's separated from the answer sheet. */
function nameClassDateBoxHtml(): string {
    const field = (label: string, borderRight: boolean) =>
        `<div style="flex:1;padding:8px 12px;${borderRight ? 'border-right:1px solid #d1d5db' : ''}">
      <div style="font-size:10px;color:#6b7280;text-transform:uppercase;letter-spacing:0.04em">${escapeHtml(label)}</div>
      <div style="height:18px;border-bottom:1px solid #000;margin-top:2px"></div>
    </div>`;
    return `<div style="margin-top:24px;display:flex;border:1px solid #d1d5db;border-radius:4px">
    ${field(tx('candidate_name'), true)}
    ${field(tx('cover_class_label'), true)}
    ${field(tx('cover_date_label'), false)}
  </div>`;
}

/** Right-aligned title block + black subject banner + question/point/duration summary — the CITO cover-page pattern. */
function coverPageHtml(
    test: Test,
    docLabel: string,
    includeNameBox = false,
    withPrintText = false,
    versionLabel?: string
): string {
    const totalQuestions = test.questions.length;
    const totalPoints = calcTestMaxPoints(test);
    return `<div class="print-page" style="page-break-after:always;padding-top:36px;font-family:inherit;color:#1e293b;background:#fff">
    ${withPrintText ? richBlockHtml(test.printHeader) : ''}
    <div style="text-align:right">
      <div style="font-weight:700;font-size:16px">${escapeHtml(docLabel)}</div>
      ${versionLabel ? `<div style="font-weight:700;font-size:14px;margin-top:2px">${escapeHtml(versionLabel)}</div>` : ''}
      <div style="font-weight:800;font-size:34px;margin-top:2px">${new Date().getFullYear()}</div>
    </div>
    ${blackBannerHtml(test.name)}
    ${includeNameBox ? nameClassDateBoxHtml() : ''}
    <div style="margin-top:${includeNameBox ? 32 : 120}px;font-size:12px;line-height:1.8">
      ${totalQuestions > 0 ? `<p style="margin:0 0 4px">${tx('question_count_line', { count: totalQuestions })}</p>` : ''}
      ${totalPoints > 0 ? `<p style="margin:0 0 4px">${tx('points_count_line', { points: totalPoints })}</p>` : ''}
      ${test.durationMinutes ? `<p style="margin:0 0 4px">${tx('duration_line', { minutes: test.durationMinutes })}</p>` : ''}
    </div>
    ${withPrintText ? richBlockHtml(test.printIntro) : ''}
  </div>`;
}

function audioNoteHtml(note: PaperInstruction): string {
    return instructionHtml(tx(note.key, note.params));
}

function passageHtml(content: string, extraStyle: string): string {
    return `${RICH_CONTENT_CSS}<div class="exam-rich" style="${extraStyle}">${DOMPurify.sanitize(content)}</div>`;
}

function sectionDividerHtml(title: string): string {
    return `<div style="margin:18px 0 12px;page-break-inside:avoid">
    <div style="font-weight:700;font-size:14px;margin-bottom:4px">${escapeHtml(title)}</div>
    <div style="height:3px;background:#9ca3af"></div>
  </div>`;
}

export type TestPreviewScope = 'all' | 'section' | 'question';

export interface TestPreviewOptions {
    answerKey: boolean;
    showPoints: boolean;
    /** Which part of the test the preview and the print contain. */
    scope: TestPreviewScope;
    /** Content scale of the printed sheet, 1 = 100%. */
    scale: number;
    /** Printed side margin in mm. */
    marginMm: number;
}

export const DEFAULT_TEST_PREVIEW_OPTIONS: TestPreviewOptions = {
    answerKey: false,
    showPoints: true,
    scope: 'all',
    scale: 1,
    marginMm: PRINT_MARGIN_MM,
};

/** The question/section open in the builder, used when the print scope narrows to one of them. */
export interface TestPreviewFocus {
    questionId?: string;
    sectionId?: string;
}

const PREVIEW_EXAM_OPTIONS: TestExamExportOptions = { ...DEFAULT_EXAM_EXPORT_OPTIONS, attachmentMode: 'inline' };

function richBlockHtml(html: string | undefined): string {
    const clean = html ? DOMPurify.sanitize(html) : '';
    return hasRichContent(clean) ? `${RICH_CONTENT_CSS}<div class="exam-rich">${clean}</div>` : '';
}

/**
 * The section groups a preview/print shows. A narrowed scope keeps the test-wide question numbers and,
 * for a single question, its section heading and passage — the stimulus is part of the question.
 */
function previewGroups(
    test: Test,
    preview: TestPreviewOptions,
    focus: TestPreviewFocus = {}
): ReturnType<typeof groupQuestionsBySection> {
    const groups = groupQuestionsBySection(test);
    if (preview.scope === 'question') {
        if (!focus.questionId) return groups;
        return groups
            .map((group) => ({
                section: group.section,
                questions: group.questions.filter(({ question }) => question.id === focus.questionId),
            }))
            .filter((group) => group.questions.length > 0);
    }
    if (preview.scope === 'section') {
        const sectionId = focus.sectionId ?? null;
        const scoped = groups.filter((group) => (group.section?.id ?? null) === sectionId);
        // A stale or missing section id must not print a blank sheet.
        return scoped.length > 0 ? scoped : groups;
    }
    return groups;
}

/** The generated parts of the student paper: the title banner with name/class/date box, and the question cards. */
export function buildTestPreviewSections(
    test: Test,
    preview: TestPreviewOptions,
    focus: TestPreviewFocus = {}
): { top: string; questions: string } {
    let questions = '';
    for (const group of previewGroups(test, preview, focus)) {
        if (group.section) {
            questions += sectionDividerHtml(group.section.title);
            if (isListening(group.section)) questions += audioNoteHtml(listeningNote(group.section.maxPlays));
            if (group.section.content) questions += passageHtml(group.section.content, 'margin-bottom:10px');
        }
        questions += group.questions
            .map(({ question, number }) =>
                questionBodyHtml(question, number, PREVIEW_EXAM_OPTIONS, {
                    answerKey: preview.answerKey,
                    hidePoints: !preview.showPoints,
                    writeIn: true,
                })
            )
            .join('');
    }
    return { top: `${blackBannerHtml(test.name || ' ')}${nameClassDateBoxHtml()}`, questions };
}

/**
 * Header, title/name box, intro, questions and footer without the page wrapper — the exact flow the
 * print document is built from, also usable to measure how tall the printed content will be.
 */
export function buildTestPreviewBodyHtml(
    test: Test,
    preview: TestPreviewOptions,
    focus: TestPreviewFocus = {}
): string {
    const { top, questions } = buildTestPreviewSections(test, preview, focus);
    const intro = richBlockHtml(test.printIntro);
    return `${richBlockHtml(test.printHeader)}${top}${
        intro ? `<div style="margin-top:14px">${intro}</div>` : ''
    }<div style="height:18px"></div>${questions}${richBlockHtml(test.printFooter)}`;
}

/** Printable side padding, in mm, that printHtml already applies to the body. */
export const TEST_PREVIEW_BASE_MARGIN_MM = PRINT_MARGIN_MM;

/** Extra side padding the margin control adds on top of printHtml's base margin. */
export function testPreviewExtraMarginMm(preview: TestPreviewOptions): number {
    return Math.max(0, preview.marginMm - TEST_PREVIEW_BASE_MARGIN_MM);
}

/** Complete printable A4 page: header, title and name box, intro, questions, footer. */
export function buildTestPreviewHtml(test: Test, preview: TestPreviewOptions, focus: TestPreviewFocus = {}): string {
    // Side padding on the page's own flow repeats on every printed page. `zoom` scales the whole
    // sheet — question cards, mm-sized boxes and images included — instead of only the text that
    // happens to inherit a font size.
    const pageStyle = `color:#1e293b;background:#fff;padding:0 ${testPreviewExtraMarginMm(preview)}mm;zoom:${preview.scale}`;
    return `<div class="print-page" style="${pageStyle}">${buildTestPreviewBodyHtml(test, preview, focus)}</div>`;
}

export function buildExamBookletHtml(test: Test, options: TestExamExportOptions): string {
    const groups = groupQuestionsBySection(test);
    let html = coverPageHtml(test, tx('booklet_subtitle'), true, true, options.versionLabel);
    for (const group of groups) {
        if (group.section) {
            html += sectionDividerHtml(group.section.title);
            if (isListening(group.section)) {
                html += `<div style="margin-bottom:8px">${audioNoteHtml(listeningNote(group.section.maxPlays))}</div>`;
            }
            if (options.attachmentMode === 'inline' && group.section.content) {
                html += passageHtml(group.section.content, 'margin-bottom:10px');
            }
        }
        html += group.questions.map(({ question, number }) => questionBodyHtml(question, number, options)).join('');
    }
    return `<div class="print-page" style="color:#1e293b;background:#fff">${html}${richBlockHtml(test.printFooter)}</div>`;
}

export function buildExamAttachmentHtml(test: Test, versionLabel?: string): string {
    const groups = groupQuestionsBySection(test).filter((g) => g.section?.content);
    let html = coverPageHtml(test, tx('attachment_subtitle'), true, true, versionLabel);
    groups.forEach((group, i) => {
        if (!group.section) return;
        const pageBreak = i > 0 ? 'page-break-before:always;' : '';
        html += `<div style="${pageBreak}page-break-inside:avoid">${sectionDividerHtml(group.section.title)}</div>`;
        html += passageHtml(group.section.content ?? '', 'margin-bottom:14px');
    });
    return `<div class="print-page" style="color:#1e293b;background:#fff">${html}${richBlockHtml(test.printFooter)}</div>`;
}

/** Fiducials + QR for one answer sheet, as offsets inside withoutBrowserPrintChrome()'s repeated header (page coordinates minus the side margin), so they print on every page of that sheet. */
async function scanMarkerHtml(
    test: Test,
    studentId?: string,
    pageCount?: number,
    variants?: string[]
): Promise<string> {
    const dataUrl = await QRCode.toDataURL(answerSheetQrPayload(test.id, studentId, { pages: pageCount, variants }), {
        width: 96,
        margin: 0,
    });
    const markers = fiducialMarkers()
        .map(
            (m) =>
                `<div style="position:absolute;left:${m.x - PRINT_MARGIN_MM}mm;top:${m.y}mm;width:${m.size}mm;height:${m.size}mm;background:#000"></div>`
        )
        .join('');
    return `${markers}<img src="${dataUrl}" style="position:absolute;left:${EXAM_PAGE_MM.width - SCAN_QR_INSET_MM - SCAN_QR_SIZE_MM - PRINT_MARGIN_MM}mm;top:${EXAM_PAGE_MM.height - SCAN_QR_INSET_MM - SCAN_QR_SIZE_MM}mm;width:${SCAN_QR_SIZE_MM}mm;height:${SCAN_QR_SIZE_MM}mm" />`;
}

/** Renders one question's answer space per its AnswerSpaceSpec — empty bubbles, ruled lines, a half-page box, or numbered sub-lines. */
/**
 * Writing lines as real borders. A thin gradient stop (the old approach) rounds away at print
 * resolution, so most lines never reached the paper.
 */
function ruledLinesHtml(count: number, spacingMm = ANSWER_LINE_SPACING_MM): string {
    return Array.from(
        { length: count },
        () => `<div style="box-sizing:border-box;height:${spacingMm}mm;border-bottom:0.25mm solid #6b7280"></div>`
    ).join('');
}

function answerSpaceHtml(space: AnswerSpaceSpec): string {
    switch (space.kind) {
        case 'choice': {
            const shape = space.multiSelect ? '3px' : '50%';
            // Bubble width and gap share CHOICE_CELL_WIDTH_MM/CHOICE_CELL_GAP_MM with the DOCX
            // renderer and examScanRegions.ts's choiceCellRects(), so a scanned sheet's bubble
            // positions match what was actually printed.
            return `<div style="display:flex;gap:${CHOICE_CELL_GAP_MM}mm;flex-wrap:wrap">${(space.optionLetters ?? [])
                .map(
                    (l) =>
                        `<div style="box-sizing:border-box;width:${CHOICE_CELL_WIDTH_MM}mm;height:${CHOICE_CELL_WIDTH_MM}mm;border:1.5px solid #000;border-radius:${shape};display:flex;align-items:center;justify-content:center;font-size:11px">${l}</div>`
                )
                .join('')}</div>`;
        }
        case 'grid': {
            // Row label width, bubble size, gap and row pitch share their constants with the
            // block height in testExamContent.ts and the scanner's cell crops.
            const row = (n: number) =>
                `<div style="display:flex;align-items:flex-start;height:${GRID_ROW_MM}mm"><span style="width:${GRID_ROW_LABEL_MM}mm;font-size:11px;font-weight:700;line-height:${GRID_CELL_MM}mm">${n}</span><span style="display:flex;gap:${CHOICE_CELL_GAP_MM}mm">${gridRowLetters(
                    space,
                    n - 1
                )
                    .map(
                        (l) =>
                            `<span style="box-sizing:border-box;width:${GRID_CELL_MM}mm;height:${GRID_CELL_MM}mm;border:1.2px solid #000;border-radius:${space.multiSelect ? '2px' : '50%'};display:flex;align-items:center;justify-content:center;font-size:9px">${l}</span>`
                    )
                    .join('')}</span></div>`;
            return `<div>${Array.from({ length: space.gridRows ?? 0 }, (_, i) => row(i + 1)).join('')}</div>`;
        }
        case 'short':
            return `<div>
        <div style="border-bottom:1px solid #000;height:18px"></div>
        <div style="border-bottom:1px solid #000;height:18px;margin-top:4px"></div>
      </div>`;
        case 'long':
            return `<div style="box-sizing:border-box;border:1px solid #000;height:${LONG_ANSWER_HEIGHT_MM}mm;margin:0 0.5mm;padding:0 3mm;overflow:hidden">${ruledLinesHtml(
                Math.floor(LONG_ANSWER_HEIGHT_MM / ANSWER_LINE_SPACING_MM)
            )}</div>`;
        case 'lines':
            return ruledLinesHtml(space.lineCount ?? 1, WRITING_LINE_MM);
        case 'numeric':
            return `<div style="display:flex;align-items:flex-end;gap:6px"><span style="display:inline-block;border-bottom:1px solid #000;width:${NUMERIC_LINE_MM}mm;height:20px"></span>${
                space.unit ? `<span style="font-size:12px">${escapeHtml(space.unit)}</span>` : ''
            }</div>`;
        case 'subitems': {
            const n = space.subItemCount ?? 1;
            const start = space.subItemStart ?? 0;
            return `<div>${Array.from({ length: n }, (_, i) => start + i + 1)
                .map(
                    (i) =>
                        `<div style="display:flex;gap:8px;align-items:flex-end;height:${SUBITEM_LINE_MM}mm;box-sizing:border-box">
            <span style="width:16px;font-size:11px;line-height:1;font-weight:700">${i}</span>
            <span style="flex:1;border-bottom:1px solid #000;height:${SUBITEM_LINE_MM - 1}mm"></span>
          </div>`
                )
                .join('')}</div>`;
        }
        case 'number-line':
            return numberLineAnswerHtml(space);
        case 'none':
        default:
            return `<div style="font-size:11px;color:#6b7280;font-style:italic">${tx('recorded_answer_note')}</div>`;
    }
}

/**
 * One answer block, rendered at exactly the height the scan layout says it occupies. Fixed heights
 * (rather than natural content flow) are what make answerSheetPages() authoritative: the browser
 * cannot re-paginate a page's blocks differently from the geometry a scan is matched against.
 */
function answerBlockHtml(block: AnswerBlockGeometry): string {
    return `<div style="height:${block.height}mm;box-sizing:border-box;padding:${ANSWER_BLOCK_PADDING_MM}mm 0;border-bottom:1px solid #e5e7eb;page-break-inside:avoid;overflow:hidden">
    <div style="height:${ANSWER_NUMBER_LINE_MM}mm;box-sizing:border-box;font-weight:700;font-size:12px;line-height:1;overflow:hidden">${block.number}</div>
    ${answerSpaceHtml(block.space)}
  </div>`;
}

/** "Candidate name: … Class: …", filled in for a named student and left as write-in lines otherwise. */
function candidateFieldsHtml(student: Student | undefined, classNames: Record<string, string> | undefined): string {
    const className = student ? classNames?.[student.classId] : undefined;
    return `<span><strong>${tx('candidate_name')}:</strong> ${student ? escapeHtml(student.name) : '______________________'}</span><span><strong>${tx('cover_class_label')}:</strong> ${className ? escapeHtml(className) : '__________'}</span>`;
}

/** Renders one student's answer sheet as explicit, fixed-height printed pages that match answerSheetPages(). */
async function answerSheetPagesHtml(test: Test, options: TestExamExportOptions, student?: Student): Promise<string> {
    const layout = answerSheetPages(test);
    const band = answerSheetPageMargins();
    const firstPageHeaderHeight = ANSWER_SHEET_FIRST_BLOCK_MM - band.top;

    return layout
        .map((page) => {
            const header =
                page.pageNumber === 1
                    ? `<div style="height:${firstPageHeaderHeight}mm;box-sizing:border-box;overflow:hidden">
    ${richBlockHtml(test.printHeader)}
    <div style="text-align:right;font-weight:700;font-size:16px">${tx('answer_sheet_title')}${options.versionLabel ? ` · ${escapeHtml(options.versionLabel)}` : ''}</div>
    ${blackBannerHtml(test.name)}
    <div style="margin-top:16px;font-size:13px;display:flex;gap:10mm">${candidateFieldsHtml(student, options.classNames)}</div>
  </div>`
                    : `<div style="height:${ANSWER_SHEET_CONTINUATION_MM}mm;box-sizing:border-box;overflow:hidden;display:flex;gap:10mm;align-items:center;font-size:11px;border-bottom:1px solid #e5e7eb">${candidateFieldsHtml(
                          student,
                          options.classNames
                      )}<span style="margin-left:auto">${tx('answer_sheet_page_of', { page: page.pageNumber, count: layout.length })}</span></div>`;
            const breakStyle = page.pageNumber < layout.length ? 'page-break-after:always;' : '';
            const footer =
                page.pageNumber === layout.length
                    ? `<div style="height:${ANSWER_SHEET_FOOTER_MM}mm;box-sizing:border-box;overflow:hidden">${richBlockHtml(
                          test.printFooter
                      )}</div>`
                    : '';
            return `<div class="print-page" style="color:#1e293b;background:#fff;${breakStyle}">${header}${page.blocks
                .map(answerBlockHtml)
                .join('')}${footer}</div>`;
        })
        .join('');
}

/** One margin-wrapped table per student (or a single blank sheet), so each sheet's scan markers repeat on all of its own pages and the next sheet starts on a fresh page. */
export async function buildAnswerSheetHtml(
    test: Test,
    options: TestExamExportOptions,
    students: Student[] = []
): Promise<string> {
    const sheets: (Student | undefined)[] = students.length > 0 ? students : [undefined];
    // Scan markers need a wider header/footer band than the default print margin, or they bleed
    // into the real content (see scanMarkerMarginsMm()'s doc comment).
    const band = answerSheetPageMargins();
    const pageCount = answerSheetPageCount(test);
    const pages = await Promise.all(
        sheets.map(async (student, i) =>
            withoutBrowserPrintChrome(await answerSheetPagesHtml(test, options, student), {
                headerExtra: options.scanMarkers
                    ? await scanMarkerHtml(test, student?.id, pageCount, options.variantIds)
                    : '',
                breakAfter: i < sheets.length - 1,
                headerHeightMm: band.top,
                footerHeightMm: band.bottom,
            })
        )
    );
    return pages.join('');
}

function gradingTableRowsHtml(test: Test): string {
    const groups = groupQuestionsBySection(test);
    const td = (content: string, extra = '') =>
        `<td style="border:1px solid #000;padding:6px 8px;font-size:12px;vertical-align:top;${extra}">${content}</td>`;

    let rows = '';
    let rowIndex = 0;
    for (const group of groups) {
        if (group.section) {
            rows += `<tr><td colspan="3" style="padding:12px 4px 4px;font-weight:700;font-size:13px;border-bottom:2px solid #000">${escapeHtml(group.section.title)}</td></tr>`;
        }
        for (const { question, number } of group.questions) {
            const ladder = partialCreditLadder(question);
            const correct = answerKeyText(question);
            const answerCell = correct
                ? escapeHtml(correct)
                : `<span style="color:#94a3b8">${tx('open_answer')}</span>`;
            const scoresCell = ladder
                ? ladder.map((r) => `${tx('if_n_correct', { n: r.correct })}: ${r.points}`).join('<br/>')
                : String(question.points);
            // Zebra striping (a light, print-safe gray) so a long key stays easy to track row by row.
            const rowBg = rowIndex % 2 === 1 ? 'background:#f8fafc;' : '';
            rowIndex++;
            rows += `<tr style="${rowBg}">${td(`${number}<br/><span style="font-size:10px;color:#6b7280">${tx('max_score_short', { points: question.points })}</span>`)}${td(answerCell)}${td(scoresCell, 'text-align:right;white-space:nowrap')}</tr>`;
        }
    }
    return rows;
}

export function buildGradingSheetHtml(test: Test, versionLabel?: string): string {
    const th = (label: string) =>
        `<th style="border:1px solid #000;padding:6px 8px;font-size:11px;text-align:left">${label}</th>`;
    const table = `<table style="border-collapse:collapse;width:100%;margin-top:16px"><tr>${th(tx('question_col'))}${th(tx('answer_col'))}${th(tx('scores_col'))}</tr>${gradingTableRowsHtml(test)}</table>`;

    let html = coverPageHtml(test, tx('grading_sheet_subtitle'), false, false, versionLabel);
    html += table;
    return `<div class="print-page" style="color:#1e293b;background:#fff">${html}</div>`;
}

interface ExportExamPdfOptions extends TestExamExportOptions {
    students?: Student[];
}

/**
 * Exports the booklet, (optionally) attachment, and answer sheet(s) — the documents meant to reach
 * students — as separate print-to-PDF flows. Deliberately excludes the grading sheet: bundling the
 * answer key alongside student-facing materials risks disclosing it if the whole set is shared or
 * handed out as a unit. Export the grading key separately via exportExamGradingKeyPdf().
 */
export async function exportExamPdf(test: Test, options: ExportExamPdfOptions): Promise<void> {
    // A test with easier-cloze variants needs one paper per set of questions: named students share a
    // paper only when they are given the same members, an unnamed stack gets one paper per member.
    for (const paper of examPapers(test, options.students)) {
        await exportExamPaperPdf(paper.test, { ...options, students: paper.students, variantIds: paper.variantIds });
    }
}

async function exportExamPaperPdf(test: Test, options: ExportExamPdfOptions): Promise<void> {
    const orientation = 'portrait';
    const print = (html: string) =>
        printHtml(html, orientation, options.fontFamily, options.styleTemplate, {
            hideBrowserChrome: true,
            waitForPrintDialog: true,
            ...examBase(options),
        });
    await print(withoutBrowserPrintChrome(buildExamBookletHtml(test, options)));
    if (options.attachmentMode === 'separate') {
        await print(withoutBrowserPrintChrome(buildExamAttachmentHtml(test, options.versionLabel)));
    }
    await print(await buildAnswerSheetHtml(test, options, options.students));
}

/** Exports only the grading key/answer sheet — kept as an explicit, separate action from exportExamPdf() so a teacher never bundles it with student-facing materials by default. */
export async function exportExamGradingKeyPdf(test: Test, options: TestExamExportOptions): Promise<void> {
    await printHtml(
        withoutBrowserPrintChrome(buildGradingSheetHtml(test, options.versionLabel)),
        'portrait',
        options.fontFamily,
        options.styleTemplate,
        {
            hideBrowserChrome: true,
            ...examBase(options),
        }
    );
}

function examBase(options: TestExamExportOptions) {
    return {
        fontSize: options.fontSize ?? EXAM_BASE_FONT_PT,
        lineSpacing: options.lineSpacing ?? EXAM_BASE_LINE_SPACING,
    };
}

export function examExportFilename(test: Test, doc: 'booklet' | 'attachment' | 'answer-sheet' | 'grading-sheet') {
    return `${sanitizeFilename(test.name)}-${doc}`;
}
