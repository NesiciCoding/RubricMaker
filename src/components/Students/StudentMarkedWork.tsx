import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { Editor } from '@tiptap/core';
import DOMPurify from 'dompurify';
import { useTranslation } from 'react-i18next';
import { getSymbol } from '../../data/proofMarks';
import { loadDb } from '../../services/database/lazyDb';
import type { DocumentMark } from '../../types';
import { resolveMarkRange } from '../../utils/proofRail';
import type { StudentMarkedDocument } from '../../utils/studentMarkedDocuments';
import EssayEditor from '../Editor/EssayEditor';
import MarkGlyph from '../Editor/MarkGlyph';
import { MarkCues } from '../Editor/markCues';

const noop = () => {};
const EXTENSIONS = [MarkCues];

interface ViewProps {
    html: string;
    marks: readonly DocumentMark[];
}

/**
 * A marked essay a student can read and nothing else: the words with each mark's cue under them,
 * and below it every mark as a plain-language line. No teacher tools, no editing, no suggested
 * replacement — the student is meant to work the fix out from the label and the teacher's note.
 */
export function StudentMarkedDocumentView({ html, marks }: ViewProps) {
    const { t } = useTranslation();
    const [editor, setEditor] = useState<Editor | null>(null);
    const [activeId, setActiveId] = useState<string | null>(null);
    const safeHtml = useMemo(() => DOMPurify.sanitize(html), [html]);

    useEffect(() => {
        editor?.commands.setDocumentMarks([...marks]);
    }, [editor, marks]);

    useEffect(() => {
        editor?.commands.setActiveDocumentMarks(activeId ? [activeId] : []);
    }, [editor, activeId]);

    const items = useMemo(
        () =>
            marks.map((mark) => {
                const range = editor ? resolveMarkRange(editor.state.doc, mark) : null;
                return {
                    mark,
                    symbol: getSymbol(mark.symbolId),
                    words: range && editor ? editor.state.doc.textBetween(range.from, range.to, ' ', ' ') : null,
                };
            }),
        [editor, marks]
    );
    const legend = useMemo(() => {
        const seen = new Map<string, (typeof items)[number]['symbol']>();
        for (const item of items) seen.set(item.symbol.id, item.symbol);
        return [...seen.values()];
    }, [items]);

    const reveal = useCallback(
        (mark: DocumentMark, placed: boolean) => {
            setActiveId((current) => (current === mark.id ? null : mark.id));
            if (!placed || !editor) return;
            const cue = editor.view.dom.querySelector(`[data-mark-id="${CSS.escape(mark.id)}"]`);
            const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
            cue?.scrollIntoView?.({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
        },
        [editor]
    );

    return (
        <div data-testid="student-marked-document">
            <div style={{ background: '#fff', borderRadius: 8, border: '1px solid var(--border)', color: '#0f172a' }}>
                <EssayEditor
                    content={safeHtml}
                    onChange={noop}
                    editable={false}
                    defaultPageMode={false}
                    allowPageMode={false}
                    minHeight={120}
                    extraExtensions={EXTENSIONS}
                    onEditorReady={setEditor}
                />
            </div>

            <h3 style={{ fontSize: '0.95rem', margin: '18px 0 8px' }}>{t('studentPortal.marked.legend_title')}</h3>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
                {legend.map((symbol) => (
                    <li key={symbol.id} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: '0.9rem' }}>
                        <MarkGlyph id={symbol.glyph} size={18} />
                        <span>{t(symbol.labelKey)}</span>
                    </li>
                ))}
            </ul>

            <h3 style={{ fontSize: '0.95rem', margin: '18px 0 8px' }}>
                {t('studentPortal.marked.list_title', { count: items.length })}
            </h3>
            <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
                {items.map(({ mark, symbol, words }) => {
                    const active = activeId === mark.id;
                    return (
                        <li key={mark.id}>
                            <button
                                type="button"
                                aria-pressed={active}
                                onClick={() => reveal(mark, words !== null)}
                                style={{
                                    width: '100%',
                                    textAlign: 'start',
                                    display: 'grid',
                                    gap: 4,
                                    padding: '10px 12px',
                                    borderRadius: 8,
                                    border: `1px solid ${active ? 'var(--accent)' : 'var(--border)'}`,
                                    background: 'var(--bg-panel)',
                                    color: 'var(--text)',
                                    cursor: 'pointer',
                                    font: 'inherit',
                                }}
                            >
                                <span style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 600 }}>
                                    <MarkGlyph id={symbol.glyph} size={18} />
                                    {t(symbol.labelKey)}
                                </span>
                                {words !== null ? (
                                    <span style={{ color: 'var(--text-muted)' }}>“{words}”</span>
                                ) : (
                                    <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>
                                        {t('studentPortal.marked.words_unplaced')}
                                    </span>
                                )}
                                {mark.note && <span>{mark.note}</span>}
                            </button>
                        </li>
                    );
                })}
            </ol>
        </div>
    );
}

interface WorkProps {
    documents: readonly StudentMarkedDocument[];
}

/** The released documents, each opened on demand so a long essay is only downloaded when read. */
export default function StudentMarkedWork({ documents }: WorkProps) {
    const { t, i18n } = useTranslation();
    const [openId, setOpenId] = useState<string | null>(null);
    const [html, setHtml] = useState<Record<string, string | null>>({});

    useEffect(() => {
        if (!openId || html[openId] !== undefined) return;
        const doc = documents.find((d) => d.attachmentId === openId);
        if (!doc) return;
        let cancelled = false;
        loadDb()
            .then(({ storageSync }) => storageSync.downloadMarkedDocumentText(doc.storagePath))
            .catch(() => null)
            .then((text) => {
                if (!cancelled) setHtml((prev) => ({ ...prev, [openId]: text }));
            });
        return () => {
            cancelled = true;
        };
    }, [openId, documents, html]);

    return (
        <div style={{ display: 'grid', gap: 12 }}>
            <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                {t('studentPortal.marked.intro')}
            </p>
            {documents.map((doc) => {
                const open = openId === doc.attachmentId;
                const text = html[doc.attachmentId];
                return (
                    <div key={doc.attachmentId}>
                        <button
                            type="button"
                            className="btn btn-secondary"
                            aria-expanded={open}
                            onClick={() => setOpenId(open ? null : doc.attachmentId)}
                        >
                            {open ? t('studentPortal.marked.close') : t('studentPortal.marked.open')}:{' '}
                            {doc.name || t('studentPortal.marked.untitled')} ·{' '}
                            {new Date(doc.sharedAt).toLocaleDateString(i18n.language)}
                        </button>
                        {open && (
                            <div style={{ marginTop: 12 }}>
                                {text === undefined && <p role="status">{t('studentPortal.marked.loading')}</p>}
                                {text === null && <p role="alert">{t('studentPortal.marked.load_failed')}</p>}
                                {typeof text === 'string' && (
                                    <StudentMarkedDocumentView html={text} marks={doc.marks} />
                                )}
                            </div>
                        )}
                    </div>
                );
            })}
        </div>
    );
}
