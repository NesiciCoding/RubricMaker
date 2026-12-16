import { useMemo, useState } from 'react';
import { isStudentPeerReview } from '../utils/coGradingModerationQueue';
import { peerAnalyticsPath, peerReviewPath } from '../utils/rubricPaths';
import { gradeStudentPath } from '../utils/gradingQueue';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, BarChart3, FileText, Search, UserRoundCheck } from 'lucide-react';
import Topbar from '../components/Layout/Topbar';
import PageTour from '../components/Tour/PageTour';
import { usePageTourState } from '../hooks/usePageTourState';
import { EmptyState } from '../components/ui/EmptyState';
import { useAssessment, useAuthoring, useClasses, useStudents } from '../context/AppContext';
import { useRubricPool } from '../hooks/useMaterialPool';
import { studentsForRubric } from '../utils/rubricRoster';
import { useHerePath } from '../hooks/useHerePath';
import { PeerReviewAssignPanel } from '../components/PeerReview/PeerReviewAssignPanel';

/**
 * Class-level entry into peer review: the rubric roster with who has reviewed whom and in which
 * round, so a whole class no longer means one student-profile visit per student.
 */
export default function PeerReviewRosterPage() {
    const { rubricId } = useParams<{ rubricId: string }>();
    const navigate = useNavigate();
    const herePath = useHerePath();
    const { t } = useTranslation();
    const tour = usePageTourState('peerroster');
    const { students } = useStudents();
    const { classes } = useClasses();
    const { rubrics: ownRubrics } = useAuthoring();
    const { peerReviews } = useAssessment();
    const { rubrics } = useRubricPool(ownRubrics);

    const [search, setSearch] = useState('');

    const rubric = rubrics.find((r) => r.id === rubricId);

    const roster = useMemo(
        () => (rubricId ? studentsForRubric(rubricId, students, classes) : []),
        [rubricId, students, classes]
    );
    const studentById = useMemo(() => new Map(students.map((s) => [s.id, s])), [students]);
    const classById = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);

    const rubricReviews = useMemo(
        () => peerReviews.filter((pr) => pr.rubricId === rubricId && isStudentPeerReview(pr)),
        [peerReviews, rubricId]
    );

    const reviewsByReviewee = useMemo(() => {
        const map = new Map<string, typeof peerReviews>();
        for (const pr of peerReviews) {
            if (!isStudentPeerReview(pr)) continue;
            if (pr.rubricId !== rubricId) continue;
            const list = map.get(pr.studentId) ?? [];
            list.push(pr);
            map.set(pr.studentId, list);
        }
        return map;
    }, [peerReviews, rubricId]);

    const visible = useMemo(() => {
        const q = search.trim().toLowerCase();
        if (!q) return roster;
        return roster.filter((s) => s.name.toLowerCase().includes(q));
    }, [roster, search]);

    if (!rubric) {
        return (
            <>
                <Topbar title={t('peerReviewRoster.not_found_title')} />
                <div className="page-content">
                    <EmptyState
                        icon={FileText}
                        title={t('peerReviewRoster.not_found_title')}
                        description={t('peerReviewRoster.not_found_hint')}
                        action={{
                            label: t('rubricQueue.back_to_rubrics'),
                            icon: ArrowLeft,
                            onClick: () => navigate('/rubrics'),
                        }}
                    />
                </div>
            </>
        );
    }

    return (
        <>
            <PageTour {...tour.tourProps} />
            <Topbar
                title={t('peerReviewRoster.title', { name: rubric.name })}
                actions={
                    <>
                        <button className="btn btn-ghost btn-sm" onClick={tour.start}>
                            {t('tutorial.page_tour_button')}
                        </button>
                        <Link to={`/rubrics/${rubric.id}`} className="btn btn-ghost btn-sm">
                            <ArrowLeft size={15} /> {t('rubricQueue.back_to_rubric')}
                        </Link>
                        <Link to={`/rubrics/${rubric.id}/grade`} className="btn btn-ghost btn-sm">
                            <UserRoundCheck size={15} /> {t('rubricQueue.title_short')}
                        </Link>
                        <Link
                            to={peerAnalyticsPath(rubric.id)}
                            className="btn btn-secondary btn-sm"
                            data-tour="prr-analytics"
                        >
                            <BarChart3 size={15} /> {t('peerReview.view_analytics')}
                        </Link>
                    </>
                }
            />
            <div className="page-content fade-in">
                <div data-tour={roster.length > 0 ? 'prr-assign' : undefined}>
                    {roster.length > 0 && (
                        <PeerReviewAssignPanel
                            rubricId={rubric.id}
                            roster={roster}
                            peerReviews={rubricReviews}
                            classById={classById}
                            studentById={studentById}
                            herePath={herePath}
                        />
                    )}
                    <div style={{ position: 'relative', maxWidth: 360, marginBottom: 16 }}>
                        <Search
                            size={15}
                            aria-hidden="true"
                            style={{
                                position: 'absolute',
                                left: 12,
                                top: '50%',
                                transform: 'translateY(-50%)',
                                color: 'var(--text-dim)',
                            }}
                        />
                        <input
                            type="search"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder={t('rubricQueue.search')}
                            aria-label={t('rubricQueue.search')}
                            style={{ paddingLeft: 36, width: '100%' }}
                        />
                    </div>
                </div>

                <div data-tour="prr-table">
                    {roster.length === 0 ? (
                        <EmptyState
                            icon={FileText}
                            title={t('rubricQueue.no_students')}
                            description={t('rubricQueue.no_students_hint')}
                        />
                    ) : (
                        <div style={{ overflowX: 'auto' }}>
                            <table className="data-table">
                                <thead>
                                    <tr>
                                        <th scope="col">{t('rubricQueue.col_student')}</th>
                                        <th scope="col">{t('rubricQueue.col_class')}</th>
                                        <th scope="col">{t('peerReviewRoster.col_rounds')}</th>
                                        <th scope="col">{t('peerReviewRoster.col_reviewers')}</th>
                                        <th scope="col">{t('common.actions')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {visible.map((s) => {
                                        const reviews = reviewsByReviewee.get(s.id) ?? [];
                                        const rounds = [...new Set(reviews.map((pr) => pr.round ?? 1))].sort(
                                            (a, b) => a - b
                                        );
                                        const reviewers = [
                                            ...new Set(reviews.map((pr) => pr.gradedBy ?? pr.studentId)),
                                        ];
                                        return (
                                            <tr key={s.id}>
                                                <td style={{ fontWeight: 500 }}>{s.name}</td>
                                                <td className="text-muted text-sm">
                                                    {classById.get(s.classId ?? '')?.name ?? '—'}
                                                </td>
                                                <td>
                                                    {rounds.length === 0 ? (
                                                        <span className="text-muted text-sm">—</span>
                                                    ) : (
                                                        <span className="text-sm">
                                                            {rounds
                                                                .map((n) => t('peerReview.round_n', { n }))
                                                                .join(', ')}
                                                        </span>
                                                    )}
                                                </td>
                                                <td>
                                                    {reviewers.length === 0 ? (
                                                        <span className="text-muted text-sm">
                                                            {t('peerReviewRoster.no_reviews')}
                                                        </span>
                                                    ) : (
                                                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                                            {reviewers.map((rid) => (
                                                                <Link
                                                                    key={rid}
                                                                    to={peerReviewPath(rubric.id, s.id, {
                                                                        reviewerId: rid,
                                                                        origin: herePath,
                                                                    })}
                                                                    className="badge badge-blue"
                                                                    style={{ textDecoration: 'none' }}
                                                                >
                                                                    {studentById.get(rid)?.name ??
                                                                        t('peerAnalytics.anonymous_reviewer')}
                                                                </Link>
                                                            ))}
                                                        </div>
                                                    )}
                                                </td>
                                                <td>
                                                    <Link
                                                        to={gradeStudentPath(rubric.id, s.id, herePath)}
                                                        className="btn btn-secondary btn-sm"
                                                    >
                                                        {t('peerReviewRoster.action_grade')}
                                                    </Link>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            </div>
        </>
    );
}
