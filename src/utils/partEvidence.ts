import type { TestAnswer, TestQuestion } from '../types';
import {
    markingPointsMarks,
    dictoglossText,
    paradigmGapStates,
    paradigmGaps,
    translationChunkSets,
    translationMarks,
    usableMarkingPoints,
} from '../../supabase/functions/_shared/testScoring';
import { getQuestionGrammarIds } from './grammarLinks';
import { resolveGrammarItemId } from '../data/grammarStandards';

export type PartSourceKind = 'paradigm-column' | 'translation-chunk' | 'marking-point';

/** Where a piece of part evidence came from, for "Paradigm table: past participle" style labels. */
export interface PartSource {
    kind: PartSourceKind;
    label: string;
}

export interface PartEvidence {
    grammarItemId: string;
    /** 1 when the part was right, 0 otherwise. */
    credit: number;
    /** This part's share of the question: 1 / the number of tagged parts. */
    weight: number;
    source: PartSource;
}

interface TaggedPart {
    grammarItemId: string;
    source: PartSource;
}

/** Tags only count when they name one of the question's own grammar links, so a removed link drops its parts too. */
function linkedId(question: TestQuestion, id: string | undefined): string | null {
    if (!id) return null;
    const resolved = resolveGrammarItemId(id);
    const links = new Set(getQuestionGrammarIds(question).map(resolveGrammarItemId));
    return links.has(resolved) ? resolved : null;
}

/**
 * The parts of a question that carry a grammar tag, each paired with its right/wrong reading of an
 * answer. A paradigm column contributes one part per gap in it; a translation chunk and a marking point
 * one each. Empty for a question without part tags.
 */
function taggedPartsWithCredit(question: TestQuestion, response: string | null): (TaggedPart & { credit: number })[] {
    if (question.type === 'paradigm-table') {
        const columns = new Map((question.paradigmColumns ?? []).map((c) => [c.id, c]));
        const states = response === null ? [] : paradigmGapStates(question, response);
        return paradigmGaps(question).flatMap((gap, i) => {
            const column = columns.get(gap.columnId);
            const id = linkedId(question, column?.grammarItemId);
            if (!id || !column) return [];
            return [
                {
                    grammarItemId: id,
                    source: { kind: 'paradigm-column', label: column.label || gap.columnId },
                    credit: states[i] === 'right' ? 1 : 0,
                },
            ];
        });
    }
    if (question.type === 'translation') {
        const tags = question.translationChunkGrammarIds ?? [];
        const sets = translationChunkSets(question);
        const first = sets[0] ?? [];
        const marks = response === null ? null : translationMarks(question, response);
        // Tags follow the first accepted answer's chunks. An answer closer to another accepted
        // translation is read chunk by chunk only when that one is chunked the same way; otherwise
        // every tagged chunk takes the whole answer's result.
        const aligned = marks !== null && (marks.setIndex === 0 || sets[marks.setIndex]?.length === first.length);
        const wholeRight = marks !== null && marks.matches.length > 0 && marks.matches.every((m) => m.found);
        return first.flatMap((wordings, i) => {
            const id = linkedId(question, tags[i]);
            if (!id) return [];
            const found = aligned ? (marks?.matches.find((m) => m.pointId === String(i))?.found ?? false) : wholeRight;
            return [
                {
                    grammarItemId: id,
                    source: { kind: 'translation-chunk', label: wordings[0] ?? String(i + 1) },
                    credit: found ? 1 : 0,
                },
            ];
        });
    }
    if (question.type === 'marking-points' || question.type === 'dictogloss') {
        const specs = new Map((question.markingPoints ?? []).map((p) => [p.id, p]));
        const text = response !== null && question.type === 'dictogloss' ? dictoglossText(response) : response;
        const matches = text === null ? [] : markingPointsMarks(question, text).matches;
        return usableMarkingPoints(question).flatMap((point) => {
            const spec = specs.get(point.id);
            const id = linkedId(question, spec?.grammarItemId);
            if (!id) return [];
            const found = matches.find((m) => m.pointId === point.id)?.found ?? false;
            return [
                {
                    grammarItemId: id,
                    source: { kind: 'marking-point', label: spec?.label?.trim() || point.accept[0] },
                    credit: found ? 1 : 0,
                },
            ];
        });
    }
    return [];
}

/** The grammar items some part of the question is tagged with; the question-level evidence leaves these out. */
export function partTaggedItems(question: TestQuestion): Set<string> {
    return new Set(taggedPartsWithCredit(question, null).map((part) => part.grammarItemId));
}

/**
 * Per tagged part, whether this answer got it right and how much of the question it stands for. A
 * teacher's mark overrides the parts: full marks make every part right, zero makes every part wrong.
 */
export function partEvidence(
    question: TestQuestion,
    answer: Pick<TestAnswer, 'response' | 'pointsEarned'>
): PartEvidence[] {
    const parts = taggedPartsWithCredit(question, answer.response);
    if (parts.length === 0) return [];
    const weight = 1 / parts.length;
    const override =
        answer.pointsEarned === undefined
            ? undefined
            : question.points > 0 && answer.pointsEarned >= question.points
              ? 1
              : answer.pointsEarned <= 0
                ? 0
                : undefined;
    return parts.map(({ grammarItemId, source, credit }) => ({
        grammarItemId,
        source,
        credit: override ?? credit,
        weight,
    }));
}

/** Rounds a part-weighted count for display: whole numbers stay whole, thirds show one decimal. */
export function evidenceCount(value: number): number {
    return Math.round(value * 10) / 10;
}

/** One grammar item's share of one answer: whole-question evidence, or a tagged part of it. */
export interface GrammarContribution {
    itemId: string;
    attempts: number;
    correct: number;
    /** Set when the contribution comes from a tagged part. */
    source?: PartSource;
}

/**
 * What one answer says about each grammar item the question tests. Items a part is tagged with get
 * that part evidence instead of the question-level attempt; the question's other links count the
 * whole answer as before (one attempt, correct only when fully right).
 */
export function questionGrammarEvidence(
    question: TestQuestion,
    answer: Pick<TestAnswer, 'response' | 'pointsEarned'>,
    earned: number,
    { resolveIds = true }: { resolveIds?: boolean } = {}
): GrammarContribution[] {
    const grammarIds = getQuestionGrammarIds(question);
    if (grammarIds.length === 0) return [];
    const parts = partEvidence(question, answer);
    const partItems = partTaggedItems(question);
    const fullyCorrect = question.points > 0 && earned >= question.points;
    const out: GrammarContribution[] = [];
    const seen = new Set<string>();
    for (const rawId of grammarIds) {
        // Saved links can still point at an id retired when a descriptor was split.
        const resolved = resolveGrammarItemId(rawId);
        const itemId = resolveIds ? resolved : rawId;
        if (partItems.has(resolved) || seen.has(itemId)) continue;
        seen.add(itemId);
        out.push({ itemId, attempts: 1, correct: fullyCorrect ? 1 : 0 });
    }
    for (const part of parts) {
        out.push({
            itemId: part.grammarItemId,
            attempts: part.weight,
            correct: part.credit >= 1 ? part.weight : 0,
            source: part.source,
        });
    }
    return out;
}

/** Collects distinct part sources, in first-seen order. */
export function addPartSource(list: PartSource[], source: PartSource | undefined): void {
    if (!source) return;
    if (list.some((s) => s.kind === source.kind && s.label === source.label)) return;
    list.push(source);
}
