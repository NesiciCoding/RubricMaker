import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import PageTour from '../components/Tour/PageTour';
import { usePageTourState } from '../hooks/usePageTourState';
import {
    Plus,
    Newspaper,
    FileText,
    BookOpen,
    Video,
    Trash2,
    Edit2,
    ExternalLink,
    Layers,
    ListChecks,
    Eye,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Topbar from '../components/Layout/Topbar';
import Modal from '../components/ui/Modal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { useConfirm } from '../hooks/useConfirm';
import { useStoreActions, useStoreSelector } from '../context/useStore';
import { CEFR_LEVELS } from '../data/cefrDescriptors';
import TiptapEditor from '../components/Editor/TiptapEditor';
import { htmlToPlainText } from '../hooks/useTTS';
import type { CefrLevel, LiveWritingSession, NewsFlash, NewsFlashKind, NewsFlashLinkedResourceType } from '../types';
import { normalizeLinkUrl } from '../utils/safeUrl';
import { fromLocalDatetimeInput, toLocalDatetimeInput } from '../utils/dateInput';
import { LiveWritingAdapter } from '../services/database/LiveWritingAdapter';
import { EmptyState } from '../components/ui/EmptyState';
import { formatDate } from '../utils/dateFormat';

const EMPTY_CONTENT_HTML = '<p></p>';

const KIND_ICONS: Record<NewsFlashKind, React.ReactNode> = {
    article: <FileText size={14} />,
    book: <BookOpen size={14} />,
    video: <Video size={14} />,
};

interface DraftState {
    id: string | null;
    title: string;
    summary: string;
    content: string;
    url: string;
    kind: NewsFlashKind;
    tags: string;
    cefrLevel: CefrLevel | '';
    publishAt: string;
    expiresAt: string;
    classIds: string[];
    linkedResourceType: NewsFlashLinkedResourceType | '';
    linkedResourceId: string;
}

function emptyDraft(): DraftState {
    return {
        id: null,
        title: '',
        summary: '',
        content: EMPTY_CONTENT_HTML,
        url: '',
        kind: 'article',
        tags: '',
        cefrLevel: '',
        publishAt: '',
        expiresAt: '',
        classIds: [],
        linkedResourceType: '',
        linkedResourceId: '',
    };
}

export default function NewsFlashesPage() {
    const { t, i18n } = useTranslation();
    const tour = usePageTourState('news');
    const {
        students: allStudents,
        rubrics,
        tests,
        newsFlashes,
        newsFlashReads,
        flashcardDecks,
        classes,
        essayAssignments,
    } = useStoreSelector((s) => ({
        students: s.students,
        rubrics: s.rubrics,
        tests: s.tests,
        newsFlashes: s.newsFlashes,
        newsFlashReads: s.newsFlashReads,
        flashcardDecks: s.flashcardDecks,
        classes: s.classes ?? [],
        essayAssignments: s.essayAssignments ?? [],
    }));
    // The roster domain hooks filtered soft-deleted rows; archived students must not
    // be selectable as news-flash recipients.
    const students = React.useMemo(() => allStudents.filter((s) => !s.archivedAt), [allStudents]);
    const { addNewsFlash, updateNewsFlash, deleteNewsFlash } = useStoreActions();

    const { confirm, dialogProps: confirmDialogProps } = useConfirm();
    const [draft, setDraft] = useState<DraftState | null>(null);
    const [urlError, setUrlError] = useState(false);
    const [expandedReadsFor, setExpandedReadsFor] = useState<string | null>(null);
    const [liveSessions, setLiveSessions] = useState<LiveWritingSession[]>([]);
    const needsLiveSessions =
        draft?.linkedResourceType === 'liveWriting' ||
        newsFlashes.some((flash) => flash.linkedResourceType === 'liveWriting');

    useEffect(() => {
        if (!needsLiveSessions) return;
        const adapter = LiveWritingAdapter.forTeacher();
        if (!adapter) return;
        let alive = true;
        adapter
            .listSessions()
            .then((list) => {
                if (alive) setLiveSessions(list);
            })
            .catch(() => {
                /* offline or unavailable: the resource picker simply shows no sessions */
            });
        return () => {
            alive = false;
        };
    }, [needsLiveSessions]);

    const essayGroups = React.useMemo(() => {
        const byKey = new Map<string, { value: string; label: string }>();
        for (const assignment of essayAssignments) {
            if (assignment.archivedAt || byKey.has(assignment.teacherKey)) continue;
            byKey.set(assignment.teacherKey, { value: assignment.teacherKey, label: assignment.title });
        }
        return [...byKey.values()];
    }, [essayAssignments]);

    const sorted = [...newsFlashes].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    function openCreate() {
        setDraft(emptyDraft());
        setUrlError(false);
    }

    const openEdit = useCallback((flash: NewsFlash) => {
        setUrlError(false);
        setDraft({
            id: flash.id,
            title: flash.title,
            summary: flash.summary,
            content: flash.content ?? EMPTY_CONTENT_HTML,
            url: flash.url ?? '',
            kind: flash.kind,
            tags: flash.tags.join(', '),
            cefrLevel: flash.cefrLevel ?? '',
            publishAt: flash.publishAt ? toLocalDatetimeInput(flash.publishAt) : '',
            expiresAt: flash.expiresAt ? toLocalDatetimeInput(flash.expiresAt) : '',
            classIds: flash.classIds ?? [],
            linkedResourceType: flash.linkedResourceType ?? '',
            linkedResourceId: flash.linkedResourceId ?? '',
        });
    }, []);

    // ?edit=<id> (a news flash picked in search) opens that flash, once it has loaded; ?new=1 (the
    // Dashboard's quick action) opens an empty one.
    const [searchParams, setSearchParams] = useSearchParams();
    const editId = searchParams.get('edit');
    const createRequested = searchParams.get('new') === '1';
    useEffect(() => {
        if (!createRequested) return;
        openCreate();
        setSearchParams({}, { replace: true });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [createRequested]);
    useEffect(() => {
        if (!editId) return;
        const flash = newsFlashes.find((f) => f.id === editId);
        if (!flash) return;
        openEdit(flash);
        setSearchParams({}, { replace: true });
    }, [editId, newsFlashes, openEdit, setSearchParams]);

    function handleSave() {
        /* v8 ignore next -- the Save button is disabled while the title is empty */
        if (!draft || !draft.title.trim()) return;
        const url = normalizeLinkUrl(draft.url);
        if (draft.url.trim() && !url) {
            setUrlError(true);
            return;
        }
        const isContentEmpty = htmlToPlainText(draft.content).length === 0;
        const existing = draft.id ? newsFlashes.find((f) => f.id === draft.id) : undefined;
        const payload = {
            title: draft.title.trim(),
            summary: draft.summary.trim(),
            content: isContentEmpty ? undefined : draft.content,
            url,
            kind: draft.kind,
            tags: draft.tags
                .split(',')
                .map((tag) => tag.trim())
                .filter(Boolean),
            cefrLevel: draft.cefrLevel || undefined,
            publishAt: fromLocalDatetimeInput(draft.publishAt, existing?.publishAt),
            expiresAt: fromLocalDatetimeInput(draft.expiresAt, existing?.expiresAt),
            classIds: draft.classIds.length > 0 ? draft.classIds : undefined,
            linkedResourceType: draft.linkedResourceType || undefined,
            linkedResourceId: draft.linkedResourceType ? draft.linkedResourceId || undefined : undefined,
        };
        if (draft.id) {
            if (existing) updateNewsFlash({ ...existing, ...payload });
        } else {
            addNewsFlash(payload);
        }
        setDraft(null);
    }

    async function handleDelete(flash: NewsFlash) {
        const ok = await confirm({
            title: t('newsFlashes.delete_title'),
            message: t('newsFlashes.delete_warning', { title: flash.title }),
            confirmLabel: t('common.delete'),
        });
        if (ok) deleteNewsFlash(flash.id);
    }

    function linkedResource(
        flash: NewsFlash
    ): { labelKey: string; icon: React.ReactNode; to?: string; name?: string } | null {
        const id = flash.linkedResourceId;
        if (flash.linkedResourceType === 'flashcardDeck') {
            const deck = flashcardDecks.find((d) => d.id === id);
            return {
                labelKey: 'newsFlashes.linked_flashcardDeck',
                icon: <Layers size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} aria-hidden="true" />,
                to: deck ? `/flashcards/${deck.id}` : undefined,
                name: deck?.name,
            };
        }
        if (flash.linkedResourceType === 'test') {
            const test = tests.find((tst) => tst.id === id);
            return {
                labelKey: 'newsFlashes.linked_test',
                icon: <ListChecks size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} aria-hidden="true" />,
                to: test ? `/tests/${test.id}` : undefined,
                name: test?.name,
            };
        }
        if (flash.linkedResourceType === 'rubric') {
            const rubric = rubrics.find((r) => r.id === id);
            return {
                labelKey: 'newsFlashes.linked_rubric',
                icon: null,
                to: rubric ? `/rubrics/${rubric.id}` : undefined,
                name: rubric?.name,
            };
        }
        if (flash.linkedResourceType === 'essay') {
            const essay = essayGroups.find((group) => group.value === id);
            return {
                labelKey: 'newsFlashes.linked_essay',
                icon: <FileText size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} aria-hidden="true" />,
                to: essay ? `/essays/${essay.value}` : undefined,
                name: essay?.label,
            };
        }
        if (flash.linkedResourceType === 'liveWriting') {
            const session = liveSessions.find((item) => item.id === id);
            return {
                labelKey: 'newsFlashes.linked_liveWriting',
                icon: null,
                to: session ? `/live/${session.id}` : undefined,
                name: session?.title,
            };
        }
        return null;
    }

    const linkedOptions: { value: string; label: string }[] =
        draft?.linkedResourceType === 'flashcardDeck'
            ? flashcardDecks.map((d) => ({ value: d.id, label: d.name }))
            : draft?.linkedResourceType === 'test'
              ? tests.map((tst) => ({ value: tst.id, label: tst.name }))
              : draft?.linkedResourceType === 'rubric'
                ? rubrics.map((r) => ({ value: r.id, label: r.name }))
                : draft?.linkedResourceType === 'essay'
                  ? essayGroups
                  : draft?.linkedResourceType === 'liveWriting'
                    ? liveSessions.map((session) => ({ value: session.id, label: session.title }))
                    : [];

    return (
        <>
            <PageTour {...tour.tourProps} />
            <Topbar
                title={t('newsFlashes.page_title')}
                actions={
                    <>
                        <button className="btn btn-ghost btn-sm" onClick={tour.start}>
                            {t('tutorial.page_tour_button')}
                        </button>
                        <button data-tour="nf-new" className="btn btn-primary btn-sm" onClick={openCreate}>
                            <Plus size={15} /> {t('newsFlashes.new_flash')}
                        </button>
                    </>
                }
            />
            <div className="page-content fade-in" data-tour="nf-content">
                <div data-tour="nf-list">
                    {sorted.length === 0 ? (
                        <EmptyState
                            icon={Newspaper}
                            title={t('newsFlashes.no_flashes')}
                            titleLevel={2}
                            description={t('newsFlashes.create_first_instruction')}
                            action={{ label: t('newsFlashes.new_flash'), icon: Plus, onClick: openCreate }}
                        />
                    ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                            {sorted.map((flash) => {
                                const flashReads = newsFlashReads.filter((r) => r.flashId === flash.id);
                                return (
                                    <div key={flash.id} className="card">
                                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                                            <div style={{ flex: 1, minWidth: 0 }}>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                                    <span style={{ color: 'var(--accent-text)' }}>
                                                        {KIND_ICONS[flash.kind]}
                                                    </span>
                                                    <h2 className="item-heading" style={{ margin: 0 }}>
                                                        {flash.title}
                                                    </h2>
                                                </div>
                                                {flash.summary && (
                                                    <p className="text-muted text-sm" style={{ marginTop: 6 }}>
                                                        {flash.summary}
                                                    </p>
                                                )}
                                                <div
                                                    style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}
                                                >
                                                    {flash.cefrLevel && (
                                                        <span className="badge badge-blue">{flash.cefrLevel}</span>
                                                    )}
                                                    {flash.tags.map((tag) => (
                                                        <span key={tag} className="badge">
                                                            {tag}
                                                        </span>
                                                    ))}
                                                    {(() => {
                                                        const linked = linkedResource(flash);
                                                        if (!linked) return null;
                                                        const body = (
                                                            <>
                                                                {linked.icon}
                                                                {t(linked.labelKey)}
                                                                {linked.name ? `: ${linked.name}` : ''}
                                                            </>
                                                        );
                                                        return linked.to ? (
                                                            <Link
                                                                to={linked.to}
                                                                className="badge badge-green"
                                                                style={{ textDecoration: 'none' }}
                                                            >
                                                                {body}
                                                            </Link>
                                                        ) : (
                                                            <span className="badge badge-green">{body}</span>
                                                        );
                                                    })()}
                                                    {flash.content && (
                                                        <span className="badge">
                                                            {t('newsFlashes.has_full_article')}
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="text-muted text-xs" style={{ marginTop: 8 }}>
                                                    {formatDate(flash.createdAt, i18n.language)}
                                                    {normalizeLinkUrl(flash.url) && (
                                                        <>
                                                            {' · '}
                                                            <a
                                                                href={normalizeLinkUrl(flash.url)}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                            >
                                                                <ExternalLink
                                                                    size={11}
                                                                    style={{ verticalAlign: 'middle', marginRight: 3 }}
                                                                />
                                                                {t('newsFlashes.open_link')}
                                                            </a>
                                                        </>
                                                    )}
                                                    {' · '}
                                                    <button
                                                        type="button"
                                                        style={{
                                                            font: 'inherit',
                                                            color: 'inherit',
                                                            padding: 0,
                                                            background: 'none',
                                                            border: 'none',
                                                            cursor: 'pointer',
                                                            textDecoration: 'underline',
                                                        }}
                                                        onClick={() =>
                                                            setExpandedReadsFor((cur) =>
                                                                cur === flash.id ? null : flash.id
                                                            )
                                                        }
                                                    >
                                                        <Eye
                                                            size={11}
                                                            style={{ verticalAlign: 'middle', marginRight: 3 }}
                                                        />
                                                        {t('newsFlashes.read_receipt_count', {
                                                            read: flashReads.length,
                                                            total: students.length,
                                                        })}
                                                    </button>
                                                </div>
                                                {expandedReadsFor === flash.id && (
                                                    <div
                                                        className="text-muted text-xs"
                                                        style={{
                                                            marginTop: 4,
                                                            display: 'flex',
                                                            flexWrap: 'wrap',
                                                            gap: 6,
                                                        }}
                                                    >
                                                        {flashReads.length === 0 ? (
                                                            <span>{t('newsFlashes.read_receipt_none')}</span>
                                                        ) : (
                                                            flashReads.map((r) => {
                                                                const student = students.find(
                                                                    (s) => s.id === r.studentId
                                                                );
                                                                return (
                                                                    <span key={r.id} className="badge">
                                                                        {student?.name ?? r.studentId}
                                                                    </span>
                                                                );
                                                            })
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                            <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                                                <button
                                                    type="button"
                                                    className="btn btn-ghost btn-icon btn-sm"
                                                    title={t('newsFlashes.action_edit')}
                                                    aria-label={t('newsFlashes.action_edit')}
                                                    onClick={() => openEdit(flash)}
                                                >
                                                    <Edit2 size={14} />
                                                </button>
                                                <button
                                                    type="button"
                                                    className="btn btn-ghost btn-icon btn-sm"
                                                    title={t('newsFlashes.action_delete')}
                                                    aria-label={t('newsFlashes.action_delete')}
                                                    style={{ color: 'var(--red-text)' }}
                                                    onClick={() => handleDelete(flash)}
                                                >
                                                    <Trash2 size={14} />
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            </div>

            {draft && (
                <Modal titleId="news-flash-modal-title" onClose={() => setDraft(null)} maxWidth={640}>
                    <div className="modal-header">
                        <h3 id="news-flash-modal-title">
                            {draft.id ? t('newsFlashes.edit_title') : t('newsFlashes.new_flash')}
                        </h3>
                        <button
                            type="button"
                            className="btn btn-ghost btn-icon"
                            onClick={() => setDraft(null)}
                            aria-label={t('common.close', 'Close')}
                        >
                            ✕
                        </button>
                    </div>
                    <div className="modal-body">
                        <div className="form-group">
                            <label htmlFor="nf-title">{t('newsFlashes.field_title')}</label>
                            <input
                                id="nf-title"
                                type="text"
                                value={draft.title}
                                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                                autoFocus
                            />
                        </div>
                        <div className="form-group">
                            <label htmlFor="nf-summary">{t('newsFlashes.field_summary')}</label>
                            <textarea
                                id="nf-summary"
                                rows={2}
                                value={draft.summary}
                                onChange={(e) => setDraft({ ...draft, summary: e.target.value })}
                            />
                            <p className="text-muted text-xs" style={{ marginTop: 4 }}>
                                {t('newsFlashes.field_summary_hint')}
                            </p>
                        </div>
                        <div className="form-group">
                            <label htmlFor="nf-content">{t('newsFlashes.field_content')}</label>
                            <TiptapEditor
                                content={draft.content}
                                onChange={(content) => setDraft({ ...draft, content })}
                                placeholder={t('newsFlashes.field_content_placeholder')}
                            />
                        </div>
                        <div className="form-group">
                            <label htmlFor="nf-url">{t('newsFlashes.field_url')}</label>
                            <input
                                id="nf-url"
                                type="text"
                                inputMode="url"
                                autoComplete="url"
                                placeholder="https://…"
                                value={draft.url}
                                aria-invalid={urlError || undefined}
                                aria-describedby={urlError ? 'nf-url-error' : undefined}
                                onChange={(e) => {
                                    setDraft({ ...draft, url: e.target.value });
                                    setUrlError(false);
                                }}
                                onBlur={() => {
                                    const url = normalizeLinkUrl(draft.url);
                                    if (url && url !== draft.url) setDraft({ ...draft, url });
                                    else if (draft.url.trim() && !url) setUrlError(true);
                                }}
                            />
                            {urlError && (
                                <div
                                    id="nf-url-error"
                                    role="alert"
                                    className="text-xs"
                                    style={{ color: 'var(--red-text)', marginTop: 4 }}
                                >
                                    {t('newsFlashes.error_invalid_url')}
                                </div>
                            )}
                        </div>
                        <div className="grid-2" style={{ gap: 12 }}>
                            <div className="form-group" style={{ marginBottom: 0 }}>
                                <label htmlFor="nf-kind">{t('newsFlashes.field_kind')}</label>
                                <select
                                    id="nf-kind"
                                    value={draft.kind}
                                    onChange={(e) => setDraft({ ...draft, kind: e.target.value as NewsFlashKind })}
                                >
                                    <option value="article">{t('newsFlashes.kind_article')}</option>
                                    <option value="book">{t('newsFlashes.kind_book')}</option>
                                    <option value="video">{t('newsFlashes.kind_video')}</option>
                                </select>
                            </div>
                            <div className="form-group" style={{ marginBottom: 0 }}>
                                <label htmlFor="nf-cefr">{t('cefr.target_level_label')}</label>
                                <select
                                    id="nf-cefr"
                                    value={draft.cefrLevel}
                                    onChange={(e) =>
                                        setDraft({ ...draft, cefrLevel: e.target.value as CefrLevel | '' })
                                    }
                                >
                                    <option value="">{t('cefr.no_level')}</option>
                                    {CEFR_LEVELS.map((lvl) => (
                                        <option key={lvl} value={lvl}>
                                            {lvl}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </div>
                        <div className="form-group">
                            <label htmlFor="nf-tags">{t('newsFlashes.field_tags')}</label>
                            <input
                                id="nf-tags"
                                type="text"
                                placeholder={t('newsFlashes.field_tags_placeholder')}
                                value={draft.tags}
                                onChange={(e) => setDraft({ ...draft, tags: e.target.value })}
                            />
                        </div>
                        <div className="grid-2" style={{ gap: 12 }}>
                            <div className="form-group" style={{ marginBottom: 0 }}>
                                <label htmlFor="nf-publish-at">{t('newsFlashes.field_publish_at')}</label>
                                <input
                                    id="nf-publish-at"
                                    type="datetime-local"
                                    value={draft.publishAt}
                                    onChange={(e) => setDraft({ ...draft, publishAt: e.target.value })}
                                />
                                <p className="text-muted text-xs" style={{ marginTop: 4 }}>
                                    {t('newsFlashes.field_publish_at_hint')}
                                </p>
                            </div>
                            <div className="form-group" style={{ marginBottom: 0 }}>
                                <label htmlFor="nf-expires-at">{t('newsFlashes.field_expires_at')}</label>
                                <input
                                    id="nf-expires-at"
                                    type="datetime-local"
                                    value={draft.expiresAt}
                                    onChange={(e) => setDraft({ ...draft, expiresAt: e.target.value })}
                                />
                                <p className="text-muted text-xs" style={{ marginTop: 4 }}>
                                    {t('newsFlashes.field_expires_at_hint')}
                                </p>
                            </div>
                        </div>
                        <div className="form-group">
                            <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
                                <legend style={{ fontSize: '0.85rem', marginBottom: 6 }}>
                                    {t('newsFlashes.field_classes')}
                                </legend>
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                                    {classes.map((cls) => (
                                        <label
                                            key={cls.id}
                                            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                                        >
                                            <input
                                                type="checkbox"
                                                checked={draft.classIds.includes(cls.id)}
                                                onChange={(e) =>
                                                    setDraft({
                                                        ...draft,
                                                        classIds: e.target.checked
                                                            ? [...draft.classIds, cls.id]
                                                            : draft.classIds.filter((id) => id !== cls.id),
                                                    })
                                                }
                                            />
                                            {cls.name}
                                        </label>
                                    ))}
                                </div>
                                <p className="text-muted text-xs" style={{ marginTop: 4 }}>
                                    {t('newsFlashes.field_classes_hint')}
                                </p>
                            </fieldset>
                        </div>
                        <div className="grid-2" style={{ gap: 12 }}>
                            <div className="form-group" style={{ marginBottom: 0 }}>
                                <label htmlFor="nf-linked-type">{t('newsFlashes.field_linked_resource')}</label>
                                <select
                                    id="nf-linked-type"
                                    value={draft.linkedResourceType}
                                    onChange={(e) =>
                                        setDraft({
                                            ...draft,
                                            linkedResourceType: e.target.value as NewsFlashLinkedResourceType | '',
                                            linkedResourceId: '',
                                        })
                                    }
                                >
                                    <option value="">{t('newsFlashes.linked_none')}</option>
                                    <option value="flashcardDeck">{t('newsFlashes.linked_flashcardDeck')}</option>
                                    <option value="test">{t('newsFlashes.linked_test')}</option>
                                    <option value="rubric">{t('newsFlashes.linked_rubric')}</option>
                                    <option value="essay">{t('newsFlashes.linked_essay')}</option>
                                    <option value="liveWriting">{t('newsFlashes.linked_liveWriting')}</option>
                                </select>
                            </div>
                            {draft.linkedResourceType && (
                                <div className="form-group" style={{ marginBottom: 0 }}>
                                    <label htmlFor="nf-linked-id">{t('newsFlashes.field_linked_item')}</label>
                                    <select
                                        id="nf-linked-id"
                                        value={draft.linkedResourceId}
                                        onChange={(e) => setDraft({ ...draft, linkedResourceId: e.target.value })}
                                    >
                                        <option value="">{t('newsFlashes.linked_item_placeholder')}</option>
                                        {linkedOptions.map((opt) => (
                                            <option key={opt.value} value={opt.value}>
                                                {opt.label}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            )}
                        </div>
                    </div>
                    <div className="modal-footer">
                        <button type="button" className="btn btn-ghost" onClick={() => setDraft(null)}>
                            {t('common.cancel')}
                        </button>
                        <button
                            type="button"
                            className="btn btn-primary"
                            disabled={!draft.title.trim()}
                            onClick={handleSave}
                        >
                            {t('common.save')}
                        </button>
                    </div>
                </Modal>
            )}
            <ConfirmDialog {...confirmDialogProps} />
        </>
    );
}
