import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, AlertTriangle, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useFlashcards, useSettings, useStudents } from '../context/AppContext';
import AccommodationBadges from '../components/Students/AccommodationBadges';
import { useDbStatus } from '../hooks/useDbStatus';
import FlashcardStudySession from '../components/Flashcards/FlashcardStudySession';
import FlashcardInsightsPanel from '../components/Flashcards/FlashcardInsightsPanel';
import PageTour from '../components/Tour/PageTour';
import { usePageTourState } from '../hooks/usePageTourState';
import { computeDeckInsights } from '../utils/flashcardInsights';
import { FlashcardCardSkeleton } from '../components/ui/Skeleton';
import type { FlashcardCardState, FlashcardDeck, FlashcardReview } from '../types';
import { EmptyState } from '../components/ui/EmptyState';

export default function StudentFlashcardStudyPage() {
    const { studentId, deckId } = useParams<{ studentId: string; deckId: string }>();
    const { t } = useTranslation();
    const { students } = useStudents();

    const {
        flashcardDecks,
        flashcardReviews,
        saveFlashcardReview,
        fetchAssignedFlashcardDeck,
        fetchMyFlashcardReview,
        saveFlashcardReviewAsStudent,
    } = useFlashcards();
    const { settings } = useSettings();

    const { isConnected } = useDbStatus();

    const student = students.find((s) => s.id === studentId);
    const readAloud = student?.readAloudAccommodation ?? false;
    const localDeck = flashcardDecks.find((d) => d.id === deckId) ?? null;
    const localReview = flashcardReviews.find((r) => r.id === `${deckId}:${studentId}`) ?? null;

    const [remoteDeck, setRemoteDeck] = useState<FlashcardDeck | null>(null);
    const [remoteReview, setRemoteReview] = useState<FlashcardReview | null>(null);
    const [loading, setLoading] = useState(isConnected);
    const [saveFailed, setSaveFailed] = useState(false);
    // Tracks a genuine fetch failure separately from "no deck exists" — swallowing the
    // rejection here previously collapsed both into the same deck-not-found UI, hiding the
    // fact that a retry (not a teacher re-assigning the deck) is what the student needs.
    const [fetchFailed, setFetchFailed] = useState(false);
    const [retryNonce, setRetryNonce] = useState(0);

    useEffect(() => {
        if (!isConnected || !deckId || !studentId) return;
        let cancelled = false;
        setLoading(true);
        setFetchFailed(false);
        Promise.all([fetchAssignedFlashcardDeck(deckId), fetchMyFlashcardReview(deckId, studentId)])
            .then(([deck, review]) => {
                if (cancelled) return;
                if (deck) setRemoteDeck(deck);
                if (review) setRemoteReview(review);
            })
            .catch(() => {
                // A local deck (below) can still cover this — only surfaced once we know
                // whether `deck` ends up null after this fetch fails.
                if (!cancelled) setFetchFailed(true);
            })
            .finally(() => !cancelled && setLoading(false));
        return () => {
            cancelled = true;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [deckId, studentId, isConnected, retryNonce]);

    const deck = remoteDeck ?? localDeck;
    const initialReview = remoteReview ?? localReview;
    // Frozen at first render of the session; live insights come from sessionStates.
    const [sessionStates, setSessionStates] = useState<Record<string, FlashcardCardState> | null>(null);
    const speechLang = (document.documentElement.lang || 'en').split('-')[0];

    const insights = useMemo(() => {
        if (!deck) return null;
        return computeDeckInsights(deck, {
            id: '',
            deckId: deck.id,
            /* v8 ignore next -- deck requires the deckId param, so studentId is always set here */
            studentId: studentId ?? '',
            cardStates: sessionStates ?? initialReview?.cardStates ?? {},
            updatedAt: '',
        });
    }, [deck, sessionStates, initialReview, studentId]);

    // A teacher previewing a student's portal must never overwrite that student's
    // real spaced-repetition state — only persist for the student themself (connected)
    // or in local mode, where the portal runs on the teacher's device by design.
    const isTeacherPreview = isConnected && settings.userRole !== 'student';
    const tour = usePageTourState('studyflash', {
        seenKey: `rm_flashcard_tour_seen_${studentId}`,
        autoRun: settings.userRole === 'student' && !loading && deck !== null,
    });

    function handleStatesChange(nextStates: Record<string, FlashcardCardState>) {
        setSessionStates(nextStates);
        if (isTeacherPreview || !deckId || !studentId) return;
        const review: FlashcardReview = {
            id: `${deckId}:${studentId}`,
            deckId,
            studentId,
            cardStates: nextStates,
            updatedAt: new Date().toISOString(),
        };
        if (isConnected) {
            saveFlashcardReviewAsStudent(review)
                .then((res) => setSaveFailed(!res.success))
                .catch(() => setSaveFailed(true));
        } else {
            saveFlashcardReview(review);
        }
    }

    return (
        <div style={{ minHeight: '100vh', background: 'var(--bg)', paddingBottom: 60 }}>
            <PageTour {...tour.tourProps} />
            <div
                data-tour="sf-header"
                style={{
                    background: 'var(--bg-elevated)',
                    borderBottom: '1px solid var(--border)',
                    padding: '20px 24px',
                }}
            >
                <div style={{ maxWidth: 820, margin: '0 auto' }}>
                    <Link
                        to={`/portal/${studentId}`}
                        className="btn btn-ghost btn-sm"
                        style={{ marginBottom: 8, display: 'inline-flex', minHeight: 44, alignItems: 'center' }}
                    >
                        <ArrowLeft size={15} /> {t('flashcards.back_to_portal')}
                    </Link>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                        <h1 style={{ margin: 0, fontSize: '1.3rem', fontWeight: 700 }}>
                            {deck?.name ?? t('flashcards.deck_title')}
                        </h1>
                        <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={tour.start}
                            style={{ minHeight: 44 }}
                        >
                            {t('tutorial.page_tour_button')}
                        </button>
                    </div>
                    {student && (
                        <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: 2 }}>
                            {student.name}
                        </div>
                    )}
                    <AccommodationBadges
                        readAloud={readAloud}
                        time={student?.timeAccommodation}
                        extraTimePercent={student?.extraTimePercent}
                        style={{ marginLeft: 0, marginTop: 4 }}
                    />
                </div>
            </div>

            <div style={{ maxWidth: 820, margin: '24px auto 0', padding: '0 24px' }}>
                {isTeacherPreview && (
                    <div className="text-sm" style={{ color: 'var(--accent-text)', fontWeight: 600, marginBottom: 12 }}>
                        {t('flashcards.teacher_preview_no_save')}
                    </div>
                )}
                {saveFailed && (
                    <div
                        className="text-sm"
                        style={{
                            color: 'var(--red-text)',
                            marginBottom: 12,
                            display: 'flex',
                            gap: 8,
                            alignItems: 'center',
                        }}
                    >
                        <AlertTriangle size={15} /> {t('flashcards.save_failed')}
                    </div>
                )}
                {loading ? (
                    <FlashcardCardSkeleton fullPage={false} />
                ) : !deck && fetchFailed ? (
                    <EmptyState icon={AlertTriangle} title={t('flashcards.deck_load_error')} titleLevel={2}>
                        <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => setRetryNonce((n) => n + 1)}
                        >
                            <RefreshCw size={14} /> {t('flashcards.retry_button')}
                        </button>
                    </EmptyState>
                ) : !deck ? (
                    <EmptyState title={t('flashcards.deck_not_found')} titleLevel={2} />
                ) : (
                    <>
                        {insights && (
                            <div
                                data-tour="sf-progress"
                                style={{
                                    background: 'var(--bg-elevated)',
                                    border: '1px solid var(--border)',
                                    borderRadius: 12,
                                    padding: '18px 20px',
                                    marginBottom: 20,
                                }}
                            >
                                <h2 style={{ margin: '0 0 12px', fontSize: '0.9rem' }}>
                                    {t('flashcards.my_progress_heading')}
                                </h2>
                                <FlashcardInsightsPanel insights={insights} deckKind={deck?.deckKind} />
                            </div>
                        )}
                        <div data-tour="sf-session">
                            <FlashcardStudySession
                                deck={deck}
                                initialStates={initialReview?.cardStates ?? {}}
                                onStatesChange={handleStatesChange}
                                readAloud={readAloud}
                                lang={speechLang}
                            />
                        </div>
                    </>
                )}
            </div>
        </div>
    );
}
