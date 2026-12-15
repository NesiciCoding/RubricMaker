import { useCallback, useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getMonitorClient, releaseStaleChannels } from '../utils/monitorClient';
import type { ProctorEvent, CefrLevel } from '../types';

const HEARTBEAT_INTERVAL_MS = 20_000;
// One retry covers the monitor finishing its own subscribe; later monitors `probe` instead of the
// whole class re-announcing.
const JOIN_ANNOUNCE_RETRY_MS = 1_500;
const IDLE_THRESHOLD_MS = 60_000;
const SNAPSHOT_INTERVAL_MS = 5_000;
// Every tick carries the cheap signals (word count, answers, questions asked), but full prose for a
// whole class every 5s is far more traffic than a roster needs — so draft text rides along at most
// once a minute. A teacher entering the spotlight view broadcasts `spotlight`, which lifts the
// text throttle for that one student.
const ROSTER_TEXT_INTERVAL_MS = 60_000;
const TAB_SWITCH_DEDUPE_MS = 750;
// Outlives one missed renewal of the teacher's 10s spotlight broadcast, so a brief hiccup keeps the
// fast cadence but a monitor that went away stops it.
const SPOTLIGHT_LEASE_MS = 15_000;

// Proctor events are broadcast live, but a reload before hand-in would otherwise lose them: the
// monitor would forget a tab switch or a paste that already happened. Keep the meaningful ones in
// localStorage until the submission claims them, so a reload, a flaky connection or a long test
// still hands in the whole log. Heartbeats are periodic noise and are deliberately not stored.
const EVENT_STORAGE_PREFIX = 'rm_monitor_events:';
const EVENT_STORAGE_LIMIT = 200;
// The stored log is a recovery buffer, not a record: events nobody claims within a day belong to no
// hand-in a teacher will ever read, so they are dropped instead of sitting in storage forever.
const EVENT_STORAGE_TTL_MS = 24 * 60 * 60 * 1000;
const PERSISTED_EVENT_TYPES = new Set([
    'tab_switch',
    'copy',
    'cut',
    'paste',
    'battery',
    'seb_status',
    'nudge',
    'dictogloss_write',
]);

function eventStorageKey(kind: 'test' | 'essay', assignmentKey: string): string {
    return `${EVENT_STORAGE_PREFIX}${kind}:${assignmentKey}`;
}

function isPersistedEvent(event: unknown): event is ProctorEvent {
    return (
        !!event &&
        typeof event === 'object' &&
        typeof (event as { type?: unknown }).type === 'string' &&
        typeof (event as { at?: unknown }).at === 'string' &&
        PERSISTED_EVENT_TYPES.has((event as { type: string }).type)
    );
}

/**
 * The events no submission has claimed yet. `orphaned` marks leftovers of a hand-in the server
 * already accepted: they are in no accepted payload, so a later hand-in can still deliver them —
 * unlike an unclaimed log whose hand-in may still be retried from the outbox, which must not be
 * handed in a second time. A bare array is the format from before hand-ins tracked their leftovers.
 */
interface StoredEventLog {
    events: ProctorEvent[];
    orphaned: boolean;
    updatedAt: number | null;
}

function parseStoredLog(raw: string): StoredEventLog | null {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) return { events: parsed.filter(isPersistedEvent), orphaned: false, updatedAt: null };
    if (!parsed || typeof parsed !== 'object') return null;
    const record = parsed as { events?: unknown; orphaned?: unknown; updatedAt?: unknown };
    if (!Array.isArray(record.events)) return null;
    return {
        events: record.events.filter(isPersistedEvent),
        orphaned: record.orphaned === true,
        updatedAt: typeof record.updatedAt === 'number' ? record.updatedAt : null,
    };
}

function isExpired(log: StoredEventLog): boolean {
    return log.updatedAt !== null && Date.now() - log.updatedAt > EVENT_STORAGE_TTL_MS;
}

function clearStoredEvents(key: string): void {
    try {
        localStorage.removeItem(key);
    } catch {
        // Nothing to clear when storage is unavailable.
    }
}

function readStoredLog(key: string): StoredEventLog | null {
    let raw: string | null;
    try {
        raw = localStorage.getItem(key);
    } catch {
        return null;
    }
    if (!raw) return null;
    try {
        const log = parseStoredLog(raw);
        if (log && !isExpired(log)) {
            // Stamp the older bare-array format so it ages like everything else.
            if (log.updatedAt === null) writeStoredLog(key, { events: log.events, orphaned: log.orphaned });
            return log;
        }
    } catch {
        // Corrupt or hand-edited: nothing can be restored from it.
    }
    clearStoredEvents(key);
    return null;
}

function writeStoredLog(key: string, log: Omit<StoredEventLog, 'updatedAt'>): void {
    try {
        localStorage.setItem(
            key,
            JSON.stringify({
                events: log.events.slice(-EVENT_STORAGE_LIMIT),
                orphaned: log.orphaned,
                updatedAt: Date.now(),
            })
        );
    } catch {
        // Storage full or unavailable: live monitoring still works, only reload recovery is lost.
    }
}

/** An assignment that is never reopened would otherwise keep its last log forever. */
function pruneExpiredLogs(): void {
    try {
        const expired: string[] = [];
        for (let i = 0; i < localStorage.length; i += 1) {
            const key = localStorage.key(i);
            if (!key?.startsWith(EVENT_STORAGE_PREFIX)) continue;
            try {
                const raw = localStorage.getItem(key);
                const log = raw ? parseStoredLog(raw) : null;
                if (log && !isExpired(log)) continue;
            } catch {
                // Unreadable: drop it below.
            }
            expired.push(key);
        }
        for (const key of expired) localStorage.removeItem(key);
    } catch {
        // Storage unavailable: nothing to prune.
    }
}

interface BatteryManagerLike {
    level: number;
    charging: boolean;
    addEventListener: (type: string, listener: () => void) => void;
    removeEventListener: (type: string, listener: () => void) => void;
}

interface NavigatorWithBattery extends Navigator {
    getBattery?: () => Promise<BatteryManagerLike>;
}

interface LiveSessionSnapshot {
    text?: string;
    answers?: unknown;
    wordCount?: number;
    /** Cumulative characters the student typed, never their content. */
    typedChars?: number;
    /** Cumulative characters inserted by paste — the cheapest honest integrity signal. */
    pastedChars?: number;
    /** Current CEFR level/Elo anchor/progress of a generator-engine (roadmap 27.1) placement run in progress, for the Live Monitor's live level display (27.3). */
    generatorLevel?: CefrLevel;
    generatorEloAnchor?: number;
    questionsAsked?: number;
}

export interface UseLiveSessionTelemetryOptions {
    /** Kind of session being monitored — used in the Realtime channel name. */
    kind: 'test' | 'essay';
    /** Stable identifier for this assignment — used in the Realtime channel name. */
    assignmentKey: string;
    /** Telemetry is only captured/broadcast while true. */
    enabled: boolean;
    /** Optional snapshot producer for throttled work-in-progress broadcasts. */
    getSnapshot?: () => LiveSessionSnapshot;
    /** When provided (DB mode), heartbeats/events/snapshots broadcast on a Realtime channel. */
    supabaseUrl?: string;
    supabaseAnonKey?: string;
    /** Called when a teacher sends a "nudge" broadcast on this session's monitor channel. */
    onNudge?: (message: string) => void;
    /**
     * Called with the prose whenever a text-bearing snapshot actually goes out. The channel is
     * ephemeral, so this is the caller's chance to keep the draft somewhere durable for the
     * monitor to seed itself from after a reload or a dropped connection.
     */
    persistDraftText?: (snapshot: { text: string; wordCount?: number }) => void;
}

export interface UseLiveSessionTelemetryReturn {
    events: ProctorEvent[];
    /** True while a teacher is watching this session in the spotlight view (fast snapshots). */
    spotlighted: boolean;
    /**
     * Returns the accumulated event log (excluding ephemeral snapshots) and clears the in-memory
     * copy. The persisted log survives so a failed hand-in can be retried with the same events.
     */
    flush: () => ProctorEvent[];
    /**
     * Drops the events the server accepted — only those. Anything recorded while the hand-in was in
     * flight stays durable rather than being deleted with the accepted log.
     */
    confirmHandIn: (accepted: ProctorEvent[]) => void;
    /**
     * Starts a fresh attempt (a retake): the current attempt's unclaimed log is abandoned with its
     * hand-in, while leftovers of an accepted hand-in are carried into the new attempt so its
     * hand-in can still deliver them. The attempt lives in storage, so a reload keeps it.
     */
    beginAttempt: () => void;
    /** Appends an application-level event (e.g. an audio play) to the log and broadcasts it. */
    recordEvent: (event: ProctorEvent) => void;
    /** True once a Realtime broadcast channel is active (DB mode, enabled). */
    isBroadcasting: boolean;
    /**
     * Sends a one-off broadcast on the active session channel and resolves with
     * the server acknowledgement ('ok'), a timeout, or an error — or 'ok'
     * immediately when no channel is live. Used for state transitions the
     * channel owner needs to see — e.g. the student broadcasting 'submitted'
     * just before `enabled` flips false and tears the channel down. Callers
     * that gate UI on the broadcast (like the submitted confirmation) should
     * await it; the channel is configured with `broadcast.ack: true` so the
     * promise only resolves once the Realtime server confirmed receipt.
     */
    broadcast: (event: string, payload?: unknown) => Promise<'ok' | 'timed out' | 'error'>;
}

function shallowEqualSnapshot(a: LiveSessionSnapshot | null, b: LiveSessionSnapshot): boolean {
    if (!a) return false;
    return (
        // A snapshot without text says nothing about the text, so it only matches when the last
        // sent one had no text either — a text-bearing snapshot arriving after a stats-only tick
        // must still go out.
        (b.text === undefined || a.text === b.text) &&
        a.wordCount === b.wordCount &&
        a.typedChars === b.typedChars &&
        a.pastedChars === b.pastedChars &&
        JSON.stringify(a.answers) === JSON.stringify(b.answers) &&
        a.generatorLevel === b.generatorLevel &&
        a.generatorEloAnchor === b.generatorEloAnchor &&
        a.questionsAsked === b.questionsAsked
    );
}

/** The same snapshot minus the draft prose, for the roster cadence's cheap ticks. */
function withoutText(snapshot: LiveSessionSnapshot): LiveSessionSnapshot {
    if (snapshot.text === undefined) return snapshot;
    return {
        answers: snapshot.answers,
        wordCount: snapshot.wordCount,
        typedChars: snapshot.typedChars,
        pastedChars: snapshot.pastedChars,
        generatorLevel: snapshot.generatorLevel,
        generatorEloAnchor: snapshot.generatorEloAnchor,
        questionsAsked: snapshot.questionsAsked,
    };
}

/**
 * Generic live-session telemetry: tab-switch/copy/paste detection, battery status,
 * heartbeats with active/idle state, and SEB detection. Optionally broadcasts
 * heartbeats, events, and throttled work-in-progress snapshots over a Supabase
 * Realtime channel named `monitor:{kind}:{assignmentKey}` so a teacher-side
 * monitor page can subscribe.
 */
function isEditableTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    if (target instanceof HTMLTextAreaElement) return !target.readOnly && !target.disabled;
    if (target instanceof HTMLInputElement) return !target.readOnly && !target.disabled;
    return target.isContentEditable;
}

export function useLiveSessionTelemetry({
    kind,
    assignmentKey,
    enabled,
    getSnapshot,
    supabaseUrl,
    supabaseAnonKey,
    onNudge,
    persistDraftText,
}: UseLiveSessionTelemetryOptions): UseLiveSessionTelemetryReturn {
    const [events, setEvents] = useState<ProctorEvent[]>([]);
    const [isBroadcasting, setIsBroadcasting] = useState(false);
    const [spotlighted, setSpotlighted] = useState(false);
    // A spotlight is a lease, not a latch: the teacher's monitor re-sends `on: true` every 10s while
    // the student stays open in its spotlight view. A renewal that never arrives means that view is
    // gone, and the `on: false` that would have cleared it was dropped with the teacher's
    // connection — so expire it rather than keep sending five-second prose to nobody.
    const spotlightLeaseRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const applySpotlight = useCallback((on: boolean) => {
        if (spotlightLeaseRef.current) clearTimeout(spotlightLeaseRef.current);
        spotlightLeaseRef.current = null;
        setSpotlighted(on);
        if (!on) return;
        spotlightLeaseRef.current = setTimeout(() => {
            spotlightLeaseRef.current = null;
            setSpotlighted(false);
        }, SPOTLIGHT_LEASE_MS);
    }, []);

    const lastActivityRef = useRef<number>(Date.now());
    const lastTabSwitchAtRef = useRef(0);
    const lastSnapshotRef = useRef<LiveSessionSnapshot | null>(null);
    const lastTextSentAtRef = useRef(0);
    // Counts only — never the characters themselves.
    const typedCharsRef = useRef(0);
    const pastedCharsRef = useRef(0);
    // Counts describe one assignment; a reconnect keeps them, a new assignment starts over.
    useEffect(() => {
        typedCharsRef.current = 0;
        pastedCharsRef.current = 0;
    }, [assignmentKey]);
    const channelRef = useRef<ReturnType<SupabaseClient['channel']> | null>(null);
    // Mirrors `events` so flush() can read the latest log synchronously —
    // setState updaters are not guaranteed to run before flush() returns.
    const eventsRef = useRef<ProctorEvent[]>([]);
    // The subset written to storage, kept separately so heartbeat noise never bloats the restored log.
    const storedEventsRef = useRef<ProctorEvent[]>([]);
    // True while the stored log holds leftovers of a hand-in the server accepted: no submission owns
    // them, so the next attempt may still deliver them with its own hand-in.
    const orphanedRef = useRef(false);
    // A hand-in that fails can be retried, so the flushed log is held until the submission lands.
    const pendingHandInRef = useRef<ProctorEvent[] | null>(null);
    const storageKey = eventStorageKey(kind, assignmentKey);
    const storageKeyRef = useRef(storageKey);
    // Mirrors `onNudge` so the channel-setup effect doesn't need it in its deps (avoids resubscribing on every render).
    const onNudgeRef = useRef(onNudge);
    useEffect(() => {
        onNudgeRef.current = onNudge;
    }, [onNudge]);

    // Same reason as onNudgeRef: persisting is a side channel, and a new callback identity per
    // render must not tear down and rebuild the channel.
    const persistDraftRef = useRef(persistDraftText);
    useEffect(() => {
        persistDraftRef.current = persistDraftText;
    }, [persistDraftText]);

    const hasDb = !!(supabaseUrl && supabaseAnonKey);

    // Only a monitored (DB) session has a log worth restoring: without a monitor nobody reads it.
    // A reload restores whatever is still unclaimed — the attempt that wrote it may be a retake the
    // page no longer remembers, and discarding its log would silently lose those events. Starting a
    // genuinely new attempt is an explicit action instead (see `beginAttempt`).
    useEffect(() => {
        storageKeyRef.current = storageKey;
        pendingHandInRef.current = null;
        if (!hasDb || !enabled) return;
        const stored = readStoredLog(storageKey);
        const restored = stored?.events ?? [];
        orphanedRef.current = stored?.orphaned ?? false;
        storedEventsRef.current = restored;
        eventsRef.current = restored;
        setEvents(restored);
    }, [storageKey, hasDb, enabled]);

    // Logs of assignments this student never returns to have no hand-in left to reach.
    useEffect(() => {
        pruneExpiredLogs();
    }, []);

    // Broadcasts that fired before the channel finished joining (or during a reconnect gap) are
    // held here and flushed once it's joined — see wsSend / the subscribe handler below.
    const pendingBroadcastsRef = useRef<{ event: string; payload: unknown }[]>([]);

    // Push a broadcast over the live WebSocket. When the channel isn't joined, realtime-js's send()
    // silently falls back to a REST POST and logs a deprecation warning ("send() is automatically
    // falling back to REST API…"). Rather than take that path, a `buffer` broadcast (a discrete
    // proctor event that must arrive — e.g. the once-at-mount seb_status, a tab switch) is queued
    // and flushed on join; a non-buffered broadcast (an ephemeral heartbeat/snapshot that re-fires
    // on its own interval) is simply dropped, since a stale REST-delivered copy adds nothing. The
    // deliberate, must-arrive 'submitted' handoff still uses send() directly (via broadcast() below).
    const wsSend = useCallback(
        (event: string, payload: unknown, opts?: { buffer?: boolean }) => {
            const ch = channelRef.current;
            if (ch && (ch.state as string) === 'joined') {
                ch.send({ type: 'broadcast', event, payload });
                return;
            }
            if (opts?.buffer && hasDb) {
                pendingBroadcastsRef.current.push({ event, payload });
                if (pendingBroadcastsRef.current.length > 100) pendingBroadcastsRef.current.shift();
            }
        },
        [hasDb]
    );

    const pushEvent = useCallback(
        (event: ProctorEvent) => {
            if (hasDb && PERSISTED_EVENT_TYPES.has(event.type)) {
                storedEventsRef.current = [...storedEventsRef.current, event].slice(-EVENT_STORAGE_LIMIT);
                // A new notice is part of no hand-in yet either way, so the flag describes the log.
                writeStoredLog(storageKeyRef.current, {
                    events: storedEventsRef.current,
                    orphaned: orphanedRef.current,
                });
            }
            eventsRef.current = [...eventsRef.current, event];
            setEvents(eventsRef.current);
            wsSend('event', event, { buffer: true });
        },
        [hasDb, wsSend]
    );

    const broadcast = useCallback((event: string, payload?: unknown): Promise<'ok' | 'timed out' | 'error'> => {
        // send() is typed as a branded `string` in this realtime-js version; its runtime
        // values are exactly 'ok' | 'timed out' | 'error' (see RealtimeChannel.send).
        return (channelRef.current?.send({ type: 'broadcast', event, payload }) ??
            Promise.resolve('ok' as const)) as Promise<'ok' | 'timed out' | 'error'>;
    }, []);

    const flush = useCallback((): ProctorEvent[] => {
        // The log is handed to the submission but the persisted copy stays until `confirmHandIn`,
        // so a hand-in that fails keeps its tab-switch and paste notices for the retry — including
        // anything that happened between the failed attempt and the retry.
        const pending = pendingHandInRef.current;
        const fresh = eventsRef.current;
        const result = pending ? (fresh.length > 0 ? [...pending, ...fresh] : pending) : fresh;
        if (hasDb) {
            pendingHandInRef.current = result;
            // This log now travels with a hand-in — and a hand-in that fails is retried from the
            // outbox, so the next attempt must not hand its events in a second time.
            orphanedRef.current = false;
            if (storedEventsRef.current.length > 0) {
                writeStoredLog(storageKeyRef.current, { events: storedEventsRef.current, orphaned: false });
            }
        }
        eventsRef.current = [];
        setEvents([]);
        return result;
    }, [hasDb]);

    /**
     * Only after the server accepted the hand-in: the events in that payload are now part of the
     * submission. Anything recorded while the request was in flight was broadcast live but is in no
     * accepted payload, so it is kept instead of being deleted with the accepted log.
     */
    const confirmHandIn = useCallback((accepted: ProctorEvent[]) => {
        pendingHandInRef.current = null;
        const acceptedKeys = new Set(accepted.map((event) => JSON.stringify(event)));
        const kept = storedEventsRef.current.filter((event) => !acceptedKeys.has(JSON.stringify(event)));
        storedEventsRef.current = kept;
        // What is left arrived while the request was in flight and is in no submission at all, so a
        // later hand-in can still deliver it.
        orphanedRef.current = kept.length > 0;
        if (kept.length > 0) writeStoredLog(storageKeyRef.current, { events: kept, orphaned: true });
        else clearStoredEvents(storageKeyRef.current);
    }, []);

    const beginAttempt = useCallback(() => {
        // A retake starts empty so it cannot inherit a log whose hand-in is queued for retry — but
        // leftovers of an accepted hand-in are in no submission yet, and this attempt's hand-in is
        // their only way to reach the teacher.
        const carried = orphanedRef.current ? storedEventsRef.current : [];
        pendingHandInRef.current = null;
        orphanedRef.current = false;
        storedEventsRef.current = carried;
        eventsRef.current = carried;
        setEvents(carried);
        if (!hasDb) return;
        if (carried.length > 0) writeStoredLog(storageKeyRef.current, { events: carried, orphaned: false });
        else clearStoredEvents(storageKeyRef.current);
    }, [hasDb]);

    // ── Realtime channel setup (DB mode only) ────────────────────────────────
    useEffect(() => {
        if (!enabled || !hasDb) {
            setIsBroadcasting(false);
            return;
        }
        const client = getMonitorClient(supabaseUrl!, supabaseAnonKey!);
        const topic = `monitor:${kind}:${assignmentKey}`;
        let cancelled = false;
        let channel: ReturnType<SupabaseClient['channel']> | null = null;
        let announceTimer: ReturnType<typeof setTimeout> | undefined;
        const open = () => {
            if (cancelled) return;
            channel = joinChannel();
            channelRef.current = channel;
        };
        const joinChannel = () => {
            // ack:true makes send() resolve only after the server confirms receipt —
            // important for the 'submitted' broadcast, which is fire-and-forget today
            // but must not be silently dropped right before the channel tears down.
            const channel = client.channel(topic, {
                config: { broadcast: { ack: true, self: false } },
            });
            channel.on('broadcast', { event: 'nudge' }, ({ payload }) => {
                const message = (payload as { message: string }).message;
                // Log the nudge in the student's own event history, so the transcript the teacher
                // reads afterwards matches what actually happened during the lesson.
                pushEvent({ type: 'nudge', at: new Date().toISOString(), value: message });
                onNudgeRef.current?.(message);
            });
            channel.on('broadcast', { event: 'spotlight' }, ({ payload }) => {
                applySpotlight((payload as { on?: boolean } | null)?.on === true);
            });
            // A student joining without announcing would read as disconnected until the next ~20s
            // heartbeat. A probe reply keeps the idle rule so it cannot turn an idle student active.
            const announce = (respectIdle: boolean) => {
                if (channelRef.current !== channel) return; // channel already torn down
                const idle = respectIdle && Date.now() - lastActivityRef.current >= IDLE_THRESHOLD_MS;
                channel.send({
                    type: 'broadcast',
                    event: 'event',
                    payload: { type: 'heartbeat', at: new Date().toISOString(), value: idle ? 'idle' : 'active' },
                });
            };
            channel.on('broadcast', { event: 'probe' }, () => announce(true));
            channel.subscribe((status) => {
                setIsBroadcasting(status === 'SUBSCRIBED');
                if (status !== 'SUBSCRIBED') return;
                // Flush any broadcasts buffered before the channel joined (e.g. the once-at-mount
                // seb_status, or a tab switch during the join window) — now that it's joined they go
                // over the socket with no REST fallback.
                const buffered = pendingBroadcastsRef.current;
                pendingBroadcastsRef.current = [];
                for (const b of buffered) {
                    channel.send({ type: 'broadcast', event: b.event, payload: b.payload });
                }
                announce(false);
                announceTimer = setTimeout(() => announce(false), JOIN_ANNOUNCE_RETRY_MS);
            });
            return channel;
        };
        const pendingRelease = releaseStaleChannels(client, [topic]);
        if (pendingRelease) void pendingRelease.then(open);
        else open();
        return () => {
            cancelled = true;
            clearTimeout(announceTimer);
            channelRef.current = null;
            pendingBroadcastsRef.current = [];
            // A different session's spotlight says nothing about this one.
            if (spotlightLeaseRef.current) clearTimeout(spotlightLeaseRef.current);
            spotlightLeaseRef.current = null;
            setSpotlighted(false);
            if (channel) void client.removeChannel(channel);
            setIsBroadcasting(false);
        };
    }, [enabled, hasDb, kind, assignmentKey, supabaseUrl, supabaseAnonKey, applySpotlight, pushEvent]);

    // ── tab_switch: visibilitychange + window blur ───────────────────────────
    useEffect(() => {
        if (!enabled) return;
        const emitTabSwitch = () => {
            const now = Date.now();
            if (now - lastTabSwitchAtRef.current < TAB_SWITCH_DEDUPE_MS) return;
            lastTabSwitchAtRef.current = now;
            pushEvent({ type: 'tab_switch', at: new Date().toISOString() });
        };
        const onVisibility = () => {
            if (document.visibilityState === 'hidden') {
                emitTabSwitch();
            }
        };
        const onBlur = () => {
            emitTabSwitch();
        };
        document.addEventListener('visibilitychange', onVisibility);
        window.addEventListener('blur', onBlur);
        return () => {
            document.removeEventListener('visibilitychange', onVisibility);
            window.removeEventListener('blur', onBlur);
        };
    }, [enabled, pushEvent]);

    // ── copy / cut / paste — counts + timestamps only ────────────────────────
    useEffect(() => {
        if (!enabled) return;
        const onCopy = () => pushEvent({ type: 'copy', at: new Date().toISOString() });
        const onCut = () => pushEvent({ type: 'cut', at: new Date().toISOString() });
        const onPaste = (event: Event) => {
            // The length only: a paste counter that stored clipboard text would be a privacy
            // problem, while the size is exactly what tells pasted prose from typed prose.
            // Outside an editable element the browser may fire `paste` without inserting anything.
            if (isEditableTarget(event.target)) {
                pastedCharsRef.current += ((event as ClipboardEvent).clipboardData?.getData('text') ?? '').length;
            }
            pushEvent({ type: 'paste', at: new Date().toISOString() });
        };
        document.addEventListener('copy', onCopy);
        document.addEventListener('cut', onCut);
        document.addEventListener('paste', onPaste);
        return () => {
            document.removeEventListener('copy', onCopy);
            document.removeEventListener('cut', onCut);
            document.removeEventListener('paste', onPaste);
        };
    }, [enabled, pushEvent]);

    // ── typed characters — the other half of the typed/pasted split ──────────
    // insertText is what a human keystroke or dictation produces; paste arrives as
    // insertFromPaste and is counted by the paste handler instead, so the two never overlap.
    // An IME rewrites its whole composition on every insertCompositionText ("a", "ab", "abc"), so
    // only the committed result is counted, once, when the composition ends.
    useEffect(() => {
        if (!enabled) return;
        let composingChars = 0;
        const onInput = (event: Event) => {
            const input = event as InputEvent;
            if (input.inputType === 'insertCompositionText') {
                composingChars = input.data?.length ?? composingChars;
                return;
            }
            if (input.inputType !== 'insertText') return;
            typedCharsRef.current += input.data?.length ?? 1;
        };
        const onCompositionEnd = (event: Event) => {
            typedCharsRef.current += (event as CompositionEvent).data?.length ?? composingChars;
            composingChars = 0;
        };
        document.addEventListener('input', onInput);
        document.addEventListener('compositionend', onCompositionEnd);
        return () => {
            document.removeEventListener('input', onInput);
            document.removeEventListener('compositionend', onCompositionEnd);
        };
    }, [enabled]);

    // ── battery status — initial reading + change events ─────────────────────
    useEffect(() => {
        if (!enabled) return;
        const nav = navigator as NavigatorWithBattery;
        if (!nav.getBattery) return;

        let battery: BatteryManagerLike | null = null;
        const report = () => {
            /* v8 ignore next -- report only fires after getBattery assigns battery */
            if (!battery) return;
            pushEvent({
                type: 'battery',
                at: new Date().toISOString(),
                value: `${Math.round(battery.level * 100)}${battery.charging ? '+' : ''}`,
            });
        };

        let onLevelChange: (() => void) | null = null;
        let onChargingChange: (() => void) | null = null;

        nav.getBattery()
            .then((b) => {
                battery = b;
                report();
                onLevelChange = report;
                onChargingChange = report;
                b.addEventListener('levelchange', onLevelChange);
                b.addEventListener('chargingchange', onChargingChange);
            })
            .catch(() => {
                /* Battery Status API unavailable — no-op */
            });

        return () => {
            if (battery && onLevelChange) battery.removeEventListener('levelchange', onLevelChange);
            if (battery && onChargingChange) battery.removeEventListener('chargingchange', onChargingChange);
        };
    }, [enabled, pushEvent]);

    // ── seb_status — once at mount ───────────────────────────────────────────
    useEffect(() => {
        if (!enabled) return;
        pushEvent({ type: 'seb_status', at: new Date().toISOString(), value: /SEB/i.test(navigator.userAgent) });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [enabled]);

    // ── activity tracking for idle detection ─────────────────────────────────
    useEffect(() => {
        if (!enabled) return;
        // Listeners attach only now, so the baseline must not predate this moment or a long wait
        // on a start screen would read as idle the instant the student begins.
        lastActivityRef.current = Date.now();
        const onActivity = () => {
            lastActivityRef.current = Date.now();
        };
        window.addEventListener('keydown', onActivity);
        window.addEventListener('pointerdown', onActivity);
        window.addEventListener('pointermove', onActivity);
        return () => {
            window.removeEventListener('keydown', onActivity);
            window.removeEventListener('pointerdown', onActivity);
            window.removeEventListener('pointermove', onActivity);
        };
    }, [enabled]);

    // ── heartbeat every ~20s with active/idle state ──────────────────────────
    useEffect(() => {
        if (!enabled) return;
        const interval = setInterval(() => {
            const idle = Date.now() - lastActivityRef.current >= IDLE_THRESHOLD_MS;
            pushEvent({ type: 'heartbeat', at: new Date().toISOString(), value: idle ? 'idle' : 'active' });
        }, HEARTBEAT_INTERVAL_MS);
        return () => clearInterval(interval);
    }, [enabled, pushEvent]);

    // ── throttled work-in-progress snapshots (ephemeral, broadcast only) ─────
    useEffect(() => {
        // Nothing can be sent before the channel joins, and a tick in that window would advance the
        // text throttle for a snapshot the socket drops — pushing the first draft back to the next
        // minute. Wait for SUBSCRIBED, then send a full baseline that ignores both the throttle and
        // the dedupe, so the monitor starts from the real draft instead of waiting for a change.
        if (!enabled || !getSnapshot || !hasDb || !isBroadcasting) return;
        const tick = (baseline = false) => {
            const full: LiveSessionSnapshot = {
                ...getSnapshot(),
                typedChars: typedCharsRef.current,
                pastedChars: pastedCharsRef.current,
            };
            const now = Date.now();
            const withText = baseline || spotlighted || now - lastTextSentAtRef.current >= ROSTER_TEXT_INTERVAL_MS;
            if (withText) lastTextSentAtRef.current = now;
            const snapshot = withText ? full : withoutText(full);
            if (baseline || !shallowEqualSnapshot(lastSnapshotRef.current, snapshot)) {
                lastSnapshotRef.current = snapshot;
                if (withText && snapshot.text !== undefined) {
                    persistDraftRef.current?.({ text: snapshot.text, wordCount: snapshot.wordCount });
                }
                wsSend('snapshot', snapshot);
            }
        };
        // Fire once right away (re-runs when isBroadcasting flips true, i.e. the channel just
        // subscribed — and again when a spotlight starts) so the teacher's first snapshot lands
        // immediately instead of after a full interval — the initial-signal lag point 2 called out.
        tick(true);
        const interval = setInterval(() => tick(), SNAPSHOT_INTERVAL_MS);
        return () => clearInterval(interval);
    }, [enabled, getSnapshot, hasDb, isBroadcasting, spotlighted, wsSend]);

    return {
        events,
        flush,
        confirmHandIn,
        beginAttempt,
        recordEvent: pushEvent,
        isBroadcasting,
        spotlighted,
        broadcast,
    };
}
