import { createClient, SupabaseClient, Session, AuthChangeEvent } from '@supabase/supabase-js';
import type { PriorCommentHit } from '../../utils/commentRecall';
import type {
    Rubric,
    Folder,
    RubricVersion,
    Student,
    Class,
    ScoreEntry,
    StudentRubric,
    Attachment,
    GradeScale,
    CommentSnippet,
    AppSettings,
    LinkedStandard,
    CommentBankItem,
    ExportTemplate,
    SelfAssessment,
    SpeakingSession,
    SessionRecording,
    DocumentAnalysisResult,
    EssayAssignment,
    EssaySubmission,
    EssayTemplate,
    GradingTask,
    StudentEssayAssignmentSummary,
    StudentMarkedDocument,
    StudentVisibleMark,
    Test,
    StudentTest,
    TestAssignment,
    StudentTestAssignmentSummary,
    StudentUpcomingAssignment,
    TestAssignmentWindow,
    UserTemplate,
    MarketplaceListing,
    MarketplaceListingKind,
    MarketplaceLivePrompt,
    LiveWritingFocus,
    SchoolYear,
    CefrLevel,
    Message,
    MessageContextType,
    FlashcardDeck,
    FlashcardAssignment,
    FlashcardReview,
    MasteryTarget,
    NewsFlash,
    NewsFlashRead,
    QuestionBankItem,
    DocumentComment,
    DocumentMark,
    NotificationDismissal,
    ComparativeMatchup,
    Scan,
    StaircaseStep,
    TestQuestion,
    MaterialAccess,
} from '../../types';
import type { DatabaseConfig, DbUser, SyncResult } from './types';
import type { TimeAccommodation } from '../../types';
import { parseTimeAccommodation } from '../../utils/timeAccommodation';
import type { ConvergedPlacementSession } from '../../utils/placementRecovery';
import { nanoid } from '../../utils/nanoid';
import { mapLimit } from '../../utils/concurrency';
import { internSnapshots } from '../../utils/snapshotIntern';
import type { IncrementalSpec } from './incrementalSpecs';
import { BATCH_ENTITIES, BATCH_CHUNK_SIZE, isBatchEntity, type BatchSpec } from './batchEntities';
import type { SharedEntry } from '../../utils/materialSharing';

/** A school write that RLS silently filtered to 0 rows (not permitted, or already gone). */
export const SCHOOL_NOT_CHANGED = 'school_not_changed';

/** Postgres `insufficient_privilege`: RLS refused the write. Retrying can never succeed. */
const RLS_REJECTED = '42501';

/**
 * Owner-carrying entities are stored with their ownership in a column, not in the `data` JSON, so
 * a write never ships a second (stale) copy of `ownerId` into the document.
 */
function withoutOwnerId<T extends { ownerId?: string }>(entity: T): T {
    const copy = { ...entity };
    delete copy.ownerId;
    return copy;
}

/**
 * Maps a write to a SyncResult, treating "no error, no rows" as a rejection. PostgREST reports an
 * RLS-filtered UPDATE/DELETE as a success with zero rows, which used to look like a completed
 * write: the row never changed and nothing was ever retried or reported.
 */
function writeResult(error: { message: string; code?: string } | null, rows: unknown[] | null): SyncResult {
    if (error) {
        return error.code === RLS_REJECTED
            ? { success: false, error: error.message, code: 'forbidden' }
            : { success: false, error: error.message };
    }
    if (rows && rows.length === 0) {
        return { success: false, error: 'Write rejected by access rules', code: 'forbidden' };
    }
    return { success: true };
}

/**
 * Ids of my own and co-taught classes and their students — one resolved roster per pull, passed to
 * the fetch methods that narrow to it. `undefined` asks for the whole school.
 */
export interface MyRoster {
    classIds: string[];
    studentIds: string[];
}

/** `in.(…)` filters travel in the URL, so a large roster is split into small id lists. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type LooseQuery = any;

const PAGE_WAVE = 4;
const BATCH_DELETE_CHUNK = 100;
const CHUNK_CONCURRENCY = 4;

function chunkIds(ids: string[], size = 100): string[][] {
    const chunks: string[][] = [];
    for (let i = 0; i < ids.length; i += size) chunks.push(ids.slice(i, i + size));
    return chunks;
}

export class SupabaseAdapter {
    private client: SupabaseClient | null = null;
    private userId: string | null = null;
    private userIsAnonymous = false;
    private onAuthChange: ((user: DbUser | null) => void) | null = null;
    private activeUrl: string | null = null;
    private activeKey: string | null = null;
    private authListenerRegistered = false;

    // ── Auth listener (registered once per client instance) ───────────────────

    private registerAuthListener() {
        if (!this.client || this.authListenerRegistered) return;
        this.authListenerRegistered = true;
        this.client.auth.onAuthStateChange(async (_event: AuthChangeEvent, s: Session | null) => {
            this.userId = s?.user.id ?? null;
            if (this.onAuthChange) {
                if (s) {
                    const profile = await this.fetchMyProfile();
                    const resolved = profile
                        ? { ...profile, email: profile.email ?? s.user.email ?? undefined }
                        : { id: s.user.id, email: s.user.email, role: 'teacher' as const };
                    this.onAuthChange(resolved);
                } else {
                    this.onAuthChange(null);
                }
            }
        });
    }

    // ── Connection ────────────────────────────────────────────────────────────

    /**
     * Initialise the Supabase client for auth/OAuth without signing in anonymously.
     * Call this on app startup so OAuth callbacks and existing sessions are detected.
     */
    async initClient(config: DatabaseConfig): Promise<boolean> {
        try {
            if (!config.supabaseUrl || !config.supabaseAnonKey) return false;
            try {
                new URL(config.supabaseUrl);
            } catch {
                return false;
            }

            // Reuse existing client if config unchanged
            if (this.client && this.activeUrl === config.supabaseUrl && this.activeKey === config.supabaseAnonKey) {
                return true;
            }

            this.client = createClient(config.supabaseUrl, config.supabaseAnonKey, {
                auth: { persistSession: true, autoRefreshToken: true },
            });
            this.activeUrl = config.supabaseUrl;
            this.activeKey = config.supabaseAnonKey;
            this.authListenerRegistered = false;

            // Detect existing session (covers returning OAuth users and email-OTP users)
            const {
                data: { session },
            } = await this.client.auth.getSession();
            if (session) this.userId = session.user.id;

            this.registerAuthListener();
            return true;
        } catch {
            return false;
        }
    }

    /** True if a session is active (real or anonymous). */
    hasSession(): boolean {
        return this.userId !== null && this.client !== null;
    }

    async connect(config: DatabaseConfig): Promise<boolean> {
        try {
            if (!config.supabaseUrl || !config.supabaseAnonKey) return false;
            try {
                new URL(config.supabaseUrl);
            } catch {
                return false;
            }
            if (config.supabaseAnonKey.length < 20) return false;

            // Reuse existing client if config hasn't changed — avoids duplicate GoTrueClient warning
            if (this.client && this.activeUrl === config.supabaseUrl && this.activeKey === config.supabaseAnonKey) {
                const {
                    data: { session },
                } = await this.client.auth.getSession();
                if (session) {
                    this.userId = session.user.id;
                    this.userIsAnonymous = session.user.is_anonymous ?? false;
                    return true;
                }
                // Session lost; sign in anonymously for backward compat
                const { data, error } = await this.client.auth.signInAnonymously();
                if (error || !data.session) return false;
                this.userId = data.session.user.id;
                this.userIsAnonymous = true;
                return true;
            }

            this.client = createClient(config.supabaseUrl, config.supabaseAnonKey, {
                auth: { persistSession: true, autoRefreshToken: true },
            });
            this.activeUrl = config.supabaseUrl;
            this.activeKey = config.supabaseAnonKey;
            this.authListenerRegistered = false;

            // Restore existing session or create anonymous one
            const {
                data: { session },
            } = await this.client.auth.getSession();
            if (session) {
                this.userId = session.user.id;
                this.userIsAnonymous = session.user.is_anonymous ?? false;
            } else {
                const { data, error } = await this.client.auth.signInAnonymously();
                if (error || !data.session) return false;
                this.userId = data.session.user.id;
                this.userIsAnonymous = true;
            }

            this.registerAuthListener();
            return true;
        } catch {
            return false;
        }
    }

    async signInWithEmail(email: string): Promise<{ error?: string }> {
        if (!this.client) return { error: 'Not connected' };
        const { error } = await this.client.auth.signInWithOtp({ email });
        return error ? { error: error.message } : {};
    }

    async verifyOtp(email: string, token: string): Promise<{ error?: string }> {
        if (!this.client) return { error: 'Not connected' };
        const { error } = await this.client.auth.verifyOtp({ email, token, type: 'email' });
        return error ? { error: error.message } : {};
    }

    /** Password login — the alternative students use when OTP email delivery is unreliable. */
    async signInWithPassword(email: string, password: string): Promise<{ error?: string; code?: string }> {
        if (!this.client) return { error: 'Not connected' };
        const { error } = await this.client.auth.signInWithPassword({ email, password });
        return error ? { error: error.message, code: error.code } : {};
    }

    /** Lets a signed-in (non-anonymous) user add or change their own password, so they can skip OTP email next time. */
    async updateMyPassword(password: string): Promise<{ error?: string; code?: string }> {
        if (!this.client) return { error: 'Not connected' };
        if (this.userIsAnonymous) return { error: 'Not signed in' };
        const { error } = await this.client.auth.updateUser({ password });
        return error ? { error: error.message, code: error.code } : {};
    }

    /** Admin-only: sets any account's password and marks its address confirmed (migration 108). */
    async adminSetUserPassword(email: string, password: string, confirmEmail = true): Promise<SyncResult> {
        if (!this.client) return { success: false, error: 'Not connected' };
        const { error } = await this.client.rpc('admin_set_user_password', {
            p_email: email,
            p_password: password,
            p_confirm_email: confirmEmail,
        });
        return error ? { success: false, error: error.message } : { success: true };
    }

    /**
     * Set (or reset) the login password for one of this teacher's own students, via the
     * set-student-password edge function — writing auth.users requires the service-role
     * key, so this can't happen directly from the client.
     */
    async setStudentPassword(studentEmail: string, password: string): Promise<SyncResult> {
        if (!this.client || !this.activeUrl) return { success: false, error: 'Not connected' };
        const {
            data: { session },
        } = await this.client.auth.getSession();
        if (!session) return { success: false, error: 'Not authenticated' };

        let response: Response;
        try {
            response = await fetch(`${this.activeUrl}/functions/v1/set-student-password`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${session.access_token}`,
                    apikey: this.activeKey ?? '',
                },
                body: JSON.stringify({ studentEmail, password }),
            });
        } catch (err) {
            return { success: false, error: `Network error: ${String(err)}` };
        }

        if (!response.ok) {
            const errBody = await response.json().catch(() => ({ error: `Server error ${response.status}` }));
            return { success: false, error: errBody.error ?? `Server error ${response.status}` };
        }
        return { success: true };
    }

    /**
     * Fire-and-forget email notification when a teacher replies to (or starts) a message
     * thread — best-effort, mirrors setStudentPassword's session-token auth pattern rather
     * than GradeStudent's own notify-student-graded call (which sends the anon key as the
     * bearer token, not a real session, and would fail auth server-side).
     */
    async notifyStudentMessage(studentId: string, contextLabel: string | null, bodyPreview: string): Promise<void> {
        if (!this.client || !this.activeUrl) return;
        const {
            data: { session },
        } = await this.client.auth.getSession();
        if (!session) return;
        try {
            await fetch(`${this.activeUrl}/functions/v1/notify-student-message`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${session.access_token}`,
                    apikey: this.activeKey ?? '',
                },
                body: JSON.stringify({
                    studentId,
                    contextLabel,
                    bodyPreview: bodyPreview.slice(0, 200),
                    portalUrl: `${window.location.origin}${window.location.pathname}#/portal/${studentId}`,
                }),
            });
        } catch {
            /* best-effort — silently ignore network errors */
        }
    }

    async notifyStudentGraded(studentId: string, rubricName: string): Promise<void> {
        if (!this.client || !this.activeUrl) return;
        const {
            data: { session },
        } = await this.client.auth.getSession();
        if (!session) return;
        try {
            await fetch(`${this.activeUrl}/functions/v1/notify-student-graded`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${session.access_token}`,
                    apikey: this.activeKey ?? '',
                },
                body: JSON.stringify({
                    studentId,
                    rubricName,
                    portalUrl: `${window.location.origin}${window.location.pathname}#/portal/${studentId}`,
                }),
            });
        } catch {
            /* best-effort — silently ignore network errors */
        }
    }

    async signInWithGoogle(): Promise<{ error?: string }> {
        if (!this.client) return { error: 'Supabase not initialised' };
        const { error } = await this.client.auth.signInWithOAuth({
            provider: 'google',
            options: { redirectTo: window.location.href },
        });
        return error ? { error: error.message } : {};
    }

    async signInWithMicrosoftPersonal(): Promise<{ error?: string }> {
        if (!this.client) return { error: 'Supabase not initialised' };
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

    async signInWithAzureAD(): Promise<{ error?: string }> {
        if (!this.client) return { error: 'Supabase not initialised' };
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

    async signOut(): Promise<void> {
        await this.client?.auth.signOut();
        this.userId = null;
    }

    setAuthChangeListener(cb: (user: DbUser | null) => void) {
        this.onAuthChange = cb;
    }

    // ── Profile management ────────────────────────────────────────────────────

    async fetchMyProfile(): Promise<DbUser | null> {
        if (!this.client || !this.userId) return null;
        const { data, error } = await this.client
            .from('profiles')
            .select('id, email, display_name, role')
            .eq('id', this.userId)
            .single();
        if (error || !data) return null;
        return {
            id: data.id,
            email: data.email ?? undefined,
            displayName: data.display_name ?? undefined,
            role: (data.role as 'admin' | 'teacher' | 'student') ?? 'teacher',
        };
    }

    async updateMyProfile(updates: { displayName?: string }): Promise<SyncResult> {
        if (!this.client || !this.userId) return { success: false, error: 'Not connected' };
        const { error } = await this.client
            .from('profiles')
            .update({ display_name: updates.displayName ?? null })
            .eq('id', this.userId);
        return error ? { success: false, error: error.message } : { success: true };
    }

    async fetchAllProfiles(): Promise<DbUser[]> {
        if (!this.client) return [];
        const { data, error } = await this.client
            .from('profiles')
            .select('id, email, display_name, role')
            .order('created_at', { ascending: true });
        if (error || !data) return [];
        return data.map((p) => ({
            id: p.id,
            email: p.email ?? undefined,
            displayName: p.display_name ?? undefined,
            role: (p.role as 'admin' | 'teacher' | 'student') ?? 'teacher',
        }));
    }

    async updateUserRole(userId: string, role: 'admin' | 'teacher' | 'student'): Promise<SyncResult> {
        if (!this.client) return { success: false, error: 'Not connected' };
        const { error } = await this.client.from('profiles').update({ role }).eq('id', userId);
        return error ? { success: false, error: error.message } : { success: true };
    }

    // ── Schools ───────────────────────────────────────────────────────────────

    async fetchSchools(): Promise<import('../../types').School[]> {
        if (!this.client || !this.userId) return [];
        const { data, error } = await this.client
            .from('schools')
            .select('id, name, created_by, retention_years, created_at')
            .order('name');
        if (error || !data) return [];
        return data.map((s) => ({
            id: s.id,
            name: s.name,
            createdBy: s.created_by ?? undefined,
            retentionYears: s.retention_years ?? 3,
            createdAt: s.created_at,
        }));
    }

    /** Resolve a single school's name without pulling (and ordering) the whole schools table. */
    async fetchSchoolName(schoolId: string): Promise<string | undefined> {
        if (!this.client) return undefined;
        const { data, error } = await this.client.from('schools').select('name').eq('id', schoolId).maybeSingle();
        return error || !data ? undefined : (data.name ?? undefined);
    }

    async createSchool(name: string, retentionYears: number): Promise<import('../../types').School | null> {
        if (!this.client || !this.userId) return null;
        const { data, error } = await this.client
            .from('schools')
            .insert({ name, created_by: this.userId, retention_years: retentionYears })
            .select()
            .single();
        if (error || !data) return null;

        const { error: memberError } = await this.client
            .from('school_members')
            .insert({ school_id: data.id, profile_id: this.userId });
        if (memberError) {
            await this.rollbackSchool(data.id, false);
            return null;
        }

        const { error: profileError } = await this.client
            .from('profiles')
            .update({ school_id: data.id })
            .eq('id', this.userId);
        if (profileError) {
            await this.rollbackSchool(data.id, true);
            return null;
        }

        return {
            id: data.id,
            name: data.name,
            createdBy: data.created_by,
            retentionYears: data.retention_years,
            createdAt: data.created_at,
        };
    }

    async joinSchool(schoolId: string): Promise<SyncResult> {
        if (!this.client || !this.userId) return { success: false, error: 'Not connected' };
        const { error: memberError } = await this.client
            .from('school_members')
            .insert({ school_id: schoolId, profile_id: this.userId });
        if (memberError) return { success: false, error: memberError.message };
        const { error: profileError } = await this.client
            .from('profiles')
            .update({ school_id: schoolId })
            .eq('id', this.userId);
        if (profileError) {
            await this.client.from('school_members').delete().eq('school_id', schoolId).eq('profile_id', this.userId);
            return { success: false, error: profileError.message };
        }
        return { success: true };
    }

    /** Undo a half-created school. Logged when it fails, since that leaves an orphan school row. */
    private async rollbackSchool(schoolId: string, removeMembership: boolean): Promise<void> {
        if (!this.client || !this.userId) return;
        if (removeMembership) {
            await this.client.from('school_members').delete().eq('school_id', schoolId).eq('profile_id', this.userId);
        }
        const result = await this.deleteSchool(schoolId);
        if (!result.success) console.error('[SupabaseAdapter] createSchool rollback failed', schoolId, result.error);
    }

    // RLS hides rows the caller may not change, so a refused update/delete matches 0 rows without an
    // error; selecting the touched ids turns that into a failure the UI can report.
    async updateSchool(schoolId: string, updates: { name?: string; retentionYears?: number }): Promise<SyncResult> {
        if (!this.client) return { success: false, error: 'Not connected' };
        const patch: Record<string, unknown> = {};
        if (updates.name !== undefined) patch.name = updates.name;
        if (updates.retentionYears !== undefined) patch.retention_years = updates.retentionYears;
        const { data, error } = await this.client.from('schools').update(patch).eq('id', schoolId).select('id');
        if (error) return { success: false, error: error.message };
        return data && data.length > 0 ? { success: true } : { success: false, error: SCHOOL_NOT_CHANGED };
    }

    async deleteSchool(schoolId: string): Promise<SyncResult> {
        if (!this.client) return { success: false, error: 'Not connected' };
        const { data, error } = await this.client.from('schools').delete().eq('id', schoolId).select('id');
        if (error) return { success: false, error: error.message };
        return data && data.length > 0 ? { success: true } : { success: false, error: SCHOOL_NOT_CHANGED };
    }

    async fetchSchoolMembers(schoolId: string): Promise<(import('./types').DbUser & { joinedAt: string })[]> {
        if (!this.client) return [];
        const { data, error } = await this.client
            .from('school_members')
            .select('profile_id, created_at, profiles(id, email, display_name, role)')
            .eq('school_id', schoolId);
        if (error || !data) return [];
        return data.map((m) => {
            const p = m.profiles as unknown as {
                id: string;
                email?: string;
                display_name?: string;
                role: string;
            } | null;
            return {
                id: p?.id ?? m.profile_id,
                email: p?.email ?? undefined,
                displayName: p?.display_name ?? undefined,
                role: (p?.role ?? 'teacher') as 'admin' | 'teacher' | 'student',
                joinedAt: m.created_at,
            };
        });
    }

    async removeSchoolMember(schoolId: string, profileId: string): Promise<SyncResult> {
        if (!this.client) return { success: false, error: 'Not connected' };
        const { data: removed, error } = await this.client
            .from('school_members')
            .delete()
            .eq('school_id', schoolId)
            .eq('profile_id', profileId)
            .select('profile_id');
        if (error) return { success: false, error: error.message };
        if (!removed || removed.length === 0) return { success: false, error: SCHOOL_NOT_CHANGED };
        const { error: profileError } = await this.client
            .from('profiles')
            .update({ school_id: null })
            .eq('id', profileId)
            .eq('school_id', schoolId);
        if (profileError) {
            const { error: rollbackError } = await this.client
                .from('school_members')
                .insert({ school_id: schoolId, profile_id: profileId });
            return {
                success: false,
                error: rollbackError
                    ? `${profileError.message}; rollback failed: ${rollbackError.message}`
                    : profileError.message,
            };
        }
        return { success: true };
    }

    async fetchMyProfileWithSchool(): Promise<(import('./types').DbUser & { schoolId?: string }) | null> {
        if (!this.client || !this.userId) return null;
        const { data, error } = await this.client
            .from('profiles')
            .select('id, email, display_name, role, school_id')
            .eq('id', this.userId)
            .single();
        if (error || !data) return null;
        return {
            id: data.id,
            email: data.email ?? undefined,
            displayName: data.display_name ?? undefined,
            role: (data.role as 'admin' | 'teacher' | 'student') ?? 'teacher',
            schoolId: data.school_id ?? undefined,
        };
    }

    disconnect() {
        this.client = null;
        this.userId = null;
        this.activeUrl = null;
        this.activeKey = null;
        this.authListenerRegistered = false;
    }

    isConnected(): boolean {
        return this.client !== null && this.userId !== null;
    }

    getCurrentUserId(): string | null {
        return this.userId;
    }

    /** True when the current session is Supabase's anonymous-sign-in fallback, not a real logged-in user. */
    isAnonymousSession(): boolean {
        return this.userIsAnonymous;
    }

    getClient(): SupabaseClient | null {
        return this.client;
    }

    // ── Site config (anon-readable) ───────────────────────────────────────────

    /**
     * Fetch the list of enabled auth providers from the `site_config` table.
     * Uses `this.client` directly — no session required — so it works on the
     * landing page before the user has signed in.
     * Returns `null` on any error; callers should treat null as "show all" (fail open).
     */
    async fetchAuthProviders(): Promise<string[] | null> {
        if (!this.client) return null;
        try {
            const { data, error } = await this.client
                .from('site_config')
                .select('value')
                .eq('key', 'auth_providers')
                .single();
            if (error || !data) return null;
            return Array.isArray(data.value) ? (data.value as string[]) : null;
        } catch {
            return null;
        }
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    private db() {
        if (!this.client || !this.userId) throw new Error('Not connected');
        return this.client;
    }

    private uid(): string {
        if (!this.userId) throw new Error('Not connected');
        return this.userId;
    }

    // ── Rubrics ───────────────────────────────────────────────────────────────

    async fetchRubrics(): Promise<Rubric[]> {
        // Scoped to owned rows: rubrics_shared_select and rubrics_material_select grant
        // additional RLS visibility (individual / co-teacher / school shares) for
        // fetchSharedMaterials() — an unscoped select here would let those same rows leak
        // into "my rubrics" with owner-only controls.
        const rows = await this.fetchPaged<{ data: Rubric }>(() =>
            this.db()
                .from('rubrics')
                .select('data')
                .eq('owner_id', this.uid())
                .order('created_at', { ascending: false })
                .order('id')
        );
        return rows.map((r) => r.data);
    }

    async upsertRubric(r: Rubric): Promise<SyncResult> {
        const { error } = await this.db().from('rubrics').upsert(
            {
                id: r.id,
                owner_id: this.uid(),
                created_at: r.createdAt,
                updated_at: r.updatedAt,
                data: r,
            },
            { onConflict: 'id' }
        );
        return error ? { success: false, error: error.message } : { success: true };
    }

    async deleteRubric(id: string): Promise<SyncResult> {
        const { error } = await this.db().from('rubrics').delete().eq('id', id).eq('owner_id', this.uid());
        return error ? { success: false, error: error.message } : { success: true };
    }

    // ── Folders (#850) ────────────────────────────────────────────────────────

    async fetchFolders(): Promise<Folder[]> {
        const rows = await this.fetchPaged<{ data: Folder }>(() =>
            this.db().from('folders').select('data').eq('owner_id', this.uid()).order('id')
        );
        return rows.map((r) => r.data);
    }

    async upsertFolder(f: Folder): Promise<SyncResult> {
        const { error } = await this.db()
            .from('folders')
            .upsert(
                {
                    id: f.id,
                    owner_id: this.uid(),
                    created_at: f.createdAt,
                    updated_at: f.updatedAt ?? f.createdAt,
                    data: f,
                },
                { onConflict: 'id' }
            );
        return error ? { success: false, error: error.message } : { success: true };
    }

    async deleteFolder(id: string): Promise<SyncResult> {
        const { error } = await this.db().from('folders').delete().eq('id', id).eq('owner_id', this.uid());
        return error ? { success: false, error: error.message } : { success: true };
    }

    // ── Rubric version history (Phase 18.4) ──────────────────────────────────
    // Fetched only when the version-history UI opens — never part of hydrate()
    // or the rubrics table itself. Individual rows are deleted only to mirror
    // the local per-rubric auto-version cap (see upsertRubricVersion in
    // storage.ts); a whole rubric's history is otherwise cleaned up via the
    // rubric_versions.rubric_id FK's ON DELETE CASCADE.

    async fetchRubricVersions(rubricId: string): Promise<RubricVersion[]> {
        const { data, error } = await this.db()
            .from('rubric_versions')
            .select('data')
            .eq('rubric_id', rubricId)
            .eq('owner_id', this.uid())
            .order('created_at', { ascending: true });
        if (error) {
            console.error('fetchRubricVersions', error);
            return [];
        }
        return (data ?? []).map((r) => r.data as RubricVersion);
    }

    async upsertRubricVersion(rubricId: string, v: RubricVersion): Promise<SyncResult> {
        const { error } = await this.db().from('rubric_versions').upsert(
            {
                id: v.id,
                owner_id: this.uid(),
                rubric_id: rubricId,
                created_at: v.savedAt,
                data: v,
            },
            { onConflict: 'id' }
        );
        return error ? { success: false, error: error.message } : { success: true };
    }

    async deleteRubricVersion(id: string): Promise<SyncResult> {
        const { error } = await this.db().from('rubric_versions').delete().eq('id', id).eq('owner_id', this.uid());
        return error ? { success: false, error: error.message } : { success: true };
    }

    // ── Classes ───────────────────────────────────────────────────────────────

    // ── Roster scope ──────────────────────────────────────────────────────────

    /**
     * My own and co-taught classes and their students. Narrowing a pull to these is what keeps an
     * admin's startup from downloading the whole school (the SELECT policy, migration 007, hands
     * every class to an admin). A teacher's RLS result is already this set.
     */
    async resolveMyRoster(): Promise<MyRoster> {
        const sharedIds = Object.keys(await this.fetchMyClassRoles());
        const { data, error } = await this.db().from('classes').select('id').eq('owner_id', this.uid());
        if (error) throw error;
        const classIds = [...new Set([...sharedIds, ...(data ?? []).map((r) => r.id as string)])];
        if (classIds.length === 0) return { classIds, studentIds: [] };
        const studentRows = (
            await mapLimit(chunkIds(classIds), CHUNK_CONCURRENCY, (ids) =>
                this.fetchPaged<{ id: string }>(() =>
                    this.db().from('students').select('id').in('class_id', ids).order('id')
                )
            )
        ).flat();
        return { classIds, studentIds: studentRows.map((r) => r.id) };
    }

    // ── Classes ───────────────────────────────────────────────────────────────

    async fetchClasses(roster?: MyRoster): Promise<Class[]> {
        // owner_id rides along so the client can tell "my classes" apart from a colleague's.
        if (roster && roster.classIds.length === 0) return [];
        const chunks = await mapLimit(
            roster ? chunkIds(roster.classIds) : [undefined],
            CHUNK_CONCURRENCY,
            async (ids) => {
                const rows = await this.fetchPaged<{ data: Class; owner_id: string }>(() => {
                    const query = this.db().from('classes').select('data, owner_id');
                    return (ids ? query.in('id', ids) : query).order('id');
                });
                return rows.map((r) => ({ ...r.data, ownerId: r.owner_id }));
            }
        );
        return chunks.flat();
    }

    async upsertClass(c: Class): Promise<SyncResult> {
        // Keep the existing owner: an admin intervening on a colleague's class must not take it
        // over, and RLS would refuse the ownership change anyway.
        const { data, error } = await this.db()
            .from('classes')
            .upsert(
                {
                    id: c.id,
                    owner_id: c.ownerId ?? this.uid(),
                    data: withoutOwnerId(c),
                },
                { onConflict: 'id' }
            )
            .select('id');
        return writeResult(error, data);
    }

    async deleteClass(id: string): Promise<SyncResult> {
        // No owner filter: RLS decides (owner, or an admin in the intervention policy). Filtering
        // here made a refused delete look successful instead of reporting it.
        const { data, error } = await this.db().from('classes').delete().eq('id', id).select('id');
        return writeResult(error, data);
    }

    /** Batched upsert — one round-trip for a bulk action (e.g. a CSV roster import creating several new classes). */
    async upsertClasses(classes: Class[]): Promise<SyncResult> {
        if (classes.length === 0) return { success: true };
        const ownerId = this.uid();
        const rows = classes.map((c) => ({ id: c.id, owner_id: c.ownerId ?? ownerId, data: withoutOwnerId(c) }));
        const { data, error } = await this.db().from('classes').upsert(rows, { onConflict: 'id' }).select('id');
        const result = writeResult(error, data);
        if (result.success && data && data.length < rows.length) {
            return { success: false, error: 'Some classes were rejected by access rules', code: 'forbidden' };
        }
        return result;
    }

    async deleteClasses(ids: string[]): Promise<SyncResult> {
        if (ids.length === 0) return { success: true };
        const { data, error } = await this.db().from('classes').delete().in('id', ids).select('id');
        return writeResult(error, data);
    }

    // ── Incremental reads (see incrementalSpecs.ts) ───────────────────────────

    // The select list is dynamic (it comes from the spec), which the client's typed select parser
    // cannot follow, so the builder is typed loosely here and each caller states its row type.
    private incrementalQuery(
        spec: IncrementalSpec,
        columns: string,
        options?: { count?: 'exact'; head?: boolean }
    ): LooseQuery {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const query = (this.db().from(spec.table) as any).select(columns, options);
        return spec.filter ? query.eq(spec.filter.column, spec.filter.value) : query;
    }

    /** The newest `updated_at` among the collection's rows, or null when it has none. */
    async fetchMaxUpdatedAt(spec: IncrementalSpec): Promise<string | null> {
        const { data, error } = await this.incrementalQuery(spec, 'updated_at')
            .order('updated_at', { ascending: false })
            .limit(1);
        if (error) throw error;
        return ((data as Array<{ updated_at: string }> | null)?.[0]?.updated_at as string | undefined) ?? null;
    }

    /** Rows whose `updated_at` is after `since`, oldest first. */
    async fetchChangedRows(spec: IncrementalSpec, since: string): Promise<Array<Record<string, unknown>>> {
        return this.fetchPaged<Record<string, unknown>>(() =>
            this.incrementalQuery(spec, `${spec.columns}, updated_at`)
                .gt('updated_at', since)
                .order('updated_at')
                .order('id')
        );
    }

    /** Exactly how many rows the collection has at or below `upTo`, without downloading any. */
    async countRows(spec: IncrementalSpec, upTo: string): Promise<number> {
        const { count, error } = await this.incrementalQuery(spec, 'id', { count: 'exact', head: true }).lte(
            'updated_at',
            upTo
        );
        if (error) throw error;
        if (typeof count !== 'number') throw new Error(`no row count for ${spec.table}`);
        return count;
    }

    async fetchRowIds(spec: IncrementalSpec): Promise<string[]> {
        const rows = await this.fetchPaged<{ id: string }>(() => this.incrementalQuery(spec, 'id').order('id'));
        return rows.map((r) => r.id);
    }

    async fetchRowsByIds(spec: IncrementalSpec, ids: string[]): Promise<Array<Record<string, unknown>>> {
        const chunks = await mapLimit(chunkIds(ids), CHUNK_CONCURRENCY, async (chunk) => {
            const { data, error } = await this.incrementalQuery(spec, `${spec.columns}, updated_at`).in('id', chunk);
            if (error) throw error;
            return (data ?? []) as unknown as Array<Record<string, unknown>>;
        });
        return chunks.flat();
    }

    // ── Batched writes ────────────────────────────────────────────────────────

    /** Whether `entity` has a registered batch shape (see batchEntities.ts). */
    canBatch(entity: string, action: 'upsert' | 'delete'): boolean {
        return isBatchEntity(entity) && (action === 'upsert' || (BATCH_ENTITIES[entity] as BatchSpec<never>).deletable);
    }

    /**
     * One array upsert per chunk instead of a request per row. Rows with the same id in one call are
     * folded to the last one, because Postgres refuses to touch a row twice in a single upsert.
     */
    async upsertBatch(entity: string, items: unknown[]): Promise<SyncResult> {
        const spec = BATCH_ENTITIES[entity] as BatchSpec<unknown> | undefined;
        if (!spec) return { success: false, error: `no batch shape for ${entity}` };
        if (items.length === 0) return { success: true };
        const uid = this.uid();
        const byId = new Map<string, Record<string, unknown>>();
        for (const item of items) byId.set(spec.id(item), spec.row(item, uid));
        const rows = [...byId.values()];
        for (let i = 0; i < rows.length; i += BATCH_CHUNK_SIZE) {
            const { error } = await this.db()
                .from(spec.table)
                .upsert(rows.slice(i, i + BATCH_CHUNK_SIZE), { onConflict: spec.onConflict });
            if (error) return { success: false, error: error.message };
        }
        return { success: true };
    }

    /** One `delete … in (ids)` per chunk, scoped to the caller's own rows like the per-row delete. */
    async deleteBatch(entity: string, ids: string[]): Promise<SyncResult> {
        const spec = BATCH_ENTITIES[entity] as BatchSpec<unknown> | undefined;
        if (!spec?.deletable) return { success: false, error: `no batch delete for ${entity}` };
        if (ids.length === 0) return { success: true };
        const uid = this.uid();
        for (let i = 0; i < ids.length; i += BATCH_DELETE_CHUNK) {
            const { error } = await this.db()
                .from(spec.table)
                .delete()
                .in(spec.idColumn, ids.slice(i, i + BATCH_DELETE_CHUNK))
                .eq(spec.ownerColumn, uid);
            if (error) return { success: false, error: error.message };
        }
        return { success: true };
    }

    // ── Students ──────────────────────────────────────────────────────────────

    async fetchStudents(roster?: MyRoster): Promise<Student[]> {
        if (roster && roster.classIds.length === 0) return [];
        const chunks = await mapLimit(
            roster ? chunkIds(roster.classIds) : [undefined],
            CHUNK_CONCURRENCY,
            async (ids) => {
                const rows = await this.fetchPaged<{ data: Student; owner_id: string }>(() => {
                    const query = this.db().from('students').select('data, owner_id');
                    return (ids ? query.in('class_id', ids) : query).order('id');
                });
                return rows.map((r) => ({ ...r.data, ownerId: r.owner_id }));
            }
        );
        return chunks.flat();
    }

    async upsertStudent(s: Student): Promise<SyncResult> {
        const { data, error } = await this.db()
            .from('students')
            .upsert(
                {
                    id: s.id,
                    owner_id: s.ownerId ?? this.uid(),
                    class_id: s.classId,
                    data: withoutOwnerId(s),
                },
                { onConflict: 'id' }
            )
            .select('id');
        return writeResult(error, data);
    }

    async deleteStudent(id: string): Promise<SyncResult> {
        const { data, error } = await this.db().from('students').delete().eq('id', id).select('id');
        return writeResult(error, data);
    }

    /** Batched upsert — one round-trip for a bulk action (e.g. a CSV roster import). */
    async upsertStudents(students: Student[]): Promise<SyncResult> {
        if (students.length === 0) return { success: true };
        const ownerId = this.uid();
        const rows = students.map((s) => ({
            id: s.id,
            owner_id: s.ownerId ?? ownerId,
            class_id: s.classId,
            data: withoutOwnerId(s),
        }));
        const { data, error } = await this.db().from('students').upsert(rows, { onConflict: 'id' }).select('id');
        const result = writeResult(error, data);
        if (result.success && data && data.length < rows.length) {
            return { success: false, error: 'Some students were rejected by access rules', code: 'forbidden' };
        }
        return result;
    }

    async deleteStudents(ids: string[]): Promise<SyncResult> {
        if (ids.length === 0) return { success: true };
        const { data, error } = await this.db().from('students').delete().in('id', ids).select('id');
        return writeResult(error, data);
    }

    // ── Student Rubrics (grades) ───────────────────────────────────────────────

    // Page through a select so the heaviest tables aren't silently capped at PostgREST's default
    // 1000-row limit. `makeQuery` must return a fresh filter builder each call (a builder can't be
    // reused after it's awaited) and order by a unique key, or pages can overlap or skip rows.
    // Once the first page comes back full, the rest are fetched in small parallel waves: the total
    // is unknown up front, so the last wave can overshoot by a few empty pages, but a long table no longer
    // costs one serial round trip per thousand rows.
    private async fetchPaged<Row>(
        makeQuery: () => {
            range(from: number, to: number): PromiseLike<{ data: Row[] | null; error: unknown }>;
        },
        pageSize = 1000
    ): Promise<Row[]> {
        const page = async (index: number): Promise<Row[]> => {
            const { data, error } = await makeQuery().range(index * pageSize, (index + 1) * pageSize - 1);
            if (error) throw error;
            return data ?? [];
        };
        const first = await page(0);
        if (first.length < pageSize) return first;
        const out = [...first];
        // The first wave is small so a table just over one page doesn't pay for a full wave of empties.
        for (let next = 1, size = 2; ; next += size, size = PAGE_WAVE) {
            const wave = await Promise.all(Array.from({ length: size }, (_, i) => page(next + i)));
            for (const rows of wave) {
                out.push(...rows);
                if (rows.length < pageSize) return out;
            }
        }
    }

    /** One grade collection, narrowed to the given students when a roster is passed. */
    private async fetchGrades(peerReview: boolean, studentIds?: string[]): Promise<StudentRubric[]> {
        if (studentIds && studentIds.length === 0) return [];
        const chunks = await mapLimit(
            studentIds ? chunkIds(studentIds) : [undefined],
            CHUNK_CONCURRENCY,
            async (ids) => {
                const rows = await this.fetchPaged<{ data: StudentRubric }>(() => {
                    const query = this.db().from('student_rubrics').select('data').eq('is_peer_review', peerReview);
                    // Grades carry a copy of their rubric, so most of a page is the same text repeated once
                    // per student. Grouping a rubric's grades together puts those copies within a
                    // compressor's window; by `id` alone they are scattered and barely compress.
                    return (ids ? query.in('student_id', ids) : query).order('rubric_id').order('id');
                });
                // Equal rubric/scale snapshots are shared so memory and the local cache hold each once.
                return rows.map((r) => internSnapshots(r.data));
            }
        );
        return chunks.flat();
    }

    async fetchStudentRubrics(roster?: MyRoster): Promise<StudentRubric[]> {
        return this.fetchGrades(false, roster?.studentIds);
    }

    async upsertStudentRubric(sr: StudentRubric): Promise<SyncResult> {
        // A grade for a student outside my classes trips can_grade_student (migration 077), which
        // errors rather than no-opping; writeResult tags it 'forbidden' so sync drops it instead
        // of retrying forever.
        const { error } = await this.db().from('student_rubrics').upsert(
            {
                id: sr.id,
                grader_id: this.uid(),
                rubric_id: sr.rubricId,
                student_id: sr.studentId,
                is_peer_review: false,
                data: sr,
            },
            { onConflict: 'id' }
        );
        return writeResult(error, null);
    }

    async deleteStudentRubric(id: string): Promise<SyncResult> {
        const { data, error } = await this.db()
            .from('student_rubrics')
            .delete()
            .eq('id', id)
            .eq('grader_id', this.uid())
            .select('id');
        return writeResult(error, data);
    }

    /** Batched upsert — one round-trip for a bulk action (e.g. assign a rubric to a whole class). */
    async upsertStudentRubrics(srs: StudentRubric[]): Promise<SyncResult> {
        if (srs.length === 0) return { success: true };
        const graderId = this.uid();
        const rows = srs.map((sr) => ({
            id: sr.id,
            grader_id: graderId,
            rubric_id: sr.rubricId,
            student_id: sr.studentId,
            is_peer_review: false,
            data: sr,
        }));
        const { error } = await this.db().from('student_rubrics').upsert(rows, { onConflict: 'id' });
        return writeResult(error, null);
    }

    async deleteStudentRubrics(ids: string[]): Promise<SyncResult> {
        if (ids.length === 0) return { success: true };
        const { data, error } = await this.db()
            .from('student_rubrics')
            .delete()
            .in('id', ids)
            .eq('grader_id', this.uid())
            .select('id');
        return writeResult(error, data);
    }

    // ── Peer Reviews ──────────────────────────────────────────────────────────

    async fetchPeerReviews(roster?: MyRoster): Promise<StudentRubric[]> {
        return this.fetchGrades(true, roster?.studentIds);
    }

    async upsertPeerReview(sr: StudentRubric): Promise<SyncResult> {
        const { error } = await this.db().from('student_rubrics').upsert(
            {
                id: sr.id,
                grader_id: this.uid(),
                rubric_id: sr.rubricId,
                student_id: sr.studentId,
                is_peer_review: true,
                data: sr,
            },
            { onConflict: 'id' }
        );
        return error ? { success: false, error: error.message } : { success: true };
    }

    async deletePeerReview(id: string): Promise<SyncResult> {
        return this.deleteStudentRubric(id);
    }

    // ── Attachments ───────────────────────────────────────────────────────────

    async fetchAttachments(): Promise<Array<Omit<Attachment, 'dataUrl'> & { storagePath?: string }>> {
        const rows = await this.fetchPaged<{ data: Omit<Attachment, 'dataUrl'>; storage_path: string | null }>(() =>
            this.db().from('attachments').select('data, storage_path').order('id')
        );
        return rows.map((r) => ({ ...r.data, storagePath: r.storage_path ?? undefined }));
    }

    async upsertAttachment(a: Omit<Attachment, 'dataUrl'>, storagePath?: string): Promise<SyncResult> {
        const row: Record<string, unknown> = { id: a.id, owner_id: this.uid(), data: a };
        // Only write storage_path when this push actually owns the file bytes. Sending null on an
        // update would orphan an essay an earlier upload had already stored.
        if (storagePath !== undefined) row.storage_path = storagePath;
        const { error } = await this.db().from('attachments').upsert(row, { onConflict: 'id' });
        return error ? { success: false, error: error.message } : { success: true };
    }

    /** Updates the metadata document only — the stored file and its storage_path are untouched. */
    async updateAttachmentMeta(a: Omit<Attachment, 'dataUrl'>): Promise<SyncResult> {
        const { error } = await this.db()
            .from('attachments')
            .update({ data: a })
            .eq('id', a.id)
            .eq('owner_id', this.uid());
        return error ? { success: false, error: error.message } : { success: true };
    }

    async deleteAttachment(id: string): Promise<SyncResult> {
        // Remove from storage bucket first
        try {
            await this.db()
                .storage.from('attachments')
                .remove([`${this.uid()}/${id}`]);
        } catch {
            /* ignore storage error, still delete metadata */
        }
        const { error } = await this.db().from('attachments').delete().eq('id', id).eq('owner_id', this.uid());
        return error ? { success: false, error: error.message } : { success: true };
    }

    async uploadAttachmentFile(id: string, blob: Blob, mimeType: string): Promise<string | null> {
        const path = `${this.uid()}/${id}`;
        const { error } = await this.db().storage.from('attachments').upload(path, blob, {
            contentType: mimeType,
            upsert: true,
        });
        return error ? null : path;
    }

    async getAttachmentSignedUrl(storagePath: string): Promise<string | null> {
        const { data, error } = await this.db().storage.from('attachments').createSignedUrl(storagePath, 3600);
        return error ? null : (data?.signedUrl ?? null);
    }

    /** Signs many attachment paths in one request; a path the server would not sign is left out. */
    async getAttachmentSignedUrls(storagePaths: string[]): Promise<Map<string, string>> {
        const urls = new Map<string, string>();
        if (storagePaths.length === 0) return urls;
        const { data, error } = await this.db().storage.from('attachments').createSignedUrls(storagePaths, 3600);
        if (error || !data) return urls;
        for (const entry of data)
            if (entry.path && entry.signedUrl && !entry.error) urls.set(entry.path, entry.signedUrl);
        return urls;
    }

    // ── Grade Scales ──────────────────────────────────────────────────────────

    async fetchGradeScales(): Promise<GradeScale[]> {
        const uid = this.uid();
        // RLS returns owned rows plus same-school shared rows (migration 128). Mark the latter as
        // transient schoolShared rows so the UI can show them in the library while sync leaves
        // them alone; own rows stay first so fallback "first scale" resolution stays personal.
        const rows = await this.fetchPaged<{ owner_id: string; data: GradeScale }>(() =>
            this.db().from('grade_scales').select('owner_id, data').order('id')
        );
        const mapped: GradeScale[] = rows.map((r) => {
            const { schoolShared: _ignored, ...scale } = r.data;
            return r.owner_id === uid ? scale : { ...scale, schoolShared: true };
        });
        return [...mapped.filter((s) => !s.schoolShared), ...mapped.filter((s) => s.schoolShared)];
    }

    async upsertGradeScale(gs: GradeScale): Promise<SyncResult> {
        const { error } = await this.db().from('grade_scales').upsert(
            {
                id: gs.id,
                owner_id: this.uid(),
                data: gs,
            },
            { onConflict: 'id' }
        );
        return error ? { success: false, error: error.message } : { success: true };
    }

    async deleteGradeScale(id: string): Promise<SyncResult> {
        const { error } = await this.db().from('grade_scales').delete().eq('id', id).eq('owner_id', this.uid());
        return error ? { success: false, error: error.message } : { success: true };
    }

    // ── Comment Snippets (legacy) ──────────────────────────────────────────────
    // The `comment_snippets` table predates `comment_bank` and has been retired —
    // the app no longer writes to it. This read stays only so `mergeLegacyCommentSnippets`
    // can lift any pre-existing rows into `comment_bank` on hydrate (see StorageSync).

    async fetchCommentSnippets(): Promise<CommentSnippet[]> {
        const rows = await this.fetchPaged<{ data: CommentSnippet }>(() =>
            this.db().from('comment_snippets').select('data').order('id')
        );
        return rows.map((r) => r.data);
    }

    // ── Comment Bank ──────────────────────────────────────────────────────────

    /** Comment bank items a colleague in the same school has opted to share read-only with the whole school. */
    async fetchSchoolSharedCommentBank(): Promise<CommentBankItem[]> {
        const { data, error } = await this.db()
            .from('comment_bank')
            .select('owner_id, data')
            .eq('data->>sharedWithSchool', 'true')
            .neq('owner_id', this.uid());
        if (error) {
            console.error('fetchSchoolSharedCommentBank', error);
            return [];
        }
        return (data ?? []).map((r) => r.data as CommentBankItem).filter(Boolean);
    }

    async fetchCommentBank(): Promise<CommentBankItem[]> {
        // Scoped to owned rows — see fetchRubrics() for why: comment_bank_school_select
        // grants RLS visibility into a colleague's shared items for
        // fetchSchoolSharedCommentBank(), and an unscoped select here would let those
        // same rows leak into "my comment bank" with owner-only edit/delete controls.
        const rows = await this.fetchPaged<{ data: CommentBankItem }>(() =>
            this.db().from('comment_bank').select('data').eq('owner_id', this.uid()).order('id')
        );
        return rows.map((r) => r.data);
    }

    async upsertCommentBankItem(item: CommentBankItem): Promise<SyncResult> {
        const { error } = await this.db().from('comment_bank').upsert(
            {
                id: item.id,
                owner_id: this.uid(),
                data: item,
            },
            { onConflict: 'id' }
        );
        return error ? { success: false, error: error.message } : { success: true };
    }

    async deleteCommentBankItem(id: string): Promise<SyncResult> {
        const { error } = await this.db().from('comment_bank').delete().eq('id', id).eq('owner_id', this.uid());
        return error ? { success: false, error: error.message } : { success: true };
    }

    /**
     * Ranked prior comments for a free-text query (#887). The ranking lives in Postgres
     * (`search_prior_comments`, migration 111) so it scales past what the client has hydrated;
     * the composer keeps its local ranking as the offline path.
     */
    async searchPriorComments(query: string, limit = 6): Promise<PriorCommentHit[]> {
        const { data, error } = await this.db().rpc('search_prior_comments', {
            p_query: query,
            p_limit: limit,
        });
        if (error) throw error;
        return ((data ?? []) as { id: string; text: string | null; tags: string[] | null; rank: number | null }[]).map(
            (row) => ({
                id: row.id,
                text: row.text ?? '',
                tags: row.tags ?? [],
                score: row.rank ?? 0,
            })
        );
    }

    // ── Question Bank (roadmap 24.1) ─────────────────────────────────────────────
    // Owner-only for v1 — unlike comment_bank, no school-shared read path yet.
    // ponytail: add a school-select policy + fetchSchoolSharedQuestionBank() later
    // if teachers ask to share question banks across a department, mirroring
    // comment_bank_school_select (041_school_sharing.sql).

    async fetchQuestionBank(): Promise<QuestionBankItem[]> {
        const rows = await this.fetchPaged<{ data: QuestionBankItem }>(() =>
            this.db().from('question_bank_items').select('data').eq('owner_id', this.uid()).order('id')
        );
        return rows.map((r) => r.data);
    }

    async upsertQuestionBankItem(item: QuestionBankItem): Promise<SyncResult> {
        const { error } = await this.db().from('question_bank_items').upsert(
            {
                id: item.id,
                owner_id: this.uid(),
                data: item,
            },
            { onConflict: 'id' }
        );
        return error ? { success: false, error: error.message } : { success: true };
    }

    async deleteQuestionBankItem(id: string): Promise<SyncResult> {
        const { error } = await this.db().from('question_bank_items').delete().eq('id', id).eq('owner_id', this.uid());
        return error ? { success: false, error: error.message } : { success: true };
    }

    // ── Document Comments (roadmap 26.3) ──────────────────────────────────────────
    // Owner-only — grading-side annotations, no student read/write path.

    async fetchDocumentComments(): Promise<DocumentComment[]> {
        const rows = await this.fetchPaged<{ data: DocumentComment }>(() =>
            this.db().from('document_comments').select('data').eq('owner_id', this.uid()).order('id')
        );
        return rows.map((r) => r.data);
    }

    async upsertDocumentComment(comment: DocumentComment): Promise<SyncResult> {
        const { error } = await this.db().from('document_comments').upsert(
            {
                id: comment.id,
                owner_id: this.uid(),
                data: comment,
            },
            { onConflict: 'id' }
        );
        return error ? { success: false, error: error.message } : { success: true };
    }

    async deleteDocumentComment(id: string): Promise<SyncResult> {
        const { error } = await this.db().from('document_comments').delete().eq('id', id).eq('owner_id', this.uid());
        return error ? { success: false, error: error.message } : { success: true };
    }

    // ── Document Marks (proofreading marks, epic #1346) ───────────────────────────
    // Owner-only — grading-side annotations, no student read/write path.

    async fetchDocumentMarks(): Promise<DocumentMark[]> {
        const rows = await this.fetchPaged<{ data: DocumentMark }>(() =>
            this.db().from('document_marks').select('data').eq('owner_id', this.uid()).order('id')
        );
        return rows.map((r) => r.data);
    }

    async upsertDocumentMark(mark: DocumentMark): Promise<SyncResult> {
        const { error } = await this.db().from('document_marks').upsert(
            {
                id: mark.id,
                owner_id: this.uid(),
                data: mark,
                updated_at: new Date().toISOString(),
            },
            { onConflict: 'id' }
        );
        return error ? { success: false, error: error.message } : { success: true };
    }

    async deleteDocumentMark(id: string): Promise<SyncResult> {
        const { error } = await this.db().from('document_marks').delete().eq('id', id).eq('owner_id', this.uid());
        return error ? { success: false, error: error.message } : { success: true };
    }

    // ── Notification Dismissals (roadmap 30.1) ────────────────────────────────────
    // Owner-only — snoozes overdue-grading/moderation-pending notifications. Unread
    // messages need no table here; Message.readByTeacher is already real, synced state.

    async fetchNotificationDismissals(): Promise<NotificationDismissal[]> {
        const rows = await this.fetchPaged<{ data: NotificationDismissal }>(() =>
            this.db().from('notification_dismissals').select('data').eq('owner_id', this.uid()).order('id')
        );
        return rows.map((r) => r.data);
    }

    async upsertNotificationDismissal(dismissal: NotificationDismissal): Promise<SyncResult> {
        const { error } = await this.db().from('notification_dismissals').upsert(
            {
                id: dismissal.id,
                owner_id: this.uid(),
                data: dismissal,
            },
            { onConflict: 'id' }
        );
        return error ? { success: false, error: error.message } : { success: true };
    }

    async deleteNotificationDismissal(id: string): Promise<SyncResult> {
        const { error } = await this.db()
            .from('notification_dismissals')
            .delete()
            .eq('id', id)
            .eq('owner_id', this.uid());
        return error ? { success: false, error: error.message } : { success: true };
    }

    // ── Comparative-grading matchup history ────────────────────────────────────
    // Owner-only, immutable append-only log — one row per completed comparison —
    // so per-student/per-rubric matchup counts persist across devices and reloads.

    async fetchComparativeMatchups(): Promise<ComparativeMatchup[]> {
        const rows = await this.fetchPaged<{ data: ComparativeMatchup }>(() =>
            this.db().from('comparative_matchups').select('data').eq('owner_id', this.uid()).order('id')
        );
        return rows.map((r) => r.data);
    }

    async upsertComparativeMatchup(matchup: ComparativeMatchup): Promise<SyncResult> {
        const { error } = await this.db().from('comparative_matchups').upsert(
            {
                id: matchup.id,
                owner_id: this.uid(),
                data: matchup,
            },
            { onConflict: 'id' }
        );
        return error ? { success: false, error: error.message } : { success: true };
    }

    async deleteComparativeMatchup(id: string): Promise<SyncResult> {
        const { error } = await this.db().from('comparative_matchups').delete().eq('id', id).eq('owner_id', this.uid());
        return error ? { success: false, error: error.message } : { success: true };
    }

    // ── Export Templates ──────────────────────────────────────────────────────

    async fetchExportTemplates(): Promise<Array<Omit<ExportTemplate, 'dataUrl'> & { storagePath?: string }>> {
        const uid = this.uid();
        const rows = await this.fetchPaged<{ owner_id: string; data: unknown; storage_path: string | null }>(() =>
            this.db().from('export_templates').select('owner_id, data, storage_path').order('id')
        );
        const mapped: Array<Omit<ExportTemplate, 'dataUrl'> & { storagePath?: string }> = rows.map((r) => {
            const { schoolShared: _ignored, ...template } = r.data as Omit<ExportTemplate, 'dataUrl'>;
            return {
                ...template,
                storagePath: r.storage_path ?? undefined,
                ...(r.owner_id === uid ? {} : { schoolShared: true }),
            };
        });
        return [...mapped.filter((t) => !t.schoolShared), ...mapped.filter((t) => t.schoolShared)];
    }

    async upsertExportTemplate(t: Omit<ExportTemplate, 'dataUrl'>, storagePath?: string): Promise<SyncResult> {
        const row: Record<string, unknown> = { id: t.id, owner_id: this.uid(), data: t };
        // As for attachments: a push that uploaded nothing must not null out the stored file's path.
        if (storagePath !== undefined) row.storage_path = storagePath;
        const { error } = await this.db().from('export_templates').upsert(row, { onConflict: 'id' });
        return error ? { success: false, error: error.message } : { success: true };
    }

    async uploadExportTemplateFile(id: string, blob: Blob): Promise<string | null> {
        const path = `${this.uid()}/${id}`;
        const { error } = await this.db().storage.from('export-templates').upload(path, blob, {
            contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            upsert: true,
        });
        return error ? null : path;
    }

    async getExportTemplateSignedUrl(storagePath: string): Promise<string | null> {
        const { data, error } = await this.db().storage.from('export-templates').createSignedUrl(storagePath, 3600);
        return error ? null : (data?.signedUrl ?? null);
    }

    async deleteExportTemplate(id: string): Promise<SyncResult> {
        try {
            await this.db()
                .storage.from('export-templates')
                .remove([`${this.uid()}/${id}`]);
        } catch {
            /* ignore */
        }
        const { error } = await this.db().from('export_templates').delete().eq('id', id).eq('owner_id', this.uid());
        return error ? { success: false, error: error.message } : { success: true };
    }

    // ── Favorite Standards ────────────────────────────────────────────────────

    async fetchFavoriteStandards(): Promise<LinkedStandard[]> {
        const rows = await this.fetchPaged<{ data: LinkedStandard }>(() =>
            this.db().from('favorite_standards').select('data').order('owner_id').order('guid')
        );
        return rows.map((r) => r.data);
    }

    async upsertFavoriteStandard(s: LinkedStandard): Promise<SyncResult> {
        const { error } = await this.db().from('favorite_standards').upsert(
            {
                guid: s.guid,
                owner_id: this.uid(),
                data: s,
            },
            { onConflict: 'owner_id,guid' }
        );
        return error ? { success: false, error: error.message } : { success: true };
    }

    async removeFavoriteStandard(guid: string): Promise<SyncResult> {
        const { error } = await this.db()
            .from('favorite_standards')
            .delete()
            .eq('guid', guid)
            .eq('owner_id', this.uid());
        return error ? { success: false, error: error.message } : { success: true };
    }

    // ── Self Assessments ──────────────────────────────────────────────────────

    async fetchSelfAssessments(): Promise<SelfAssessment[]> {
        const rows = await this.fetchPaged<{ data: SelfAssessment }>(() =>
            this.db().from('self_assessments').select('data').order('id')
        );
        return rows.map((r) => r.data);
    }

    async upsertSelfAssessment(sa: SelfAssessment): Promise<SyncResult> {
        const { error } = await this.db().from('self_assessments').upsert(
            {
                id: sa.id,
                owner_id: this.uid(),
                rubric_id: sa.rubricId,
                student_id: sa.studentId,
                data: sa,
            },
            { onConflict: 'id' }
        );
        return error ? { success: false, error: error.message } : { success: true };
    }

    async deleteSelfAssessment(id: string): Promise<SyncResult> {
        const { error } = await this.db().from('self_assessments').delete().eq('id', id).eq('owner_id', this.uid());
        return error ? { success: false, error: error.message } : { success: true };
    }

    // ── Speaking Sessions ─────────────────────────────────────────────────────

    async fetchSpeakingSessions(): Promise<SpeakingSession[]> {
        const rows = await this.fetchPaged<{ data: SpeakingSession }>(() =>
            this.db().from('speaking_sessions').select('data').order('id')
        );
        return rows.map((r) => r.data);
    }

    async upsertSpeakingSession(s: SpeakingSession): Promise<SyncResult> {
        const { error } = await this.db().from('speaking_sessions').upsert(
            {
                id: s.id,
                owner_id: this.uid(),
                rubric_id: s.rubricId,
                student_id: s.studentId,
                data: s,
            },
            { onConflict: 'id' }
        );
        return error ? { success: false, error: error.message } : { success: true };
    }

    async deleteSpeakingSession(id: string): Promise<SyncResult> {
        const { error } = await this.db().from('speaking_sessions').delete().eq('id', id).eq('owner_id', this.uid());
        return error ? { success: false, error: error.message } : { success: true };
    }

    // ── Session Recordings ────────────────────────────────────────────────────

    async fetchRecordingMetadata(): Promise<Array<SessionRecording & { sessionId: string; storagePath?: string }>> {
        const { data, error } = await this.db().from('recording_metadata').select('session_id, storage_path, data');
        if (error) {
            console.error('fetchRecordingMetadata', error);
            return [];
        }
        return (data ?? []).map((r) => ({
            ...(r.data as SessionRecording),
            sessionId: r.session_id,
            storagePath: r.storage_path ?? undefined,
        }));
    }

    /** Which of these recordings have a file in the cloud, asked in bounded batches; null if any batch failed. */
    async fetchUploadedRecordingIds(ids: string[]): Promise<Set<string> | null> {
        try {
            const chunks = await mapLimit(chunkIds(ids), CHUNK_CONCURRENCY, async (chunk) => {
                const { data, error } = await this.db()
                    .from('recording_metadata')
                    .select('id')
                    .in('id', chunk)
                    .not('storage_path', 'is', null);
                if (error) throw error;
                return (data ?? []).map((r: { id: string }) => r.id);
            });
            return new Set(chunks.flat());
        } catch (error) {
            console.error('fetchUploadedRecordingIds', error);
            return null;
        }
    }

    async upsertRecordingMetadata(rec: SessionRecording, sessionId: string, storagePath?: string): Promise<SyncResult> {
        const { error } = await this.db()
            .from('recording_metadata')
            .upsert(
                {
                    id: rec.id,
                    owner_id: this.uid(),
                    session_id: sessionId,
                    storage_path: storagePath ?? null,
                    data: rec,
                },
                { onConflict: 'id' }
            );
        return error ? { success: false, error: error.message } : { success: true };
    }

    async deleteRecordingMetadata(id: string): Promise<SyncResult> {
        try {
            await this.db()
                .storage.from('recordings')
                .remove([`${this.uid()}/${id}`]);
        } catch {
            /* ignore storage error, still delete metadata */
        }
        const { error } = await this.db().from('recording_metadata').delete().eq('id', id).eq('owner_id', this.uid());
        return error ? { success: false, error: error.message } : { success: true };
    }

    async uploadRecordingFile(id: string, blob: Blob, mimeType: string): Promise<string | null> {
        const path = `${this.uid()}/${id}`;
        const { error } = await this.db().storage.from('recordings').upload(path, blob, {
            contentType: mimeType,
            upsert: true,
        });
        return error ? null : path;
    }

    async getRecordingSignedUrl(storagePath: string): Promise<string | null> {
        const { data, error } = await this.db().storage.from('recordings').createSignedUrl(storagePath, 3600);
        return error ? null : (data?.signedUrl ?? null);
    }

    // ── Voice-feedback audio (feedback-audio bucket, migration 069) ─────────────
    // Blobs live in the bucket; the ScoreEntry keeps only the returned path so the
    // student_rubrics jsonb stays small. Path = {uid}/{suffix} where suffix is
    // {studentRubricId}/{criterionId}, so re-recording a criterion overwrites in place.

    async uploadFeedbackAudio(suffix: string, blob: Blob, mimeType: string): Promise<string | null> {
        const path = `${this.uid()}/${suffix}`;
        const { error } = await this.db().storage.from('feedback-audio').upload(path, blob, {
            contentType: mimeType,
            upsert: true,
        });
        return error ? null : path;
    }

    /**
     * The recording the server's copy of a grade holds for one criterion, inline or as a path.
     * Throws when the server can't be read, so a caller never mistakes that for "no recording".
     */
    async fetchStoredFeedbackAudio(
        studentRubricId: string,
        criterionId: string
    ): Promise<Pick<ScoreEntry, 'audioDataUrl' | 'audioStoragePath'>> {
        const { data, error } = await this.db()
            .from('student_rubrics')
            .select('data')
            .eq('id', studentRubricId)
            .maybeSingle();
        if (error) throw new Error(error.message);
        const entry = (data?.data as StudentRubric | undefined)?.entries?.find((e) => e.criterionId === criterionId);
        return { audioDataUrl: entry?.audioDataUrl, audioStoragePath: entry?.audioStoragePath };
    }

    /** Sign a feedback-audio path. Default 1h (teacher playback); pass a long TTL for share links. */
    async getFeedbackAudioSignedUrl(storagePath: string, ttlSeconds = 3600): Promise<string | null> {
        const { data, error } = await this.db().storage.from('feedback-audio').createSignedUrl(storagePath, ttlSeconds);
        return error ? null : (data?.signedUrl ?? null);
    }

    async deleteFeedbackAudio(storagePath: string): Promise<SyncResult> {
        const { error } = await this.db().storage.from('feedback-audio').remove([storagePath]);
        return error ? { success: false, error: error.message } : { success: true };
    }

    /**
     * Mint a signed URL for a student's own voice feedback on a portal grade card. The bucket is
     * owner-scoped to the grader's uid, so a student session can't sign the path itself; the
     * get-feedback-audio-url edge function re-checks read access via student_rubrics RLS and signs
     * it with the service role. Returns null when unavailable, so the player stays hidden.
     */
    async getPortalFeedbackAudioSignedUrl(studentRubricId: string, criterionId: string): Promise<string | null> {
        if (!this.client || !this.activeUrl) return null;
        const {
            data: { session },
        } = await this.client.auth.getSession();
        if (!session) return null;
        try {
            const response = await fetch(`${this.activeUrl}/functions/v1/get-feedback-audio-url`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${session.access_token}`,
                    apikey: this.activeKey ?? '',
                },
                body: JSON.stringify({ studentRubricId, criterionId }),
            });
            if (!response.ok) return null;
            const { url } = (await response.json().catch(() => ({}))) as { url?: unknown };
            return typeof url === 'string' ? url : null;
        } catch {
            return null;
        }
    }

    /** Fetch recording ids for a given speaking session, for cascading deletes. */
    async fetchRecordingIdsForSession(sessionId: string): Promise<string[]> {
        const { data, error } = await this.db()
            .from('recording_metadata')
            .select('id')
            .eq('session_id', sessionId)
            .eq('owner_id', this.uid());
        if (error) {
            console.error('fetchRecordingIdsForSession', error);
            return [];
        }
        return (data ?? []).map((r) => r.id as string);
    }

    // ── Scans (scans bucket + scan_metadata, migration 074) ─────────────────────
    // Handwriting scan images (Phase 33). Blobs live in the bucket; the Scan keeps
    // only the returned storage_path so the jsonb document stays small. Path =
    // {uid}/{scanId}. Metadata carries school_year so the retention sweep can purge
    // scans older than one academic year.

    async upsertScanMetadata(scan: Scan, storagePath?: string): Promise<SyncResult> {
        const { error } = await this.db()
            .from('scan_metadata')
            .upsert(
                {
                    id: scan.id,
                    owner_id: this.uid(),
                    student_id: scan.studentId ?? null,
                    storage_path: storagePath ?? null,
                    school_year: scan.schoolYear,
                    data: scan,
                },
                { onConflict: 'id' }
            );
        return error ? { success: false, error: error.message } : { success: true };
    }

    async deleteScanMetadata(id: string): Promise<SyncResult> {
        try {
            await this.db()
                .storage.from('scans')
                .remove([`${this.uid()}/${id}`]);
        } catch {
            /* ignore storage error, still delete metadata */
        }
        const { error } = await this.db().from('scan_metadata').delete().eq('id', id).eq('owner_id', this.uid());
        return error ? { success: false, error: error.message } : { success: true };
    }

    async uploadScanFile(id: string, blob: Blob, mimeType: string): Promise<string | null> {
        const path = `${this.uid()}/${id}`;
        const { error } = await this.db().storage.from('scans').upload(path, blob, {
            contentType: mimeType,
            upsert: true,
        });
        return error ? null : path;
    }

    async getScanSignedUrl(storagePath: string): Promise<string | null> {
        const { data, error } = await this.db().storage.from('scans').createSignedUrl(storagePath, 3600);
        return error ? null : (data?.signedUrl ?? null);
    }

    /**
     * Fetch scan ids belonging to a student, for cascading deletes. Throws on a query
     * failure rather than returning `[]`, so a transient error can't be mistaken for
     * "no scans" and silently leave a deleted student's scans (and images) behind.
     */
    async fetchScanIdsForStudent(studentId: string): Promise<string[]> {
        const { data, error } = await this.db()
            .from('scan_metadata')
            .select('id')
            .eq('student_id', studentId)
            .eq('owner_id', this.uid());
        if (error) throw new Error(`fetchScanIdsForStudent: ${error.message}`);
        return (data ?? []).map((r) => r.id as string);
    }

    // ── Tests ─────────────────────────────────────────────────────────────────

    async fetchTests(): Promise<Test[]> {
        // Scoped to owned rows: tests_material_select (migration 095) lets colleagues read shared
        // tests, which must only reach the "Shared with me" view, never "my tests".
        const rows = await this.fetchPaged<{ data: Test }>(() =>
            this.db().from('tests').select('data').eq('owner_id', this.uid()).order('id')
        );
        return rows.map((r) => r.data);
    }

    async upsertTest(t: Test): Promise<SyncResult> {
        const { error } = await this.db().from('tests').upsert(
            {
                id: t.id,
                owner_id: this.uid(),
                data: t,
            },
            { onConflict: 'id' }
        );
        return error ? { success: false, error: error.message } : { success: true };
    }

    async deleteTest(id: string): Promise<SyncResult> {
        const { error } = await this.db().from('tests').delete().eq('id', id).eq('owner_id', this.uid());
        return error ? { success: false, error: error.message } : { success: true };
    }

    // ── Student Tests ─────────────────────────────────────────────────────────

    async fetchStudentTests(): Promise<StudentTest[]> {
        const rows = await this.fetchPaged<{ data: StudentTest }>(() =>
            this.db().from('student_tests').select('data').order('id')
        );
        return rows.map((r) => r.data);
    }

    async upsertStudentTest(st: StudentTest): Promise<SyncResult> {
        const { error } = await this.db().from('student_tests').upsert(
            {
                id: st.id,
                owner_id: this.uid(),
                data: st,
            },
            { onConflict: 'id' }
        );
        return error ? { success: false, error: error.message } : { success: true };
    }

    async deleteStudentTest(id: string): Promise<SyncResult> {
        const { error } = await this.db().from('student_tests').delete().eq('id', id).eq('owner_id', this.uid());
        return error ? { success: false, error: error.message } : { success: true };
    }

    /**
     * Converged generator placement runs (owner-readable via RLS) — used to recover a run whose
     * hand-in never landed (see utils/placementRecovery). test_id/student_id are embedded from the
     * owning test_assignments row since placement_sessions only stores the assignment_id.
     */
    async fetchConvergedPlacementSessions(): Promise<ConvergedPlacementSession[]> {
        const { data, error } = await this.db()
            .from('placement_sessions')
            .select(
                'assignment_id, level_path, asked_questions, start_level, created_at, updated_at, test_assignments(test_id, student_id)'
            )
            .eq('owner_id', this.uid())
            .eq('status', 'converged');
        if (error || !data) {
            if (error) console.error('fetchConvergedPlacementSessions', error);
            return [];
        }
        type Row = {
            assignment_id: string;
            level_path: StaircaseStep[];
            asked_questions: TestQuestion[];
            start_level: CefrLevel;
            created_at: string;
            updated_at: string;
            test_assignments:
                { test_id: string; student_id: string } | { test_id: string; student_id: string }[] | null;
        };
        return (data as unknown as Row[]).flatMap((r) => {
            const asg = Array.isArray(r.test_assignments) ? r.test_assignments[0] : r.test_assignments;
            if (!asg) return [];
            return [
                {
                    assignmentId: r.assignment_id,
                    testId: asg.test_id,
                    studentId: asg.student_id,
                    levelPath: r.level_path ?? [],
                    askedQuestions: r.asked_questions ?? [],
                    startLevel: r.start_level,
                    createdAt: r.created_at,
                    updatedAt: r.updated_at,
                },
            ];
        });
    }

    // ── Test assignments (teacher side) ─────────────────────────────────────────

    /** Persist the assignment to the DB so the student portal can list it */
    async saveTestAssignment(a: TestAssignment): Promise<SyncResult> {
        const { error } = await this.db()
            .from('test_assignments')
            .upsert(
                {
                    id: a.teacherKey,
                    owner_id: a.ownerId ?? this.uid(),
                    test_id: a.testId,
                    student_id: a.studentId,
                    test_name: a.testName,
                    require_seb: a.requireSEB ?? false,
                    duration_minutes: a.durationMinutes ?? null,
                    created_at: a.createdAt,
                    expires_at: a.expiresAt ?? null,
                    opens_at: a.opensAt ?? null,
                    mode: a.testMode ?? null,
                },
                { onConflict: 'id' }
            );
        return error ? { success: false, error: error.message } : { success: true };
    }

    /**
     * Drop a test's assignment rows for a set of students — the undo of saveTestAssignment, used
     * when a test is unassigned from a class, so the portal to-do list cannot keep a dead entry.
     */
    async deleteTestAssignments(testId: string, studentIds: string[]): Promise<SyncResult> {
        if (studentIds.length === 0) return { success: true };
        const { error } = await this.db()
            .from('test_assignments')
            .delete()
            .eq('test_id', testId)
            .in('student_id', studentIds);
        return error ? { success: false, error: error.message } : { success: true };
    }

    /**
     * Fetch test assignments belonging to the currently logged-in student.
     * Scoped by RLS via get_my_test_assignment_ids() — students only see their own rows.
     * Submission status is looked up separately since student_tests stores studentId/testId
     * inside its `data` jsonb column rather than as real columns to join on.
     */
    async fetchMyTestAssignments(): Promise<StudentTestAssignmentSummary[]> {
        const { data, error } = await this.db()
            .from('test_assignments')
            .select('id, test_id, student_id, test_name, require_seb, duration_minutes, created_at, expires_at, mode')
            .order('created_at', { ascending: false });
        if (error || !data) return [];

        // Project only the four scalar fields this status map needs (via jsonb selectors) instead
        // of pulling every submission's full answer blob just to read status/submittedAt.
        const { data: subRows } = await this.db()
            .from('student_tests')
            .select(
                'testId:data->>testId, studentId:data->>studentId, status:data->>status, submittedAt:data->>submittedAt'
            );
        const submissionByKey = new Map<string, { status: StudentTest['status']; submittedAt: string | null }>();
        for (const row of (subRows ?? []) as unknown as Array<{
            testId: string;
            studentId: string;
            status: StudentTest['status'];
            submittedAt: string | null;
        }>) {
            submissionByKey.set(`${row.testId}__${row.studentId}`, {
                status: row.status,
                submittedAt: row.submittedAt ?? null,
            });
        }

        return data.map((r) => ({
            teacherKey: r.id,
            testId: r.test_id,
            studentId: r.student_id,
            testName: r.test_name,
            requireSEB: r.require_seb,
            durationMinutes: r.duration_minutes ?? null,
            createdAt: r.created_at,
            expiresAt: r.expires_at ?? null,
            testMode: (r.mode as Test['mode']) ?? undefined,
            submission: submissionByKey.get(`${r.test_id}__${r.student_id}`) ?? null,
        }));
    }

    /**
     * Fetch the full content of a test the current student has an assignment for
     * (RLS: `tests_student_select`, scoped to test_assignments the student owns), so the
     * portal can embed it into a self-contained "Open" link — the same offline-content-URL
     * shape TestAssignmentModal already produces, sidestepping StudentTestPage's separate
     * disconnected client (which cannot read `tests` at all — see migration 044's notes).
     */
    async fetchAssignedTestContent(testId: string): Promise<Test | null> {
        const { data, error } = await this.db().from('tests').select('data').eq('id', testId).maybeSingle();
        if (error || !data) return null;
        return data.data as Test;
    }

    /**
     * The current portal student's own Student.readAloudAccommodation (roadmap Phase 44, §6.2),
     * for embedding into the self-contained test-open link built in StudentPortalPage — that link
     * reuses StudentTestPage's disconnected offline-content flow, which has no live student record
     * to re-check. RLS: `students_self_by_email` scopes this to the caller's own row regardless of
     * the id filter, so a mismatched studentId just returns no row rather than someone else's flag.
     */
    async fetchMyReadAloudAccommodation(studentId: string): Promise<boolean> {
        const { data, error } = await this.db().from('students').select('data').eq('id', studentId).maybeSingle();
        if (error || !data) return false;
        return !!(data.data as { readAloudAccommodation?: boolean } | null)?.readAloudAccommodation;
    }

    /** The current portal student's own Student.timeAccommodation; same row scoping and purpose as fetchMyReadAloudAccommodation. */
    async fetchMyTimeAccommodation(studentId: string): Promise<TimeAccommodation | undefined> {
        const { data, error } = await this.db().from('students').select('data').eq('id', studentId).maybeSingle();
        if (error) throw error;
        if (!data) return undefined;
        return parseTimeAccommodation((data.data as { timeAccommodation?: unknown } | null)?.timeAccommodation);
    }

    /**
     * Map studentId -> teacherKey for every assignment row of one test, owner-scoped
     * (RLS: `test_assignments_owner_all`). LiveMonitorPage's Realtime channel name for a
     * 'test' session is the per-student teacherKey (matching what StudentTestPage actually
     * broadcasts on via useLiveSessionTelemetry) — testId/studentId alone can't derive it,
     * since TestAssignmentModal mints a fresh nanoid per share link.
     *
     * saveTestAssignment() upserts by `id` (the teacherKey), not by (test_id, student_id),
     * so re-sharing the same test to the same student (e.g. reopening the assign modal)
     * leaves the old row in place alongside the new one — two rows, two teacherKeys, one
     * student. Ordering by created_at ascending means the later insert wins the map below
     * (Object.fromEntries keeps the last duplicate key), matching the share link the
     * student was actually just handed, rather than an arbitrary DB-returned order.
     */
    /**
     * The window saved on each student's row of a test, so the assign dialog can show a class its
     * own times again instead of re-saving every class with one shared default. Rows come back
     * oldest first, so a student with several rows ends on the newest.
     */
    /**
     * Each student's saved window for one test. Throws on a failed read: an empty result would
     * read as "no times saved", and the assign dialog would then save over a class's start time.
     */
    async fetchTestAssignmentWindows(testId: string): Promise<Record<string, TestAssignmentWindow>> {
        const rows = await this.fetchPaged<{ student_id: string; opens_at: string | null; expires_at: string | null }>(
            () =>
                this.db()
                    .from('test_assignments')
                    .select('student_id, opens_at, expires_at')
                    .eq('test_id', testId)
                    .order('created_at', { ascending: true })
                    .order('id', { ascending: true })
        );
        return Object.fromEntries(
            rows.map((r) => [r.student_id, { opensAt: r.opens_at ?? null, expiresAt: r.expires_at ?? null }])
        );
    }

    /** The signed-in student's not-yet-open test and essay assignments (title and times only). */
    async fetchMyUpcomingAssignments(): Promise<StudentUpcomingAssignment[]> {
        const { data, error } = await this.db().rpc('get_my_upcoming_assignments');
        if (error || !data) return [];
        return (
            data as Array<{
                kind: 'test' | 'essay';
                id: string;
                student_id: string;
                title: string;
                opens_at: string;
                expires_at: string | null;
                limit_minutes: number | null;
                test_id: string | null;
            }>
        ).map((r) => ({
            kind: r.kind,
            teacherKey: r.id,
            studentId: r.student_id,
            title: r.title,
            opensAt: r.opens_at,
            expiresAt: r.expires_at ?? null,
            limitMinutes: r.limit_minutes ?? null,
            testId: r.test_id ?? null,
        }));
    }

    async fetchTestAssignmentTeacherKeys(testId: string): Promise<Record<string, string>> {
        const { data, error } = await this.db()
            .from('test_assignments')
            .select('id, student_id')
            .eq('test_id', testId)
            .order('created_at', { ascending: true });
        if (error || !data) return {};
        return Object.fromEntries(data.map((r) => [r.student_id, r.id]));
    }

    /**
     * One-shot teacher level nudge for a generator-engine placement run in progress (roadmap
     * 27.2) — persists via the `set_placement_override` RPC (migration 063) rather than a direct
     * table write, since a teacher only ever gets owner-scoped SELECT on `placement_sessions`
     * (all other writes are service-role-only, from next-placement-question). The RPC itself
     * re-checks ownership server-side via `auth.uid()`, so this call can't affect another
     * teacher's session even if assignmentId were guessed.
     */
    async setPlacementOverride(assignmentId: string, direction: 'up' | 'down'): Promise<void> {
        const { error } = await this.db().rpc('set_placement_override', {
            p_assignment_id: assignmentId,
            p_direction: direction,
        });
        if (error) throw error;
    }

    // ── Messages (student <-> teacher, portal-authenticated students only) ────

    static rowToMessage(r: {
        id: string;
        student_id: string;
        context_type: string;
        context_id: string | null;
        context_label: string | null;
        sender: string;
        body: string;
        created_at: string;
        read_by_teacher: boolean;
        read_by_student: boolean;
    }): Message {
        return {
            id: r.id,
            studentId: r.student_id,
            contextType: r.context_type as MessageContextType,
            contextId: r.context_id,
            contextLabel: r.context_label,
            sender: r.sender as 'student' | 'teacher',
            body: r.body,
            createdAt: r.created_at,
            readByTeacher: r.read_by_teacher,
            readByStudent: r.read_by_student,
        };
    }

    /** Teacher's full inbox — every thread across every student, RLS-scoped to owner_id. */
    async fetchMessages(): Promise<Message[]> {
        const rows = await this.fetchPaged<Parameters<typeof SupabaseAdapter.rowToMessage>[0]>(() =>
            this.db()
                .from('messages')
                .select(
                    'id, student_id, context_type, context_id, context_label, sender, body, created_at, read_by_teacher, read_by_student'
                )
                .order('created_at', { ascending: true })
                .order('id')
        );
        return rows.map(SupabaseAdapter.rowToMessage);
    }

    /** Teacher sends a reply or starts a new thread. */
    async upsertMessage(m: Message): Promise<SyncResult> {
        const { error } = await this.db().from('messages').upsert(
            {
                id: m.id,
                owner_id: this.uid(),
                student_id: m.studentId,
                context_type: m.contextType,
                context_id: m.contextId,
                context_label: m.contextLabel,
                sender: m.sender,
                body: m.body,
                created_at: m.createdAt,
                read_by_teacher: m.readByTeacher,
                read_by_student: m.readByStudent,
            },
            { onConflict: 'id' }
        );
        return error ? { success: false, error: error.message } : { success: true };
    }

    /**
     * Fetch every message thread belonging to the currently logged-in portal student.
     * Scoped by RLS via messages_student_select (get_my_student_ids()).
     */
    async fetchMyMessages(): Promise<Message[]> {
        const { data, error } = await this.db()
            .from('messages')
            .select(
                'id, student_id, context_type, context_id, context_label, sender, body, created_at, read_by_teacher, read_by_student'
            )
            .order('created_at', { ascending: true });
        if (error || !data) return [];
        return data.map(SupabaseAdapter.rowToMessage);
    }

    /**
     * Student asks a question. owner_id is intentionally omitted — the
     * set_message_owner_from_student trigger (migration 050) resolves it server-side
     * from the student's actual roster row, since a portal student's app-level Student
     * type has no owner_id to send even if it wanted to.
     */
    async sendMessageAsStudent(m: Message): Promise<SyncResult> {
        const { error } = await this.db().from('messages').insert({
            id: m.id,
            student_id: m.studentId,
            context_type: m.contextType,
            context_id: m.contextId,
            context_label: m.contextLabel,
            sender: 'student',
            body: m.body,
            created_at: m.createdAt,
            read_by_teacher: false,
            read_by_student: true,
        });
        return error ? { success: false, error: error.message } : { success: true };
    }

    /** Student marks teacher replies as read on portal load. */
    async markMessagesReadByStudent(ids: string[]): Promise<SyncResult> {
        if (ids.length === 0) return { success: true };
        const { error } = await this.db().from('messages').update({ read_by_student: true }).in('id', ids);
        return error ? { success: false, error: error.message } : { success: true };
    }

    // ── Flashcards (vocabulary spaced repetition) ─────────────────────────────

    async fetchFlashcardDecks(): Promise<FlashcardDeck[]> {
        const rows = await this.fetchPaged<{ data: FlashcardDeck }>(() =>
            this.db().from('flashcard_decks').select('data').order('id')
        );
        return rows.map((r) => r.data);
    }

    async upsertFlashcardDeck(d: FlashcardDeck): Promise<SyncResult> {
        const { error } = await this.db()
            .from('flashcard_decks')
            .upsert({ id: d.id, owner_id: this.uid(), data: d }, { onConflict: 'id' });
        return error ? { success: false, error: error.message } : { success: true };
    }

    async deleteFlashcardDeck(id: string): Promise<SyncResult> {
        const { error } = await this.db().from('flashcard_decks').delete().eq('id', id).eq('owner_id', this.uid());
        return error ? { success: false, error: error.message } : { success: true };
    }

    // ── Portal student: their own authored decks (migration 068) ──────────────

    /** Decks the logged-in portal student authored (RLS: flashcard_decks_student_own_select). */
    async fetchMyStudentFlashcardDecks(studentId: string): Promise<FlashcardDeck[]> {
        const { data, error } = await this.db().from('flashcard_decks').select('data').eq('student_id', studentId);
        if (error || !data) return [];
        return data.map((r) => r.data as FlashcardDeck);
    }

    /**
     * Student creates/updates one of their own decks. owner_id is intentionally omitted —
     * the set_flashcard_deck_owner trigger (migration 068) resolves it from the roster, same
     * rationale as saveFlashcardReviewAsStudent.
     */
    async saveFlashcardDeckAsStudent(d: FlashcardDeck): Promise<SyncResult> {
        const { error } = await this.db()
            .from('flashcard_decks')
            .upsert({ id: d.id, student_id: d.ownerStudentId, data: d }, { onConflict: 'id' });
        return error ? { success: false, error: error.message } : { success: true };
    }

    async deleteFlashcardDeckAsStudent(id: string): Promise<SyncResult> {
        const { error } = await this.db().from('flashcard_decks').delete().eq('id', id);
        return error ? { success: false, error: error.message } : { success: true };
    }

    // ── Standard mastery targets (CEFR/SLO progress by track/year) ───────────

    async fetchStandardMasteryTargets(): Promise<MasteryTarget[]> {
        const rows = await this.fetchPaged<{ data: MasteryTarget }>(() =>
            this.db().from('standard_mastery_targets').select('data').order('id')
        );
        return rows.map((r) => r.data);
    }

    async upsertStandardMasteryTarget(t: MasteryTarget): Promise<SyncResult> {
        const { error } = await this.db()
            .from('standard_mastery_targets')
            .upsert({ id: t.id, owner_id: this.uid(), data: t }, { onConflict: 'id' });
        return error ? { success: false, error: error.message } : { success: true };
    }

    async deleteStandardMasteryTarget(id: string): Promise<SyncResult> {
        const { error } = await this.db()
            .from('standard_mastery_targets')
            .delete()
            .eq('id', id)
            .eq('owner_id', this.uid());
        return error ? { success: false, error: error.message } : { success: true };
    }

    async fetchFlashcardAssignments(): Promise<FlashcardAssignment[]> {
        const rows = await this.fetchPaged<{ data: FlashcardAssignment }>(() =>
            this.db().from('flashcard_assignments').select('data').order('id')
        );
        return rows.map((r) => r.data);
    }

    async upsertFlashcardAssignment(a: FlashcardAssignment): Promise<SyncResult> {
        const { error } = await this.db()
            .from('flashcard_assignments')
            .upsert(
                {
                    id: `${a.deckId}:${a.studentId}`,
                    owner_id: this.uid(),
                    deck_id: a.deckId,
                    student_id: a.studentId,
                    data: a,
                },
                { onConflict: 'id' }
            );
        return error ? { success: false, error: error.message } : { success: true };
    }

    async deleteFlashcardAssignment(id: string): Promise<SyncResult> {
        const { error } = await this.db()
            .from('flashcard_assignments')
            .delete()
            .eq('id', id)
            .eq('owner_id', this.uid());
        return error ? { success: false, error: error.message } : { success: true };
    }

    async fetchFlashcardReviews(): Promise<FlashcardReview[]> {
        const rows = await this.fetchPaged<{ data: FlashcardReview }>(() =>
            this.db().from('flashcard_reviews').select('data').order('id')
        );
        return rows.map((r) => r.data);
    }

    /** Teacher-session upsert (initial pushAll migration of local-mode study data). */
    async upsertFlashcardReview(r: FlashcardReview): Promise<SyncResult> {
        const { error } = await this.db()
            .from('flashcard_reviews')
            .upsert(
                { id: r.id, owner_id: this.uid(), deck_id: r.deckId, student_id: r.studentId, data: r },
                { onConflict: 'id' }
            );
        return error ? { success: false, error: error.message } : { success: true };
    }

    async deleteFlashcardReview(id: string): Promise<SyncResult> {
        const { error } = await this.db().from('flashcard_reviews').delete().eq('id', id).eq('owner_id', this.uid());
        return error ? { success: false, error: error.message } : { success: true };
    }

    /** Assignments for the logged-in portal student (RLS: get_my_flashcard_assignment_ids). */
    async fetchMyFlashcardAssignments(): Promise<FlashcardAssignment[]> {
        const { data, error } = await this.db().from('flashcard_assignments').select('data');
        if (error || !data) return [];
        return data.map((r) => r.data as FlashcardAssignment);
    }

    /** Full deck content for a deck assigned to the logged-in student (RLS: flashcard_decks_student_select). */
    async fetchAssignedFlashcardDeck(deckId: string): Promise<FlashcardDeck | null> {
        const { data, error } = await this.db().from('flashcard_decks').select('data').eq('id', deckId).maybeSingle();
        if (error) throw new Error(error.message);
        if (!data) return null;
        return data.data as FlashcardDeck;
    }

    async fetchMyFlashcardReview(deckId: string, studentId: string): Promise<FlashcardReview | null> {
        const { data, error } = await this.db()
            .from('flashcard_reviews')
            .select('data')
            .eq('id', `${deckId}:${studentId}`)
            .maybeSingle();
        if (error || !data) return null;
        return data.data as FlashcardReview;
    }

    /**
     * Student saves their own review state. owner_id is intentionally omitted — the
     * set_flashcard_review_owner trigger (migration 051) resolves it server-side from
     * the roster row, same rationale as sendMessageAsStudent. Omitting it from the
     * payload also keeps the UPDATE branch of the upsert from touching the column.
     */
    async saveFlashcardReviewAsStudent(r: FlashcardReview): Promise<SyncResult> {
        const { error } = await this.db()
            .from('flashcard_reviews')
            .upsert({ id: r.id, deck_id: r.deckId, student_id: r.studentId, data: r }, { onConflict: 'id' });
        return error ? { success: false, error: error.message } : { success: true };
    }

    // ── News flashes (curated links/resources) ────────────────────────────────

    async fetchNewsFlashReads(): Promise<NewsFlashRead[]> {
        const rows = await this.fetchPaged<{ data: NewsFlashRead }>(() =>
            this.db().from('news_flash_reads').select('data').order('id')
        );
        return rows.map((r) => r.data);
    }

    async fetchNewsFlashes(): Promise<NewsFlash[]> {
        const rows = await this.fetchPaged<{ data: NewsFlash }>(() =>
            this.db().from('news_flashes').select('data').order('id')
        );
        return rows.map((r) => r.data);
    }

    async upsertNewsFlash(f: NewsFlash): Promise<SyncResult> {
        const { error } = await this.db()
            .from('news_flashes')
            .upsert({ id: f.id, owner_id: this.uid(), data: f }, { onConflict: 'id' });
        return error ? { success: false, error: error.message } : { success: true };
    }

    async deleteNewsFlash(id: string): Promise<SyncResult> {
        const { error } = await this.db().from('news_flashes').delete().eq('id', id).eq('owner_id', this.uid());
        return error ? { success: false, error: error.message } : { success: true };
    }

    /** Teacher-session upsert of a read receipt (rare — student writes via markNewsFlashReadAsStudent). */
    async upsertNewsFlashRead(r: NewsFlashRead): Promise<SyncResult> {
        const { error } = await this.db()
            .from('news_flash_reads')
            .upsert(
                { id: r.id, owner_id: this.uid(), flash_id: r.flashId, student_id: r.studentId, data: r },
                { onConflict: 'id' }
            );
        return error ? { success: false, error: error.message } : { success: true };
    }

    /** Flashes visible to the logged-in portal student (RLS: get_my_news_flash_ids) — same query as fetchNewsFlashes(), the teacher/student split is entirely RLS-driven. */
    async fetchMyNewsFlashes(): Promise<NewsFlash[]> {
        return this.fetchNewsFlashes();
    }

    /**
     * Student marks a flash read. owner_id is intentionally omitted — the
     * set_news_flash_read_owner trigger (migration 057) resolves it server-side from
     * the roster row, same rationale as saveFlashcardReviewAsStudent.
     */
    async markNewsFlashReadAsStudent(r: NewsFlashRead): Promise<SyncResult> {
        const { error } = await this.db()
            .from('news_flash_reads')
            .upsert({ id: r.id, flash_id: r.flashId, student_id: r.studentId, data: r }, { onConflict: 'id' });
        return error ? { success: false, error: error.message } : { success: true };
    }

    // ── Analysis Results ──────────────────────────────────────────────────────

    async fetchAnalysisResults(): Promise<DocumentAnalysisResult[]> {
        const rows = await this.fetchPaged<{ data: DocumentAnalysisResult }>(() =>
            this.db().from('analysis_results').select('data').order('id')
        );
        return rows.map((r) => r.data);
    }

    async upsertAnalysisResult(r: DocumentAnalysisResult): Promise<SyncResult> {
        const { error } = await this.db().from('analysis_results').upsert(
            {
                id: r.id,
                owner_id: this.uid(),
                student_id: r.studentId,
                rubric_id: r.rubricId,
                data: r,
            },
            { onConflict: 'id' }
        );
        return error ? { success: false, error: error.message } : { success: true };
    }

    async deleteAnalysisResult(id: string): Promise<SyncResult> {
        const { error } = await this.db().from('analysis_results').delete().eq('id', id).eq('owner_id', this.uid());
        return error ? { success: false, error: error.message } : { success: true };
    }

    // ── Essay templates (saved configs, not yet assigned to students) ─────────

    async fetchEssayTemplates(): Promise<EssayTemplate[]> {
        const rows = await this.fetchPaged<{ data: EssayTemplate }>(() =>
            this.db().from('essay_templates').select('data').order('id')
        );
        return rows.map((r) => r.data);
    }

    async upsertEssayTemplate(t: EssayTemplate): Promise<SyncResult> {
        const { error } = await this.db()
            .from('essay_templates')
            .upsert({ id: t.id, owner_id: this.uid(), data: t }, { onConflict: 'id' });
        return error ? { success: false, error: error.message } : { success: true };
    }

    async deleteEssayTemplate(id: string): Promise<SyncResult> {
        const { error } = await this.db().from('essay_templates').delete().eq('id', id).eq('owner_id', this.uid());
        return error ? { success: false, error: error.message } : { success: true };
    }

    // ── Essay batch assignments (class-assignment tracking, distinct from essay_assignments) ──

    async fetchEssayBatchAssignments(): Promise<EssayAssignment[]> {
        const rows = await this.fetchPaged<{ data: EssayAssignment }>(() =>
            this.db().from('essay_batch_assignments').select('data').order('id')
        );
        return rows.map((r) => r.data);
    }

    async upsertEssayBatchAssignment(id: string, a: EssayAssignment): Promise<SyncResult> {
        const { error } = await this.db()
            .from('essay_batch_assignments')
            .upsert({ id, owner_id: this.uid(), data: a }, { onConflict: 'id' });
        return error ? { success: false, error: error.message } : { success: true };
    }

    async deleteEssayBatchAssignment(id: string): Promise<SyncResult> {
        const { error } = await this.db()
            .from('essay_batch_assignments')
            .delete()
            .eq('id', id)
            .eq('owner_id', this.uid());
        return error ? { success: false, error: error.message } : { success: true };
    }

    // ── Essay offline submissions (share-code import, distinct from essay_submissions) ──

    async fetchEssayOfflineSubmissions(): Promise<EssaySubmission[]> {
        const rows = await this.fetchPaged<{ data: EssaySubmission }>(() =>
            this.db().from('essay_offline_submissions').select('data').order('id')
        );
        return rows.map((r) => r.data);
    }

    async upsertEssayOfflineSubmission(s: EssaySubmission): Promise<SyncResult> {
        const { error } = await this.db()
            .from('essay_offline_submissions')
            .upsert({ id: s.id, owner_id: this.uid(), data: s }, { onConflict: 'id' });
        return error ? { success: false, error: error.message } : { success: true };
    }

    async deleteEssayOfflineSubmission(id: string): Promise<SyncResult> {
        const { error } = await this.db()
            .from('essay_offline_submissions')
            .delete()
            .eq('id', id)
            .eq('owner_id', this.uid());
        return error ? { success: false, error: error.message } : { success: true };
    }

    // ── User templates (saved rubric templates) ──────────────────────────────

    async fetchUserTemplates(): Promise<UserTemplate[]> {
        const rows = await this.fetchPaged<{ data: UserTemplate }>(() =>
            this.db().from('user_templates').select('data').order('id')
        );
        return rows.map((r) => r.data);
    }

    async upsertUserTemplate(t: UserTemplate): Promise<SyncResult> {
        const { error } = await this.db()
            .from('user_templates')
            .upsert({ id: t.id, owner_id: this.uid(), data: t }, { onConflict: 'id' });
        return error ? { success: false, error: error.message } : { success: true };
    }

    async deleteUserTemplate(id: string): Promise<SyncResult> {
        const { error } = await this.db().from('user_templates').delete().eq('id', id).eq('owner_id', this.uid());
        return error ? { success: false, error: error.message } : { success: true };
    }

    async fetchGradingTasks(): Promise<GradingTask[]> {
        const rows = await this.fetchPaged<{ data: GradingTask }>(() =>
            this.db().from('grading_tasks').select('data').order('id')
        );
        return rows.map((r) => r.data);
    }

    async upsertGradingTask(t: GradingTask): Promise<SyncResult> {
        const { error } = await this.db()
            .from('grading_tasks')
            .upsert({ id: t.id, owner_id: this.uid(), data: t }, { onConflict: 'id' });
        return error ? { success: false, error: error.message } : { success: true };
    }

    async deleteGradingTask(id: string): Promise<SyncResult> {
        const { error } = await this.db().from('grading_tasks').delete().eq('id', id).eq('owner_id', this.uid());
        return error ? { success: false, error: error.message } : { success: true };
    }

    // ── Essay assignments & submissions (teacher side) ────────────────────────

    /** Persist the assignment to the DB so the student page can validate it */
    async saveEssayAssignment(a: EssayAssignment): Promise<SyncResult> {
        const { error } = await this.db()
            .from('essay_assignments')
            .upsert(
                {
                    id: a.teacherKey,
                    owner_id: this.uid(),
                    rubric_id: a.rubricId,
                    student_id: a.studentId,
                    title: a.title,
                    prompt: a.prompt ?? null,
                    min_words: a.minWords ?? null,
                    max_words: a.maxWords ?? null,
                    time_limit_minutes: a.timeLimitMinutes ?? null,
                    require_seb: a.requireSEB ?? false,
                    read_only_after_submit: a.readOnlyAfterSubmit,
                    created_at: a.createdAt,
                    expires_at: a.expiresAt ?? null,
                    opens_at: a.opensAt ?? null,
                    content_language: a.contentLanguage ?? null,
                },
                { onConflict: 'id' }
            );
        return error ? { success: false, error: error.message } : { success: true };
    }

    async deleteEssayAssignment(teacherKey: string): Promise<SyncResult> {
        const { error } = await this.db()
            .from('essay_assignments')
            .delete()
            .eq('id', teacherKey)
            .eq('owner_id', this.uid());
        return error ? { success: false, error: error.message } : { success: true };
    }

    /**
     * Fetch all submissions for a given assignment (by teacherKey / assignment id).
     * Returns raw DB rows; caller fetches signed URLs as needed.
     */
    async fetchEssaySubmissions(teacherKey: string): Promise<
        Array<{
            id: string;
            studentEmail: string | null;
            wordCount: number;
            wordLimitStatus: 'ok' | 'under' | 'over' | null;
            submittedAt: string;
            storagePath: string;
        }>
    > {
        const { data, error } = await this.db()
            .from('essay_submissions')
            .select('id, student_email, word_count, word_limit_status, submitted_at, storage_path')
            .eq('assignment_id', teacherKey)
            .order('submitted_at', { ascending: false });
        if (error || !data) return [];
        return data.map((r) => ({
            id: r.id,
            studentEmail: r.student_email ?? null,
            wordCount: r.word_count,
            wordLimitStatus: (r.word_limit_status as 'ok' | 'under' | 'over' | null) ?? null,
            submittedAt: r.submitted_at,
            storagePath: r.storage_path,
        }));
    }

    /** Fetch all submissions across ALL of this teacher's assignments */
    async fetchAllEssaySubmissions(): Promise<
        Array<{
            id: string;
            assignmentId: string;
            rubricId: string;
            studentId: string;
            assignmentTitle: string;
            studentEmail: string | null;
            wordCount: number;
            wordLimitStatus: 'ok' | 'under' | 'over' | null;
            submittedAt: string;
            storagePath: string;
        }>
    > {
        const { data, error } = await this.db()
            .from('essay_submissions')
            .select(
                'id, assignment_id, word_count, word_limit_status, submitted_at, storage_path, student_email, essay_assignments(rubric_id, student_id, title)'
            )
            .order('submitted_at', { ascending: false })
            .limit(500);
        if (error || !data) return [];
        return data.map((r) => {
            const ea = r.essay_assignments as unknown as {
                rubric_id: string;
                student_id: string;
                title: string;
            } | null;
            return {
                id: r.id,
                assignmentId: r.assignment_id,
                rubricId: ea?.rubric_id ?? '',
                studentId: ea?.student_id ?? '',
                assignmentTitle: ea?.title ?? '',
                studentEmail: r.student_email ?? null,
                wordCount: r.word_count,
                wordLimitStatus: (r.word_limit_status as 'ok' | 'under' | 'over' | null) ?? null,
                submittedAt: r.submitted_at,
                storagePath: r.storage_path,
            };
        });
    }

    /** Fetch submissions for a specific student + rubric (no teacherKey needed) */
    async fetchEssaySubmissionsForStudent(
        rubricId: string,
        studentId: string
    ): Promise<
        Array<{
            id: string;
            assignmentId: string;
            studentEmail: string | null;
            wordCount: number;
            wordLimitStatus: 'ok' | 'under' | 'over' | null;
            submittedAt: string;
            storagePath: string;
        }>
    > {
        const { data, error } = await this.db()
            .from('essay_submissions')
            .select(
                'id, assignment_id, student_email, word_count, word_limit_status, submitted_at, storage_path, essay_assignments!inner(rubric_id, student_id)'
            )
            .eq('essay_assignments.rubric_id', rubricId)
            .eq('essay_assignments.student_id', studentId)
            .order('submitted_at', { ascending: false });
        if (error || !data) return [];
        return data.map((r) => ({
            id: r.id,
            assignmentId: r.assignment_id,
            studentEmail: r.student_email ?? null,
            wordCount: r.word_count,
            wordLimitStatus: (r.word_limit_status as 'ok' | 'under' | 'over' | null) ?? null,
            submittedAt: r.submitted_at,
            storagePath: r.storage_path,
        }));
    }

    /**
     * Fetch essay assignments belonging to the currently logged-in student.
     * Scoped by RLS via get_my_essay_assignment_ids() — students only see their own rows.
     * Also returns whether the student has already submitted each assignment so the portal
     * can distinguish pending from completed.
     */
    async fetchMyMarkedDocuments(): Promise<StudentMarkedDocument[]> {
        const { data, error } = await this.db().rpc('get_my_marked_documents');
        if (error || !data) return [];
        return (
            data as Array<{
                attachment_id: string;
                student_id: string;
                name: string | null;
                corrected_html: string;
                marks: StudentVisibleMark[] | null;
            }>
        ).map((row) => ({
            attachmentId: row.attachment_id,
            studentId: row.student_id,
            name: row.name ?? '',
            correctedHtml: row.corrected_html,
            marks: row.marks ?? [],
        }));
    }

    async fetchMyEssayAssignments(): Promise<StudentEssayAssignmentSummary[]> {
        const { data, error } = await this.db()
            .from('essay_assignments')
            .select(
                'id, rubric_id, student_id, title, prompt, min_words, max_words, time_limit_minutes, require_seb, read_only_after_submit, created_at, expires_at, content_language, essay_submissions(submitted_at, word_count)'
            )
            .order('created_at', { ascending: false });
        if (error || !data) return [];
        return data.map((r) => {
            const subs = r.essay_submissions as unknown as Array<{ submitted_at: string; word_count: number }> | null;
            const latest = subs?.[0] ?? null;
            return {
                teacherKey: r.id,
                rubricId: r.rubric_id,
                studentId: r.student_id,
                title: r.title,
                prompt: r.prompt ?? null,
                minWords: r.min_words ?? null,
                maxWords: r.max_words ?? null,
                timeLimitMinutes: r.time_limit_minutes ?? null,
                requireSEB: r.require_seb,
                readOnlyAfterSubmit: r.read_only_after_submit,
                createdAt: r.created_at,
                expiresAt: r.expires_at ?? null,
                contentLanguage: (r as { content_language?: string | null }).content_language ?? undefined,
                submission: latest ? { submittedAt: latest.submitted_at, wordCount: latest.word_count } : null,
            };
        });
    }

    /** Fetch a single essay assignment owned by this teacher, by its teacherKey (= row id). */
    async fetchEssayAssignmentByKey(
        teacherKey: string
    ): Promise<{ rubricId: string; studentId: string; title: string } | null> {
        const { data, error } = await this.db()
            .from('essay_assignments')
            .select('rubric_id, student_id, title')
            .eq('id', teacherKey)
            .eq('owner_id', this.uid())
            .maybeSingle();
        if (error || !data) return null;
        return { rubricId: data.rubric_id, studentId: data.student_id, title: data.title };
    }

    async deleteEssaySubmission(submissionId: string, storagePath: string): Promise<SyncResult> {
        // Remove the file first (best-effort)
        await this.db()
            .storage.from('essays')
            .remove([storagePath])
            .catch(() => {});
        const { error } = await this.db().from('essay_submissions').delete().eq('id', submissionId);
        return error ? { success: false, error: error.message } : { success: true };
    }

    async getEssaySignedUrl(storagePath: string): Promise<string | null> {
        const { data, error } = await this.db().storage.from('essays').createSignedUrl(storagePath, 3600);
        return error ? null : (data?.signedUrl ?? null);
    }

    // ── Settings ──────────────────────────────────────────────────────────────

    async fetchSettings(): Promise<AppSettings | null> {
        const { data, error } = await this.db()
            .from('user_settings')
            .select('settings')
            .eq('user_id', this.uid())
            .maybeSingle();
        if (error) throw error;
        return (data?.settings as AppSettings) ?? null;
    }

    async saveSettings(s: AppSettings): Promise<SyncResult> {
        const { error } = await this.db().from('user_settings').upsert(
            {
                user_id: this.uid(),
                settings: s,
            },
            { onConflict: 'user_id' }
        );
        return error ? { success: false, error: error.message } : { success: true };
    }

    // ── Rubric Sharing ────────────────────────────────────────────────────────

    async shareRubric(rubricId: string, targetUserId: string, mode: 'read' | 'edit'): Promise<SyncResult> {
        const { error } = await this.db().from('rubric_shares').upsert(
            {
                rubric_id: rubricId,
                user_id: targetUserId,
                mode,
            },
            { onConflict: 'rubric_id,user_id' }
        );
        return error ? { success: false, error: error.message } : { success: true };
    }

    async unshareRubric(rubricId: string, targetUserId: string): Promise<SyncResult> {
        const { error } = await this.db()
            .from('rubric_shares')
            .delete()
            .eq('rubric_id', rubricId)
            .eq('user_id', targetUserId);
        return error ? { success: false, error: error.message } : { success: true };
    }

    async fetchRubricShares(
        rubricId: string
    ): Promise<{ userId: string; email?: string; displayName?: string; mode: 'read' | 'edit' }[]> {
        const { data, error } = await this.db()
            .from('rubric_shares')
            .select('user_id, mode, profiles(email, display_name)')
            .eq('rubric_id', rubricId);
        if (error) {
            console.error('fetchRubricShares', error);
            return [];
        }
        return (data ?? []).map((row) => {
            const p = (row as unknown as { profiles: { email?: string; display_name?: string } | null }).profiles;
            return {
                userId: row.user_id as string,
                email: p?.email ?? undefined,
                displayName: p?.display_name ?? undefined,
                mode: row.mode as 'read' | 'edit',
            };
        });
    }

    /**
     * My role in each class shared with me ('viewer' | 'editor'). Classes I own have no row: the
     * class_members RLS lets a member read only their own row, which is exactly this.
     */
    async fetchMyClassRoles(): Promise<Record<string, 'viewer' | 'editor'>> {
        const { data, error } = await this.db()
            .from('class_members')
            .select('class_id, role')
            .eq('user_id', this.uid());
        if (error) throw new Error(error.message);
        const roles: Record<string, 'viewer' | 'editor'> = {};
        for (const row of (data ?? []) as { class_id: string; role: string }[]) {
            roles[row.class_id] = row.role === 'editor' ? 'editor' : 'viewer';
        }
        return roles;
    }

    /**
     * Display names for colleague profile ids (e.g. a grade's lastEditedBy). Profile RLS (077)
     * already limits this to the caller's school and the colleagues they share a class or rubric
     * with; ids it hides are simply missing from the result.
     */
    async fetchProfileNames(ids: string[]): Promise<Record<string, string>> {
        const unique = [...new Set(ids.filter(Boolean))];
        if (unique.length === 0) return {};
        const { data, error } = await this.db().from('profiles').select('id, display_name, email').in('id', unique);
        if (error || !data) return {};
        const names: Record<string, string> = {};
        for (const row of data as { id: string; display_name: string | null; email: string | null }[]) {
            const name = row.display_name?.trim() || row.email || '';
            if (name) names[row.id] = name;
        }
        return names;
    }

    async lookupUserByEmail(email: string): Promise<{ userId: string; displayName?: string } | null> {
        const { data, error } = await this.db().rpc('find_profile_by_email', { p_email: email.trim().toLowerCase() });
        if (error) throw new Error(error.message);
        const row = (data as { id: string; display_name: string | null }[] | null)?.[0];
        if (!row) return null;
        return { userId: row.id, displayName: row.display_name ?? undefined };
    }

    async shareRubricWithEmail(
        rubricId: string,
        email: string,
        mode: 'read' | 'edit'
    ): Promise<SyncResult & { notFound?: boolean }> {
        let user: { userId: string; displayName?: string } | null;
        try {
            user = await this.lookupUserByEmail(email);
        } catch (e) {
            return { success: false, error: e instanceof Error ? e.message : String(e) };
        }
        if (!user) return { success: false, notFound: true, error: `No account found for ${email}` };
        return this.shareRubric(rubricId, user.userId, mode);
    }

    // ── Material sharing with co-teachers / school (migration 095) ───────────

    /** Colleagues' rubrics or tests the caller may open, with the folders they are filed in. */
    async fetchSharedMaterials<T extends Rubric | Test>(
        kind: 'rubric' | 'test'
    ): Promise<{ items: SharedEntry<T>[]; folders: SharedEntry<Folder>[] }> {
        const { data, error } = await this.db().rpc('list_shared_materials', { p_kind: kind });
        if (error) throw new Error(error.message);
        const rows = (data ?? []) as {
            owner_id: string;
            owner_name: string | null;
            item_kind: string;
            data: unknown;
            access: string | null;
        }[];
        const items: SharedEntry<T>[] = [];
        const folders: SharedEntry<Folder>[] = [];
        for (const row of rows) {
            if (!row.data) continue;
            const base = {
                ownerId: row.owner_id,
                ownerName: row.owner_name ?? '',
                access: (row.access === 'edit' ? 'edit' : 'view') as MaterialAccess,
            };
            if (row.item_kind === 'folder') folders.push({ ...base, item: row.data as Folder });
            else items.push({ ...base, item: row.data as T });
        }
        return { items, folders };
    }

    /**
     * Saves a colleague's rubric or test the caller has edit access to. A plain UPDATE, never an
     * upsert: an upsert would try to insert the row as the caller's own. The server keeps the
     * owner's sharing, folder and list position whatever the payload says (protect_shared_material).
     */
    async updateSharedMaterial(kind: 'rubric' | 'test', item: Rubric | Test): Promise<SyncResult> {
        const table = kind === 'rubric' ? 'rubrics' : 'tests';
        const row: Record<string, unknown> = { data: item };
        if (kind === 'rubric' && item.updatedAt) row.updated_at = item.updatedAt;
        const { data, error } = await this.db().from(table).update(row).eq('id', item.id).select('id');
        if (error) return { success: false, error: error.message };
        if (!data || data.length === 0) return { success: false, error: 'not_permitted' };
        return { success: true };
    }

    // ── Marketplace (rubrics, tests, flashcard decks — roadmap 24.4) ──────────

    private mapMarketplaceListing(row: {
        id: string;
        school_id: string;
        published_by: string;
        kind: string;
        rubric_snapshot: unknown;
        name: string;
        subject: string | null;
        description: string | null;
        attribution: string | null;
        cefr_levels: string[] | null;
        language: string | null;
        writing_focus: string[] | null;
        school_year: string | null;
        upvote_count: number;
        created_at: string;
        updated_at: string;
    }): MarketplaceListing {
        return {
            id: row.id,
            schoolId: row.school_id,
            publishedBy: row.published_by,
            kind: (row.kind as MarketplaceListingKind) || 'rubric',
            snapshot: row.rubric_snapshot as Rubric | Test | FlashcardDeck | QuestionBankItem | MarketplaceLivePrompt,
            name: row.name,
            subject: row.subject ?? undefined,
            description: row.description ?? undefined,
            attribution: row.attribution ?? undefined,
            cefrLevels: (row.cefr_levels as CefrLevel[] | null) ?? undefined,
            language: row.language ?? undefined,
            writingFocus: (row.writing_focus as LiveWritingFocus[] | null) ?? undefined,
            schoolYear: (row.school_year as SchoolYear | null) ?? undefined,
            upvoteCount: row.upvote_count,
            createdAt: row.created_at,
            updatedAt: row.updated_at,
        };
    }

    private static readonly MARKETPLACE_LISTING_COLUMNS =
        'id, school_id, published_by, kind, rubric_snapshot, name, subject, description, attribution, cefr_levels, language, writing_focus, school_year, upvote_count, created_at, updated_at';

    /** RLS scopes results to the caller's school; schoolId here is just a hint for callers, not an extra filter. */
    async listMarketplaceListings(schoolId: string): Promise<MarketplaceListing[]> {
        if (!this.client || !this.userId) return [];
        const { data, error } = await this.client
            .from('marketplace_listings')
            .select(SupabaseAdapter.MARKETPLACE_LISTING_COLUMNS)
            .eq('school_id', schoolId)
            .order('created_at', { ascending: false });
        if (error || !data) {
            if (error) console.error('listMarketplaceListings', error);
            return [];
        }
        return data.map((row) => this.mapMarketplaceListing(row));
    }

    async publishToMarketplace(
        schoolId: string,
        kind: MarketplaceListingKind,
        entity: Rubric | Test | FlashcardDeck | QuestionBankItem | MarketplaceLivePrompt,
        attribution?: string,
        options?: {
            name?: string;
            subject?: string;
            description?: string;
            cefrLevels?: CefrLevel[];
            language?: string;
            writingFocus?: LiveWritingFocus[];
            schoolYear?: SchoolYear;
        }
    ): Promise<MarketplaceListing | null> {
        if (!this.client || !this.userId) return null;
        const subject = kind === 'rubric' ? ((entity as Rubric).subject ?? null) : null;
        // QuestionBankItem has neither a `.name` nor a `.description` field — callers must pass
        // `options.name` for that kind; the `in` checks keep this generic across the other kinds.
        const fallbackName = 'name' in entity ? entity.name : undefined;
        const fallbackDescription = 'description' in entity ? entity.description : undefined;
        const { data, error } = await this.client
            .from('marketplace_listings')
            .insert({
                school_id: schoolId,
                published_by: this.userId,
                kind,
                rubric_snapshot: entity,
                name: options?.name ?? fallbackName ?? '',
                subject: options?.subject ?? subject,
                description: options?.description ?? fallbackDescription ?? null,
                attribution: attribution ?? null,
                cefr_levels: options?.cefrLevels?.length ? options.cefrLevels : null,
                language: options?.language || null,
                writing_focus: options?.writingFocus?.length ? options.writingFocus : null,
                school_year: options?.schoolYear || null,
            })
            .select(SupabaseAdapter.MARKETPLACE_LISTING_COLUMNS)
            .single();
        if (error || !data) {
            if (error) console.error('publishToMarketplace', error);
            return null;
        }
        return this.mapMarketplaceListing(data);
    }

    /**
     * Fetches a listing's snapshot and materializes it as a new local entity (Rubric, Test,
     * or FlashcardDeck depending on `kind`). Does not write anywhere — caller must add the
     * returned entity via the normal AppContext/storage.ts path so localStorage stays the
     * single write point.
     */
    async cloneMarketplaceListing(listingId: string): Promise<{
        kind: MarketplaceListingKind;
        entity: Rubric | Test | FlashcardDeck | QuestionBankItem | MarketplaceLivePrompt;
    } | null> {
        if (!this.client || !this.userId) return null;
        const { data, error } = await this.client
            .from('marketplace_listings')
            .select('kind, rubric_snapshot')
            .eq('id', listingId)
            .single();
        if (error || !data) {
            if (error) console.error('cloneMarketplaceListing', error);
            return null;
        }
        const kind = ((data.kind as MarketplaceListingKind) || 'rubric') as MarketplaceListingKind;
        // Older rubric listings (pre-Phase 18.4) may still have a `versions` array embedded in
        // the stored snapshot; drop it so a cloned rubric never resurrects it.
        const { versions: _versions, ...snapshot } = data.rubric_snapshot as Rubric & { versions?: unknown };
        const now = new Date().toISOString();
        return {
            kind,
            entity: {
                ...snapshot,
                id: nanoid(),
                createdAt: now,
                updatedAt: now,
            } as Rubric | Test | FlashcardDeck | QuestionBankItem | MarketplaceLivePrompt,
        };
    }

    /** Publisher-only (RLS). Clones already materialised from the snapshot are unaffected. */
    async deleteMarketplaceListing(listingId: string): Promise<SyncResult> {
        if (!this.client || !this.userId) return { success: false, error: 'Not connected' };
        const { error } = await this.client.from('marketplace_listings').delete().eq('id', listingId);
        return error ? { success: false, error: error.message } : { success: true };
    }

    async upvoteListing(listingId: string): Promise<SyncResult> {
        if (!this.client || !this.userId) return { success: false, error: 'Not connected' };
        const { error } = await this.client
            .from('marketplace_upvotes')
            .upsert({ listing_id: listingId, profile_id: this.userId }, { onConflict: 'listing_id,profile_id' });
        return error ? { success: false, error: error.message } : { success: true };
    }

    async removeUpvote(listingId: string): Promise<SyncResult> {
        if (!this.client || !this.userId) return { success: false, error: 'Not connected' };
        const { error } = await this.client
            .from('marketplace_upvotes')
            .delete()
            .eq('listing_id', listingId)
            .eq('profile_id', this.userId);
        return error ? { success: false, error: error.message } : { success: true };
    }

    // ── Class Sharing ─────────────────────────────────────────────────────────

    async addClassMember(
        classId: string,
        targetUserId: string,
        role: 'viewer' | 'editor' = 'viewer'
    ): Promise<SyncResult> {
        const { error } = await this.db().from('class_members').upsert(
            {
                class_id: classId,
                user_id: targetUserId,
                role,
            },
            { onConflict: 'class_id,user_id' }
        );
        return error ? { success: false, error: error.message } : { success: true };
    }

    async addClassMemberByEmail(
        classId: string,
        email: string,
        role: 'viewer' | 'editor' = 'viewer'
    ): Promise<SyncResult & { notFound?: boolean; isSelf?: boolean }> {
        let user: { userId: string; displayName?: string } | null;
        try {
            user = await this.lookupUserByEmail(email);
        } catch (e) {
            return { success: false, error: e instanceof Error ? e.message : String(e) };
        }
        if (!user) return { success: false, notFound: true, error: `No account found for ${email}` };
        // A self-membership would make the owner look like a co-teacher of their own class.
        if (user.userId === this.userId)
            return { success: false, isSelf: true, error: 'Cannot share a class with yourself' };
        return this.addClassMember(classId, user.userId, role);
    }

    async removeClassMember(classId: string, targetUserId: string): Promise<SyncResult> {
        const { error } = await this.db()
            .from('class_members')
            .delete()
            .eq('class_id', classId)
            .eq('user_id', targetUserId);
        return error ? { success: false, error: error.message } : { success: true };
    }

    async fetchClassMembers(
        classId: string
    ): Promise<{ userId: string; email?: string; displayName?: string; role: 'viewer' | 'editor' }[]> {
        const { data, error } = await this.db()
            .from('class_members')
            .select('user_id, role, profiles(email, display_name)')
            .eq('class_id', classId);
        if (error) {
            console.error('fetchClassMembers', error);
            return [];
        }
        return (data ?? []).map((row) => {
            const p = (row as unknown as { profiles: { email?: string; display_name?: string } | null }).profiles;
            return {
                userId: row.user_id as string,
                email: p?.email ?? undefined,
                displayName: p?.display_name ?? undefined,
                role: row.role as 'viewer' | 'editor',
            };
        });
    }

    // ── Account deletion ──────────────────────────────────────────────────────

    /**
     * Erases every row and storage object the signed-in user owns (#642). Storage goes first:
     * essay files are found through essay_assignments rows that erase_my_data() removes, so a
     * storage failure stops before any rows are touched and a retry can still find everything.
     * `failed` names each bucket or table that could not be cleared.
     */
    async deleteAllMyData(): Promise<SyncResult & { failed: string[] }> {
        const db = this.db();
        const { data: objects, error: listError } = await db.rpc('my_storage_objects');
        if (listError) return { success: false, error: listError.message, failed: ['storage'] };

        const byBucket = new Map<string, string[]>();
        for (const o of (objects ?? []) as { bucket_id: string; name: string }[]) {
            byBucket.set(o.bucket_id, [...(byBucket.get(o.bucket_id) ?? []), o.name]);
        }
        const failed: string[] = [];
        for (const [bucket, paths] of byBucket) {
            for (let i = 0; i < paths.length; i += 100) {
                const chunk = paths.slice(i, i + 100);
                const { data, error } = await db.storage.from(bucket).remove(chunk);
                // Storage RLS skips objects it won't delete without raising, so compare counts too.
                if (error || (data?.length ?? 0) < chunk.length) {
                    failed.push(`storage:${bucket}`);
                    break;
                }
            }
        }
        if (failed.length > 0) return { success: false, error: failed.join(', '), failed };

        const { data: erased, error: eraseError } = await db.rpc('erase_my_data');
        if (eraseError) return { success: false, error: eraseError.message, failed: ['database'] };
        failed.push(...Object.keys((erased as { errors?: Record<string, string> } | null)?.errors ?? {}));
        return failed.length > 0 ? { success: false, error: failed.join(', '), failed } : { success: true, failed };
    }

    /**
     * Erases one student (#644): every row keyed to them and their files. Files go first, while
     * the rows that locate them still exist; a list or remove error stops before any row is
     * touched so a retry can find everything. Objects Storage RLS silently keeps (voice feedback
     * another grader recorded in their own folder) can't be removed with this session — they are
     * passed to erase_student(), which records them in the audit log, and returned as
     * `leftoverFiles`.
     */
    async eraseStudentData(
        studentId: string
    ): Promise<SyncResult & { failed: string[]; leftoverFiles: { bucket: string; name: string }[] }> {
        const db = this.db();
        const { data: objects, error: listError } = await db.rpc('student_storage_objects', {
            p_student_id: studentId,
        });
        if (listError) return { success: false, error: listError.message, failed: ['storage'], leftoverFiles: [] };

        const byBucket = new Map<string, string[]>();
        for (const o of (objects ?? []) as { bucket_id: string; name: string }[]) {
            byBucket.set(o.bucket_id, [...(byBucket.get(o.bucket_id) ?? []), o.name]);
        }
        const leftoverFiles: { bucket: string; name: string }[] = [];
        for (const [bucket, paths] of byBucket) {
            for (let i = 0; i < paths.length; i += 100) {
                const chunk = paths.slice(i, i + 100);
                const { data, error } = await db.storage.from(bucket).remove(chunk);
                if (error) {
                    return { success: false, error: error.message, failed: [`storage:${bucket}`], leftoverFiles: [] };
                }
                const removed = new Set((data ?? []).map((d: { name: string }) => d.name));
                for (const name of chunk) if (!removed.has(name)) leftoverFiles.push({ bucket, name });
            }
        }

        const { data: erased, error: eraseError } = await db.rpc('erase_student', {
            p_student_id: studentId,
            p_storage_failures: leftoverFiles,
        });
        if (eraseError) return { success: false, error: eraseError.message, failed: ['database'], leftoverFiles };
        const errors = (erased as { errors?: Record<string, string> } | null)?.errors ?? {};
        // erase_student() stops at the first failing table and marks the rest 'skipped'.
        const failed = Object.keys(errors).filter((table) => errors[table] !== 'skipped');
        return failed.length > 0
            ? { success: false, error: failed.join(', '), failed, leftoverFiles }
            : { success: true, failed, leftoverFiles };
    }
}
