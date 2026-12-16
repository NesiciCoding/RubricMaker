import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTabParam } from '../hooks/useTabParam';
import { useNavigate } from 'react-router-dom';
import PageTour from '../components/Tour/PageTour';
import { usePageTourState } from '../hooks/usePageTourState';
import { useTranslation } from 'react-i18next';
import { Store, ThumbsUp, Copy, Upload, Check, Trash2 } from 'lucide-react';
import Topbar from '../components/Layout/Topbar';
import { EmptyState } from '../components/ui/EmptyState';
import CefrBadge from '../components/CEFR/CefrBadge';
import { Skeleton, SkeletonText } from '../components/ui/Skeleton';
import { useStoreActions, useStoreSelector } from '../context/useStore';
import { useDbStatus } from '../hooks/useDbStatus';
import { useToast } from '../hooks/useToast';
import { storageSync } from '../services/database';
import { CEFR_LEVELS } from '../data/cefrDescriptors';
import { SCHOOL_YEAR_LABELS } from '../data/schoolYears';
import { plainQuestionPromptText } from '../utils/clozeParse';
import { liveWritingFocusKey } from '../utils/liveWriting';
import type {
    CefrLevel,
    MarketplaceListing,
    MarketplaceListingKind,
    Rubric,
    Test,
    FlashcardDeck,
    QuestionBankItem,
} from '../types';
import { filterAndSortListings } from '../utils/marketplaceListings';

const KIND_TABS: ReadonlyArray<MarketplaceListingKind | 'all'> = [
    'all',
    'rubric',
    'test',
    'deck',
    'questionBankItem',
    'live_prompt',
];

// One template for the skeleton and the real cards, so nothing reflows on arrival.
const LISTING_GRID: React.CSSProperties = {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 320px), 1fr))',
    gap: 16,
};

// Listing-shaped placeholders (kind chip, title, subject, two description lines,
// upvote/clone footer) in the same grid the real cards use.
function ListingGridSkeleton({ label, count = 8 }: { label: string; count?: number }) {
    return (
        <div role="status" aria-label={label} aria-busy="true" style={LISTING_GRID}>
            {Array.from({ length: count }).map((_, i) => (
                <div
                    key={i}
                    className="card"
                    aria-hidden="true"
                    style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
                >
                    <Skeleton width="72px" height="1.25rem" borderRadius="999px" />
                    <Skeleton width="70%" height="1.25rem" />
                    <Skeleton width="40%" height="0.75rem" />
                    <SkeletonText lines={2} />
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginTop: 4 }}>
                        <Skeleton width="88px" height="1.75rem" borderRadius="999px" />
                        <Skeleton width="104px" height="1.75rem" borderRadius="999px" />
                    </div>
                </div>
            ))}
        </div>
    );
}

/** QuestionBankItem has no `.name` field, unlike the other three publishable entity kinds. */
function publishOptionLabel(
    kind: MarketplaceListingKind,
    entity: Rubric | Test | FlashcardDeck | QuestionBankItem
): string {
    if (kind === 'questionBankItem') {
        const item = entity as QuestionBankItem;
        if (item.kind === 'section' && item.section) return item.section.title;
        return (item.question && plainQuestionPromptText(item.question)) || '';
    }
    return (entity as Rubric | Test | FlashcardDeck).name;
}

export default function MarketplacePage() {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const { showToast } = useToast();
    const tour = usePageTourState('market');
    const { rubrics, questionBank, tests, flashcardDecks, settings } = useStoreSelector((s) => ({
        rubrics: s.rubrics,
        questionBank: s.questionBank,
        tests: s.tests,
        flashcardDecks: s.flashcardDecks,
        settings: s.settings,
    }));
    const { addRubric, addQuestionBankItems, addTest, addFlashcardDeck } = useStoreActions();

    const dbStatus = useDbStatus();
    const schoolId = settings.schoolId;

    const [listings, setListings] = useState<MarketplaceListing[]>([]);
    const [loading, setLoading] = useState(true);
    const [myUpvotes, setMyUpvotes] = useState<Set<string>>(new Set());
    const [showPublish, setShowPublish] = useState(false);
    const [publishKind, setPublishKind] = useState<MarketplaceListingKind>('rubric');
    const [publishEntityId, setPublishEntityId] = useState('');
    const [publishAttribution, setPublishAttribution] = useState(
        dbStatus.currentUser?.displayName
            ? `${t('marketplace.shared_by_prefix')} ${dbStatus.currentUser.displayName}`
            : ''
    );
    const [publishing, setPublishing] = useState(false);
    const [clonedId, setClonedId] = useState<string | null>(null);
    const [publishCefrLevels, setPublishCefrLevels] = useState<CefrLevel[]>([]);
    const [subjectFilter, setSubjectFilter] = useState('all');
    const [sortBy, setSortBy] = useState<'newest' | 'upvotes'>('newest');
    const [kindFilter, setKindFilter] = useTabParam(KIND_TABS, 'all', 'kind');
    const [cefrFilter, setCefrFilter] = useState<CefrLevel | 'all'>('all');

    const subjectOptions = useMemo(
        () => Array.from(new Set(listings.map((l) => l.subject).filter((s): s is string => !!s))).sort(),
        [listings]
    );

    const cefrOptions = useMemo(
        () => CEFR_LEVELS.filter((level) => listings.some((l) => l.cefrLevels?.includes(level))),
        [listings]
    );

    const visibleListings = useMemo(
        () => filterAndSortListings(listings, subjectFilter, sortBy, kindFilter, cefrFilter),
        [listings, subjectFilter, sortBy, kindFilter, cefrFilter]
    );

    const publishOptions =
        publishKind === 'rubric'
            ? rubrics
            : publishKind === 'test'
              ? tests
              : publishKind === 'deck'
                ? flashcardDecks
                : questionBank;

    function toggleCefrLevel(level: CefrLevel) {
        setPublishCefrLevels((prev) => (prev.includes(level) ? prev.filter((l) => l !== level) : [...prev, level]));
    }

    const canUseMarketplace = dbStatus.isConnected && !!schoolId;

    const load = useCallback(async () => {
        if (!canUseMarketplace || !schoolId) {
            setLoading(false);
            return;
        }
        setLoading(true);
        const list = await storageSync.adapter.listMarketplaceListings(schoolId);
        setListings(list);
        setLoading(false);
    }, [canUseMarketplace, schoolId]);

    useEffect(() => {
        load();
    }, [load]);

    async function handlePublish() {
        const entity = publishOptions.find((r) => r.id === publishEntityId);
        // v8 ignore next: the select only offers publishOptions ids and the button only renders with a schoolId
        if (!entity || !schoolId) return;
        setPublishing(true);
        const result = await storageSync.adapter.publishToMarketplace(
            schoolId,
            publishKind,
            entity,
            publishAttribution.trim() || undefined,
            {
                name: publishKind === 'questionBankItem' ? publishOptionLabel(publishKind, entity) : undefined,
                cefrLevels: publishCefrLevels.length ? publishCefrLevels : undefined,
            }
        );
        setPublishing(false);
        if (result) {
            setShowPublish(false);
            setPublishEntityId('');
            setPublishCefrLevels([]);
            await load();
        }
    }

    async function handleClone(listingId: string) {
        const cloned = await storageSync.adapter.cloneMarketplaceListing(listingId);
        if (!cloned) return;
        if (cloned.kind === 'live_prompt') {
            // A prompt has no library entity: it opens a fresh draft session instead.
            navigate('/live/new', { state: { livePrompt: cloned.entity } });
            setClonedId(listingId);
            setTimeout(() => setClonedId(null), 2000);
            return;
        }
        const {
            id: _id,
            createdAt: _createdAt,
            updatedAt: _updatedAt,
            ...fields
        } = cloned.entity as Rubric | Test | FlashcardDeck | QuestionBankItem;
        if (cloned.kind === 'test') addTest(fields as Omit<Test, 'id' | 'createdAt' | 'updatedAt'>);
        else if (cloned.kind === 'deck')
            addFlashcardDeck(fields as Omit<FlashcardDeck, 'id' | 'createdAt' | 'updatedAt'>);
        else if (cloned.kind === 'questionBankItem')
            addQuestionBankItems([fields as Omit<QuestionBankItem, 'id' | 'createdAt' | 'updatedAt'>]);
        else addRubric(fields as Omit<Rubric, 'id' | 'createdAt' | 'updatedAt'>);
        setClonedId(listingId);
        setTimeout(() => setClonedId(null), 2000);
    }

    async function handleUnpublish(listing: MarketplaceListing) {
        const result = await storageSync.adapter.deleteMarketplaceListing(listing.id);
        if (!result.success) {
            showToast(t('marketplace.unpublish_failed'), 'error');
            return;
        }
        setListings((prev) => prev.filter((l) => l.id !== listing.id));
        showToast(t('marketplace.unpublish_toast'), 'success');
    }

    async function handleToggleUpvote(listingId: string) {
        const isUpvoted = myUpvotes.has(listingId);
        const result = isUpvoted
            ? await storageSync.adapter.removeUpvote(listingId)
            : await storageSync.adapter.upvoteListing(listingId);
        if (!result.success) return;
        setMyUpvotes((prev) => {
            const next = new Set(prev);
            if (isUpvoted) next.delete(listingId);
            else next.add(listingId);
            return next;
        });
        setListings((prev) =>
            prev.map((l) => (l.id === listingId ? { ...l, upvoteCount: l.upvoteCount + (isUpvoted ? -1 : 1) } : l))
        );
    }

    if (!canUseMarketplace) {
        return (
            <>
                <Topbar title={t('marketplace.title')} />
                <div className="page-content fade-in">
                    <div
                        className="card"
                        style={{ maxWidth: 480, margin: '40px auto', textAlign: 'center', padding: 32 }}
                    >
                        <Store
                            size={32}
                            style={{ margin: '0 auto 12px', display: 'block', color: 'var(--text-muted)' }}
                        />
                        <p style={{ fontWeight: 600, color: 'var(--text)', marginBottom: 8 }}>
                            {t('marketplace.disabled_title')}
                        </p>
                        <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>
                            {t('marketplace.disabled_body')}
                        </p>
                    </div>
                </div>
            </>
        );
    }

    return (
        <>
            <PageTour {...tour.tourProps} />
            <Topbar
                title={t('marketplace.title')}
                actions={
                    <>
                        <button className="btn btn-ghost btn-sm" onClick={tour.start}>
                            {t('tutorial.page_tour_button')}
                        </button>
                        <button
                            data-tour="mp-publish"
                            className="btn btn-primary btn-sm"
                            onClick={() => setShowPublish(true)}
                        >
                            <Upload size={16} /> {t('marketplace.publish_button')}
                        </button>
                    </>
                }
            />
            <div className="page-content fade-in">
                <p data-tour="mp-intro" className="text-muted text-xs" style={{ marginBottom: 16 }}>
                    {t('marketplace.intro')}
                </p>

                {showPublish && (
                    <div className="card" style={{ marginBottom: 20, maxWidth: 480 }}>
                        <h3 style={{ marginBottom: 12 }}>{t('marketplace.publish_title')}</h3>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                            <label className="text-xs text-muted">{t('marketplace.publish_kind_label')}</label>
                            <div style={{ display: 'flex', gap: 6 }}>
                                {(['rubric', 'test', 'deck', 'questionBankItem'] as MarketplaceListingKind[]).map(
                                    (kind) => (
                                        <button
                                            key={kind}
                                            type="button"
                                            className={`btn btn-sm ${publishKind === kind ? 'btn-primary' : 'btn-secondary'}`}
                                            onClick={() => {
                                                setPublishKind(kind);
                                                setPublishEntityId('');
                                            }}
                                        >
                                            {t(`marketplace.kind_${kind}`)}
                                        </button>
                                    )
                                )}
                            </div>
                            <label htmlFor="marketplace-publish-entity" className="text-xs text-muted">
                                {t('marketplace.publish_select_entity')}
                            </label>
                            <select
                                id="marketplace-publish-entity"
                                value={publishEntityId}
                                onChange={(e) => setPublishEntityId(e.target.value)}
                            >
                                <option value="">{t('marketplace.publish_select_placeholder')}</option>
                                {publishOptions.map((entity) => (
                                    <option key={entity.id} value={entity.id}>
                                        {publishOptionLabel(publishKind, entity) || t('questionBank.untitled_prompt')}
                                    </option>
                                ))}
                            </select>
                            <label className="text-xs text-muted">{t('marketplace.publish_attribution_label')}</label>
                            <input
                                type="text"
                                value={publishAttribution}
                                onChange={(e) => setPublishAttribution(e.target.value)}
                                placeholder={t('marketplace.publish_attribution_placeholder')}
                            />
                            <label className="text-xs text-muted">{t('marketplace.publish_cefr_label')}</label>
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                {CEFR_LEVELS.map((level) => {
                                    const active = publishCefrLevels.includes(level);
                                    return (
                                        <button
                                            key={level}
                                            type="button"
                                            className={`btn btn-sm ${active ? 'btn-primary' : 'btn-secondary'}`}
                                            onClick={() => toggleCefrLevel(level)}
                                        >
                                            {level}
                                        </button>
                                    );
                                })}
                            </div>
                            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                                <button
                                    className="btn btn-primary btn-sm"
                                    disabled={!publishEntityId || publishing}
                                    onClick={handlePublish}
                                >
                                    {t('marketplace.publish_confirm')}
                                </button>
                                <button
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => setShowPublish(false)}
                                    disabled={publishing}
                                >
                                    {t('common.cancel')}
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* Controls stay mounted (disabled) while listings load, so the page keeps its shape. */}
                {(loading || listings.length > 0) && (
                    <div data-tour="mp-filters">
                        <div style={{ display: 'flex', gap: 6, marginBottom: 12, flexWrap: 'wrap' }}>
                            {KIND_TABS.map((kind) => (
                                <button
                                    key={kind}
                                    type="button"
                                    className={`btn btn-sm ${kindFilter === kind ? 'btn-primary' : 'btn-secondary'}`}
                                    onClick={() => setKindFilter(kind)}
                                    disabled={loading}
                                >
                                    {t(kind === 'all' ? 'marketplace.filter_kind_all' : `marketplace.kind_${kind}s`)}
                                </button>
                            ))}
                        </div>
                        <div style={{ display: 'flex', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}>
                            {(loading || subjectOptions.length > 0) && (
                                <div className="form-group" style={{ marginBottom: 0, maxWidth: 180 }}>
                                    <label>{t('marketplace.filter_subject_label')}</label>
                                    <select
                                        value={subjectFilter}
                                        onChange={(e) => setSubjectFilter(e.target.value)}
                                        disabled={loading || subjectOptions.length === 0}
                                    >
                                        <option value="all">{t('marketplace.filter_subject_all')}</option>
                                        {subjectOptions.map((s) => (
                                            <option key={s} value={s}>
                                                {s}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            )}
                            {cefrOptions.length > 0 && (
                                <div className="form-group" style={{ marginBottom: 0, maxWidth: 180 }}>
                                    <label>{t('marketplace.filter_cefr_label')}</label>
                                    <select
                                        value={cefrFilter}
                                        onChange={(e) => setCefrFilter(e.target.value as CefrLevel | 'all')}
                                        disabled={loading}
                                    >
                                        <option value="all">{t('marketplace.filter_cefr_all')}</option>
                                        {cefrOptions.map((level) => (
                                            <option key={level} value={level}>
                                                {level}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            )}
                            <div className="form-group" style={{ marginBottom: 0, maxWidth: 180 }}>
                                <label>{t('marketplace.sort_label')}</label>
                                <select
                                    value={sortBy}
                                    onChange={(e) => setSortBy(e.target.value as 'newest' | 'upvotes')}
                                    disabled={loading}
                                >
                                    <option value="newest">{t('marketplace.sort_newest')}</option>
                                    <option value="upvotes">{t('marketplace.sort_upvotes')}</option>
                                </select>
                            </div>
                        </div>
                    </div>
                )}

                <div data-tour="mp-list">
                    {loading ? (
                        <ListingGridSkeleton label={t('marketplace.loading')} />
                    ) : listings.length === 0 ? (
                        <EmptyState icon={Store} title={t('marketplace.empty_state')} />
                    ) : (
                        <div style={LISTING_GRID}>
                            {visibleListings.map((listing) => (
                                <div key={listing.id} className="card">
                                    <div style={{ marginBottom: 8 }}>
                                        <span className="badge badge-blue" style={{ marginBottom: 4 }}>
                                            {t(`marketplace.kind_${listing.kind}`)}
                                        </span>
                                        <h3>{listing.name}</h3>
                                        {listing.subject && (
                                            <div className="text-muted text-xs" style={{ marginTop: 2 }}>
                                                {listing.subject}
                                            </div>
                                        )}
                                        {listing.cefrLevels && listing.cefrLevels.length > 0 && (
                                            <div style={{ display: 'flex', gap: 4, marginTop: 6, flexWrap: 'wrap' }}>
                                                {listing.cefrLevels.map((level) => (
                                                    <CefrBadge key={level} level={level} size="sm" />
                                                ))}
                                            </div>
                                        )}
                                        {(listing.language ||
                                            listing.schoolYear ||
                                            (listing.writingFocus?.length ?? 0) > 0) && (
                                            <div className="text-muted text-xs" style={{ marginTop: 6 }}>
                                                {[
                                                    listing.language,
                                                    listing.schoolYear
                                                        ? SCHOOL_YEAR_LABELS[listing.schoolYear]
                                                        : undefined,
                                                    ...(listing.writingFocus ?? []).map((focus) =>
                                                        t(liveWritingFocusKey(focus))
                                                    ),
                                                ]
                                                    .filter(Boolean)
                                                    .join(' · ')}
                                            </div>
                                        )}
                                    </div>
                                    {listing.description && (
                                        <p
                                            style={{
                                                fontSize: '0.85rem',
                                                color: 'var(--text-muted)',
                                                marginBottom: 8,
                                            }}
                                        >
                                            {listing.description}
                                        </p>
                                    )}
                                    {listing.attribution && (
                                        <p
                                            style={{
                                                fontSize: '0.75rem',
                                                color: 'var(--text-muted)',
                                                fontStyle: 'italic',
                                                marginBottom: 12,
                                            }}
                                        >
                                            {listing.attribution}
                                        </p>
                                    )}
                                    <div
                                        style={{
                                            display: 'flex',
                                            gap: 8,
                                            alignItems: 'center',
                                            justifyContent: 'space-between',
                                        }}
                                    >
                                        <button
                                            className="btn btn-ghost btn-sm"
                                            style={{
                                                color: myUpvotes.has(listing.id) ? 'var(--accent-text)' : undefined,
                                            }}
                                            onClick={() => handleToggleUpvote(listing.id)}
                                            title={t('marketplace.upvote_title')}
                                            aria-label={`${t('marketplace.upvote_title')} ${listing.upvoteCount}`}
                                            aria-pressed={myUpvotes.has(listing.id)}
                                        >
                                            <ThumbsUp size={14} /> {listing.upvoteCount}
                                        </button>
                                        {listing.publishedBy === dbStatus.userId && (
                                            <button
                                                className="btn btn-ghost btn-sm"
                                                aria-label={t('marketplace.unpublish_title')}
                                                title={t('marketplace.unpublish_title')}
                                                onClick={() => void handleUnpublish(listing)}
                                            >
                                                <Trash2 size={14} />
                                            </button>
                                        )}
                                        <button
                                            className="btn btn-secondary btn-sm"
                                            onClick={() => handleClone(listing.id)}
                                            title={t(
                                                listing.kind === 'live_prompt'
                                                    ? 'marketplace.clone_prompt_title'
                                                    : 'marketplace.clone_title'
                                            )}
                                        >
                                            {clonedId === listing.id ? (
                                                <>
                                                    <Check size={14} /> {t('marketplace.clone_done')}
                                                </>
                                            ) : (
                                                <>
                                                    <Copy size={14} /> {t('marketplace.clone_button')}
                                                </>
                                            )}
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </>
    );
}
