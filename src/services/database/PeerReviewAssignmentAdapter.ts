import type { SupabaseClient } from '@supabase/supabase-js';
import { storageSync } from './StorageSync';
import type {
    MyPeerReviewAssignment,
    PeerReviewAssignment,
    PeerReviewCriterionOutline,
    ReceivedPeerReview,
    ScoreEntry,
} from '../../types';

type Row = Record<string, unknown>;
type EntryRow = Pick<ScoreEntry, 'criterionId' | 'levelId' | 'comment'>;

function str(value: unknown): string {
    return typeof value === 'string' ? value : '';
}

function optStr(value: unknown): string | undefined {
    return typeof value === 'string' && value !== '' ? value : undefined;
}

function rows(value: unknown): Row[] {
    return Array.isArray(value) ? value.filter((r): r is Row => !!r && typeof r === 'object') : [];
}

function entries(value: unknown): EntryRow[] {
    return rows(value).map((e) => ({
        criterionId: str(e.criterionId),
        levelId: typeof e.levelId === 'string' ? e.levelId : null,
        comment: str(e.comment),
    }));
}

function criteria(value: unknown): PeerReviewCriterionOutline[] {
    return rows(value).map((c) => ({
        id: str(c.id),
        title: str(c.title),
        description: str(c.description),
        levels: rows(c.levels).map((l) => ({ id: str(l.id), label: str(l.label), description: str(l.description) })),
    }));
}

function toAssignment(r: Row): PeerReviewAssignment {
    return {
        id: str(r.id),
        rubricId: str(r.rubric_id),
        reviewerStudentId: str(r.reviewer_student_id),
        revieweeStudentId: str(r.reviewee_student_id),
        round: typeof r.round === 'number' ? r.round : 1,
        anonymous: r.anonymous !== false,
        instructions: optStr(r.instructions),
        dueAt: optStr(r.due_at),
        createdAt: optStr(r.created_at),
    };
}

function throwIfError(error: { message: string } | null): void {
    if (error) throw new Error(error.message);
}

/**
 * Peer review assignments (#1521, migration 124). A teacher reads and writes their own rows through
 * RLS; a student only reaches them through the SECURITY DEFINER RPCs, which never hand out another
 * student's id. Both use the app's signed-in client, so this is only available while connected.
 */
export class PeerReviewAssignmentAdapter {
    constructor(private readonly client: SupabaseClient) {}

    static connected(): PeerReviewAssignmentAdapter | null {
        if (!storageSync.isConnected()) return null;
        const client = storageSync.adapter.getClient();
        return client ? new PeerReviewAssignmentAdapter(client) : null;
    }

    async listForRubric(rubricId: string): Promise<PeerReviewAssignment[]> {
        const { data, error } = await this.client
            .from('peer_review_assignments')
            .select('*')
            .eq('rubric_id', rubricId)
            .order('round')
            .order('created_at')
            .limit(5000);
        throwIfError(error);
        return rows(data).map(toAssignment);
    }

    async save(ownerId: string, assignments: PeerReviewAssignment[]): Promise<void> {
        if (assignments.length === 0) return;
        const { error } = await this.client.from('peer_review_assignments').upsert(
            assignments.map((a) => ({
                id: a.id,
                owner_id: ownerId,
                rubric_id: a.rubricId,
                reviewer_student_id: a.reviewerStudentId,
                reviewee_student_id: a.revieweeStudentId,
                round: a.round,
                anonymous: a.anonymous,
                instructions: a.instructions?.trim() || null,
                due_at: a.dueAt ?? null,
            })),
            { onConflict: 'id' }
        );
        throwIfError(error);
    }

    async remove(ids: string[]): Promise<void> {
        if (ids.length === 0) return;
        const { error } = await this.client.from('peer_review_assignments').delete().in('id', ids);
        throwIfError(error);
    }

    /**
     * Shows submitted reviews to their reviewees. Server-side, so only peerReleasedAt changes: an
     * upsert of the local copy could overwrite a newer version the reviewer sent meanwhile. The
     * updated rows come back through Realtime. Resolves to the ids that were released.
     */
    async release(reviewIds: string[]): Promise<string[]> {
        if (reviewIds.length === 0) return [];
        const { data, error } = await this.client.rpc('release_peer_reviews', { p_review_ids: reviewIds });
        throwIfError(error);
        return Array.isArray(data) ? data.filter((id): id is string => typeof id === 'string') : [];
    }

    async listMine(): Promise<MyPeerReviewAssignment[]> {
        const { data, error } = await this.client.rpc('get_my_peer_review_assignments');
        throwIfError(error);
        return rows(data).map((r) => ({
            id: str(r.id),
            reviewerStudentId: str(r.reviewer_student_id),
            rubricName: str(r.rubric_name),
            criteria: criteria(r.criteria),
            revieweeName: str(r.reviewee_name),
            round: typeof r.round === 'number' ? r.round : 1,
            anonymous: r.anonymous !== false,
            instructions: optStr(r.instructions),
            dueAt: optStr(r.due_at),
            entries: Array.isArray(r.entries) ? entries(r.entries) : undefined,
            overallComment: optStr(r.overall_comment),
            submittedAt: optStr(r.submitted_at),
            releasedAt: optStr(r.released_at),
        }));
    }

    /** Sends (or replaces) the review; resolves to the server's timestamp for it. */
    async submit(assignmentId: string, review: EntryRow[], overallComment: string): Promise<string> {
        const { data, error } = await this.client.rpc('submit_my_peer_review', {
            p_assignment_id: assignmentId,
            p_entries: review,
            p_overall_comment: overallComment,
        });
        throwIfError(error);
        return str(data);
    }

    async listReceived(): Promise<ReceivedPeerReview[]> {
        const { data, error } = await this.client.rpc('get_my_received_peer_reviews');
        throwIfError(error);
        return rows(data).map((r) => ({
            id: str(r.id),
            studentId: str(r.student_id),
            rubricId: str(r.rubric_id),
            rubricName: str(r.rubric_name),
            round: typeof r.round === 'number' ? r.round : 1,
            entries: entries(r.entries),
            overallComment: str(r.overall_comment),
            gradedAt: optStr(r.graded_at),
            releasedAt: optStr(r.released_at),
            reviewerName: optStr(r.reviewer_name),
        }));
    }
}
