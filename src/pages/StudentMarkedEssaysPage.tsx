import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import MarkGlyph from '../components/Editor/MarkGlyph';
import RichContent from '../components/Editor/RichContent';
import { EmptyState } from '../components/ui/EmptyState';
import PageTour from '../components/Tour/PageTour';
import { usePageTourState } from '../hooks/usePageTourState';
import { getSymbol } from '../data/proofMarks';
import { loadDb } from '../services/database/lazyDb';
import type { DocumentMark, StudentMarkedDocument } from '../types';
import { buildMarkedEssay, formatMarkLine, groupMarkList, markListParagraphLabel } from '../utils/markExport';

/** The student-visible projection has no author or timestamp; the export builder never reads them. */
function asDocumentMarks(doc: StudentMarkedDocument): DocumentMark[] {
    return doc.marks.map((mark) => ({ ...mark, authorId: '', createdAt: '' }));
}

function MarkedDocument({ doc }: { doc: StudentMarkedDocument }) {
    const { t } = useTranslation();
    const marked = useMemo(() => buildMarkedEssay({ html: doc.correctedHtml, marks: asDocumentMarks(doc) }), [doc]);
    const legend = useMemo(() => {
        const seen = new Set<string>();
        return marked.listByParagraph.filter((item) => !seen.has(item.symbolId) && seen.add(item.symbolId));
    }, [marked]);
    const groups = useMemo(() => groupMarkList(marked.listByParagraph), [marked]);

    return (
        <article className="card" style={{ marginBottom: 24 }} aria-labelledby={`marked-${doc.attachmentId}`}>
            <h2 id={`marked-${doc.attachmentId}`} style={{ marginTop: 0, fontSize: '1.15rem' }}>
                {doc.name}
            </h2>
            <RichContent html={marked.html} />

            {legend.length > 0 && (
                <section aria-labelledby={`legend-${doc.attachmentId}`} style={{ marginTop: 20 }}>
                    <h3 id={`legend-${doc.attachmentId}`} style={{ fontSize: '0.95rem', marginBottom: 6 }}>
                        {t('studentMarks.legend_title')}
                    </h3>
                    <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: 6 }}>
                        {legend.map((item) => (
                            <li key={item.symbolId} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                                <MarkGlyph id={getSymbol(item.symbolId).glyph} size={16} />
                                <span style={{ fontFamily: 'monospace', minWidth: 48 }}>{item.glyph}</span>
                                <span>{item.label}</span>
                            </li>
                        ))}
                    </ul>
                </section>
            )}

            <section aria-labelledby={`list-${doc.attachmentId}`} style={{ marginTop: 20 }}>
                <h3 id={`list-${doc.attachmentId}`} style={{ fontSize: '0.95rem', marginBottom: 6 }}>
                    {t('studentMarks.list_title', { count: marked.listByParagraph.length })}
                </h3>
                <ol style={{ margin: 0, padding: 0, listStyle: 'none' }}>
                    {groups.map((group) => (
                        <li key={group.block} style={{ padding: '2px 0' }}>
                            <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>
                                {markListParagraphLabel(group.block)}
                            </p>
                            <ul style={{ margin: 0, padding: '0 0 0 12px', listStyle: 'none' }}>
                                {group.items.map((item, index) => (
                                    <li key={`${item.symbolId}-${index}`} style={{ fontSize: 14 }}>
                                        {formatMarkLine(item)}
                                    </li>
                                ))}
                            </ul>
                        </li>
                    ))}
                </ol>
            </section>
        </article>
    );
}

export default function StudentMarkedEssaysPage() {
    const { studentId } = useParams<{ studentId: string }>();
    const { t } = useTranslation();
    const tour = usePageTourState('markedessays');
    const [docs, setDocs] = useState<StudentMarkedDocument[] | null>(null);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        let cancelled = false;
        loadDb()
            .then(({ storageSync }) => storageSync.fetchMyMarkedDocuments())
            .then((rows) => !cancelled && setDocs(rows.filter((row) => row.studentId === studentId)))
            .catch(() => !cancelled && setFailed(true));
        return () => {
            cancelled = true;
        };
    }, [studentId]);

    return (
        <div style={{ maxWidth: 820, margin: '0 auto', padding: '24px 16px' }}>
            <PageTour {...tour.tourProps} />
            <div data-tour="sm-header">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                    <Link
                        to={`/portal/${studentId}?tab=feedback`}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginBottom: 16 }}
                    >
                        <ArrowLeft size={16} /> {t('studentMarks.back')}
                    </Link>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={tour.start}>
                        {t('tutorial.page_tour_button')}
                    </button>
                </div>
                <h1 style={{ marginTop: 0 }}>{t('studentMarks.title')}</h1>
                <p className="text-muted">{t('studentMarks.intro')}</p>
            </div>
            <div data-tour="sm-docs">
                {failed ? (
                    <p role="alert">{t('studentMarks.load_failed')}</p>
                ) : docs === null ? (
                    <p role="status">{t('studentMarks.loading')}</p>
                ) : docs.length === 0 ? (
                    <EmptyState title={t('studentMarks.empty_title')} description={t('studentMarks.empty_body')} />
                ) : (
                    docs.map((doc) => <MarkedDocument key={doc.attachmentId} doc={doc} />)
                )}
            </div>
        </div>
    );
}
