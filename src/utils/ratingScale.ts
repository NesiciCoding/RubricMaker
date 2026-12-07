import { nanoid } from './nanoid';
import type { RatingScalePoints, RatingScaleSpec, RatingScaleStatement, StudentTest, TestQuestion } from '../types';

export const RATING_SCALE_POINTS: RatingScalePoints[] = [3, 4, 5, 7];

/**
 * Fewest respondents an anonymous questionnaire reports on: below it a small class could tell who
 * answered what. The same floor as the school-highlights dashboards (`hl_min_cohort`).
 */
export const RATING_MIN_COHORT = 5;

/** Longest comment kept per statement, so a pasted essay cannot bloat the attempt. */
export const RATING_COMMENT_MAX = 500;

export interface RatingScaleResponse {
    ratings: Record<string, number>;
    comments: Record<string, string>;
}

const isPoints = (value: unknown): value is RatingScalePoints =>
    value === 3 || value === 4 || value === 5 || value === 7;

/** A questionnaire response: `{ ratings, comments }`, or a bare Record<statementId, number>. Anything else is ignored. */
export function parseRatingScaleResponse(response: string): RatingScaleResponse {
    const empty: RatingScaleResponse = { ratings: {}, comments: {} };
    let parsed: unknown;
    try {
        parsed = JSON.parse(response);
    } catch {
        return empty;
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return empty;
    const record = parsed as Record<string, unknown>;
    const nested = record.ratings && typeof record.ratings === 'object' && !Array.isArray(record.ratings);
    const rawRatings = (nested ? record.ratings : record) as Record<string, unknown>;
    const ratings = Object.fromEntries(
        Object.entries(rawRatings).filter(([, value]) => Number.isInteger(value) && (value as number) >= 1)
    ) as Record<string, number>;
    const rawComments =
        nested && record.comments && typeof record.comments === 'object' && !Array.isArray(record.comments)
            ? (record.comments as Record<string, unknown>)
            : {};
    const comments = Object.fromEntries(
        Object.entries(rawComments).flatMap(([id, text]) =>
            typeof text === 'string' && text.trim() ? [[id, text.slice(0, RATING_COMMENT_MAX)]] : []
        )
    );
    return { ratings, comments };
}

export function serializeRatingScaleResponse(response: RatingScaleResponse): string {
    const comments = Object.fromEntries(Object.entries(response.comments).filter(([, text]) => text.trim()));
    return JSON.stringify(
        Object.keys(comments).length > 0 ? { ratings: response.ratings, comments } : { ratings: response.ratings }
    );
}

/** Whether a question's answers may only be shown as class totals. */
export function isAnonymousQuestion(question: Pick<TestQuestion, 'type' | 'ratingScale'>): boolean {
    return question.type === 'rating-scale' && question.ratingScale?.anonymous === true;
}

/** Whether any attempt holds an answer to this question: once one does, anonymity can no longer be switched off. */
export function questionHasResponses(questionId: string, attempts: Pick<StudentTest, 'answers'>[]): boolean {
    return attempts.some((attempt) =>
        attempt.answers.some((answer) => answer.questionId === questionId && answer.response.trim() !== '')
    );
}

/** The rating as the summaries read it: a reverse-keyed statement flips, so 5 of 5 counts as 1. */
export function keyedRating(statement: Pick<RatingScaleStatement, 'reverse'>, rating: number, points: number): number {
    return statement.reverse ? points + 1 - rating : rating;
}

/** The anchor word shown under a scale point: the ends always, the middle of an odd scale when set. */
export function ratingAnchor(spec: Pick<RatingScaleSpec, 'points' | 'anchors'>, value: number): string {
    if (value === 1) return spec.anchors.low;
    if (value === spec.points) return spec.anchors.high;
    if (spec.points % 2 === 1 && value === (spec.points + 1) / 2) return spec.anchors.mid ?? '';
    return '';
}

export interface RatingStatementSummary {
    statement: RatingScaleStatement;
    /** Students per scale point, as answered (index 0 is point 1); not flipped. */
    counts: number[];
    respondents: number;
    /** Mean of the keyed ratings (reverse-keyed statements flipped); null when nobody rated it. */
    mean: number | null;
}

export interface RatingScaleSummary {
    /** Attempts with at least one rating or comment. */
    respondents: number;
    /** Anonymous and below RATING_MIN_COHORT: nothing but the respondent count may be shown. */
    suppressed: boolean;
    statements: RatingStatementSummary[];
    /** Every comment, sorted so their order does not reveal who submitted when. Empty while suppressed. */
    comments: { statementId: string; text: string }[];
}

/**
 * The class picture of one questionnaire over a set of attempts. An anonymous questionnaire with
 * fewer than RATING_MIN_COHORT respondents is suppressed: only its respondent count comes back.
 */
export function ratingScaleSummary(
    question: TestQuestion,
    attempts: Pick<StudentTest, 'answers'>[]
): RatingScaleSummary {
    const spec = question.ratingScale;
    const statements = spec?.statements ?? [];
    const points = spec?.points ?? 5;
    const responses = attempts
        .map((attempt) => attempt.answers.find((answer) => answer.questionId === question.id)?.response ?? '')
        .map(parseRatingScaleResponse)
        .filter((r) => Object.keys(r.ratings).length > 0 || Object.keys(r.comments).length > 0);
    const suppressed = isAnonymousQuestion(question) && responses.length < RATING_MIN_COHORT;
    if (suppressed) return { respondents: responses.length, suppressed, statements: [], comments: [] };

    const summaries = statements.map((statement) => {
        const counts = Array.from({ length: points }, () => 0);
        let keyedSum = 0;
        let respondents = 0;
        for (const response of responses) {
            const rating = response.ratings[statement.id];
            if (rating === undefined || rating > points) continue;
            counts[rating - 1]++;
            keyedSum += keyedRating(statement, rating, points);
            respondents++;
        }
        return { statement, counts, respondents, mean: respondents > 0 ? keyedSum / respondents : null };
    });
    const known = new Set(statements.map((s) => s.id));
    const comments = responses
        .flatMap((r) => Object.entries(r.comments).map(([statementId, text]) => ({ statementId, text: text.trim() })))
        .filter((c) => known.has(c.statementId))
        .sort((a, b) => a.statementId.localeCompare(b.statementId) || a.text.localeCompare(b.text));
    return { respondents: responses.length, suppressed, statements: summaries, comments };
}

export interface RatingTrendPoint {
    /** Monday (UTC, YYYY-MM-DD) of the week the attempts were submitted in. */
    week: string;
    respondents: number;
    /** Keyed mean per statement id; empty while suppressed. */
    means: Record<string, number>;
}

function weekStart(iso: string): string | null {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return null;
    const day = (date.getUTCDay() + 6) % 7;
    date.setUTCDate(date.getUTCDate() - day);
    return date.toISOString().slice(0, 10);
}

/**
 * The class picture per week of submission, oldest first: a questionnaire given again (an exit
 * ticket, a termly unit evaluation) shows its trend. For an anonymous questionnaire the trend is
 * empty as soon as one week is below RATING_MIN_COHORT: that week's ratings would otherwise follow
 * from the overall totals minus the other weeks.
 */
export function ratingScaleTrend(
    question: TestQuestion,
    attempts: Pick<StudentTest, 'answers' | 'submittedAt'>[]
): RatingTrendPoint[] {
    const weeks = new Map<string, Pick<StudentTest, 'answers'>[]>();
    for (const attempt of attempts) {
        const week = attempt.submittedAt ? weekStart(attempt.submittedAt) : null;
        if (week) weeks.set(week, [...(weeks.get(week) ?? []), attempt]);
    }
    const points = [...weeks.entries()]
        .map(([week, group]) => {
            const summary = ratingScaleSummary(question, group);
            const means = Object.fromEntries(
                summary.statements.flatMap((s) => (s.mean === null ? [] : [[s.statement.id, s.mean]]))
            );
            return { week, respondents: summary.respondents, means };
        })
        .filter((point) => point.respondents > 0)
        .sort((a, b) => a.week.localeCompare(b.week));
    const anyHidden = points.some((point) => point.respondents < RATING_MIN_COHORT);
    return isAnonymousQuestion(question) && anyHidden ? [] : points;
}

/** A questionnaire from an untrusted file, or undefined when it has no usable statement. */
export function importRatingScale(raw: unknown): RatingScaleSpec | undefined {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
    const { statements, points, anchors, allowComment, anonymous } = raw as Record<string, unknown>;
    if (!Array.isArray(statements)) return undefined;
    const seen = new Set<string>();
    const parsed = statements.flatMap((s): RatingScaleStatement[] => {
        if (!s || typeof s !== 'object') return [];
        const { id, text, reverse } = s as Record<string, unknown>;
        if (typeof text !== 'string' || !text.trim()) return [];
        const statementId = typeof id === 'string' && id && !seen.has(id) ? id : nanoid();
        seen.add(statementId);
        return [{ id: statementId, text, ...(reverse === true ? { reverse: true } : {}) }];
    });
    if (parsed.length === 0) return undefined;
    const rawAnchors = anchors && typeof anchors === 'object' ? (anchors as Record<string, unknown>) : {};
    const text = (value: unknown) => (typeof value === 'string' ? value : '');
    return {
        statements: parsed,
        points: isPoints(points) ? points : 5,
        anchors: {
            low: text(rawAnchors.low),
            high: text(rawAnchors.high),
            ...(text(rawAnchors.mid) ? { mid: text(rawAnchors.mid) } : {}),
        },
        ...(allowComment === true ? { allowComment: true } : {}),
        ...(anonymous === true ? { anonymous: true } : {}),
    };
}

export function defaultRatingScale(): RatingScaleSpec {
    return { statements: [{ id: nanoid(), text: '' }], points: 5, anchors: { low: '', high: '' } };
}
