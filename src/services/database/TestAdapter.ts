/**
 * TestAdapter — lightweight student-facing Supabase client for the test share-link flow.
 *
 * Created from the credentials embedded in the TestAssignmentPayload URL, so it runs
 * entirely outside AppProvider and the teacher's StorageSync session. One instance
 * per test page load; not a singleton.
 *
 * Simpler than EssayAdapter: a test assignment link is already minted 1:1 per
 * student (test_assignments has one row per student), so there's no shared-link
 * identity to disambiguate and no email gate — just a silent anonymous sign-in.
 * Uses an isolated storageKey so it can never collide with the essay flow's
 * rm_student_auth session.
 */

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { ProctorEvent, TestAnswer, TestAssignmentContent, StaircaseStep } from '../../types';
import type { SyncResult } from './types';
import { carryOverLegacySession, hostOf, isAllowedSupabaseUrl } from './trustedSupabaseUrl';
import type { NextPlacementQuestionResult } from '../../utils/placementGenerator';

export type NextPlacementQuestionOutcome =
    { ok: true; data: NextPlacementQuestionResult } | { ok: false; error: string };

export type FetchTestContentResult =
    | { ok: true; data: TestAssignmentContent }
    | { ok: false; reason: 'not_open'; opensAt: string | null }
    | { ok: false; reason: 'unauthenticated' | 'not_found' | 'expired' | 'network' | 'invalid_response' };

const REQUEST_TIMEOUT_MS = 15_000;

/** Narrows an edge-function response body before it's trusted as TestAssignmentContent. */
function isTestAssignmentContent(data: unknown): data is TestAssignmentContent {
    if (!data || typeof data !== 'object') return false;
    const d = data as Record<string, unknown>;
    return (
        typeof d.testId === 'string' &&
        typeof d.studentId === 'string' &&
        !!d.test &&
        typeof d.test === 'object' &&
        Array.isArray((d.test as Record<string, unknown>).questions)
    );
}

/** Narrows a next-placement-question response body before it's trusted — a malformed 2xx must not be reported as success. */
function isNextPlacementQuestionResult(data: unknown): data is NextPlacementQuestionResult {
    if (!data || typeof data !== 'object') return false;
    const d = data as Record<string, unknown>;
    if (d.done === true) {
        return typeof d.finalLevel === 'string' && typeof d.questionsAsked === 'number';
    }
    if (d.done === false) {
        const q = d.question as Record<string, unknown> | undefined;
        return (
            !!q &&
            typeof q === 'object' &&
            typeof q.id === 'string' &&
            typeof q.type === 'string' &&
            typeof q.prompt === 'string' &&
            typeof q.points === 'number' &&
            typeof d.cefrLevel === 'string' &&
            typeof d.eloAnchor === 'number' &&
            typeof d.questionsAsked === 'number'
        );
    }
    return false;
}

export class TestAdapter {
    private client: SupabaseClient;
    private supabaseUrl: string;
    private supabaseAnonKey: string;

    constructor(supabaseUrl: string, supabaseAnonKey: string) {
        if (!isAllowedSupabaseUrl(supabaseUrl)) throw new Error('Untrusted Supabase URL');
        this.supabaseUrl = supabaseUrl;
        this.supabaseAnonKey = supabaseAnonKey;
        const storageKey = `rm_student_test_auth:${hostOf(supabaseUrl)}`;
        carryOverLegacySession('rm_student_test_auth', storageKey, supabaseUrl);
        this.client = createClient(supabaseUrl, supabaseAnonKey, {
            auth: { persistSession: true, autoRefreshToken: true, storageKey },
        });
    }

    /** fetch() with a hard timeout — a stalled edge-function connection must not leave the student stuck indefinitely, especially mid-timed-exam. */
    private async fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
        try {
            return await fetch(url, { ...init, signal: controller.signal });
        } finally {
            clearTimeout(timer);
        }
    }

    /** The client used for auth/queries — for diagnostics (e.g. clientLogger). */
    getClient(): SupabaseClient {
        return this.client;
    }

    /** Reuses an existing session if present; otherwise signs in anonymously. */
    async ensureSession(): Promise<{ ok: boolean; error?: string; code?: string }> {
        const {
            data: { session },
        } = await this.client.auth.getSession();
        if (session) return { ok: true };
        const { error } = await this.client.auth.signInAnonymously();
        if (!error) return { ok: true };
        return error.code ? { ok: false, error: error.message, code: error.code } : { ok: false, error: error.message };
    }

    /** Fetch full test content from the get-test-assignment edge function. */
    async fetchAssignmentContent(assignmentId: string): Promise<FetchTestContentResult> {
        const {
            data: { session },
        } = await this.client.auth.getSession();
        if (!session) return { ok: false, reason: 'unauthenticated' };

        let response: Response;
        try {
            response = await this.fetchWithTimeout(`${this.supabaseUrl}/functions/v1/get-test-assignment`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${session.access_token}`,
                    apikey: this.supabaseAnonKey,
                },
                body: JSON.stringify({ assignmentId }),
            });
        } catch {
            return { ok: false, reason: 'network' };
        }

        if (response.status === 404) return { ok: false, reason: 'not_found' };
        if (response.status === 410) return { ok: false, reason: 'expired' };
        if (response.status === 423) {
            const body = (await response.json().catch(() => null)) as { opensAt?: unknown } | null;
            return { ok: false, reason: 'not_open', opensAt: typeof body?.opensAt === 'string' ? body.opensAt : null };
        }
        if (!response.ok) return { ok: false, reason: 'invalid_response' };

        const data = await response.json().catch(() => null);
        return isTestAssignmentContent(data) ? { ok: true, data } : { ok: false, reason: 'invalid_response' };
    }

    /**
     * Submit the test via the server-side edge function. The function validates
     * expiry and duplicate submissions before writing to student_tests, so these
     * checks cannot be bypassed by a client-side patch.
     */
    async submitTest(
        assignmentId: string,
        submissionId: string,
        answers: TestAnswer[],
        startedAt: string,
        submittedAt: string,
        events?: ProctorEvent[],
        sectionPath?: string[],
        levelPath?: StaircaseStep[],
        testVersion?: string
    ): Promise<SyncResult> {
        const {
            data: { session },
        } = await this.client.auth.getSession();
        if (!session) return { success: false, error: 'Not authenticated' };

        let response: Response;
        try {
            response = await this.fetchWithTimeout(`${this.supabaseUrl}/functions/v1/submit-test`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${session.access_token}`,
                    apikey: this.supabaseAnonKey,
                },
                body: JSON.stringify({
                    assignmentId,
                    submissionId,
                    answers,
                    startedAt,
                    submittedAt,
                    events,
                    sectionPath,
                    levelPath,
                    testVersion,
                }),
            });
        } catch (err) {
            return { success: false, error: `Network error: ${String(err)}` };
        }

        if (!response.ok) {
            const body = await response.json().catch(() => ({ error: `Server error ${response.status}` }));
            return { success: false, error: body.error ?? `Server error ${response.status}` };
        }

        return { success: true };
    }

    /**
     * Draws (or re-serves, on resume) the next question for a generator-engine placement run
     * (roadmap 27.1). Server-authoritative: scores `previousResponse` against `previousQuestionId`,
     * updates level/Elo state, and returns the next pick — call with neither argument on first
     * load/resume, and with both after every answer.
     */
    async nextPlacementQuestion(
        assignmentId: string,
        previousQuestionId?: string,
        previousResponse?: string
    ): Promise<NextPlacementQuestionOutcome> {
        const {
            data: { session },
        } = await this.client.auth.getSession();
        if (!session) return { ok: false, error: 'Not authenticated' };

        let response: Response;
        try {
            response = await this.fetchWithTimeout(`${this.supabaseUrl}/functions/v1/next-placement-question`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${session.access_token}`,
                    apikey: this.supabaseAnonKey,
                },
                body: JSON.stringify({ assignmentId, previousQuestionId, previousResponse }),
            });
        } catch (err) {
            return { ok: false, error: `Network error: ${String(err)}` };
        }

        const body = await response.json().catch(() => null);
        if (!response.ok || !body) {
            return { ok: false, error: body?.error ?? `Server error ${response.status}` };
        }
        if (!isNextPlacementQuestionResult(body)) {
            return { ok: false, error: 'Unexpected response from server' };
        }
        return { ok: true, data: body };
    }
}
