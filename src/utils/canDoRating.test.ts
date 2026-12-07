import { describe, expect, it } from 'vitest';
import type { LinkedCefrDescriptor, StudentTest, Test, TestQuestion } from '../types';
import { canDoCalibration, canDoText, parseCanDoRatings } from './canDoRating';

const descriptor = (id: string): LinkedCefrDescriptor => ({
    descriptorId: id,
    level: 'B1',
    skill: 'reading',
    descriptionEn: `I can ${id}`,
    descriptionNl: `Ik kan ${id}`,
});

const linked = (id: string, descriptorId: string, points = 2): TestQuestion => ({
    id,
    type: 'short-answer',
    prompt: id,
    points,
    expectedAnswer: 'yes',
    linkedCefrDescriptors: [descriptor(descriptorId)],
});

const rating: TestQuestion = {
    id: 'rate',
    type: 'can-do-rating',
    prompt: 'How sure are you?',
    points: 0,
    canDoDescriptors: [descriptor('skim'), descriptor('infer'), descriptor('summarise'), descriptor('skim')],
};

const test = { questions: [linked('q1', 'skim'), linked('q2', 'skim'), linked('q3', 'infer'), rating] } as Test;

const attempt = (answers: Record<string, string | { response: string; pointsEarned: number }>): StudentTest => ({
    id: 'st',
    testId: 't',
    studentId: 's',
    status: 'submitted',
    startedAt: '2026-01-01',
    answers: Object.entries(answers).map(([questionId, a]) =>
        typeof a === 'string' ? { questionId, response: a } : { questionId, ...a }
    ),
});

describe('parseCanDoRatings', () => {
    it('keeps only levels 1 to 4', () => {
        expect(parseCanDoRatings('{"a":4,"b":0,"c":"3","d":2}')).toEqual({ a: 4, d: 2 });
        expect(parseCanDoRatings('[1]')).toEqual({});
        expect(parseCanDoRatings('nope')).toEqual({});
    });
});

describe('canDoText', () => {
    it('shows Dutch to a Dutch interface and falls back to English', () => {
        expect(canDoText(descriptor('skim'), 'nl-NL')).toBe('Ik kan skim');
        expect(canDoText(descriptor('skim'), 'fr')).toBe('I can skim');
        expect(canDoText({ ...descriptor('skim'), descriptionNl: '' }, 'nl')).toBe('I can skim');
    });
});

describe('canDoCalibration', () => {
    it('sets each rating against the mean credit on linked scored questions, with the item count', () => {
        const rows = canDoCalibration(
            test,
            attempt({
                q1: 'yes',
                q2: { response: 'no', pointsEarned: 1 },
                q3: 'no',
                rate: JSON.stringify({ skim: 4, infer: 4, summarise: 2 }),
            })
        );
        expect(rows.map((r) => r.descriptor.descriptorId)).toEqual(['skim', 'infer', 'summarise']);
        expect(rows[0]).toMatchObject({ rating: 4, performance: 0.75, itemCount: 2, quadrant: 'calibrated-high' });
        expect(rows[1]).toMatchObject({ rating: 4, performance: 0, itemCount: 1, quadrant: 'overconfident' });
        expect(rows[2]).toMatchObject({ rating: 2, performance: null, itemCount: 0, quadrant: null });
    });

    it('reads low ratings against good work as underconfident, and leaves unrated statements open', () => {
        const rows = canDoCalibration(test, attempt({ q1: 'yes', q3: 'no', rate: '{"skim":1,"infer":2}' }));
        expect(rows[0].quadrant).toBe('underconfident');
        expect(rows[1].quadrant).toBe('calibrated-low');
        expect(canDoCalibration(test, attempt({ q1: 'yes' }))[0]).toMatchObject({ rating: null, quadrant: null });
    });
});
