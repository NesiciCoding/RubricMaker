import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { FileText, BookOpen, Video, ExternalLink, Layers, ListChecks, ChevronDown, ChevronUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import DOMPurify from 'dompurify';
import PassageReadAloud from '../Tests/PassageReadAloud';
import type { NewsFlash, NewsFlashKind } from '../../types';
import { normalizeLinkUrl } from '../../utils/safeUrl';
import { formatDate } from '../../utils/dateFormat';

const KIND_ICONS: Record<NewsFlashKind, React.ReactNode> = {
    article: <FileText size={15} />,
    book: <BookOpen size={15} />,
    video: <Video size={15} />,
};

interface Props {
    studentId: string;
    flashes: NewsFlash[];
    readFlashIds: Set<string>;
    onOpen: (flash: NewsFlash) => void;
    onScrollToSection: (id: string) => void;
}

function NewsFlashExpandedBody({ content, lang }: { content: string; lang: string }) {
    // One sanitized value for sight and speech so PassageReadAloud never speaks
    // markup (e.g. <script>) that the visible article strips.
    const sanitized = React.useMemo(() => DOMPurify.sanitize(content), [content]);
    return (
        <div
            style={{
                marginTop: 12,
                paddingTop: 12,
                borderTop: '1px solid var(--border)',
            }}
        >
            <PassageReadAloud contentHtml={sanitized} lang={lang} />
            <div className="tiptap-editor-content" dangerouslySetInnerHTML={{ __html: sanitized }} />
        </div>
    );
}

export default function NewsFlashTimeline({ studentId, flashes, readFlashIds, onOpen, onScrollToSection }: Props) {
    const { t, i18n } = useTranslation();
    const [expandedId, setExpandedId] = useState<string | null>(null);
    const sorted = [...flashes].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {sorted.map((flash) => {
                const unread = !readFlashIds.has(flash.id);
                const expanded = expandedId === flash.id;
                const hasContent = !!flash.content;

                function toggle() {
                    onOpen(flash);
                    if (hasContent) setExpandedId(expanded ? null : flash.id);
                }

                return (
                    <div
                        key={flash.id}
                        style={{
                            background: 'var(--bg)',
                            border: '1px solid var(--border)',
                            borderRadius: 10,
                            padding: '12px 14px',
                        }}
                    >
                        <div
                            style={{
                                position: 'relative',
                                display: 'flex',
                                alignItems: 'flex-start',
                                gap: 10,
                            }}
                        >
                            {unread && (
                                <span
                                    role="img"
                                    aria-label={t('newsFlashes.unread_label')}
                                    style={{
                                        width: 8,
                                        height: 8,
                                        borderRadius: '50%',
                                        background: 'var(--danger, #ef4444)',
                                        flexShrink: 0,
                                        marginTop: 6,
                                    }}
                                />
                            )}
                            <span style={{ color: 'var(--accent-text)', flexShrink: 0, marginTop: 1 }}>
                                {KIND_ICONS[flash.kind]}
                            </span>
                            <div style={{ flex: 1, minWidth: 0 }}>
                                {/* One heading per announcement, under the section's h2, so a
                                    screen-reader user can jump between updates (#533). */}
                                <h3
                                    style={{
                                        fontWeight: unread ? 700 : 600,
                                        fontSize: '0.9rem',
                                        fontFamily: 'var(--font)',
                                        letterSpacing: 'normal',
                                    }}
                                >
                                    <button
                                        type="button"
                                        className="stretched-link"
                                        aria-expanded={hasContent ? expanded : undefined}
                                        onClick={toggle}
                                    >
                                        {flash.title}
                                    </button>
                                </h3>
                                {flash.summary && (
                                    <p className="text-muted text-sm" style={{ margin: '4px 0 0' }}>
                                        {flash.summary}
                                    </p>
                                )}
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                                    {flash.cefrLevel && <span className="badge badge-blue">{flash.cefrLevel}</span>}
                                    {flash.tags.map((tag) => (
                                        <span key={tag} className="badge">
                                            {tag}
                                        </span>
                                    ))}
                                </div>
                                <div
                                    style={{
                                        display: 'flex',
                                        flexWrap: 'wrap',
                                        gap: 10,
                                        alignItems: 'center',
                                        marginTop: 8,
                                    }}
                                >
                                    <span className="text-muted text-xs">
                                        {formatDate(flash.createdAt, i18n.language)}
                                    </span>
                                    {hasContent && (
                                        <span className="text-xs" style={{ color: 'var(--accent-text)' }}>
                                            {expanded ? (
                                                <ChevronUp size={11} style={{ verticalAlign: 'middle' }} />
                                            ) : (
                                                <ChevronDown size={11} style={{ verticalAlign: 'middle' }} />
                                            )}{' '}
                                            {expanded
                                                ? t('newsFlashes.collapse_article')
                                                : t('newsFlashes.read_article')}
                                        </span>
                                    )}
                                    {normalizeLinkUrl(flash.url) && (
                                        <a
                                            href={normalizeLinkUrl(flash.url)}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="text-xs"
                                            style={{ position: 'relative', zIndex: 1 }}
                                        >
                                            <ExternalLink
                                                size={11}
                                                style={{ verticalAlign: 'middle', marginRight: 3 }}
                                            />
                                            {t('newsFlashes.open_link')}
                                        </a>
                                    )}
                                    {flash.linkedResourceType === 'flashcardDeck' && flash.linkedResourceId && (
                                        <Link
                                            to={`/portal/${studentId}/flashcards/${flash.linkedResourceId}`}
                                            className="text-xs"
                                            style={{ position: 'relative', zIndex: 1 }}
                                        >
                                            <Layers size={11} style={{ verticalAlign: 'middle', marginRight: 3 }} />
                                            {t('newsFlashes.linked_flashcardDeck')}
                                        </Link>
                                    )}
                                    {flash.linkedResourceType === 'test' && (
                                        <button
                                            type="button"
                                            className="btn-link text-xs"
                                            style={{
                                                background: 'none',
                                                border: 'none',
                                                padding: 0,
                                                cursor: 'pointer',
                                                position: 'relative',
                                                zIndex: 1,
                                            }}
                                            onClick={() => onScrollToSection('portal-section-work')}
                                        >
                                            <ListChecks size={11} style={{ verticalAlign: 'middle', marginRight: 3 }} />
                                            {t('newsFlashes.linked_test')}
                                        </button>
                                    )}
                                    {flash.linkedResourceType === 'rubric' && (
                                        <button
                                            type="button"
                                            className="btn-link text-xs"
                                            style={{
                                                background: 'none',
                                                border: 'none',
                                                padding: 0,
                                                cursor: 'pointer',
                                                position: 'relative',
                                                zIndex: 1,
                                            }}
                                            onClick={() => onScrollToSection('portal-section-feedback')}
                                        >
                                            {t('newsFlashes.linked_rubric')}
                                        </button>
                                    )}
                                    {flash.linkedResourceType === 'essay' && (
                                        <button
                                            type="button"
                                            className="btn-link text-xs"
                                            style={{
                                                background: 'none',
                                                border: 'none',
                                                padding: 0,
                                                cursor: 'pointer',
                                                position: 'relative',
                                                zIndex: 1,
                                            }}
                                            onClick={() => onScrollToSection('portal-section-work')}
                                        >
                                            <FileText size={11} style={{ verticalAlign: 'middle', marginRight: 3 }} />
                                            {t('newsFlashes.linked_essay')}
                                        </button>
                                    )}
                                    {flash.linkedResourceType === 'liveWriting' && (
                                        <button
                                            type="button"
                                            className="btn-link text-xs"
                                            style={{
                                                background: 'none',
                                                border: 'none',
                                                padding: 0,
                                                cursor: 'pointer',
                                                position: 'relative',
                                                zIndex: 1,
                                            }}
                                            onClick={() => onScrollToSection('portal-section-live')}
                                        >
                                            {t('newsFlashes.linked_liveWriting')}
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>
                        {/* v8 ignore next -- expanded is only ever set for flashes that have content */}
                        {expanded && flash.content && (
                            <NewsFlashExpandedBody content={flash.content} lang={i18n.language} />
                        )}
                    </div>
                );
            })}
        </div>
    );
}
