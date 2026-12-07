import type { CertaintyLevel, StudentTest, Test, TestAnswer, TestQuestion } from '../types';
import { asksConfidence, scoreTestAnswer, scoreTestAnswerInTest } from './testCalc';

export type ConfidenceQuadrant = 'sure-right' | 'sure-wrong' | 'unsure-right' | 'unsure-wrong';

export interface ConfidenceRow {
    question: TestQuestion;
    /** null when the student answered without rating; it then counts as level 1. */
    confidence: CertaintyLevel | null;
    /** Final score as a share of the question's points, 0..1. */
    credit: number;
    /** What the answer adds to the total: the certainty-based mark on a 'cbm' test, else the score. */
    marks: number;
    quadrant: ConfidenceQuadrant;
}

/** Only level 3 counts as sure: Gardner-Medwin's C3 is the rating that should mean "I know this". */
export function quadrantOf(confidence: CertaintyLevel | null, credit: number): ConfidenceQuadrant {
    const sure = confidence === 3;
    const right = credit >= 0.5;
    return sure ? (right ? 'sure-right' : 'sure-wrong') : right ? 'unsure-right' : 'unsure-wrong';
}

function creditOf(question: TestQuestion, answer: TestAnswer): number {
    return question.points > 0 ? Math.min(1, Math.max(0, scoreTestAnswer(question, answer) / question.points)) : 0;
}

/** Each answered question this student rated (or could have rated), latest answer per question. */
export function confidenceRows(test: Test, studentTest: Pick<StudentTest, 'answers'>): ConfidenceRow[] {
    const latest = new Map(studentTest.answers.map((a) => [a.questionId, a]));
    return test.questions.flatMap((question) => {
        const answer = latest.get(question.id);
        if (!answer || !answer.response.trim() || !asksConfidence(test, question)) return [];
        const credit = creditOf(question, answer);
        const confidence = answer.confidence ?? null;
        return [
            {
                question,
                confidence,
                credit,
                marks: scoreTestAnswerInTest(test, question, answer),
                quadrant: quadrantOf(confidence, credit),
            },
        ];
    });
}

/**
 * The share of answers right at each certainty level, against the band where that level pays best
 * under certainty-based marking (Gardner-Medwin): below 67% for 1, 67–80% for 2, above 80% for 3.
 */
export const CALIBRATION_BANDS: Readonly<Record<CertaintyLevel, [number, number]>> = {
    1: [0, 2 / 3],
    2: [2 / 3, 0.8],
    3: [0.8, 1],
};

export interface CalibrationPoint {
    level: CertaintyLevel;
    count: number;
    meanCredit: number | null;
    /** 'over' when the student was right less often than this level needs, 'under' when more often. */
    reading: 'over' | 'under' | 'calibrated' | null;
}

export function calibrationCurve(rows: ConfidenceRow[]): CalibrationPoint[] {
    return ([1, 2, 3] as CertaintyLevel[]).map((level) => {
        const atLevel = rows.filter((r) => (r.confidence ?? 1) === level);
        if (atLevel.length === 0) return { level, count: 0, meanCredit: null, reading: null };
        const meanCredit = atLevel.reduce((sum, r) => sum + r.credit, 0) / atLevel.length;
        const [low, high] = CALIBRATION_BANDS[level];
        const reading = meanCredit < low ? 'over' : meanCredit > high && level < 3 ? 'under' : 'calibrated';
        return { level, count: atLevel.length, meanCredit, reading };
    });
}

/** Across a class: how many rated answers to one question were given as sure but scored wrong. */
export function sureWrongShare(
    test: Test,
    question: TestQuestion,
    answers: TestAnswer[]
): { sureWrong: number; rated: number } | null {
    if (!asksConfidence(test, question)) return null;
    let rated = 0;
    let sureWrong = 0;
    for (const answer of answers) {
        if (!answer.response.trim()) continue;
        rated++;
        if (quadrantOf(answer.confidence ?? null, creditOf(question, answer)) === 'sure-wrong') sureWrong++;
    }
    return rated > 0 ? { sureWrong, rated } : null;
}
