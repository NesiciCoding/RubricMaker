import { describe, it, expect, vi } from 'vitest';
import { adapterWithClient } from './supabaseTestUtils';
import { decodeRealtimeEvent } from '../realtimeRows';
import { resetSnapshotPool } from '../../../utils/snapshotIntern';
import { beforeEach } from 'vitest';

type Op = { op: string; args: unknown[] };

const rubric = (version = 'v1') => ({
    id: 'r1',
    name: 'R',
    updatedAt: version,
    criteria: [{ id: 'c', title: 'T', levels: [] }],
});
const scale = () => ({
    id: 's1',
    name: 'Letters',
    type: 'letter',
    ranges: [{ min: 0, max: 100, label: 'A', color: '#fff' }],
});
// Each row is a separately parsed copy, as it is when it arrives over the wire.
const gradeRow = (id: string, version = 'v1', peer = false) =>
    JSON.parse(
        JSON.stringify({
            id,
            rubric_id: 'r1',
            is_peer_review: peer,
            data: {
                id,
                rubricId: 'r1',
                studentId: 's' + id,
                entries: [],
                rubricSnapshot: rubric(version),
                gradeScaleSnapshot: scale(),
            },
        })
    );

function gradeClient(rows: unknown[]) {
    const calls: Op[][] = [];
    const from = vi.fn(() => {
        const ops: Op[] = [];
        calls.push(ops);
        const builder: Record<string, unknown> = {};
        for (const op of ['select', 'eq', 'in', 'order']) {
            builder[op] = (...args: unknown[]) => {
                ops.push({ op, args });
                return builder;
            };
        }
        builder.range = async (a: number, b: number) => ({ data: rows.slice(a, b + 1), error: null });
        return builder;
    });
    return { client: { from }, calls };
}

beforeEach(() => resetSnapshotPool());

describe('grade fetch payload', () => {
    it('groups a rubric’s grades together, with id as the tiebreak, so repeated snapshots compress', async () => {
        const { client, calls } = gradeClient([gradeRow('a')]);
        await adapterWithClient(client).fetchStudentRubrics();
        const orders = calls[0].filter((o) => o.op === 'order').map((o) => o.args);
        expect(orders).toEqual([['rubric_id'], ['id']]);
        await adapterWithClient(client).fetchPeerReviews();
        expect(calls[1].filter((o) => o.op === 'order').map((o) => o.args)).toEqual([['rubric_id'], ['id']]);
    });

    it('keeps the order when the fetch is narrowed to a roster', async () => {
        const { client, calls } = gradeClient([gradeRow('a')]);
        await adapterWithClient(client).fetchStudentRubrics({ classIds: ['c'], studentIds: ['sa'] });
        expect(calls[0].filter((o) => o.op === 'order').map((o) => o.args)).toEqual([['rubric_id'], ['id']]);
        expect(calls[0].some((o) => o.op === 'in')).toBe(true);
    });

    it('hands back grades of one rubric version sharing a single snapshot, content unchanged', async () => {
        const rows = [gradeRow('a'), gradeRow('b'), gradeRow('c')];
        const grades = await adapterWithClient(gradeClient(rows).client).fetchStudentRubrics();
        expect(grades).toHaveLength(3);
        expect(grades[1].rubricSnapshot).toBe(grades[0].rubricSnapshot);
        expect(grades[2].gradeScaleSnapshot).toBe(grades[0].gradeScaleSnapshot);
        expect(grades.map((g) => g.rubricSnapshot)).toEqual(rows.map((r) => r.data.rubricSnapshot));
        expect(grades.map((g) => g.id)).toEqual(['a', 'b', 'c']);
    });

    it('does not merge grades graded on different versions of the rubric', async () => {
        const grades = await adapterWithClient(
            gradeClient([gradeRow('a', 'v1'), gradeRow('b', 'v2')]).client
        ).fetchStudentRubrics();
        expect(grades[1].rubricSnapshot).not.toBe(grades[0].rubricSnapshot);
        expect(grades[1].rubricSnapshot?.updatedAt).toBe('v2');
    });

    it('shares across pages of one fetch', async () => {
        const rows = Array.from({ length: 1500 }, (_, i) => gradeRow('g' + String(i).padStart(4, '0')));
        const grades = await adapterWithClient(gradeClient(rows).client).fetchStudentRubrics();
        expect(grades).toHaveLength(1500);
        expect(grades[1400].rubricSnapshot).toBe(grades[0].rubricSnapshot);
    });

    it('decodes realtime and incremental grade rows to the same shared snapshots', () => {
        const a = decodeRealtimeEvent('student_rubrics', { eventType: 'INSERT', new: gradeRow('a'), old: {} })![0]
            .item as {
            rubricSnapshot: unknown;
        };
        const b = decodeRealtimeEvent('student_rubrics', { eventType: 'UPDATE', new: gradeRow('b'), old: {} })![0]
            .item as {
            rubricSnapshot: unknown;
        };
        expect(b.rubricSnapshot).toBe(a.rubricSnapshot);
    });
});
