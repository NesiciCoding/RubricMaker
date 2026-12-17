import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, ClipboardCheck, PenLine, UserCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Topbar from '../components/Layout/Topbar';
import PageTour from '../components/Tour/PageTour';
import { EmptyState } from '../components/ui/EmptyState';
import { useStoreSelector } from '../context/useStore';
import { useHerePath } from '../hooks/useHerePath';
import { usePageTourState } from '../hooks/usePageTourState';
import { DEFAULT_MODERATION_THRESHOLD_PERCENT } from '../utils/coGradingModerationQueue';
import { formatDate } from '../utils/dateFormat';
import { findToGradeWork, groupToGrade, toGradePath, type ToGradeGroup } from '../utils/toGrade';

const ALL_CLASSES = '';

export default function ToGradePage() {
    const { t, i18n } = useTranslation();
    const tour = usePageTourState('tograde');
    const herePath = useHerePath();
    const data = useStoreSelector((s) => ({
        students: s.students,
        classes: s.classes,
        rubrics: s.rubrics,
        studentRubrics: s.studentRubrics,
        peerReviews: s.peerReviews,
        tests: s.tests,
        studentTests: s.studentTests,
        essayAssignments: s.essayAssignments,
        essaySubmissions: s.essaySubmissions,
        settings: s.settings,
    }));
    const [classId, setClassId] = useState(ALL_CLASSES);

    const students = useMemo(() => data.students.filter((s) => !s.archivedAt), [data.students]);
    const inClass = useMemo(() => {
        if (classId === ALL_CLASSES) return students;
        return students.filter((s) => s.classId === classId);
    }, [students, classId]);

    const work = useMemo(() => {
        const ids = new Set(inClass.map((s) => s.id));
        return findToGradeWork(
            {
                ...data,
                moderationThresholdPercent:
                    data.settings.moderationThresholdPercent ?? DEFAULT_MODERATION_THRESHOLD_PERCENT,
            },
            (studentId) => ids.has(studentId)
        );
    }, [data, inClass]);
    const groups = useMemo(() => groupToGrade(work.items), [work]);

    const moderation = useMemo(() => {
        const byRubric = new Map<string, number>();
        for (const item of work.disputes) byRubric.set(item.rubricId, (byRubric.get(item.rubricId) ?? 0) + 1);
        return [...byRubric].map(([rubricId, count]) => ({
            rubricId,
            count,
            title: data.rubrics.find((r) => r.id === rubricId)?.name ?? rubricId,
        }));
    }, [work, data.rubrics]);

    const studentName = (id: string) => students.find((s) => s.id === id)?.name ?? id;
    const date = (iso: string) => formatDate(iso, i18n.language);
    const essayGroups = groups.filter((g) => g.kind === 'essay');
    const testGroups = groups.filter((g) => g.kind === 'test');

    function renderGroup(group: ToGradeGroup) {
        return (
            <li key={group.key} className="card" style={{ padding: 14 }}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, marginBottom: 8 }}>
                    <h3 style={{ margin: 0, fontSize: '0.95rem' }}>
                        {group.title}{' '}
                        <span className="text-muted text-xs" style={{ fontWeight: 600 }}>
                            {t('toGrade.waiting_count', { count: group.items.length })}
                        </span>
                    </h3>
                    {group.kind === 'test' && group.items[0].testId && (
                        <Link
                            to={`/tests/${group.items[0].testId}/grade`}
                            className="text-xs"
                            style={{ marginLeft: 'auto', fontWeight: 600, color: 'var(--accent-text)' }}
                        >
                            {t('tests.scoreSheet.grade_queue_action')}
                            <span className="sr-only">: {group.title}</span>
                        </Link>
                    )}
                </div>
                <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column' }}>
                    {group.items.map((item) => (
                        <li key={`${item.studentId}_${item.studentTestId ?? ''}`}>
                            <Link
                                to={toGradePath(item, herePath)}
                                className="hoverable"
                                style={{
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    gap: 12,
                                    padding: '6px 8px',
                                    borderRadius: 8,
                                    color: 'var(--text)',
                                    textDecoration: 'none',
                                }}
                            >
                                <span style={{ fontWeight: 600 }}>{studentName(item.studentId)}</span>
                                <span className="text-muted text-xs">
                                    {t('toGrade.handed_in', { date: date(item.submittedAt) })}
                                </span>
                            </Link>
                        </li>
                    ))}
                </ul>
            </li>
        );
    }

    function renderSection(id: string, title: string, icon: typeof PenLine, sectionGroups: ToGradeGroup[]) {
        if (sectionGroups.length === 0) return null;
        const Icon = icon;
        return (
            <section aria-labelledby={id} style={{ marginBottom: 24 }}>
                <h2 id={id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '1.05rem' }}>
                    <Icon size={18} aria-hidden="true" /> {title}
                </h2>
                <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 12 }}>
                    {sectionGroups.map(renderGroup)}
                </ul>
            </section>
        );
    }

    return (
        <>
            <PageTour {...tour.tourProps} />
            <Topbar
                title={t('toGrade.title')}
                actions={
                    <button className="btn btn-ghost btn-sm" onClick={tour.start}>
                        {t('tutorial.page_tour_button')}
                    </button>
                }
            />
            <div className="page-content fade-in">
                <div data-tour="tg-summary">
                    <p className="text-muted" style={{ marginTop: 0 }}>
                        {t('toGrade.intro')}
                    </p>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 20, flexWrap: 'wrap' }}>
                        <label htmlFor="to-grade-class" className="text-sm" style={{ fontWeight: 600 }}>
                            {t('toGrade.class_filter')}
                        </label>
                        <select
                            id="to-grade-class"
                            className="input"
                            style={{ width: 'auto' }}
                            value={classId}
                            onChange={(e) => setClassId(e.target.value)}
                        >
                            <option value={ALL_CLASSES}>{t('toGrade.all_classes')}</option>
                            {data.classes.map((c) => (
                                <option key={c.id} value={c.id}>
                                    {c.name}
                                </option>
                            ))}
                        </select>
                        <span className="text-muted text-sm" role="status">
                            {t('toGrade.total', { count: work.total })}
                        </span>
                    </div>
                </div>

                <div data-tour="tg-sections">
                    {work.total === 0 ? (
                        <EmptyState
                            icon={CheckCircle2}
                            title={t('toGrade.empty_title')}
                            titleLevel={2}
                            description={t('toGrade.empty_desc')}
                        />
                    ) : (
                        <>
                            {renderSection('to-grade-essays', t('toGrade.section_essays'), PenLine, essayGroups)}
                            {renderSection('to-grade-tests', t('toGrade.section_tests'), ClipboardCheck, testGroups)}
                            {moderation.length > 0 && (
                                <section
                                    data-tour="tg-moderation"
                                    aria-labelledby="to-grade-moderation"
                                    style={{ marginBottom: 24 }}
                                >
                                    <h2
                                        id="to-grade-moderation"
                                        style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '1.05rem' }}
                                    >
                                        <UserCheck size={18} aria-hidden="true" /> {t('toGrade.section_moderation')}
                                    </h2>
                                    <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
                                        {moderation.map((m) => (
                                            <li key={m.rubricId}>
                                                <Link
                                                    to="/second-marking"
                                                    className="card hoverable"
                                                    style={{
                                                        display: 'flex',
                                                        justifyContent: 'space-between',
                                                        gap: 12,
                                                        padding: 14,
                                                        color: 'var(--text)',
                                                        textDecoration: 'none',
                                                    }}
                                                >
                                                    <span style={{ fontWeight: 600 }}>{m.title}</span>
                                                    <span className="text-muted text-xs">
                                                        {t('toGrade.disputed_count', { count: m.count })}
                                                    </span>
                                                </Link>
                                            </li>
                                        ))}
                                    </ul>
                                </section>
                            )}
                        </>
                    )}
                </div>
            </div>
        </>
    );
}
