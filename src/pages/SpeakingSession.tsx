import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import PageTour from '../components/Tour/PageTour';
import { getSpeakingTourSteps } from '../data/TutorialSteps';
import { ArrowLeft, Play, Pause, Square, Save, Mic, X, Trash2 } from 'lucide-react';
import Topbar from '../components/Layout/Topbar';
import { useStoreActions, useStoreSelector } from '../context/useStore';
import { calcEntryPoints, calcGradeSummary, criterionMaxPoints } from '../utils/gradeCalc';
import { nanoid } from '../utils/nanoid';
import RecordingControls from '../components/Recordings/RecordingControls';
import { loadSupabaseConfig } from '../services/database';
import { useGoBack } from '../hooks/useGoBack';
import type {
    ScoreEntry,
    PronunciationErrorType,
    PronunciationMark,
    SessionRecording,
    SpeakingSession as SpeakingSessionType,
} from '../types';

const DEFAULT_DURATION_MINUTES = 2;
const MIN_DURATION_MINUTES = 1;
const MAX_DURATION_MINUTES = 30;

/** Minutes for the duration field, derived from a saved session so reopening one keeps its timing. */
function durationMinutesFrom(seconds: number | undefined): number {
    if (!seconds || seconds <= 0) return DEFAULT_DURATION_MINUTES;
    return Math.min(MAX_DURATION_MINUTES, Math.max(MIN_DURATION_MINUTES, Math.round(seconds / 60)));
}

const ERROR_TYPES: PronunciationErrorType[] = [
    'word_stress',
    'sentence_stress',
    'th_sound',
    'connected_speech',
    'vowel_sound',
    'final_consonant',
];

export default function SpeakingSession() {
    const { rubricId, studentId } = useParams<{ rubricId: string; studentId: string }>();
    const goBack = useGoBack();
    const { t } = useTranslation();
    const {
        students: allStudents,
        rubrics,
        gradeScales,
        speakingSessions,
        settings,
    } = useStoreSelector((s) => ({
        students: s.students,
        rubrics: s.rubrics,
        gradeScales: s.gradeScales,
        speakingSessions: s.speakingSessions,
        settings: s.settings,
    }));
    // The roster domain hooks filtered soft-deleted rows; archived students must not
    // be reachable from a speaking-session route.
    const students = React.useMemo(() => allStudents.filter((s) => !s.archivedAt), [allStudents]);
    const { saveSpeakingSession } = useStoreActions();

    const rubric = rubrics.find((r) => r.id === rubricId);
    const student = students.find((s) => s.id === studentId);
    const scale =
        gradeScales.find((g) => g.id === (rubric?.gradeScaleId ?? settings.defaultGradeScaleId)) ?? gradeScales[0];

    // Existing sessions if returning to edit — practice and assessment are tracked as
    // separate singleton slots per (rubric, student) so a low-stakes practice attempt
    // never overwrites the graded one.
    const existingAssessmentSession = speakingSessions.find(
        (s) => s.rubricId === rubricId && s.studentId === studentId && s.mode !== 'practice'
    );
    const existingPracticeSession = speakingSessions.find(
        (s) => s.rubricId === rubricId && s.studentId === studentId && s.mode === 'practice'
    );
    const [mode, setMode] = useState<'practice' | 'assessment'>('assessment');
    const existingSession = mode === 'practice' ? existingPracticeSession : existingAssessmentSession;

    // ── Timer state ─────────────────────────────────────────────────────────────
    // The field keeps the raw text so it can be cleared mid-retype; `durationMinutes` is the
    // clamped value the timer actually uses (updated on every keystroke, re-synced on blur).
    const initialDurationMinutes = durationMinutesFrom(existingSession?.durationSeconds);
    const [durationInput, setDurationInput] = useState(String(initialDurationMinutes));
    const [durationMinutes, setDurationMinutes] = useState(initialDurationMinutes);
    const [elapsed, setElapsed] = useState(existingSession?.elapsedSeconds ?? 0);
    const [timerRunning, setTimerRunning] = useState(false);
    const [timerLocked, setTimerLocked] = useState(!!existingSession);
    const [autoLock, setAutoLock] = useState(true);
    const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

    // ── Scoring state ───────────────────────────────────────────────────────────
    const criteria = rubric?.criteria ?? [];
    const [entries, setEntries] = useState<ScoreEntry[]>(() => {
        if (existingSession) return existingSession.entries;
        return criteria.map((c) => ({
            criterionId: c.id,
            levelId: null,
            comment: '',
            checkedSubItems: [],
        }));
    });
    const [overallComment, setOverallComment] = useState(existingSession?.overallComment ?? '');

    // ── Pronunciation marks ─────────────────────────────────────────────────────
    const [marks, setMarks] = useState<PronunciationMark[]>(existingSession?.pronunciationMarks ?? []);

    // ── Recordings ──────────────────────────────────────────────────────────────
    const [recordings, setRecordings] = useState<SessionRecording[]>(existingSession?.recordings ?? []);
    const syncConfigured = loadSupabaseConfig() !== null;

    // ── Dirty state ─────────────────────────────────────────────────────────────
    const [isDirty, setIsDirty] = useState(false);
    const [isSaved, setIsSaved] = useState(false);

    // ── Tour state ──────────────────────────────────────────────────────────────
    const [tourRun, setTourRun] = useState(false);
    const speakingTourSteps = React.useMemo(() => getSpeakingTourSteps(t), [t]);

    useEffect(() => {
        const handleBeforeUnload = (e: BeforeUnloadEvent) => {
            if (isDirty) {
                e.preventDefault();
                e.returnValue = '';
            }
        };
        window.addEventListener('beforeunload', handleBeforeUnload);
        return () => window.removeEventListener('beforeunload', handleBeforeUnload);
    }, [isDirty]);

    // ── Timer logic ─────────────────────────────────────────────────────────────
    const durationSeconds = durationMinutes * 60;

    const stopTimer = useCallback((lock = false) => {
        setTimerRunning(false);
        if (intervalRef.current) clearInterval(intervalRef.current);
        if (lock) setTimerLocked(true);
        setIsDirty(true);
    }, []);

    useEffect(() => {
        if (!timerRunning) return;
        intervalRef.current = setInterval(() => {
            setElapsed((prev) => {
                const next = prev + 1;
                if (next >= durationSeconds && autoLock) {
                    stopTimer(true);
                }
                return next;
            });
        }, 1000);
        return () => {
            /* v8 ignore next -- provably dead: a cleanup is only ever registered when the interval was just set */
            if (intervalRef.current) clearInterval(intervalRef.current);
        };
    }, [timerRunning, durationSeconds, autoLock, stopTimer]);

    function formatTime(secs: number) {
        const m = Math.floor(secs / 60)
            .toString()
            .padStart(2, '0');
        const s = (secs % 60).toString().padStart(2, '0');
        return `${m}:${s}`;
    }

    const timeRemaining = Math.max(0, durationSeconds - elapsed);
    const timerPct = Math.min(100, (elapsed / durationSeconds) * 100);
    const timeUp = elapsed >= durationSeconds;

    // ── Duration input ──────────────────────────────────────────────────────────
    function handleDurationChange(raw: string) {
        setDurationInput(raw);
        setElapsed(0);
        setIsDirty(true);
        // `Number`, not `parseInt`: a number input accepts exponent forms such as `1e2`, which
        // parseInt truncates to 1 and would run the session at one minute instead of clamping to
        // the 30-minute maximum. Whitespace, an empty field or a half-typed `1e` are all not a
        // finite number, so they keep the last committed duration instead of snapping to a value
        // the teacher never typed.
        if (raw.trim() === '') return;
        const parsed = Number(raw);
        if (!Number.isFinite(parsed)) return;
        setDurationMinutes(Math.min(MAX_DURATION_MINUTES, Math.max(MIN_DURATION_MINUTES, Math.trunc(parsed))));
    }

    function handleDurationBlur() {
        // Show the clamped value (e.g. 0 → 1, 99 → 30, empty → the last valid minutes).
        setDurationInput(String(durationMinutes));
    }

    // ── A saved session that arrives after mount ────────────────────────────────
    // `loadStore()` boots the store synchronously from localStorage, but a Supabase hydrate that
    // outlives its timeout is handed to `onLateHydrate` and merged in later — so a session saved on
    // another device can reach `existingSession` on a subsequent render, long after this page
    // mounted and seeded its state from `undefined`. Re-seed the timer from it then, exactly as if
    // it had been there at mount. Never over work the teacher has already started: every edit sets
    // `isDirty`, and starting the timer does not, so both are checked. The ref is claimed before the
    // guard so a session that arrives mid-edit is never adopted later either.
    const adoptedSessionIdRef = useRef(existingSession?.id);
    useEffect(() => {
        if (!existingSession || existingSession.id === adoptedSessionIdRef.current) return;
        adoptedSessionIdRef.current = existingSession.id;
        if (isDirty || timerRunning) return;
        const nextMinutes = durationMinutesFrom(existingSession.durationSeconds);
        setDurationInput(String(nextMinutes));
        setDurationMinutes(nextMinutes);
        setElapsed(existingSession.elapsedSeconds ?? 0);
        // A saved session is locked on mount, and a late one has to behave the same way.
        setTimerLocked(true);
    }, [existingSession, isDirty, timerRunning]);

    // ── Mode switching ──────────────────────────────────────────────────────────
    function switchMode(next: 'practice' | 'assessment') {
        if (next === mode || isDirty) return;
        const target = next === 'practice' ? existingPracticeSession : existingAssessmentSession;
        const targetMinutes = durationMinutesFrom(target?.durationSeconds);
        setMode(next);
        setDurationInput(String(targetMinutes));
        setDurationMinutes(targetMinutes);
        setElapsed(target?.elapsedSeconds ?? 0);
        setTimerLocked(!!target);
        setTimerRunning(false);
        setEntries(
            target?.entries ??
                criteria.map((c) => ({ criterionId: c.id, levelId: null, comment: '', checkedSubItems: [] }))
        );
        setOverallComment(target?.overallComment ?? '');
        setMarks(target?.pronunciationMarks ?? []);
        setRecordings(target?.recordings ?? []);
    }

    // ── Scoring helpers ─────────────────────────────────────────────────────────
    function selectLevel(criterionId: string, levelId: string) {
        setIsDirty(true);
        setEntries((prev) => prev.map((e) => (e.criterionId === criterionId ? { ...e, levelId } : e)));
    }

    // ── Pronunciation helpers ───────────────────────────────────────────────────
    function addMark(errorType: PronunciationErrorType) {
        setIsDirty(true);
        setMarks((prev) => [...prev, { errorType }]);
    }

    function removeMark(idx: number) {
        setIsDirty(true);
        setMarks((prev) => prev.filter((_, i) => i !== idx));
    }

    // ── Recording helpers ───────────────────────────────────────────────────────
    function handleRecordingsChange(next: SessionRecording[]) {
        setIsDirty(true);
        setRecordings(next);
    }

    // ── Save ────────────────────────────────────────────────────────────────────
    function handleSave() {
        /* v8 ignore next -- provably dead: both save buttons only render when rubric and student exist */
        if (!rubric || !student) return;
        const session: SpeakingSessionType = {
            id: existingSession?.id ?? nanoid(),
            rubricId: rubricId!,
            studentId: studentId!,
            mode: mode === 'practice' ? 'practice' : undefined,
            durationSeconds,
            elapsedSeconds: elapsed,
            pronunciationMarks: marks,
            entries,
            overallComment,
            gradedAt: new Date().toISOString(),
            rubricSnapshot: rubric,
            recordings,
        };
        saveSpeakingSession(session);
        setIsSaved(true);
        setIsDirty(false);
        setTimeout(() => setIsSaved(false), 2000);
    }

    // ── Grade summary ───────────────────────────────────────────────────────────
    const summary = rubric
        ? calcGradeSummary(
              { id: 'tmp', rubricId: rubricId!, studentId: studentId!, entries, overallComment, isPeerReview: false },
              criteria,
              scale,
              rubric
          )
        : null;

    if (!rubric || !student) {
        return (
            <div className="page-content">
                <p>{t('gradeStudent.error_not_found')}</p>
                <button className="btn btn-secondary" onClick={() => goBack()}>
                    {t('gradeStudent.action_back')}
                </button>
            </div>
        );
    }

    return (
        <>
            <PageTour
                steps={speakingTourSteps}
                run={tourRun}
                onFinish={() => setTourRun(false)}
                onStartRequest={() => setTourRun(true)}
                tourId="speaking"
            />
            <Topbar
                title={`${t('speaking.page_title')} — ${student.name}`}
                actions={
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <button className="btn btn-ghost btn-sm" onClick={() => setTourRun(true)}>
                            {t('tutorial.sp_tour_button')}
                        </button>
                        <button className="btn btn-ghost btn-sm" onClick={() => goBack()}>
                            <ArrowLeft size={14} /> {t('gradeStudent.action_back')}
                        </button>
                        <button
                            className={`btn btn-sm ${isSaved ? 'btn-success' : 'btn-primary'}`}
                            onClick={handleSave}
                        >
                            <Save size={14} /> {isSaved ? t('speaking.session_saved') : t('speaking.save_session')}
                        </button>
                    </div>
                }
            />

            <div className="page-content fade-in" style={{ maxWidth: 900 }}>
                {/* ── Mode toggle ── */}
                <div style={{ display: 'flex', gap: 8, marginBottom: 16, alignItems: 'center' }}>
                    <button
                        type="button"
                        className={`btn btn-sm ${mode === 'assessment' ? 'btn-primary' : 'btn-secondary'}`}
                        disabled={mode !== 'assessment' && isDirty}
                        onClick={() => switchMode('assessment')}
                    >
                        {t('speaking.mode_assessment')}
                    </button>
                    <button
                        type="button"
                        className={`btn btn-sm ${mode === 'practice' ? 'btn-primary' : 'btn-secondary'}`}
                        disabled={mode !== 'practice' && isDirty}
                        onClick={() => switchMode('practice')}
                    >
                        {t('speaking.mode_practice')}
                    </button>
                    <span className="text-muted text-xs">
                        {mode === 'practice' ? t('speaking.mode_practice_help') : t('speaking.mode_assessment_help')}
                    </span>
                    {isDirty && (
                        <span className="text-muted text-xs" role="status">
                            {t('speaking.mode_switch_needs_save')}
                        </span>
                    )}
                </div>

                {/* ── Timer Panel ── */}
                <div className="card" data-tour="sp-timer" style={{ marginBottom: 24 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
                        <Mic size={18} style={{ color: 'var(--accent-text)' }} />
                        <h2 className="card-heading" style={{ margin: 0 }}>
                            {t('speaking.timer_label')}
                        </h2>
                    </div>

                    {!timerLocked && (
                        <div className="form-group" style={{ maxWidth: 200, marginBottom: 16 }}>
                            <label htmlFor="sp-duration" style={{ fontSize: '0.85rem' }}>
                                {t('speaking.duration_minutes')}
                            </label>
                            <input
                                id="sp-duration"
                                type="number"
                                min={MIN_DURATION_MINUTES}
                                max={MAX_DURATION_MINUTES}
                                value={durationInput}
                                onChange={(e) => handleDurationChange(e.target.value)}
                                onBlur={handleDurationBlur}
                                disabled={timerRunning}
                                style={{ maxWidth: 80 }}
                            />
                        </div>
                    )}

                    {/* Progress bar */}
                    <div
                        style={{
                            height: 8,
                            background: 'var(--bg-elevated)',
                            borderRadius: 4,
                            marginBottom: 12,
                            overflow: 'hidden',
                        }}
                    >
                        <div
                            style={{
                                height: '100%',
                                width: `${timerPct}%`,
                                background: timeUp ? 'var(--red)' : 'var(--accent)',
                                transition: 'width 0.5s linear',
                                borderRadius: 4,
                            }}
                        />
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
                        <div
                            style={{
                                fontFamily: 'monospace',
                                fontSize: '2.5rem',
                                fontWeight: 700,
                                color: timeUp ? 'var(--red-text)' : 'var(--text)',
                                minWidth: 100,
                            }}
                        >
                            {formatTime(timeRemaining)}
                        </div>
                        {timeUp && (
                            <span style={{ color: 'var(--red-text)', fontWeight: 700 }}>{t('speaking.time_up')}</span>
                        )}

                        {!timerLocked ? (
                            <div style={{ display: 'flex', gap: 8 }}>
                                {!timerRunning ? (
                                    <button
                                        className="btn btn-primary btn-sm speaking-timer-btn"
                                        onClick={() => setTimerRunning(true)}
                                    >
                                        <Play size={14} /> {t('speaking.start')}
                                    </button>
                                ) : (
                                    <button
                                        className="btn btn-secondary btn-sm speaking-timer-btn"
                                        onClick={() => stopTimer(false)}
                                    >
                                        <Pause size={14} /> {t('speaking.pause')}
                                    </button>
                                )}
                                <button
                                    className="btn btn-secondary btn-sm speaking-timer-btn"
                                    onClick={() => stopTimer(true)}
                                >
                                    <Square size={14} /> {t('speaking.stop')}
                                </button>
                            </div>
                        ) : (
                            <span className="badge badge-blue">{t('speaking.session_locked')}</span>
                        )}
                    </div>

                    {!timerLocked && (
                        <label
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 8,
                                marginTop: 12,
                                fontSize: '0.85rem',
                                cursor: 'pointer',
                            }}
                        >
                            <input type="checkbox" checked={autoLock} onChange={(e) => setAutoLock(e.target.checked)} />
                            {t('speaking.auto_lock')}
                        </label>
                    )}

                    <div style={{ marginTop: 12, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                        {t('speaking.elapsed_time', { elapsed, duration: durationSeconds })}
                    </div>
                </div>

                {/* ── Pronunciation Quick-Marks ── */}
                <div className="card" data-tour="sp-pronunciation" style={{ marginBottom: 24 }}>
                    <h2 className="card-heading" style={{ marginBottom: 12 }}>
                        {t('speaking.pronunciation_panel')}
                    </h2>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
                        {ERROR_TYPES.map((type) => (
                            <button
                                key={type}
                                className="btn btn-secondary btn-sm speaking-error-btn"
                                onClick={() => addMark(type)}
                            >
                                {t(`speaking.error_types.${type}`)}
                            </button>
                        ))}
                        {marks.length > 0 && (
                            <button
                                className="btn btn-ghost btn-sm"
                                style={{ color: 'var(--text-muted)' }}
                                onClick={() => {
                                    setMarks([]);
                                    setIsDirty(true);
                                }}
                            >
                                <Trash2 size={12} /> {t('speaking.clear_marks')}
                            </button>
                        )}
                    </div>

                    {marks.length === 0 ? (
                        <p className="text-muted text-sm">{t('speaking.no_marks')}</p>
                    ) : (
                        <>
                            <p className="text-sm" style={{ marginBottom: 8, fontWeight: 600 }}>
                                {t('speaking.marks_label', { count: marks.length })}
                            </p>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                                {marks.map((mark, idx) => (
                                    <div
                                        key={idx}
                                        style={{
                                            display: 'flex',
                                            alignItems: 'flex-start',
                                            gap: 10,
                                            background: 'var(--bg-elevated)',
                                            borderRadius: 8,
                                            padding: '8px 12px',
                                            border: '1px solid var(--border)',
                                        }}
                                    >
                                        <div style={{ flex: 1 }}>
                                            <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>
                                                {t(`speaking.error_types.${mark.errorType}`)}
                                            </div>
                                            <div
                                                style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: 2 }}
                                            >
                                                {t(`speaking.pronunciationFeedback.${mark.errorType}`)}
                                            </div>
                                        </div>
                                        <button
                                            className="btn btn-ghost btn-icon btn-sm"
                                            aria-label={t('common.delete')}
                                            onClick={() => removeMark(idx)}
                                        >
                                            <X size={13} />
                                        </button>
                                    </div>
                                ))}
                            </div>
                        </>
                    )}
                </div>

                {/* ── Recordings ── */}
                <div className="card" data-tour="sp-recordings" style={{ marginBottom: 24 }}>
                    <h2 className="card-heading" style={{ marginBottom: 12 }}>
                        {t('recordings.panel_title')}
                    </h2>
                    <p className="text-sm text-muted" style={{ marginTop: 0, marginBottom: 12 }}>
                        {t('recordings.student_disclosure')}
                    </p>
                    <RecordingControls
                        recordings={recordings}
                        onChange={handleRecordingsChange}
                        syncConfigured={syncConfigured}
                    />
                </div>

                {/* ── Rubric Scoring ── */}
                <div className="card" data-tour="sp-scoring" style={{ marginBottom: 24 }}>
                    <h2 className="card-heading" style={{ marginBottom: 16 }}>
                        {rubric.name}
                    </h2>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                        {criteria.map((criterion) => {
                            const entry = entries.find((e) => e.criterionId === criterion.id);
                            const points = entry ? calcEntryPoints(entry, criterion) : 0;
                            const maxPts = criterionMaxPoints(criterion);
                            return (
                                <div
                                    key={criterion.id}
                                    style={{
                                        background: 'var(--bg-elevated)',
                                        borderRadius: 10,
                                        padding: 16,
                                        border: '1px solid var(--border)',
                                    }}
                                >
                                    <div
                                        style={{
                                            display: 'flex',
                                            justifyContent: 'space-between',
                                            alignItems: 'baseline',
                                            marginBottom: 10,
                                        }}
                                    >
                                        <div style={{ fontWeight: 600 }}>{criterion.title}</div>
                                        <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                            {points} / {maxPts} pts
                                        </div>
                                    </div>
                                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                        {criterion.levels.map((level) => {
                                            const isSelected = entry?.levelId === level.id;
                                            return (
                                                <button
                                                    key={level.id}
                                                    onClick={() => selectLevel(criterion.id, level.id)}
                                                    style={{
                                                        padding: '6px 14px',
                                                        borderRadius: 8,
                                                        border: isSelected
                                                            ? `2px solid var(--accent)`
                                                            : '1px solid var(--border)',
                                                        background: isSelected ? 'var(--accent-soft)' : 'var(--bg)',
                                                        color: isSelected ? 'var(--accent-text)' : 'var(--text)',
                                                        fontWeight: isSelected ? 700 : 400,
                                                        fontSize: '0.85rem',
                                                        cursor: 'pointer',
                                                    }}
                                                >
                                                    {level.label}
                                                    <span style={{ fontSize: '0.75em', marginLeft: 4, opacity: 0.7 }}>
                                                        ({level.minPoints}–{level.maxPoints})
                                                    </span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                    {criterion.levels.find((l) => l.id === entry?.levelId)?.description && (
                                        <p style={{ marginTop: 8, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                            {criterion.levels.find((l) => l.id === entry?.levelId)?.description}
                                        </p>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </div>

                {/* ── Overall Comment ── */}
                <div className="card" style={{ marginBottom: 24 }}>
                    <label htmlFor="sp-overall-comment" style={{ fontWeight: 600, marginBottom: 8, display: 'block' }}>
                        {t('gradeStudent.overall_comment_label')}
                    </label>
                    <textarea
                        id="sp-overall-comment"
                        value={overallComment}
                        onChange={(e) => {
                            setOverallComment(e.target.value);
                            setIsDirty(true);
                        }}
                        placeholder={t('gradeStudent.overall_comment_placeholder')}
                        rows={3}
                        style={{ width: '100%', resize: 'vertical', fontFamily: 'inherit', fontSize: '0.9rem' }}
                    />
                </div>

                {/* ── Grade Summary ── */}
                {summary && (
                    <div className="card" style={{ marginBottom: 24, display: 'flex', gap: 24, alignItems: 'center' }}>
                        <div style={{ textAlign: 'center' }}>
                            <div
                                style={{
                                    fontSize: '0.75rem',
                                    color: 'var(--text-muted)',
                                    textTransform: 'uppercase',
                                    letterSpacing: 1,
                                }}
                            >
                                {t('gradeStudent.label_grade')}
                            </div>
                            <div style={{ fontSize: '2rem', fontWeight: 700, color: summary.gradeColor }}>
                                {summary.letterGrade}
                            </div>
                        </div>
                        <div style={{ textAlign: 'center' }}>
                            <div
                                style={{
                                    fontSize: '0.75rem',
                                    color: 'var(--text-muted)',
                                    textTransform: 'uppercase',
                                    letterSpacing: 1,
                                }}
                            >
                                {t('gradeStudent.label_percentage')}
                            </div>
                            <div style={{ fontSize: '1.5rem', fontWeight: 700 }}>
                                {summary.modifiedPercentage.toFixed(1)}%
                            </div>
                        </div>
                        <div style={{ textAlign: 'center' }}>
                            <div
                                style={{
                                    fontSize: '0.75rem',
                                    color: 'var(--text-muted)',
                                    textTransform: 'uppercase',
                                    letterSpacing: 1,
                                }}
                            >
                                {t('gradeStudent.label_total_points')}
                            </div>
                            <div style={{ fontSize: '1.5rem', fontWeight: 700 }}>
                                {summary.rawScore} / {summary.maxRawScore}
                            </div>
                        </div>
                    </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <button className={`btn ${isSaved ? 'btn-success' : 'btn-primary'}`} onClick={handleSave}>
                        <Save size={16} /> {isSaved ? t('speaking.session_saved') : t('speaking.save_session')}
                    </button>
                </div>
            </div>
        </>
    );
}
