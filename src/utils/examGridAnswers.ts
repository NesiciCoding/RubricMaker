/**
 * The paper form of every question answered with one letter per part: a row per part, a lettered
 * choice per bubble, in the same order and lettering as the booklet and the answer sheet. The
 * scanner turns filled bubbles into a response through it, and scan review shows and edits a
 * response through it, so both agree with what the student saw on paper and with what the online
 * test saves (the scorer reads that response unchanged).
 */

import type { TestOption, TestQuestion } from '../types';
import i18n from 'i18next';
import {
    imageLabelChoices,
    parseClozeGaps,
    parseGjtResponse,
    parseRateSampleResponse,
    parseVocabPicks,
} from '../../supabase/functions/_shared/testScoring';
import {
    bankBookletTiles,
    clozeDropdownBookletData,
    matchingRightChoices,
    optionLetter,
    orderingBookletItems,
    twoPartGridRows,
} from './testExamContent';

export interface GridChoice {
    letter: string;
    text: string;
    /** What the response stores when this choice is picked: an id, or a word for a gap. */
    value: string;
}

export interface GridRow {
    /** The part as printed: an item, a statement, or a gap or position number. */
    label: string;
    choices: GridChoice[];
}

export interface GridAnswerModel {
    rows: GridRow[];
    /** Per row, the picked choice's value or null, into the response the scorer reads. */
    toResponse(values: (string | null)[]): string;
    /** The picked value per row of a stored response; null where a row has no (recognisable) answer. */
    fromResponse(response: string): (string | null)[];
}

function parseRecord(response: string): Record<string, unknown> {
    try {
        const value: unknown = JSON.parse(response);
        return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
    } catch {
        return {};
    }
}

function parseArray(response: string): unknown[] {
    try {
        const value: unknown = JSON.parse(response);
        return Array.isArray(value) ? value : [];
    } catch {
        return [];
    }
}

/** Rows keyed by an id per row, stored as { rowKey: value } — categorize, matrix, matching and the gap types. */
function recordModel(rows: GridRow[], keys: string[], matchText = false): GridAnswerModel {
    return {
        rows,
        toResponse(values) {
            const record: Record<string, string> = {};
            values.forEach((value, i) => {
                if (value !== null && keys[i] !== undefined) record[keys[i]] = value;
            });
            // Nothing read is no answer, so a blank grid still counts as untranscribed.
            return Object.keys(record).length === 0 ? '' : JSON.stringify(record);
        },
        fromResponse(response) {
            const record = parseRecord(response);
            return rows.map((row, i) => {
                const raw = record[keys[i]];
                if (typeof raw !== 'string' || raw === '') return null;
                if (!matchText) return row.choices.some((c) => c.value === raw) ? raw : null;
                // A gap stores the word itself; match it the way a student would have meant it.
                const hit = row.choices.find((c) => c.value.trim().toLowerCase() === raw.trim().toLowerCase());
                return hit ? hit.value : null;
            });
        },
    };
}

const lettered = (items: { text: string; value: string }[]): GridChoice[] =>
    items.map((item, i) => ({ letter: optionLetter(i), text: item.text, value: item.value }));

/** The grid form of a question, or null for a type that is not answered with a letter per part. */
export function gridAnswerModel(question: TestQuestion): GridAnswerModel | null {
    switch (question.type) {
        case 'categorize': {
            const choices = lettered((question.categories ?? []).map((c) => ({ text: c.label, value: c.id })));
            const items = question.categorizeItems ?? [];
            return recordModel(
                items.map((item) => ({ label: item.text, choices })),
                items.map((item) => item.id)
            );
        }
        case 'matrix': {
            // Several boxes per row: read by multiSelectGridToResponse, not a letter per row.
            if (question.matrixMultiSelect) return null;
            const choices = lettered((question.matrixColumns ?? []).map((c) => ({ text: c.text, value: c.id })));
            const rows = question.matrixRows ?? [];
            return recordModel(
                rows.map((row) => ({ label: row.text, choices })),
                rows.map((row) => row.id)
            );
        }
        case 'vocab-checklist': {
            const items = (question.vocabChecklistItems ?? []).filter((item) => item.word.trim() !== '');
            const choices: GridChoice[] = [
                { letter: 'A', text: i18n.t('tests.export.exam.vocab_yes'), value: 'yes' },
                { letter: 'B', text: i18n.t('tests.export.exam.vocab_no'), value: 'no' },
            ];
            const keys = items.map((item) => item.id);
            const model = recordModel(
                items.map((item) => ({ label: item.word, choices })),
                keys
            );
            return {
                ...model,
                toResponse(values) {
                    const record: Record<string, boolean> = {};
                    values.forEach((value, i) => {
                        if (value !== null && keys[i] !== undefined) record[keys[i]] = value === 'yes';
                    });
                    return Object.keys(record).length === 0 ? '' : JSON.stringify(record);
                },
                fromResponse(response) {
                    const picks = parseVocabPicks(response);
                    return keys.map((id) => (picks.has(id) ? (picks.get(id) ? 'yes' : 'no') : null));
                },
            };
        }
        case 'rate-sample': {
            // A letter per criterion for its level; a written explanation has no paper form and stays blank.
            const criteria = question.rateSample?.criteria ?? [];
            const rows = criteria.map((criterion) => ({
                label: criterion.title,
                choices: criterion.levels.map((level, i) => ({
                    letter: optionLetter(i),
                    text: level.label,
                    value: level.id,
                })),
            }));
            const model = recordModel(
                rows,
                criteria.map((criterion) => criterion.id)
            );
            return {
                ...model,
                toResponse(values) {
                    const ratings: Record<string, string> = {};
                    values.forEach((value, i) => {
                        if (value !== null && criteria[i]) ratings[criteria[i].id] = value;
                    });
                    return Object.keys(ratings).length === 0 ? '' : JSON.stringify({ ratings, explanation: '' });
                },
                fromResponse(response) {
                    const { ratings } = parseRateSampleResponse(response);
                    return rows.map((row, i) =>
                        row.choices.some((c) => c.value === ratings[criteria[i].id]) ? ratings[criteria[i].id] : null
                    );
                },
            };
        }
        case 'grammaticality-judgement': {
            // A and B per sentence; the timed part has no paper form. A rewrite has none either, and a paper
            // answer without one would score at most the judgement share, so that variant is not scannable.
            if (question.gjtCorrect) return null;
            const items = (question.gjtItems ?? []).filter((item) => item.sentence.trim() !== '');
            const choices: GridChoice[] = [
                { letter: 'A', text: i18n.t('tests.export.exam.gjt_correct'), value: 'yes' },
                { letter: 'B', text: i18n.t('tests.export.exam.gjt_incorrect'), value: 'no' },
            ];
            const keys = items.map((item) => item.id);
            const model = recordModel(
                items.map((item) => ({ label: item.sentence, choices })),
                keys
            );
            return {
                ...model,
                toResponse(values) {
                    const judgements: Record<string, boolean> = Object.create(null);
                    values.forEach((value, i) => {
                        if (value !== null && keys[i] !== undefined) judgements[keys[i]] = value === 'yes';
                    });
                    return Object.keys(judgements).length === 0 ? '' : JSON.stringify({ judgements, corrections: {} });
                },
                fromResponse(response) {
                    const { judgements } = parseGjtResponse(response);
                    return keys.map((id) =>
                        typeof judgements[id] === 'boolean' ? (judgements[id] ? 'yes' : 'no') : null
                    );
                },
            };
        }
        case 'image-label': {
            // Hotspot picks are numbered bubbles, read as choices; only labels mode is a letter per zone.
            if (question.imageLabelMode === 'hotspot') return null;
            const choices = lettered(imageLabelChoices(question).map((label) => ({ text: label, value: label })));
            const zones = question.imageLabelZones ?? [];
            return recordModel(
                zones.map((zone, i) => ({
                    label: zone.altText?.trim() ? `${i + 1} (${zone.altText.trim()})` : String(i + 1),
                    choices,
                })),
                zones.map((zone) => zone.id),
                true
            );
        }
        case 'matching': {
            const choices = matchingRightChoices(question).map((c) => ({
                letter: c.letter,
                text: c.text,
                value: c.id,
            }));
            const pairs = question.matchingPairs ?? [];
            return recordModel(
                pairs.map((pair) => ({ label: pair.left, choices })),
                pairs.map((pair) => pair.id)
            );
        }
        case 'cloze-bank': {
            const choices = bankBookletTiles(question).map((t) => ({ letter: t.letter, text: t.text, value: t.text }));
            const gaps = parseClozeGaps(question.prompt);
            return recordModel(
                gaps.map((_, i) => ({ label: `(${i + 1})`, choices })),
                gaps.map((gap) => String(gap.index)),
                true
            );
        }
        case 'cloze-dropdown': {
            const booklet = clozeDropdownBookletData(question);
            const gaps = parseClozeGaps(question.prompt);
            return recordModel(
                booklet.map((gap) => ({
                    label: `(${gap.number})`,
                    choices: gap.options.map((o) => ({ letter: o.letter, text: o.text, value: o.text })),
                })),
                gaps.map((gap) => String(gap.index)),
                true
            );
        }
        case 'ordering': {
            const items = orderingBookletItems(question);
            const choices = items.map((item) => ({ letter: item.letter, text: item.text, value: item.id }));
            const rows = items.map((_, i) => ({ label: String(i + 1), choices }));
            return {
                rows,
                // One item id per position, in position order; an empty position keeps its place.
                toResponse: (values) =>
                    values.every((value) => value === null) ? '' : JSON.stringify(values.map((value) => value ?? '')),
                fromResponse(response) {
                    const order = parseArray(response);
                    return rows.map((row, i) => {
                        const id = order[i];
                        return typeof id === 'string' && row.choices.some((c) => c.value === id) ? id : null;
                    });
                },
            };
        }
        case 'two-part': {
            const spec = question.twoPart;
            if (!spec || !twoPartGridRows(question)) return null;
            const part = (options: TestOption[] | undefined) =>
                lettered((options ?? []).map((o) => ({ text: o.text, value: o.id })));
            return recordModel(
                [
                    { label: 'A', choices: part(spec.a.options) },
                    { label: 'B', choices: part(spec.b.options) },
                ],
                ['a', 'b']
            );
        }
        default:
            return null;
    }
}

/** Per row, the letter a student filled in, into the response; a letter the row does not have counts as no answer. */
export function gridLettersToResponse(model: GridAnswerModel, letters: (string | null)[]): string {
    return model.toResponse(
        model.rows.map((row, i) => row.choices.find((c) => c.letter === letters[i])?.value ?? null)
    );
}

/** A multi-select matrix: answered on paper by ticking every box that applies in each row. */
export function isMultiSelectGrid(question: TestQuestion): boolean {
    return question.type === 'matrix' && !!question.matrixMultiSelect && (question.matrixRows?.length ?? 0) > 0;
}

/** The ticked letters per row of a multi-select matrix as its response; '' when nothing was ticked. */
export function multiSelectGridToResponse(question: TestQuestion, marks: string[][]): string {
    const columns = question.matrixColumns ?? [];
    const picks: Record<string, string[]> = {};
    (question.matrixRows ?? []).forEach((row, i) => {
        const ids = (marks[i] ?? [])
            .map((letter) => columns[letter.charCodeAt(0) - 65]?.id)
            .filter((id): id is string => !!id);
        if (ids.length > 0) picks[row.id] = ids;
    });
    return Object.keys(picks).length > 0 ? JSON.stringify(picks) : '';
}
