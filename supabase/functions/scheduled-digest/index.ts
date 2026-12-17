// Edge Function: scheduled-digest
// Triggered nightly by pg_cron's net.http_post (see migration 059_scheduled_digest.sql).
// Extended in migration 066 (roadmap 30.2) from a single moderation-only digest to three
// independent per-category opt-ins (moderation disputes, overdue grading, unread student
// messages — the same three the in-app Notification Center surfaces). For every teacher/
// admin who opted into at least one category and has a non-zero count in at least one of
// their enabled categories, sends a single combined email listing each non-zero category.

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { pingHeartbeat } from '../_shared/heartbeat.ts';
import {
    digestTotal,
    isDigestLanguage,
    renderDigestEmail,
    type DigestCounts,
    type DigestDetails,
    type DigestLanguage,
    type DigestModerationItem,
    type DigestOverdueItem,
    type DigestUnreadMessageItem,
} from '../_shared/notificationEmails.ts';
import { isValidEmailAddress } from '../_shared/smtp.ts';
import { appLink, mailConfigured, sendEmail } from '../_deno/mail.ts';
import { secretsMatch } from '../_shared/secureCompare.ts';

const PAGE_SIZE = 1000;

interface DigestFlags {
    moderation: boolean;
    overdueGrading: boolean;
    unreadMessages: boolean;
}

interface OptedInProfile {
    id: string;
    email: string | null;
    displayName: string | null;
    flags: DigestFlags;
    overdueThresholdDays: number | null;
    digestLanguage: DigestLanguage | null;
}

interface DigestBundle {
    counts: DigestCounts;
    details: DigestDetails;
}

serve(async (req) => {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !serviceKey) {
        return new Response(JSON.stringify({ error: 'Server misconfigured' }), { status: 500 });
    }

    // pg_cron passes the service role key as the bearer token (see migration 059).
    const authHeader = req.headers.get('Authorization') ?? '';
    if (!secretsMatch(authHeader, `Bearer ${serviceKey}`)) {
        return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
    }

    const admin = createClient(supabaseUrl, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });

    let profiles: OptedInProfile[];
    try {
        profiles = await fetchOptedInProfiles(admin);
    } catch (e) {
        console.error('[scheduled-digest] failed to list opted-in profiles', e);
        return new Response(JSON.stringify({ error: 'Failed to list opted-in profiles' }), { status: 500 });
    }

    if (profiles.length > 0 && !mailConfigured()) {
        console.error('[scheduled-digest] SMTP_HOST / SMTP_ADMIN_EMAIL are not set; no digest can be sent');
        return new Response(JSON.stringify({ error: 'SMTP is not configured' }), { status: 500 });
    }

    // Batch digest RPCs (migration 127) return counts plus the oldest items per
    // category; when they are not deployed yet, fall back to the count-only batch
    // RPCs (098) and then to the per-owner RPCs, so the digest keeps working.
    let digest: Record<string, DigestBundle>;
    try {
        digest = await fetchDigestBatch(admin, profiles);
    } catch (e) {
        console.warn('[scheduled-digest] batch digest unavailable, falling back to per-owner RPCs', e);
        digest = {};
    }

    let sent = 0;
    let skipped = 0;
    const errors: Array<{ userId: string; error: string }> = [];

    for (const profile of profiles) {
        if (!profile.email || !isValidEmailAddress(profile.email)) {
            skipped++;
            continue;
        }
        try {
            const bundle = digest[profile.id];
            const counts = bundle?.counts ?? (await enabledCounts(admin, profile));
            if (!digestTotal(counts)) {
                skipped++;
                continue;
            }
            const details = bundle && Object.keys(bundle.details).length > 0 ? bundle.details : undefined;

            const rendered = renderDigestEmail({
                teacherName: profile.displayName,
                counts,
                details,
                overdueThresholdDays: profile.overdueThresholdDays,
                language: profile.digestLanguage,
                appUrl: appLink('/'),
                links: {
                    overdueGrading: appLink('/to-grade'),
                    unreadMessages: appLink('/messages'),
                    moderation: appLink('/second-marking'),
                },
            });
            const result = await sendEmail({ to: profile.email, ...rendered });
            if (!result.sent) throw new Error(result.reason);
            sent++;
        } catch (e) {
            errors.push({ userId: profile.id, error: e instanceof Error ? e.message : String(e) });
        }
    }

    if (errors.length === 0) await pingHeartbeat(Deno.env.get('DIGEST_HEARTBEAT_URL'));
    return new Response(JSON.stringify({ sent, skipped, errors }), { status: 200 });
});

// Only calls the RPC for a category the teacher actually opted into — an unopted-in
// category's count is never computed, matching the pre-30.2 behavior for teachers who
// only ever had the moderation flag.
async function enabledCounts(admin: SupabaseClient, profile: OptedInProfile): Promise<DigestCounts> {
    const [moderation, overdueGrading, unreadMessages] = await Promise.all([
        profile.flags.moderation ? rpcCount(admin, 'get_pending_moderation_count', profile.id) : 0,
        profile.flags.overdueGrading ? rpcCount(admin, 'get_overdue_grading_count', profile.id) : 0,
        profile.flags.unreadMessages ? rpcCount(admin, 'get_unread_messages_count', profile.id) : 0,
    ]);
    return { moderation, overdueGrading, unreadMessages };
}

interface DigestDetailRow {
    owner_id: string;
    count: number;
    oldest_at: string | null;
    items: unknown;
}

async function batchDigestRpc(
    admin: SupabaseClient,
    fn: 'get_pending_moderation_digest' | 'get_overdue_grading_digest' | 'get_unread_messages_digest',
    targetOwners: string[]
): Promise<DigestDetailRow[]> {
    const rows: DigestDetailRow[] = [];
    const CHUNK = 500;
    for (let i = 0; i < targetOwners.length; i += CHUNK) {
        const { data, error } = await admin.rpc(fn, { target_owners: targetOwners.slice(i, i + CHUNK) });
        if (error) throw new Error(fn + ': ' + error.message);
        if (!Array.isArray(data)) continue;
        for (const r of data as Array<{
            owner_id?: unknown;
            count?: unknown;
            oldest_at?: unknown;
            items?: unknown;
        }>) {
            if (typeof r?.owner_id !== 'string') continue;
            rows.push({
                owner_id: r.owner_id,
                count: typeof r.count === 'number' ? r.count : 0,
                oldest_at: typeof r.oldest_at === 'string' ? r.oldest_at : null,
                items: r.items,
            });
        }
    }
    return rows;
}

async function detailRowsOrNull(
    admin: SupabaseClient,
    fn: 'get_pending_moderation_digest' | 'get_overdue_grading_digest' | 'get_unread_messages_digest',
    targetOwners: string[]
): Promise<DigestDetailRow[] | null> {
    if (targetOwners.length === 0) return [];
    try {
        return await batchDigestRpc(admin, fn, targetOwners);
    } catch (e) {
        console.warn(
            '[scheduled-digest] digest detail RPC unavailable, falling back to counts',
            fn,
            e instanceof Error ? e.message : String(e)
        );
        return null;
    }
}

/**
 * Calls a batch RPC, chunking the owner list so no single response can hit the
 * PostgREST row cap (missing rows would otherwise stay at zero without
 * triggering the per-owner fallback). Empty input skips the RPC.
 */
async function batchRpc(
    admin: SupabaseClient,
    fn: 'get_pending_moderation_counts' | 'get_overdue_grading_counts' | 'get_unread_messages_counts',
    targetOwners: string[]
): Promise<Array<{ owner_id: string; count: number }>> {
    const rows: Array<{ owner_id: string; count: number }> = [];
    const CHUNK = 500;
    for (let i = 0; i < targetOwners.length; i += CHUNK) {
        const { data, error } = await admin.rpc(fn, { target_owners: targetOwners.slice(i, i + CHUNK) });
        if (error) throw new Error(fn + ': ' + error.message);
        if (!Array.isArray(data)) continue;
        for (const r of data as Array<{ owner_id?: unknown; count?: unknown }>) {
            if (typeof r?.owner_id !== 'string') continue;
            rows.push({ owner_id: r.owner_id, count: typeof r.count === 'number' ? r.count : 0 });
        }
    }
    return rows;
}

async function rpcCount(
    admin: SupabaseClient,
    fn: 'get_pending_moderation_count' | 'get_overdue_grading_count' | 'get_unread_messages_count',
    targetOwner: string
): Promise<number> {
    const { data, error } = await admin.rpc(fn, { target_owner: targetOwner });
    if (error) throw new Error(error.message);
    return typeof data === 'number' ? data : 0;
}

function parseThresholdDays(value: unknown): number | null {
    const text = typeof value === 'number' || typeof value === 'string' ? String(value) : '';
    return /^\d{1,4}$/.test(text) ? Number.parseInt(text, 10) : null;
}

function asItems<T>(value: unknown): T[] {
    return Array.isArray(value) ? (value as T[]) : [];
}

/**
 * Batch detail path (migration 127): one batched RPC per opted-in category,
 * returning counts plus the oldest items. A missing detail function falls back
 * to the 098 count RPC for that category; the caller falls back to per-owner
 * counts if even that throws.
 */
async function fetchDigestBatch(
    admin: SupabaseClient,
    profiles: OptedInProfile[]
): Promise<Record<string, DigestBundle>> {
    const idsFor = (flag: keyof DigestFlags): string[] => [
        ...new Set(profiles.filter((p) => p.flags[flag]).map((p) => p.id)),
    ];
    const moderationIds = idsFor('moderation');
    const overdueIds = idsFor('overdueGrading');
    const unreadIds = idsFor('unreadMessages');
    const [moderationRows, overdueRows, unreadRows] = await Promise.all([
        detailRowsOrNull(admin, 'get_pending_moderation_digest', moderationIds),
        detailRowsOrNull(admin, 'get_overdue_grading_digest', overdueIds),
        detailRowsOrNull(admin, 'get_unread_messages_digest', unreadIds),
    ]);

    const out: Record<string, DigestBundle> = {};
    for (const p of profiles) {
        out[p.id] = { counts: { moderation: 0, overdueGrading: 0, unreadMessages: 0 }, details: {} };
    }

    if (moderationRows === null) {
        const rows = await batchRpc(admin, 'get_pending_moderation_counts', moderationIds);
        for (const row of rows) {
            if (out[row.owner_id]) out[row.owner_id].counts.moderation = row.count;
        }
    } else {
        for (const row of moderationRows) {
            const entry = out[row.owner_id];
            if (!entry) continue;
            entry.counts.moderation = row.count;
            entry.details.moderation = {
                count: row.count,
                oldestAt: row.oldest_at,
                items: asItems<DigestModerationItem>(row.items),
            };
        }
    }

    if (overdueRows === null) {
        const rows = await batchRpc(admin, 'get_overdue_grading_counts', overdueIds);
        for (const row of rows) {
            if (out[row.owner_id]) out[row.owner_id].counts.overdueGrading = row.count;
        }
    } else {
        for (const row of overdueRows) {
            const entry = out[row.owner_id];
            if (!entry) continue;
            entry.counts.overdueGrading = row.count;
            entry.details.overdueGrading = {
                count: row.count,
                oldestAt: row.oldest_at,
                items: asItems<DigestOverdueItem>(row.items),
            };
        }
    }

    if (unreadRows === null) {
        const rows = await batchRpc(admin, 'get_unread_messages_counts', unreadIds);
        for (const row of rows) {
            if (out[row.owner_id]) out[row.owner_id].counts.unreadMessages = row.count;
        }
    } else {
        for (const row of unreadRows) {
            const entry = out[row.owner_id];
            if (!entry) continue;
            entry.counts.unreadMessages = row.count;
            entry.details.unreadMessages = {
                count: row.count,
                oldestAt: row.oldest_at,
                items: asItems<DigestUnreadMessageItem>(row.items),
            };
        }
    }

    return out;
}

// The Supabase API caps a single response at 1000 rows, same paging concern as
// nightly-backup's fetchAllOwnerProfiles.
async function fetchOptedInProfiles(admin: SupabaseClient): Promise<OptedInProfile[]> {
    const all: OptedInProfile[] = [];
    let from = 0;
    for (;;) {
        const { data, error } = await admin
            .from('user_settings')
            .select('user_id, settings, profiles!inner(email, display_name)')
            .or(
                'settings->>digestEmailEnabled.eq.true,settings->>digestOverdueGradingEnabled.eq.true,settings->>digestUnreadMessagesEnabled.eq.true'
            )
            .order('user_id')
            .range(from, from + PAGE_SIZE - 1);
        if (error) throw new Error(error.message);
        for (const row of (data ?? []) as unknown as Array<{
            user_id: string;
            settings: Record<string, unknown> | null;
            profiles: { email: string | null; display_name: string | null } | null;
        }>) {
            const settings = row.settings ?? {};
            all.push({
                id: row.user_id,
                email: row.profiles?.email ?? null,
                displayName: row.profiles?.display_name ?? null,
                flags: {
                    moderation: settings.digestEmailEnabled === true,
                    overdueGrading: settings.digestOverdueGradingEnabled === true,
                    unreadMessages: settings.digestUnreadMessagesEnabled === true,
                },
                overdueThresholdDays: parseThresholdDays(settings.overdueReminderThreshold),
                digestLanguage: isDigestLanguage(settings.digestLanguage) ? settings.digestLanguage : null,
            });
        }
        if (!data || data.length < PAGE_SIZE) break;
        from += PAGE_SIZE;
    }
    return all;
}
