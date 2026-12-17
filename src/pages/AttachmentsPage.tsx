import { useState, useRef, useCallback } from 'react';
import PageTour from '../components/Tour/PageTour';
import { usePageTourState } from '../hooks/usePageTourState';
import { Upload, Paperclip, Trash2, Download, Link2, Users, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import Topbar from '../components/Layout/Topbar';
import LibraryTabs from '../components/Library/LibraryTabs';
import { useAuthoring, useClasses, useGrading, useStudents } from '../context/AppContext';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { useConfirm } from '../hooks/useConfirm';
import { fileToDataUrl } from '../utils/fileToDataUrl';
import { formatDate } from '../utils/dateFormat';
import { attachmentMaxBytes, formatFileSize, LOCAL_ATTACHMENT_MAX_BYTES } from '../utils/attachmentLimits';
import { useDbStatus } from '../hooks/useDbStatus';
import { EmptyState } from '../components/ui/EmptyState';
import { useToast } from '../hooks/useToast';
import { downloadAttachmentFile, openAttachmentInNewTab } from '../services/attachmentStore';

export default function AttachmentsPage() {
    const { t } = useTranslation();
    const tour = usePageTourState('attachments');
    const { students } = useStudents();
    const { classes } = useClasses();
    const { attachments, addAttachment, deleteAttachment } = useGrading();

    const { rubrics } = useAuthoring();

    const { confirm, dialogProps } = useConfirm();
    const { showToast } = useToast();
    const [dragOver, setDragOver] = useState(false);
    const [searchParams] = useSearchParams();
    const linkedStudent = students.find((s) => s.id === searchParams.get('student'));
    const [selectedRubricId, setSelectedRubricId] = useState(() => {
        const requested = searchParams.get('rubric');
        return rubrics.some((r) => r.id === requested) ? (requested as string) : '';
    });
    const [selectedClassId, setSelectedClassId] = useState(linkedStudent?.classId ?? '');
    const [selectedStudentId, setSelectedStudentId] = useState(linkedStudent?.id ?? '');
    const fileRef = useRef<HTMLInputElement>(null);
    const dbStatus = useDbStatus();
    const maxBytes = attachmentMaxBytes(dbStatus.isConnected);
    const [rejected, setRejected] = useState<{ names: string[]; maxBytes: number; local: boolean } | null>(null);

    const handleFiles = useCallback(
        (files: FileList | null) => {
            if (!files) return;
            const all = Array.from(files);
            // Rejected up front: an oversized file would appear in the list and then vanish, because
            // the write behind it (or, connected, the bucket's size limit) refuses it.
            const tooLarge = all.filter((f) => f.size > maxBytes).map((f) => f.name);
            setRejected(
                tooLarge.length > 0
                    ? { names: tooLarge, maxBytes, local: maxBytes === LOCAL_ATTACHMENT_MAX_BYTES }
                    : null
            );
            all.filter((f) => f.size <= maxBytes).forEach(async (file) => {
                try {
                    addAttachment({
                        name: file.name,
                        mimeType: file.type,
                        dataUrl: await fileToDataUrl(file),
                        rubricId: selectedRubricId || undefined,
                        studentId: selectedStudentId || undefined,
                        size: file.size,
                    });
                } catch (err) {
                    console.error('Failed to read attachment file', file.name, err);
                }
            });
        },
        [addAttachment, selectedRubricId, selectedStudentId, maxBytes]
    );

    async function openFile(att: (typeof attachments)[0], how: 'download' | 'preview') {
        const opened = await (how === 'download' ? downloadAttachmentFile(att) : openAttachmentInNewTab(att));
        if (!opened) showToast(t('attachments.file_unavailable_offline'), 'error');
    }

    return (
        <>
            <PageTour {...tour.tourProps} />
            <Topbar
                title={t('library.page_title')}
                actions={
                    <button className="btn btn-ghost btn-sm" onClick={tour.start}>
                        {t('tutorial.page_tour_button')}
                    </button>
                }
            />
            <div className="page-content fade-in">
                <LibraryTabs active="attachments" />
                {/* Drop zone */}
                <div
                    data-tour="att-dropzone"
                    className={`drop-zone ${dragOver ? 'drag-over' : ''}`}
                    style={{ marginBottom: 24 }}
                    onClick={() => fileRef.current?.click()}
                    onDragOver={(e) => {
                        e.preventDefault();
                        setDragOver(true);
                    }}
                    onDragLeave={() => setDragOver(false)}
                    onDrop={(e) => {
                        e.preventDefault();
                        setDragOver(false);
                        handleFiles(e.dataTransfer.files);
                    }}
                >
                    <Upload size={28} style={{ margin: '0 auto 10px', display: 'block' }} />
                    <p style={{ fontWeight: 600 }}>{t('attachments.drop_zone_title')}</p>
                    <p className="text-xs text-muted" style={{ marginTop: 6 }}>
                        {t('attachments.drop_zone_subtitle')} ·{' '}
                        {t('attachments.size_limit_hint', { limit: formatFileSize(maxBytes) })}
                    </p>
                    <div
                        style={{
                            marginTop: 14,
                            display: 'flex',
                            gap: 10,
                            justifyContent: 'center',
                            alignItems: 'center',
                        }}
                    >
                        <label className="text-xs text-muted" htmlFor="att-rubric">
                            {t('attachments.link_to_rubric')}
                        </label>
                        <select
                            data-tour="att-rubric"
                            id="att-rubric"
                            value={selectedRubricId}
                            onChange={(e) => {
                                setSelectedRubricId(e.target.value);
                                setSelectedStudentId('');
                            }}
                            style={{ width: 200 }}
                            onClick={(e) => e.stopPropagation()}
                        >
                            <option value="">{t('attachments.no_rubric')}</option>
                            {rubrics.map((r) => (
                                <option key={r.id} value={r.id}>
                                    {r.name}
                                </option>
                            ))}
                        </select>
                    </div>
                    {selectedRubricId && (
                        <div
                            data-tour="att-student"
                            style={{
                                marginTop: 10,
                                display: 'flex',
                                gap: 10,
                                justifyContent: 'center',
                                alignItems: 'center',
                            }}
                        >
                            <label className="text-xs text-muted" htmlFor="att-class">
                                {t('attachments.link_to_student')}
                            </label>
                            <select
                                id="att-class"
                                aria-label={t('attachments.any_class')}
                                value={selectedClassId}
                                onChange={(e) => {
                                    setSelectedClassId(e.target.value);
                                    setSelectedStudentId('');
                                }}
                                style={{ width: 140 }}
                                onClick={(e) => e.stopPropagation()}
                            >
                                <option value="">{t('attachments.any_class')}</option>
                                {classes.map((c) => (
                                    <option key={c.id} value={c.id}>
                                        {c.name}
                                    </option>
                                ))}
                            </select>
                            <select
                                aria-label={t('attachments.link_to_student')}
                                value={selectedStudentId}
                                onChange={(e) => setSelectedStudentId(e.target.value)}
                                style={{ width: 140 }}
                                onClick={(e) => e.stopPropagation()}
                            >
                                <option value="">{t('attachments.no_student')}</option>
                                {students
                                    .filter((s) => !selectedClassId || s.classId === selectedClassId)
                                    .map((s) => (
                                        <option key={s.id} value={s.id}>
                                            {s.name}
                                        </option>
                                    ))}
                            </select>
                        </div>
                    )}
                </div>
                {rejected && (
                    <div
                        role="alert"
                        className="card"
                        style={{ marginBottom: 16, borderColor: 'var(--red)', color: 'var(--text)' }}
                    >
                        {rejected.names.map((name) => (
                            <p key={name} style={{ margin: '2px 0' }}>
                                {t('attachments.too_large', { name, limit: formatFileSize(rejected.maxBytes) })}
                            </p>
                        ))}
                        {rejected.local && (
                            <p className="text-xs text-muted" style={{ margin: '6px 0 0' }}>
                                {t('attachments.too_large_local_hint')}
                            </p>
                        )}
                    </div>
                )}
                <input
                    ref={fileRef}
                    type="file"
                    multiple
                    onChange={(e) => handleFiles(e.target.files)}
                    style={{ display: 'none' }}
                />

                {/* File list */}
                <div data-tour="att-list">
                    {attachments.length === 0 ? (
                        <EmptyState
                            icon={Paperclip}
                            title={t('attachments.empty_state')}
                            titleLevel={2}
                            description={t('attachments.empty_state_subtitle')}
                            action={{
                                label: t('attachments.empty_state_cta'),
                                icon: Plus,
                                onClick: () => fileRef.current?.click(),
                            }}
                        />
                    ) : (
                        <table className="data-table">
                            <thead>
                                <tr>
                                    <th>{t('attachments.table_name')}</th>
                                    <th>{t('attachments.table_type')}</th>
                                    <th>{t('attachments.table_size')}</th>
                                    <th>{t('attachments.table_linked_rubric')}</th>
                                    <th>{t('attachments.table_linked_student')}</th>
                                    <th>{t('attachments.table_added')}</th>
                                    <th>{t('attachments.table_actions')}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {attachments.map((att) => {
                                    const linkedRubric = rubrics.find((r) => r.id === att.rubricId);
                                    const linkedStudent = students.find((s) => s.id === att.studentId);
                                    return (
                                        <tr key={att.id}>
                                            <td
                                                style={{
                                                    fontWeight: 500,
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    gap: 8,
                                                }}
                                            >
                                                <Paperclip size={14} style={{ color: 'var(--accent-text)' }} />
                                                {att.name}
                                            </td>
                                            <td>
                                                <span className="badge badge-blue">
                                                    {att.mimeType.split('/')[1] ?? att.mimeType}
                                                </span>
                                            </td>
                                            <td className="text-muted text-sm">{formatFileSize(att.size)}</td>
                                            <td>
                                                {linkedRubric ? (
                                                    <span className="badge badge-purple">
                                                        <Link2 size={11} /> {linkedRubric.name}
                                                    </span>
                                                ) : (
                                                    <span className="text-muted text-xs">—</span>
                                                )}
                                            </td>
                                            <td>
                                                {linkedStudent ? (
                                                    <span className="badge badge-blue">
                                                        <Users size={11} /> {linkedStudent.name}
                                                    </span>
                                                ) : (
                                                    <span className="text-muted text-xs">—</span>
                                                )}
                                            </td>
                                            <td className="text-muted text-sm">{formatDate(att.addedAt)}</td>
                                            <td>
                                                <div style={{ display: 'flex', gap: 6 }}>
                                                    <button
                                                        className="btn btn-ghost btn-icon btn-sm"
                                                        onClick={() => void openFile(att, 'download')}
                                                        title={t('common.download')}
                                                        aria-label={t('common.download')}
                                                    >
                                                        <Download size={14} />
                                                    </button>
                                                    {att.mimeType.startsWith('image/') && (
                                                        <button
                                                            type="button"
                                                            onClick={() => void openFile(att, 'preview')}
                                                            className="btn btn-ghost btn-icon btn-sm"
                                                            title={t('common.preview')}
                                                            aria-label={t('common.preview')}
                                                        >
                                                            👁
                                                        </button>
                                                    )}
                                                    <button
                                                        className="btn btn-ghost btn-icon btn-sm"
                                                        aria-label={t('attachments.delete_title', 'Delete attachment')}
                                                        style={{ color: 'var(--red-text)' }}
                                                        onClick={async () => {
                                                            const ok = await confirm({
                                                                title: t(
                                                                    'attachments.delete_title',
                                                                    'Delete attachment'
                                                                ),
                                                                message: t(
                                                                    'attachments.delete_message',
                                                                    'This attachment will be permanently removed.'
                                                                ),
                                                            });
                                                            if (ok) deleteAttachment(att.id);
                                                        }}
                                                    >
                                                        <Trash2 size={14} />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    )}
                </div>
            </div>
            <ConfirmDialog {...dialogProps} />
        </>
    );
}
