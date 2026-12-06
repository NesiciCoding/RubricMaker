import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Loader, CheckSquare, Square, ShieldAlert } from 'lucide-react';
import { useToast } from '../../hooks/useToast';
import { useStoreSelector } from '../../context/useStore';
import { logAuditEvent } from '../../services/database/AuditLogger';
import type { Student, Test } from '../../types';
import type { DocxStyleTemplateOverrides } from '../../utils/docxExport';
import {
    answerSpaceFor,
    groupQuestionsBySection,
    paperWordingHints,
    subItemCount,
    type PaperWordingHint,
} from '../../utils/testExamContent';
import type { TestExamExportOptions } from '../../utils/testExamContent';
import { versionLabels, versionedTest } from '../../utils/testVersions';

interface Props {
    test: Test;
    students: Student[];
    fontFamily?: string;
    styleTemplate?: DocxStyleTemplateOverrides;
}

/** Exam booklet / attachment / answer sheet / grading sheet export, in the CITO-style layout. Shared between ExportPage and TestListPage. */
export default function ExamBookletExportPanel({ test, students, fontFamily, styleTemplate }: Props) {
    const { t } = useTranslation();
    const { showToast } = useToast();
    const [attachmentMode, setAttachmentMode] = useState<'inline' | 'separate'>('separate');
    const [scanMarkers, setScanMarkers] = useState(false);
    const [selectedStudentIds, setSelectedStudentIds] = useState<Set<string>>(new Set());
    const [exporting, setExporting] = useState(false);
    const [version, setVersion] = useState('');
    const classes = useStoreSelector((st) => st.classes);

    const hasAttachment = (test.sections ?? []).some((s) => s.content);
    const versions = versionLabels(test.versionCount);
    const exportTest = version ? versionedTest(test, version) : test;
    const versionLabel = version ? t('tests.versioning_badge', { version }) : undefined;

    // Multi-part questions with nothing configured (no pairs, gaps, rows...) collapse to a single
    // answer line at export time. Assignment blockers normally prevent handing such a test out,
    // but export works on drafts too — surface the printed question numbers before the teacher
    // prints a stack of sheets with nowhere to write. Numbered like the sheet itself
    // (ungrouped first, then per section), so the numbers match what the export produces.
    const unconfiguredSubitemNumbers = useMemo(
        () =>
            groupQuestionsBySection(test).flatMap(({ questions }) =>
                questions
                    .filter(
                        ({ question }) =>
                            answerSpaceFor(question).kind === 'subitems' && subItemCount(question) === null
                    )
                    .map(({ number }) => number)
            ),
        [test]
    );

    const wordingHintNumbers = useMemo(() => {
        const byHint: Record<PaperWordingHint, number[]> = { screen_wording: [], error_count_visible: [] };
        for (const { questions } of groupQuestionsBySection(test)) {
            for (const { question, number } of questions) {
                for (const hint of paperWordingHints(question)) byHint[hint].push(number);
            }
        }
        return byHint;
    }, [test]);

    function toggleAll() {
        setSelectedStudentIds((prev) =>
            prev.size === students.length ? new Set() : new Set(students.map((s) => s.id))
        );
    }
    const classGroups = useMemo(
        () =>
            classes
                .map((c) => ({ cls: c, ids: students.filter((st) => st.classId === c.id).map((st) => st.id) }))
                .filter((g) => g.ids.length > 0),
        [classes, students]
    );

    function toggleClass(ids: string[]) {
        setSelectedStudentIds((prev) => {
            const next = new Set(prev);
            const allSelected = ids.every((id) => next.has(id));
            ids.forEach((id) => (allSelected ? next.delete(id) : next.add(id)));
            return next;
        });
    }
    function toggleStudent(id: string) {
        setSelectedStudentIds((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    }

    async function handleExport(format: 'pdf' | 'docx') {
        setExporting(true);
        try {
            const options: TestExamExportOptions = {
                fontFamily,
                styleTemplate,
                attachmentMode: hasAttachment ? attachmentMode : 'inline',
                scanMarkers,
                versionLabel,
                classNames: Object.fromEntries(classes.map((c) => [c.id, c.name])),
            };
            const selectedStudents = students.filter((s) => selectedStudentIds.has(s.id));
            if (format === 'pdf') {
                const { exportExamPdf } = await import('../../utils/testExamExportHtml');
                await exportExamPdf(exportTest, { ...options, students: selectedStudents });
            } else {
                const { exportExamDocx } = await import('../../utils/testExamExportDocx');
                await exportExamDocx(exportTest, { ...options, students: selectedStudents });
            }
            logAuditEvent('export', `export_test_exam_${format}`, 'test', test.id, {
                count: selectedStudents.length,
            });
        } catch (err) {
            console.error('Exam export failed', err);
            showToast(t('toast.export_error'), 'error');
        } finally {
            setExporting(false);
        }
    }

    /**
     * Kept as its own action, deliberately never bundled into handleExport()'s output: the grading
     * key contains every correct answer, so mixing it into the same archive/print run as
     * student-facing materials risks disclosing it if that output is shared or handed out as a unit.
     */
    async function handleExportGradingKey(format: 'pdf' | 'docx') {
        setExporting(true);
        try {
            const options: TestExamExportOptions = {
                fontFamily,
                styleTemplate,
                attachmentMode: hasAttachment ? attachmentMode : 'inline',
                scanMarkers,
                versionLabel,
            };
            if (format === 'pdf') {
                const { exportExamGradingKeyPdf } = await import('../../utils/testExamExportHtml');
                await exportExamGradingKeyPdf(exportTest, options);
            } else {
                const { exportExamGradingKeyDocx } = await import('../../utils/testExamExportDocx');
                await exportExamGradingKeyDocx(exportTest, options);
            }
            logAuditEvent('export', `export_test_exam_grading_key_${format}`, 'test', test.id, {});
        } catch (err) {
            console.error('Exam export failed', err);
            showToast(t('toast.export_error'), 'error');
        } finally {
            setExporting(false);
        }
    }

    return (
        <div>
            <p className="text-muted text-sm" style={{ marginBottom: 14 }}>
                {t('tests.export.exam.description')}
            </p>

            {versions.length > 0 && (
                <div className="form-group" style={{ marginBottom: 12 }}>
                    <label htmlFor="exam-booklet-version">{t('tests.versioning_export_label')}</label>
                    <select id="exam-booklet-version" value={version} onChange={(e) => setVersion(e.target.value)}>
                        <option value="">{t('tests.versioning_off')}</option>
                        {versions.map((label) => (
                            <option key={label} value={label}>
                                {t('tests.versioning_badge', { version: label })}
                            </option>
                        ))}
                    </select>
                    <p className="text-muted text-xs" style={{ margin: '6px 0 0', lineHeight: 1.5 }}>
                        {t('tests.versioning_export_help')}
                    </p>
                </div>
            )}

            {hasAttachment && (
                <div className="form-group" style={{ marginBottom: 12 }}>
                    <label htmlFor="exam-booklet-attachment-mode">{t('tests.export.exam.attachment_mode_label')}</label>
                    <select
                        id="exam-booklet-attachment-mode"
                        value={attachmentMode}
                        onChange={(e) => setAttachmentMode(e.target.value as 'inline' | 'separate')}
                    >
                        <option value="separate">{t('tests.export.exam.attachment_separate')}</option>
                        <option value="inline">{t('tests.export.exam.attachment_inline')}</option>
                    </select>
                </div>
            )}

            <label
                style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14, cursor: 'pointer' }}
                title={t('tests.export.exam.scan_markers_hint')}
            >
                <input type="checkbox" checked={scanMarkers} onChange={(e) => setScanMarkers(e.target.checked)} />
                {t('tests.export.exam.scan_markers_label')}
            </label>
            {scanMarkers && (
                <p className="text-muted text-sm" role="note" style={{ margin: '-8px 0 14px 24px' }}>
                    {t('tests.export.exam.scan_markers_pdf_only')}
                </p>
            )}
            {unconfiguredSubitemNumbers.length > 0 && (
                <p role="note" style={{ margin: '0 0 14px', fontSize: '0.85rem', color: 'var(--yellow-text)' }}>
                    {t('tests.export.exam.unconfigured_subitems', {
                        numbers: unconfiguredSubitemNumbers.join(', '),
                    })}
                </p>
            )}
            {wordingHintNumbers.screen_wording.length > 0 && (
                <p role="note" style={{ margin: '0 0 14px', fontSize: '0.85rem', color: 'var(--yellow-text)' }}>
                    {t('tests.export.exam.paper_hint_screen_wording', {
                        numbers: wordingHintNumbers.screen_wording.join(', '),
                    })}
                </p>
            )}
            {wordingHintNumbers.error_count_visible.length > 0 && (
                <p role="note" style={{ margin: '0 0 14px', fontSize: '0.85rem', color: 'var(--yellow-text)' }}>
                    {t('tests.export.exam.paper_hint_error_count', {
                        numbers: wordingHintNumbers.error_count_visible.join(', '),
                    })}
                </p>
            )}

            {students.length > 0 && (
                <div style={{ marginBottom: 14 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={toggleAll}>
                            {selectedStudentIds.size === students.length ? (
                                <CheckSquare size={15} />
                            ) : (
                                <Square size={15} />
                            )}
                            {selectedStudentIds.size === students.length
                                ? t('tests.export.exam.deselect_all')
                                : t('tests.export.exam.select_all')}
                        </button>
                        <span className="text-muted text-sm">
                            {t('tests.export.exam.selected_count', {
                                count: selectedStudentIds.size,
                                total: students.length,
                            })}
                        </span>
                    </div>
                    {classGroups.length > 1 && (
                        <div
                            role="group"
                            aria-label={t('tests.export.exam.select_by_class')}
                            style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}
                        >
                            {classGroups.map(({ cls, ids }) => {
                                const selectedCount = ids.filter((id) => selectedStudentIds.has(id)).length;
                                const all = selectedCount === ids.length;
                                return (
                                    <button
                                        key={cls.id}
                                        type="button"
                                        className="btn btn-sm"
                                        aria-pressed={all}
                                        onClick={() => toggleClass(ids)}
                                        style={{
                                            borderRadius: 999,
                                            border: `1px ${selectedCount > 0 && !all ? 'dashed' : 'solid'} ${selectedCount > 0 ? 'var(--accent)' : 'var(--border)'}`,
                                            background: all ? 'var(--accent)' : 'transparent',
                                            color: all ? 'var(--accent-fg)' : 'var(--text)',
                                        }}
                                    >
                                        {cls.name} ({selectedCount}/{ids.length})
                                    </button>
                                );
                            })}
                        </div>
                    )}
                    <div
                        style={{
                            maxHeight: 160,
                            overflowY: 'auto',
                            border: '1px solid var(--border)',
                            borderRadius: 6,
                            padding: 8,
                        }}
                    >
                        {students.map((s) => (
                            <label
                                key={s.id}
                                style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '3px 0' }}
                            >
                                <input
                                    type="checkbox"
                                    checked={selectedStudentIds.has(s.id)}
                                    onChange={() => toggleStudent(s.id)}
                                />
                                {s.name}
                            </label>
                        ))}
                    </div>
                </div>
            )}

            <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn btn-secondary btn-sm" disabled={exporting} onClick={() => handleExport('pdf')}>
                    {exporting ? <Loader size={13} className="spin" /> : <Download size={13} />}
                    {t('tests.export.exam.export_pdf')}
                </button>
                <button className="btn btn-secondary btn-sm" disabled={exporting} onClick={() => handleExport('docx')}>
                    {exporting ? <Loader size={13} className="spin" /> : <Download size={13} />}
                    {t('tests.export.exam.export_docx')}
                </button>
            </div>

            <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px dashed var(--border)' }}>
                <div
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        marginBottom: 8,
                        color: 'var(--yellow-text)',
                        fontSize: '0.85rem',
                    }}
                >
                    <ShieldAlert size={15} />
                    {t('tests.export.exam.grading_key_warning')}
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                    <button
                        className="btn btn-ghost btn-sm"
                        disabled={exporting}
                        onClick={() => handleExportGradingKey('pdf')}
                    >
                        {exporting ? <Loader size={13} className="spin" /> : <Download size={13} />}
                        {t('tests.export.exam.export_grading_key_pdf')}
                    </button>
                    <button
                        className="btn btn-ghost btn-sm"
                        disabled={exporting}
                        onClick={() => handleExportGradingKey('docx')}
                    >
                        {exporting ? <Loader size={13} className="spin" /> : <Download size={13} />}
                        {t('tests.export.exam.export_grading_key_docx')}
                    </button>
                </div>
            </div>
        </div>
    );
}
