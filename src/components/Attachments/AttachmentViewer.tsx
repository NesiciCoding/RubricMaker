import React, { useEffect, useMemo, useRef, useState } from 'react';
import DOMPurify from 'dompurify';
import { useTranslation } from 'react-i18next';
import { Download, FileText, ImageIcon } from 'lucide-react';
import { Attachment } from '../../types';
import { convertDocxToHtml } from '../../utils/textExtraction';
import EssayEditor from '../Editor/EssayEditor';
import CommentableDocumentView from '../Editor/CommentableDocumentView';
import { MediaBoxSkeleton } from '../ui/Skeleton';
import { useAssessment, useRoster } from '../../context/AppContext';

interface Props {
    attachment: Attachment;
    /** Enables inline anchored comments (26.3) on the formatted essay/docx view — grading views only. */
    commentable?: boolean;
}

const noop = () => {};

export default function AttachmentViewer({ attachment, commentable = false }: Props) {
    const { t } = useTranslation();
    const { addDocumentMark, documentMarks } = useAssessment();
    const { updateAttachmentCorrection, setAttachmentMarksShared } = useRoster();
    const docxRef = useRef<HTMLDivElement>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [docxHtml, setDocxHtml] = useState<string | null>(null);
    const [docxHtmlFailed, setDocxHtmlFailed] = useState(false);
    const [viewMode, setViewMode] = useState<'formatted' | 'original'>('formatted');
    const originalRendered = useRef(false);
    // Images decode from their base64 payload; hold a media box until the browser has it,
    // otherwise the viewer collapses and then shoves the layout down.
    const [imageLoaded, setImageLoaded] = useState(false);
    const [imageError, setImageError] = useState(false);
    useEffect(() => {
        setImageLoaded(false);
        setImageError(false);
    }, [attachment.dataUrl]);
    const [showOriginalHtml, setShowOriginalHtml] = useState(false);
    useEffect(() => setShowOriginalHtml(false), [attachment.id, attachment.correctedHtml]);

    const isImage = attachment.mimeType.startsWith('image/');
    const isPdf = attachment.mimeType === 'application/pdf';
    const isDocx =
        attachment.mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
        attachment.name.endsWith('.docx');
    const isHtml = attachment.mimeType === 'text/html' || attachment.name.endsWith('.html');

    const originalHtml = useMemo(() => {
        if (!isHtml) return '';
        try {
            const payload = attachment.dataUrl.split(',')[1];
            const source = payload ? decodeURIComponent(escape(atob(payload))) : '';
            return source ? DOMPurify.sanitize(source) : '';
        } catch {
            return '';
        }
    }, [isHtml, attachment.dataUrl]);

    const essayHtml = useMemo(() => {
        if (!isHtml) return '';
        if (attachment.correctedHtml && !showOriginalHtml) return DOMPurify.sanitize(attachment.correctedHtml);
        return originalHtml;
    }, [isHtml, originalHtml, attachment.correctedHtml, showOriginalHtml]);

    // Only a student's HTML essay has a teacher-owned copy to correct; rubric materials, DOCX and
    // non-commentable viewers keep accepting hidden rather than writing into something surprising.
    const canCorrect = commentable && isHtml && !!attachment.studentId;
    // Releasing marks is the teacher's call, per document; with nothing to show there is nothing to release.
    const markCount = useMemo(
        () => documentMarks.filter((m) => m.attachmentId === attachment.id && m.status !== 'rejected').length,
        [documentMarks, attachment.id]
    );
    const canShareMarks = canCorrect && (markCount > 0 || !!attachment.marksSharedAt);

    // Mammoth's semantic HTML conversion feeds the shared read-only page view (default).
    useEffect(() => {
        if (!isDocx || !attachment.dataUrl) return;
        let cancelled = false;
        convertDocxToHtml(attachment.dataUrl)
            .then((html) => {
                if (!cancelled) setDocxHtml(html);
            })
            .catch((err) => {
                console.error('Error converting docx to html:', err);
                if (!cancelled) {
                    setDocxHtmlFailed(true);
                    setViewMode('original');
                }
            });
        return () => {
            cancelled = true;
        };
    }, [isDocx, attachment.dataUrl]);

    // docx-preview's own render — the "view as sent" fallback, only rendered once actually viewed.
    useEffect(() => {
        if (!isDocx || viewMode !== 'original' || originalRendered.current || !attachment.dataUrl || !docxRef.current)
            return;

        const loadDocx = async () => {
            originalRendered.current = true;
            setLoading(true);
            try {
                const { renderAsync } = await import('docx-preview');

                // Convert base64 dataUrl back to Blob for docx-preview
                const res = await fetch(attachment.dataUrl);
                const blob = await res.blob();

                // Clear any existing content
                /* v8 ignore next -- the ref div is always mounted while in original view mode */
                if (docxRef.current) docxRef.current.innerHTML = '';

                await renderAsync(blob, docxRef.current as HTMLElement, undefined, {
                    className: 'docx-preview-wrapper',
                    inWrapper: true,
                    ignoreWidth: true,
                    ignoreHeight: false,
                    ignoreFonts: false,
                    breakPages: true,
                    useBase64URL: true,
                });
            } catch (err) {
                console.error('Error rendering docx:', err);
                setError('Failed to preview Word document. Please download to view.');
            } finally {
                setLoading(false);
            }
        };

        loadDocx();
    }, [isDocx, viewMode, attachment.dataUrl]);

    return (
        <div
            style={{
                marginBottom: 12,
                padding: 12,
                background: 'var(--bg-body)',
                borderRadius: 6,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
            }}
        >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {isImage ? (
                    <ImageIcon size={16} className="text-blue" />
                ) : (
                    <FileText size={16} className="text-purple" />
                )}
                <div
                    style={{
                        flex: 1,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        fontSize: '0.85rem',
                        fontWeight: 600,
                    }}
                    title={attachment.name}
                >
                    {attachment.name}
                </div>
                <a
                    href={attachment.dataUrl}
                    download={attachment.name}
                    className="btn btn-ghost btn-icon btn-sm"
                    title={t('common.download')}
                >
                    <Download size={14} />
                </a>
            </div>

            {isImage && attachment.dataUrl && (
                <div style={{ width: '100%', marginTop: 8 }}>
                    {!imageLoaded && !imageError && (
                        <MediaBoxSkeleton aspectRatio="4 / 3" label={t('attachments.loading_preview')} />
                    )}
                    {!imageError && (
                        <img
                            src={attachment.dataUrl}
                            onLoad={() => setImageLoaded(true)}
                            onError={() => setImageError(true)}
                            style={{
                                display: imageLoaded ? 'block' : 'none',
                                width: '100%',
                                borderRadius: 4,
                                border: '1px solid var(--border)',
                            }}
                            alt={attachment.name}
                        />
                    )}
                    {imageError && (
                        <p style={{ marginTop: 8, fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                            {t('attachments.preview_unavailable')}
                        </p>
                    )}
                </div>
            )}

            {isPdf && attachment.dataUrl && (
                <div style={{ width: '100%', height: '400px', marginTop: 8 }}>
                    <iframe
                        src={attachment.dataUrl}
                        style={{ width: '100%', height: '100%', borderRadius: 4, border: '1px solid var(--border)' }}
                        title={attachment.name}
                    />
                </div>
            )}

            {isDocx && (
                <div style={{ width: '100%', marginTop: 8 }}>
                    {!docxHtmlFailed && (docxHtml !== null || viewMode === 'original') && (
                        <div style={{ display: 'flex', gap: 4, marginBottom: 6 }}>
                            <button
                                type="button"
                                className={`btn btn-sm ${viewMode === 'formatted' ? 'btn-primary' : 'btn-ghost'}`}
                                onClick={() => setViewMode('formatted')}
                            >
                                {t('attachments.view_formatted')}
                            </button>
                            <button
                                type="button"
                                className={`btn btn-sm ${viewMode === 'original' ? 'btn-primary' : 'btn-ghost'}`}
                                onClick={() => setViewMode('original')}
                            >
                                {t('attachments.view_original')}
                            </button>
                        </div>
                    )}

                    {viewMode === 'formatted' && !docxHtmlFailed && (
                        <div
                            style={{
                                maxHeight: 500,
                                overflowY: 'auto',
                                borderRadius: 4,
                                border: '1px solid var(--border)',
                            }}
                        >
                            {docxHtml !== null ? (
                                commentable ? (
                                    <CommentableDocumentView
                                        content={docxHtml}
                                        attachmentId={attachment.id}
                                        onCreateMark={addDocumentMark}
                                    />
                                ) : (
                                    <EssayEditor
                                        content={docxHtml}
                                        onChange={noop}
                                        editable={false}
                                        defaultPageMode
                                        allowPageMode={false}
                                    />
                                )
                            ) : (
                                <MediaBoxSkeleton aspectRatio="8.5 / 11" label={t('attachments.loading_preview')} />
                            )}
                        </div>
                    )}

                    {viewMode === 'original' && (
                        <div
                            style={{
                                background: '#fff',
                                color: '#000',
                                borderRadius: 4,
                                border: '1px solid var(--border)',
                                overflow: 'hidden',
                            }}
                        >
                            {loading && (
                                <MediaBoxSkeleton aspectRatio="8.5 / 11" label={t('attachments.loading_preview')} />
                            )}
                            {error && (
                                <div style={{ padding: 20, textAlign: 'center', color: 'var(--red-text)' }}>
                                    {error}
                                </div>
                            )}
                            <div
                                ref={docxRef}
                                style={{
                                    width: '100%',
                                    maxHeight: '400px',
                                    overflowY: 'auto',
                                    backgroundColor: '#f2f2f2', // Classic word viewer background
                                }}
                            />
                        </div>
                    )}
                </div>
            )}

            {isHtml && (essayHtml || attachment.correctedHtml) && (
                <div
                    style={{
                        width: '100%',
                        marginTop: 8,
                        maxHeight: 500,
                        overflowY: 'auto',
                        borderRadius: 4,
                        border: '1px solid var(--border)',
                    }}
                >
                    {attachment.correctedHtml && (
                        <div
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 8,
                                padding: '6px 8px',
                                borderBottom: '1px solid var(--border)',
                                background: 'var(--bg-elevated)',
                                fontSize: '0.8rem',
                            }}
                        >
                            <span className="badge">{t('attachments.corrected_badge')}</span>
                            {(originalHtml || showOriginalHtml) && (
                                <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    onClick={() => setShowOriginalHtml((previous) => !previous)}
                                >
                                    {showOriginalHtml
                                        ? t('attachments.corrected_view')
                                        : t('attachments.view_original')}
                                </button>
                            )}
                            {canCorrect && (
                                <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    onClick={() => {
                                        if (window.confirm(t('attachments.corrected_revert_confirm'))) {
                                            updateAttachmentCorrection(attachment.id, null);
                                        }
                                    }}
                                >
                                    {t('attachments.corrected_revert')}
                                </button>
                            )}
                        </div>
                    )}
                    {canShareMarks && (
                        <div
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                flexWrap: 'wrap',
                                gap: 8,
                                padding: '6px 8px',
                                borderBottom: '1px solid var(--border)',
                                background: 'var(--bg-elevated)',
                                fontSize: '0.8rem',
                            }}
                            data-testid="marks-share-bar"
                        >
                            {attachment.marksSharedAt ? (
                                <span className="badge">{t('attachments.marks_shared_badge')}</span>
                            ) : (
                                <span className="text-muted">{t('attachments.marks_private_hint')}</span>
                            )}
                            <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => setAttachmentMarksShared(attachment.id, !attachment.marksSharedAt)}
                            >
                                {attachment.marksSharedAt
                                    ? t('attachments.marks_unshare')
                                    : t('attachments.marks_share')}
                            </button>
                        </div>
                    )}
                    {commentable ? (
                        <CommentableDocumentView
                            key={showOriginalHtml ? 'original' : 'corrected'}
                            content={essayHtml}
                            attachmentId={attachment.id}
                            onCreateMark={addDocumentMark}
                            onApplyContent={
                                canCorrect ? (html) => updateAttachmentCorrection(attachment.id, html) : undefined
                            }
                        />
                    ) : (
                        <EssayEditor
                            content={essayHtml}
                            onChange={noop}
                            editable={false}
                            defaultPageMode
                            allowPageMode={false}
                        />
                    )}
                </div>
            )}

            {((!isImage && !isPdf && !isDocx && !isHtml) || (isHtml && attachment.dataUrl && !essayHtml)) && (
                <div
                    className="text-xs text-muted"
                    style={{
                        padding: 8,
                        background: 'var(--bg-elevated)',
                        borderRadius: 4,
                        textAlign: 'center',
                        marginTop: 8,
                    }}
                >
                    Preview not available. Please download to view.
                </div>
            )}
        </div>
    );
}
