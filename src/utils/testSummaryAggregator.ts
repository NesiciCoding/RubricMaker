import type {
    StudentTest,
    Test,
    TestAnswer,
    TestQuestion,
    TestQuestionBreakdown,
    TestSkillBreakdown,
    TestStrengthBucket,
    TestStrongWeakSummary,
} from '../types';
import { autoScoreResponse, calcStudentTestRawPoints, calcTestMaxPoints } from './testCalc';
import { sureWrongShare } from './confidenceInsight';
import { undeliveredQuestionIds } from './variantDelivery';
import {
    clozeGapCorrectness,
    compositePartCorrectness,
    gapCorrectAnswers,
    isScoredType,
    markingPointsMarks,
    dictoglossText,
    imageLabelZoneCorrect,
    numberLineMarks,
    rateSampleMarks,
    gjtItemMarks,
    scorableGjtItems,
    matrixRowCorrectness,
    usableMarkingPoints,
} from '@shared/testScoring';
import { parseClozeGaps } from './clozeParse';
import { clamp } from './clamp';
import { paradigmRates } from './paradigmTable';

/** Same thresholds as gradeColor() in periodReportExport.ts — keep these in sync. */
export function bucketForAccuracy(accuracyPct: number): TestStrengthBucket {
    if (accuracyPct >= 75) return 'strong';
    if (accuracyPct >= 55) return 'developing';
    return 'weak';
}

function scoreAnswer(question: TestQuestion, answer: TestAnswer): number {
    if (answer.pointsEarned !== undefined) return clamp(answer.pointsEarned, 0, question.points);
    return autoScoreResponse(question, answer.response);
}

function relevantStudentTests(studentId: string | null, studentTests: StudentTest[], test: Test): StudentTest[] {
    const sameTest = studentTests.filter((st) => st.testId === test.id && !st.absent);
    return studentId === null ? sameTest : sameTest.filter((st) => st.studentId === studentId);
}

/**
 * The question set to score against. Normally a test's own authored questions, but a generator-engine
 * placement run (roadmap 27.1) pulls questions live from the bank per student and never stores them on
 * the test — `test.questions` is empty, and each asked item lives only on the submission's
 * `askedQuestionSnapshots`. In that case, fall back to the union of every asked snapshot across the
 * relevant submissions so per-question/skill breakdowns and the summary export aren't blank.
 */
export function effectiveTestQuestions(
    studentId: string | null,
    studentTests: StudentTest[],
    test: Test
): TestQuestion[] {
    if (test.questions.length > 0) return test.questions;
    const byId = new Map<string, TestQuestion>();
    for (const st of relevantStudentTests(studentId, studentTests, test)) {
        for (const q of st.askedQuestionSnapshots ?? []) {
            if (!byId.has(q.id)) byId.set(q.id, q);
        }
    }
    return [...byId.values()];
}

/** A student's latest answer per question, leaving out the sibling of a variant family they were not given. */
function latestAnswerByQuestion(studentTest: StudentTest, test: Test): Map<string, TestAnswer> {
    const undelivered = undeliveredQuestionIds(test, studentTest.studentId, studentTest.deliveredVariantIds);
    const byQuestion = new Map<string, TestAnswer>();
    for (const answer of studentTest.answers) {
        if (undelivered.has(answer.questionId)) continue;
        byQuestion.set(answer.questionId, answer);
    }
    return byQuestion;
}

function accuracyFromSamples(samples: number[]): number {
    if (samples.length === 0) return 0;
    const mean = samples.reduce((sum, s) => sum + s, 0) / samples.length;
    return clamp(mean * 100, 0, 100);
}

export function calcQuestionBreakdowns(
    studentId: string | null,
    studentTests: StudentTest[],
    test: Test
): TestQuestionBreakdown[] {
    const relevant = relevantStudentTests(studentId, studentTests, test);
    const answersByStudent = relevant.map((st) => latestAnswerByQuestion(st, test));

    return effectiveTestQuestions(studentId, studentTests, test).map((question) => {
        const samples: number[] = [];
        for (const byQuestion of answersByStudent) {
            const answer = byQuestion.get(question.id);
            if (!answer) continue;
            const earned = scoreAnswer(question, answer);
            samples.push(question.points > 0 ? earned / question.points : 0);
        }
        const accuracyPct = accuracyFromSamples(samples);
        return {
            questionId: question.id,
            accuracyPct,
            bucket: bucketForAccuracy(accuracyPct),
            sampleSize: samples.length,
        };
    });
}

export interface SkillGroup {
    groupId: string;
    label: string;
    questionIds: string[];
}

/** Questions grouped by each linked standard, CEFR descriptor and framework descriptor; unlinked questions are left out. */
export function skillGroupsForTest(questions: TestQuestion[]): SkillGroup[] {
    const groups = new Map<string, SkillGroup>();

    for (const question of questions) {
        const standards = question.linkedStandards ?? [];
        const descriptors = question.linkedCefrDescriptors ?? [];
        const frameworkDescriptors = question.frameworkDescriptors ?? [];

        if (standards.length === 0 && descriptors.length === 0 && frameworkDescriptors.length === 0) continue;

        for (const standard of standards) {
            const group = groups.get(standard.guid) ?? {
                groupId: standard.guid,
                label: standard.statementNotation ?? standard.description,
                questionIds: [],
            };
            group.questionIds.push(question.id);
            groups.set(standard.guid, group);
        }

        for (const descriptor of descriptors) {
            const group = groups.get(descriptor.descriptorId) ?? {
                groupId: descriptor.descriptorId,
                label: descriptor.descriptionEn,
                questionIds: [],
            };
            group.questionIds.push(question.id);
            groups.set(descriptor.descriptorId, group);
        }

        // Grammar items and other framework descriptors (IB, Bloom's, SLO) are keyed per framework so
        // the same descriptorId can't merge two different frameworks' groups.
        for (const descriptor of frameworkDescriptors) {
            const groupId = `framework:${descriptor.framework}:${descriptor.descriptorId}`;
            const group = groups.get(groupId) ?? {
                groupId,
                label: descriptor.descriptionEn,
                questionIds: [],
            };
            group.questionIds.push(question.id);
            groups.set(groupId, group);
        }
    }

    return Array.from(groups.values());
}

export function calcSkillBreakdowns(
    studentId: string | null,
    studentTests: StudentTest[],
    test: Test
): TestSkillBreakdown[] {
    const relevant = relevantStudentTests(studentId, studentTests, test);
    const answersByStudent = relevant.map((st) => latestAnswerByQuestion(st, test));
    const questions = effectiveTestQuestions(studentId, studentTests, test);
    const questionsById = new Map(questions.map((q) => [q.id, q]));

    return skillGroupsForTest(questions).map((group) => {
        const samples: number[] = [];
        for (const questionId of group.questionIds) {
            const question = questionsById.get(questionId);
            // group.questionIds are collected from the same test.questions, so a missing question is unreachable.
            /* v8 ignore next 1 */
            if (!question) continue;
            for (const byQuestion of answersByStudent) {
                const answer = byQuestion.get(questionId);
                if (!answer) continue;
                const earned = scoreAnswer(question, answer);
                samples.push(question.points > 0 ? earned / question.points : 0);
            }
        }
        const accuracyPct = accuracyFromSamples(samples);
        return {
            groupId: group.groupId,
            label: group.label,
            questionIds: group.questionIds,
            accuracyPct,
            bucket: bucketForAccuracy(accuracyPct),
            sampleSize: samples.length,
        };
    });
}

/**
 * Strong/weak-point summary for a test. studentId === null aggregates across
 * every StudentTest for the test (cohort mode); otherwise it is scoped to
 * that student's own submission(s). Questions with no linkedStandards,
 * linkedCefrDescriptors or frameworkDescriptors are excluded from the per-skill
 * rollup entirely — they remain visible in the per-question breakdown.
 */
export function calcTestStrongWeakSummary(
    studentId: string | null,
    studentTests: StudentTest[],
    test: Test
): TestStrongWeakSummary {
    return {
        studentId,
        questions: calcQuestionBreakdowns(studentId, studentTests, test),
        skills: calcSkillBreakdowns(studentId, studentTests, test),
    };
}

/**
 * Combines per-test summaries (e.g. every test a student took in a report
 * period) into one. Questions are concatenated as-is; skills are merged by
 * groupId with sample-size-weighted accuracy, since the same standard/CEFR
 * descriptor can be linked across multiple tests.
 */
export function mergeTestStrongWeakSummaries(summaries: TestStrongWeakSummary[]): TestStrongWeakSummary {
    if (summaries.length === 0) return { studentId: null, questions: [], skills: [] };

    const questions = summaries.flatMap((s) => s.questions);

    const skillGroups = new Map<
        string,
        { label: string; questionIds: string[]; samples: number; weightedSum: number }
    >();
    for (const summary of summaries) {
        for (const skill of summary.skills) {
            const group = skillGroups.get(skill.groupId) ?? {
                label: skill.label,
                questionIds: [],
                samples: 0,
                weightedSum: 0,
            };
            group.questionIds.push(...skill.questionIds);
            group.samples += skill.sampleSize;
            group.weightedSum += skill.accuracyPct * skill.sampleSize;
            skillGroups.set(skill.groupId, group);
        }
    }

    const skills: TestSkillBreakdown[] = Array.from(skillGroups.entries()).map(([groupId, group]) => {
        const accuracyPct = group.samples > 0 ? group.weightedSum / group.samples : 0;
        return {
            groupId,
            label: group.label,
            questionIds: group.questionIds,
            accuracyPct,
            bucket: bucketForAccuracy(accuracyPct),
            sampleSize: group.samples,
        };
    });

    return { studentId: summaries[0].studentId, questions, skills };
}

interface QuestionDistractor {
    optionId: string;
    text: string;
    count: number;
    isCorrect: boolean;
}

export interface QuestionItemAnalysis {
    questionId: string;
    sampleSize: number;
    /** Difficulty index (classical p-value): mean fraction of points earned on this item, 0..1. null when unanswered. */
    pValue: number | null;
    /** Upper-27%/lower-27% accuracy gap on this question (-1 to 1); null when the class is too small to split reliably. */
    discrimination: number | null;
    /** The most commonly chosen wrong option, for multiple-choice/multiple-response questions with options. */
    topDistractor: QuestionDistractor | null;
    /** Share of answering students who got each row (matrix) or gap (cloze types) right, or made each marking point; null for other question types. */
    partAccuracy: QuestionPartAccuracy[] | null;
    /** Paradigm tables: share of gap answers right per column (form) and per row (word), so a weak form or word stands out. */
    paradigmAccuracy?: { columns: QuestionPartAccuracy[]; rows: QuestionPartAccuracy[] };
    /** On a test with certainty ratings: answers given as sure but scored wrong, the re-teaching priority. */
    sureWrong?: { sureWrong: number; rated: number };
    /** Two-part questions: how many answers got each combination of part A and part B right. */
    twoPartTable?: TwoPartTable;
}

/** A×B contingency counts. `aOnly` (claim right, reason wrong) is the guessing signal. */
interface TwoPartTable {
    both: number;
    aOnly: number;
    bOnly: number;
    neither: number;
}

function twoPartTableOf(question: Test['questions'][number], responses: string[]): TwoPartTable {
    const table: TwoPartTable = { both: 0, aOnly: 0, bOnly: 0, neither: 0 };
    for (const response of responses) {
        const { a, b } = compositePartCorrectness(question, response);
        if (a && b) table.both++;
        else if (a) table.aOnly++;
        else if (b) table.bOnly++;
        else table.neither++;
    }
    return table;
}

interface QuestionPartAccuracy {
    label: string;
    accuracy: number;
}

function partCorrectness(question: Test['questions'][number], response: string): boolean[] | null {
    if (question.type === 'matrix') return matrixRowCorrectness(question, response);
    if (question.type === 'cloze' || question.type === 'cloze-dropdown' || question.type === 'cloze-bank') {
        return clozeGapCorrectness(question, response);
    }
    if (question.type === 'marking-points' || question.type === 'dictogloss') {
        // How often each idea comes up across a class: the point nobody makes stands out.
        if (usableMarkingPoints(question).length === 0) return null;
        const text = question.type === 'dictogloss' ? dictoglossText(response) : response;
        return markingPointsMarks(question, text).matches.map((match) => match.found);
    }
    if (question.type === 'rate-sample') {
        // A criterion counts as right when the class level is within tolerance; the one most misjudged stands out.
        const marks = rateSampleMarks(question, response);
        return marks.length > 0 ? marks.map((mark) => mark.credit >= 1) : null;
    }
    if (question.type === 'grammaticality-judgement') {
        // An item counts as right only when it is judged right and, with a rewrite step, rewritten right.
        const marks = gjtItemMarks(question, response);
        return marks.length > 0 ? marks.map((mark) => mark.judged && mark.corrected !== false) : null;
    }
    if (question.type === 'number-line') {
        // A marker counts as right when it earns full credit; the one the class misplaces stands out.
        const marks = numberLineMarks(question, response);
        return marks.length > 0 ? marks.map((mark) => mark.credit >= 1) : null;
    }
    if (question.type === 'image-label') {
        // The zone the class gets wrong most is the one to teach again.
        const zones = question.imageLabelZones ?? [];
        return zones.length > 0 ? zones.map((zone) => imageLabelZoneCorrect(question, zone, response)) : null;
    }
    return null;
}

function partLabels(question: Test['questions'][number]): string[] {
    if (question.type === 'matrix') return (question.matrixRows ?? []).map((r) => r.text);
    if (question.type === 'rate-sample') {
        const spec = question.rateSample;
        return rateSampleMarks(question, '').map((mark, i) =>
            `#${i + 1} ${spec?.criteria.find((c) => c.id === mark.criterionId)?.title ?? ''}`.trim()
        );
    }
    if (question.type === 'grammaticality-judgement') {
        return scorableGjtItems(question).map((item, i) => `#${i + 1} ${item.sentence}`);
    }
    if (question.type === 'number-line') {
        return (question.numberLineTargets ?? [])
            .filter((target) => typeof target.value === 'number' && Number.isFinite(target.value))
            .map((target, i) => `#${i + 1} ${target.label?.trim() || target.value}`);
    }
    if (question.type === 'image-label') {
        return (question.imageLabelZones ?? []).map((zone, i) => {
            const name = question.imageLabelMode === 'hotspot' ? zone.altText?.trim() : zone.correctLabel?.trim();
            return `#${i + 1} ${name || zone.altText?.trim() || ''}`.trim();
        });
    }
    if (question.type === 'marking-points' || question.type === 'dictogloss') {
        return usableMarkingPoints(question).map((point, i) => {
            const label = question.markingPoints?.find((p) => p.id === point.id)?.label?.trim();
            return `#${i + 1} ${label || point.accept.join(' / ')}`;
        });
    }
    return parseClozeGaps(question.prompt).map(
        (g) => `#${g.index + 1} ${gapCorrectAnswers(g, question.type === 'cloze-dropdown').join(' / ')}`
    );
}

function paradigmAccuracyOf(
    question: Test['questions'][number],
    responses: string[]
): { columns: QuestionPartAccuracy[]; rows: QuestionPartAccuracy[] } {
    const rates = paradigmRates(question, responses);
    const toAccuracy = (list: typeof rates.columns) =>
        list.map((rate) => ({ label: rate.label, accuracy: rate.correct / rate.total }));
    return { columns: toAccuracy(rates.columns), rows: toAccuracy(rates.rows) };
}

// ponytail: classic upper/lower-27% split, needs at least this many submissions per
// group to mean anything at typical class sizes. Below this, discrimination is null
// rather than a noisy number.
const MIN_STUDENTS_FOR_DISCRIMINATION = 8;
const DISCRIMINATION_GROUP_RATIO = 0.27;

/**
 * Per-question discrimination index (do high scorers get this item right more often
 * than low scorers?) and distractor analysis (which wrong option attracts the most
 * students) for every question in a test, across all of its StudentTest submissions.
 */
export function calcTestItemAnalysis(studentTests: StudentTest[], test: Test): QuestionItemAnalysis[] {
    const relevant = relevantStudentTests(null, studentTests, test).filter((st) => st.answers.length > 0);
    const maxPoints = calcTestMaxPoints(test);

    const deliveredAnswers = (st: StudentTest) => {
        const undelivered = undeliveredQuestionIds(test, st.studentId, st.deliveredVariantIds);
        return undelivered.size === 0 ? st.answers : st.answers.filter((a) => !undelivered.has(a.questionId));
    };
    const rankScore = new Map(relevant.map((st) => [st, calcStudentTestRawPoints(test, deliveredAnswers(st))]));
    const ranked = [...relevant].sort((a, b) => rankScore.get(b)! - rankScore.get(a)!);
    const groupSize = Math.max(1, Math.round(ranked.length * DISCRIMINATION_GROUP_RATIO));
    const upperIds = new Set(ranked.slice(0, groupSize).map((st) => st.studentId));
    const lowerIds = new Set(ranked.slice(-groupSize).map((st) => st.studentId));
    const canDiscriminate = ranked.length >= MIN_STUDENTS_FOR_DISCRIMINATION && maxPoints > 0;

    const answersByStudent = relevant.map((st) => ({
        studentId: st.studentId,
        byQuestion: latestAnswerByQuestion(st, test),
    }));

    return test.questions.map((question) => {
        // Kept as an empty row so rows still number like the questions.
        if (!isScoredType(question)) {
            return {
                questionId: question.id,
                sampleSize: 0,
                pValue: null,
                discrimination: null,
                topDistractor: null,
                partAccuracy: null,
            };
        }
        let sampleSize = 0;
        let fractionSum = 0;
        let upperSum = 0;
        let upperCount = 0;
        let lowerSum = 0;
        let lowerCount = 0;
        const optionCounts = new Map<string, number>();
        const partHits: number[] = [];
        const responses: string[] = [];
        const given: TestAnswer[] = [];

        for (const { studentId, byQuestion } of answersByStudent) {
            const answer = byQuestion.get(question.id);
            if (!answer) continue;
            sampleSize++;
            const fraction = question.points > 0 ? scoreAnswer(question, answer) / question.points : 0;
            fractionSum += fraction;
            if (upperIds.has(studentId)) {
                upperSum += fraction;
                upperCount++;
            }
            if (lowerIds.has(studentId)) {
                lowerSum += fraction;
                lowerCount++;
            }
            responses.push(answer.response);
            given.push(answer);
            const parts = partCorrectness(question, answer.response);
            parts?.forEach((ok, i) => {
                partHits[i] = (partHits[i] ?? 0) + (ok ? 1 : 0);
            });
            if (question.type === 'multiple-choice' || question.type === 'multiple-response') {
                let selected: string[];
                try {
                    selected = question.type === 'multiple-choice' ? [answer.response] : JSON.parse(answer.response);
                } catch {
                    selected = [];
                }
                for (const optionId of selected) {
                    optionCounts.set(optionId, (optionCounts.get(optionId) ?? 0) + 1);
                }
            }
        }

        const discrimination =
            canDiscriminate && upperCount > 0 && lowerCount > 0 ? upperSum / upperCount - lowerSum / lowerCount : null;

        let topDistractor: QuestionDistractor | null = null;
        for (const option of question.options ?? []) {
            if (option.isCorrect) continue;
            const count = optionCounts.get(option.id) ?? 0;
            if (count > 0 && (!topDistractor || count > topDistractor.count)) {
                topDistractor = { optionId: option.id, text: option.text, count, isCorrect: false };
            }
        }

        const pValue = sampleSize > 0 ? fractionSum / sampleSize : null;

        const partAccuracy =
            partCorrectness(question, '') === null || sampleSize === 0
                ? null
                : partLabels(question).map((label, i) => ({ label, accuracy: (partHits[i] ?? 0) / sampleSize }));

        const sureWrong = sureWrongShare(test, question, given);

        const paradigmAccuracy =
            question.type === 'paradigm-table' && sampleSize > 0 ? paradigmAccuracyOf(question, responses) : undefined;

        const twoPartTable =
            question.type === 'two-part' && sampleSize > 0 ? twoPartTableOf(question, responses) : undefined;

        return {
            questionId: question.id,
            sampleSize,
            pValue,
            discrimination,
            topDistractor,
            partAccuracy,
            ...(paradigmAccuracy ? { paradigmAccuracy } : {}),
            ...(twoPartTable ? { twoPartTable } : {}),
            ...(sureWrong ? { sureWrong } : {}),
        };
    });
}
