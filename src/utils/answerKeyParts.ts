/**
 * Answer-key adoption per part of an answer — a cloze gap, a table cell, a translation chunk, later a
 * marking point. The teacher decides the parts the auto-score did not accept, the key learns each decision,
 * and other students who gave the same answer for one of those parts take the new auto-score. One
 * interface, so each new type writes only how it splits an answer, not the queue loop around it.
 */

import type { StudentTest, Test, TestQuestion } from '../types';
import {
    autoGradeVerdict,
    autoScoreResponse,
    chunkWordings,
    clozeGapCredits,
    keyWordChunks,
    paradigmGapStates,
    paradigmGaps,
    translationChunkSpans,
} from '../../supabase/functions/_shared/testScoring';
import { parseClozeGaps } from './clozeParse';
import { parseClozeAnswers } from './answerResponseParsers';
import {
    canAdoptPartial,
    isClozeAnswerKeyType,
    markMatchingAttempts,
    normaliseAnswer,
    pointsWithGapCredits,
    withClozeGapCredits,
    type AdoptedAnswersResult,
} from './answerKey';

export interface AnswerPart {
    /** Stable within the question: a cloze gap's index, a table cell's "row:column" key. */
    id: string;
    /** What the student gave for this part, trimmed. */
    given: string;
    /** The credit (0–1) the auto-score gives this part. */
    autoCredit: number;
    /** The auto-score is unsure about this part (a near miss), which is why the answer is queued. */
    doubtful: boolean;
}

/** Teacher-chosen credit (0–1) per part id, for parts the auto-score did not fully accept. */
export type PartCreditChoices = Record<string, number>;

export interface AdoptionUnit {
    /** Whether a part can be remembered as worth part of its marks, or only as right. */
    partialCredit(question: TestQuestion): boolean;
    /** The parts of an answer, or null when the key is not complete enough to judge them. */
    partsOf(question: TestQuestion, response: string): AnswerPart[] | null;
    /** What the whole question is worth once the chosen credits replace what the auto-score gave those parts. */
    pointsWith(question: TestQuestion, response: string, choices: PartCreditChoices): number;
    /** The test with one part's answer learnt at `credit`; the input test unchanged when nothing changes. */
    withAdoptedPart(test: Test, questionId: string, part: AnswerPart, credit: number): Test;
    /** Whether another response gave the same answer for this part. */
    matchesAdopted(question: TestQuestion, response: string, part: AnswerPart): boolean;
}

const clozeUnit: AdoptionUnit = {
    partialCredit: canAdoptPartial,
    partsOf(question, response) {
        const gaps = parseClozeGaps(question.prompt);
        // Without an answer model for every gap, "wrong" would only mean "not keyed yet".
        if (gaps.length === 0 || gaps.some((gap) => gap.alternatives.length === 0)) return null;
        const answers = parseClozeAnswers(response);
        const credits = clozeGapCredits(question, response);
        return gaps.map((gap, i) => ({
            id: String(gap.index),
            given: (answers[gap.index] ?? '').trim(),
            autoCredit: credits[i],
            doubtful: false,
        }));
    },
    pointsWith(question, response, choices) {
        return pointsWithGapCredits(
            question,
            response,
            Object.fromEntries(Object.entries(choices).map(([id, credit]) => [Number(id), credit]))
        );
    },
    withAdoptedPart(test, questionId, part, credit) {
        return withClozeGapCredits(test, questionId, JSON.stringify({ [part.id]: part.given }), {
            [Number(part.id)]: credit,
        });
    },
    matchesAdopted(_question, response, part) {
        return normaliseAnswer(parseClozeAnswers(response)[part.id] ?? '') === normaliseAnswer(part.given);
    },
};

function paradigmAnswers(response: string): Record<string, unknown> {
    try {
        const value: unknown = JSON.parse(response);
        return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
    } catch {
        return {};
    }
}

function paradigmGiven(response: string, key: string): string {
    const raw = paradigmAnswers(response)[key];
    return typeof raw === 'string' ? raw.trim() : '';
}

/** The question with one more accepted form for a table cell, or null when the cell already accepts it. */
function withAcceptedCell(question: TestQuestion, part: AnswerPart): TestQuestion | null {
    if (!part.given) return null;
    const [rowId, columnId] = part.id.split(':');
    const cell = question.paradigmRows?.find((row) => row.id === rowId)?.cells?.[columnId];
    if (!cell || cell.given !== undefined) return null;
    const accept = cell.accept ?? [];
    if (accept.some((a) => normaliseAnswer(a) === normaliseAnswer(part.given))) return null;
    return {
        ...question,
        paradigmRows: question.paradigmRows!.map((row) =>
            row.id === rowId
                ? { ...row, cells: { ...row.cells, [columnId]: { ...cell, accept: [...accept, part.given] } } }
                : row
        ),
    };
}

/** A table cell is right or not: a decision is learnt as one more accepted form, never as a partial. */
const paradigmUnit: AdoptionUnit = {
    partialCredit: () => false,
    partsOf(question, response) {
        const gaps = paradigmGaps(question);
        if (gaps.length === 0 || gaps.some((gap) => gap.accept.length === 0)) return null;
        const states = paradigmGapStates(question, response);
        return gaps.map((gap, i) => ({
            id: gap.key,
            given: paradigmGiven(response, gap.key),
            autoCredit: states[i] === 'right' ? 1 : 0,
            doubtful: states[i] === 'near-miss',
        }));
    },
    pointsWith(question, response, choices) {
        let scored = question;
        for (const part of paradigmUnit.partsOf(question, response) ?? []) {
            if ((choices[part.id] ?? 0) >= 1) scored = withAcceptedCell(scored, part) ?? scored;
        }
        return Math.round(autoScoreResponse(scored, response) * 100) / 100;
    },
    withAdoptedPart(test, questionId, part, credit) {
        const question = test.questions.find((q) => q.id === questionId);
        const next = question && credit >= 1 ? withAcceptedCell(question, part) : null;
        if (!next) return test;
        return {
            ...test,
            questions: test.questions.map((q) => (q.id === questionId ? next : q)),
            updatedAt: new Date().toISOString(),
        };
    },
    matchesAdopted(_question, response, part) {
        return normaliseAnswer(paradigmGiven(response, part.id)) === normaliseAnswer(part.given);
    },
};

const chunkPartId = (answerIndex: number, chunkIndex: number) => `${answerIndex}:${chunkIndex}`;

/**
 * The question with one more wording for a translation chunk, written as a flat `[[a|b|new]]` so it
 * combines with the other chunks' alternatives; null when the chunk already accepts it.
 */
function withAcceptedChunk(question: TestQuestion, part: AnswerPart): TestQuestion | null {
    if (!part.given || part.given.includes('|') || part.given.includes(']]')) return null;
    const [answerIndex, chunkIndex] = part.id.split(':').map(Number);
    const answers = question.expectedAnswers?.length
        ? question.expectedAnswers
        : question.expectedAnswer
          ? [question.expectedAnswer]
          : [];
    const chunks = keyWordChunks(answers[answerIndex] ?? '');
    const chunk = chunks[chunkIndex];
    if (chunk === undefined) return null;
    const wordings = chunkWordings(chunk);
    if (wordings.some((w) => normaliseAnswer(w) === normaliseAnswer(part.given))) return null;
    const next = `[[${[...wordings, part.given].join('|')}]]`;
    // A chunk at its cap of wordings cannot take another one.
    if (!chunkWordings(next).includes(part.given)) return null;
    const answer = chunks.map((c, i) => (i === chunkIndex ? next : c)).join(' // ');
    return {
        ...question,
        expectedAnswers: answers.map((a, i) => (i === answerIndex ? answer : a)),
        expectedAnswer: undefined,
    };
}

function translationGiven(question: TestQuestion, response: string, partId: string): string {
    const span = translationChunkSpans(question, response).find(
        (s) => chunkPartId(s.answerIndex, s.chunkIndex) === partId
    );
    return span?.given ?? '';
}

/**
 * A translation chunk is right or not. The student's words for a missing chunk are those between the
 * chunks found around it, so only chunks in a fixed order can be decided this way.
 */
const translationUnit: AdoptionUnit = {
    partialCredit: () => false,
    partsOf(question, response) {
        const spans = translationChunkSpans(question, response);
        if (spans.length === 0) return null;
        return spans.map((span) => ({
            id: chunkPartId(span.answerIndex, span.chunkIndex),
            given: span.given,
            autoCredit: span.found ? 1 : 0,
            doubtful: span.viaTolerance,
        }));
    },
    pointsWith(question, response, choices) {
        let scored = question;
        for (const part of translationUnit.partsOf(question, response) ?? []) {
            if ((choices[part.id] ?? 0) >= 1) scored = withAcceptedChunk(scored, part) ?? scored;
        }
        return Math.round(autoScoreResponse(scored, response) * 100) / 100;
    },
    withAdoptedPart(test, questionId, part, credit) {
        const question = test.questions.find((q) => q.id === questionId);
        const next = question && credit >= 1 ? withAcceptedChunk(question, part) : null;
        if (!next) return test;
        return {
            ...test,
            questions: test.questions.map((q) => (q.id === questionId ? next : q)),
            updatedAt: new Date().toISOString(),
        };
    },
    matchesAdopted(question, response, part) {
        return normaliseAnswer(translationGiven(question, response, part.id)) === normaliseAnswer(part.given);
    },
};

/** The per-part adoption of a question's type, or null when its answers are judged as a whole. */
export function adoptionUnitFor(question: TestQuestion): AdoptionUnit | null {
    if (isClozeAnswerKeyType(question)) return clozeUnit;
    if (question.type === 'paradigm-table') return paradigmUnit;
    if (question.type === 'translation' && question.chunksOrdered !== false) return translationUnit;
    return null;
}

/** Whether the queue lets a teacher decide this question part by part; a cloze only when it gives partial credit. */
export function canDecideParts(question: TestQuestion): boolean {
    if (!adoptionUnitFor(question)) return false;
    return isClozeAnswerKeyType(question) ? canAdoptPartial(question) : true;
}

/** The parts a teacher can decide: answered, and not already fully accepted by the auto-score. */
export function decidableParts(question: TestQuestion, response: string): AnswerPart[] {
    const parts = adoptionUnitFor(question)?.partsOf(question, response) ?? [];
    return parts.filter((part) => part.given !== '' && part.autoCredit < 1);
}

/** The next credit when a teacher clicks a part: none → half → full, or none ↔ full without partial credit. */
export function nextPartCredit(question: TestQuestion, current: number): number {
    const partial = adoptionUnitFor(question)?.partialCredit(question) ?? false;
    if (current >= 1) return 0;
    return partial && current < 0.5 ? 0.5 : 1;
}

export function pointsWithPartCredits(question: TestQuestion, response: string, choices: PartCreditChoices): number {
    return adoptionUnitFor(question)?.pointsWith(question, response, choices) ?? 0;
}

/** Learns every chosen part of one response; parts without a choice are left alone. */
export function withPartCredits(test: Test, questionId: string, response: string, choices: PartCreditChoices): Test {
    const question = test.questions.find((q) => q.id === questionId);
    const unit = question && adoptionUnitFor(question);
    if (!question || !unit) return test;
    const parts = unit.partsOf(question, response) ?? [];
    let next = test;
    for (const part of parts) {
        const credit = choices[part.id];
        if (credit === undefined || part.given === '') continue;
        next = unit.withAdoptedPart(next, questionId, part, Math.min(Math.max(credit, 0), 1));
    }
    return next;
}

/**
 * Gives other students' undecided answers the new auto-score when they gave one of the decided parts
 * the same answer as the source. An answer still doubtful after the key changed stays in the queue,
 * and an answer a teacher already decided is never touched.
 */
export function markPartAnswers(
    test: Test,
    question: TestQuestion,
    response: string,
    attempts: StudentTest[],
    excludeStudentTestId: string | undefined,
    partIds: string[]
): AdoptedAnswersResult {
    const unit = adoptionUnitFor(question);
    const parts = (unit?.partsOf(question, response) ?? []).filter(
        (part) => partIds.includes(part.id) && part.given !== ''
    );
    if (!unit || parts.length === 0) return { attempts: [], matched: 0 };
    return markMatchingAttempts(
        test,
        question,
        attempts,
        excludeStudentTestId,
        (given) =>
            parts.some((part) => unit.matchesAdopted(question, given.response, part)) &&
            autoGradeVerdict(question, given.response).confident,
        (given) => Math.round(autoScoreResponse(question, given.response) * 100) / 100
    );
}
