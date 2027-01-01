import { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import {
    X,
    Copy,
    Check,
    ClipboardCheck,
    Database,
    ExternalLink,
    AlertCircle,
    Printer,
    Send,
    Unlink2,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Modal from '../ui/Modal';
import TestSlipSheet from './TestSlipSheet';
import { useAssessment, useClasses, useStudents } from '../../context/AppContext';
import { useDbStatus } from '../../hooks/useDbStatus';
import { loadSupabaseConfig } from '../../services/database';
import { encodeTestAssignment, buildShareUrl } from '../../utils/shareCode';
import { loginCode } from '../../utils/nanoid';
import { fromLocalDatetimeInput, toLocalDatetimeInput } from '../../utils/dateInput';
import { isAssignmentWindowInvalid } from '../../utils/assignmentWindow';
import { normalizeVersionCount, versionForStudent } from '../../utils/testVersions';
import type { Test, TestAssignmentPayload, TestAssignment, TestAssignmentWindow } from '../../types';

interface ClassWindow {
    opensAt: string;
    expiresAt: string;
    origin: { opensAt?: string; expiresAt?: string };
}

interface Props {
    test: Test;
    onClose: () => void;
    /** Set when assigning a colleague's test: the assignment rows are owned by the test's owner. */
    ownerId?: string;
    /** Assigns the test to one class (adds it to `Class.testIds`). */
    onAssignClass: (classId: string) => void;
    /** Unassigns the test from one class; the caller also revokes its student assignment rows. */
    onUnassignClass: (classId: string) => void;
}

export default function TestAssignmentModal({ test, onClose, ownerId, onAssignClass, onUnassignClass }: Props) {
    const { t } = useTranslation();
    const { students } = useStudents();
    const { classes } = useClasses();

    const { saveTestAssignment, fetchTestAssignmentTeacherKeys, fetchTestAssignmentWindows, updateTest } =
        useAssessment();

    const dbStatus = useDbStatus();
    const config = loadSupabaseConfig();

    // No remembered default: an assignment must name its class, or every test a teacher opens here
    // would silently land on whichever class they happened to visit last.
    const [classId, setClassId] = useState('');
    const [versionCount, setVersionCount] = useState(normalizeVersionCount(test.versionCount));
    // The window is per class: each class keeps its own start time and deadline. A class that has
    // rows already shows what they hold; one without starts empty, with the test's due date.
    const defaultExpiresAt = test.dueDate ? toLocalDatetimeInput(test.dueDate) : '';
    const defaultWindow: ClassWindow = {
        opensAt: '',
        expiresAt: defaultExpiresAt,
        origin: { opensAt: undefined, expiresAt: test.dueDate },
    };
    const [expiresAt, setExpiresAt] = useState(defaultExpiresAt);
    const [opensAt, setOpensAt] = useState('');
    // The stored instants the inputs were filled from: an input still showing one keeps it exactly,
    // since the minute-precision input would otherwise drop its seconds on the next auto-save.
    const [windowOrigin, setWindowOrigin] = useState<ClassWindow['origin']>(defaultWindow.origin);
    const opensAtIso = fromLocalDatetimeInput(opensAt, windowOrigin.opensAt);
    const expiresAtIso = fromLocalDatetimeInput(expiresAt, windowOrigin.expiresAt);
    const windowKey = `${opensAtIso ?? ''}::${expiresAtIso ?? ''}`;
    const windowInvalid = isAssignmentWindowInvalid(opensAtIso, expiresAtIso);
    const [embedDb, setEmbedDb] = useState(dbStatus.isConnected);
    const [copiedStudentId, setCopiedStudentId] = useState<string | null>(null);
    const [copiedAll, setCopiedAll] = useState(false);
    // The window each student's row was last saved with. Only the latest write counts, so a
    // window changed and then changed back is saved again instead of matching an older write.
    const [confirmedWindows, setConfirmedWindows] = useState<Record<string, string>>({});
    const [saving, setSaving] = useState(false);
    const [saveErrorCount, setSaveErrorCount] = useState(0);
    const [showSlips, setShowSlips] = useState(false);

    const isSaved = (studentId: string) => confirmedWindows[studentId] === windowKey;

    const selectedClass = classes.find((c) => c.id === classId);
    const linkedToClass = !!selectedClass && (selectedClass.testIds ?? []).includes(test.id);

    const classStudents = useMemo(
        () => (classId ? students.filter((s) => s.classId === classId) : []),
        [students, classId]
    );

    // One teacherKey per student — test_assignments rows are 1:1 with a single teacherKey
    // server-side (same constraint essay_assignments has), so a whole-class share batch
    // needs a distinct row id per student rather than the single shared key used for the
    // offline/legacy link format.
    //
    // Seeded with fresh nanoids, then reconciled (DB mode) against any test_assignments
    // rows this test already has, so reopening the modal re-serves the SAME link and
    // re-saves the SAME row. Without this, each reopen minted a new nanoid — handing out a
    // different URL every time, piling up duplicate rows (saveTestAssignment upserts by id,
    // not by (test_id, student_id)), and — for a placement-generator test — orphaning a
    // student's in-progress placement_sessions run, which is keyed on the assignment id.
    const [teacherKeys, setTeacherKeys] = useState<Record<string, string>>(() => {
        const map: Record<string, string> = {};
        students.forEach((s) => {
            map[s.id] = loginCode();
        });
        return map;
    });

    // Mint a login code for any student added after mount, without disturbing existing keys.
    useEffect(() => {
        setTeacherKeys((prev) => {
            const next = { ...prev };
            let changed = false;
            students.forEach((s) => {
                if (!next[s.id]) {
                    next[s.id] = loginCode();
                    changed = true;
                }
            });
            return changed ? next : prev;
        });
    }, [students]);

    // Reuse persisted teacherKeys so a reopened modal hands out identical links, and read each
    // student's saved window so a class reopens with its own times. Gates the class picker and the
    // auto-save below (keysReconciled) so a save can't race ahead of this fetch: a fresh-nanoid
    // save would create a duplicate row, and a default-window save would overwrite a class's times.
    // A failed window read keeps the picker locked behind a retry: treating it as "no times saved"
    // would let the auto-save clear a class's start time.
    const [keysReconciled, setKeysReconciled] = useState(false);
    const [windowsLoadFailed, setWindowsLoadFailed] = useState(false);
    const [loadAttempt, setLoadAttempt] = useState(0);
    const [savedWindows, setSavedWindows] = useState<Record<string, TestAssignmentWindow>>({});
    const restoreAfterLoadRef = useRef(false);
    useEffect(() => {
        if (!dbStatus.isConnected) {
            setKeysReconciled(true);
            return;
        }
        let cancelled = false;
        // Also when the dialog was opened offline and has just connected: nothing is saved to the
        // database until the saved times are read.
        setKeysReconciled(false);
        setWindowsLoadFailed(false);
        Promise.all([
            fetchTestAssignmentTeacherKeys(test.id).catch(() => ({}) as Record<string, string>),
            fetchTestAssignmentWindows(test.id),
        ]).then(
            ([existingKeys, existingWindows]) => {
                if (cancelled) return;
                if (Object.keys(existingKeys).length > 0) setTeacherKeys((prev) => ({ ...prev, ...existingKeys }));
                restoreAfterLoadRef.current = true;
                setSavedWindows(existingWindows);
            },
            () => {
                if (!cancelled) setWindowsLoadFailed(true);
            }
        );
        return () => {
            cancelled = true;
        };
    }, [test.id, dbStatus.isConnected, fetchTestAssignmentTeacherKeys, fetchTestAssignmentWindows, loadAttempt]);

    // Windows typed for a class during this visit, so switching away and back keeps them.
    const [typedWindows, setTypedWindows] = useState<Record<string, ClassWindow>>({});

    function windowForClass(nextClassId: string): ClassWindow {
        const typed = typedWindows[nextClassId];
        if (typed) return typed;
        // The class's rows normally share one window; if a few differ (a late-added student),
        // the most common one wins.
        const counts = new Map<string, { window: TestAssignmentWindow; n: number }>();
        for (const s of students) {
            if (s.classId !== nextClassId || !savedWindows[s.id]) continue;
            const window = savedWindows[s.id];
            const key = `${window.opensAt ?? ''}|${window.expiresAt ?? ''}`;
            const entry = counts.get(key) ?? { window, n: 0 };
            entry.n += 1;
            counts.set(key, entry);
        }
        const common = [...counts.values()].sort((a, b) => b.n - a.n)[0]?.window;
        if (!common) return defaultWindow;
        return {
            opensAt: common.opensAt ? toLocalDatetimeInput(common.opensAt) : '',
            expiresAt: common.expiresAt ? toLocalDatetimeInput(common.expiresAt) : '',
            origin: { opensAt: common.opensAt ?? undefined, expiresAt: common.expiresAt ?? undefined },
        };
    }

    // Once the saved times are in, a class already picked (the dialog connected after opening) shows
    // its own times before anything is saved, unless the teacher typed some for it.
    useEffect(() => {
        if (!restoreAfterLoadRef.current) return;
        restoreAfterLoadRef.current = false;
        if (classId && !typedWindows[classId]) handleClassChange(classId);
        setKeysReconciled(true);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [savedWindows]);

    // Class, start time and deadline change in one update, so the auto-save never sees a new class
    // with the previous class's times.
    function handleClassChange(nextClassId: string) {
        const window = nextClassId ? windowForClass(nextClassId) : defaultWindow;
        setClassId(nextClassId);
        setOpensAt(window.opensAt);
        setExpiresAt(window.expiresAt);
        setWindowOrigin(window.origin);
    }

    function handleWindowChange(patch: Partial<{ opensAt: string; expiresAt: string }>) {
        const next = { opensAt, expiresAt, origin: windowOrigin, ...patch };
        if (patch.opensAt !== undefined) setOpensAt(patch.opensAt);
        if (patch.expiresAt !== undefined) setExpiresAt(patch.expiresAt);
        if (classId) setTypedWindows((prev) => ({ ...prev, [classId]: next }));
    }

    // Saved-progress display must be scoped to the CURRENT class, not the lifetime total
    // across every class visited this session — confirmedWindows covers every class so the
    // save logic can skip already-persisted students on a class revisit, but showing that
    // raw total against the current (possibly smaller) class's count would read as nonsense
    // (e.g. "3/1 saved").
    const classSavedCount = classStudents.filter((s) => isSaved(s.id)).length;
    // A colleague's test is assigned under its owner, which the server refuses for students the
    // owner can't grade; a link for such a student would open nothing, so only saved rows copy.
    const linkNeedsRow = embedDb && !!ownerId;
    const linkReady = (studentId: string) => !windowInvalid && (!linkNeedsRow || isSaved(studentId));

    const buildAssignment = useCallback(
        (studentId: string): TestAssignmentPayload => {
            const base: TestAssignmentPayload = {
                testId: test.id,
                studentId,
                /* v8 ignore next -- provably dead: teacherKeys is built from the full students list, and buildUrl only ever receives classStudents ids */
                teacherKey: teacherKeys[studentId] ?? loginCode(),
                requireSEB: test.requireSEB,
                durationMinutes: test.durationMinutes,
                createdAt: new Date().toISOString(),
                expiresAt: expiresAtIso,
                opensAt: opensAtIso,
            };
            if (embedDb && dbStatus.isConnected && config) {
                base.supabaseUrl = config.supabaseUrl;
                base.supabaseAnonKey = config.supabaseAnonKey;
            } else {
                // Feedback is practice-only, as in the server sanitizer; an assessment link must not carry it.
                base.test =
                    test.mode === 'practice'
                        ? test
                        : {
                              ...test,
                              questions: test.questions.map((q) =>
                                  q.options
                                      ? { ...q, options: q.options.map(({ feedback: _feedback, ...opt }) => opt) }
                                      : q
                              ),
                          };
                // Offline links have no live student record to re-check at test-taking time, so
                // the accommodation is snapshotted here; DB-mode links resolve it fresh server-side.
                const assignedStudent = students.find((s) => s.id === studentId);
                base.readAloudAccommodation = assignedStudent?.readAloudAccommodation;
                base.timeAccommodation = assignedStudent?.timeAccommodation;
                base.extraTimePercent = assignedStudent?.extraTimePercent;
            }
            return base;
        },
        [test, teacherKeys, expiresAtIso, opensAtIso, embedDb, dbStatus.isConnected, config, students]
    );

    function buildUrl(studentId: string): string {
        return buildShareUrl('test', encodeTestAssignment(buildAssignment(studentId)));
    }

    const handleSaveAllToDb = useCallback(async () => {
        if (!keysReconciled) return;
        setSaving(true);
        setSaveErrorCount(0);
        try {
            const savingKey = windowKey;
            const pending = classStudents.filter((s) => confirmedWindows[s.id] !== savingKey);
            const results = await Promise.allSettled(
                pending.map((s) =>
                    saveTestAssignment({
                        testId: test.id,
                        studentId: s.id,
                        teacherKey: teacherKeys[s.id],
                        testName: test.name,
                        requireSEB: test.requireSEB,
                        durationMinutes: test.durationMinutes,
                        createdAt: new Date().toISOString(),
                        expiresAt: expiresAtIso,
                        opensAt: opensAtIso,
                        testMode: test.mode,
                        ...(ownerId ? { ownerId } : {}),
                    } satisfies TestAssignment)
                )
            );
            let errors = 0;
            const written: Record<string, string> = {};
            results.forEach((result, i) => {
                if (result.status === 'fulfilled' && result.value.success) {
                    written[pending[i].id] = savingKey;
                } else {
                    errors += 1;
                }
            });
            setConfirmedWindows((prev) => ({ ...prev, ...written }));
            setSaveErrorCount(errors);
        } finally {
            setSaving(false);
        }
    }, [
        classStudents,
        teacherKeys,
        test,
        expiresAtIso,
        opensAtIso,
        saveTestAssignment,
        confirmedWindows,
        windowKey,
        ownerId,
        keysReconciled,
    ]);

    // Auto-save as soon as a DB-mode batch of links becomes shareable, same rationale as
    // EssayAssignmentModal: gating behind a separate button click leaves a window where a
    // teacher could hand out a link before its row exists server-side. Only an assigned class
    // gets rows, so merely opening this dialog saves nothing. Re-runs when the window changes
    // too — a window a student's row was not last saved with is a "new" payload, so editing the dates after
    // the first auto-save doesn't leave stale rows behind. A window that closes before it opens
    // is never saved. An edit made while a save is in flight is saved once that one finishes,
    // instead of being dropped; a failed save is not retried on its own.
    const resaveAfterSavingRef = useRef(false);
    useEffect(() => {
        if (!(embedDb && keysReconciled && linkedToClass && !windowInvalid)) return;
        if (saving) {
            resaveAfterSavingRef.current = true;
            return;
        }
        void handleSaveAllToDb();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [embedDb, classId, opensAt, expiresAt, keysReconciled, linkedToClass, windowInvalid]);
    useEffect(() => {
        if (saving || !resaveAfterSavingRef.current) return;
        resaveAfterSavingRef.current = false;
        if (embedDb && keysReconciled && linkedToClass && !windowInvalid) void handleSaveAllToDb();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [saving]);

    async function handleCopyOne(studentId: string) {
        try {
            await navigator.clipboard.writeText(buildUrl(studentId));
            setCopiedStudentId(studentId);
            setTimeout(() => setCopiedStudentId(null), 2500);
        } catch {
            setCopiedStudentId(null);
        }
    }

    async function handleCopyAll() {
        const text = classStudents.map((s) => `${s.name}: ${buildUrl(s.id)}`).join('\n');
        try {
            await navigator.clipboard.writeText(text);
            setCopiedAll(true);
            setTimeout(() => setCopiedAll(false), 2500);
        } catch {
            setCopiedAll(false);
        }
    }

    // The slip sheet portals to document.body, which the Radix Dialog behind it marks
    // pointer-events:none while open — so it would render but be unclickable. Show it in place
    // of the modal (not nested inside it) so nothing traps its buttons; closing it returns here.
    if (showSlips) {
        return (
            <TestSlipSheet
                students={classStudents}
                testName={test.name}
                durationMinutes={test.durationMinutes}
                requireSEB={test.requireSEB}
                buildUrl={buildUrl}
                onClose={() => setShowSlips(false)}
            />
        );
    }

    return (
        <Modal titleId="test-assignment-title" onClose={onClose} maxWidth={620}>
            <div
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '16px 20px',
                    borderBottom: '1px solid var(--border)',
                }}
            >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <ClipboardCheck size={18} style={{ color: 'var(--accent-text)' }} aria-hidden="true" />
                    <h2 id="test-assignment-title" style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>
                        {t('tests.assignment_modal_title', { name: test.name })}
                    </h2>
                </div>
                <button className="btn btn-ghost btn-icon btn-sm" onClick={onClose} aria-label={t('common.close')}>
                    <X size={16} />
                </button>
            </div>

            <div
                style={{
                    padding: 20,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 14,
                    maxHeight: '70vh',
                    overflowY: 'auto',
                    // A 1px sub-pixel rounding overflow would otherwise show a horizontal scrollbar.
                    overflowX: 'hidden',
                }}
            >
                {/* Class picker — pick the class this test is for, then assign or unassign it there */}
                <div className="form-group" style={{ marginBottom: 0 }}>
                    <label htmlFor="ta-class">{t('tests.assignment_class_label')}</label>
                    <select
                        id="ta-class"
                        value={classId}
                        disabled={!keysReconciled}
                        aria-describedby={windowsLoadFailed ? 'ta-windows-error' : undefined}
                        onChange={(e) => handleClassChange(e.target.value)}
                    >
                        <option value="">{t('tests.assignment_class_placeholder')}</option>
                        {classes.map((c) => (
                            <option key={c.id} value={c.id}>
                                {c.name}
                            </option>
                        ))}
                    </select>
                    {windowsLoadFailed && (
                        <div
                            id="ta-windows-error"
                            role="alert"
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 8,
                                flexWrap: 'wrap',
                                marginTop: 6,
                                color: 'var(--red-text)',
                                fontSize: '0.8rem',
                            }}
                        >
                            <AlertCircle size={13} aria-hidden="true" />
                            <span>{t('tests.assignment_windows_load_failed')}</span>
                            <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => setLoadAttempt((n) => n + 1)}
                            >
                                {t('tests.assignment_windows_retry')}
                            </button>
                        </div>
                    )}
                </div>

                {selectedClass && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        {linkedToClass ? (
                            <>
                                <span className="badge badge-green">{t('tests.assignment_linked_class')}</span>
                                <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    style={{ color: 'var(--red-text)' }}
                                    onClick={() => onUnassignClass(selectedClass.id)}
                                >
                                    <Unlink2 size={13} /> {t('tests.assignment_unlink_class')}
                                </button>
                            </>
                        ) : (
                            <>
                                <button
                                    type="button"
                                    className="btn btn-primary btn-sm"
                                    onClick={() => onAssignClass(selectedClass.id)}
                                >
                                    <Send size={13} /> {t('tests.assignment_link_class')}
                                </button>
                                <span className="text-muted text-xs">{t('tests.assignment_not_linked')}</span>
                            </>
                        )}
                    </div>
                )}

                {/* Parallel paper versions */}
                <div className="form-group" style={{ marginBottom: 0 }}>
                    <label htmlFor="ta-versions">{t('tests.versioning_count_label')}</label>
                    <select
                        id="ta-versions"
                        value={versionCount}
                        disabled={!!ownerId}
                        onChange={(e) => {
                            const next = normalizeVersionCount(Number(e.target.value));
                            setVersionCount(next);
                            updateTest({ ...test, versionCount: next });
                        }}
                    >
                        {[1, 2, 3, 4].map((count) => (
                            <option key={count} value={count}>
                                {count === 1 ? t('tests.versioning_off') : t('tests.versioning_option', { count })}
                            </option>
                        ))}
                    </select>
                    <p className="text-muted text-xs" style={{ margin: '6px 0 0', lineHeight: 1.5 }}>
                        {t('tests.versioning_count_help')}
                    </p>
                </div>

                {/* Availability window — per class: each class keeps its own times */}
                {selectedClass && (
                    <fieldset
                        style={{
                            border: '1px solid var(--border)',
                            borderRadius: 8,
                            padding: '10px 14px 14px',
                            margin: 0,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 12,
                            minWidth: 0,
                        }}
                    >
                        <legend style={{ fontSize: '0.85rem', fontWeight: 600, padding: '0 4px' }}>
                            {t('tests.assignment_window_legend', { name: selectedClass.name })}
                        </legend>
                        {/* Availability window: start */}
                        <div className="form-group" style={{ marginBottom: 0 }}>
                            <label htmlFor="ta-opens-at">
                                {t('essay_assignment.opens_at_label')}{' '}
                                <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>
                                    ({t('essay_assignment.opens_at_help')})
                                </span>
                            </label>
                            <input
                                id="ta-opens-at"
                                type="datetime-local"
                                value={opensAt}
                                onChange={(e) => handleWindowChange({ opensAt: e.target.value })}
                                style={{ width: '100%' }}
                                aria-invalid={windowInvalid || undefined}
                                aria-describedby={windowInvalid ? 'ta-window-error' : undefined}
                            />
                            {windowInvalid && (
                                <div
                                    id="ta-window-error"
                                    role="alert"
                                    className="text-xs"
                                    style={{ color: 'var(--red-text)', marginTop: 4 }}
                                >
                                    {t('essay_assignment.window_invalid')}
                                </div>
                            )}
                        </div>

                        {/* Expiry */}
                        <div className="form-group" style={{ marginBottom: 0 }}>
                            <label htmlFor="ta-expires-at">
                                {t('tests.assignment_deadline_label')}{' '}
                                <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>
                                    ({t('essay_assignment.deadline_help')})
                                </span>
                            </label>
                            <input
                                id="ta-expires-at"
                                type="datetime-local"
                                value={expiresAt}
                                onChange={(e) => handleWindowChange({ expiresAt: e.target.value })}
                                style={{ width: '100%' }}
                            />
                        </div>
                    </fieldset>
                )}

                {/* DB integration toggle */}
                {linkedToClass && dbStatus.isConnected && (
                    <div
                        style={{
                            background: 'color-mix(in srgb, var(--accent) 8%, transparent)',
                            border: '1px solid color-mix(in srgb, var(--accent) 30%, transparent)',
                            borderRadius: 8,
                            padding: '10px 14px',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 8,
                        }}
                    >
                        <label
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 8,
                                cursor: 'pointer',
                                fontSize: '0.875rem',
                                fontWeight: 600,
                            }}
                        >
                            <input
                                type="checkbox"
                                checked={embedDb}
                                onChange={(e) => setEmbedDb(e.target.checked)}
                                style={{ accentColor: 'var(--accent)' }}
                            />
                            <Database size={13} style={{ color: 'var(--accent-text)' }} />
                            {t('essay_assignment.db_embed_label')}
                        </label>
                        {embedDb && (
                            <>
                                <p
                                    style={{
                                        margin: 0,
                                        fontSize: '0.8rem',
                                        color: 'var(--text-muted)',
                                        lineHeight: 1.5,
                                    }}
                                >
                                    {t('tests.assignment_db_embed_help')}
                                </p>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                    <button
                                        className="btn btn-secondary btn-sm"
                                        onClick={handleSaveAllToDb}
                                        disabled={
                                            saving ||
                                            !keysReconciled ||
                                            windowInvalid ||
                                            classSavedCount >= classStudents.length
                                        }
                                    >
                                        {classSavedCount >= classStudents.length && classStudents.length > 0 ? (
                                            <>
                                                <Check size={13} /> {t('essay_assignment.saved_to_db')}
                                            </>
                                        ) : saving ? (
                                            t('essay_assignment.saving')
                                        ) : (
                                            <>
                                                <Database size={13} /> {t('tests.assignment_save_all_to_db')}
                                            </>
                                        )}
                                    </button>
                                    {classStudents.length > 0 && (
                                        <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                                            {t('tests.assignment_saved_count', {
                                                saved: classSavedCount,
                                                total: classStudents.length,
                                            })}
                                        </span>
                                    )}
                                    {saveErrorCount > 0 && (
                                        <span
                                            style={{
                                                display: 'flex',
                                                alignItems: 'center',
                                                gap: 4,
                                                color: 'var(--red-text)',
                                                fontSize: '0.8rem',
                                            }}
                                        >
                                            <AlertCircle size={12} />
                                            {t('tests.assignment_save_partial_error', { count: saveErrorCount })}
                                        </span>
                                    )}
                                </div>
                            </>
                        )}
                    </div>
                )}

                {/* Student links — only once the test belongs to this class */}
                {linkedToClass && (
                    <div className="form-group" style={{ marginBottom: 0 }}>
                        <div
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                flexWrap: 'wrap',
                                gap: 6,
                                marginBottom: 6,
                            }}
                        >
                            <label style={{ marginBottom: 0 }}>{t('tests.assignment_links_label')}</label>
                            <div style={{ display: 'flex', gap: 6 }}>
                                {classStudents.length > 0 && (
                                    <button
                                        className="btn btn-secondary btn-sm"
                                        onClick={() => setShowSlips(true)}
                                        disabled={
                                            windowInvalid ||
                                            (embedDb && (saving || classSavedCount < classStudents.length))
                                        }
                                        title={
                                            embedDb && (saving || classSavedCount < classStudents.length)
                                                ? t('tests.assignment_print_slips_wait')
                                                : undefined
                                        }
                                    >
                                        <Printer size={14} /> {t('tests.assignment_print_slips')}
                                    </button>
                                )}
                                {classStudents.length > 1 && (
                                    <button
                                        className="btn btn-secondary btn-sm"
                                        onClick={handleCopyAll}
                                        disabled={
                                            windowInvalid || (linkNeedsRow && classSavedCount < classStudents.length)
                                        }
                                    >
                                        {copiedAll ? <Check size={14} /> : <Copy size={14} />}
                                        {copiedAll
                                            ? t('essay_assignment.copied')
                                            : t('tests.copy_all_links', { count: classStudents.length })}
                                    </button>
                                )}
                            </div>
                        </div>
                        {classStudents.length === 0 ? (
                            <p className="text-muted text-sm">{t('comparativeGrading.no_classes')}</p>
                        ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                {classStudents.map((s) => (
                                    <div
                                        key={s.id}
                                        style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}
                                    >
                                        <span style={{ flexShrink: 0, minWidth: 100, fontSize: '0.85rem' }}>
                                            {s.name}
                                            {(() => {
                                                const version = versionForStudent(s.id, versionCount);
                                                return version ? (
                                                    <span
                                                        className="badge"
                                                        style={{ marginLeft: 6 }}
                                                        title={t('tests.versioning_badge', { version })}
                                                    >
                                                        {version}
                                                    </span>
                                                ) : null;
                                            })()}
                                        </span>
                                        <input
                                            readOnly
                                            value={buildUrl(s.id)}
                                            aria-label={t('tests.assignment_link_for', { name: s.name })}
                                            style={{
                                                flex: 1,
                                                minWidth: 0,
                                                fontFamily: 'monospace',
                                                fontSize: '0.75rem',
                                                color: 'var(--text-muted)',
                                            }}
                                        />
                                        <button
                                            className="btn btn-secondary btn-sm"
                                            style={{ flexShrink: 0 }}
                                            onClick={() => handleCopyOne(s.id)}
                                            disabled={!linkReady(s.id)}
                                            title={linkReady(s.id) ? undefined : t('tests.assignment_print_slips_wait')}
                                        >
                                            {copiedStudentId === s.id ? <Check size={14} /> : <Copy size={14} />}
                                            {copiedStudentId === s.id
                                                ? t('essay_assignment.copied')
                                                : t('essay_assignment.copy')}
                                        </button>
                                        {import.meta.env.DEV && (
                                            <a
                                                className="btn btn-ghost btn-icon btn-sm"
                                                style={{ flexShrink: 0 }}
                                                title={t('tests.dev_open_as_student')}
                                                aria-label={t('tests.dev_open_as_student')}
                                                href={buildUrl(s.id)}
                                                target="_blank"
                                                rel="noreferrer"
                                            >
                                                <ExternalLink size={14} />
                                            </a>
                                        )}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                )}
            </div>

            <div
                style={{
                    padding: '14px 20px',
                    borderTop: '1px solid var(--border)',
                    display: 'flex',
                    justifyContent: 'flex-end',
                }}
            >
                <button className="btn btn-secondary btn-sm" onClick={onClose}>
                    {t('common.close')}
                </button>
            </div>
        </Modal>
    );
}
