/**
 * EssayAdapter — lightweight student-facing Supabase client.
 *
 * Created from the credentials embedded in the EssayAssignment URL, so it runs
 * entirely outside AppProvider and the teacher's StorageSync session.
 * One instance per essay page load; not a singleton.
 *
 * Session strategy (checked in order):
 *  1. rm_student_auth:<assignmentKey>  — set by the anonymous/email-gate flow on this page
 *  2. Default key                      — set by the student portal login (Option A flow)
 * The first client that has a session with a real email wins.
 *
 * The isolated storageKey and the persisted email are both scoped to assignmentKey
 * (the assignment's teacherKey) so a session/email typed for one essay assignment
 * never bleeds into a different assignment opened later in the same browser.
 */

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { EssayAssignment, EssayAssignmentContent } from '../../types';
import type { SyncResult } from './types';
import { carryOverLegacySession, hasConfiguredProject, hostOf, isAllowedSupabaseUrl } from './trustedSupabaseUrl';

export type FetchContentResult =
    | { ok: true; data: EssayAssignmentContent }
    | { ok: false; reason: 'not_open'; opensAt: string | null }
    | { ok: false; reason: 'unauthenticated' | 'not_found' | 'expired' | 'network' | 'invalid_response' };

export interface EssaySubmissionPayload {
    id: string;
    assignmentId: string; // = assignment.teacherKey (the essay_assignments PK)
    studentEmail: string;
    studentUserId: string;
    wordCount: number;
    submittedAt: string;
    storagePath: string;
}

export class EssayAdapter {
    /** Isolated client used for anonymous/email-gate auth (storageKey: rm_student_auth:<assignmentKey>) */
    private client: SupabaseClient;
    /**
     * Second client using the default Supabase storage key.
     * Reads the portal session if the student logged in via the student portal before
     * entering SEB. No custom storageKey so it shares the token with the portal app.
     */
    private portalClient: SupabaseClient | null;
    private supabaseUrl: string;
    private supabaseAnonKey: string;
    private studentEmailKey: string;

    /** @param assignmentKey Scopes the session/email storage to one essay assignment (its teacherKey). */
    constructor(supabaseUrl: string, supabaseAnonKey: string, assignmentKey: string) {
        if (!isAllowedSupabaseUrl(supabaseUrl)) throw new Error('Untrusted Supabase URL');
        this.supabaseUrl = supabaseUrl;
        this.supabaseAnonKey = supabaseAnonKey;
        this.studentEmailKey = `rm_student_email:${assignmentKey}`;
        const storageKey = `rm_student_auth:${hostOf(supabaseUrl)}:${assignmentKey}`;
        carryOverLegacySession(`rm_student_auth:${assignmentKey}`, storageKey, supabaseUrl);
        this.client = createClient(supabaseUrl, supabaseAnonKey, {
            // Persist session so OAuth callbacks survive the page redirect.
            // Uses an isolated, per-assignment storageKey to avoid conflicting with the
            // teacher's session and with sessions from other essay assignments. The host is part of
            // the key so a session issued by one project is never read by a client aimed at another.
            auth: {
                persistSession: true,
                autoRefreshToken: true,
                storageKey,
            },
        });
        // No custom storageKey → reads the default Supabase token written by the portal login. That key
        // is derived from the URL, so it is only opened on a device configured for this very project.
        this.portalClient = hasConfiguredProject()
            ? createClient(supabaseUrl, supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true } })
            : null;
    }

    /** The isolated client used for student auth — for diagnostics (e.g. clientLogger). */
    getClient(): SupabaseClient {
        return this.client;
    }

    /**
     * Returns the active session from whichever client has one.
     * rm_student_auth is preferred; the portal session (default key) is the fallback.
     * Anonymous sessions (no email) are skipped so they don't suppress the email gate.
     */
    private async getActiveSession() {
        const [
            {
                data: { session: isolated },
            },
            {
                data: { session: portal },
            },
        ] = await Promise.all([
            this.client.auth.getSession(),
            this.portalClient ? this.portalClient.auth.getSession() : { data: { session: null } },
        ]);

        // Prefer a verified (email-carrying) session from either client over an anonymous one.
        // This ensures a stale anonymous rm_student_auth token never masks a valid portal login.
        if (isolated?.user.email) return { session: isolated, source: 'isolated' as const };
        // portalClient has no custom storageKey, so it also picks up a teacher's session from
        // the main app on the same origin — an email alone doesn't prove it's a student. Confirm
        // role='student' via profiles before trusting it to auto-bypass the email gate.
        if (portal?.user.email && (await this.isStudentRole(portal.user.id))) {
            return { session: portal, source: 'portal' as const };
        }
        // Anonymous isolated session (set after the email gate) — valid for submission, no email.
        if (isolated) return { session: isolated, source: 'isolated' as const };

        return null;
    }

    private async isStudentRole(userId: string): Promise<boolean> {
        if (!this.portalClient) return false;
        const { data, error } = await this.portalClient.from('profiles').select('role').eq('id', userId).single();
        return !error && data?.role === 'student';
    }

    // ── Auth ─────────────────────────────────────────────────────────────────

    /** Send a one-time password to the student's email */
    async sendOtp(email: string): Promise<SyncResult> {
        const { error } = await this.client.auth.signInWithOtp({ email });
        return error ? { success: false, error: error.message } : { success: true };
    }

    /** Verify the OTP and sign the student in. Returns their Supabase user ID. */
    async verifyOtp(email: string, token: string): Promise<{ userId: string | null; error?: string }> {
        const { data, error } = await this.client.auth.verifyOtp({ email, token, type: 'email' });
        if (error || !data.session) return { userId: null, error: error?.message ?? 'Verification failed' };
        return { userId: data.session.user.id };
    }

    /** OAuth — redirects to Google, then back to the current page URL. */
    async signInWithGoogle(): Promise<{ error?: string }> {
        const { error } = await this.client.auth.signInWithOAuth({
            provider: 'google',
            options: { redirectTo: window.location.href },
        });
        return error ? { error: error.message } : {};
    }

    /** OAuth — Microsoft personal accounts. */
    async signInWithMicrosoftPersonal(): Promise<{ error?: string }> {
        const { error } = await this.client.auth.signInWithOAuth({
            provider: 'azure',
            options: {
                redirectTo: window.location.href,
                scopes: 'openid profile email',
                queryParams: { domain_hint: 'consumers' },
            },
        });
        return error ? { error: error.message } : {};
    }

    /** OAuth — Microsoft school / work (Azure AD). */
    async signInWithAzureAD(): Promise<{ error?: string }> {
        const { error } = await this.client.auth.signInWithOAuth({
            provider: 'azure',
            options: {
                redirectTo: window.location.href,
                scopes: 'openid profile email',
                queryParams: { domain_hint: 'organizations' },
            },
        });
        return error ? { error: error.message } : {};
    }

    /**
     * Sign in anonymously so the student gets a valid JWT without any OTP or OAuth flow.
     * The student-provided email is not verified — it is stored in the submission row only.
     * Requires "Allow anonymous sign-ins" to be enabled in the Supabase project settings.
     */
    async signInAnonymously(email: string): Promise<{ userId: string | null; error?: string; code?: string }> {
        const { data, error } = await this.client.auth.signInAnonymously();
        if (error || !data.session)
            return { userId: null, error: error?.message ?? 'Anonymous sign-in failed', code: error?.code };
        localStorage.setItem(this.studentEmailKey, email);
        return { userId: data.session.user.id };
    }

    /**
     * Clears the persisted email after a submission completes. The anonymous session
     * itself (rm_student_auth) is left alone — it may still be needed to view a locked
     * submission — but without this, a stale email would auto-bypass the email gate on
     * a different essay link opened later in the same browser, misattributing it.
     */
    clearStoredEmail(): void {
        localStorage.removeItem(this.studentEmailKey);
    }

    /**
     * Get the current session. Checks rm_student_auth first, then the portal session.
     * Real (non-anonymous) accounts return their verified email. Anonymous sessions have
     * no email on the JWT, so fall back to the value stored by signInAnonymously — without
     * this, a remount would restore the session but not the email, re-showing the gate.
     */
    async getAccessToken(): Promise<string | null> {
        return (await this.getActiveSession())?.session.access_token ?? null;
    }

    async getSession(): Promise<{ userId: string | null; email: string | null }> {
        const active = await this.getActiveSession();
        if (!active) return { userId: null, email: null };
        const email =
            active.session.user.email ??
            (active.source === 'isolated' ? localStorage.getItem(this.studentEmailKey) : null);
        return {
            userId: active.session.user.id,
            email,
        };
    }

    // ── Submission ───────────────────────────────────────────────────────────

    /**
     * Submit the essay via the server-side Edge Function.
     * The function validates expiry, word-count limits, and duplicate submissions
     * before writing to Storage + essay_submissions, so these checks cannot be
     * bypassed by a client-side patch.
     */
    async submitEssay(
        assignment: EssayAssignment,
        submissionId: string,
        html: string,
        studentEmail: string,
        _studentUserId: string,
        wordCount: number
    ): Promise<SyncResult> {
        const active = await this.getActiveSession();
        if (!active) return { success: false, error: 'Not authenticated' };
        const session = active.session;

        let response: Response;
        try {
            response = await fetch(`${this.supabaseUrl}/functions/v1/submit-essay`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${session.access_token}`,
                    apikey: this.supabaseAnonKey,
                },
                body: JSON.stringify({
                    assignmentId: assignment.teacherKey,
                    submissionId,
                    htmlContent: html,
                    studentEmail,
                    wordCount,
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

    /** Fetch full assignment content from the get-essay-assignment edge function. */
    async fetchAssignmentContent(assignmentId: string): Promise<FetchContentResult> {
        const active = await this.getActiveSession();
        if (!active) return { ok: false, reason: 'unauthenticated' };

        let response: Response;
        try {
            response = await fetch(`${this.supabaseUrl}/functions/v1/get-essay-assignment`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${active.session.access_token}`,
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
        return data ? { ok: true, data } : { ok: false, reason: 'invalid_response' };
    }
}
