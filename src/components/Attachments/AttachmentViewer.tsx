import { useEffect, useMemo, useRef, useState } from 'react';
import DOMPurify from 'dompurify';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Download, FileText, ImageIcon } from 'lucide-react';
import { Attachment } from '../../types';
import { convertDocxToHtml } from '../../utils/textExtraction';
import { dataUrlToBlob } from '../../utils/fileToDataUrl';
import EssayEditor from '../Editor/EssayEditor';
import CommentableDocumentView from '../Editor/CommentableDocumentView';
import { MediaBoxSkeleton } from '../ui/Skeleton';
import { useAssessment, useRoster } from '../../context/AppContext';
import { useAttachmentFile } from '../../hooks/useAttachmentFile';
import { downloadAttachmentFile } from '../../services/attachmentStore';
import { useConfirm } from '../../hooks/useConfirm';
import { ConfirmDialog } from '../ui/ConfirmDialog';

interface Props {
    attachment: Attachment;
    /** Enables inline anchored comments (26.3) on the formatted essay/docx view — grading views only. */
    commentable?: boolean;
}

const noop = () => {};

export default function AttachmentViewer({ attachment, commentable = false }: Props) {
    const { t } = useTranslation();
    const { addDocumentMark } = useAssessment();
    const { updateAttachmentCorrection, deleteAttachment } = useRoster();
    const { confirm, dialogProps } = useConfirm();
    const file = useAttachmentFile(attachment);
    const url = file.url;
    const docxRef = useRef<HTMLDivElement>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [docxHtml, setDocxHtml] = useState<string | null>(null);
    const [docxHtmlFailed, setDocxHtmlFailed] = useState(false);
    const [viewMode, setViewMode] = useState<'formatted' | 'original'>('formatted');
    const renderedInto = useRef<HTMLDivElement | null>(null);
    // Hold a media box until the browser has decoded the image, otherwise the viewer collapses and
    // then shoves the layout down.
    const [imageLoaded, setImageLoaded] = useState(false);
    const [imageError, setImageError] = useState(false);
    useEffect(() => {
        setImageLoaded(false);
        setImageError(false);
    }, [url]);
    const [showOriginalHtml, setShowOriginalHtml] = useState(false);
    useEffect(() => setShowOriginalHtml(false), [attachment.id, attachment.correctedHtml]);

    const isImage = attachment.mimeType.startsWith('image/');
    const isPdf = attachment.mimeType === 'application/pdf';
    const isDocx =
        attachment.mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
        attachment.name.endsWith('.docx');
    const isHtml = attachment.mimeType === 'text/html' || attachment.name.endsWith('.html');

    const inlineHtml = useMemo(() => {
        if (!isHtml || file.status !== 'ready' || file.blob) return null;
        try {
            const payload = url.split(',')[1];
            const source = payload ? decodeURIComponent(escape(atob(payload))) : '';
            return source ? DOMPurify.sanitize(source) : '';
        } catch {
            return '';
        }
    }, [isHtml, file.status, file.blob, url]);
    const [storedHtml, setStoredHtml] = useState<{ blob: Blob; html: string } | null>(null);
    useEffect(() => {
        const blob = file.blob;
        if (!isHtml || !blob) return;
        let cancelled = false;
        blob.text()
            .then((source) => (source ? DOMPurify.sanitize(source) : ''))
            .catch(() => '')
            .then((html) => {
                if (!cancelled) setStoredHtml({ blob, html });
            });
        return () => {
            cancelled = true;
        };
    }, [isHtml, file.blob]);
    const storedHtmlReady = !!file.blob && storedHtml?.blob === file.blob;
    const originalHtml = inlineHtml ?? (storedHtmlReady ? storedHtml!.html : '');
    const htmlRead = inlineHtml !== null || storedHtmlReady;

    const essayHtml = useMemo(() => {
        if (!isHtml) return '';
        if (attachment.correctedHtml && !showOriginalHtml) return DOMPurify.sanitize(attachment.correctedHtml);
        return originalHtml;
    }, [isHtml, originalHtml, attachment.correctedHtml, showOriginalHtml]);

    // Only a student's HTML essay has a teacher-owned copy to correct; rubric materials, DOCX and
    // non-commentable viewers keep accepting hidden rather than writing into something surprising.
    const canCorrect = commentable && isHtml && !!attachment.studentId;

    // Mammoth's semantic HTML conversion feeds the shared read-only page view (default).
    useEffect(() => {
        if (!isDocx || !url) return;
        let cancelled = false;
        convertDocxToHtml(file.blob ?? url)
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
        // file.blob changes only together with url.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isDocx, url]);

    // docx-preview's own render — the "view as sent" fallback, only rendered once actually viewed.
    useEffect(() => {
        // The original view's container unmounts in the formatted view, so each one it mounts is rendered once.
        const container = docxRef.current;
        if (!isDocx || viewMode !== 'original' || !url || !container || renderedInto.current === container) return;
        renderedInto.current = container;
        let cancelled = false;
        let done = false;

        const loadDocx = async () => {
            setLoading(true);
            try {
                const { renderAsync } = await import('docx-preview');

                // Not fetch(url): the CSP's connect-src allows neither data: nor blob: URLs.
                const blob = file.blob ?? dataUrlToBlob(url)?.blob;
                if (!blob) throw new Error('unreadable document');
                if (cancelled) return;

                container.innerHTML = '';
                await renderAsync(blob, container, undefined, {
                    className: 'docx-preview-wrapper',
                    inWrapper: true,
                    ignoreWidth: true,
                    ignoreHeight: false,
                    ignoreFonts: false,
                    breakPages: true,
                    useBase64URL: true,
                });
                done = true;
            } catch (err) {
                done = true;
                console.error('Error rendering docx:', err);
                if (!cancelled) setError('Failed to preview Word document. Please download to view.');
            } finally {
                if (!cancelled) setLoading(false);
            }
        };

        void loadDocx();
        return () => {
            cancelled = true;
            // Cut short before it rendered, e.g. by a new file: this container still needs a render.
            if (!done && renderedInto.current === container) renderedInto.current = null;
        };
        // file.blob changes only together with url.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isDocx, viewMode, url]);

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
                <button
                    type="button"
                    onClick={() => void downloadAttachmentFile(attachment)}
                    disabled={file.status !== 'ready'}
                    className="btn btn-ghost btn-icon btn-sm"
                    title={t('common.download')}
                    aria-label={t('common.download')}
                >
                    <Download size={14} />
                </button>
            </div>

            {file.status === 'loading' && (isImage || isPdf || isHtml) && (
                <MediaBoxSkeleton
                    aspectRatio={isImage ? '4 / 3' : '8.5 / 11'}
                    label={t('attachments.loading_preview')}
                />
            )}
            {file.status === 'unavailable' && attachment.fileLost && (
                <div
                    role="alert"
                    style={{
                        marginTop: 8,
                        padding: 10,
                        borderRadius: 6,
                        border: '1px solid var(--yellow-text)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                        fontSize: '0.85rem',
                    }}
                >
                    <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                        <AlertTriangle
                            size={16}
                            aria-hidden="true"
                            style={{ flexShrink: 0, color: 'var(--yellow-text)' }}
                        />
                        <span>{t('attachments.file_lost')}</span>
                    </div>
                    <div>
                        <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={async () => {
                                const ok = await confirm({
                                    title: t('attachments.file_lost_remove_title'),
                                    message: t('attachments.file_lost_remove_message', { name: attachment.name }),
                                    confirmLabel: t('attachments.file_lost_remove'),
                                    danger: true,
                                });
                                if (ok) deleteAttachment(attachment.id);
                            }}
                        >
                            {t('attachments.file_lost_remove')}
                        </button>
                    </div>
                </div>
            )}
            {file.status === 'unavailable' && !attachment.fileLost && (
                <p role="status" style={{ marginTop: 8, fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                    {t('attachments.file_unavailable_offline')}
                </p>
            )}
            {isImage && url && (
                <div style={{ width: '100%', marginTop: 8 }}>
                    {!imageLoaded && !imageError && (
                        <MediaBoxSkeleton aspectRatio="4 / 3" label={t('attachments.loading_preview')} />
                    )}
                    {!imageError && (
                        <img
                            src={url}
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

            {isPdf && url && (
                <div style={{ width: '100%', height: '400px', marginTop: 8 }}>
                    <iframe
                        src={url}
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
                                        label={attachment.name}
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
                    {commentable ? (
                        <CommentableDocumentView
                            key={showOriginalHtml ? 'original' : 'corrected'}
                            content={essayHtml}
                            attachmentId={attachment.id}
                            label={attachment.name}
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

            {((!isImage && !isPdf && !isDocx && !isHtml) || (isHtml && htmlRead && !essayHtml)) && (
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
            <ConfirmDialog {...dialogProps} />
        </div>
    );
}
