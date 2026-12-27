import React, { useState, useEffect, useRef, useCallback, useMemo, useContext } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { LeaveTaskLink } from '../components/ui/LeaveTaskLink';
import { formatDateTime, formatTime as formatClockTime } from '../utils/dateFormat';
import { portalReturnPath } from '../utils/portalReturn';
import { ToastContext } from '../context/ToastContext';
import {
    Clock,
    CheckCircle,
    Copy,
    AlertTriangle,
    Mail,
    Loader2,
    Save,
    Eye,
    Download,
    X,
    Lightbulb,
    LogOut,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import EssayEditor from '../components/Editor/EssayEditor';
import EssayTTSControls from '../components/Essay/EssayTTSControls';
import PageTour from '../components/Tour/PageTour';
import { usePageTourState } from '../hooks/usePageTourState';

// Memoized so the 1Hz exam countdown tick doesn't re-render the whole TipTap editor
// (all props passed here are stable between renders).
const MemoizedEssayEditor = React.memo(EssayEditor);

// Essays are English unless a teacher setting says otherwise (#956), whatever the interface language: the read-aloud
// voice, spellcheck and screen readers must not treat an English essay as Dutch because the student picked Dutch.
// Resolved per assignment below (resolvedContent -> legacy URL payload -> DB assignment); never the UI language.
const DEFAULT_ESSAY_CONTENT_LANG = 'en';
import { decodeEssayAssignment } from '../utils/shareCode';
import { encodeEssaySubmission } from '../utils/shareCode';
import {
    buildSebQuitUrl,
    downloadSebConfigForAssignment,
    isRunningInSEB,
    quitSafeExamBrowser,
} from '../utils/sebConfig';
import { countWords } from '../utils/essayUtils';
import { nanoid } from '../utils/nanoid';
import { useLiveSessionTelemetry } from '../hooks/useLiveSessionTelemetry';
import { LiveDraftAdapter } from '../services/database/LiveDraftAdapter';
import type { EssayAssignment, EssayAssignmentContent, EssaySubmission } from '../types';
import { EssayAdapter } from '../services/database/EssayAdapter';
import { isAllowedSupabaseUrl } from '../services/database/trustedSupabaseUrl';
import { initClientLogger, logEvent } from '../services/logging/clientLogger';
import { isAlreadySubmitted } from '../utils/testSubmitOutbox';
import { authErrorKey } from '../utils/authErrors';
import { useDeadlineCountdown } from '../hooks/useDeadlineCountdown';
import { useOpensAtGate } from '../hooks/useOpensAtGate';
import { StudentTaskSkeleton } from '../components/ui/Skeleton';
import { completeTimedAttempt, loadTimedAttemptReceipt } from '../store/storage';
import AccommodationBadges from '../components/Students/AccommodationBadges';
import { accommodatedDeadline, accommodatedMinutes } from '@shared/accommodations';

const DRAFT_KEY_PREFIX = 'rm_essay_draft_';
const TIMER_KEY_PREFIX = 'rm_essay_timer_';

function copyText(text: string): boolean {
    try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok) return true;
    } catch {
        /* execCommand not available */
    }
    navigator.clipboard?.writeText(text).catch(() => {});
    return false;
}

function formatTime(seconds: number): string {
    const m = Math.floor(seconds / 60)
        .toString()
        .padStart(2, '0');
    const s = (seconds % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
}

// ── Email gate (SEB-compatible) ───────────────────────────────────────────────

interface EmailGateProps {
    adapter: EssayAdapter;
    onAuthenticated: (userId: string, email: string) => void;
}

function EmailGate({ adapter, onAuthenticated }: EmailGateProps) {
    const { t } = useTranslation();
    const [email, setEmail] = useState('');
    const [busy, setBusy] = useState(false);
    const [sessionChecking, setSessionChecking] = useState(true);
    const [error, setError] = useState('');

    // Auto-bypass the gate when a verified session already exists.
    // This covers two cases:
    //  1. Student logged in via the portal before entering SEB (portal session on default key)
    //  2. Student reloads the essay page mid-session after the email gate already ran
    // Anonymous sessions have no email, so they correctly fall through to the gate.
    useEffect(() => {
        adapter.getSession().then(({ userId, email }) => {
            if (userId && email) {
                onAuthenticated(userId, email);
            } else {
                setSessionChecking(false);
            }
        });
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    if (sessionChecking) {
        return <StudentTaskSkeleton />;
    }

    const handleStart = async () => {
        const trimmed = email.trim();
        if (!trimmed || !trimmed.includes('@')) {
            setError(t('essay.email_invalid'));
            return;
        }
        setBusy(true);
        setError('');
        const { userId, error: e, code } = await adapter.signInAnonymously(trimmed);
        setBusy(false);
        if (userId) {
            onAuthenticated(userId, trimmed);
        } else {
            const key = authErrorKey(code);
            setError(key ? t(key) : (e ?? t('essay.session_error')));
        }
    };

    return (
        <div
            style={{
                minHeight: '100vh',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'var(--bg)',
                padding: 24,
            }}
        >
            <div
                style={{
                    background: 'var(--bg-elevated)',
                    borderRadius: 14,
                    boxShadow: '0 4px 24px rgba(0,0,0,0.10)',
                    padding: 36,
                    maxWidth: 420,
                    width: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 18,
                }}
            >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <Mail size={22} style={{ color: 'var(--accent-text)' }} />
                    <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700 }}>{t('essay.email_gate_title')}</h2>
                </div>
                <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
                    {t('essay.email_gate_desc')}
                </p>
                <input
                    type="email"
                    value={email}
                    onChange={(e) => {
                        setEmail(e.target.value);
                        setError('');
                    }}
                    onKeyDown={(e) => e.key === 'Enter' && handleStart()}
                    placeholder={t('essay.email_placeholder')}
                    style={{
                        padding: '10px 14px',
                        borderRadius: 8,
                        border: '1px solid var(--border)',
                        fontSize: '0.95rem',
                        background: 'var(--bg)',
                        color: 'var(--text)',
                    }}
                    autoFocus
                />
                {error && <p style={{ margin: 0, color: 'var(--red-text)', fontSize: '0.825rem' }}>{error}</p>}
                <button
                    onClick={handleStart}
                    disabled={busy}
                    style={{
                        padding: '11px 0',
                        borderRadius: 8,
                        border: 'none',
                        background: 'var(--accent)',
                        color: '#fff',
                        fontWeight: 700,
                        fontSize: '0.95rem',
                        cursor: busy ? 'not-allowed' : 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 8,
                    }}
                >
                    {busy ? (
                        <>
                            <Loader2 size={16} style={{ animation: 'spin 1s linear infinite' }} /> {t('essay.starting')}
                        </>
                    ) : (
                        t('essay.start_btn')
                    )}
                </button>
            </div>
        </div>
    );
}

// Detect a short-code link: bare nanoid (21 URL-safe chars), no base64 JSON.
// These are generated when the app has Supabase configured; all content is
// fetched from the get-essay-assignment edge function after authentication.
function isShortCode(code: string): boolean {
    return /^[A-Za-z0-9_-]{10,40}$/.test(code);
}

export default function StudentEssayPage() {
    const { t } = useTranslation();
    const tour = usePageTourState('studentessay');
    const { code } = useParams<{ code: string }>();
    const [searchParams] = useSearchParams();
    const portalReturn = portalReturnPath(searchParams);
    const navigate = useNavigate();

    // Legacy format: full JSON base64 — try to decode first.
    const legacyAssignment = useMemo(() => (code ? decodeEssayAssignment(code) : null), [code]);

    // Short-code format: bare teacherKey — credentials come from the app's env vars, or from
    // the rm_supabase_config localStorage entry set by the teacher app on the same origin.
    const savedConfig = (() => {
        try {
            return JSON.parse(localStorage.getItem('rm_supabase_config') ?? '{}') as {
                supabaseUrl?: string;
                supabaseAnonKey?: string;
            };
        } catch {
            return {};
        }
    })();
    const envUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined) || savedConfig.supabaseUrl || undefined;
    const envKey =
        (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) || savedConfig.supabaseAnonKey || undefined;
    const shortCodeActive = !legacyAssignment && !!code && !!envUrl && !!envKey && isShortCode(code);

    const shortCodeAssignment = useMemo<EssayAssignment | null>(
        () =>
            shortCodeActive
                ? {
                      teacherKey: code!,
                      rubricId: '',
                      studentId: '',
                      title: '',
                      readOnlyAfterSubmit: true,
                      createdAt: new Date().toISOString(),
                      supabaseUrl: envUrl,
                      supabaseAnonKey: envKey,
                  }
                : null,
        [shortCodeActive, code, envUrl, envKey]
    );
    const assignment = legacyAssignment ?? shortCodeAssignment;

    // Determine if this assignment uses Supabase DB submission.
    // useMemo keeps the adapter instance stable for the component's lifetime.
    const urlAllowed = useMemo(() => isAllowedSupabaseUrl(assignment?.supabaseUrl), [assignment?.supabaseUrl]);
    const hasDb = !!(assignment?.supabaseUrl && assignment?.supabaseAnonKey && urlAllowed);
    const adapter = useMemo<EssayAdapter | null>(() => {
        if (!assignment?.supabaseUrl || !assignment?.supabaseAnonKey) return null;
        if (!urlAllowed) return null;
        const a = new EssayAdapter(assignment.supabaseUrl, assignment.supabaseAnonKey, assignment.teacherKey);
        initClientLogger(a.getClient(), { role: 'student' });
        return a;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []); // intentionally stable — assignment is decoded from the URL and never changes

    // SEB detection is user-agent sniffing only — a tech-savvy student can spoof it.
    // It is a deterrent, not a hard enforcement mechanism.
    const isInSEB = isRunningInSEB();
    const sebExitUrl = buildSebQuitUrl();
    const draftKey = DRAFT_KEY_PREFIX + (code ?? '');

    // Auth state (only used in DB mode)
    const [studentUserId, setStudentUserId] = useState<string | null>(null);
    const [studentEmail, setStudentEmail] = useState<string | null>(null);

    // Tracks an 'expired' result from the edge function so the expiry guard fires
    // even for short-code links that have no expiresAt embedded in the URL.
    const [contentExpired, setContentExpired] = useState(false);

    // Content resolved from the edge function after authentication.
    // For legacy links the content is already in the URL; for short codes everything
    // is fetched here. undefined = not yet fetched; null = fetch complete, no data.
    const [resolvedContent, setResolvedContent] = useState<EssayAssignmentContent | null | undefined>(
        legacyAssignment
            ? {
                  rubricId: legacyAssignment.rubricId,
                  studentId: legacyAssignment.studentId,
                  title: legacyAssignment.title,
                  prompt: legacyAssignment.prompt ?? null,
                  minWords: legacyAssignment.minWords ?? null,
                  maxWords: legacyAssignment.maxWords ?? null,
                  timeLimitMinutes: legacyAssignment.timeLimitMinutes ?? null,
                  requireSEB: legacyAssignment.requireSEB ?? false,
                  expiresAt: legacyAssignment.expiresAt ?? null,
                  opensAt: legacyAssignment.opensAt ?? null,
                  readOnlyAfterSubmit: legacyAssignment.readOnlyAfterSubmit,
                  contentLanguage: legacyAssignment.contentLanguage ?? null,
                  readAloudAccommodation: legacyAssignment.readAloudAccommodation,
                  timeAccommodation: legacyAssignment.timeAccommodation,
                  extraTimePercent: legacyAssignment.extraTimePercent,
              }
            : undefined
    );
    const readAloudAccommodation = resolvedContent?.readAloudAccommodation ?? false;
    const timeAccommodation = resolvedContent?.timeAccommodation ?? legacyAssignment?.timeAccommodation;
    const extraTimePercent = resolvedContent?.extraTimePercent ?? legacyAssignment?.extraTimePercent;
    const contentReady = resolvedContent !== undefined;
    // The start time the edge function answered with when it refused a not-yet-open short-code
    // link (423); undefined while it hasn't refused. Legacy links carry opensAt in the URL.
    const [serverOpensAt, setServerOpensAt] = useState<string | null | undefined>(undefined);
    const effectiveOpensAt = resolvedContent?.opensAt ?? assignment?.opensAt ?? serverOpensAt ?? null;
    const notYetOpen = useOpensAtGate(effectiveOpensAt);
    // Effective content language: edge-function content first, then the URL payload's
    // assignment (legacy links and short-code placeholder), defaulting to English (#956).
    const essayContentLang =
        resolvedContent?.contentLanguage || assignment?.contentLanguage || DEFAULT_ESSAY_CONTENT_LANG;
    // Short codes are shared by a class, so the deadline is kept per student; it is only created once
    // the content (and with it the student) has resolved, because the time limit comes from there too.
    const timerKey =
        TIMER_KEY_PREFIX + (code ?? '') + (resolvedContent?.studentId ? `:${resolvedContent.studentId}` : '');
    const handedInReceipt = useMemo(() => loadTimedAttemptReceipt(timerKey), [timerKey]);

    const [html, setHtml] = useState<string>(() => localStorage.getItem(draftKey) ?? '');
    const [draftRestored, setDraftRestored] = useState<boolean>(() => !!localStorage.getItem(draftKey));
    const [submitted, setSubmitted] = useState(false);
    // Persist the current draft before leaving so a click between autosave ticks can't lose it,
    // then return to the portal tab that opened the essay, else to the previous page. A shared link
    // opened in a fresh tab has no previous page, so it goes to the start page instead (#1526).
    const handleExit = () => {
        if (!submitted && html) localStorage.setItem(draftKey, html);
        if (portalReturn) navigate(portalReturn);
        else if (window.history.length > 1) navigate(-1);
        else navigate('/');
    };
    const [submissionCode, setSubmissionCode] = useState('');
    const [copied, setCopied] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [submitError, setSubmitError] = useState('');
    // An "already submitted" (409) means some hand-in exists, not that it holds THIS text. It counts as
    // success only when the exact text of one of our own failed attempts is being retried, since that
    // attempt may have landed with its response lost. Any other 409 means this text was not saved.
    const [alreadyHandedIn, setAlreadyHandedIn] = useState(false);
    const failedAttemptHtmlRef = useRef<string | null>(null);
    const [draftSavedAt, setDraftSavedAt] = useState<Date | null>(null);

    // Timer — the time limit comes from the URL (legacy) or from resolved content (short code); the
    // countdown runs on a persisted wall-clock deadline and auto-submits when it passes.
    const secondsLeft = useDeadlineCountdown({
        durationMinutes:
            handedInReceipt || notYetOpen
                ? null
                : accommodatedMinutes(resolvedContent?.timeLimitMinutes || null, timeAccommodation, extraTimePercent),
        storageKey: timerKey,
        // Paused while a hand-in is in flight; if that fails, an already-passed deadline still fires.
        stopped: submitted || submitting,
        onTimeUp: () => void handleSubmitRef.current(),
    });
    const timed = secondsLeft !== null;
    useEffect(() => {
        if (!handedInReceipt) return;
        setSubmissionCode(handedInReceipt);
        setSubmitted(true);
    }, [handedInReceipt]);
    const submittingRef = useRef(false);

    // After the student authenticates, fetch full assignment content from the edge function.
    // For legacy links this is a no-op (content already in URL, resolvedContent pre-filled).
    // For short-code links this is the only way to get title, prompt, limits, etc.
    // A failed (non-expired) load must never fall through to an editor without the prompt, word
    // limits or timer, so it shows an error with Retry instead (loadAttempt re-runs the fetch).
    const [loadError, setLoadError] = useState(false);
    const [loadAttempt, setLoadAttempt] = useState(0);
    useEffect(() => {
        if (!studentUserId || !hasDb || !adapter || contentReady) return;
        let cancelled = false;
        setLoadError(false);
        adapter
            .fetchAssignmentContent(assignment!.teacherKey)
            .then((result) => {
                if (cancelled) return;
                if (result.ok) {
                    setResolvedContent(result.data);
                } else if (result.reason === 'expired') {
                    setContentExpired(true);
                    setResolvedContent(null);
                } else if (result.reason === 'not_open') {
                    setServerOpensAt(result.opensAt);
                } else {
                    setLoadError(true);
                }
            })
            .catch(() => {
                if (!cancelled) setLoadError(true);
            });
        return () => {
            cancelled = true;
        };
    }, [studentUserId, loadAttempt]); // eslint-disable-line react-hooks/exhaustive-deps

    // Once the start time passes, ask the server again. The short pause keeps a device whose clock
    // runs ahead of the server's from re-asking in a tight loop while the server still says no.
    useEffect(() => {
        if (typeof serverOpensAt !== 'string' || notYetOpen) return;
        const timer = setTimeout(() => {
            setServerOpensAt(undefined);
            setLoadAttempt((n) => n + 1);
        }, 5000);
        return () => clearTimeout(timer);
    }, [serverOpensAt, notYetOpen]);

    // Set document title once we have the resolved title
    useEffect(() => {
        const title = resolvedContent?.title || assignment?.title;
        if (!title) return;
        const prev = document.title;
        document.title = title;
        return () => {
            document.title = prev;
        };
    }, [resolvedContent?.title, assignment?.title]);

    // Auto-save draft every 30 s and record timestamp for the indicator
    useEffect(() => {
        if (submitted) return;
        const interval = setInterval(() => {
            try {
                localStorage.setItem(draftKey, html);
                setDraftSavedAt(new Date());
            } catch {
                // Quota exceeded (e.g. pasted images bloat the HTML) — the draft is only a
                // local backup, so skip this save rather than crash the autosave loop.
            }
        }, 30_000);
        return () => clearInterval(interval);
    }, [html, draftKey, submitted]);

    const getSnapshot = useCallback(() => ({ text: html, wordCount: countWords(html) }), [html]);

    // assignmentKey matches the derivation LiveMonitorPage uses for essays:
    // `${teacherKey}:${studentId}` — teacherKey is the persisted essay_assignments.id
    // (also the /essays/:teacherKey/monitor route param). Held back until the
    // student id is resolved so we never broadcast on an unstable key.
    const resolvedStudentId = resolvedContent?.studentId ?? assignment?.studentId ?? '';
    const { showToast } = useContext(ToastContext);
    // The live channel forgets everything when the teacher's tab drops, so the once-a-minute draft
    // also goes to the server: the monitor seeds its roster from it instead of showing nothing.
    const draftSupabaseUrl = assignment?.supabaseUrl;
    const draftSupabaseKey = assignment?.supabaseAnonKey;
    const draftAssignmentKey = assignment?.teacherKey;
    const persistDraftText = useCallback(
        (snapshot: { text: string; wordCount?: number }) => {
            const drafts = LiveDraftAdapter.forStudent(draftSupabaseUrl, draftSupabaseKey, adapter);
            if (!drafts || !draftAssignmentKey) return;
            void drafts.recordSnapshot(draftAssignmentKey, snapshot.wordCount, snapshot.text).catch(() => {
                // History only — the live broadcast already carried this draft.
            });
        },
        [draftSupabaseUrl, draftSupabaseKey, draftAssignmentKey, adapter]
    );
    const telemetry = useLiveSessionTelemetry({
        kind: 'essay',
        assignmentKey: resolvedStudentId ? `${assignment?.teacherKey ?? ''}:${resolvedStudentId}` : '',
        enabled: !!assignment && hasDb && !submitted && !!studentUserId && !!resolvedStudentId,
        getSnapshot,
        supabaseUrl: hasDb ? assignment?.supabaseUrl : undefined,
        supabaseAnonKey: hasDb ? assignment?.supabaseAnonKey : undefined,
        onNudge: (message) => showToast(message, 'info'),
        persistDraftText,
    });

    const handleSubmit = useCallback(async () => {
        if (!assignment) return;
        let draftStored = true;
        try {
            localStorage.setItem(draftKey, html);
        } catch {
            // Quota exceeded: the editor holds the only copy, which the failure message must say.
            draftStored = false;
        }
        const submissionId = nanoid();
        const wordCount = countWords(html);
        const now = new Date().toISOString();

        const hasLimits = !!(assignment.minWords || assignment.maxWords);
        const wordLimitStatus: EssaySubmission['wordLimitStatus'] = hasLimits
            ? assignment.maxWords && wordCount > assignment.maxWords
                ? 'over'
                : assignment.minWords && wordCount < assignment.minWords
                  ? 'under'
                  : 'ok'
            : undefined;

        // Always generate the legacy code as a fallback / receipt
        const submissionObj: EssaySubmission = {
            id: submissionId,
            assignmentRubricId: resolvedContent?.rubricId ?? assignment.rubricId,
            assignmentStudentId: resolvedContent?.studentId ?? assignment.studentId,
            teacherKey: assignment.teacherKey,
            contentHtml: html,
            wordCount,
            submittedAt: now,
            wordLimitStatus,
            events: telemetry.flush(),
        };
        const legacyCode = encodeEssaySubmission(submissionObj);

        // DB path: upload to Supabase Storage + insert submission row
        if (hasDb && adapter && studentUserId && studentEmail) {
            if (submittingRef.current) return;
            submittingRef.current = true;
            setSubmitting(true);
            setSubmitError('');
            const result = await adapter
                .submitEssay(assignment, submissionId, html, studentEmail, studentUserId, wordCount)
                .finally(() => {
                    submittingRef.current = false;
                });
            setSubmitting(false);
            const duplicate = !result.success && isAlreadySubmitted(result.error);
            if (!result.success && !(duplicate && failedAttemptHtmlRef.current === html)) {
                // Keep the draft and the editable form; the backup code is only a secondary escape hatch.
                if (!duplicate) failedAttemptHtmlRef.current = html;
                setAlreadyHandedIn(duplicate);
                setSubmitError(
                    t(
                        duplicate
                            ? 'essay.already_submitted'
                            : draftStored
                              ? 'essay.submit_failed'
                              : 'essay.submit_failed_unsaved'
                    )
                );
                setSubmissionCode(legacyCode);
                logEvent('error', 'essay_submit_error', { teacherKey: assignment.teacherKey }, 'error');
                return;
            }
            // Only now is the log part of the accepted submission; a failed attempt keeps it.
            telemetry.confirmHandIn(submissionObj.events ?? []);
            logEvent('action', 'essay_submitted', { teacherKey: assignment.teacherKey, wordCount });
            adapter.clearStoredEmail();
            // Tell the teacher's live monitor the essay was handed in — the last
            // broadcast before `setSubmitted(true)` below disables telemetry and
            // tears the channel down. The monitor also re-checks essay_submissions
            // on mount, so a reload after the fact still shows Submitted. Await
            // the server ack so the live flip isn't silently dropped; on failure
            // the persisted-row path still covers the monitor.
            const ack = await telemetry.broadcast('submitted', { submittedAt: now, wordCount });
            if (ack !== 'ok') {
                logEvent('error', 'submitted_broadcast_failed', { ack }, 'error');
            }
        }

        setSubmissionCode(legacyCode);
        localStorage.removeItem(draftKey);
        // A handed-in timed essay must not restart its countdown or auto-submit again after a reload.
        if (timed) completeTimedAttempt(timerKey, legacyCode);
        setSubmitted(true);
        if (isInSEB) {
            copyText(legacyCode);
            setTimeout(() => {
                quitSafeExamBrowser(sebExitUrl);
            }, 1500);
        }
    }, [
        sebExitUrl,
        assignment,
        html,
        draftKey,
        hasDb,
        adapter,
        studentUserId,
        studentEmail,
        isInSEB,
        resolvedContent,
        telemetry,
        t,
        timed,
        timerKey,
    ]);

    // Keep a stable ref to handleSubmit so the timer interval always calls the latest version,
    // avoiding the stale-closure bug where the interval would capture an early draft of the callback.
    const handleSubmitRef = useRef(handleSubmit);
    useEffect(() => {
        handleSubmitRef.current = handleSubmit;
    }, [handleSubmit]);

    // A failed DB hand-in is retried as soon as connectivity returns.
    useEffect(() => {
        if (!submitError || submitted || alreadyHandedIn) return;
        const onOnline = () => void handleSubmitRef.current();
        window.addEventListener('online', onOnline);
        return () => window.removeEventListener('online', onOnline);
    }, [submitError, submitted, alreadyHandedIn]);

    // Disable right-click in SEB
    useEffect(() => {
        if (!isInSEB) return;
        const prevent = (e: MouseEvent) => e.preventDefault();
        document.addEventListener('contextmenu', prevent);
        return () => document.removeEventListener('contextmenu', prevent);
    }, [isInSEB]);

    const handleCopy = useCallback(() => {
        copyText(submissionCode);
        setCopied(true);
        if (isInSEB) {
            setTimeout(() => {
                quitSafeExamBrowser(sebExitUrl);
            }, 800);
        } else {
            setTimeout(() => setCopied(false), 2500);
        }
    }, [submissionCode, isInSEB, sebExitUrl]);

    // Prefer the server-built config (identical on every device); fall back to a local one when
    // the app is running offline or the assignment cannot serve it.
    function handleDownloadSeb() {
        const name = resolvedContent?.title || assignment?.title || 'essay';
        void downloadSebConfigForAssignment({
            endpoint:
                hasDb && assignment?.supabaseUrl
                    ? {
                          supabaseUrl: assignment.supabaseUrl,
                          code: assignment.teacherKey,
                          apikey: assignment.supabaseAnonKey,
                      }
                    : undefined,
            startUrl: window.location.href,
            fileName: name,
        });
    }

    // The failure panel's copy must not quit SEB like the post-submit copy does: Retry is still pending.
    const handleCopyBackup = useCallback(() => {
        copyText(submissionCode);
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
    }, [submissionCode]);

    // ── Guard: invalid link ───────────────────────────────────────────────────
    if (!assignment) {
        return (
            <div
                style={{
                    minHeight: '100vh',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: 'var(--bg)',
                    padding: 24,
                }}
            >
                <div style={{ maxWidth: 480, textAlign: 'center' }}>
                    <div style={{ fontSize: 48, marginBottom: 16 }}>⚠️</div>
                    <h2 style={{ marginBottom: 8, color: 'var(--text)' }}>{t('essay.invalid_link_title')}</h2>
                    <p style={{ color: 'var(--text-muted)' }}>{t('essay.invalid_link_desc')}</p>
                    <LeaveTaskLink />
                </div>
            </div>
        );
    }

    // ── Guard: assignment expired ─────────────────────────────────────────────
    // contentExpired is set when the edge function returns 410 for a short-code link.
    // effectiveExpiresAt covers legacy links where expiresAt is embedded in the URL.
    // Offline links carry the raw deadline plus the student's snapshot; DB content is already extended.
    const effectiveExpiresAt = legacyAssignment
        ? accommodatedDeadline(
              legacyAssignment.opensAt ?? legacyAssignment.createdAt,
              legacyAssignment.expiresAt,
              timeAccommodation,
              extraTimePercent
          )
        : (resolvedContent?.expiresAt ?? assignment.expiresAt ?? null);
    if (contentExpired || (effectiveExpiresAt && new Date(effectiveExpiresAt) < new Date())) {
        return (
            <div
                style={{
                    minHeight: '100vh',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: 'var(--bg)',
                    padding: 24,
                }}
            >
                <div style={{ maxWidth: 480, textAlign: 'center' }}>
                    <div style={{ fontSize: 48, marginBottom: 16 }}>⏰</div>
                    <h2 style={{ marginBottom: 8, color: 'var(--text)' }}>{t('essay.expired_title')}</h2>
                    <p style={{ color: 'var(--text-muted)' }}>
                        {effectiveExpiresAt
                            ? t('essay.expired_desc', { date: formatDateTime(effectiveExpiresAt) })
                            : t('essay.expired_desc_no_date')}
                    </p>
                </div>
            </div>
        );
    }

    // ── Guard: not open yet ──────────────────────────────────────────────────
    if (notYetOpen || serverOpensAt !== undefined) {
        return (
            <div
                style={{
                    minHeight: '100vh',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: 'var(--bg)',
                    padding: 24,
                }}
            >
                <div style={{ maxWidth: 480, textAlign: 'center' }}>
                    <div style={{ fontSize: 48, marginBottom: 16 }}>🔒</div>
                    <h2 style={{ marginBottom: 8, color: 'var(--text)' }}>{t('essay.not_open_title')}</h2>
                    <p style={{ color: 'var(--text-muted)' }}>
                        {effectiveOpensAt
                            ? t('essay.not_open_desc', { date: formatDateTime(effectiveOpensAt) })
                            : t('essay.not_open_desc_no_date')}
                    </p>
                    {/* SEB's config disallows quitting, so a student who launched it early needs a way out. */}
                    {isInSEB && (
                        <button
                            type="button"
                            onClick={() => quitSafeExamBrowser(sebExitUrl)}
                            className="btn btn-secondary"
                            style={{ marginTop: 12, display: 'inline-flex', alignItems: 'center', gap: 6 }}
                        >
                            <LogOut size={14} /> {t('tests.taking.seb_quit')}
                        </button>
                    )}
                </div>
            </div>
        );
    }

    // ── Guard: email gate (DB mode only) ─────────────────────────────────────
    if (hasDb && !studentUserId) {
        return (
            <EmailGate
                adapter={adapter!}
                onAuthenticated={(uid, email) => {
                    setStudentUserId(uid);
                    setStudentEmail(email);
                }}
            />
        );
    }

    // ── Guard: assignment content failed to load ─────────────────────────────
    if (hasDb && studentUserId && !contentReady && loadError) {
        return (
            <div
                style={{
                    minHeight: '100vh',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: 'var(--bg)',
                    padding: 24,
                }}
            >
                <div role="alert" style={{ maxWidth: 480, textAlign: 'center' }}>
                    <h2 style={{ marginBottom: 8, color: 'var(--text)' }}>{t('essay.load_error_title')}</h2>
                    <p style={{ color: 'var(--text-muted)', marginBottom: 16 }}>{t('essay.load_error')}</p>
                    <button className="btn btn-primary" onClick={() => setLoadAttempt((n) => n + 1)}>
                        {t('essay.load_retry')}
                    </button>
                </div>
            </div>
        );
    }

    // ── Guard: waiting for assignment content from edge function ─────────────
    if (hasDb && studentUserId && !contentReady) {
        return <StudentTaskSkeleton />;
    }

    const wordCount = countWords(html);
    const effectiveMaxWords = resolvedContent?.maxWords ?? null;
    const effectiveMinWords = resolvedContent?.minWords ?? null;
    const isOverLimit = effectiveMaxWords ? wordCount > effectiveMaxWords : false;
    const isBelowMin = effectiveMinWords ? wordCount < effectiveMinWords : false;
    // Spoken instructions: word target, effective time limit and the writing tip from the side panel.
    const effectiveTimeLimitMinutes = accommodatedMinutes(
        resolvedContent?.timeLimitMinutes || null,
        timeAccommodation,
        extraTimePercent
    );
    const instructionsText = [
        `${t('essay.meta_word_target')}: ${effectiveMinWords ?? 0}–${effectiveMaxWords ?? '∞'}`,
        resolvedContent?.timeLimitMinutes
            ? effectiveTimeLimitMinutes !== null
                ? `${t('essay.meta_time_left')}: ${t('slip_sheet.minutes', { count: effectiveTimeLimitMinutes })}`
                : `${t('essay.meta_time_left')}: ${t('essay.time_up_countdown')}`
            : null,
        t('essay.tip_body'),
    ]
        .filter(Boolean)
        .join('. ');
    const timedOut = secondsLeft !== null && secondsLeft <= 0;
    const sebBlocked = !!(resolvedContent?.requireSEB && !isInSEB);
    // Manual submit is blocked when over the word limit. The timer auto-submits
    // unconditionally when it expires, setting submitted = true.
    const canSubmit = !isOverLimit && !submitted && !submitting && !sebBlocked;
    const wordCountColor = isOverLimit ? 'var(--red)' : isBelowMin ? 'var(--yellow)' : 'var(--green)';

    return (
        <div
            style={{
                minHeight: '100vh',
                background: 'var(--bg)',
                fontFamily: 'var(--font, Inter, system-ui, sans-serif)',
                color: 'var(--text)',
            }}
        >
            <PageTour {...tour.tourProps} />
            {/* Draft restored banner */}
            {draftRestored && !submitted && (
                <div
                    style={{
                        background: 'color-mix(in srgb, var(--accent) 10%, transparent)',
                        borderBottom: '1px solid color-mix(in srgb, var(--accent) 30%, transparent)',
                        padding: '10px 20px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        fontSize: '0.875rem',
                        color: 'var(--accent-text)',
                    }}
                >
                    <Save size={14} style={{ flexShrink: 0 }} />
                    {t('essay.draft_restored')}
                    <button
                        onClick={() => setDraftRestored(false)}
                        style={{
                            marginLeft: 'auto',
                            background: 'none',
                            border: 'none',
                            cursor: 'pointer',
                            color: 'var(--accent-text)',
                            fontSize: '0.8rem',
                            textDecoration: 'underline',
                        }}
                    >
                        {t('essay.dismiss')}
                    </button>
                </div>
            )}

            {/* Live monitoring disclosure */}
            {telemetry.isBroadcasting && !submitted && (
                <div
                    style={{
                        background: 'color-mix(in srgb, var(--accent) 6%, transparent)',
                        borderBottom: '1px solid var(--border)',
                        padding: '8px 20px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        fontSize: '0.8rem',
                        color: 'var(--text-muted)',
                    }}
                >
                    <Eye size={14} style={{ flexShrink: 0 }} />
                    {t('tests.monitor.liveDisclosure')}
                </div>
            )}

            {/* SEB blocking banner */}
            {sebBlocked && (
                <div
                    style={{
                        background: '#fef2f2',
                        borderBottom: '1px solid #fca5a5',
                        padding: '12px 20px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        flexWrap: 'wrap',
                        fontSize: '0.875rem',
                        color: '#991b1b',
                        fontWeight: 600,
                    }}
                >
                    <AlertTriangle size={16} style={{ flexShrink: 0 }} />
                    {t('essay.seb_blocked')}
                    <button
                        onClick={handleDownloadSeb}
                        style={{
                            marginLeft: 'auto',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                            background: '#fff',
                            border: '1px solid #fca5a5',
                            borderRadius: 6,
                            padding: '6px 10px',
                            color: '#991b1b',
                            fontWeight: 600,
                            fontSize: '0.8rem',
                            cursor: 'pointer',
                        }}
                    >
                        <Download size={14} />
                        {t('essay.download_seb')}
                    </button>
                </div>
            )}

            {/* Header */}
            <div
                style={{
                    background: 'var(--bg-elevated)',
                    borderBottom: '1px solid var(--border)',
                    padding: '14px 28px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 16,
                    flexWrap: 'wrap',
                }}
            >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                    {/* Inside Safe Exam Browser, leaving the essay would strand the student in the app
                        with no way to quit; handing in is the way out, and it quits the browser. */}
                    {!isInSEB && (
                        <button
                            type="button"
                            onClick={handleExit}
                            aria-label={t('essay.exit')}
                            title={t('essay.exit')}
                            style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                width: 34,
                                height: 34,
                                flexShrink: 0,
                                borderRadius: 8,
                                border: '1px solid var(--border)',
                                background: 'var(--bg)',
                                color: 'var(--text-muted)',
                                cursor: 'pointer',
                            }}
                        >
                            <X size={18} />
                        </button>
                    )}
                    <div style={{ minWidth: 0 }}>
                        <h1 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700, color: 'var(--text)' }}>
                            {resolvedContent?.title || assignment.title}
                        </h1>
                        {studentEmail && (
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 2 }}>
                                {t('essay.signed_in_as', { email: studentEmail })}
                            </div>
                        )}
                        <AccommodationBadges
                            readAloud={readAloudAccommodation}
                            time={timeAccommodation}
                            extraTimePercent={extraTimePercent}
                            style={{ marginLeft: 0, marginInlineEnd: 8 }}
                        />
                    </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
                    {!submitted && (
                        <button type="button" className="btn btn-ghost btn-sm" onClick={tour.start}>
                            {t('tutorial.page_tour_button')}
                        </button>
                    )}
                    {draftSavedAt && !submitted && (
                        <div
                            style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 5,
                                fontSize: '0.72rem',
                                fontWeight: 600,
                                padding: '3px 9px',
                                borderRadius: 999,
                                background: 'var(--green-soft, color-mix(in srgb, var(--green) 14%, transparent))',
                                color: 'var(--green-text)',
                            }}
                        >
                            <CheckCircle size={12} />
                            {t('essay.draft_saved_at', {
                                time: formatClockTime(draftSavedAt),
                            })}
                        </div>
                    )}
                    {secondsLeft !== null && (
                        <div
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 6,
                                fontWeight: 700,
                                fontSize: '1.05rem',
                                fontVariantNumeric: 'tabular-nums',
                                color: secondsLeft < 120 ? '#ef4444' : 'var(--text)',
                            }}
                        >
                            <Clock size={17} />
                            {timedOut ? t('essay.time_up_countdown') : formatTime(secondsLeft)}
                        </div>
                    )}
                    <div style={{ fontSize: '0.875rem', fontWeight: 600, color: wordCountColor }}>
                        {t('essay.words_count', { count: wordCount })}
                        {(effectiveMinWords || effectiveMaxWords) && (
                            <span style={{ color: 'var(--text-dim)', fontWeight: 400, marginLeft: 4 }}>
                                ({effectiveMinWords ?? 0}–{effectiveMaxWords ?? '∞'})
                            </span>
                        )}
                    </div>
                    {!submitted && (
                        <EssayTTSControls
                            promptText={resolvedContent?.prompt ?? assignment.prompt}
                            instructionsText={instructionsText}
                            contentHtml={html}
                            lang={essayContentLang}
                        />
                    )}
                </div>
            </div>

            <div
                style={{
                    maxWidth: 1100,
                    margin: '0 auto',
                    padding: '24px 20px',
                    display: 'flex',
                    gap: 24,
                    alignItems: 'flex-start',
                    flexWrap: 'wrap',
                }}
            >
                <div style={{ flex: 1, minWidth: 320 }}>
                    {/* DB submission error */}
                    {submitError && !submitted && (
                        <div
                            role="alert"
                            style={{
                                background: '#fef2f2',
                                border: '1px solid #fca5a5',
                                borderRadius: 10,
                                padding: '12px 16px',
                                marginBottom: 16,
                                fontSize: '0.875rem',
                                color: '#b91c1c',
                                display: 'flex',
                                gap: 8,
                                alignItems: 'flex-start',
                            }}
                        >
                            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                            <div style={{ flex: 1 }}>
                                <div>{submitError}</div>
                                <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                                    {!alreadyHandedIn && (
                                        <button
                                            type="button"
                                            className="btn btn-primary btn-sm"
                                            onClick={() => void handleSubmit()}
                                            disabled={submitting}
                                        >
                                            {t('essay.retry_submit')}
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        className="btn btn-secondary btn-sm"
                                        onClick={handleCopyBackup}
                                    >
                                        <Copy size={14} /> {copied ? t('essay.copied') : t('essay.copy_backup_code')}
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Submitted confirmation */}
                    {submitted && (
                        <div
                            style={{
                                background: '#f0fdf4',
                                border: '1px solid #86efac',
                                borderRadius: 12,
                                padding: 20,
                                marginBottom: 20,
                            }}
                        >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                                <CheckCircle size={20} style={{ color: '#16a34a', flexShrink: 0 }} />
                                <span style={{ fontWeight: 700, fontSize: '1rem', color: '#15803d' }}>
                                    {hasDb ? t('essay.submitted_title_db') : t('essay.submitted_title')}
                                </span>
                            </div>
                            {hasDb ? (
                                <p style={{ margin: '0 0 12px', fontSize: '0.875rem', color: '#166534' }}>
                                    {t('essay.submitted_desc_db')}
                                </p>
                            ) : (
                                <p style={{ margin: '0 0 12px', fontSize: '0.875rem', color: '#166534' }}>
                                    {t('essay.submitted_desc_code')}
                                </p>
                            )}
                            <div style={{ display: 'flex', gap: 8, alignItems: 'stretch' }}>
                                <textarea
                                    readOnly
                                    value={submissionCode}
                                    rows={6}
                                    aria-label={t('essay.submission_code_label')}
                                    style={{
                                        flex: 1,
                                        fontFamily: 'monospace',
                                        fontSize: '0.72rem',
                                        resize: 'vertical',
                                        background: 'var(--bg-elevated)',
                                        border: '1px solid #86efac',
                                        borderRadius: 8,
                                        padding: 10,
                                        color: 'var(--text)',
                                    }}
                                />
                                <button
                                    type="button"
                                    onClick={handleCopy}
                                    style={{
                                        padding: '0 16px',
                                        background: copied ? '#16a34a' : '#22c55e',
                                        color: '#fff',
                                        border: 'none',
                                        borderRadius: 8,
                                        fontWeight: 700,
                                        cursor: 'pointer',
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: 6,
                                        fontSize: '0.875rem',
                                        flexShrink: 0,
                                    }}
                                >
                                    <Copy size={14} />
                                    {copied ? t('essay.copied') : t('essay.copy')}
                                </button>
                            </div>
                            {isInSEB && (
                                <button
                                    type="button"
                                    onClick={() => quitSafeExamBrowser(sebExitUrl)}
                                    className="btn btn-secondary"
                                    style={{ marginTop: 12, display: 'inline-flex', alignItems: 'center', gap: 6 }}
                                >
                                    <LogOut size={14} /> {t('tests.taking.seb_quit')}
                                </button>
                            )}
                        </div>
                    )}

                    {/* Editor */}
                    <div data-tour="se-editor">
                        <MemoizedEssayEditor
                            content={html}
                            onChange={setHtml}
                            editable={
                                !submitted || !(resolvedContent?.readOnlyAfterSubmit ?? assignment.readOnlyAfterSubmit)
                            }
                            placeholder={t('essay.editor_placeholder')}
                            showDragHandle
                            showTableOfContents
                            lang={essayContentLang}
                        />
                    </div>

                    {/* Submit row */}
                    {!submitted && (
                        <div
                            data-tour="se-actions"
                            style={{
                                display: 'flex',
                                justifyContent: 'flex-end',
                                alignItems: 'center',
                                gap: 12,
                                marginTop: 16,
                            }}
                        >
                            {timedOut && !isOverLimit && (
                                <span style={{ fontSize: '0.875rem', color: '#ef4444', fontWeight: 600 }}>
                                    {t('essay.time_up_auto')}
                                </span>
                            )}
                            {timedOut && isOverLimit && (
                                <span style={{ fontSize: '0.875rem', color: '#ef4444', fontWeight: 600 }}>
                                    {t('essay.time_up_over_submitted', {
                                        count: wordCount - (effectiveMaxWords ?? 0),
                                    })}
                                </span>
                            )}
                            {!timedOut && isOverLimit && (
                                <span style={{ fontSize: '0.875rem', color: '#ef4444' }}>
                                    {t('essay.over_limit', { count: wordCount - (effectiveMaxWords ?? 0) })}
                                </span>
                            )}
                            <button
                                onClick={handleSubmit}
                                disabled={!canSubmit}
                                style={{
                                    padding: '10px 32px',
                                    borderRadius: 8,
                                    border: isOverLimit ? '1.5px solid #fca5a5' : 'none',
                                    fontWeight: 700,
                                    fontSize: '0.95rem',
                                    background: isOverLimit
                                        ? '#fef2f2'
                                        : canSubmit
                                          ? 'var(--accent)'
                                          : 'var(--bg-elevated)',
                                    color: isOverLimit ? '#dc2626' : canSubmit ? '#fff' : 'var(--text-dim)',
                                    cursor: canSubmit ? 'pointer' : 'not-allowed',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 8,
                                }}
                            >
                                {submitting ? (
                                    <>
                                        <Loader2 size={16} style={{ animation: 'spin 1s linear infinite' }} />{' '}
                                        {t('essay.submitting')}
                                    </>
                                ) : isOverLimit ? (
                                    <>
                                        <AlertTriangle size={16} /> {t('essay.too_many_words')}
                                    </>
                                ) : (
                                    t('essay.submit_btn')
                                )}
                            </button>
                        </div>
                    )}
                </div>

                {!submitted && (
                    <aside
                        style={{
                            width: 300,
                            flexShrink: 0,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 16,
                        }}
                    >
                        {(resolvedContent?.prompt ?? assignment.prompt) && (
                            <div
                                data-tour="se-prompt"
                                style={{
                                    background: 'color-mix(in srgb, var(--accent) 8%, transparent)',
                                    border: '1px solid color-mix(in srgb, var(--accent) 25%, transparent)',
                                    borderRadius: 10,
                                    padding: '14px 18px',
                                    fontSize: '0.92rem',
                                    color: 'var(--text)',
                                    lineHeight: 1.55,
                                }}
                            >
                                <div
                                    style={{
                                        fontSize: '0.7rem',
                                        fontWeight: 700,
                                        textTransform: 'uppercase',
                                        color: 'var(--accent-text)',
                                        marginBottom: 6,
                                        letterSpacing: '0.05em',
                                    }}
                                >
                                    {t('essay.prompt_label')}
                                </div>
                                <span lang={essayContentLang}>{resolvedContent?.prompt ?? assignment.prompt}</span>
                            </div>
                        )}

                        <div
                            style={{
                                background: 'var(--bg-elevated)',
                                border: '1px solid var(--border)',
                                borderRadius: 10,
                                padding: '14px 18px',
                                fontSize: '0.85rem',
                                color: 'var(--text-muted)',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 8,
                            }}
                        >
                            <div
                                style={{
                                    fontSize: '0.7rem',
                                    fontWeight: 700,
                                    textTransform: 'uppercase',
                                    color: 'var(--text-dim)',
                                    letterSpacing: '0.05em',
                                }}
                            >
                                {t('essay.meta_label')}
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                                <span>{t('essay.meta_word_target')}</span>
                                <span style={{ color: 'var(--text)', fontWeight: 600 }}>
                                    {effectiveMinWords ?? 0}–{effectiveMaxWords ?? '∞'}
                                </span>
                            </div>
                            {secondsLeft !== null && (
                                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                                    <span>{t('essay.meta_time_left')}</span>
                                    <span style={{ color: 'var(--text)', fontWeight: 600 }}>
                                        {timedOut ? t('essay.time_up_countdown') : formatTime(secondsLeft)}
                                    </span>
                                </div>
                            )}
                        </div>

                        <div
                            style={{
                                background: 'var(--bg-elevated)',
                                border: '1px solid var(--border)',
                                borderRadius: 10,
                                padding: '14px 18px',
                                fontSize: '0.85rem',
                                color: 'var(--text-muted)',
                                lineHeight: 1.5,
                            }}
                        >
                            <div
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 6,
                                    fontSize: '0.7rem',
                                    fontWeight: 700,
                                    textTransform: 'uppercase',
                                    color: 'var(--accent-text)',
                                    letterSpacing: '0.05em',
                                    marginBottom: 6,
                                }}
                            >
                                <Lightbulb size={13} /> {t('essay.tip_label')}
                            </div>
                            {t('essay.tip_body')}
                        </div>
                    </aside>
                )}
            </div>
        </div>
    );
}
