import type { CefrLevel, TestQuestion, VocabChecklistItem } from '../types';
import { CEFR_LEVELS } from '../data/cefrDescriptors';
import { L1_TRANSPARENT_WORDS, PSEUDOWORDS } from '../data/pseudowords';
import type { VocabChecklistResult } from '../../supabase/functions/_shared/testScoring';
import { nanoid } from './nanoid';
import { seededShuffle } from './seededShuffle';

const INFLECTION = /(?:s|es|ed|d|ing)$/;

/**
 * Whether an index entry looks like an inflected form of another entry ("walked", "cats", "making"),
 * which the CEFR index lists separately: a checklist asks about base words.
 */
function isInflectedForm(word: string, index: ReadonlyMap<string, CefrLevel>): boolean {
    const match = word.match(INFLECTION);
    if (!match) return false;
    const stem = word.slice(0, -match[0].length);
    if (stem.length < 2) return false;
    return (
        index.has(stem) ||
        index.has(`${stem}e`) ||
        (stem.length > 2 && stem.at(-1) === stem.at(-2) && index.has(stem.slice(0, -1)))
    );
}

export interface VocabChecklistOptions {
    bands: CefrLevel[];
    perBand: number;
    /** Share of the whole list that is pseudowords, 0–0.5. */
    pseudoRatio: number;
    /** Picks the pseudoword list; only 'en' ships. */
    language: string;
    /** The students' first language, to leave out words it gives away; 'nl' ships. */
    firstLanguage?: string;
    seed: string;
}

/**
 * A checklist drawn from the CEFR word index: `perBand` base words per band (no inflected forms, no
 * words the first language shares) and pseudowords for the requested share, mixed in a fixed order.
 */
export function buildVocabChecklist(
    index: ReadonlyMap<string, CefrLevel>,
    options: VocabChecklistOptions
): VocabChecklistItem[] {
    const pseudoList = PSEUDOWORDS[options.language] ?? [];
    const skip = new Set([...pseudoList, ...(L1_TRANSPARENT_WORDS[options.firstLanguage ?? ''] ?? [])]);
    const byBand = new Map<CefrLevel, string[]>();
    for (const [word, level] of index) {
        if (!options.bands.includes(level) || skip.has(word)) continue;
        if (!/^[a-z]{3,12}$/.test(word) || isInflectedForm(word, index)) continue;
        const list = byBand.get(level) ?? [];
        list.push(word);
        byBand.set(level, list);
    }
    const real: VocabChecklistItem[] = CEFR_LEVELS.filter((band) => options.bands.includes(band)).flatMap((band) =>
        seededShuffle(byBand.get(band) ?? [], `${options.seed}:${band}`)
            .slice(0, options.perBand)
            .map((word) => ({ id: nanoid(), word, band }))
    );
    const ratio = Math.min(0.5, Math.max(0, options.pseudoRatio));
    const pseudoCount = ratio > 0 ? Math.round((real.length * ratio) / (1 - ratio) + 1e-9) : 0;
    const pseudo = seededShuffle([...pseudoList], `${options.seed}:pseudo`)
        .slice(0, pseudoCount)
        .map((word) => ({ id: nanoid(), word, pseudo: true }));
    return seededShuffle([...real, ...pseudo], options.seed);
}

export interface VocabWordLine {
    word: string;
    band?: CefrLevel;
}

/** "word" or "word | B1" per line, as typed in the editor. */
export function parseVocabWordLines(text: string): VocabWordLine[] {
    return text.split('\n').flatMap((line) => {
        const [rawWord, rawBand] = line.split('|').map((part) => part.trim());
        if (!rawWord) return [];
        const band = rawBand?.toUpperCase() as CefrLevel | undefined;
        return [{ word: rawWord, ...(band && CEFR_LEVELS.includes(band) ? { band } : {}) }];
    });
}

export function vocabWordLines(items: VocabChecklistItem[]): string {
    return items.map((item) => (item.band ? `${item.word} | ${item.band}` : item.word)).join('\n');
}

/**
 * The list after editing its real words or its pseudowords: words that stay keep their id (so answers
 * already given still match) and the whole list is mixed again in the question's fixed order.
 */
export function withVocabWords(question: TestQuestion, lines: VocabWordLine[], pseudo: boolean): VocabChecklistItem[] {
    const items = question.vocabChecklistItems ?? [];
    const kept = items.filter((item) => !!item.pseudo !== pseudo);
    const pool = items.filter((item) => !!item.pseudo === pseudo);
    const edited = lines.map((line): VocabChecklistItem => {
        const index = pool.findIndex((item) => item.word === line.word);
        const id = index >= 0 ? pool.splice(index, 1)[0].id : nanoid();
        return pseudo
            ? { id, word: line.word, pseudo: true }
            : { id, word: line.word, ...(line.band ? { band: line.band } : {}) };
    });
    return seededShuffle([...kept, ...edited], question.id);
}

/** "A1 90% · B2 40% · false alarms 10%": the corrected score per band, then the false-alarm rate. */
export function vocabProfileText(result: VocabChecklistResult, falseAlarmsLabel: string, noBandLabel: string): string {
    const bands = result.bands.map((band) => `${band.band || noBandLabel} ${Math.round(band.score * 100)}%`);
    const falseAlarms =
        result.pseudowords > 0 ? [`${falseAlarmsLabel} ${Math.round(result.falseAlarmRate * 100)}%`] : [];
    return [...bands, ...falseAlarms].join(' · ');
}

/** Checklist words from an untrusted file: a word is required, ids are made fresh when missing or repeated. */
export function importVocabChecklistItems(raw: unknown): VocabChecklistItem[] | undefined {
    if (!Array.isArray(raw)) return undefined;
    const seen = new Set<string>();
    const items = raw.flatMap((entry): VocabChecklistItem[] => {
        if (!entry || typeof entry !== 'object') return [];
        const record = entry as Record<string, unknown>;
        const word = typeof record.word === 'string' ? record.word.trim() : '';
        if (!word) return [];
        const id = typeof record.id === 'string' && record.id && !seen.has(record.id) ? record.id : nanoid();
        seen.add(id);
        if (record.pseudo === true) return [{ id, word, pseudo: true }];
        const band = typeof record.band === 'string' ? (record.band.toUpperCase() as CefrLevel) : undefined;
        return [{ id, word, ...(band && CEFR_LEVELS.includes(band) ? { band } : {}) }];
    });
    return items.length > 0 ? items : undefined;
}

/** A false-alarm limit from a file: a share between 0 and 1. */
export function importVocabFalseAlarmLimit(raw: unknown): number | undefined {
    return typeof raw === 'number' && raw >= 0 && raw <= 1 ? raw : undefined;
}
