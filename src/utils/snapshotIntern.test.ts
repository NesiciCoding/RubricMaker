import { describe, it, expect, beforeEach } from 'vitest';
import { internSnapshots, resetSnapshotPool } from './snapshotIntern';
import type { GradeScale, Rubric } from '../types';

const rubric = (over: Partial<Rubric> = {}): Rubric =>
    ({
        id: 'r1',
        name: 'R',
        updatedAt: 'v1',
        criteria: [{ id: 'c1', title: 'T', levels: [{ id: 'l1' }] }],
        ...over,
    }) as unknown as Rubric;
const scale = (over: Partial<GradeScale> = {}): GradeScale =>
    ({
        id: 's1',
        name: 'Letters',
        type: 'letter',
        ranges: [{ min: 0, max: 100, label: 'A', color: '#fff' }],
        ...over,
    }) as GradeScale;
const grade = (id: string, r = rubric(), s = scale()) => ({ id, rubricSnapshot: r, gradeScaleSnapshot: s });

beforeEach(() => resetSnapshotPool());

describe('internSnapshots', () => {
    it('makes grades of one rubric version share a single snapshot object', () => {
        const a = internSnapshots(grade('a'));
        const b = internSnapshots(grade('b'));
        expect(b.rubricSnapshot).toBe(a.rubricSnapshot);
        expect(b.gradeScaleSnapshot).toBe(a.gradeScaleSnapshot);
    });

    it('returns the same object when there is nothing to share', () => {
        const first = grade('a');
        expect(internSnapshots(first)).toBe(first);
        const noSnapshots: { id: string; rubricSnapshot?: Rubric } = { id: 'x' };
        expect(internSnapshots(noSnapshots)).toBe(noSnapshots);
    });

    it('never edits the grade it is given', () => {
        internSnapshots(grade('a'));
        const second = grade('b');
        const before = second.rubricSnapshot;
        const result = internSnapshots(second);
        expect(result).not.toBe(second);
        expect(second.rubricSnapshot).toBe(before);
        expect(result.id).toBe('b');
    });

    it('keeps different versions of the same rubric apart', () => {
        const v1 = internSnapshots(grade('a', rubric({ updatedAt: 'v1' })));
        const v2 = internSnapshots(grade('b', rubric({ updatedAt: 'v2' })));
        expect(v2.rubricSnapshot).not.toBe(v1.rubricSnapshot);
        expect(v2.rubricSnapshot?.updatedAt).toBe('v2');
        // …and a later grade on either version finds its own.
        expect(internSnapshots(grade('c', rubric({ updatedAt: 'v1' }))).rubricSnapshot).toBe(v1.rubricSnapshot);
        expect(internSnapshots(grade('d', rubric({ updatedAt: 'v2' }))).rubricSnapshot).toBe(v2.rubricSnapshot);
    });

    it('does not share snapshots that merely look alike (same id and timestamp, different content)', () => {
        const a = internSnapshots(grade('a'));
        const changed = rubric({ criteria: [{ id: 'c1', title: 'Other title', levels: [] }] as never });
        const b = internSnapshots(grade('b', changed));
        expect(b.rubricSnapshot).not.toBe(a.rubricSnapshot);
        expect(b.rubricSnapshot?.criteria[0].title).toBe('Other title');
        expect(a.rubricSnapshot?.criteria[0].title).toBe('T');
    });

    it('shares the scale and the rubric independently', () => {
        const a = internSnapshots(grade('a'));
        const b = internSnapshots(grade('b', rubric({ updatedAt: 'v9' }), scale()));
        expect(b.rubricSnapshot).not.toBe(a.rubricSnapshot);
        expect(b.gradeScaleSnapshot).toBe(a.gradeScaleSnapshot);
    });

    it('forgets everything on reset', () => {
        const a = internSnapshots(grade('a'));
        resetSnapshotPool();
        expect(internSnapshots(grade('b')).rubricSnapshot).not.toBe(a.rubricSnapshot);
    });

    it('tolerates a rubric edited more often than it remembers', () => {
        for (let v = 0; v < 20; v++) internSnapshots(grade(`g${v}`, rubric({ updatedAt: `v${v}` })));
        const latest = internSnapshots(grade('x', rubric({ updatedAt: 'v19' })));
        expect(latest.rubricSnapshot?.updatedAt).toBe('v19');
        const forgotten = internSnapshots(grade('y', rubric({ updatedAt: 'v0' })));
        expect(forgotten.rubricSnapshot?.updatedAt).toBe('v0');
    });
});
