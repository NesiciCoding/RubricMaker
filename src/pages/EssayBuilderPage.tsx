import React, { useMemo, useState, useCallback } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import PageTour from '../components/Tour/PageTour';
import { getEssayBuilderTourSteps } from '../data/TutorialSteps';
import { ArrowLeft, Save, UserPlus, Upload, Radio, Copy, Check, X, FileText, ExternalLink } from 'lucide-react';
import { nanoid } from '../utils/nanoid';
import Topbar from '../components/Layout/Topbar';
import Modal from '../components/ui/Modal';
import { useAuthoring, useClasses, useEssays, useStudents } from '../context/AppContext';
import { useToast } from '../hooks/useToast';
import { useOnlineEssaySubmissions } from '../hooks/useOnlineEssaySubmissions';
import EssayAssignmentModal from '../components/Essay/EssayAssignmentModal';
import EssaySlipSheet from '../components/Essay/EssaySlipSheet';
import { encodeEssayAssignment } from '../utils/shareCode';
import { decodeEssaySubmission } from '../utils/shareCode';
import type { EssayAssignment } from '../types';
import { fromLocalDatetimeInput, toLocalDatetimeInput } from '../utils/dateInput';
import { validateEssayConfig } from '../utils/essayUtils';
import { isAssignmentWindowInvalid } from '../utils/assignmentWindow';
import { useUnsavedChangesGuard } from '../hooks/useUnsavedChangesGuard';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/EmptyState';

function FieldError({ id, messageKey }: { id: string; messageKey?: string }) {
    const { t } = useTranslation();
    if (!messageKey) return null;
    return (
        <div id={id} role="alert" className="text-xs" style={{ color: 'var(--red-text)', marginTop: 4 }}>
            {t(messageKey)}
        </div>
    );
}

export default function EssayBuilderPage() {
    const { teacherKey: teacherKeyParam } = useParams<{ teacherKey?: string }>();
    const navigate = useNavigate();
    const { t } = useTranslation();
    const { showToast } = useToast();
    const { students } = useStudents();
    const { classes } = useClasses();

    const { rubrics } = useAuthoring();
    const { essayAssignments, essaySubmissions, addEssayAssignments, updateEssayGroup, addEssaySubmission } =
        useEssays();
    // Online hand-ins (essay_submissions via submit-essay) are NOT part of the
    // hydrated `essaySubmissions` (which tracks only offline pasted-code imports),
    // so the roster badge would stay Pending for a portal submission without this.
    const onlineEssaySubmissions = useOnlineEssaySubmissions();

    // The canonical group is every row saved under this exact teacherKey (the bulk
    // "Assign to Students" fan-out). `existing` is looked up directly rather than via
    // `rows[0]` so it stays stable once `rows` is broadened below.
    const existing = useMemo(
        () => (teacherKeyParam ? essayAssignments.find((a) => a.teacherKey === teacherKeyParam) : undefined),
        [essayAssignments, teacherKeyParam]
    );
    // Also surface students assigned individually from a grading page (GradeStudent's
    // "Assign Essay" modal), so this page stays the one place a teacher can see
    // everyone assigned this essay however it was set up. Matched via sourceTeacherKey
    // (stamped back to this group at creation time) rather than rubricId alone — a
    // rubric can be reused across unrelated essays, so rubricId alone would risk
    // merging in a completely different essay's roster.
    const rows = useMemo(() => {
        if (!teacherKeyParam) return [];
        return essayAssignments.filter(
            (a) => a.teacherKey === teacherKeyParam || a.sourceTeacherKey === teacherKeyParam
        );
    }, [essayAssignments, teacherKeyParam]);
    const notFound = !!teacherKeyParam && !existing;

    const [title, setTitle] = useState(existing?.title ?? '');
    const [prompt, setPrompt] = useState(existing?.prompt ?? '');
    const [rubricId, setRubricId] = useState(existing?.rubricId ?? '');
    const [minWords, setMinWords] = useState(existing?.minWords ? String(existing.minWords) : '');
    const [maxWords, setMaxWords] = useState(existing?.maxWords ? String(existing.maxWords) : '');
    const [timeLimitMinutes, setTimeLimitMinutes] = useState(
        existing?.timeLimitMinutes ? String(existing.timeLimitMinutes) : ''
    );
    const [requireSEB, setRequireSEB] = useState(existing?.requireSEB ?? false);
    const [readOnlyAfterSubmit, setReadOnlyAfterSubmit] = useState(existing?.readOnlyAfterSubmit ?? true);
    const [expiresAt, setExpiresAt] = useState(existing?.expiresAt ? toLocalDatetimeInput(existing.expiresAt) : '');
    const [opensAt, setOpensAt] = useState(existing?.opensAt ? toLocalDatetimeInput(existing.opensAt) : '');
    // BCP-47 base code; '' means the default (English). Written through on save (#956).
    const [contentLanguage, setContentLanguage] = useState<string>(existing?.contentLanguage ?? '');

    const teacherKeyRef = useMemo(() => teacherKeyParam ?? nanoid(), [teacherKeyParam]);

    // A new essay only persists once students are assigned, so leaving with typed edits loses them.
    const formSnapshot = JSON.stringify([
        title,
        prompt,
        rubricId,
        minWords,
        maxWords,
        timeLimitMinutes,
        requireSEB,
        readOnlyAfterSubmit,
        expiresAt,
        opensAt,
        contentLanguage,
    ]);
    const [savedSnapshot, setSavedSnapshot] = useState(formSnapshot);
    const { dialogProps: unsavedDialogProps, allowNavigation } = useUnsavedChangesGuard(formSnapshot !== savedSnapshot);
    const [showTitleError, setShowTitleError] = useState(false);
    const configErrors = validateEssayConfig({ title, minWords, maxWords, timeLimitMinutes });
    const windowInvalid = isAssignmentWindowInvalid(
        fromLocalDatetimeInput(opensAt, existing?.opensAt),
        fromLocalDatetimeInput(expiresAt, existing?.expiresAt)
    );
    const configInvalid = Object.keys(configErrors).length > 0 || windowInvalid;

    const [pickClassOpen, setPickClassOpen] = useState(false);
    const [assignTargets, setAssignTargets] = useState<{ id: string; name: string }[] | null>(null);
    const [slipSheetData, setSlipSheetData] = useState<{
        assignment: EssayAssignment;
        students: { id: string; name: string }[];
    } | null>(null);
    const [importOpen, setImportOpen] = useState(false);
    const [importCode, setImportCode] = useState('');
    const [importError, setImportError] = useState('');
    const [copiedStudentId, setCopiedStudentId] = useState<string | null>(null);
    const [tourRun, setTourRun] = useState(false);
    const essayTourSteps = useMemo(() => getEssayBuilderTourSteps(t), [t]);

    function buildPatch(): Partial<EssayAssignment> {
        return {
            title: title.trim(),
            prompt: prompt.trim() || undefined,
            rubricId,
            minWords: minWords ? parseInt(minWords, 10) : undefined,
            maxWords: maxWords ? parseInt(maxWords, 10) : undefined,
            timeLimitMinutes: timeLimitMinutes ? parseInt(timeLimitMinutes, 10) : undefined,
            requireSEB,
            readOnlyAfterSubmit,
            expiresAt: fromLocalDatetimeInput(expiresAt, existing?.expiresAt),
            opensAt: fromLocalDatetimeInput(opensAt, existing?.opensAt),
            contentLanguage: contentLanguage || undefined,
        };
    }

    const handleSave = useCallback(() => {
        /* v8 ignore next -- provably dead: the save button only renders when `existing` exists, which requires teacherKeyParam */
        if (!teacherKeyParam) return;
        setShowTitleError(true);
        if (configInvalid) return;
        updateEssayGroup(teacherKeyParam, buildPatch());
        setSavedSnapshot(formSnapshot);
        showToast(t('essays.save'), 'success');
        // buildPatch/updateEssayGroup/showToast are intentionally excluded (stable
        // context refs / intentionally recreated); `t` IS included so the save-toast
        // text follows a locale change.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
        teacherKeyParam,
        title,
        prompt,
        rubricId,
        minWords,
        maxWords,
        timeLimitMinutes,
        requireSEB,
        readOnlyAfterSubmit,
        expiresAt,
        opensAt,
        contentLanguage,
        configInvalid,
        formSnapshot,
        t,
    ]);

    const handlePickClass = useCallback(
        (classId: string) => {
            const classStudents = students
                .filter((s) => s.classId === classId)
                .map((s) => ({ id: s.id, name: s.name }));
            setAssignTargets(classStudents);
            setPickClassOpen(false);
        },
        [students]
    );

    const handleAssignToStudents = useCallback(
        (assignment: EssayAssignment, classStudents: { id: string; name: string }[]) => {
            if (teacherKeyParam) {
                updateEssayGroup(teacherKeyParam, buildPatch());
                setSavedSnapshot(formSnapshot);
            }

            const alreadyAssigned = new Set(rows.map((r) => r.studentId));
            const newRows = classStudents
                .filter((s) => !alreadyAssigned.has(s.id))
                .map((s) => ({ ...assignment, studentId: s.id }));

            if (newRows.length === 0) {
                showToast(t('essays.no_new_students'), 'info');
                setAssignTargets(null);
                return;
            }

            addEssayAssignments(newRows);
            showToast(t('essays.assign_success'), 'success');
            setAssignTargets(null);

            if (!teacherKeyParam) {
                allowNavigation();
                navigate(`/essays/${teacherKeyRef}`, { replace: true });
            }
        },
        [teacherKeyParam, rows, addEssayAssignments, navigate, teacherKeyRef, formSnapshot, allowNavigation] // eslint-disable-line react-hooks/exhaustive-deps
    );

    const buildEssayLink = useCallback(
        (teacherKey: string, studentId: string) => {
            // A student can appear in `rows` twice (once under the canonical teacherKey,
            // once individually), so look up by the exact (teacherKey, studentId) pair —
            // not studentId alone — or the wrong row's config/credentials get re-encoded.
            // The exact (teacherKey, studentId) pair is always present in `rows` for rendered rows.
            /* v8 ignore next -- provably dead: callers pass a pair from a rendered row */
            const row = rows.find((r) => r.teacherKey === teacherKey && r.studentId === studentId) ?? existing;
            /* v8 ignore next -- provably dead: `row` is always the rendered row */
            if (!row) return null;
            const code = encodeEssayAssignment({ ...row, studentId });
            return `${window.location.origin}${window.location.pathname}#/essay/${code}`;
        },
        [rows, existing]
    );

    const handleCopyLink = useCallback(
        (teacherKey: string, studentId: string) => {
            const url = buildEssayLink(teacherKey, studentId);
            /* v8 ignore next -- provably dead: buildEssayLink never returns null for rendered rows */
            if (!url) return;
            navigator.clipboard.writeText(url).then(() => {
                setCopiedStudentId(`${teacherKey}_${studentId}`);
                setTimeout(() => setCopiedStudentId(null), 2500);
            });
        },
        [buildEssayLink]
    );

    const handleImportSubmission = useCallback(() => {
        const result = decodeEssaySubmission(importCode.trim());
        if (!result) {
            setImportError(t('essays.import_error'));
            return;
        }
        if (result.teacherKey !== teacherKeyParam) {
            setImportError(t('essays.import_wrong_essay'));
            return;
        }
        addEssaySubmission(result);
        showToast(t('essays.import_success'), 'success');
        setImportOpen(false);
        setImportCode('');
        setImportError('');
    }, [importCode, teacherKeyParam, addEssaySubmission, t, showToast]);

    if (notFound) {
        return (
            <>
                <Topbar title={t('essays.builder_title_edit')} />
                <div className="page-content fade-in">
                    <EmptyState icon={FileText} title={t('essays.not_found')}>
                        <button className="btn btn-secondary" onClick={() => navigate('/essays')}>
                            <ArrowLeft size={16} /> {t('common.back')}
                        </button>
                    </EmptyState>
                </div>
            </>
        );
    }

    const selectedRubric = rubrics.find((r) => r.id === rubricId);

    return (
        <>
            <PageTour
                steps={essayTourSteps}
                run={tourRun}
                onFinish={() => setTourRun(false)}
                onStartRequest={() => setTourRun(true)}
            />
            <Topbar
                title={existing ? t('essays.builder_title_edit') : t('essays.builder_title_new')}
                actions={
                    <div style={{ display: 'flex', gap: 8 }}>
                        <button className="btn btn-ghost btn-sm" onClick={() => setTourRun(true)}>
                            {t('tutorial.eb_tour_button')}
                        </button>
                        <button className="btn btn-secondary btn-sm" onClick={() => navigate('/essays')}>
                            <ArrowLeft size={15} /> {t('common.back')}
                        </button>
                        {existing && (
                            <button className="btn btn-primary btn-sm" onClick={handleSave}>
                                <Save size={15} /> {t('essays.save')}
                            </button>
                        )}
                    </div>
                }
            />
            <div
                className="page-content fade-in"
                style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 760 }}
            >
                {/* 1. Prompt editor */}
                <div className="card" data-tour="eb-prompt">
                    <h2 className="card-heading" style={{ marginTop: 0 }}>
                        {t('essays.prompt_editor_label')}
                    </h2>
                    <div className="form-group">
                        <label className="form-label" htmlFor="eb-title">
                            {t('essays.title_label')}
                        </label>
                        <input
                            id="eb-title"
                            type="text"
                            className="form-input"
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                            placeholder={t('essays.title_label')}
                            aria-invalid={(showTitleError && !!configErrors.title) || undefined}
                            aria-describedby={showTitleError && configErrors.title ? 'eb-title-error' : undefined}
                        />
                        <FieldError id="eb-title-error" messageKey={showTitleError ? configErrors.title : undefined} />
                    </div>
                    <div className="form-group">
                        <label className="form-label" htmlFor="eb-prompt-body">
                            {t('essay_assignment.prompt_label')}
                        </label>
                        <textarea
                            id="eb-prompt-body"
                            className="form-input"
                            rows={6}
                            value={prompt}
                            onChange={(e) => setPrompt(e.target.value)}
                            style={{ resize: 'vertical', fontFamily: 'inherit' }}
                        />
                    </div>
                    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                        <div className="form-group" style={{ flex: '1 1 140px' }}>
                            <label className="form-label" htmlFor="eb-min-words">
                                {t('essay_assignment.min_words_label')}
                            </label>
                            <input
                                id="eb-min-words"
                                type="number"
                                min={1}
                                step={1}
                                className="form-input"
                                value={minWords}
                                onChange={(e) => setMinWords(e.target.value)}
                                aria-invalid={!!configErrors.minWords || undefined}
                                aria-describedby={configErrors.minWords ? 'eb-min-words-error' : undefined}
                            />
                            <FieldError id="eb-min-words-error" messageKey={configErrors.minWords} />
                        </div>
                        <div className="form-group" style={{ flex: '1 1 140px' }}>
                            <label className="form-label" htmlFor="eb-max-words">
                                {t('essay_assignment.max_words_label')}
                            </label>
                            <input
                                id="eb-max-words"
                                type="number"
                                min={1}
                                step={1}
                                className="form-input"
                                value={maxWords}
                                onChange={(e) => setMaxWords(e.target.value)}
                                aria-invalid={!!configErrors.maxWords || undefined}
                                aria-describedby={configErrors.maxWords ? 'eb-max-words-error' : undefined}
                            />
                            <FieldError id="eb-max-words-error" messageKey={configErrors.maxWords} />
                        </div>
                        <div className="form-group" style={{ flex: '1 1 140px' }}>
                            <label className="form-label" htmlFor="eb-time-limit">
                                {t('essay_assignment.time_limit_label')}
                            </label>
                            <input
                                id="eb-time-limit"
                                type="number"
                                min={1}
                                step={1}
                                className="form-input"
                                value={timeLimitMinutes}
                                onChange={(e) => setTimeLimitMinutes(e.target.value)}
                                aria-invalid={!!configErrors.timeLimitMinutes || undefined}
                                aria-describedby={configErrors.timeLimitMinutes ? 'eb-time-limit-error' : undefined}
                            />
                            <FieldError id="eb-time-limit-error" messageKey={configErrors.timeLimitMinutes} />
                        </div>
                    </div>
                    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                        <div className="form-group" style={{ flex: '1 1 200px' }}>
                            <label className="form-label" htmlFor="eb-opens-at">
                                {t('essay_assignment.opens_at_label')}
                            </label>
                            <input
                                id="eb-opens-at"
                                type="datetime-local"
                                className="form-input"
                                value={opensAt}
                                onChange={(e) => setOpensAt(e.target.value)}
                                aria-invalid={windowInvalid || undefined}
                                aria-describedby={windowInvalid ? 'eb-window-error' : undefined}
                            />
                            <FieldError
                                id="eb-window-error"
                                messageKey={windowInvalid ? 'essay_assignment.window_invalid' : undefined}
                            />
                        </div>
                        <div className="form-group" style={{ flex: '1 1 200px' }}>
                            <label className="form-label" htmlFor="eb-deadline">
                                {t('essay_assignment.deadline_label')}
                            </label>
                            <input
                                id="eb-deadline"
                                type="datetime-local"
                                className="form-input"
                                value={expiresAt}
                                onChange={(e) => setExpiresAt(e.target.value)}
                            />
                        </div>
                        <div className="form-group" style={{ flex: '1 1 200px' }}>
                            <label className="form-label" htmlFor="eb-content-language">
                                {t('essay_assignment.content_language_label')}
                            </label>
                            <select
                                id="eb-content-language"
                                className="form-input"
                                value={contentLanguage}
                                onChange={(e) => setContentLanguage(e.target.value)}
                            >
                                <option value="">{t('essay_assignment.content_language_default')}</option>
                                <option value="en">{t('settings.language_en')}</option>
                                <option value="nl">{t('settings.language_nl')}</option>
                                <option value="fr">{t('settings.language_fr')}</option>
                                <option value="de">{t('settings.language_de')}</option>
                                <option value="es">{t('settings.language_es')}</option>
                            </select>
                            <p className="text-muted text-xs" style={{ marginTop: 4, marginBottom: 0 }}>
                                {t('essay_assignment.content_language_help')}
                            </p>
                        </div>
                    </div>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
                        <input type="checkbox" checked={requireSEB} onChange={(e) => setRequireSEB(e.target.checked)} />
                        {t('essay_assignment.require_seb_label')}
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
                        <input
                            type="checkbox"
                            checked={readOnlyAfterSubmit}
                            onChange={(e) => setReadOnlyAfterSubmit(e.target.checked)}
                        />
                        {t('essay_assignment.lock_after_submit_label')}
                    </label>
                </div>

                {/* 2. Rubric connector */}
                <div className="card" data-tour="eb-rubric">
                    <h2 className="card-heading" style={{ marginTop: 0 }}>
                        {t('essays.rubric_connector_label')}
                    </h2>
                    <select
                        className="form-input"
                        aria-label={t('essays.rubric_connector_label')}
                        value={rubricId}
                        onChange={(e) => setRubricId(e.target.value)}
                    >
                        <option value="">{t('essays.rubric_connector_placeholder')}</option>
                        {rubrics.map((r) => (
                            <option key={r.id} value={r.id}>
                                {r.name}
                            </option>
                        ))}
                    </select>
                </div>

                {/* 3. Assign to students */}
                <div className="card" data-tour="eb-assign">
                    <h2 className="card-heading" style={{ marginTop: 0 }}>
                        {t('essays.assigned_students_title')}
                    </h2>
                    {rows.length > 0 && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
                            {rows.map((row) => {
                                const student = students.find((s) => s.id === row.studentId);
                                const submitted =
                                    essaySubmissions.some(
                                        (s) =>
                                            s.teacherKey === row.teacherKey && s.assignmentStudentId === row.studentId
                                    ) ||
                                    (onlineEssaySubmissions.get(row.teacherKey)?.has(row.studentId) ?? false);
                                // A row can share this rubric without belonging to this page's
                                // bulk group — e.g. assigned individually from GradeStudent.
                                const isIndividual = row.teacherKey !== teacherKeyParam;
                                return (
                                    <div
                                        key={`${row.teacherKey}_${row.studentId}`}
                                        style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'space-between',
                                            gap: 8,
                                            padding: '6px 10px',
                                            borderRadius: 8,
                                            background: 'var(--bg-elevated)',
                                        }}
                                    >
                                        <span>{student?.name ?? row.studentId}</span>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                            {isIndividual && (
                                                <span
                                                    className="badge badge-blue"
                                                    title={t('essays.individual_assignment_hint')}
                                                >
                                                    {t('essays.individual_assignment_badge')}
                                                </span>
                                            )}
                                            <span className={`badge ${submitted ? 'badge-green' : 'badge-yellow'}`}>
                                                {submitted
                                                    ? t('essays.submission_status_submitted')
                                                    : t('essays.submission_status_pending')}
                                            </span>
                                            {row.rubricId && (
                                                <Link
                                                    to={`/rubrics/${row.rubricId}/grade/${row.studentId}`}
                                                    className="btn btn-secondary btn-sm"
                                                    title={t('essays.action_grade_with_rubric')}
                                                >
                                                    <FileText size={14} />
                                                    {t('essays.action_grade_with_rubric')}
                                                </Link>
                                            )}
                                            <button
                                                className="btn btn-ghost btn-icon btn-sm"
                                                title={t('essays.copy_link')}
                                                aria-label={t('essays.copy_link')}
                                                onClick={() => handleCopyLink(row.teacherKey, row.studentId)}
                                            >
                                                {copiedStudentId === `${row.teacherKey}_${row.studentId}` ? (
                                                    <Check size={14} />
                                                ) : (
                                                    <Copy size={14} />
                                                )}
                                            </button>
                                            {import.meta.env.DEV && (
                                                <a
                                                    className="btn btn-ghost btn-icon btn-sm"
                                                    title={t('essays.dev_open_as_student')}
                                                    aria-label={t('essays.dev_open_as_student')}
                                                    href={buildEssayLink(row.teacherKey, row.studentId)!}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                >
                                                    <ExternalLink size={14} />
                                                </a>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                    <button
                        className="btn btn-primary btn-sm"
                        onClick={() => {
                            setShowTitleError(true);
                            if (!configInvalid) setPickClassOpen(true);
                        }}
                        disabled={!rubricId}
                    >
                        <UserPlus size={15} /> {t('essays.assign_to_students')}
                    </button>
                </div>

                {/* 4 & 5. Import submission code + Monitor */}
                <div className="card" data-tour="eb-monitor" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                        className="btn btn-secondary btn-sm"
                        onClick={() => setImportOpen(true)}
                        disabled={!teacherKeyParam}
                    >
                        <Upload size={15} /> {t('essays.import_submission_code')}
                    </button>
                    {/* Live monitor reads the essay_assignments row from Supabase by teacherKey, but
                        assignments from this "whole class" flow never carry DB credentials (see
                        handleAssignToStudents) — one row can only ever belong to one student, so
                        there's nothing for the monitor to find. Only show it when a row could
                        actually exist. */}
                    {teacherKeyParam && existing?.supabaseUrl && (
                        <Link to={`/essays/${teacherKeyParam}/monitor`} className="btn btn-secondary btn-sm">
                            <Radio size={15} /> {t('essays.action_monitor')}
                        </Link>
                    )}
                </div>
            </div>

            {pickClassOpen && (
                <Modal titleId="essay-pick-class-title" onClose={() => setPickClassOpen(false)} maxWidth={420}>
                    <div style={{ padding: 20 }}>
                        <div
                            style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                marginBottom: 12,
                            }}
                        >
                            <h2 id="essay-pick-class-title" style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>
                                {t('essays.pick_class_title')}
                            </h2>
                            <button
                                className="btn btn-ghost btn-icon btn-sm"
                                onClick={() => setPickClassOpen(false)}
                                aria-label={t('common.close')}
                            >
                                <X size={16} />
                            </button>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                            {classes.map((c) => (
                                <button key={c.id} className="btn btn-secondary" onClick={() => handlePickClass(c.id)}>
                                    {c.name}
                                </button>
                            ))}
                        </div>
                    </div>
                </Modal>
            )}

            {assignTargets && assignTargets.length > 0 && (
                <EssayAssignmentModal
                    rubricId={rubricId}
                    rubricName={selectedRubric?.name ?? ''}
                    studentId={assignTargets[0].id}
                    studentName={assignTargets[0].name}
                    assignmentScope={assignTargets.length > 1 ? 'class' : 'student'}
                    classStudents={assignTargets}
                    teacherKey={teacherKeyRef}
                    initialValues={buildPatch()}
                    onClose={() => setAssignTargets(null)}
                    onOpenSlipSheet={(assignment, classStudents) =>
                        setSlipSheetData({ assignment, students: classStudents })
                    }
                    onAssignToStudents={handleAssignToStudents}
                />
            )}

            {slipSheetData && (
                <EssaySlipSheet
                    baseAssignment={slipSheetData.assignment}
                    students={slipSheetData.students}
                    onClose={() => setSlipSheetData(null)}
                />
            )}

            {importOpen && (
                <Modal titleId="essay-import-title" onClose={() => setImportOpen(false)} maxWidth={480}>
                    <div style={{ padding: 20 }}>
                        <div
                            style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                marginBottom: 12,
                            }}
                        >
                            <h2 id="essay-import-title" style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>
                                {t('essays.import_submission_code')}
                            </h2>
                            <button
                                className="btn btn-ghost btn-icon btn-sm"
                                onClick={() => setImportOpen(false)}
                                aria-label={t('common.close')}
                            >
                                <X size={16} />
                            </button>
                        </div>
                        <div className="form-group">
                            <label className="form-label">{t('essays.import_code_label')}</label>
                            <textarea
                                className="form-input"
                                rows={4}
                                value={importCode}
                                onChange={(e) => {
                                    setImportCode(e.target.value);
                                    setImportError('');
                                }}
                                style={{ resize: 'vertical', fontFamily: 'inherit' }}
                            />
                        </div>
                        {importError && <p style={{ color: 'var(--red-text)', fontSize: '0.85rem' }}>{importError}</p>}
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
                            <button className="btn btn-secondary btn-sm" onClick={() => setImportOpen(false)}>
                                {t('common.cancel')}
                            </button>
                            <button
                                className="btn btn-primary btn-sm"
                                onClick={handleImportSubmission}
                                disabled={!importCode.trim()}
                            >
                                {t('essays.import_submission_code')}
                            </button>
                        </div>
                    </div>
                </Modal>
            )}
            <ConfirmDialog {...unsavedDialogProps} />
        </>
    );
}
