import type { StudentTest, Test, TestAnswer, TestQuestion } from '../types';
import { scoreStudentTest } from './studentTestScore';
import { addDropdownCorrectAnswer, addGapAlternative, parseClozeGaps, renderClozeSegments } from './clozeParse';
import {
    clozeGapCredits,
    effectiveGapWeights,
    clozeGapsOverLimit,
    gapAccepts,
    gapCorrectAnswers,
    recordedGapPartial,
    autoGradeVerdict,
    builderJoin,
    builderTargetText,
    builderUnitOf,
    scoreCloze,
    adoptProofMarks,
} from '../../supabase/functions/_shared/testScoring';
import { parseClozeAnswers, parsePlacedWords } from './answerResponseParsers';

/**
 * Types whose answer model can take another accepted answer. A dropdown gap holds its answer once the
 * prompt marks options with `=`/`~`; adoption upgrades a legacy `{{correct|wrong}}` gap to that form.
 */
const ADOPTABLE_TYPES: ReadonlySet<TestQuestion['type']> = new Set([
    'open',
    'short-answer',
    'key-word-transformation',
    'translation',
    'cloze',
    'cloze-bank',
    'cloze-dropdown',
    'proofread',
]);

/** A sentence builder with letter or syllable tiles: its answer is one word, so a variant spelling can join the key. */
export function isSpellingBuilder(question: TestQuestion): boolean {
    return question.type === 'sentence-builder' && builderUnitOf(question) !== 'word';
}

export function canAdoptAnswer(question: TestQuestion): boolean {
    return ADOPTABLE_TYPES.has(question.type) || isSpellingBuilder(question);
}

/** The word a letter or syllable builder answer spells, normalised for comparison. */
function spelledWord(question: TestQuestion, response: string): string {
    return normaliseAnswer(builderJoin(question, parsePlacedWords(response)));
}

/** Adds the word an answer spells to the accepted spellings (sentenceTargets). */
function withBuilderSpelling(test: Test, questionId: string, response: string): Test {
    const question = test.questions.find((q) => q.id === questionId);
    if (!question) return test;
    const word = builderJoin(question, parsePlacedWords(response)).trim();
    const targets = question.sentenceTargets ?? [];
    if (!word || targets.some((t) => normaliseAnswer(builderTargetText(question, t)) === normaliseAnswer(word)))
        return test;
    return {
        ...test,
        questions: test.questions.map((q) => (q.id === questionId ? { ...q, sentenceTargets: [...targets, word] } : q)),
        updatedAt: new Date().toISOString(),
    };
}

/** Typed-gap types accept several correct answers per gap (`{{cat|kitten}}`), unlike the dropdown. */
export function isClozeAnswerKeyType(question: TestQuestion): boolean {
    return question.type === 'cloze' || question.type === 'cloze-bank' || question.type === 'cloze-dropdown';
}

/**
 * "100% matching" still ignores case and runs of whitespace: a student who typed the accepted answer with
 * different capitalisation or spacing gave the same answer, not a different one.
 */
export function normaliseAnswer(value: string): string {
    return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function acceptedAnswersOf(question: TestQuestion): string[] {
    return question.expectedAnswers ?? (question.expectedAnswer ? [question.expectedAnswer] : []);
}

/** Adds `answer` to the question's accepted answers; returns the input test unchanged when it is already there. */
export function withAcceptedAnswer(test: Test, questionId: string, answer: string): Test {
    const text = answer.trim();
    const question = test.questions.find((q) => q.id === questionId);
    if (!text || !question) return test;
    const accepted = acceptedAnswersOf(question);
    if (accepted.some((existing) => normaliseAnswer(existing) === normaliseAnswer(text))) return test;
    // Full marks supersede an earlier partial grade for the same answer.
    const partials = (question.partialAnswers ?? []).filter((p) => normaliseAnswer(p.answer) !== normaliseAnswer(text));
    return {
        ...test,
        questions: test.questions.map((q) =>
            q.id === questionId
                ? {
                      ...q,
                      expectedAnswers: [...accepted, text],
                      partialAnswers: partials.length ? partials : undefined,
                  }
                : q
        ),
        updatedAt: new Date().toISOString(),
    };
}

/** A below-full grade can be remembered for every adoptable type; cloze marks it per gap, the others per whole answer. */
export function canAdoptPartial(question: TestQuestion): boolean {
    // The builder and proofreading scorers read no recorded partials, so those are only adopted as fully right.
    return (
        canAdoptAnswer(question) &&
        question.partialCredit !== false &&
        !isSpellingBuilder(question) &&
        question.type !== 'proofread'
    );
}

const EPSILON = 1e-6;

/** Gap weights scaled by the largest one, so huge authored values cannot overflow the sum to Infinity. */
function scaledGapWeights(question: TestQuestion, gapCount: number): number[] {
    const weights = effectiveGapWeights(question, gapCount);
    const peak = Math.max(...weights);
    return peak > 0 ? weights.map((w) => w / peak) : weights;
}

/**
 * Cloze equivalent of withPartialAnswer. The teacher graded the whole question, so the points the auto-score
 * did not already give are spread over the gaps it counted wrong (each filled-in, not yet recorded gap gets
 * the same share of its own worth). Awarding exactly the auto-score records those answers as plain wrong.
 */
export function withClozeGapPartials(test: Test, questionId: string, response: string, points: number): Test {
    const question = test.questions.find((q) => q.id === questionId);
    if (!question || !isClozeAnswerKeyType(question) || !canAdoptPartial(question)) return test;
    const gaps = parseClozeGaps(question.prompt);
    const answers = parseClozeAnswers(response);
    const credits = clozeGapCredits(question, response);
    const weights = scaledGapWeights(question, gaps.length);
    const totalWeight = weights.reduce((sum, w) => sum + w, 0);
    if (totalWeight <= 0) return test;
    const worth = (i: number) => (question.points * weights[i]) / totalWeight;
    // Gaps already recorded count as candidates too, so a revised mark replaces the earlier one.
    const candidates = gaps
        .map((gap, i) => ({ gap, i, given: (answers[gap.index] ?? '').trim() }))
        .filter(({ given, i }) => given !== '' && credits[i] < 1);
    const settled = candidates.reduce((sum, { i }) => sum + credits[i] * worth(i), 0);
    const needed = Math.min(points, question.points) - (scoreCloze(question, response) - settled);
    if (candidates.length === 0 || needed < -EPSILON) return test;

    const candidateWorth = candidates.reduce((sum, { i }) => sum + worth(i), 0);
    const credit =
        needed <= EPSILON || candidateWorth <= 0 ? 0 : Math.round(Math.min(1, needed / candidateWorth) * 1000) / 1000;
    const replaced = (question.gapPartials ?? []).filter(
        (p) =>
            !candidates.some(
                ({ gap, given }) => p.gap === gap.index && normaliseAnswer(p.answer) === normaliseAnswer(given)
            )
    );
    const next = [...replaced, ...candidates.map(({ gap, given }) => ({ gap: gap.index, answer: given, credit }))];
    if (JSON.stringify(next) === JSON.stringify(question.gapPartials ?? [])) return test;
    return {
        ...test,
        questions: test.questions.map((q) => (q.id === questionId ? { ...q, gapPartials: next } : q)),
        updatedAt: new Date().toISOString(),
    };
}

/** Records `answer` as worth `points` (below full marks); returns the input test unchanged when nothing changes. */
export function withPartialAnswer(test: Test, questionId: string, answer: string, points: number): Test {
    const text = answer.trim();
    const question = test.questions.find((q) => q.id === questionId);
    if (!text || !question || !canAdoptPartial(question) || isClozeAnswerKeyType(question)) return test;
    const key = normaliseAnswer(text);
    if (acceptedAnswersOf(question).some((existing) => normaliseAnswer(existing) === key)) return test;
    const earned = Math.min(Math.max(points, 0), question.points);
    const partials = question.partialAnswers ?? [];
    const current = partials.find((p) => normaliseAnswer(p.answer) === key);
    if (current?.points === earned) return test;
    const next = [...partials.filter((p) => p !== current), { answer: text, points: earned }];
    return {
        ...test,
        questions: test.questions.map((q) => (q.id === questionId ? { ...q, partialAnswers: next } : q)),
        updatedAt: new Date().toISOString(),
    };
}

/**
 * Cloze equivalent of withAcceptedAnswer: each gap the student answered gains that answer as one more
 * accepted answer — a dropdown gap gets it as another `=option`, a typed gap as another `|alternative`.
 */
export function withClozeAlternatives(test: Test, questionId: string, response: string): Test {
    const question = test.questions.find((q) => q.id === questionId);
    if (!question) return test;
    const dropdown = question.type === 'cloze-dropdown';
    const answers = parseClozeAnswers(response);
    let prompt = question.prompt;
    for (const segment of renderClozeSegments(question.prompt)) {
        if (segment.type !== 'gap') continue;
        const given = (answers[segment.gap.index] ?? '').trim();
        if (!given) continue;
        const accepted = gapCorrectAnswers(segment.gap, dropdown).some(
            (alt) => normaliseAnswer(alt) === normaliseAnswer(given)
        );
        if (accepted) continue;
        prompt = dropdown
            ? addDropdownCorrectAnswer(prompt, segment.gap.index, given)
            : addGapAlternative(prompt, segment.gap.index, given);
    }
    if (prompt === question.prompt) return test;
    return {
        ...test,
        questions: test.questions.map((q) => (q.id === questionId ? { ...q, prompt } : q)),
        updatedAt: new Date().toISOString(),
    };
}

/** Adopts a response into the answer model appropriate to the question's type. */
export function withAdoptedAnswer(test: Test, questionId: string, response: string): Test {
    const question = test.questions.find((q) => q.id === questionId);
    if (!question) return test;
    if (isSpellingBuilder(question)) return withBuilderSpelling(test, questionId, response);
    if (question.type === 'proofread') {
        const proofPassage = adoptProofMarks(question, response);
        if (proofPassage === question.proofPassage) return test;
        return {
            ...test,
            questions: test.questions.map((q) => (q.id === questionId ? { ...q, proofPassage } : q)),
            updatedAt: new Date().toISOString(),
        };
    }
    return isClozeAnswerKeyType(question)
        ? withClozeAlternatives(test, questionId, response)
        : withAcceptedAnswer(test, questionId, response);
}

export interface AdoptedAnswersResult {
    /** Attempts that gained a decided answer, ready to save. */
    attempts: StudentTest[];
    matched: number;
}

/**
 * Marks other students' matching answers for this question as correct. Only the latest answer per attempt
 * is considered, answers a teacher already decided are left alone, and `excludeStudentTestId` skips the
 * submission the answer was adopted from (that one is saved with its feedback separately).
 */
export function markMatchingAttempts(
    test: Test,
    question: TestQuestion,
    attempts: StudentTest[],
    excludeStudentTestId: string | undefined,
    matches: (answer: TestAnswer) => boolean,
    points: number | ((answer: TestAnswer) => number) = question.points
): AdoptedAnswersResult {
    if (question.points <= 0) return { attempts: [], matched: 0 };
    const updated: StudentTest[] = [];
    for (const attempt of attempts) {
        if (attempt.id === excludeStudentTestId) continue;
        const lastIndex = attempt.answers.reduce((found, a, i) => (a.questionId === question.id ? i : found), -1);
        if (lastIndex < 0) continue;
        const given = attempt.answers[lastIndex];
        if (given.pointsEarned !== undefined || !matches(given)) continue;

        const pointsFor = typeof points === 'function' ? points(given) : points;
        const answers = attempt.answers.map((a, i) => (i === lastIndex ? { ...a, pointsEarned: pointsFor } : a));
        updated.push({
            ...attempt,
            answers,
            rawTotalPoints: scoreStudentTest(test, { ...attempt, rawTotalPoints: undefined, answers }).rawPoints,
            status: attempt.status === 'submitted' ? 'graded' : attempt.status,
            gradedAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
        });
    }
    return { attempts: updated, matched: updated.length };
}

/** Marks 100%-matching whole-text answers (short answer, key word, open) as correct. */
export function markMatchingAnswersCorrect(
    test: Test,
    questionId: string,
    answer: string,
    attempts: StudentTest[],
    excludeStudentTestId?: string,
    points?: number
): AdoptedAnswersResult {
    const question = test.questions.find((q) => q.id === questionId);
    const target = normaliseAnswer(answer);
    if (!question || !target) return { attempts: [], matched: 0 };
    return markMatchingAttempts(
        test,
        question,
        attempts,
        excludeStudentTestId,
        (given) => normaliseAnswer(given.response) === target,
        points
    );
}

/**
 * Marks cloze answers whose gaps all match the adopted gaps — each gap compared on its own against the
 * updated answer model, so an answer that was already accepted for that gap also counts.
 */
export function markClozeAnswersCorrect(
    test: Test,
    questionId: string,
    response: string,
    attempts: StudentTest[],
    excludeStudentTestId?: string
): AdoptedAnswersResult {
    const question = test.questions.find((q) => q.id === questionId);
    if (!question) return { attempts: [], matched: 0 };
    const dropdown = question.type === 'cloze-dropdown';
    const gaps = parseClozeGaps(question.prompt);
    // The whole question has to match, not just the gaps the adopted answer happened to fill: a blank
    // source gap would otherwise let a wrong answer elsewhere earn full marks.
    const adopted = Object.values(parseClozeAnswers(response)).some((text) => text.trim() !== '');
    if (gaps.length === 0 || !adopted) return { attempts: [], matched: 0 };
    return markMatchingAttempts(test, question, attempts, excludeStudentTestId, (given) => {
        const typed = parseClozeAnswers(given.response);
        const over = clozeGapsOverLimit(question, given.response);
        return gaps.every((gap, i) => !over[i] && gapAccepts(gap, typed[String(gap.index)] ?? '', dropdown));
    });
}

/** After a cloze partial grade: attempts that gave one of the newly recorded gap answers take the new auto-score. */
function markClozePartialAnswers(
    test: Test,
    question: TestQuestion,
    response: string,
    attempts: StudentTest[],
    excludeStudentTestId: string | undefined
): AdoptedAnswersResult {
    const source = parseClozeAnswers(response);
    const recorded = parseClozeGaps(question.prompt).filter((gap) =>
        recordedGapPartial(question, gap.index, source[gap.index] ?? '')
    );
    return markClozeGapAnswers(
        test,
        question,
        response,
        attempts,
        excludeStudentTestId,
        recorded.map((g) => g.index)
    );
}

/** Gives other students' undecided answers the new auto-score when they filled one of the given gaps like the source did. */
export function markClozeGapAnswers(
    test: Test,
    question: TestQuestion,
    response: string,
    attempts: StudentTest[],
    excludeStudentTestId: string | undefined,
    gapIndexes: number[]
): AdoptedAnswersResult {
    const source = parseClozeAnswers(response);
    const recorded = gapIndexes.filter((index) => (source[index] ?? '').trim() !== '');
    if (recorded.length === 0) return { attempts: [], matched: 0 };
    return markMatchingAttempts(
        test,
        question,
        attempts,
        excludeStudentTestId,
        (given) => {
            const typed = parseClozeAnswers(given.response);
            // An answer with a gap still needing a human look (near miss) stays in the queue.
            return (
                recorded.some(
                    (index) => normaliseAnswer(typed[index] ?? '') === normaliseAnswer(source[index] ?? '')
                ) && autoGradeVerdict(question, given.response).confident
            );
        },
        (given) => Math.round(scoreCloze(question, given.response) * 100) / 100
    );
}

/** Adopts a response's marks for other students using the comparison that fits the question type. */
export function markAdoptedAnswersCorrect(
    test: Test,
    questionId: string,
    response: string,
    attempts: StudentTest[],
    excludeStudentTestId?: string,
    points?: number
): AdoptedAnswersResult {
    const question = test.questions.find((q) => q.id === questionId);
    if (!question) return { attempts: [], matched: 0 };
    if (isSpellingBuilder(question)) {
        const word = spelledWord(question, response);
        if (!word) return { attempts: [], matched: 0 };
        // Tiles placed online and a word written on paper spell the same word in different responses.
        return markMatchingAttempts(
            test,
            question,
            attempts,
            excludeStudentTestId,
            (given) => spelledWord(question, given.response) === word,
            points
        );
    }
    if (isClozeAnswerKeyType(question) && points !== undefined && points < question.points) {
        return markClozePartialAnswers(test, question, response, attempts, excludeStudentTestId);
    }
    return isClozeAnswerKeyType(question)
        ? markClozeAnswersCorrect(test, questionId, response, attempts, excludeStudentTestId)
        : markMatchingAnswersCorrect(test, questionId, response, attempts, excludeStudentTestId, points);
}

/** Adopts a graded answer into the key: full marks as an accepted answer, anything lower as a recorded partial. */
export function withAdoptedMarks(test: Test, questionId: string, response: string, points: number): Test {
    const question = test.questions.find((q) => q.id === questionId);
    if (!question) return test;
    if (points >= question.points) return withAdoptedAnswer(test, questionId, response);
    if (isSpellingBuilder(question)) return test;
    return isClozeAnswerKeyType(question)
        ? withClozeGapPartials(test, questionId, response, points)
        : withPartialAnswer(test, questionId, response, points);
}

/** Teacher-chosen credit (0–1) per gap index, for gaps the auto-score did not fully accept. */
export type GapCreditChoices = Record<number, number>;

/** What the whole question is worth once the chosen gap credits replace what the auto-score gave those gaps. */
export function pointsWithGapCredits(question: TestQuestion, response: string, choices: GapCreditChoices): number {
    const gaps = parseClozeGaps(question.prompt);
    const credits = clozeGapCredits(question, response);
    const weights = scaledGapWeights(question, gaps.length);
    const totalWeight = weights.reduce((sum, w) => sum + w, 0);
    let points = scoreCloze(question, response);
    if (totalWeight > 0) {
        gaps.forEach((gap, i) => {
            const chosen = choices[gap.index];
            if (chosen !== undefined) points += (chosen - credits[i]) * ((question.points * weights[i]) / totalWeight);
        });
    }
    return Math.round(Math.min(Math.max(points, 0), question.points) * 100) / 100;
}

/**
 * Stores the teacher's per-gap verdicts: full credit adds the typed answer to that gap's accepted answers,
 * anything less is recorded as a partial (0 = plainly wrong). Gaps without a choice are left alone.
 */
export function withClozeGapCredits(test: Test, questionId: string, response: string, choices: GapCreditChoices): Test {
    const question = test.questions.find((q) => q.id === questionId);
    if (!question || !isClozeAnswerKeyType(question)) return test;
    const dropdown = question.type === 'cloze-dropdown';
    const answers = parseClozeAnswers(response);
    const gaps = parseClozeGaps(question.prompt);
    let prompt = question.prompt;
    let partials = [...(question.gapPartials ?? [])];
    for (const [key, credit] of Object.entries(choices)) {
        const index = Number(key);
        const given = (answers[index] ?? '').trim();
        const gap = gaps.find((g) => g.index === index);
        if (!given || !gap) continue;
        partials = partials.filter((p) => !(p.gap === index && normaliseAnswer(p.answer) === normaliseAnswer(given)));
        if (credit >= 1) {
            const accepted = gapCorrectAnswers(gap, dropdown).some(
                (alt) => normaliseAnswer(alt) === normaliseAnswer(given)
            );
            if (!accepted) {
                prompt = dropdown
                    ? addDropdownCorrectAnswer(prompt, index, given)
                    : addGapAlternative(prompt, index, given);
            }
        } else if (canAdoptPartial(question)) {
            partials.push({ gap: index, answer: given, credit: Math.min(Math.max(credit, 0), 1) });
        }
    }
    const before = JSON.stringify(question.gapPartials ?? []);
    if (prompt === question.prompt && JSON.stringify(partials) === before) return test;
    return {
        ...test,
        questions: test.questions.map((q) =>
            q.id === questionId ? { ...q, prompt, gapPartials: partials.length ? partials : undefined } : q
        ),
        updatedAt: new Date().toISOString(),
    };
}
