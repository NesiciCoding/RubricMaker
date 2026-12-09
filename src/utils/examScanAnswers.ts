/**
 * Turns a scanned, perspective-corrected answer-sheet page into a draft TestAnswer per question:
 * choice bubbles (multiple choice, true/false, multiple response, hot-text, image hotspots) and bubble grids
 * (one lettered row per part: categorize, matrix, matching, ordering, image labels, word-bank and dropdown gaps) by
 * ink coverage, and short-answer/numeric/dictation/open text by per-region OCR. Written sub-answers
 * (cloze, error correction, paradigm-table cells) and audio-response questions come back as 'unscanned', for the teacher
 * to enter in review.
 *
 * An answer sheet can span several printed pages. `detectScannedAnswers()` reads one page using the
 * same `answerSheetPages()` layout the renderer printed, and `mergeScannedAnswers()` joins the
 * per-page results into one answer list per student.
 */

import type { RgbaImage, Test, TestQuestion } from '../types';
import { answerSheetPages, groupQuestionsBySection, type AnswerBlockGeometry } from './testExamContent';
import { detectChoiceAnswer, detectGridAnswer, detectGridMarks, cropAnswerBlock } from './examScanRegions';
import {
    gridAnswerModel,
    gridLettersToResponse,
    isMultiSelectGrid,
    multiSelectGridToResponse,
} from './examGridAnswers';
import { recognizeImage, type OcrResult, type RecognizeImageOptions } from './textExtraction';
import { examAnswerVocabulary } from './examScanVocabulary';
import { rgbaImageToDataUrl } from './rgbaImageCanvas';

export type ScannedAnswerSource = 'bubble' | 'ocr' | 'unscanned';

export interface ScannedAnswer {
    questionId: string;
    number: number;
    /** TestAnswer.response value, ready to save as-is (or after teacher review/correction). */
    response: string;
    source: ScannedAnswerSource;
    /** OCR mean word confidence in [0,1]; only set for 'ocr'. */
    confidence?: number;
    /** 1-based parts of a bubble grid with more than one bubble filled; left unanswered for review. */
    ambiguousParts?: number[];
    /** The printed answer block as scanned, so review can check a read answer, or enter one by hand, against the paper. */
    imageDataUrl?: string;
    /** The rest of a block that continued onto later pages, in printed order. */
    moreImageDataUrls?: string[];
    /** This result is the part of a block of lines continued from an earlier page. */
    continuation?: true;
}

export class UnsupportedAnswerSheetError extends Error {
    constructor(message = 'This answer sheet page could not be matched to the test layout.') {
        super(message);
        this.name = 'UnsupportedAnswerSheetError';
    }
}

/** Converts detected bubble letters into the TestAnswer.response encoding autoScoreResponse expects for the question's type. */
export function choiceLettersToResponse(question: TestQuestion, letters: string[], optionLetters: string[]): string {
    if (question.type === 'true-false') {
        return letters[0] === undefined ? '' : String(letters[0] === 'A');
    }
    if (question.type === 'multiple-response') {
        const ids = letters
            .map((letter) => question.options?.[optionLetters.indexOf(letter)]?.id)
            .filter((id): id is string => !!id);
        return JSON.stringify(ids);
    }
    if (question.type === 'hot-text') {
        // The bubbles are labelled with the fragment numbers; the answer is the 0-based fragment indices.
        const indices = letters.map((label) => Number(label) - 1).filter((i) => Number.isInteger(i) && i >= 0);
        return JSON.stringify(indices);
    }
    if (question.type === 'image-label') {
        // Hotspot bubbles carry the zone numbers; the answer is the picked zone ids.
        const zones = question.imageLabelZones ?? [];
        const ids = letters.map((label) => zones[Number(label) - 1]?.id).filter((id): id is string => !!id);
        return JSON.stringify(ids);
    }
    // multiple-choice (single-select)
    return question.options?.[optionLetters.indexOf(letters[0])]?.id ?? '';
}

/**
 * Converts text read from paper (OCR or typed in during review) into the TestAnswer.response encoding
 * the question's online answer uses, so scoring and result views treat both alike. A sentence builder
 * is stored as its words in order; other text types store the text itself.
 */
export function writtenTextToResponse(question: TestQuestion, text: string): string {
    if (question.type !== 'sentence-builder') return text;
    const words = text.trim().split(/\s+/).filter(Boolean);
    return words.length > 0 ? JSON.stringify(words) : '';
}

function blockImage(pageImage: RgbaImage, block: AnswerBlockGeometry): string {
    return rgbaImageToDataUrl(cropAnswerBlock(pageImage, block));
}

/**
 * Detects the answers printed on one page of a student's answer sheet. `pageNumber` is 1-based and
 * follows `answerSheetPages()`: only the blocks the renderer actually placed on that page are read,
 * so a multi-page sheet is scanned page by page rather than assumed to fit on one page. The layout
 * is the same for markerless and marker sheets, so no marker-mode argument is needed.
 *
 * Bubble grids are read at their exact cell positions, which only the PDF sheet guarantees (the
 * Word sheet flows its blocks); pass `readGrids: false` when the sheet's layout is not known to be
 * the PDF one, and every grid comes back 'unscanned' for the teacher to enter.
 *
 * `recognize` defaults to a one-shot `recognizeImage()` call per OCR'd block, but a caller
 * detecting a whole batch of sheets (many pages x many open-answer blocks) should pass
 * `createOcrSession(...).recognize` instead, so every block in the batch shares one Tesseract
 * worker rather than re-initializing the engine per block (docs/PERFORMANCE_AUDIT_2026-11.md #1112).
 */
export async function detectScannedAnswers(
    pageImage: RgbaImage,
    test: Test,
    pageNumber = 1,
    recognize: (dataUrl: string, opts?: Omit<RecognizeImageOptions, 'langs'>) => Promise<OcrResult> = recognizeImage,
    { readGrids = true }: { readGrids?: boolean } = {}
): Promise<ScannedAnswer[]> {
    const page = answerSheetPages(test).find((p) => p.pageNumber === pageNumber);
    if (!page) throw new UnsupportedAnswerSheetError(`The answer sheet has no page ${pageNumber}.`);

    const questionsById = new Map(test.questions.map((q) => [q.id, q]));
    const userWords = examAnswerVocabulary(test);
    const results: ScannedAnswer[] = [];

    for (const block of page.blocks) {
        const question = questionsById.get(block.questionId);
        if (!question) continue;

        if (block.space.kind === 'choice') {
            const letters = detectChoiceAnswer(pageImage, block);
            results.push({
                questionId: block.questionId,
                number: block.number,
                response: choiceLettersToResponse(question, letters, block.space.optionLetters ?? []),
                source: 'bubble',
                imageDataUrl: blockImage(pageImage, block),
            });
            continue;
        }

        if (block.space.kind === 'grid' && readGrids && isMultiSelectGrid(question)) {
            const detection = detectGridMarks(pageImage, block);
            results.push({
                questionId: block.questionId,
                number: block.number,
                response: multiSelectGridToResponse(question, detection.marks),
                source: 'bubble',
                imageDataUrl: blockImage(pageImage, block),
                ...(detection.ambiguousRows.length > 0
                    ? { ambiguousParts: detection.ambiguousRows.map((row) => row + 1) }
                    : {}),
            });
            continue;
        }

        const grid = block.space.kind === 'grid' && readGrids ? gridAnswerModel(question) : null;
        if (grid) {
            const detection = detectGridAnswer(pageImage, block);
            results.push({
                questionId: block.questionId,
                number: block.number,
                response: gridLettersToResponse(grid, detection.letters),
                source: 'bubble',
                imageDataUrl: blockImage(pageImage, block),
                ...(detection.ambiguousRows.length > 0
                    ? { ambiguousParts: detection.ambiguousRows.map((row) => row + 1) }
                    : {}),
            });
            continue;
        }

        // OCR garbles phonetic symbols, so an IPA answer is never read: the crop goes to review to be entered.
        if (question.type === 'short-answer' && question.ipaInput) {
            results.push({
                questionId: block.questionId,
                number: block.number,
                response: '',
                source: 'unscanned',
                imageDataUrl: blockImage(pageImage, block),
            });
            continue;
        }

        if (
            block.space.kind === 'short' ||
            block.space.kind === 'lines' ||
            block.space.kind === 'numeric' ||
            block.space.kind === 'long'
        ) {
            const region = cropAnswerBlock(pageImage, block);
            const dataUrl = rgbaImageToDataUrl(region);
            const ocr = await recognize(dataUrl, { captureHint: 'sparse', userWords });
            results.push({
                questionId: block.questionId,
                number: block.number,
                response: ocr.text.trim(),
                source: 'ocr',
                confidence: ocr.confidence,
                imageDataUrl: dataUrl,
            });
            continue;
        }

        results.push({
            questionId: block.questionId,
            number: block.number,
            response: '',
            source: 'unscanned',
            ...(block.space.kind === 'none' ? {} : { imageDataUrl: blockImage(pageImage, block) }),
            ...(block.space.subItemStart ? { continuation: true as const } : {}),
        });
    }

    return results;
}

/**
 * Joins the per-page results of one student's sheet into a single answer list in printed question
 * order. Page results are merged by question id (a question is printed on one page, except numbered
 * lines continued onto the next, whose pictures are kept together); any
 * question missing from every page — e.g. a page the teacher removed from the batch — is kept as
 * 'unscanned' so review still shows it instead of silently dropping it.
 */
export function mergeScannedAnswers(test: Test, pageResults: ScannedAnswer[][]): ScannedAnswer[] {
    const byQuestion = new Map<string, ScannedAnswer>();
    for (const results of pageResults) {
        for (const result of results) {
            const existing = byQuestion.get(result.questionId);
            if (!existing) {
                byQuestion.set(result.questionId, result);
                continue;
            }
            // Lines continued from an earlier page: keep every part's picture for review.
            if (result.continuation && result.imageDataUrl) {
                byQuestion.set(result.questionId, {
                    ...existing,
                    moreImageDataUrls: [...(existing.moreImageDataUrls ?? []), result.imageDataUrl],
                });
                continue;
            }
            // Prefer a real detection over a blank/unscanned placeholder from another page.
            if (existing.response.trim() === '' && result.response.trim() !== '') {
                byQuestion.set(result.questionId, result);
            }
        }
    }

    const ordered: ScannedAnswer[] = [];
    for (const group of groupQuestionsBySection(test)) {
        for (const { question, number } of group.questions) {
            ordered.push(
                byQuestion.get(question.id) ?? {
                    questionId: question.id,
                    number,
                    response: '',
                    source: 'unscanned',
                }
            );
        }
    }
    return ordered;
}
