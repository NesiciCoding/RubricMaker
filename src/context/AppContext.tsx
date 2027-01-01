import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, ReactNode } from 'react';
import {
    LOCAL_MODE_KEY,
    MIGRATION_DONE_KEY,
    flushToLocalStorage,
    isOffline,
    loggingReducer,
    StoreData,
    BootPhase,
} from './storeCore';
import { createSelectorStore, StoreActionsProvider, StoreProvider } from './useStore';
import { RosterScopeProvider } from './rosterScopeContext';
import { useMyClassRoles } from '../hooks/useClassRoles';
import { isMyClass, resolveRosterFetch, resolveRosterScope, scopeRoster } from '../utils/rosterScope';

import { RosterProvider } from './domains/roster';
import { AuthoringProvider } from './domains/authoring';
import { AssessmentProvider } from './domains/assessment';
import { EssaysProvider } from './domains/essays';
import { FlashcardsProvider } from './domains/flashcards';
import { SettingsProvider } from './domains/settings';
import { PlatformProvider } from './domains/platform';
import { useTranslation } from 'react-i18next';
import { useToast } from '../hooks/useToast';
import { accentBackgrounds, accentFillFor, accentLabelFor, accentTextFor } from '../utils/contrastCheck';
import { ThemeName } from '../data/themeSurfaces';
import { loadDb, getDb } from '../services/database/lazyDb';
import {
    loadStore,
    loadPendingQueue,
    loadCachedStudentRubrics,
    onAttachmentNotSaved,
    onStorageQuotaExceeded,
    onVoiceFeedbackDropped,
    sanitizeClassYears,
    markMigrationPending,
    isMigrationSkippedForSession,
    unconfirmedWriteIds,
    retargetPendingUpsertToDelete,
} from '../store/storage';
import { withSettingsDefaults } from '../utils/settingsDefaults';
import { loadSupabaseConfig, saveSupabaseConfig } from '../services/database/supabaseConfig';
import { applyRowChanges, dedupeStudentRubrics, mergeStoreData } from '../utils/syncMerge';
import type { HydrateResult } from '../services/database/StorageSync';
import { diffCollection } from '../utils/syncDiff';
import { deepEqual } from '../utils/deepEqual';
import { buildAccentScale, ACCENT_SCALE_STEPS } from '../utils/accentScale';
import { isRtlLanguage } from '../utils/rtlLanguages';
import { baseLanguage, chosenUiLanguage } from '../utils/uiLanguage';
import { initClientLogger, setLoggerContext, CLIENT_LOGGING_ENABLED } from '../services/logging/clientLogger';
import { initAuditLogger, clearAuditLogger } from '../services/database/AuditLogger';
import type { DatabaseConfig } from '../services/database';
import type { Attachment, ExportTemplate, ScoreEntry, StudentRubric } from '../types';
import { useMoveAttachmentBytes, useMoveExportTemplateBytes } from '../hooks/useMoveAttachmentBytes';
import { useFeedbackAudioDeviceStore } from '../hooks/useFeedbackAudioDeviceStore';

export { useRoster, useStudents, useClasses, useGrading } from './domains/roster';
export { useAuthoring } from './domains/authoring';
export { useAssessment } from './domains/assessment';
export { useEssays } from './domains/essays';
export { useFlashcards } from './domains/flashcards';
export { useSettings } from './domains/settings';
export { usePlatform } from './domains/platform';

// loadStore() seeds a { id: 'default' } class when none is saved; that alone is not local user data.
/**
 * A hydrate's collections as the merge expects them: the ones fetched in full as they are, the ones
 * topped up incrementally rebuilt by laying their row changes over the state they were checked against.
 */
function resolveHydrated(result: HydrateResult, base: StoreData): Partial<StoreData> {
    return {
        ...(result.data ?? {}),
        ...(result.incremental ? applyRowChanges(base, result.incremental) : {}),
    };
}

function differsOnlyInDataUrl<T extends Attachment | ExportTemplate>(a: T, b: T): boolean {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)] as (keyof T)[]);
    keys.delete('dataUrl');
    return [...keys].every((k) => a[k] === b[k]);
}

const DEVICE_AUDIO_FIELDS = new Set<string>(['audioDataUrl', 'audioBlobKey']);

function sameExcept<T extends object>(a: T, b: T, ignored: ReadonlySet<string>): boolean {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)] as (keyof T & string)[]);
    return [...keys].every((k) => ignored.has(k) || a[k] === b[k]);
}

/** True when `b` only moved `a`'s recordings between inline and the device blob store. */
function differsOnlyInDeviceAudio(a: StudentRubric, b: StudentRubric): boolean {
    if (a.entries.length !== b.entries.length || !sameExcept(a, b, new Set(['entries']))) return false;
    return a.entries.every((e: ScoreEntry, i) => sameExcept(e, b.entries[i], DEVICE_AUDIO_FIELDS));
}

function hasUnmigratedLocalData(s: StoreData): boolean {
    return s.rubrics.length > 0 || s.students.length > 0 || s.classes.some((c) => c.id !== 'default');
}

export function AppProvider({ children }: { children: ReactNode }) {
    const [state, dispatch] = useReducer(loggingReducer, null, loadStore);
    const initialStateRef = useRef(state);
    // Latest-state ref (documented "latest ref" pattern, react.dev/useRef): written during
    // render so it always holds the state of the current render. Actions below read it instead
    // of closing over a slice (stable identity), and because render-phase writes happen before
    // every effect, they observe the fresh snapshot even when invoked from a descendant's
    // useLayoutEffect — an effect-based sync (layout or passive) would lag behind by a commit.
    const currentStateRef = useRef(state);
    useMoveAttachmentBytes(state.attachments, dispatch);
    useMoveExportTemplateBytes(state.exportTemplates, dispatch);
    useFeedbackAudioDeviceStore(state.studentRubrics, dispatch);
    // Synced during render (not in an effect) so ref-based action reads — including render-time
    // predicates like `isFavoriteStandard` — see the state being rendered. Deliberate deviation
    // from the react-hooks/refs rule: a discarded render is corrected by the next committed one,
    // whereas effect-only sync would leave render-time predicates one dispatch stale.
    // eslint-disable-next-line react-hooks/refs
    currentStateRef.current = state;
    // The roster-scoped view the selector store hands to components (see below). Same
    // render-phase sync for the same reason: a selector read must never trail the render.
    const scopedStateRef = useRef(state);
    // Backs the delta-sync diff effect further below (compares each render's
    // state to the last one to decide what to push to Supabase).
    const prevStateRef = useRef(state);
    // Applies a merged hydrate/reconnect snapshot and, for the paths that read
    // shared/foreign rows a session may not own (e.g. a student's classmates),
    // seeds the diff baseline in the same step. Centralized so the seed/no-seed
    // choice can't drift out of sync between call sites the way it caused this
    // bug in the first place.
    // Returns the reconciled snapshot: the record set here is deduplicated, so a
    // caller that persists the value it passed in would write the duplicates back
    // into the local cache and reload them on the next offline boot.
    const applyHydrated = useCallback((mergedIn: StoreData, seedDiffBaseline: boolean): StoreData => {
        const { records: studentRubrics, dropped } = dedupeStudentRubrics(mergedIn.studentRubrics, {
            unconfirmedIds: unconfirmedWriteIds('studentRubric'),
        });
        const settings = withSettingsDefaults(mergedIn.settings);
        const merged = {
            ...mergedIn,
            studentRubrics,
            classes: sanitizeClassYears(mergedIn.classes),
            settings: deepEqual(settings, mergedIn.settings) ? mergedIn.settings : settings,
        };
        dispatch({ type: 'SET_ALL', payload: merged });
        // Every call site hydrates with seedDiffBaseline=true — a false path is unreachable.
        /* v8 ignore next */
        if (seedDiffBaseline) {
            prevStateRef.current = merged;
        }
        // The pre-dedupe records go into the diff baseline so the delta sync deletes the folded-away
        // duplicates from the cloud and pushes the kept record's new content; otherwise every
        // hydrate would bring the duplicates back.
        if (dropped.length > 0) {
            // A duplicate can also still be queued for upload — the save that minted it failed to
            // sync. Replaying that upsert would re-create the row this reconcile deletes, so
            // requeue the op the reconcile actually wants for that id.
            for (const sr of dropped) retargetPendingUpsertToDelete('studentRubric', sr.id);
            const before = new Map(mergedIn.studentRubrics.map((sr) => [sr.id, sr]));
            const touched = new Set(dropped.map((sr) => sr.id));
            for (const sr of studentRubrics) if (before.get(sr.id) !== sr) touched.add(sr.id);
            const baseline = prevStateRef.current;
            prevStateRef.current = {
                ...baseline,
                studentRubrics: [
                    ...baseline.studentRubrics.filter((sr) => !touched.has(sr.id)),
                    ...mergedIn.studentRubrics.filter((sr) => touched.has(sr.id)),
                ],
            };
        }
        return merged;
    }, []);
    // A failed push queued by an older version may carry file bytes or recordings inline.
    useEffect(() => {
        void import('../services/pendingQueueBytes').then((m) => m.slimPendingQueue()).catch(() => {});
    }, []);
    // The connected-session student rubric cache lives in IndexedDB, which can only be read
    // asynchronously, so it is merged in after the synchronous localStorage boot.
    useEffect(() => {
        let cancelled = false;
        void loadCachedStudentRubrics().then((cached) => {
            if (!cancelled && cached.length > 0) dispatch({ type: 'MERGE_CACHED_STUDENT_RUBRICS', payload: cached });
        });
        return () => {
            cancelled = true;
        };
    }, []);
    const { showToast } = useToast();
    const { t, i18n } = useTranslation();
    // Long-lived sync subscriptions read the current translator, not the one from mount.
    const tRef = useRef(t);
    useEffect(() => {
        tRef.current = t;
    }, [t]);

    // storage.ts swallows quota errors internally (saveStudentRubrics retries
    // once without audio first) so a reducer case never throws mid-update; this
    // surfaces that failure to the user only while genuinely offline/disconnected, where
    // localStorage is the only copy of the edit. While connected, this same
    // write is just the disposable next-boot offline-readiness cache (see the
    // "Storage rule" in CLAUDE.md) — Supabase already has the real data, so a
    // quota hit there isn't data loss and shouldn't alarm the user.
    useEffect(() => {
        onStorageQuotaExceeded(() => {
            // Fired from the reducer's storage write, i.e. while AppProvider renders; a toast
            // there is a setState on ToastProvider during another component's render.
            queueMicrotask(() => {
                if (isOffline()) showToast(t('toast.storage_full'), 'error');
            });
        });
        onVoiceFeedbackDropped((count) => {
            if (isOffline()) showToast(t('toast.voice_feedback_dropped', { count }), 'warning');
        });
        onAttachmentNotSaved((name) => showToast(t('toast.attachment_not_saved', { name }), 'error'));
    }, [showToast, t]);

    // 'checking' while we detect session; 'show' = show landing; 'hide' = in app
    const [landingState, setLandingState] = useState<'checking' | 'show' | 'hide'>('checking');
    // Names the step that is running while the boot skeleton is on screen ('session' → 'hydrate').
    const [bootPhase, setBootPhase] = useState<BootPhase>('session');
    // Ref so the OTP handler ([] deps effect) can read current state without
    // re-subscribing on every landingState change.
    const landingStateRef = useRef<'checking' | 'show' | 'hide'>('checking');
    useEffect(() => {
        landingStateRef.current = landingState;
    }, [landingState]);
    const [showMigrationPrompt, setShowMigrationPrompt] = useState(false);

    useEffect(() => {
        document.documentElement.setAttribute('data-theme', state.settings.theme);
    }, [state.settings.theme]);

    useEffect(() => {
        const root = document.documentElement;
        const accent = state.settings.accentColor;
        if (!accent) {
            // No custom accent chosen — let the theme's own --accent (Warm Scholar tokens, per light/dark) stand.
            for (const token of [
                '--accent',
                '--accent-text',
                '--accent-fg',
                '--accent-hover',
                '--accent-soft',
                '--accent-glow',
            ]) {
                root.style.removeProperty(token);
            }
            for (const step of ACCENT_SCALE_STEPS) {
                root.style.removeProperty(`--accent-${step}`);
            }
            return;
        }
        const theme: ThemeName = state.settings.theme === 'light' ? 'light' : 'dark';
        // A bundle accent is picked to look good as a button fill, but the label sits *on* it and
        // at 1.4.6 that needs 7:1. Deepen the fill until its own label clears AAA (#533).
        const fill = accentFillFor(accent);
        root.style.setProperty('--accent', fill);
        root.style.setProperty('--accent-hover', fill);
        // The same colour as *text* can fall well under AA (academy's #1d4ed8 is 2.7:1 on the dark
        // page). Derive the legible variant here so every link, tab label and badge follows
        // whatever accent the teacher chose, on the surfaces and on the accent's own soft tint.
        root.style.setProperty('--accent-text', accentTextFor(fill, accentBackgrounds(fill, theme), theme));
        root.style.setProperty('--accent-fg', accentLabelFor(fill));
        root.style.setProperty('--accent-soft', `${fill}26`);
        root.style.setProperty('--accent-glow', `${fill}66`);
        const scale = buildAccentScale(fill);
        for (const step of ACCENT_SCALE_STEPS) {
            root.style.setProperty(`--accent-${step}`, scale[step]);
        }
    }, [state.settings.accentColor, state.settings.theme]);

    useEffect(() => {
        const fontKey = state.settings.uiFontFamily;
        if (!fontKey) {
            // No custom UI font chosen — let the theme's own --font (Hanken Grotesk) stand.
            document.documentElement.style.removeProperty('--font');
            return;
        }
        // Every family on offer is self-hosted and loaded with the app (public/fonts/fonts.css), so
        // picking one only has to swap the CSS variable — no request to make (#701).
        document.documentElement.style.setProperty('--font', `'${fontKey}', system-ui, sans-serif`);
    }, [state.settings.uiFontFamily]);

    useEffect(() => {
        document.documentElement.dir = isRtlLanguage(state.settings.language) ? 'rtl' : 'ltr';
        // Applied here rather than on the Settings page, so it holds on every route, including the
        // student portal, which has no Settings page (#615).
        const chosen = chosenUiLanguage({
            language: state.settings.language,
            languageChosen: state.settings.languageChosen,
        });
        // Compared by base code: a chosen 'nl' keeps an nl-BE browser's regional formats, but a chosen 'en'
        // must replace an unshipped pt-BR, which would otherwise keep formatting dates and numbers.
        if (chosen && baseLanguage(i18n.language) !== chosen) void i18n.changeLanguage(chosen);
    }, [state.settings.language, state.settings.languageChosen, i18n]);

    useEffect(() => {
        const root = document.documentElement;
        if (state.settings.dyslexiaFriendlyMode) {
            root.style.setProperty('--line-height', '1.8');
            root.style.setProperty('--letter-spacing', '0.04em');
        } else {
            root.style.removeProperty('--line-height');
            root.style.removeProperty('--letter-spacing');
        }
    }, [state.settings.dyslexiaFriendlyMode]);

    // ── Startup: detect local mode / existing session / OAuth callback ────────
    useEffect(() => {
        if (localStorage.getItem(LOCAL_MODE_KEY) === 'true') {
            setLandingState('hide');
            return;
        }

        const config = loadSupabaseConfig();
        if (!config) {
            setLandingState('show');
            return;
        }

        // Guard: ensures configure+hydrate runs at most once (startup OR auth-change, not both)
        let sessionHandled = false;
        let cancelled = false;
        let unsubAuth: (() => void) | undefined;

        // storageSync only loads once a config is actually present (above) — see
        // services/database/lazyDb.ts for why this is deferred behind a dynamic import.
        loadDb()
            .then(({ storageSync }) => {
                if (cancelled) return;
                // Lets an incremental pull compare the server's row count with what is held here.
                storageSync.setLocalSnapshotProvider(() => currentStateRef.current);

                async function configureAndEnter(cfg: DatabaseConfig) {
                    if (sessionHandled) return;
                    sessionHandled = true;
                    setBootPhase('hydrate');
                    saveSupabaseConfig(cfg);
                    const ok = await storageSync.configure(cfg);
                    if (!ok) {
                        setLandingState('show');
                        return;
                    }
                    storageSync.setToastFn(showToast);
                    if (!navigator.onLine) {
                        showToast(t('toast.sync_offline_cache'), 'info');
                        setLandingState('hide');
                        return;
                    }
                    const hydrated = await storageSync.hydrate();
                    const { data: fresh, error: hydrateError } = hydrated;
                    if (hydrateError) showToast(t('toast.sync_load_failed'), 'warning');
                    // A slow hydrate is still running (delivered via onLateHydrate, merged into current
                    // state) — drop the previous owner's in-memory data now rather than merging into it.
                    if (!fresh && storageSync.didWipeLocalData()) applyHydrated(loadStore(), true);
                    if (fresh) {
                        // After an owner switch the in-memory state still holds the previous
                        // user's data — merge against the freshly wiped store instead. Row changes
                        // from an incremental pull were checked against the live state, so they
                        // are laid over that same state (a wipe always means a full pull).
                        const base = storageSync.didWipeLocalData()
                            ? loadStore()
                            : hydrated.incremental
                              ? currentStateRef.current
                              : initialStateRef.current;
                        const merged = mergeStoreData(base, resolveHydrated(hydrated, base), loadPendingQueue());
                        const reconciled = applyHydrated(merged, true);
                        try {
                            await flushToLocalStorage(reconciled, undefined, hydrated.watermarks);
                        } catch {
                            showToast(t('toast.storage_full'), 'error');
                        }
                    }
                    setLandingState('hide');
                }

                // Local data that was never uploaded is offered for upload, and kept out of the
                // sign-out wipe until it is. Runs after every sign-in, not just a resumed session.
                function checkUnmigratedLocalData() {
                    if (localStorage.getItem(MIGRATION_DONE_KEY) === 'true' || storageSync.didWipeLocalData()) return;
                    if (!hasUnmigratedLocalData(initialStateRef.current)) return;
                    markMigrationPending();
                    if (!isMigrationSkippedForSession()) setShowMigrationPrompt(true);
                }

                storageSync
                    .initAuth(config)
                    .then(async () => {
                        if (cancelled) return;
                        if (!storageSync.hasSession()) {
                            setLandingState('show');
                            return;
                        }

                        // Session already existed on startup — connect and hydrate immediately
                        await configureAndEnter(config);

                        checkUnmigratedLocalData();
                    })
                    .catch((e) => {
                        if (cancelled) return;
                        console.error('[auth] initAuth failed', e);
                        setLandingState('show');
                    });

                // Listen for sign-in that happens while the landing page is showing (e.g., OTP)
                unsubAuth = storageSync.onAuthChange(async (user) => {
                    if (cancelled || !user) return;
                    const cfg = loadSupabaseConfig();
                    if (!cfg) return;
                    try {
                        await configureAndEnter(cfg);
                        checkUnmigratedLocalData();
                    } catch (e) {
                        console.error('[auth] onAuthChange configure failed', e);
                        setLandingState('show');
                    }
                });
            })
            .catch((e) => {
                if (cancelled) return;
                console.error('[startup] failed to load database module', e);
                setLandingState('show');
            });

        return () => {
            cancelled = true;
            unsubAuth?.();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // ── Stress-test logging + audit logger: keep in sync with auth + role ────────
    useEffect(() => {
        const db = getDb();
        const userId = db?.storageSync.getCurrentUserId() ?? null;
        const client = db?.storageSync.adapter.getClient() ?? null;
        if (client && userId) initAuditLogger(client, userId);
        else clearAuditLogger();

        /* v8 ignore start -- only reachable when VITE_STRESS_TEST_LOGGING or VITE_ERROR_REPORTING is true; test env keeps both off */
        if (!CLIENT_LOGGING_ENABLED) return;
        const ctx = {
            role: state.settings.userRole,
            schoolId: state.settings.schoolId,
            userId: userId ?? undefined,
        };
        if (client) initClientLogger(client, ctx);
        else setLoggerContext(ctx);
        /* v8 ignore stop */
        // landingState is a dep purely to re-run this once loadDb() has resolved (it only
        // ever transitions 'checking' -> 'show'/'hide' after the startup effect's loadDb()
        // call above settles), so getDb() is populated by the time this re-fires.
    }, [state.settings.userRole, state.settings.schoolId, landingState]);

    // ── Re-hydrate from Supabase when the network comes back online ──────────────
    useEffect(() => {
        let cancelled = false;
        const unsubs: Array<() => void> = [];
        loadDb()
            .then(({ storageSync }) => {
                if (cancelled) return;
                const applyFresh = async (result: HydrateResult, changedKeys?: Set<keyof StoreData>) => {
                    const base = currentStateRef.current;
                    const merged = mergeStoreData(base, resolveHydrated(result, base), loadPendingQueue());
                    const reconciled = applyHydrated(merged, true);
                    try {
                        await flushToLocalStorage(reconciled, changedKeys, result.watermarks);
                    } catch {
                        // quota error — non-fatal on reconnect
                    }
                };
                unsubs.push(
                    storageSync.onNetworkReconnect(async () => {
                        if (!storageSync.isConnected()) return;
                        const hydrated = await storageSync.hydrate();
                        if (hydrated.data) await applyFresh(hydrated);
                    })
                );
                // Realtime: a remote row change refreshes only the affected collections
                // (targeted partial hydrate) instead of re-pulling all ~30 tables, and rewrites
                // only those localStorage keys. Unknown tables / settings degrade to a full
                // hydrate (and full flush) so nothing is ever dropped. Offline ticks are
                // skipped: a full hydrate issued while the network is down can only log
                // "Failed to fetch" for every collection. Overlapping ticks are queued
                // and drained in a follow-up refresh so remote changes arriving mid-refresh
                // are not lost.
                let realtimeRefreshInFlight = false;
                const pendingRealtimeTables = new Set<string>();
                async function pumpRealtimeRefresh(initialTables: string[]): Promise<void> {
                    // Preserve the existing connectivity guards: offline/disconnected ticks are
                    // dropped (the reconnect handler covers them with a full hydrate); only
                    // overlapping ticks are queued.
                    if (!storageSync.isConnected() || !navigator.onLine) return;
                    for (const t of initialTables) pendingRealtimeTables.add(t);
                    if (realtimeRefreshInFlight) return;
                    realtimeRefreshInFlight = true;
                    try {
                        while (pendingRealtimeTables.size > 0) {
                            if (!storageSync.isConnected() || !navigator.onLine) break;
                            const current = new Set(pendingRealtimeTables);
                            pendingRealtimeTables.clear();
                            const { data, fullFallback } = await storageSync.hydratePartial(current);
                            if (fullFallback) {
                                if (!navigator.onLine) break;
                                const full = await storageSync.hydrate();
                                if (full.data) await applyFresh(full);
                            } else if (data) {
                                await applyFresh({ data }, new Set(Object.keys(data) as (keyof StoreData)[]));
                            }
                        }
                    } finally {
                        realtimeRefreshInFlight = false;
                        // A tick may have queued tables after the loop drained but before the
                        // flag cleared; drain the remainder instead of dropping it.
                        if (pendingRealtimeTables.size > 0 && storageSync.isConnected() && navigator.onLine) {
                            void pumpRealtimeRefresh([]);
                        }
                    }
                }
                unsubs.push(
                    storageSync.onRealtimeChange((tables) => {
                        void pumpRealtimeRefresh(tables);
                    })
                );
                // A login/connect hydrate that outlived its timeout let the user into the app on
                // local data; merge the cloud snapshot in as soon as it lands.
                // Row-level realtime changes go through the same merge as a refetch (pending-write
                // protection, last-write-wins), then only touch state when something really changed —
                // the echo of this device's own write is equal to what is already here and ends here.
                unsubs.push(
                    storageSync.attachmentSync.onAttachmentFileLost((id) =>
                        dispatch({ type: 'ATTACHMENT_FILE_LOST', id })
                    )
                );
                unsubs.push(
                    storageSync.onRealtimeRows(async (changes) => {
                        if (!storageSync.isConnected() || !navigator.onLine) return;
                        const current = currentStateRef.current;
                        const fresh = applyRowChanges(current, changes);
                        const merged = mergeStoreData(current, fresh, loadPendingQueue());
                        const changedKeys = new Set(
                            (Object.keys(fresh) as (keyof StoreData)[]).filter((key) => merged[key] !== current[key])
                        );
                        if (changedKeys.size === 0) return;
                        const reconciled = applyHydrated(merged, true);
                        try {
                            await flushToLocalStorage(reconciled, changedKeys);
                        } catch {
                            // quota error — non-fatal, same as the refetch path
                        }
                    })
                );
                unsubs.push(
                    storageSync.onLateHydrate(async (result) => {
                        if (result.error) showToast(tRef.current('toast.sync_load_failed'), 'warning');
                        if (result.data) await applyFresh(result);
                    })
                );
            })
            .catch((e) => {
                if (!cancelled) console.error('[sync] failed to load database module for reconnect handling', e);
            });
        return () => {
            cancelled = true;
            unsubs.forEach((u) => u());
        };
        // Mount-once: re-running would hydrate and subscribe a second time. applyHydrated and showToast
        // are stable callbacks, and the translator is read through tRef.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // ── Handle in-page OTP login (no page reload, so startup effect won't re-run) ──
    useEffect(() => {
        let cancelled = false;
        let unsub: (() => void) | undefined;
        loadDb()
            .then(({ storageSync }) => {
                if (cancelled) return;
                unsub = storageSync.onAuthChange(async (user) => {
                    // Only run when the landing page is genuinely visible.
                    // During startup landingStateRef.current === 'checking', which prevents
                    // this handler from racing with the startup configureAndEnter flow and
                    // calling setLandingState('checking') mid-interaction (which unmounts
                    // all routes, destroying any mounted component's local state).
                    if (!user || storageSync.isConnected() || landingStateRef.current !== 'show') return;
                    const config = loadSupabaseConfig();
                    if (!config) return;
                    setLandingState('checking');
                    setBootPhase('session');
                    try {
                        const ok = await storageSync.configure(config);
                        if (!ok) {
                            setLandingState('show');
                            return;
                        }
                        // Configure done: the remaining wait is the data pull, so the boot
                        // shell must stop saying "Checking your session…".
                        setBootPhase('hydrate');
                        storageSync.setToastFn(showToast);
                        const hydrated = await storageSync.hydrate();
                        const { data: fresh, error: hydrateError } = hydrated;
                        if (hydrateError) showToast(tRef.current('toast.sync_load_failed'), 'warning');
                        if (!fresh && storageSync.didWipeLocalData()) applyHydrated(loadStore(), true);
                        if (fresh) {
                            const base = storageSync.didWipeLocalData()
                                ? loadStore()
                                : hydrated.incremental
                                  ? currentStateRef.current
                                  : initialStateRef.current;
                            const merged = mergeStoreData(base, resolveHydrated(hydrated, base), loadPendingQueue());
                            const reconciled = applyHydrated(merged, true);
                            try {
                                await flushToLocalStorage(reconciled, undefined, hydrated.watermarks);
                            } catch {
                                showToast(tRef.current('toast.storage_full'), 'error');
                            }
                        }
                        setLandingState('hide');
                    } catch (e) {
                        console.error('[auth] OTP login flow failed', e);
                        setLandingState('show');
                    }
                });
            })
            .catch((e) => {
                if (!cancelled) console.error('[auth] failed to load database module for in-page OTP handling', e);
            });
        return () => {
            cancelled = true;
            unsub?.();
        };
        // Mount-once: re-running would hydrate and subscribe a second time. applyHydrated and showToast
        // are stable callbacks, and the translator is read through tRef.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // ── Supabase: delta-sync after each mutation ───────────────────────────────
    useEffect(() => {
        const prev = prevStateRef.current;

        prevStateRef.current = state;
        const db = getDb();
        if (!db?.storageSync.isConnected()) return;
        const { storageSync } = db;

        // Always pass id (not just on delete) — entities like essayBatchAssignment have no
        // `id`/`guid` field on the payload itself (they're keyed by a composite of other
        // fields), so the pending-queue dedup/protection logic needs it explicitly rather
        // than deriving it from the payload.
        function diff<T>(
            prevArr: T[],
            currArr: T[],
            entity: string,
            getId: (x: T) => string,
            unchanged?: (before: T, after: T) => boolean
        ) {
            const changes = diffCollection(prevArr, currArr, getId);
            const { deletedIds } = changes;
            let { upserted } = changes;
            if (unchanged) {
                const before = new Map(prevArr.map((x) => [getId(x), x]));
                upserted = upserted.filter((x) => {
                    const b = before.get(getId(x));
                    return !b || !unchanged(b, x);
                });
            }
            // Bulk actions (e.g. assign a rubric to a whole class) go through pushMany, which
            // collapses them into a single array upsert / delete where the entity supports it and
            // falls back to per-row otherwise. A single change stays a plain pushOne.
            if (deletedIds.length > 1) storageSync.pushMany(entity, 'delete', [], deletedIds);
            else for (const id of deletedIds) storageSync.pushOne(entity, 'delete', null, id);
            if (upserted.length > 1) storageSync.pushMany(entity, 'upsert', upserted, upserted.map(getId));
            else for (const item of upserted) storageSync.pushOne(entity, 'upsert', item, getId(item));
        }

        diff(prev.rubrics, state.rubrics, 'rubric', (r) => r.id);
        diff(prev.folders, state.folders, 'folder', (f) => f.id);
        diff(prev.classes, state.classes, 'class', (c) => c.id);
        diff(prev.students, state.students, 'student', (s) => s.id);
        // Moving a recording into the device blob store changes nothing the server holds.
        diff(prev.studentRubrics, state.studentRubrics, 'studentRubric', (sr) => sr.id, differsOnlyInDeviceAudio);
        diff(prev.peerReviews, state.peerReviews, 'peerReview', (sr) => sr.id);
        // An attachment update must never re-upload the file or rewrite storage_path; only an id
        // that was not here before is an add. See StorageSync's attachmentMeta case.
        const knownAttachmentIds = new Set(prev.attachments.map((a) => a.id));
        const changedAttachments = diffCollection(prev.attachments, state.attachments, (a) => a.id);
        for (const id of changedAttachments.deletedIds) storageSync.pushOne('attachment', 'delete', null, id);
        // One at a time within this run: each new attachment reads and uploads its own file, and
        // starting every upload at once (a multi-file add commits them in one render) spikes memory
        // for a batch of full-size essays. The first starts now, the rest queue behind it; pushes
        // from later effect runs can still overlap.
        let attachmentPushes: Promise<void> | undefined;
        const prevAttachments = new Map(prev.attachments.map((a) => [a.id, a]));
        for (const att of changedAttachments.upserted) {
            // Moving the bytes into the local blob store changes nothing the server holds.
            const before = prevAttachments.get(att.id);
            if (before && differsOnlyInDataUrl(before, att)) continue;
            const push = () =>
                storageSync.pushOne(
                    knownAttachmentIds.has(att.id) ? 'attachmentMeta' : 'attachment',
                    'upsert',
                    att,
                    att.id
                );
            attachmentPushes = attachmentPushes ? attachmentPushes.then(push) : push();
        }
        // Colleague-published library rows are read-only here; only personal rows sync back.
        diff(
            prev.gradeScales.filter((gs) => !gs.schoolShared),
            state.gradeScales.filter((gs) => !gs.schoolShared),
            'gradeScale',
            (gs) => gs.id
        );
        diff(prev.commentBank, state.commentBank, 'commentBankItem', (cb) => cb.id);
        diff(
            prev.exportTemplates.filter((t) => !t.schoolShared),
            state.exportTemplates.filter((t) => !t.schoolShared),
            'exportTemplate',
            (t) => t.id,
            differsOnlyInDataUrl
        );
        diff(prev.favoriteStandards, state.favoriteStandards, 'favoriteStandard', (fs) => fs.guid);
        diff(prev.selfAssessments, state.selfAssessments, 'selfAssessment', (sa) => sa.id);
        diff(prev.speakingSessions, state.speakingSessions, 'speakingSession', (ss) => ss.id);
        diff(prev.analysisResults, state.analysisResults, 'analysisResult', (ar) => ar.id);
        diff(prev.tests, state.tests, 'test', (t) => t.id);
        diff(prev.studentTests, state.studentTests, 'studentTest', (st) => st.id);
        diff(
            prev.essayAssignments,
            state.essayAssignments,
            'essayBatchAssignment',
            (a) => `${a.teacherKey}:${a.studentId}`
        );
        diff(prev.essaySubmissions, state.essaySubmissions, 'essayOfflineSubmission', (s) => s.id);
        diff(prev.userTemplates, state.userTemplates, 'userTemplate', (ut) => ut.id);
        diff(prev.flashcardDecks, state.flashcardDecks, 'flashcardDeck', (d) => d.id);
        diff(
            prev.flashcardAssignments,
            state.flashcardAssignments,
            'flashcardAssignment',
            (a) => `${a.deckId}:${a.studentId}`
        );
        diff(prev.flashcardReviews, state.flashcardReviews, 'flashcardReview', (r) => r.id);
        diff(prev.standardMasteryTargets, state.standardMasteryTargets, 'standardMasteryTarget', (t) => t.id);
        diff(prev.newsFlashes, state.newsFlashes, 'newsFlash', (f) => f.id);
        diff(prev.newsFlashReads, state.newsFlashReads, 'newsFlashRead', (r) => r.id);
        diff(prev.questionBank, state.questionBank, 'questionBankItem', (q) => q.id);
        diff(prev.documentComments, state.documentComments, 'documentComment', (c) => c.id);
        diff(prev.documentMarks, state.documentMarks, 'documentMark', (m) => m.id);
        diff(prev.notificationDismissals, state.notificationDismissals, 'notificationDismissal', (d) => d.id);
        diff(prev.comparativeMatchups, state.comparativeMatchups, 'comparativeMatchup', (m) => m.id);

        if (prev.settings !== state.settings && JSON.stringify(prev.settings) !== JSON.stringify(state.settings)) {
            storageSync.pushOne('settings', 'upsert', state.settings);
        }
    }, [state]);

    // The store's getState closure reads the ref lazily (on subscribe/snapshot reads), and
    // the ref is synced during render above — same deliberate pattern as the ref-based
    // action reads, so the eslint-disable is warranted.

    // The roster scope is applied once, here: an admin reads their own and co-taught classes unless
    // they switch to "whole school". Selector consumers and the roster domain then see the same
    // classes/students/grades, so no page, count, picker or chart can disagree.
    // Only an admin's view narrows by co-taught class, so only an admin needs the roles fetched —
    // a teacher already fetches their own co-teaching roles from the grading/roster screens that
    // actually use them, and gains nothing from a second copy pulled here on every boot.
    // The raw role, not resolveUserRole's offline-fallback (which treats an unset role as admin
    // for the single-user local-mode case): a hydrate that outlives its timeout opens the app
    // before the profile role is written, and that fallback would otherwise also fire for a
    // connected teacher in that window — fetching roles they don't need and flashing the
    // admin-only scope toggle in the Topbar. Same raw check resolveRosterFetch already uses.
    const isAdmin = state.settings.userRole === 'admin';
    const classRoles = useMyClassRoles(isAdmin);
    const rosterScope = useMemo(() => {
        const userId = state.settings.userId;
        return {
            userId,
            isAdmin,
            scope: resolveRosterScope(state.settings, state.classes, userId, classRoles),
            canSwitchScope: isAdmin && !!userId && state.classes.some((c) => isMyClass(c, userId, classRoles)),
        };
    }, [state.settings, state.classes, classRoles, isAdmin]);
    // The pull itself follows the scope, not just the view: an admin on "My classes" never
    // downloads the school's roster and grades. It reads the stored preference, not the resolved
    // scope — that one falls back to "school" while the class list is still empty, which would
    // download everything on every boot and then narrow. Teachers stay on the unscoped pull, since
    // RLS already limits them and narrowing would only cost extra round-trips.
    const rosterFetch = resolveRosterFetch(state.settings.userRole, state.settings.rosterScope);
    // Seeded with the current mode so the first run only installs it; a change pulls the roster in
    // the new shape (a narrow pull also drops the school rows a wide one cached — mergeCollection
    // keeps nothing the server stopped returning). hydratePartial itself waits for a full pull
    // still in flight, so a boot hydrate started on the wider scope always merges first.
    const appliedRosterFetch = useRef(rosterFetch);
    const rosterPull = useRef<Promise<void>>(Promise.resolve());
    useEffect(() => {
        let cancelled = false;
        void loadDb()
            .then(({ storageSync }) => {
                if (cancelled) return;
                // Optional call: many unit tests double storageSync with only the subset of the
                // interface their scenario needs, predating this method.
                storageSync.setRosterFetch?.(rosterFetch);
                if (appliedRosterFetch.current === rosterFetch) return;
                appliedRosterFetch.current = rosterFetch;
                // Chained so two quick flips cannot land out of order.
                rosterPull.current = rosterPull.current
                    .then(async () => {
                        if (cancelled || !storageSync.isConnected() || !navigator.onLine) return;
                        const tables = new Set(['classes', 'students', 'student_rubrics']);
                        const { data } = await storageSync.hydratePartial(tables);
                        if (cancelled || !data) return;
                        const merged = mergeStoreData(currentStateRef.current, data, loadPendingQueue());
                        const reconciled = applyHydrated(merged, true);
                        try {
                            await flushToLocalStorage(reconciled, new Set(Object.keys(data) as (keyof StoreData)[]));
                        } catch {
                            // A full quota only blocks the local cache; the in-memory snapshot is correct.
                        }
                    })
                    .catch(() => undefined);
            })
            .catch((e) => {
                if (!cancelled) console.error('[roster] failed to load database module for scope sync', e);
            });
        return () => {
            cancelled = true;
        };
    }, [rosterFetch, applyHydrated]);
    const scopedState = useMemo(() => {
        const slices = scopeRoster(
            { classes: state.classes, students: state.students, studentRubrics: state.studentRubrics },
            { ...rosterScope, roles: classRoles }
        );
        return slices.classes === state.classes &&
            slices.students === state.students &&
            slices.studentRubrics === state.studentRubrics
            ? state
            : { ...state, ...slices };
    }, [state, rosterScope, classRoles]);

    // The store's getState closure reads the ref lazily (on subscribe/snapshot reads), and the ref
    // is synced during render above — same deliberate pattern as the raw state ref the actions
    // read, so the eslint-disable is warranted.
    // eslint-disable-next-line react-hooks/refs, react-hooks/preserve-manual-memoization
    const selectorStore = useMemo(() => createSelectorStore(() => scopedStateRef.current, dispatch), [dispatch]);
    // eslint-disable-next-line react-hooks/refs
    scopedStateRef.current = scopedState;
    // Notify in the layout phase so selector consumers re-check their snapshots before paint.
    useLayoutEffect(() => {
        selectorStore.notify();
    }, [scopedState, selectorStore]);

    const actionsCtx = useMemo(() => ({ getState: () => currentStateRef.current, dispatch }), [dispatch]);
    const platformCtx = useMemo(
        () => ({
            getState: () => currentStateRef.current,
            dispatch,
            showToast,
            t,
            setLandingState,
            setBootPhase,
            setShowMigrationPrompt,
            applyHydrated,
        }),
        [dispatch, showToast, t, setLandingState, setBootPhase, setShowMigrationPrompt, applyHydrated]
    );

    return (
        <RosterScopeProvider value={rosterScope}>
            <StoreProvider store={selectorStore}>
                <StoreActionsProvider ctx={actionsCtx}>
                    <RosterProvider ctx={actionsCtx} state={scopedState}>
                        <AuthoringProvider ctx={actionsCtx} state={state}>
                            <AssessmentProvider ctx={actionsCtx} state={state}>
                                <EssaysProvider ctx={actionsCtx} state={state}>
                                    <FlashcardsProvider ctx={actionsCtx} state={state}>
                                        <SettingsProvider ctx={actionsCtx} state={state}>
                                            <PlatformProvider
                                                ctx={platformCtx}
                                                landingState={landingState}
                                                bootPhase={bootPhase}
                                                showMigrationPrompt={showMigrationPrompt}
                                            >
                                                {children}
                                            </PlatformProvider>
                                        </SettingsProvider>
                                    </FlashcardsProvider>
                                </EssaysProvider>
                            </AssessmentProvider>
                        </AuthoringProvider>
                    </RosterProvider>
                </StoreActionsProvider>{' '}
            </StoreProvider>
        </RosterScopeProvider>
    );
}
