import type { CefrLevel, CefrSkill, ConfidenceLevel, LinkedCefrDescriptor, StudentTest, Test } from '../types';
import { CEFR_LEVELS, CEFR_SKILLS } from '../data/cefrDescriptors';
import { isScoredType } from '../../supabase/functions/_shared/testScoring.ts';
import { scoreTestAnswer } from './testCalc';

export const CONFIDENCE_LEVELS: ConfidenceLevel[] = [1, 2, 3, 4];

/** Locale keys of the four-point scale, shared with the self-assessment page. */
export const CONFIDENCE_LABEL_KEYS: Record<ConfidenceLevel, string> = {
    1: 'selfAssess.level_not_yet',
    2: 'selfAssess.level_sometimes',
    3: 'selfAssess.level_usually',
    4: 'selfAssess.level_confident',
};

const isLevel = (value: unknown): value is ConfidenceLevel => value === 1 || value === 2 || value === 3 || value === 4;

/** A can-do response: descriptor id → level; anything else in the stored JSON is ignored. */
export function parseCanDoRatings(response: string): Record<string, ConfidenceLevel> {
    try {
        const parsed: unknown = JSON.parse(response);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
        return Object.fromEntries(Object.entries(parsed).filter(([, level]) => isLevel(level))) as Record<
            string,
            ConfidenceLevel
        >;
    } catch {
        return {};
    }
}

/** The statement in the interface language: Dutch when the interface is Dutch and a Dutch text exists, else English. */
export function canDoText(descriptor: LinkedCefrDescriptor, language: string): string {
    const dutch = language.toLowerCase().startsWith('nl') ? descriptor.descriptionNl?.trim() : '';
    return dutch || descriptor.descriptionEn;
}

/** Can-Do statements from an untrusted file: each needs an id, a known level and skill, and an English text. */
export function importCanDoDescriptors(raw: unknown): LinkedCefrDescriptor[] | undefined {
    if (!Array.isArray(raw)) return undefined;
    const seen = new Set<string>();
    const descriptors = raw.flatMap((d): LinkedCefrDescriptor[] => {
        if (!d || typeof d !== 'object') return [];
        const { descriptorId, level, skill, descriptionEn, descriptionNl } = d as Record<string, unknown>;
        if (typeof descriptorId !== 'string' || !descriptorId || seen.has(descriptorId)) return [];
        if (!CEFR_LEVELS.includes(level as CefrLevel) || !CEFR_SKILLS.includes(skill as CefrSkill)) return [];
        if (typeof descriptionEn !== 'string' || !descriptionEn.trim()) return [];
        seen.add(descriptorId);
        return [
            {
                descriptorId,
                level: level as CefrLevel,
                skill: skill as CefrSkill,
                descriptionEn,
                descriptionNl: typeof descriptionNl === 'string' ? descriptionNl : '',
            },
        ];
    });
    return descriptors.length > 0 ? descriptors : undefined;
}

export type CalibrationQuadrant = 'calibrated-high' | 'overconfident' | 'underconfident' | 'calibrated-low';

export interface CanDoCalibrationRow {
    descriptor: LinkedCefrDescriptor;
    rating: ConfidenceLevel | null;
    /** Mean share of the points earned on the scored questions linked to this descriptor; null when none is linked or answered. */
    performance: number | null;
    /** How many linked, answered questions the performance rests on. */
    itemCount: number;
    quadrant: CalibrationQuadrant | null;
}

/** "Usually" or "Confident" reads as rating oneself high; half the points or more as performing well. */
const ratesHigh = (level: ConfidenceLevel) => level >= 3;
const performsHigh = (share: number) => share >= 0.5;

function quadrantOf(rating: ConfidenceLevel, performance: number): CalibrationQuadrant {
    if (ratesHigh(rating)) return performsHigh(performance) ? 'calibrated-high' : 'overconfident';
    return performsHigh(performance) ? 'underconfident' : 'calibrated-low';
}

/**
 * Each rated Can-Do statement of an attempt next to how the student did on the scored questions
 * linked to the same descriptor. A statement with no linked, answered question shows the rating only.
 */
export function canDoCalibration(test: Pick<Test, 'questions'>, attempt: StudentTest): CanDoCalibrationRow[] {
    const answers = new Map(attempt.answers.map((answer) => [answer.questionId, answer]));
    const rows: CanDoCalibrationRow[] = [];
    const seen = new Set<string>();
    for (const question of test.questions) {
        if (question.type !== 'can-do-rating') continue;
        const ratings = parseCanDoRatings(answers.get(question.id)?.response ?? '');
        for (const descriptor of question.canDoDescriptors ?? []) {
            if (seen.has(descriptor.descriptorId)) continue;
            seen.add(descriptor.descriptorId);
            const shares = test.questions.flatMap((q) => {
                const answer = answers.get(q.id);
                if (!answer || !isScoredType(q) || !(q.points > 0)) return [];
                if (!(q.linkedCefrDescriptors ?? []).some((d) => d.descriptorId === descriptor.descriptorId)) return [];
                return [scoreTestAnswer(q, answer) / q.points];
            });
            const performance = shares.length > 0 ? shares.reduce((sum, s) => sum + s, 0) / shares.length : null;
            const rating = ratings[descriptor.descriptorId] ?? null;
            rows.push({
                descriptor,
                rating,
                performance,
                itemCount: shares.length,
                quadrant: rating !== null && performance !== null ? quadrantOf(rating, performance) : null,
            });
        }
    }
    return rows;
}
