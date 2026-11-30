import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { storageSync } from './StorageSync';
import { isAllowedSupabaseUrl } from './trustedSupabaseUrl';
import type {
    CefrLevel,
    LiveWritingFinalText,
    LiveWritingJoin,
    LiveWritingParticipant,
    LiveWritingRosterEntry,
    LiveWritingRoundLogEntry,
    LiveWritingSelfRating,
    LiveWritingSession,
    LiveWritingSessionStatus,
    LiveWritingTimerSnapshot,
    LiveWritingTimerState,
    LiveWritingVoteChoice,
    LiveWritingVoteResult,
    LiveWritingVoteState,
} from '../../types';

export interface LiveWritingProgressRow {
    participantId: string;
    displayName: string;
    wordCount: number;
    /** Early vocabulary estimate only; never a grade and never aggregated. */
    cefrEstimate?: CefrLevel;
    handedInAt?: string;
}

export interface LiveWritingStudentState {
    sessionId: string;
    participantId: string;
    displayName: string;
    sessionTitle: string;
    status: LiveWritingSessionStatus;
    timerState: LiveWritingTimerState;
    endsAt?: string;
    remainingMs: number;
    serverNow: string;
    currentRound: number;
    roundCount: number;
    minutesPerRound: number;
    minWords: number;
    maxWords?: number;
    prompt: string;
    imagePath?: string;
    /** Resolved public bucket URL, when the teacher attached an image. */
    imageUrl?: string;
    scaffoldEnabled: boolean;
    /** Teacher-authored hints only, and only while the session switch is on. */
    scaffoldPrompts: string[];
    peerVoting: boolean;
    responseRound?: number;
    contentHtml: string;
    wordCount: number;
    /** Early vocabulary estimate; never a grade and never aggregated. */
    cefrEstimate?: CefrLevel;
    handedInAt?: string;
    selfRating?: LiveWritingSelfRating;
    selfNote?: string;
}

export interface LiveWritingSessionInput {
    title: string;
    prompt: string;
    /** Storage object path in the public `live-writing` bucket, never a full URL. */
    imagePath?: string;
    classId: string;
    minutesPerRound: number;
    roundCount: number;
    minWords: number;
    maxWords: number | null;
    scaffoldEnabled: boolean;
    scaffoldPrompts: string[];
    liveLeaderboard: boolean;
    lockAfterStart: boolean;
    peerVoting: boolean;
    portalJoin: boolean;
}

export type LiveWritingSessionPatch = Partial<LiveWritingSessionInput> & {
    status?: LiveWritingSessionStatus;
    currentRound?: number;
    votesOpen?: boolean;
};

type Row = Record<string, unknown>;

function asRows(data: unknown): Row[] {
    return Array.isArray(data) ? (data as Row[]) : [];
}

function firstRow(data: unknown): Row {
    return (asRows(data)[0] ?? {}) as Row;
}

function text(value: unknown, fallback = ''): string {
    return typeof value === 'string' ? value : fallback;
}

function optionalText(value: unknown): string | undefined {
    return typeof value === 'string' && value !== '' ? value : undefined;
}

function number(value: unknown, fallback = 0): number {
    return typeof value === 'number' ? value : fallback;
}

function optionalNumber(value: unknown): number | undefined {
    return typeof value === 'number' ? value : undefined;
}

function bool(value: unknown, fallback = false): boolean {
    return typeof value === 'boolean' ? value : fallback;
}

function mapSession(row: Row): LiveWritingSession {
    return {
        id: text(row.id),
        classId: text(row.class_id),
        title: text(row.title),
        prompt: text(row.prompt),
        imagePath: optionalText(row.image_path),
        status: text(row.status, 'draft') as LiveWritingSessionStatus,
        joinCode: text(row.join_code),
        joinCodeExpiresAt: optionalText(row.join_code_expires_at),
        roundCount: number(row.round_count, 1),
        currentRound: number(row.current_round, 1),
        minutesPerRound: number(row.minutes_per_round, 10),
        minWords: number(row.min_words),
        maxWords: optionalNumber(row.max_words),
        scaffoldEnabled: bool(row.scaffold_enabled, true),
        scaffoldPrompts: Array.isArray(row.scaffold_prompts)
            ? row.scaffold_prompts.filter((p): p is string => typeof p === 'string')
            : [],
        liveLeaderboard: bool(row.live_leaderboard, true),
        lockAfterStart: bool(row.lock_after_start),
        peerVoting: bool(row.peer_voting, true),
        portalJoin: bool(row.portal_join),
        votesOpen: bool(row.votes_open),
        timerState: text(row.timer_state, 'idle') as LiveWritingTimerState,
        timerEndsAt: optionalText(row.timer_ends_at),
        timerRemainingMs: number(row.timer_remaining_ms),
        showProgressBoard: bool(row.show_progress_board, true),
        createdAt: text(row.created_at),
        updatedAt: text(row.updated_at),
        startedAt: optionalText(row.started_at),
        endedAt: optionalText(row.ended_at),
    };
}

function mapTimer(row: Row): LiveWritingTimerSnapshot {
    return {
        status: text(row.status, 'lobby') as LiveWritingSessionStatus,
        timerState: text(row.timer_state, 'idle') as LiveWritingTimerState,
        endsAt: optionalText(row.timer_ends_at),
        remainingMs: number(row.timer_remaining_ms),
        serverNow: text(row.server_now),
        currentRound: number(row.current_round, 1),
        roundCount: number(row.round_count, 1),
        minutesPerRound: number(row.minutes_per_round, 10),
        showProgressBoard: bool(row.show_progress_board, true),
    };
}

function mapParticipant(row: Row): LiveWritingParticipant {
    return {
        id: text(row.id),
        sessionId: text(row.session_id),
        studentId: text(row.student_id),
        displayName: text(row.display_name),
        joinedAt: text(row.joined_at),
        lastSeenAt: text(row.last_seen_at),
    };
}

function mapStudentState(row: Row): LiveWritingStudentState {
    return {
        sessionId: text(row.session_id),
        participantId: text(row.participant_id),
        displayName: text(row.display_name, 'Student'),
        sessionTitle: text(row.session_title),
        status: text(row.session_status, 'lobby') as LiveWritingSessionStatus,
        timerState: text(row.timer_state, 'idle') as LiveWritingTimerState,
        endsAt: optionalText(row.timer_ends_at),
        remainingMs: number(row.timer_remaining_ms),
        serverNow: text(row.server_now),
        currentRound: number(row.current_round, 1),
        roundCount: number(row.round_count, 1),
        minutesPerRound: number(row.minutes_per_round, 10),
        minWords: number(row.min_words),
        maxWords: optionalNumber(row.max_words),
        prompt: text(row.prompt),
        imagePath: optionalText(row.image_path),
        scaffoldEnabled: bool(row.scaffold_enabled, false),
        scaffoldPrompts: Array.isArray(row.scaffold_prompts)
            ? row.scaffold_prompts.filter((p): p is string => typeof p === 'string' && p.trim() !== '')
            : [],
        peerVoting: bool(row.peer_voting, true),
        responseRound: optionalNumber(row.response_round_index),
        contentHtml: text(row.content_html),
        wordCount: number(row.word_count),
        cefrEstimate: optionalText(row.cefr_estimate) as CefrLevel | undefined,
        handedInAt: optionalText(row.handed_in_at),
        selfRating: optionalText(row.self_rating) as LiveWritingSelfRating | undefined,
        selfNote: optionalText(row.self_note),
    };
}

function mapVoteState(row: Row): LiveWritingVoteState {
    return {
        status: text(row.session_status, 'lobby') as LiveWritingSessionStatus,
        currentRound: number(row.current_round, 1),
        roundCount: number(row.round_count, 1),
        peerVoting: bool(row.peer_voting, false),
        votesOpen: bool(row.votes_open),
        selfRating: optionalText(row.self_rating) as LiveWritingSelfRating | undefined,
        selfNote: optionalText(row.self_note),
        hasPair: bool(row.has_pair),
        voted: bool(row.voted),
        optionAHtml: optionalText(row.option_a_html),
        optionBHtml: optionalText(row.option_b_html),
        optionAWordCount: number(row.option_a_word_count),
        optionBWordCount: number(row.option_b_word_count),
    };
}

function mapVoteResult(row: Row): LiveWritingVoteResult {
    return {
        participantId: text(row.participant_id),
        displayName: text(row.display_name, 'Student'),
        selfRating: optionalText(row.self_rating) as LiveWritingSelfRating | undefined,
        selfNote: optionalText(row.self_note),
        votedForParticipantId: optionalText(row.voted_for_participant_id),
        votedForName: optionalText(row.voted_for_name),
        votesReceived: number(row.votes_received),
        hasPair: bool(row.has_pair),
    };
}

function mapFinalText(row: Row): LiveWritingFinalText {
    return {
        participantId: text(row.participant_id),
        studentId: text(row.student_id),
        displayName: text(row.display_name, 'Student'),
        contentHtml: text(row.content_html),
        wordCount: number(row.word_count),
        cefrEstimate: optionalText(row.cefr_estimate) as CefrLevel | undefined,
        selfRating: optionalText(row.self_rating) as LiveWritingSelfRating | undefined,
        selfNote: optionalText(row.self_note),
        votesReceived: number(row.votes_received),
        hidden: bool(row.final_hidden),
        handedInAt: optionalText(row.handed_in_at),
        gradingAssignmentId: optionalText(row.grading_assignment_id),
        gradingSubmissionId: optionalText(row.grading_submission_id),
    };
}

function handoffId(prefix: string, sessionId: string, participantId: string, roundIndex?: number): string {
    const compact = (value: string) =>
        value
            .replace(/[^a-z0-9]/gi, '')
            .slice(0, 12)
            .toLowerCase();
    return [prefix, compact(sessionId), compact(participantId), roundIndex === undefined ? '' : `r${roundIndex}`]
        .filter(Boolean)
        .join('-');
}

function mapRoundLog(row: Row): LiveWritingRoundLogEntry {
    return {
        id: text(row.log_id),
        roundIndex: number(row.round_index, 1),
        action: text(row.action) as LiveWritingRoundLogEntry['action'],
        detail: row.detail && typeof row.detail === 'object' ? (row.detail as Record<string, unknown>) : {},
        createdAt: text(row.created_at),
    };
}

function throwIfError(error: { message: string } | null): void {
    if (error) throw new Error(error.message);
}

/**
 * Database access for live writing sessions (#1159).
 *
 * Teachers use the signed-in adapter (RLS limits rows to the owner). Students use a throwaway
 * anon client and only ever call the SECURITY DEFINER RPCs — they have no table access at all.
 */
export class LiveWritingAdapter {
    constructor(private readonly client: SupabaseClient) {}

    static forTeacher(): LiveWritingAdapter | null {
        const client = storageSync.adapter.getClient();
        return client ? new LiveWritingAdapter(client) : null;
    }

    /** Portal join uses the persisted portal session, not a throwaway anonymous client. */
    static forPortal(): LiveWritingAdapter | null {
        return LiveWritingAdapter.forTeacher();
    }

    static forStudent(): LiveWritingAdapter | null {
        let saved: { supabaseUrl?: string; supabaseAnonKey?: string } = {};
        try {
            saved = JSON.parse(localStorage.getItem('rm_supabase_config') ?? '{}') as typeof saved;
        } catch {
            saved = {};
        }
        const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined) || saved.supabaseUrl;
        const key = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) || saved.supabaseAnonKey;
        if (!url || !key || !isAllowedSupabaseUrl(url)) return null;
        return new LiveWritingAdapter(
            createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
        );
    }

    async listSessions(): Promise<LiveWritingSession[]> {
        const { data, error } = await this.client
            .from('live_writing_sessions')
            .select('*')
            .order('created_at', { ascending: false });
        throwIfError(error);
        return asRows(data).map(mapSession);
    }

    async getSession(sessionId: string): Promise<LiveWritingSession> {
        const { data, error } = await this.client
            .from('live_writing_sessions')
            .select('*')
            .eq('id', sessionId)
            .single();
        throwIfError(error);
        return mapSession(data as Row);
    }

    async createSession(input: LiveWritingSessionInput): Promise<LiveWritingSession> {
        const { data, error } = await this.client
            .from('live_writing_sessions')
            .insert({
                title: input.title,
                prompt: input.prompt,
                image_path: input.imagePath?.trim() ? input.imagePath.trim() : null,
                class_id: input.classId,
                minutes_per_round: input.minutesPerRound,
                round_count: input.roundCount,
                min_words: input.minWords,
                max_words: input.maxWords,
                scaffold_enabled: input.scaffoldEnabled,
                scaffold_prompts: input.scaffoldPrompts.slice(0, 3),
                live_leaderboard: input.liveLeaderboard,
                lock_after_start: input.lockAfterStart,
                peer_voting: input.peerVoting,
                portal_join: input.portalJoin,
            })
            .select('*')
            .single();
        throwIfError(error);
        return mapSession(data as Row);
    }

    /** Deletes a session and, by the table's cascades, its participants, responses and votes. */
    async deleteSession(sessionId: string): Promise<void> {
        const { error } = await this.client.from('live_writing_sessions').delete().eq('id', sessionId);
        throwIfError(error);
    }

    async updateSession(sessionId: string, patch: LiveWritingSessionPatch): Promise<LiveWritingSession> {
        const row: Row = {};
        if (patch.title !== undefined) row.title = patch.title;
        if (patch.prompt !== undefined) row.prompt = patch.prompt;
        if (patch.imagePath !== undefined)
            row.image_path = patch.imagePath.trim() === '' ? null : patch.imagePath.trim();
        if (patch.classId !== undefined) row.class_id = patch.classId;
        if (patch.minutesPerRound !== undefined) row.minutes_per_round = patch.minutesPerRound;
        if (patch.roundCount !== undefined) row.round_count = patch.roundCount;
        if (patch.minWords !== undefined) row.min_words = patch.minWords;
        if (patch.maxWords !== undefined) row.max_words = patch.maxWords;
        if (patch.scaffoldEnabled !== undefined) row.scaffold_enabled = patch.scaffoldEnabled;
        if (patch.scaffoldPrompts !== undefined) row.scaffold_prompts = patch.scaffoldPrompts.slice(0, 3);
        if (patch.liveLeaderboard !== undefined) row.live_leaderboard = patch.liveLeaderboard;
        if (patch.lockAfterStart !== undefined) row.lock_after_start = patch.lockAfterStart;
        if (patch.peerVoting !== undefined) row.peer_voting = patch.peerVoting;
        if (patch.portalJoin !== undefined) row.portal_join = patch.portalJoin;
        if (patch.status !== undefined) row.status = patch.status;
        if (patch.currentRound !== undefined) row.current_round = patch.currentRound;
        if (patch.votesOpen !== undefined) row.votes_open = patch.votesOpen;

        const { data, error } = await this.client
            .from('live_writing_sessions')
            .update(row)
            .eq('id', sessionId)
            .select('*')
            .single();
        throwIfError(error);
        return mapSession(data as Row);
    }

    /**
     * Uploads a prompt image to the public `live-writing` bucket. The first path segment must be
     * the uploader's uid: that is what the bucket's storage policies check.
     */
    async uploadPromptImage(file: File): Promise<string> {
        const { data, error } = await this.client.auth.getUser();
        throwIfError(error);
        if (!data.user) throw new Error('not_authenticated');
        const extension = (file.name.split('.').pop() ?? '').toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
        const path = `${data.user.id}/${crypto.randomUUID()}.${extension}`;
        const { error: uploadError } = await this.client.storage.from('live-writing').upload(path, file, {
            contentType: file.type || 'image/png',
            upsert: false,
        });
        throwIfError(uploadError);
        return path;
    }

    /** Public URL for a prompt image object path. Full URLs are returned unchanged. */
    promptImageUrl(path: string): string {
        return /^https?:\/\//i.test(path)
            ? path
            : this.client.storage.from('live-writing').getPublicUrl(path).data.publicUrl;
    }

    /**
     * Best-effort cleanup of a replaced image; the session row is the source of truth. A duplicated
     * session shares its object path, so the object goes only once no session still references it —
     * and a failed reference check keeps the file rather than risk deleting a shared prompt image.
     */
    async removePromptImage(path: string): Promise<void> {
        if (!path || /^https?:\/\//i.test(path)) return;
        const { count, error } = await this.client
            .from('live_writing_sessions')
            .select('id', { count: 'exact', head: true })
            .eq('image_path', path);
        if (error || (count ?? 0) > 0) return;
        await this.client.storage.from('live-writing').remove([path]);
    }

    async listParticipants(sessionId: string): Promise<LiveWritingParticipant[]> {
        const { data, error } = await this.client
            .from('live_writing_participants')
            .select('*')
            .eq('session_id', sessionId)
            .order('joined_at', { ascending: true });
        throwIfError(error);
        return asRows(data).map(mapParticipant);
    }

    async roster(code: string): Promise<LiveWritingRosterEntry[]> {
        const { data, error } = await this.client.rpc('live_writing_roster', { p_code: code });
        throwIfError(error);
        return asRows(data).map((row) => ({
            studentId: text(row.student_id),
            name: text(row.name, 'Student'),
        }));
    }

    async join(code: string, studentId: string): Promise<LiveWritingJoin> {
        const { data, error } = await this.client.rpc('join_live_writing_session', {
            p_code: code,
            p_student_id: studentId,
        });
        throwIfError(error);
        const row = firstRow(data);
        return {
            participantId: text(row.participant_id),
            joinToken: text(row.join_token),
            title: text(row.title),
            status: text(row.status, 'lobby') as LiveWritingSessionStatus,
            currentRound: number(row.current_round, 1),
            roundCount: number(row.round_count, 1),
            minutesPerRound: number(row.minutes_per_round, 10),
            minWords: number(row.min_words),
            maxWords: optionalNumber(row.max_words),
            scaffoldEnabled: bool(row.scaffold_enabled, true),
        };
    }

    /**
     * Portal join: the caller's authenticated email resolves the roster row server-side, so a
     * student can never pick someone else's name. Requires `portalJoin` on the session.
     */
    async joinViaPortal(code: string): Promise<LiveWritingJoin> {
        const { data, error } = await this.client.rpc('join_live_writing_portal', { p_code: code });
        throwIfError(error);
        const row = firstRow(data);
        return {
            participantId: text(row.participant_id),
            joinToken: text(row.join_token),
            title: text(row.title),
            status: text(row.status, 'lobby') as LiveWritingSessionStatus,
            currentRound: number(row.current_round, 1),
            roundCount: number(row.round_count, 1),
            minutesPerRound: number(row.minutes_per_round, 10),
            minWords: number(row.min_words),
            maxWords: optionalNumber(row.max_words),
            scaffoldEnabled: bool(row.scaffold_enabled, true),
        };
    }

    async getStudentState(participantId: string, token: string): Promise<LiveWritingStudentState> {
        const { data, error } = await this.client.rpc('get_live_writing_student_state', {
            p_participant_id: participantId,
            p_token: token,
        });
        throwIfError(error);
        const state = mapStudentState(firstRow(data));
        if (state.imagePath) {
            state.imageUrl = /^https?:\/\//i.test(state.imagePath)
                ? state.imagePath
                : this.client.storage.from('live-writing').getPublicUrl(state.imagePath).data.publicUrl;
        }
        return state;
    }

    async saveText(
        participantId: string,
        token: string,
        roundIndex: number,
        contentHtml: string,
        cefrEstimate: CefrLevel | null = null
    ): Promise<{ wordCount: number; savedAt: string }> {
        const { data, error } = await this.client.rpc('save_live_writing_text', {
            p_participant_id: participantId,
            p_token: token,
            p_round_index: roundIndex,
            p_content_html: contentHtml,
            p_cefr_estimate: cefrEstimate,
        });
        throwIfError(error);
        const row = firstRow(data);
        return { wordCount: number(row.word_count), savedAt: text(row.saved_at) };
    }

    async handIn(
        participantId: string,
        token: string,
        roundIndex: number,
        contentHtml: string | null = null,
        cefrEstimate: CefrLevel | null = null
    ): Promise<string> {
        const { data, error } = await this.client.rpc('hand_in_live_writing', {
            p_participant_id: participantId,
            p_token: token,
            p_round_index: roundIndex,
            p_content_html: contentHtml,
            p_cefr_estimate: cefrEstimate,
        });
        throwIfError(error);
        return text(firstRow(data).handed_in_at);
    }

    async selfCheck(
        participantId: string,
        token: string,
        roundIndex: number,
        rating: LiveWritingSelfRating,
        note: string
    ): Promise<{ rating: LiveWritingSelfRating; note?: string }> {
        const { data, error } = await this.client.rpc('self_check_live_writing', {
            p_participant_id: participantId,
            p_token: token,
            p_round_index: roundIndex,
            p_rating: rating,
            p_note: note,
        });
        throwIfError(error);
        const row = firstRow(data);
        return {
            rating: text(row.self_rating, rating) as LiveWritingSelfRating,
            note: optionalText(row.self_note),
        };
    }

    async getVoteState(participantId: string, token: string): Promise<LiveWritingVoteState> {
        const { data, error } = await this.client.rpc('get_live_writing_vote_state', {
            p_participant_id: participantId,
            p_token: token,
        });
        throwIfError(error);
        return mapVoteState(firstRow(data));
    }

    async vote(participantId: string, token: string, roundIndex: number, choice: LiveWritingVoteChoice): Promise<void> {
        const { error } = await this.client.rpc('submit_live_writing_vote', {
            p_participant_id: participantId,
            p_token: token,
            p_round_index: roundIndex,
            p_choice: choice,
        });
        throwIfError(error);
    }

    async showFinals(sessionId: string): Promise<void> {
        const { error } = await this.client.rpc('show_live_writing_finals', { p_session_id: sessionId });
        throwIfError(error);
    }

    async getFinals(sessionId: string, roundIndex: number): Promise<LiveWritingFinalText[]> {
        const { data, error } = await this.client.rpc('get_live_writing_finals', {
            p_session_id: sessionId,
            p_round_index: roundIndex,
        });
        throwIfError(error);
        return asRows(data).map(mapFinalText);
    }

    async setFinalHidden(sessionId: string, roundIndex: number, participantId: string, hidden: boolean): Promise<void> {
        const { error } = await this.client.rpc('set_live_writing_text_hidden', {
            p_session_id: sessionId,
            p_round_index: roundIndex,
            p_participant_id: participantId,
            p_hidden: hidden,
        });
        throwIfError(error);
    }

    async replaceFinalText(
        sessionId: string,
        roundIndex: number,
        participantId: string,
        contentHtml: string
    ): Promise<void> {
        const { error } = await this.client.rpc('replace_live_writing_final_text', {
            p_session_id: sessionId,
            p_round_index: roundIndex,
            p_participant_id: participantId,
            p_content_html: contentHtml,
        });
        throwIfError(error);
    }

    /**
     * Hands one finished text to the ordinary essay pipeline. IDs are deterministic, so pressing
     * the button twice reuses the same assignment and submission instead of duplicating work.
     */
    async sendFinalTextToGrading(
        session: LiveWritingSession,
        finalText: LiveWritingFinalText,
        rubricId: string
    ): Promise<{ assignmentId: string; submissionId: string }> {
        if (!rubricId) throw new Error('rubric_required');
        const { data: userData, error: userError } = await this.client.auth.getUser();
        throwIfError(userError);
        if (!userData.user) throw new Error('not_authenticated');

        // The portal lists a submission only when its student_email matches the student's verified
        // account email, so resolve the roster email instead of leaving the row invisible.
        const { data: studentRow, error: studentError } = await this.client
            .from('students')
            .select('data')
            .eq('id', finalText.studentId)
            .maybeSingle();
        throwIfError(studentError);
        const studentData = (studentRow?.data ?? {}) as Row;
        const studentEmail =
            typeof studentData.email === 'string' && studentData.email.trim() !== '' ? studentData.email.trim() : null;

        const assignmentId = handoffId('lw', session.id, finalText.participantId);
        const submissionId = handoffId('lw', session.id, finalText.participantId, session.currentRound);
        const storagePath = `${assignmentId}/${submissionId}.html`;

        const { error: assignmentError } = await this.client.from('essay_assignments').upsert(
            {
                id: assignmentId,
                owner_id: userData.user.id,
                rubric_id: rubricId,
                student_id: finalText.studentId,
                title: session.title.slice(0, 200),
                prompt: session.prompt,
                min_words: null,
                max_words: null,
                time_limit_minutes: null,
                require_seb: false,
                read_only_after_submit: true,
            },
            { onConflict: 'id' }
        );
        throwIfError(assignmentError);

        const { error: uploadError } = await this.client.storage
            .from('essays')
            .upload(storagePath, new Blob([finalText.contentHtml], { type: 'text/html' }), {
                contentType: 'text/html',
                upsert: true,
            });
        throwIfError(uploadError);

        const { data: existing, error: existingError } = await this.client
            .from('essay_submissions')
            .select('id')
            .eq('id', submissionId)
            .maybeSingle();
        throwIfError(existingError);
        if (existing) {
            const { error: updateError } = await this.client
                .from('essay_submissions')
                .update({
                    word_count: finalText.wordCount,
                    storage_path: storagePath,
                    student_email: studentEmail,
                })
                .eq('id', submissionId);
            throwIfError(updateError);
        } else {
            const { error: submissionError } = await this.client.from('essay_submissions').insert({
                id: submissionId,
                assignment_id: assignmentId,
                student_email: studentEmail,
                student_user_id: null,
                word_count: finalText.wordCount,
                storage_path: storagePath,
            });
            if (submissionError && submissionError.code !== '23505') {
                throw new Error(submissionError.message);
            }
        }

        const { error: markError } = await this.client.rpc('set_live_writing_grading_handoff', {
            p_session_id: session.id,
            p_round_index: session.currentRound,
            p_participant_id: finalText.participantId,
            p_assignment_id: assignmentId,
            p_submission_id: submissionId,
        });
        throwIfError(markError);
        return { assignmentId, submissionId };
    }

    /**
     * Reverses a finals hand-off: clears the marker, then removes the generated essay submission,
     * its assignment and the stored HTML. The text itself stays in the live-writing session.
     */
    async unsendFinalTextFromGrading(session: LiveWritingSession, finalText: LiveWritingFinalText): Promise<void> {
        const assignmentId = finalText.gradingAssignmentId ?? handoffId('lw', session.id, finalText.participantId);
        const submissionId =
            finalText.gradingSubmissionId ?? handoffId('lw', session.id, finalText.participantId, session.currentRound);

        const { error: markError } = await this.client.rpc('clear_live_writing_grading_handoff', {
            p_session_id: session.id,
            p_round_index: session.currentRound,
            p_participant_id: finalText.participantId,
        });
        throwIfError(markError);

        const { error: storageError } = await this.client.storage
            .from('essays')
            .remove([`${assignmentId}/${submissionId}.html`]);
        throwIfError(storageError);

        const { error: submissionError } = await this.client.from('essay_submissions').delete().eq('id', submissionId);
        throwIfError(submissionError);

        // The assignment is shared by every round of a participant (and its submissions cascade),
        // so it may only go once no other round still has a submission under it.
        const { count, error: countError } = await this.client
            .from('essay_submissions')
            .select('id', { count: 'exact', head: true })
            .eq('assignment_id', assignmentId);
        throwIfError(countError);
        if (count === 0) {
            const { error: assignmentError } = await this.client
                .from('essay_assignments')
                .delete()
                .eq('id', assignmentId);
            throwIfError(assignmentError);
        }
    }

    async getVoteResults(sessionId: string, roundIndex: number): Promise<LiveWritingVoteResult[]> {
        const { data, error } = await this.client.rpc('get_live_writing_vote_results', {
            p_session_id: sessionId,
            p_round_index: roundIndex,
        });
        throwIfError(error);
        return asRows(data).map(mapVoteResult);
    }

    async getRoundLog(sessionId: string, roundIndex: number): Promise<LiveWritingRoundLogEntry[]> {
        const { data, error } = await this.client.rpc('get_live_writing_round_log', {
            p_session_id: sessionId,
            p_round_index: roundIndex,
        });
        throwIfError(error);
        return asRows(data).map(mapRoundLog);
    }

    async setVoting(sessionId: string, roundIndex: number, open: boolean): Promise<void> {
        const { error } = await this.client.rpc('set_live_writing_voting', {
            p_session_id: sessionId,
            p_round_index: roundIndex,
            p_open: open,
        });
        throwIfError(error);
    }

    async startWriting(sessionId: string): Promise<LiveWritingTimerSnapshot> {
        const { data, error } = await this.client.rpc('start_live_writing_session', {
            p_session_id: sessionId,
        });
        throwIfError(error);
        return mapTimer(firstRow(data));
    }

    async startRound(sessionId: string, roundIndex: number): Promise<LiveWritingTimerSnapshot> {
        const { data, error } = await this.client.rpc('start_live_writing_round', {
            p_session_id: sessionId,
            p_round_index: roundIndex,
        });
        throwIfError(error);
        return mapTimer(firstRow(data));
    }

    async controlTimer(
        sessionId: string,
        action: 'pause' | 'resume' | 'extend' | 'end_writing' | 'end_session'
    ): Promise<LiveWritingTimerSnapshot> {
        const { data, error } = await this.client.rpc('control_live_writing_timer', {
            p_session_id: sessionId,
            p_action: action,
        });
        throwIfError(error);
        return mapTimer(firstRow(data));
    }

    async getTimer(sessionId: string): Promise<LiveWritingTimerSnapshot> {
        const { data, error } = await this.client.rpc('get_live_writing_timer', {
            p_session_id: sessionId,
        });
        throwIfError(error);
        return mapTimer(firstRow(data));
    }

    async setProgressBoard(sessionId: string, show: boolean): Promise<boolean> {
        const { data, error } = await this.client.rpc('set_live_writing_progress_board', {
            p_session_id: sessionId,
            p_show: show,
        });
        throwIfError(error);
        return data === true;
    }

    /**
     * Word counts only. `content_html` is deliberately never selected: the projector must not be
     * able to show participant text before the finals view is built.
     */
    async fetchProgress(sessionId: string, roundIndex: number): Promise<LiveWritingProgressRow[]> {
        const [participantsResult, responsesResult] = await Promise.all([
            this.client
                .from('live_writing_participants')
                .select('id, display_name')
                .eq('session_id', sessionId)
                .order('joined_at', { ascending: true }),
            this.client
                .from('live_writing_responses')
                .select('participant_id, word_count, cefr_estimate, handed_in_at')
                .eq('session_id', sessionId)
                .eq('round_index', roundIndex),
        ]);
        throwIfError(participantsResult.error);
        throwIfError(responsesResult.error);

        const responses = new Map(asRows(responsesResult.data).map((row) => [text(row.participant_id), row] as const));
        return asRows(participantsResult.data)
            .map((row) => {
                const response = responses.get(text(row.id));
                return {
                    participantId: text(row.id),
                    displayName: text(row.display_name, 'Student'),
                    wordCount: number(response?.word_count),
                    cefrEstimate: optionalText(response?.cefr_estimate) as CefrLevel | undefined,
                    handedInAt: optionalText(response?.handed_in_at),
                };
            })
            .sort((a, b) => b.wordCount - a.wordCount || a.displayName.localeCompare(b.displayName));
    }

    /** Fire-and-forget hint for other screens; polling remains the correctness path. */
    async broadcastSessionEvent(sessionId: string, kind: 'timer' | 'progress' | 'roster'): Promise<void> {
        const channel = this.client.channel(`live-writing:${sessionId}`);
        try {
            await new Promise<void>((resolve) => {
                const timeout = setTimeout(resolve, 1200);
                channel.subscribe((status) => {
                    if (status === 'SUBSCRIBED') {
                        clearTimeout(timeout);
                        resolve();
                    }
                });
            });
            await channel.send({
                type: 'broadcast',
                event: 'session',
                payload: { kind, at: new Date().toISOString() },
            });
        } catch {
            // Realtime is a hint only; the database write and polling remain authoritative.
        } finally {
            void this.client.removeChannel(channel);
        }
    }

    subscribeToSession(sessionId: string, onChange: () => void): () => void {
        const channel = this.client
            .channel(`live-writing:${sessionId}`)
            .on('broadcast', { event: 'session' }, () => onChange())
            .subscribe();
        return () => {
            void this.client.removeChannel(channel);
        };
    }
}
