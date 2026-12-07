import type {
    Test,
    StudentTest,
    Rubric,
    StudentRubric,
    FlashcardDeck,
    FlashcardAssignment,
    FlashcardReview,
    CefrLevel,
} from '../types';
import { GRAMMAR_CATEGORIES } from '../data/grammarStandards';
import { criterionMaxPoints, criterionPercentage } from './gradeCalc';
import { autoScoreResponse } from './testCalc';
import { getLinkedGrammarIds, getQuestionGrammarIds } from './grammarLinks';
import { isMastered } from './flashcardScheduler';
import { addPartSource, evidenceCount, questionGrammarEvidence, type PartSource } from './partEvidence';
import { State } from 'ts-fsrs';

export interface MasteryTestEvidence {
    /** Tagged parts count as a share of a question, so this can be fractional; rounded to one decimal. */
    attempts: number;
    correctAttempts: number;
    accuracyPct: number;
    /** The tagged parts (a paradigm column, a translation chunk, a marking point) behind this evidence. */
    partSources?: PartSource[];
}

export interface MasteryFlashcardEvidence {
    cardCount: number;
    newCount: number;
    learningCount: number;
    reviewCount: number;
    masteredCount: number;
    dueCount: number;
}

export interface MasteryWritingEvidence {
    /** Number of graded StudentRubric entries observed for a criterion tagged with this grammar item. */
    instances: number;
    avgPct: number;
}

export interface GrammarItemMastery {
    itemId: string;
    level: CefrLevel;
    labelEn: string;
    labelNl: string;
    categoryId: string;
    categoryLabelEn: string;
    categoryLabelNl: string;
    test: MasteryTestEvidence | null;
    flashcards: MasteryFlashcardEvidence | null;
    writing: MasteryWritingEvidence | null;
}

export interface MasteryProfileDeps {
    tests: Test[];
    studentTests: StudentTest[];
    rubrics: Rubric[];
    studentRubrics: StudentRubric[];
    flashcardDecks: FlashcardDeck[];
    flashcardAssignments: FlashcardAssignment[];
    flashcardReviews: FlashcardReview[];
}

function testEvidenceByItem(
    studentId: string,
    tests: Test[],
    studentTests: StudentTest[]
): Map<string, MasteryTestEvidence> {
    const result = new Map<string, { attempts: number; correct: number; partSources: PartSource[] }>();
    const testsById = new Map(tests.map((t) => [t.id, t]));

    for (const st of studentTests) {
        if (st.studentId !== studentId) continue;
        if (st.status === 'in_progress') continue;
        const test = testsById.get(st.testId);
        if (!test) continue;
        for (const question of test.questions) {
            if (getQuestionGrammarIds(question).length === 0) continue;
            const answer = st.answers.find((a) => a.questionId === question.id);
            if (!answer) continue;
            const earned = answer.pointsEarned ?? autoScoreResponse(question, answer.response);
            for (const contribution of questionGrammarEvidence(question, answer, earned, { resolveIds: false })) {
                const entry = result.get(contribution.itemId) ?? { attempts: 0, correct: 0, partSources: [] };
                entry.attempts += contribution.attempts;
                entry.correct += contribution.correct;
                addPartSource(entry.partSources, contribution.source);
                result.set(contribution.itemId, entry);
            }
        }
    }

    const out = new Map<string, MasteryTestEvidence>();
    for (const [itemId, { attempts, correct, partSources }] of result) {
        out.set(itemId, {
            attempts: evidenceCount(attempts),
            correctAttempts: evidenceCount(correct),
            /* v8 ignore next -- attempts is always > 0: entries are only created when incremented */
            accuracyPct: attempts > 0 ? (correct / attempts) * 100 : 0,
            ...(partSources.length > 0 ? { partSources } : {}),
        });
    }
    return out;
}

function flashcardEvidenceByItem(
    studentId: string,
    decks: FlashcardDeck[],
    assignments: FlashcardAssignment[],
    reviews: FlashcardReview[]
): Map<string, MasteryFlashcardEvidence> {
    const assignedDeckIds = new Set(assignments.filter((a) => a.studentId === studentId).map((a) => a.deckId));
    const reviewByDeckId = new Map(reviews.filter((r) => r.studentId === studentId).map((r) => [r.deckId, r]));

    const out = new Map<string, MasteryFlashcardEvidence>();
    for (const deck of decks) {
        if (!assignedDeckIds.has(deck.id)) continue;
        const review = reviewByDeckId.get(deck.id);
        for (const card of deck.cards) {
            const state = review?.cardStates[card.id];
            for (const grammarItemId of getLinkedGrammarIds(card)) {
                const entry = out.get(grammarItemId) ?? {
                    cardCount: 0,
                    newCount: 0,
                    learningCount: 0,
                    reviewCount: 0,
                    masteredCount: 0,
                    dueCount: 0,
                };
                entry.cardCount += 1;
                if (!state) {
                    entry.newCount += 1;
                } else {
                    if (new Date(state.due).getTime() <= Date.now()) entry.dueCount += 1;
                    if (isMastered(state)) entry.masteredCount += 1;
                    else if (state.state === State.Review) entry.reviewCount += 1;
                    else if (state.state === State.New) entry.newCount += 1;
                    else entry.learningCount += 1;
                }
                out.set(grammarItemId, entry);
            }
        }
    }
    return out;
}

function writingEvidenceByItem(
    studentId: string,
    rubrics: Rubric[],
    studentRubrics: StudentRubric[]
): Map<string, MasteryWritingEvidence> {
    const sums = new Map<string, { total: number; count: number }>();
    const studentRubricsByRubricId = new Map<string, StudentRubric[]>();
    for (const sr of studentRubrics) {
        if (sr.studentId !== studentId || sr.isPeerReview || !sr.gradedAt) continue;
        const list = studentRubricsByRubricId.get(sr.rubricId) ?? [];
        list.push(sr);
        studentRubricsByRubricId.set(sr.rubricId, list);
    }

    for (const rubric of rubrics) {
        const srs = studentRubricsByRubricId.get(rubric.id);
        if (!srs || srs.length === 0) continue;
        for (const criterion of rubric.criteria) {
            const grammarLinks = (criterion.frameworkDescriptors ?? []).filter((d) => d.framework === 'grammar');
            if (grammarLinks.length === 0) continue;
            if (criterionMaxPoints(criterion) === 0) continue;
            for (const sr of srs) {
                const entry = sr.entries.find((e) => e.criterionId === criterion.id);
                if (!entry) continue;
                const pct = criterionPercentage(entry, criterion);
                for (const link of grammarLinks) {
                    const s = sums.get(link.descriptorId) ?? { total: 0, count: 0 };
                    s.total += pct;
                    s.count += 1;
                    sums.set(link.descriptorId, s);
                }
            }
        }
    }

    const out = new Map<string, MasteryWritingEvidence>();
    for (const [itemId, { total, count }] of sums) {
        /* v8 ignore next -- count is always >= 1: entries are only created when incremented */
        out.set(itemId, { instances: count, avgPct: count > 0 ? total / count : 0 });
    }
    return out;
}

/**
 * Merges test accuracy, flashcard FSRS state, and rubric grammar-descriptor evidence into one
 * row per grammar item — "what does this student actually know" across every domain that tags
 * `GrammarItem.id`. Re-running grammar detection over stored essay/document text is deliberately
 * out of scope here (a fourth, heavier evidence stream) — see the wiki Phase 24.3 note.
 */
export function getStudentMasteryProfile(studentId: string, deps: MasteryProfileDeps): GrammarItemMastery[] {
    const testEvidence = testEvidenceByItem(studentId, deps.tests, deps.studentTests);
    const flashcardEvidence = flashcardEvidenceByItem(
        studentId,
        deps.flashcardDecks,
        deps.flashcardAssignments,
        deps.flashcardReviews
    );
    const writingEvidence = writingEvidenceByItem(studentId, deps.rubrics, deps.studentRubrics);

    const rows: GrammarItemMastery[] = [];
    for (const category of GRAMMAR_CATEGORIES) {
        for (const item of category.items) {
            rows.push({
                itemId: item.id,
                level: item.level,
                labelEn: item.labelEn,
                labelNl: item.labelNl,
                categoryId: category.id,
                categoryLabelEn: category.labelEn,
                categoryLabelNl: category.labelNl,
                test: testEvidence.get(item.id) ?? null,
                flashcards: flashcardEvidence.get(item.id) ?? null,
                writing: writingEvidence.get(item.id) ?? null,
            });
        }
    }
    return rows;
}

/** Rows where at least one evidence stream has data — the useful subset for a summary table. */
export function withEvidenceOnly(rows: GrammarItemMastery[]): GrammarItemMastery[] {
    return rows.filter((r) => r.test || r.flashcards || r.writing);
}

/** Per-item 0–100 score: the mean of whichever evidence streams are present for that item. */
export function grammarItemScore(row: GrammarItemMastery): number | null {
    const scores: number[] = [];
    if (row.test) scores.push(row.test.accuracyPct);
    if (row.flashcards && row.flashcards.cardCount > 0) {
        scores.push((row.flashcards.masteredCount / row.flashcards.cardCount) * 100);
    }
    if (row.writing) scores.push(row.writing.avgPct);
    if (scores.length === 0) return null;
    return scores.reduce((a, b) => a + b, 0) / scores.length;
}

/**
 * Blended 0–100 grammar mastery score for a class-overview dashboard: the mean of each
 * evidence-bearing item's own blended score (test accuracy, flashcard mastered-ratio, writing
 * rubric %), averaged across whichever streams that item has. Returns null when the student has
 * no grammar evidence at all, so callers can render "no data yet" instead of a misleading 0.
 */
export function getStudentGrammarMasteryScore(studentId: string, deps: MasteryProfileDeps): number | null {
    const rows = withEvidenceOnly(getStudentMasteryProfile(studentId, deps));
    const scores = rows.map(grammarItemScore).filter((s): s is number => s !== null);
    if (scores.length === 0) return null;
    return scores.reduce((a, b) => a + b, 0) / scores.length;
}
