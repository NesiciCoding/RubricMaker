import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { PeerReviewAssignmentAdapter } from '../PeerReviewAssignmentAdapter';

type Result = { data: unknown; error: { message: string } | null };

/** A query builder that records its calls and resolves to `result` when awaited. */
function builder(result: Result) {
    const calls: [string, unknown[]][] = [];
    const chain: Record<string, unknown> = {};
    for (const name of ['select', 'eq', 'order', 'limit', 'upsert', 'delete', 'in']) {
        chain[name] = (...args: unknown[]) => {
            calls.push([name, args]);
            return chain;
        };
    }
    chain.then = (resolve: (r: Result) => unknown) => Promise.resolve(result).then(resolve);
    return { chain, calls };
}

function fakeClient(result: Result) {
    const b = builder(result);
    const from = vi.fn(() => b.chain);
    const rpc = vi.fn(() => Promise.resolve(result));
    const adapter = new PeerReviewAssignmentAdapter({ from, rpc } as unknown as SupabaseClient);
    return { adapter, from, rpc, calls: b.calls };
}

describe('PeerReviewAssignmentAdapter', () => {
    it('lists a rubric’s assignments with defaults for missing columns', async () => {
        const { adapter, from, calls } = fakeClient({
            data: [
                {
                    id: 'pa1',
                    rubric_id: 'r1',
                    reviewer_student_id: 'a',
                    reviewee_student_id: 'b',
                    round: 2,
                    anonymous: false,
                    instructions: 'Be kind',
                    due_at: '2026-12-20T10:00:00+00:00',
                },
                { id: 'pa2', rubric_id: 'r1', reviewer_student_id: 'b', reviewee_student_id: 'a', instructions: null },
            ],
            error: null,
        });
        const list = await adapter.listForRubric('r1');
        expect(from).toHaveBeenCalledWith('peer_review_assignments');
        expect(calls).toContainEqual(['eq', ['rubric_id', 'r1']]);
        expect(list).toEqual([
            {
                id: 'pa1',
                rubricId: 'r1',
                reviewerStudentId: 'a',
                revieweeStudentId: 'b',
                round: 2,
                anonymous: false,
                instructions: 'Be kind',
                dueAt: '2026-12-20T10:00:00+00:00',
                createdAt: undefined,
            },
            {
                id: 'pa2',
                rubricId: 'r1',
                reviewerStudentId: 'b',
                revieweeStudentId: 'a',
                round: 1,
                anonymous: true,
                instructions: undefined,
                dueAt: undefined,
                createdAt: undefined,
            },
        ]);
    });

    it('saves rows under the teacher, trimming empty instructions to null', async () => {
        const { adapter, calls } = fakeClient({ data: null, error: null });
        await adapter.save('teacher-1', [
            {
                id: 'pa1',
                rubricId: 'r1',
                reviewerStudentId: 'a',
                revieweeStudentId: 'b',
                round: 1,
                anonymous: true,
                instructions: '   ',
            },
        ]);
        expect(calls[0]).toEqual([
            'upsert',
            [
                [
                    {
                        id: 'pa1',
                        owner_id: 'teacher-1',
                        rubric_id: 'r1',
                        reviewer_student_id: 'a',
                        reviewee_student_id: 'b',
                        round: 1,
                        anonymous: true,
                        instructions: null,
                        due_at: null,
                    },
                ],
                { onConflict: 'id' },
            ],
        ]);
    });

    it('sends nothing for an empty save, removal or release', async () => {
        const { adapter, from, rpc } = fakeClient({ data: null, error: null });
        await adapter.save('t', []);
        await adapter.remove([]);
        expect(await adapter.release([])).toEqual([]);
        expect(from).not.toHaveBeenCalled();
        expect(rpc).not.toHaveBeenCalled();
    });

    it('removes by id and surfaces errors', async () => {
        const ok = fakeClient({ data: null, error: null });
        await ok.adapter.remove(['pa1', 'pa2']);
        expect(ok.calls).toEqual([
            ['delete', []],
            ['in', ['id', ['pa1', 'pa2']]],
        ]);
        const failing = fakeClient({ data: null, error: { message: 'denied' } });
        await expect(failing.adapter.remove(['pa1'])).rejects.toThrow('denied');
    });

    it('releases through the RPC and returns the released ids', async () => {
        const { adapter, rpc } = fakeClient({ data: ['pr_pa1', 7], error: null });
        expect(await adapter.release(['pr_pa1'])).toEqual(['pr_pa1']);
        expect(rpc).toHaveBeenCalledWith('release_peer_reviews', { p_review_ids: ['pr_pa1'] });
    });

    it('maps the reviewer’s list, keeping only well-formed criteria and entries', async () => {
        const { adapter, rpc } = fakeClient({
            data: [
                {
                    id: 'pa1',
                    reviewer_student_id: 's1',
                    rubric_name: 'Essay',
                    criteria: [{ id: 'c1', title: 'Ideas', levels: [{ id: 'l1', label: 'Good' }, 'junk'] }, null],
                    reviewee_name: 'Bram',
                    round: 1,
                    anonymous: true,
                    instructions: null,
                    due_at: null,
                    entries: [{ criterionId: 'c1', levelId: 'l1', comment: 'Nice' }, { criterionId: 'c2' }],
                    overall_comment: 'Well done',
                    submitted_at: '2026-12-15T12:00:00.000Z',
                    released_at: null,
                },
                { id: 'pa2', reviewer_student_id: 's1', entries: null },
            ],
            error: null,
        });
        const [first, second] = await adapter.listMine();
        expect(rpc).toHaveBeenCalledWith('get_my_peer_review_assignments');
        expect(first.criteria).toEqual([
            { id: 'c1', title: 'Ideas', description: '', levels: [{ id: 'l1', label: 'Good', description: '' }] },
        ]);
        expect(first.entries).toEqual([
            { criterionId: 'c1', levelId: 'l1', comment: 'Nice' },
            { criterionId: 'c2', levelId: null, comment: '' },
        ]);
        expect(first).toMatchObject({
            revieweeName: 'Bram',
            overallComment: 'Well done',
            submittedAt: '2026-12-15T12:00:00.000Z',
        });
        expect(first.releasedAt).toBeUndefined();
        expect(second.entries).toBeUndefined();
        expect(second.criteria).toEqual([]);
    });

    it('submits the review with the RPC’s parameter names', async () => {
        const { adapter, rpc } = fakeClient({ data: '2026-12-15T12:00:00.000Z', error: null });
        const entries = [{ criterionId: 'c1', levelId: 'l1', comment: '' }];
        expect(await adapter.submit('pa1', entries, 'Good')).toBe('2026-12-15T12:00:00.000Z');
        expect(rpc).toHaveBeenCalledWith('submit_my_peer_review', {
            p_assignment_id: 'pa1',
            p_entries: entries,
            p_overall_comment: 'Good',
        });
        const failing = fakeClient({ data: null, error: { message: 'unknown level' } });
        await expect(failing.adapter.submit('pa1', entries, '')).rejects.toThrow('unknown level');
    });

    it('maps received reviews, leaving the name out when there is none', async () => {
        const { adapter } = fakeClient({
            data: [
                {
                    id: 'pr_pa1',
                    student_id: 's1',
                    rubric_id: 'r1',
                    rubric_name: 'Essay',
                    round: 1,
                    entries: [],
                    overall_comment: 'Good work',
                    graded_at: '2026-12-15T12:00:00.000Z',
                    released_at: '2026-12-15T13:00:00.000Z',
                    reviewer_name: null,
                },
                { id: 'pr_pa2', student_id: 's1', reviewer_name: 'Anna', entries: 'bad' },
            ],
            error: null,
        });
        const [anonymous, named] = await adapter.listReceived();
        expect(anonymous.reviewerName).toBeUndefined();
        expect(anonymous.overallComment).toBe('Good work');
        expect(named.reviewerName).toBe('Anna');
        expect(named.entries).toEqual([]);
    });
});
