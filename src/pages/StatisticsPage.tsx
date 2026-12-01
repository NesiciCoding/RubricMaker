import React, { useState, useMemo, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import {
    TrendingUp,
    Users,
    BookOpen,
    Download,
    Maximize2,
    Printer,
    ChevronDown,
    ChevronUp,
    SlidersHorizontal,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BLOOM_LEVELS } from '../data/bloomsTaxonomy';
import { IB_ATTRIBUTES } from '../data/ibLearnerProfile';
import { SLO_KERNDOELEN } from '../data/sloKerndoelen';
import { aggregateFrameworkScores } from '../utils/frameworkAggregator';
import { getVocabThemeCategories } from '../data/vocabThemes';
import BloomsPyramidChart from '../components/Statistics/BloomsPyramidChart';
import FrameworkRoseChart from '../components/Statistics/FrameworkRoseChart';
import Papa from 'papaparse';
import { CSV_UNPARSE_OPTIONS } from '../utils/csvOptions';
import { downloadCsv, uniqueColumnLabels } from '../utils/csvDownload';
import { saveAs } from 'file-saver';
import Topbar from '../components/Layout/Topbar';
import PageTour from '../components/Tour/PageTour';
import { getStatisticsTourSteps } from '../data/TutorialSteps';
import ClassFilterChips from '../components/ui/ClassFilterChips';
import { useSettings } from '../context/AppContext';
import { useStoreSelector } from '../context/useStore';
import { useRubricPool, useTestPool } from '../hooks/useMaterialPool';
import {
    calcGradeSummary,
    calcClassStats,
    calcEntryPoints,
    criterionMaxPointsOrOne,
    criterionPercentage,
    type GradeSummary,
} from '../utils/gradeCalc';
import { sanitizeFilename } from '../utils/exportDataPrep';
import type { StudentRubric, Student, Rubric, RubricCriterion, VoTrack, SchoolYear, StudentTest, Test } from '../types';
import { VO_TRACKS, getClassVoTracks } from '../data/voTracks';
import { SCHOOL_YEAR_LABELS, getAvailableSchoolYears, getClassYears } from '../data/schoolYears';
import {
    calcTestMaxPoints,
    calcStudentTestRawPoints,
    calcTestPercentage,
    withAskedQuestionSnapshots,
} from '../utils/testCalc';
import { getClassGoalScores } from '../utils/learningGoalsAggregator';
import { getClassWeakWritingCriteria } from '../utils/writingTrendAggregator';
import { ClassWritingTrendsCard } from '../components/Essay/WritingTrendsCard';
import LearningGoalChart from '../components/Statistics/LearningGoalChart';
import CriterionRadarChart, { type CriterionRadarDataPoint } from '../components/Statistics/CriterionRadarChart';
import ScoreHistogram from '../components/Statistics/ScoreHistogram';
import CriterionHeatmap from '../components/Statistics/CriterionHeatmap';
import ClassTrendChart from '../components/Statistics/ClassTrendChart';
import ProfileTimelineChart from '../components/Statistics/ProfileTimelineChart';
import StatsCustomizeModal from '../components/Statistics/StatsCustomizeModal';
import StatsQueryPanel from '../components/Statistics/StatsQueryPanel';
import { collectAssessmentRecords } from '../utils/statsQuery';
import { isSectionVisible } from '../utils/statsSections';
import { buildAssessmentTrend, buildStudentTimeline, scoredTestResults } from '../utils/assessmentTimeline';
import { formatShortDate } from '../utils/dateInput';
import MultiClassTrendChart from '../components/Statistics/MultiClassTrendChart';
import EloProgressChart from '../components/Statistics/EloProgressChart';
import { buildEloProgress } from '../utils/eloProgressAggregator';
import { compareClasses, buildMultiClassTrend, getInsights } from '../utils/classComparisonAggregator';
import { ChartSkeleton } from '../components/ui/Skeleton';
import { STATS_PRESETS, type PresetChartPoint } from '../utils/statsChartPresets';
import { liveStudentRubrics, rubricGradesInScope } from '../utils/liveStudentRubrics';
import { EmptyState } from '../components/ui/EmptyState';
import RubricQualityCard from '../components/Statistics/RubricQualityCard';

const STUDENT_COLORS = ['var(--purple)', 'var(--green)', 'var(--yellow)', 'var(--red)'];
const NO_STUDENT_TESTS: StudentTest[] = [];

function exportChartAsPng(containerRef: React.RefObject<HTMLDivElement | null>, filename: string) {
    /* v8 ignore next -- every export button renders alongside a chart container with an svg */
    if (!containerRef.current) return;
    const svg = containerRef.current.querySelector('svg');
    /* v8 ignore next -- every export button renders alongside a chart container with an svg */
    if (!svg) return;
    const svgData = new XMLSerializer().serializeToString(svg);
    const svgBlob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = svg.clientWidth || 600;
        canvas.height = svg.clientHeight || 420;
        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0);
        URL.revokeObjectURL(url);
        canvas.toBlob((blob) => {
            if (blob) saveAs(blob, filename);
        }, 'image/png');
    };
    img.src = url;
}

export default function StatisticsPage() {
    // Data via the selector store: re-renders only when a slice this page renders changes.
    const {
        students: allStudents,
        studentRubrics: allStudentRubrics,
        classes,
        rubrics: ownRubrics,
        gradeScales,
        tests: ownTests,
        studentTests,
        standardMasteryTargets,
        essayAssignments,
        settings,
    } = useStoreSelector((s) => ({
        students: s.students,
        studentRubrics: s.studentRubrics,
        classes: s.classes,
        rubrics: s.rubrics,
        gradeScales: s.gradeScales,
        tests: s.tests,
        studentTests: s.studentTests,
        standardMasteryTargets: s.standardMasteryTargets,
        essayAssignments: s.essayAssignments,
        settings: s.settings,
    }));
    // Statistics and rubric filters/pickers also cover colleague rubrics/tests used in a
    // co-taught class, not just the teacher's own library.
    const { rubrics } = useRubricPool(ownRubrics);
    const { tests } = useTestPool(ownTests);
    const students = useMemo(() => allStudents.filter((s) => !s.archivedAt), [allStudents]);
    const studentRubrics = useMemo(
        () => liveStudentRubrics(allStudentRubrics, students, rubrics),
        [allStudentRubrics, students, rubrics]
    );
    const { updateSettings } = useSettings();

    const { t, i18n } = useTranslation();
    const lang = i18n.language.startsWith('nl') ? 'nl' : 'en';

    // ── View mode ────────────────────────────────────────────────────────────
    const [tourRun, setTourRun] = useState(false);
    const statsTourSteps = useMemo(() => getStatisticsTourSteps(t), [t]);
    const [viewMode, setViewMode] = useState<'rubric' | 'student' | 'compare' | 'query'>('rubric');
    const [customizeOpen, setCustomizeOpen] = useState(false);
    const show = (id: string) => isSectionVisible(settings.statisticsHiddenSections, id);
    const trendIncludeTests = settings.statisticsTrendIncludeTests ?? true;
    const trendStudentTests = trendIncludeTests ? studentTests : NO_STUDENT_TESTS;

    // ── Track / year filters (shared across rubric + compare modes) ───────────
    const [filterTrack, setFilterTrack] = useState<VoTrack | 'all'>('all');
    const [filterYear, setFilterYear] = useState<SchoolYear | 'all'>('all');

    const yearOptions = useMemo(() => getAvailableSchoolYears(classes), [classes]);
    const hasClassTracks = useMemo(() => classes.some((c) => getClassVoTracks(c).length > 0), [classes]);

    const filteredClasses = useMemo(
        () =>
            classes.filter((c) => {
                // A heterogeneous class counts as matching any track/year it teaches.
                if (filterTrack !== 'all' && !getClassVoTracks(c).includes(filterTrack)) return false;
                if (filterYear !== 'all' && !getClassYears(c).includes(filterYear)) return false;
                return true;
            }),
        [classes, filterTrack, filterYear]
    );

    // ponytail: charts render synchronously; defer one frame so the controls paint
    // first and the heavy Recharts/aggregation work doesn't block the shell.
    const [chartsReady, setChartsReady] = useState(false);
    useEffect(() => {
        setChartsReady(false);
        const id = requestAnimationFrame(() => setChartsReady(true));
        return () => cancelAnimationFrame(id);
    }, [viewMode, filterTrack, filterYear]);

    // ── Deep-linked selections ────────────────────────────────────────────────
    // The rubric card, editor and grading queue link here with ?rubric= (and ?class=), so the page
    // opens on the material the teacher was looking at instead of the library's first rubric.
    const [searchParams] = useSearchParams();
    const rubricParam = searchParams.get('rubric');
    const classParam = searchParams.get('class');

    // ── Compare mode state ────────────────────────────────────────────────────
    const [compareClassIds, setCompareClassIds] = useState<string[]>([]);
    const [compareRubricId, setCompareRubricId] = useState(rubricParam ?? rubrics[0]?.id ?? '');
    const [insightsOpen, setInsightsOpen] = useState(false);

    // ── Rubric view state ─────────────────────────────────────────────────────
    const [selectedRubricId, setSelectedRubricId] = useState(rubricParam ?? rubrics[0]?.id ?? '');
    const [selectedClassId, setSelectedClassId] = useState<string>(classParam ?? settings.activeClassId ?? 'all');
    // useRubricPool's colleague rubrics arrive asynchronously, after these states' initial values
    // are already locked in — a co-teacher with no own rubrics would otherwise be stuck on ''
    // forever, even once their only selectable rubric (a colleague's) loads. Recomputed every render.
    const activeRubricId = rubrics.some((r) => r.id === selectedRubricId) ? selectedRubricId : (rubrics[0]?.id ?? '');
    const activeCompareRubricId = rubrics.some((r) => r.id === compareRubricId)
        ? compareRubricId
        : (rubrics[0]?.id ?? '');

    const classWritingWeak = useMemo(() => {
        if (selectedClassId === 'all') return [];
        const ids = students.filter((s) => s.classId === selectedClassId).map((s) => s.id);
        return getClassWeakWritingCriteria(ids, studentRubrics, rubrics, essayAssignments);
    }, [selectedClassId, students, studentRubrics, rubrics, essayAssignments]);

    // An explicit ?class= seeds the initial selection only: the Topbar selector still drives the page
    // afterwards, so picking another class updates charts and CSV exports instead of being ignored
    // for the rest of the visit.
    const classParamConsumed = useRef(!classParam);
    useEffect(() => {
        if (!classParamConsumed.current) {
            classParamConsumed.current = true;
            return;
        }
        setSelectedClassId(settings.activeClassId ?? 'all');
    }, [settings.activeClassId]);

    function handleSelectedClassChange(classId: string) {
        setSelectedClassId(classId);
        updateSettings({ activeClassId: classId === 'all' ? undefined : classId });
    }

    // Sync selections when track/year filter removes previously selected classes
    useEffect(() => {
        const visibleIds = new Set(filteredClasses.map((c) => c.id));
        setSelectedClassId((prev) => (prev === 'all' || visibleIds.has(prev) ? prev : 'all'));
        setCompareClassIds((prev) => prev.filter((id) => visibleIds.has(id)));
    }, [filteredClasses]);
    const [expandedHeatmapStudentId, setExpandedHeatmapStudentId] = useState<string | null>(null);

    // ── Student view state ────────────────────────────────────────────────────
    const [selectedStudentId, setSelectedStudentId] = useState<string>('');
    const [studentViewClassId, setStudentViewClassId] = useState<string>('all');
    const [selectedStudentRubricId, setSelectedStudentRubricId] = useState('');
    const [comparedStudentIds, setComparedStudentIds] = useState<string[]>([]);

    // ── Fullscreen state ──────────────────────────────────────────────────────
    const [criterionFullscreen, setCriterionFullscreen] = useState(false);
    const criterionChartRef = useRef<HTMLDivElement>(null);

    // Close fullscreen on Escape
    useEffect(() => {
        if (!criterionFullscreen) return;
        const handler = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setCriterionFullscreen(false);
        };
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, [criterionFullscreen]);

    // Reset per-rubric/comparison state when student changes
    useEffect(() => {
        setSelectedStudentRubricId('');
        setComparedStudentIds([]);
    }, [selectedStudentId]);

    // ── Persisted chart preferences (on-screen toggles) ──────────────────────
    const criterionChartType = settings.statisticsCriterionChartType ?? 'bar';
    const distributionMode = settings.statisticsDistributionMode ?? 'letter';
    const excludeNHI = settings.statisticsExcludeNotHandedIn ?? false;

    // ── Rubric view data ──────────────────────────────────────────────────────
    const rubric = rubrics.find((r) => r.id === activeRubricId);
    const scaleId = rubric?.gradeScaleId ?? settings.defaultGradeScaleId;
    const scale = scaleId === 'none' ? null : (gradeScales.find((g) => g.id === scaleId) ?? gradeScales[0]);

    const nhiCount = useMemo(() => {
        if (!rubric) return 0;
        return rubricGradesInScope(studentRubrics, rubric.id, students, { classId: selectedClassId }).filter(
            (sr) => sr.notHandedIn
        ).length;
    }, [rubric, studentRubrics, students, selectedClassId]);

    const filteredRubricStudentRubrics = useMemo(() => {
        if (!rubric) return [];
        return rubricGradesInScope(studentRubrics, rubric.id, students, {
            classId: selectedClassId,
            excludeNotHandedIn: excludeNHI,
        });
    }, [rubric, studentRubrics, selectedClassId, students, excludeNHI]);

    const summaries = useMemo(() => {
        if (!rubric) return [];
        return filteredRubricStudentRubrics.map((sr) => calcGradeSummary(sr, rubric.criteria, scale, rubric));
    }, [rubric, filteredRubricStudentRubrics, scale]);

    const stats = useMemo(() => calcClassStats(summaries, scale), [summaries, scale]);

    const criterionStats = useMemo(() => {
        if (!rubric) return [];
        return rubric.criteria.map((c) => {
            const scores = filteredRubricStudentRubrics.map((sr) => {
                const entry = sr.entries.find((e) => e.criterionId === c.id);
                if (!entry) return 0;
                return calcEntryPoints(entry, c);
            });
            const max = criterionMaxPointsOrOne(c);
            const avg = scores.length > 0 ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
            return { name: c.title, avg: parseFloat(((avg / max) * 100).toFixed(1)), max };
        });
    }, [rubric, filteredRubricStudentRubrics]);

    const bloomsData = useMemo(() => {
        const inCriteria = rubric?.criteria.some((c) =>
            c.frameworkDescriptors?.some((fd) => fd.framework === 'blooms')
        );
        const inSnapshots = filteredRubricStudentRubrics.some((sr) =>
            sr.rubricSnapshot?.criteria.some((c) => c.frameworkDescriptors?.some((fd) => fd.framework === 'blooms'))
        );
        if (!inCriteria && !inSnapshots) return null;
        /* v8 ignore start -- criteria is required on Rubric; a missing rubric is caught by the guard above */
        return aggregateFrameworkScores('blooms', filteredRubricStudentRubrics, rubric?.criteria ?? []);
        /* v8 ignore stop */
    }, [rubric, filteredRubricStudentRubrics]);

    const ibData = useMemo(() => {
        const inCriteria = rubric?.criteria.some((c) => c.frameworkDescriptors?.some((fd) => fd.framework === 'ib'));
        const inSnapshots = filteredRubricStudentRubrics.some((sr) =>
            sr.rubricSnapshot?.criteria.some((c) => c.frameworkDescriptors?.some((fd) => fd.framework === 'ib'))
        );
        if (!inCriteria && !inSnapshots) return null;
        /* v8 ignore start -- criteria is required on Rubric; a missing rubric is caught by the guard above */
        return aggregateFrameworkScores('ib', filteredRubricStudentRubrics, rubric?.criteria ?? []);
        /* v8 ignore stop */
    }, [rubric, filteredRubricStudentRubrics]);

    const sloData = useMemo(() => {
        const inCriteria = rubric?.criteria.some((c) => c.frameworkDescriptors?.some((fd) => fd.framework === 'slo'));
        const inSnapshots = filteredRubricStudentRubrics.some((sr) =>
            sr.rubricSnapshot?.criteria.some((c) => c.frameworkDescriptors?.some((fd) => fd.framework === 'slo'))
        );
        if (!inCriteria && !inSnapshots) return null;
        /* v8 ignore start -- criteria is required on Rubric; a missing rubric is caught by the guard above */
        return aggregateFrameworkScores('slo', filteredRubricStudentRubrics, rubric?.criteria ?? []);
        /* v8 ignore stop */
    }, [rubric, filteredRubricStudentRubrics]);

    const vocabThemeCategories = settings.vocabThemes;
    const vocabData = useMemo(() => {
        const hasVocab = (c: { frameworkDescriptors?: { framework: string }[] }) =>
            c.frameworkDescriptors?.some((fd) => fd.framework === 'vocab');
        const inCriteria = rubric?.criteria.some(hasVocab);
        const inSnapshots = filteredRubricStudentRubrics.some((sr) => sr.rubricSnapshot?.criteria.some(hasVocab));
        if (!inCriteria && !inSnapshots) return null;
        /* v8 ignore start -- criteria is required on Rubric; a missing rubric is caught by the guard above */
        return aggregateFrameworkScores(
            'vocab',
            filteredRubricStudentRubrics,
            rubric?.criteria ?? [],
            getVocabThemeCategories(vocabThemeCategories)
        );
        /* v8 ignore stop */
    }, [rubric, filteredRubricStudentRubrics, vocabThemeCategories]);

    const classGoals = useMemo(() => {
        if (selectedClassId === 'all') return [];
        const cls = classes.find((c) => c.id === selectedClassId);
        return getClassGoalScores(
            selectedClassId,
            students,
            studentRubrics,
            rubrics,
            standardMasteryTargets,
            cls?.year,
            cls?.voTrack
        );
    }, [selectedClassId, students, studentRubrics, rubrics, classes, standardMasteryTargets]);

    const classTrendData = useMemo(() => {
        if (selectedClassId === 'all') return [];
        const classStudentIds = new Set(students.filter((s) => s.classId === selectedClassId).map((s) => s.id));
        return buildAssessmentTrend((id) => classStudentIds.has(id), {
            studentRubrics,
            rubrics,
            gradeScales,
            studentTests: trendStudentTests,
            tests,
        });
    }, [selectedClassId, rubrics, studentRubrics, students, gradeScales, trendStudentTests, tests]);

    // ── Compare mode data ─────────────────────────────────────────────────────
    const compareRubric = rubrics.find((r) => r.id === activeCompareRubricId);
    const compareScale = compareRubric
        ? compareRubric.gradeScaleId === 'none'
            ? null
            : (gradeScales.find((g) => g.id === compareRubric.gradeScaleId) ?? gradeScales[0])
        : null;

    const comparisonResults = useMemo(() => {
        if (!compareRubric || compareClassIds.length === 0) return [];
        return compareClasses(
            compareClassIds,
            activeCompareRubricId,
            studentRubrics,
            students,
            classes,
            compareRubric,
            compareScale
        );
    }, [compareClassIds, activeCompareRubricId, studentRubrics, students, classes, compareRubric, compareScale]);

    const comparisonCriterionGap = useMemo(() => {
        if (comparisonResults.length < 2 || !compareRubric) return [];
        return compareRubric.criteria.map((c) => {
            const point: Record<string, number | string> = { name: c.title };
            for (const r of comparisonResults) {
                /* v8 ignore next -- compareClasses always computes criterionAvgs for every criterion of the rubric */
                point[r.classId] = r.criterionAvgs[c.id] ?? 0;
            }
            return point;
        });
    }, [comparisonResults, compareRubric]);

    const multiTrendData = useMemo(() => {
        if (compareClassIds.length === 0) return [];
        return buildMultiClassTrend(
            compareClassIds,
            classes,
            studentRubrics,
            students,
            rubrics,
            gradeScales,
            tests,
            trendStudentTests
        );
    }, [compareClassIds, classes, studentRubrics, students, rubrics, gradeScales, tests, trendStudentTests]);

    const classNamesMap = useMemo(() => {
        const map: Record<string, string> = {};
        for (const c of classes) map[c.id] = c.name;
        return map;
    }, [classes]);

    const insights = useMemo(
        () => (compareRubric ? getInsights(comparisonResults, compareRubric.criteria) : []),
        [comparisonResults, compareRubric]
    );

    const CLASS_COMPARE_COLORS = [
        'var(--accent)',
        'var(--purple, #a855f7)',
        'var(--green, #22c55e)',
        'var(--yellow, #eab308)',
    ];

    const tableData = useMemo(() => {
        if (!rubric) return [];
        const data = filteredRubricStudentRubrics
            .map((sr) => {
                const student = students.find((s) => s.id === sr.studentId);
                const r = sr.rubricSnapshot || rubric;
                const summary = calcGradeSummary(sr, r.criteria, scale, r);
                return { sr, student, summary };
            })
            .filter(
                (d): d is { sr: StudentRubric; student: Student; summary: GradeSummary } => !!d.student && !!d.summary
            );

        return data.sort((a, b) => a.student.name.toLowerCase().localeCompare(b.student.name.toLowerCase()));
    }, [rubric, filteredRubricStudentRubrics, students, scale]);

    const heatmapScores = useMemo(() => {
        if (!rubric) return {};
        const result: Record<string, Record<string, number>> = {};
        tableData.forEach(({ sr, student }) => {
            result[student.id] = {};
            rubric.criteria.forEach((c) => {
                const entry = sr.entries.find((e) => e.criterionId === c.id);
                result[student.id][c.id] = parseFloat(criterionPercentage(entry, c).toFixed(1));
            });
        });
        return result;
    }, [tableData, rubric]);

    // ── Student view data ─────────────────────────────────────────────────────
    const studentViewTableData = useMemo(() => {
        if (viewMode !== 'student' || !selectedStudentId) return [];
        return studentRubrics
            .filter((sr) => sr.studentId === selectedStudentId)
            .map((sr) => {
                const liveR = rubrics.find((r) => r.id === sr.rubricId);
                const r = sr.rubricSnapshot || liveR;
                if (!r) return null;
                const gScaleId = r.gradeScaleId ?? settings.defaultGradeScaleId;
                const gScale =
                    gScaleId === 'none' ? null : (gradeScales.find((g) => g.id === gScaleId) ?? gradeScales[0]);
                const summary = calcGradeSummary(sr, r.criteria, gScale, r);
                return { sr, rubric: r, summary };
            })
            .filter((d): d is { sr: StudentRubric; rubric: Rubric; summary: GradeSummary } => !!d);
    }, [viewMode, selectedStudentId, studentRubrics, rubrics, gradeScales, settings.defaultGradeScaleId]);

    // Test results for the selected student
    const studentTestData = useMemo(() => {
        if (viewMode !== 'student' || !selectedStudentId) return [];
        return studentTests
            .filter((st) => st.studentId === selectedStudentId && (st.status === 'submitted' || st.status === 'graded'))
            .map((st) => {
                const test = tests.find((t) => t.id === st.testId);
                if (!test) return null;
                // A generator-engine (27.1) run's max points is scoped to the questions that
                // particular student was actually asked, not a shared test-wide total.
                const scoredTest = withAskedQuestionSnapshots(test, st);
                const maxPts = calcTestMaxPoints(scoredTest);
                const rawPts = st.rawTotalPoints ?? calcStudentTestRawPoints(scoredTest, st.answers);
                const effective = rawPts + (st.adjustmentPoints ?? 0);
                const pct = calcTestPercentage(effective, maxPts);
                return { st, test, rawPts, effective, maxPts, pct };
            })
            .filter(
                (
                    d
                ): d is {
                    st: StudentTest;
                    test: Test;
                    rawPts: number;
                    effective: number;
                    maxPts: number;
                    pct: number;
                } => d !== null
            );
    }, [viewMode, selectedStudentId, studentTests, tests]);

    // Rubric grades and graded tests on one timeline, so progress isn't judged from rubrics alone
    const studentProgressTimeline = useMemo(() => {
        if (viewMode !== 'student' || !selectedStudentId) return [];
        return buildStudentTimeline(
            studentViewTableData
                .filter(({ sr }) => !!sr.gradedAt)
                .map(({ sr, rubric: r, summary }) => ({
                    id: sr.id,
                    name: r.name,
                    date: sr.gradedAt!,
                    score: parseFloat(summary.modifiedPercentage.toFixed(1)),
                })),
            scoredTestResults(
                trendStudentTests.filter((st) => st.studentId === selectedStudentId),
                tests
            )
        ).map((e) => ({ ...e, dateStr: formatShortDate(e.date, i18n.language) }));
    }, [viewMode, selectedStudentId, studentViewTableData, trendStudentTests, tests, i18n.language]);

    // Every rubric grade and graded test, flattened for the advanced query builder
    const queryRecords = useMemo(() => {
        if (viewMode !== 'query') return [];
        const visibleClassIds = new Set(filteredClasses.map((c) => c.id));
        return collectAssessmentRecords({
            students: students.filter((s) => visibleClassIds.has(s.classId)),
            classes,
            studentRubrics,
            rubrics,
            gradeScales,
            studentTests,
            tests,
            excludeNotHandedIn: excludeNHI,
        });
    }, [
        viewMode,
        filteredClasses,
        students,
        classes,
        studentRubrics,
        rubrics,
        gradeScales,
        studentTests,
        tests,
        excludeNHI,
    ]);

    // Elo-scaled CEFR progression across the selected student's placement-test attempts (roadmap Phase 25.5)
    const eloProgressPoints = useMemo(() => {
        if (viewMode !== 'student' || !selectedStudentId) return [];
        return buildEloProgress(
            studentTests.filter((st) => st.studentId === selectedStudentId),
            tests
        );
    }, [viewMode, selectedStudentId, studentTests, tests]);

    // Class-level test averages (for the rubric view)
    const classTestAverages = useMemo(() => {
        if (viewMode !== 'rubric' || !selectedClassId) return [];
        const classStudentIds = new Set(students.filter((s) => s.classId === selectedClassId).map((s) => s.id));
        return tests
            .map((test) => {
                const submissions = studentTests.filter(
                    (st) =>
                        st.testId === test.id &&
                        classStudentIds.has(st.studentId) &&
                        (st.status === 'submitted' || st.status === 'graded')
                );
                if (submissions.length === 0) return null;
                const avgPct =
                    submissions.reduce((sum, st) => {
                        const scoredTest = withAskedQuestionSnapshots(test, st);
                        const raw = st.rawTotalPoints ?? calcStudentTestRawPoints(scoredTest, st.answers);
                        const effective = raw + (st.adjustmentPoints ?? 0);
                        return sum + calcTestPercentage(effective, calcTestMaxPoints(scoredTest));
                    }, 0) / submissions.length;
                return { test, avgPct: parseFloat(avgPct.toFixed(1)), submittedCount: submissions.length };
            })
            .filter((d): d is { test: Test; avgPct: number; submittedCount: number } => d !== null);
    }, [viewMode, selectedClassId, tests, studentTests, students]);

    // Chart-ready shape for the bar chart below — memoized so BarChart (which compares its
    // `data` prop by reference) doesn't see a new array on every render of this already-memoized
    // source.
    const classTestAverageChartData = useMemo(
        () => classTestAverages.map((d) => ({ name: d.test.name, avg: d.avgPct, n: d.submittedCount })),
        [classTestAverages]
    );

    // ── Custom Views (Statistics preset gallery) ──────────────────────────────
    const presetData = useMemo<Record<string, PresetChartPoint[]>>(
        () => ({
            criterionAverages: criterionStats.map((c) => ({ name: c.name, value: c.avg })),
            gradeDistribution: stats.distribution.map((d) => ({ name: d.label, value: d.count })),
            testAverages: classTestAverages.map((d) => ({ name: d.test.name, value: d.avgPct })),
        }),
        [criterionStats, stats.distribution, classTestAverages]
    );
    const visiblePresetIds = settings.statsVisiblePresetIds ?? STATS_PRESETS.map((p) => p.id);
    const presetContainerRefs = useRef<Map<string, HTMLDivElement | null>>(new Map());
    function toggleVisiblePreset(id: string) {
        const next = visiblePresetIds.includes(id)
            ? visiblePresetIds.filter((p) => p !== id)
            : [...visiblePresetIds, id];
        updateSettings({ statsVisiblePresetIds: next });
    }

    // Students graded on the selected rubric (for multi-student comparison chips)
    const rubricPeers = useMemo(() => {
        if (!selectedStudentRubricId || !selectedStudentId) return [];
        const sr = studentRubrics.find((s) => s.id === selectedStudentRubricId);
        /* v8 ignore next -- the rubric select only offers ids of existing submissions */
        if (!sr) return [];
        return studentRubrics
            .filter((s) => s.rubricId === sr.rubricId && s.studentId !== selectedStudentId)
            .map((s) => students.find((st) => st.id === s.studentId))
            .filter((s): s is Student => !!s);
    }, [selectedStudentRubricId, selectedStudentId, studentRubrics, students]);

    const studentRadarData = useMemo((): CriterionRadarDataPoint[] | null => {
        if (!selectedStudentRubricId || !selectedStudentId) return null;
        const sr = studentRubrics.find((s) => s.id === selectedStudentRubricId);
        /* v8 ignore next -- the rubric select only offers ids of existing submissions */
        if (!sr) return null;
        const liveR = rubrics.find((r) => r.id === sr.rubricId);
        const r = sr.rubricSnapshot || liveR;
        /* v8 ignore next -- every submission has either a snapshot or a live rubric */
        if (!r) return null;

        const excludeIds = new Set([selectedStudentId, ...comparedStudentIds]);
        const classAvgMap: Record<string, number> = {};
        r.criteria.forEach((c) => {
            const scores = studentRubrics
                .filter((s) => s.rubricId === r.id && !excludeIds.has(s.studentId))
                .map((s) => {
                    const e = s.entries.find((e) => e.criterionId === c.id);
                    return e ? calcEntryPoints(e, c) : 0;
                });
            const max = criterionMaxPointsOrOne(c);
            classAvgMap[c.id] =
                scores.length > 0
                    ? parseFloat(((scores.reduce((a, b) => a + b, 0) / scores.length / max) * 100).toFixed(1))
                    : 0;
        });

        const allSRs = [
            sr,
            ...comparedStudentIds
                .map((id) => studentRubrics.find((s) => s.rubricId === r.id && s.studentId === id))
                .filter((s): s is (typeof studentRubrics)[0] => !!s),
        ];

        return r.criteria.map((c) => {
            /* v8 ignore next -- classAvgMap is keyed by every criterion above */
            const point: CriterionRadarDataPoint = { name: c.title, avg: classAvgMap[c.id] ?? 0 };
            allSRs.forEach((s) => {
                const e = s.entries.find((e) => e.criterionId === c.id);
                point[s.studentId] = parseFloat(criterionPercentage(e, c).toFixed(1));
            });
            return point;
        });
    }, [selectedStudentRubricId, selectedStudentId, comparedStudentIds, studentRubrics, rubrics]);

    const selectedStudentName = students.find((s) => s.id === selectedStudentId)?.name ?? '';

    const radarSelectedStudents = useMemo(() => {
        if (!selectedStudentId) return [];
        return [
            { id: selectedStudentId, name: selectedStudentName, color: STUDENT_COLORS[0] },
            ...comparedStudentIds.map((id, i) => ({
                id,
                /* v8 ignore start -- compared peers always come from the roster */
                name: students.find((s) => s.id === id)?.name ?? id,
                color: STUDENT_COLORS[i + 1] ?? STUDENT_COLORS[STUDENT_COLORS.length - 1],
                /* v8 ignore stop */
            })),
        ];
    }, [selectedStudentId, selectedStudentName, comparedStudentIds, students]);

    // ── CSV export ────────────────────────────────────────────────────────────
    function handleDownloadCsv() {
        /* v8 ignore next -- the download button only renders with a rubric and table rows */
        if (!rubric || tableData.length === 0) return;
        const rows = tableData.map(({ student, summary, sr }) => {
            const base: Record<string, string | number> = {
                Name: student.name,
                'Score (%)': Math.round(summary.modifiedPercentage),
                Grade: summary.letterGrade,
                'Raw Points': summary.rawScore,
                'Max Points': summary.maxRawScore,
            };
            const snap = sr.rubricSnapshot || rubric;
            const criterionLabels = uniqueColumnLabels(
                snap.criteria.map((c) => c.title),
                (position) => `#${position}`
            );
            snap.criteria.forEach((c: RubricCriterion, ci: number) => {
                const entry = sr.entries.find((e) => e.criterionId === c.id);
                const pts = entry ? calcEntryPoints(entry, c) : 0;
                base[`Criterion: ${criterionLabels[ci]} (Score)`] = pts;
                base[`Criterion: ${criterionLabels[ci]} (Comment)`] = entry?.comment ?? '';
            });
            return base;
        });
        const csv = Papa.unparse(rows, CSV_UNPARSE_OPTIONS);
        const filename = `${t('statistics.csv_filename')}_${sanitizeFilename(rubric.name)}.csv`;
        downloadCsv(csv, filename);
    }

    // ── Criterion chart (bar or radar) shared renderer ────────────────────────
    const classAvgLabel = t('statistics.class_average_label');

    function renderCriterionChart(height: number) {
        return criterionChartType === 'radar' ? (
            <CriterionRadarChart
                data={criterionStats}
                accentColor={settings.accentColor || 'var(--accent)'}
                classAverageLabel={classAvgLabel}
                height={height}
            />
        ) : (
            <ResponsiveContainer width="100%" height={height}>
                <BarChart data={criterionStats} layout="vertical" margin={{ top: 0, right: 16, bottom: 0, left: 8 }}>
                    {' '}
                    <XAxis type="number" domain={[0, 100]} tick={{ fill: 'var(--text-muted)', fontSize: 11 }} />
                    <YAxis
                        type="category"
                        dataKey="name"
                        width={100}
                        tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                    />
                    <Tooltip
                        /* v8 ignore next -- recharts tooltips never trigger in jsdom */
                        formatter={(v: unknown) => (v != null ? `${v}%` : '')}
                        contentStyle={{
                            background: 'var(--bg-card)',
                            border: '1px solid var(--border)',
                            borderRadius: 8,
                        }}
                    />
                    <Bar dataKey="avg" fill="var(--accent)" radius={[0, 4, 4, 0]} />
                </BarChart>
            </ResponsiveContainer>
        );
    }

    // ── Render ────────────────────────────────────────────────────────────────
    return (
        <>
            <PageTour
                steps={statsTourSteps}
                run={tourRun}
                onFinish={() => setTourRun(false)}
                onStartRequest={() => setTourRun(true)}
            />
            <Topbar
                classSelector
                title={t('statistics.title')}
                actions={
                    <>
                        <button className="btn btn-ghost btn-sm no-print" onClick={() => setTourRun(true)}>
                            {t('tutorial.stats_tour_button')}
                        </button>
                        <button className="btn btn-ghost btn-sm no-print" onClick={() => setCustomizeOpen(true)}>
                            <SlidersHorizontal size={14} /> {t('statistics.customize.button')}
                        </button>
                        <button className="btn btn-ghost btn-sm no-print" onClick={() => window.print()}>
                            <Printer size={14} /> {t('common.print')}
                        </button>
                    </>
                }
            />
            {customizeOpen && (
                <StatsCustomizeModal
                    hiddenSections={settings.statisticsHiddenSections}
                    includeTestsInTrends={trendIncludeTests}
                    onChange={updateSettings}
                    onClose={() => setCustomizeOpen(false)}
                />
            )}
            <div className="page-content fade-in">
                {/* ── Top controls ── */}
                <div
                    className="statistics-controls"
                    data-tour="stats-controls"
                    style={{ display: 'flex', gap: 16, marginBottom: 24, flexWrap: 'wrap', alignItems: 'flex-end' }}
                >
                    {/* View mode toggle */}
                    <div className="form-group" style={{ marginBottom: 0 }}>
                        <label>{t('statistics.view_mode')}</label>
                        <div style={{ display: 'flex', background: 'var(--bg-elevated)', borderRadius: 8, padding: 4 }}>
                            <button
                                className={`btn btn-sm ${viewMode === 'rubric' ? 'btn-primary' : 'btn-ghost'}`}
                                onClick={() => setViewMode('rubric')}
                            >
                                {t('statistics.view_by_rubric')}
                            </button>
                            <button
                                className={`btn btn-sm ${viewMode === 'student' ? 'btn-primary' : 'btn-ghost'}`}
                                onClick={() => setViewMode('student')}
                            >
                                {t('statistics.view_by_student')}
                            </button>
                            <button
                                className={`btn btn-sm ${viewMode === 'compare' ? 'btn-primary' : 'btn-ghost'}`}
                                onClick={() => setViewMode('compare')}
                            >
                                {t('statistics.view_compare')}
                            </button>
                            <button
                                className={`btn btn-sm ${viewMode === 'query' ? 'btn-primary' : 'btn-ghost'}`}
                                onClick={() => setViewMode('query')}
                            >
                                {t('statistics.view_query')}
                            </button>
                        </div>
                    </div>

                    {/* Track + year filters (shown in rubric and compare modes) */}
                    {viewMode !== 'student' && (yearOptions.length > 0 || hasClassTracks) && (
                        <>
                            {yearOptions.length > 0 && (
                                <div className="form-group" style={{ maxWidth: 140, marginBottom: 0 }}>
                                    <label>{t('statistics.filters.year')}</label>
                                    <select
                                        value={filterYear}
                                        onChange={(e) => setFilterYear(e.target.value as SchoolYear | 'all')}
                                    >
                                        <option value="all">{t('statistics.all_classes')}</option>
                                        {yearOptions.map((y) => (
                                            <option key={y} value={y}>
                                                {SCHOOL_YEAR_LABELS[y]}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            )}
                            {hasClassTracks && (
                                <div className="form-group" style={{ maxWidth: 160, marginBottom: 0 }}>
                                    <label>{t('statistics.filters.track')}</label>
                                    <select
                                        value={filterTrack}
                                        onChange={(e) => setFilterTrack(e.target.value as VoTrack | 'all')}
                                    >
                                        <option value="all">{t('statistics.all_classes')}</option>
                                        {VO_TRACKS.map((track) => (
                                            <option key={track} value={track}>
                                                {t('voTrack.' + track)}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            )}
                        </>
                    )}

                    {viewMode === 'rubric' ? (
                        <>
                            <div
                                className="form-group"
                                style={{ flex: '1 1 240px', minWidth: 200, maxWidth: 380, marginBottom: 0 }}
                            >
                                <label htmlFor="stats-rubric">{t('statistics.label_rubric')}</label>
                                <select
                                    id="stats-rubric"
                                    value={activeRubricId}
                                    onChange={(e) => setSelectedRubricId(e.target.value)}
                                >
                                    {rubrics.map((r) => (
                                        <option key={r.id} value={r.id}>
                                            {r.name}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div className="form-group" style={{ flex: 2, minWidth: 200, marginBottom: 0 }}>
                                <label>{t('statistics.label_class_filter')}</label>
                                <ClassFilterChips
                                    classes={filteredClasses}
                                    selectedClassId={selectedClassId}
                                    onChange={handleSelectedClassChange}
                                    ariaLabel={t('statistics.label_class_filter')}
                                    allLabel={t('statistics.all_classes')}
                                />
                            </div>
                            {/* Criterion chart type toggle */}
                            <div className="form-group" style={{ marginBottom: 0 }}>
                                <label>{t('statistics.label_criterion_chart')}</label>
                                <div
                                    style={{
                                        display: 'flex',
                                        background: 'var(--bg-elevated)',
                                        borderRadius: 8,
                                        padding: 4,
                                    }}
                                >
                                    <button
                                        className={`btn btn-sm ${criterionChartType === 'bar' ? 'btn-primary' : 'btn-ghost'}`}
                                        onClick={() => updateSettings({ statisticsCriterionChartType: 'bar' })}
                                    >
                                        {t('statistics.chart_bar')}
                                    </button>
                                    <button
                                        className={`btn btn-sm ${criterionChartType === 'radar' ? 'btn-primary' : 'btn-ghost'}`}
                                        onClick={() => updateSettings({ statisticsCriterionChartType: 'radar' })}
                                    >
                                        {t('statistics.chart_radar')}
                                    </button>
                                </div>
                            </div>
                            {/* Exclude NHI toggle */}
                            <div className="form-group" style={{ marginBottom: 0 }}>
                                <label style={{ opacity: 0 }}>.</label>
                                <button
                                    className={`btn btn-sm ${excludeNHI ? 'btn-primary' : 'btn-secondary'}`}
                                    onClick={() => updateSettings({ statisticsExcludeNotHandedIn: !excludeNHI })}
                                    title={t('statistics.excl_nhi')}
                                >
                                    {excludeNHI ? t('statistics.excl_nhi_active') : t('statistics.excl_nhi')}
                                </button>
                            </div>
                            {tableData.length > 0 && (
                                <button
                                    className="btn btn-secondary btn-sm"
                                    style={{ alignSelf: 'flex-end', marginBottom: 0 }}
                                    onClick={handleDownloadCsv}
                                >
                                    <Download size={14} /> {t('statistics.download_csv')}
                                </button>
                            )}
                        </>
                    ) : viewMode === 'compare' ? (
                        <>
                            <div className="form-group" style={{ flex: 1, maxWidth: 320, marginBottom: 0 }}>
                                <label htmlFor="stats-compare-rubric">{t('statistics.label_rubric')}</label>
                                <select
                                    id="stats-compare-rubric"
                                    value={activeCompareRubricId}
                                    onChange={(e) => setCompareRubricId(e.target.value)}
                                >
                                    {rubrics.map((r) => (
                                        <option key={r.id} value={r.id}>
                                            {r.name}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div className="form-group" style={{ flex: 1, maxWidth: 280, marginBottom: 0 }}>
                                <label>{t('statistics.compare.select_classes', { max: 4 })}</label>
                                <div
                                    style={{
                                        border: '1px solid var(--border)',
                                        borderRadius: 6,
                                        padding: '4px 8px',
                                        maxHeight: 120,
                                        overflowY: 'auto',
                                        background: 'var(--bg-elevated)',
                                    }}
                                >
                                    {filteredClasses.map((c) => {
                                        const checked = compareClassIds.includes(c.id);
                                        const disabled = !checked && compareClassIds.length >= 4;
                                        return (
                                            <label
                                                key={c.id}
                                                style={{
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    gap: 6,
                                                    padding: '3px 0',
                                                    cursor: disabled ? 'not-allowed' : 'pointer',
                                                    opacity: disabled ? 0.4 : 1,
                                                    fontSize: '0.85rem',
                                                }}
                                            >
                                                <input
                                                    type="checkbox"
                                                    checked={checked}
                                                    disabled={disabled}
                                                    onChange={() =>
                                                        setCompareClassIds((prev) =>
                                                            checked ? prev.filter((id) => id !== c.id) : [...prev, c.id]
                                                        )
                                                    }
                                                />
                                                {c.name}
                                            </label>
                                        );
                                    })}
                                </div>
                            </div>
                        </>
                    ) : viewMode === 'student' ? (
                        <>
                            <div className="form-group" style={{ flex: 2, minWidth: 200, marginBottom: 0 }}>
                                <label>{t('statistics.label_class_filter')}</label>
                                <ClassFilterChips
                                    classes={classes}
                                    selectedClassId={studentViewClassId}
                                    onChange={setStudentViewClassId}
                                    ariaLabel={t('statistics.label_class_filter')}
                                    allLabel={t('statistics.all_classes')}
                                />
                            </div>
                            <div
                                className="form-group"
                                style={{ flex: '1 1 240px', minWidth: 200, maxWidth: 380, marginBottom: 0 }}
                            >
                                <label htmlFor="stats-student">{t('statistics.label_student')}</label>
                                <select
                                    id="stats-student"
                                    value={selectedStudentId}
                                    onChange={(e) => setSelectedStudentId(e.target.value)}
                                >
                                    <option value="" disabled>
                                        {t('statistics.select_student_placeholder')}
                                    </option>
                                    {students
                                        .filter((s) => studentViewClassId === 'all' || s.classId === studentViewClassId)
                                        // Alphabetical, not store insertion order: a teacher looking for
                                        // one name should not have to scan the roster's import order.
                                        .slice()
                                        .sort((a, b) => a.name.localeCompare(b.name))
                                        .map((s) => (
                                            <option key={s.id} value={s.id}>
                                                {s.name}
                                            </option>
                                        ))}
                                </select>
                            </div>
                            {selectedStudentId && (
                                <div className="form-group" style={{ flex: 1, maxWidth: 320, marginBottom: 0 }}>
                                    <label htmlFor="stats-student-rubric">
                                        {t('statistics.label_rubric_comparison')}
                                    </label>
                                    <select
                                        id="stats-student-rubric"
                                        value={selectedStudentRubricId}
                                        onChange={(e) => setSelectedStudentRubricId(e.target.value)}
                                    >
                                        <option value="" disabled>
                                            {t('statistics.select_rubric_placeholder')}
                                        </option>
                                        {studentRubrics
                                            .filter((sr) => sr.studentId === selectedStudentId)
                                            .map((sr) => {
                                                const r =
                                                    sr.rubricSnapshot || rubrics.find((r) => r.id === sr.rubricId);
                                                return r ? (
                                                    <option key={sr.id} value={sr.id}>
                                                        {r.name}
                                                    </option>
                                                ) : null;
                                            })}
                                    </select>
                                </div>
                            )}
                        </>
                    ) : null}
                </div>

                {/* ── Compare view ── */}
                {!chartsReady && (
                    <div
                        style={{
                            display: 'grid',
                            gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
                            gap: 20,
                        }}
                    >
                        <ChartSkeleton />
                        <ChartSkeleton />
                    </div>
                )}

                {chartsReady && viewMode === 'compare' && (
                    <>
                        {compareClassIds.length < 2 ? (
                            <EmptyState icon={TrendingUp} description={t('statistics.compare.prompt')} />
                        ) : comparisonResults.length === 0 && multiTrendData.length < 2 ? (
                            <EmptyState icon={TrendingUp} description={t('statistics.compare.no_data')} />
                        ) : (
                            <>
                                {/* Class average bar chart */}
                                {show('compareAverages') && comparisonResults.length > 0 && (
                                    <div className="card" style={{ marginBottom: 20 }}>
                                        <h2 style={{ marginBottom: 16 }}>{t('statistics.compare.avg_title')}</h2>
                                        <ResponsiveContainer width="100%" height={220}>
                                            <BarChart
                                                data={comparisonResults}
                                                margin={{ top: 4, right: 16, bottom: 0, left: -16 }}
                                            >
                                                <XAxis
                                                    dataKey="className"
                                                    tick={{ fill: 'var(--text-muted)', fontSize: 12 }}
                                                />
                                                <YAxis
                                                    domain={[0, 100]}
                                                    tick={{ fill: 'var(--text-muted)', fontSize: 12 }}
                                                    tickFormatter={(v: number) => `${v}%`}
                                                />
                                                <Tooltip
                                                    contentStyle={{
                                                        background: 'var(--bg-card)',
                                                        border: '1px solid var(--border)',
                                                        borderRadius: 8,
                                                    }}
                                                    /* v8 ignore next -- recharts tooltips never trigger in jsdom */
                                                    formatter={(v: unknown) => [`${v}%`, t('statistics.stat_average')]}
                                                />
                                                <Bar dataKey="average" radius={[4, 4, 0, 0]} maxBarSize={80}>
                                                    {comparisonResults.map((r, i) => (
                                                        <Cell
                                                            key={r.classId}
                                                            fill={CLASS_COMPARE_COLORS[i % CLASS_COMPARE_COLORS.length]}
                                                        />
                                                    ))}
                                                </Bar>
                                            </BarChart>
                                        </ResponsiveContainer>
                                    </div>
                                )}

                                {/* Per-criterion gap */}
                                {show('criterionGap') && comparisonCriterionGap.length > 0 && (
                                    <div className="card" style={{ marginBottom: 20 }}>
                                        <h2 style={{ marginBottom: 16 }}>{t('statistics.compare.criterion_gap')}</h2>
                                        <ResponsiveContainer
                                            width="100%"
                                            height={Math.max(160, comparisonCriterionGap.length * 36)}
                                        >
                                            <BarChart
                                                data={comparisonCriterionGap}
                                                layout="vertical"
                                                margin={{ top: 0, right: 16, bottom: 0, left: 8 }}
                                            >
                                                <XAxis
                                                    type="number"
                                                    domain={[0, 100]}
                                                    tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                                                    tickFormatter={(v: number) => `${v}%`}
                                                />
                                                <YAxis
                                                    type="category"
                                                    dataKey="name"
                                                    width={120}
                                                    tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                                                />
                                                <Tooltip
                                                    contentStyle={{
                                                        background: 'var(--bg-card)',
                                                        border: '1px solid var(--border)',
                                                        borderRadius: 8,
                                                    }}
                                                    /* v8 ignore next -- recharts tooltips never trigger in jsdom */
                                                    formatter={(v: unknown, name: unknown) => [
                                                        `${v}%`,
                                                        classNamesMap[String(name)] ?? String(name),
                                                    ]}
                                                />
                                                {comparisonResults.map((r, i) => (
                                                    <Bar
                                                        key={r.classId}
                                                        dataKey={r.classId}
                                                        name={r.classId}
                                                        fill={CLASS_COMPARE_COLORS[i % CLASS_COMPARE_COLORS.length]}
                                                        radius={[0, 4, 4, 0]}
                                                    />
                                                ))}
                                            </BarChart>
                                        </ResponsiveContainer>
                                    </div>
                                )}

                                {/* Multi-class trend */}
                                {show('compareTrend') && multiTrendData.length >= 2 && (
                                    <div className="card" style={{ marginBottom: 20 }}>
                                        <h2 style={{ marginBottom: 6 }}>{t('statistics.compare.trend_title')}</h2>
                                        <p className="text-muted text-sm" style={{ marginBottom: 16 }}>
                                            {t(
                                                trendIncludeTests
                                                    ? 'statistics.trend_includes_tests'
                                                    : 'statistics.trend_rubrics_only'
                                            )}
                                        </p>
                                        <MultiClassTrendChart
                                            data={multiTrendData}
                                            classIds={compareClassIds}
                                            classNames={classNamesMap}
                                        />
                                    </div>
                                )}

                                {/* Insights panel */}
                                {show('insights') && insights.length > 0 && (
                                    <div className="card" style={{ marginBottom: 20 }}>
                                        <button
                                            style={{
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'space-between',
                                                width: '100%',
                                                background: 'none',
                                                border: 'none',
                                                cursor: 'pointer',
                                                padding: 0,
                                                color: 'var(--text)',
                                                fontWeight: 600,
                                                fontSize: '1rem',
                                            }}
                                            onClick={() => setInsightsOpen((o) => !o)}
                                        >
                                            <span>
                                                {t('statistics.insights.title')} ({insights.length})
                                            </span>
                                            {insightsOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                                        </button>
                                        {insightsOpen && (
                                            <ul style={{ marginTop: 12, paddingLeft: 20, lineHeight: 1.8 }}>
                                                {insights.map((ins, i) => (
                                                    <li
                                                        key={i}
                                                        style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}
                                                    >
                                                        {t(ins.messageKey, ins.messageParams)}
                                                    </li>
                                                ))}
                                            </ul>
                                        )}
                                    </div>
                                )}
                            </>
                        )}
                    </>
                )}

                {/* ── Rubric view ── */}
                {chartsReady && viewMode === 'rubric' && (
                    <>
                        {show('learningGoals') && selectedClassId !== 'all' && classGoals.length > 0 && (
                            <LearningGoalChart goals={classGoals} />
                        )}
                        {show('writingTrends') && selectedClassId !== 'all' && (
                            <ClassWritingTrendsCard
                                rows={classWritingWeak}
                                students={students.filter((s) => s.classId === selectedClassId)}
                            />
                        )}

                        {/* Class trend chart */}
                        {show('classTrend') && classTrendData.length >= 2 && (
                            <div className="card" style={{ marginBottom: 20 }}>
                                <h2 className="card-heading" style={{ marginBottom: 6 }}>
                                    {t('statistics.class_trend')}
                                </h2>
                                <p className="text-muted text-sm" style={{ marginBottom: 16 }}>
                                    {t(
                                        trendIncludeTests
                                            ? 'statistics.trend_includes_tests'
                                            : 'statistics.trend_rubrics_only'
                                    )}
                                </p>
                                <ClassTrendChart data={classTrendData} />
                            </div>
                        )}

                        {/* Test averages for this class */}
                        {show('classTestAverages') && classTestAverages.length > 0 && (
                            <div className="card" style={{ marginBottom: 20 }}>
                                <h2 className="card-heading" style={{ marginBottom: 16 }}>
                                    {t('statistics.class_test_averages')}
                                </h2>
                                <ResponsiveContainer width="100%" height={180}>
                                    <BarChart
                                        data={classTestAverageChartData}
                                        margin={{ top: 0, right: 8, left: 0, bottom: 0 }}
                                    >
                                        <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                                        <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" width={36} />
                                        <Tooltip
                                            /* v8 ignore next -- recharts tooltips never trigger in jsdom */
                                            formatter={(v: unknown) => [`${v}%`, t('statistics.stat_average')]}
                                        />
                                        <Bar dataKey="avg" fill="var(--accent)" radius={[4, 4, 0, 0]} />
                                    </BarChart>
                                </ResponsiveContainer>
                            </div>
                        )}

                        {summaries.length === 0 ? (
                            <EmptyState icon={TrendingUp} description={t('statistics.no_students')} />
                        ) : (
                            <>
                                {/* Stat cards */}
                                {show('summaryCards') &&
                                    (() => {
                                        const totalEnrolled =
                                            selectedClassId === 'all'
                                                ? students.length
                                                : students.filter((s) => s.classId === selectedClassId).length;
                                        const completionPct =
                                            /* v8 ignore start -- summaries can only be non-empty when students exist */
                                            totalEnrolled > 0
                                                ? Math.round((summaries.length / totalEnrolled) * 100)
                                                : 0;
                                        /* v8 ignore stop */
                                        return (
                                            <div
                                                style={{
                                                    display: 'flex',
                                                    flexDirection: 'column',
                                                    gap: 12,
                                                    marginBottom: 24,
                                                }}
                                            >
                                                {/* Completion banner */}
                                                <div
                                                    className="card"
                                                    style={{
                                                        padding: '10px 16px',
                                                        display: 'flex',
                                                        alignItems: 'center',
                                                        gap: 16,
                                                    }}
                                                >
                                                    <div style={{ flex: 1 }}>
                                                        <div
                                                            style={{
                                                                display: 'flex',
                                                                justifyContent: 'space-between',
                                                                fontSize: '0.8rem',
                                                                color: 'var(--text-muted)',
                                                                marginBottom: 4,
                                                            }}
                                                        >
                                                            <span>{t('statistics.stat_students_graded')}</span>
                                                            <span style={{ fontWeight: 600, color: 'var(--text)' }}>
                                                                {summaries.length} / {totalEnrolled}
                                                            </span>
                                                        </div>
                                                        <div
                                                            style={{
                                                                height: 6,
                                                                background: 'var(--bg-elevated)',
                                                                borderRadius: 3,
                                                                overflow: 'hidden',
                                                            }}
                                                        >
                                                            <div
                                                                style={{
                                                                    width: `${completionPct}%`,
                                                                    height: '100%',
                                                                    background: 'var(--accent)',
                                                                    borderRadius: 3,
                                                                    transition: 'width 0.4s ease',
                                                                }}
                                                            />
                                                        </div>
                                                    </div>
                                                    <span
                                                        style={{
                                                            fontSize: '1.1rem',
                                                            fontWeight: 700,
                                                            color: 'var(--accent-text)',
                                                            minWidth: 42,
                                                            textAlign: 'right',
                                                        }}
                                                    >
                                                        {completionPct}%
                                                    </span>
                                                </div>
                                                {/* Compact metric row */}
                                                <div className="grid-4">
                                                    {[
                                                        {
                                                            label: t('statistics.stat_average'),
                                                            value: `${stats.average.toFixed(1)}%`,
                                                            color: 'var(--green-text)',
                                                        },
                                                        {
                                                            label: t('statistics.stat_median'),
                                                            value: `${stats.median.toFixed(1)}%`,
                                                            color: 'var(--purple-text)',
                                                        },
                                                        {
                                                            label: t('statistics.stat_highest'),
                                                            value: `${stats.highest.toFixed(1)}%`,
                                                            color: 'var(--teal-text, #0c6e64)',
                                                        },
                                                        {
                                                            label: t('statistics.stat_lowest'),
                                                            value: `${stats.lowest.toFixed(1)}%`,
                                                            color: 'var(--yellow-text)',
                                                        },
                                                    ].map(({ label, value, color }) => (
                                                        <div
                                                            key={label}
                                                            className="card"
                                                            style={{
                                                                borderTop: `3px solid ${color}`,
                                                                padding: '10px 14px',
                                                            }}
                                                        >
                                                            <div
                                                                style={{ fontSize: '1.35rem', fontWeight: 700, color }}
                                                            >
                                                                {value}
                                                            </div>
                                                            <div
                                                                className="text-muted text-sm"
                                                                style={{ marginTop: 2 }}
                                                            >
                                                                {label}
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        );
                                    })()}
                                {nhiCount > 0 && (
                                    <div
                                        className="card"
                                        style={{
                                            marginBottom: 20,
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: 16,
                                            padding: '12px 20px',
                                        }}
                                    >
                                        <span
                                            style={{
                                                fontSize: '1.4rem',
                                                fontWeight: 700,
                                                color: 'var(--red, #ef4444)',
                                            }}
                                        >
                                            {nhiCount}
                                        </span>
                                        <span className="text-muted text-sm">
                                            {excludeNHI
                                                ? t('statistics.not_handed_in_excl')
                                                : t('statistics.not_handed_in')}
                                        </span>
                                    </div>
                                )}

                                <div
                                    className={
                                        show('gradeDistribution') && show('criterionChart') ? 'grid-2' : undefined
                                    }
                                    style={{ display: 'grid', gap: 20, marginBottom: 20 }}
                                >
                                    {/* Score distribution — Letter grade or percentage bucket */}
                                    {show('gradeDistribution') && (
                                        <div className="card">
                                            <div
                                                style={{
                                                    display: 'flex',
                                                    justifyContent: 'space-between',
                                                    alignItems: 'center',
                                                    marginBottom: 16,
                                                }}
                                            >
                                                <h2 className="card-heading" style={{ margin: 0 }}>
                                                    {t('statistics.grade_distribution')}
                                                </h2>
                                                <div
                                                    style={{
                                                        display: 'flex',
                                                        background: 'var(--bg-elevated)',
                                                        borderRadius: 8,
                                                        padding: 4,
                                                    }}
                                                >
                                                    <button
                                                        className={`btn btn-sm ${distributionMode === 'letter' ? 'btn-primary' : 'btn-ghost'}`}
                                                        onClick={() =>
                                                            updateSettings({ statisticsDistributionMode: 'letter' })
                                                        }
                                                    >
                                                        {t('statistics.distribution_letter')}
                                                    </button>
                                                    <button
                                                        className={`btn btn-sm ${distributionMode === 'percentage' ? 'btn-primary' : 'btn-ghost'}`}
                                                        onClick={() =>
                                                            updateSettings({ statisticsDistributionMode: 'percentage' })
                                                        }
                                                    >
                                                        {t('statistics.distribution_percentage')}
                                                    </button>
                                                </div>
                                            </div>
                                            {distributionMode === 'letter' ? (
                                                stats.distribution.length === 0 ? (
                                                    <EmptyState
                                                        style={{ height: 280 }}
                                                        description={t('statistics.no_grade_scale')}
                                                    />
                                                ) : (
                                                    <ResponsiveContainer width="100%" height={280}>
                                                        <BarChart
                                                            data={stats.distribution}
                                                            margin={{ top: 4, right: 8, bottom: 0, left: -16 }}
                                                        >
                                                            <XAxis
                                                                dataKey="label"
                                                                tick={{ fill: 'var(--text-muted)', fontSize: 12 }}
                                                            />
                                                            <YAxis
                                                                tick={{ fill: 'var(--text-muted)', fontSize: 12 }}
                                                                allowDecimals={false}
                                                                domain={[0, (max: number) => Math.max(max + 1, 3)]}
                                                            />
                                                            <Tooltip
                                                                contentStyle={{
                                                                    background: 'var(--bg-card)',
                                                                    border: '1px solid var(--border)',
                                                                    borderRadius: 8,
                                                                }}
                                                                labelStyle={{ color: 'var(--text)', fontWeight: 600 }}
                                                                itemStyle={{ color: 'var(--text-muted)' }}
                                                                /* v8 ignore next -- recharts tooltips never trigger in jsdom */
                                                                formatter={(v: unknown) => [
                                                                    typeof v === 'number' ? v : 0,
                                                                    t('statistics.students'),
                                                                ]}
                                                            />
                                                            <Bar dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={60}>
                                                                {stats.distribution.map((entry, i) => (
                                                                    <Cell key={i} fill={entry.color} />
                                                                ))}
                                                            </Bar>
                                                        </BarChart>
                                                    </ResponsiveContainer>
                                                )
                                            ) : summaries.length >= 2 ? (
                                                <ScoreHistogram scores={summaries.map((s) => s.modifiedPercentage)} />
                                            ) : (
                                                <EmptyState
                                                    style={{ height: 280 }}
                                                    description={t('statistics.no_grade_scale')}
                                                />
                                            )}
                                        </div>
                                    )}

                                    {/* Per-criterion chart — Bar or Radar */}
                                    {show('criterionChart') && (
                                        <div className="card" data-tour="stats-criterion-chart">
                                            <div
                                                style={{
                                                    display: 'flex',
                                                    justifyContent: 'space-between',
                                                    alignItems: 'center',
                                                    marginBottom: 16,
                                                }}
                                            >
                                                <h2 className="card-heading" style={{ margin: 0 }}>
                                                    {t('statistics.criterion_avg')}
                                                </h2>
                                                <div style={{ display: 'flex', gap: 6 }}>
                                                    <button
                                                        className="btn btn-ghost btn-icon btn-sm"
                                                        title={t('statistics.action_export_chart')}
                                                        onClick={() =>
                                                            exportChartAsPng(criterionChartRef, 'criterion-chart.png')
                                                        }
                                                    >
                                                        <Download size={14} />
                                                    </button>
                                                    <button
                                                        className="btn btn-ghost btn-icon btn-sm"
                                                        title={t('statistics.action_fullscreen')}
                                                        onClick={() => setCriterionFullscreen(true)}
                                                    >
                                                        <Maximize2 size={14} />
                                                    </button>
                                                </div>
                                            </div>
                                            <div ref={criterionChartRef}>{renderCriterionChart(340)}</div>
                                        </div>
                                    )}
                                </div>

                                {/* Criterion quality — each criterion analysed as an item */}
                                {show('rubricQuality') && rubric && (
                                    <RubricQualityCard
                                        rubric={rubric}
                                        studentRubrics={studentRubrics}
                                        students={students}
                                        classes={classes}
                                        classId={selectedClassId === 'all' ? undefined : selectedClassId}
                                    />
                                )}

                                {/* Bloom's taxonomy pyramid */}
                                {show('frameworks') && bloomsData && summaries.length > 0 && (
                                    <div className="card" style={{ marginBottom: 20 }}>
                                        <h2 style={{ marginBottom: 16 }}>{t('statistics.blooms_title')}</h2>
                                        <BloomsPyramidChart
                                            lang={lang}
                                            levels={BLOOM_LEVELS.map((bl) => ({
                                                id: bl.id,
                                                order: bl.order,
                                                labelEn: bl.labelEn,
                                                labelNl: bl.labelNl,
                                                color: bl.color,
                                                value: bloomsData.find((b) => b.categoryId === bl.id)?.count
                                                    ? bloomsData.find((b) => b.categoryId === bl.id)!.avgPercentage
                                                    : null,
                                            }))}
                                        />
                                    </div>
                                )}

                                {/* IB Learner Profile rose chart */}
                                {show('frameworks') && ibData && summaries.length > 0 && (
                                    <div className="card" style={{ marginBottom: 20 }}>
                                        <h2 style={{ marginBottom: 16 }}>{t('statistics.ib_title')}</h2>
                                        <div style={{ display: 'flex', justifyContent: 'center' }}>
                                            <FrameworkRoseChart
                                                sectors={IB_ATTRIBUTES.map((attr) => {
                                                    const bucket = ibData.find((b) => b.categoryId === attr.id);
                                                    return {
                                                        id: attr.id,
                                                        label: lang === 'nl' ? attr.labelNl : attr.labelEn,
                                                        value: bucket?.count ? bucket.avgPercentage : 0,
                                                        color: attr.color,
                                                        /* v8 ignore next -- aggregateFrameworkScores returns every IB attribute */
                                                        count: bucket?.count ?? 0,
                                                    };
                                                })}
                                            />
                                        </div>
                                    </div>
                                )}

                                {/* SLO kerndoelen (English) — only the core goals this rubric links to */}
                                {show('frameworks') &&
                                    sloData &&
                                    summaries.length > 0 &&
                                    (() => {
                                        const scored = sloData.filter((bucket) => bucket.count > 0);
                                        if (scored.length === 0) return null;
                                        const short = (id: string) => {
                                            const kd = SLO_KERNDOELEN.find((k) => k.id === id);
                                            /* v8 ignore next -- buckets come from the canonical SLO list */
                                            return kd ? `${kd.phase.toUpperCase()} ${kd.number}` : id;
                                        };
                                        return (
                                            <div className="card" style={{ marginBottom: 20 }}>
                                                <h2 style={{ marginBottom: 16 }}>{t('statistics.slo_title')}</h2>
                                                {/* A rose needs two sectors; one would be a full circle that draws nothing. */}
                                                {scored.length > 1 && (
                                                    <div
                                                        aria-hidden="true"
                                                        style={{ display: 'flex', justifyContent: 'center' }}
                                                    >
                                                        <FrameworkRoseChart
                                                            sectors={scored.map((bucket) => ({
                                                                id: bucket.categoryId,
                                                                label: short(bucket.categoryId),
                                                                value: bucket.avgPercentage,
                                                                color: bucket.categoryColor,
                                                                count: bucket.count,
                                                            }))}
                                                        />
                                                    </div>
                                                )}
                                                <ul
                                                    aria-label={t('statistics.slo_title')}
                                                    style={{
                                                        listStyle: 'none',
                                                        margin: 0,
                                                        padding: 0,
                                                        display: 'flex',
                                                        flexDirection: 'column',
                                                        gap: 6,
                                                    }}
                                                >
                                                    {scored.map((bucket) => (
                                                        <li
                                                            key={bucket.categoryId}
                                                            style={{
                                                                display: 'flex',
                                                                alignItems: 'center',
                                                                gap: 8,
                                                                fontSize: 13,
                                                            }}
                                                        >
                                                            <span
                                                                aria-hidden="true"
                                                                style={{
                                                                    width: 10,
                                                                    height: 10,
                                                                    borderRadius: 2,
                                                                    background: bucket.categoryColor,
                                                                    flexShrink: 0,
                                                                }}
                                                            />
                                                            <span style={{ flex: 1 }}>
                                                                {lang === 'nl'
                                                                    ? bucket.categoryLabelNl
                                                                    : bucket.categoryLabelEn}
                                                            </span>
                                                            <strong>{Math.round(bucket.avgPercentage)}%</strong>
                                                            <span className="text-muted text-xs">
                                                                {t('statistics.slo_scored_count', {
                                                                    count: bucket.count,
                                                                })}
                                                            </span>
                                                        </li>
                                                    ))}
                                                </ul>
                                            </div>
                                        );
                                    })()}

                                {/* Vocabulary themes — only the themes this rubric links to */}
                                {show('frameworks') &&
                                    vocabData &&
                                    summaries.length > 0 &&
                                    (() => {
                                        const scored = vocabData.filter((bucket) => bucket.count > 0);
                                        if (scored.length === 0) return null;
                                        return (
                                            <div className="card" style={{ marginBottom: 20 }}>
                                                <h2 style={{ marginBottom: 16 }}>{t('statistics.vocab_title')}</h2>
                                                <ul
                                                    aria-label={t('statistics.vocab_title')}
                                                    style={{
                                                        listStyle: 'none',
                                                        margin: 0,
                                                        padding: 0,
                                                        display: 'flex',
                                                        flexDirection: 'column',
                                                        gap: 6,
                                                    }}
                                                >
                                                    {scored.map((bucket) => (
                                                        <li
                                                            key={bucket.categoryId}
                                                            style={{
                                                                display: 'flex',
                                                                alignItems: 'center',
                                                                gap: 8,
                                                                fontSize: 13,
                                                            }}
                                                        >
                                                            <span
                                                                aria-hidden="true"
                                                                style={{
                                                                    width: 10,
                                                                    height: 10,
                                                                    borderRadius: 2,
                                                                    background: bucket.categoryColor,
                                                                    flexShrink: 0,
                                                                }}
                                                            />
                                                            <span style={{ flex: 1 }}>
                                                                {lang === 'nl'
                                                                    ? bucket.categoryLabelNl
                                                                    : bucket.categoryLabelEn}
                                                            </span>
                                                            <strong>{Math.round(bucket.avgPercentage)}%</strong>
                                                            <span className="text-muted text-xs">
                                                                {t('statistics.slo_scored_count', {
                                                                    count: bucket.count,
                                                                })}
                                                            </span>
                                                        </li>
                                                    ))}
                                                </ul>
                                            </div>
                                        );
                                    })()}

                                {/* Custom Views — recommended chart presets, toggleable + recolorable */}
                                {show('customViews') && (
                                    <div className="card" style={{ marginBottom: 20 }}>
                                        <h2 className="card-heading" style={{ marginBottom: 4 }}>
                                            {t('statistics.custom_views_title')}
                                        </h2>
                                        <p className="text-muted text-sm" style={{ marginBottom: 16 }}>
                                            {t('statistics.custom_views_subtitle')}
                                        </p>
                                        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: 16 }}>
                                            {STATS_PRESETS.map((preset) => (
                                                <label
                                                    key={preset.id}
                                                    style={{
                                                        display: 'flex',
                                                        alignItems: 'center',
                                                        gap: 6,
                                                        fontSize: 13,
                                                    }}
                                                >
                                                    <input
                                                        type="checkbox"
                                                        checked={visiblePresetIds.includes(preset.id)}
                                                        onChange={() => toggleVisiblePreset(preset.id)}
                                                    />
                                                    {t(preset.titleKey)}
                                                </label>
                                            ))}
                                        </div>
                                        <div
                                            style={{
                                                display: 'grid',
                                                gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
                                                gap: 16,
                                            }}
                                        >
                                            {STATS_PRESETS.filter((p) => visiblePresetIds.includes(p.id)).map(
                                                (preset) => {
                                                    /* v8 ignore next -- presetData always defines all three presets */
                                                    const data = presetData[preset.id] ?? [];
                                                    const color =
                                                        settings.statsPresetColors?.[preset.id] ?? preset.defaultColor;
                                                    return (
                                                        <div key={preset.id}>
                                                            <div
                                                                style={{
                                                                    display: 'flex',
                                                                    alignItems: 'center',
                                                                    justifyContent: 'space-between',
                                                                    marginBottom: 6,
                                                                }}
                                                            >
                                                                <span style={{ fontSize: 13, fontWeight: 600 }}>
                                                                    {t(preset.titleKey)}
                                                                </span>
                                                                <div
                                                                    style={{
                                                                        display: 'flex',
                                                                        alignItems: 'center',
                                                                        gap: 6,
                                                                    }}
                                                                >
                                                                    <input
                                                                        type="color"
                                                                        value={color}
                                                                        aria-label={`${t(preset.titleKey)} — ${t('statistics.custom_views_color_label')}`}
                                                                        title={t('statistics.custom_views_color_label')}
                                                                        onChange={(e) =>
                                                                            updateSettings({
                                                                                statsPresetColors: {
                                                                                    ...settings.statsPresetColors,
                                                                                    [preset.id]: e.target.value,
                                                                                },
                                                                            })
                                                                        }
                                                                        style={{ width: 24, height: 24, padding: 0 }}
                                                                    />
                                                                    <button
                                                                        className="btn btn-ghost btn-icon btn-sm"
                                                                        title={t('statistics.export_chart')}
                                                                        disabled={data.length === 0}
                                                                        onClick={() =>
                                                                            exportChartAsPng(
                                                                                {
                                                                                    current:
                                                                                        /* v8 ignore next -- the ref callback always registers the container before the button renders */
                                                                                        presetContainerRefs.current.get(
                                                                                            preset.id
                                                                                        ) ?? null,
                                                                                },
                                                                                `${preset.id}.png`
                                                                            )
                                                                        }
                                                                    >
                                                                        <Download size={13} />
                                                                    </button>
                                                                </div>
                                                            </div>
                                                            {data.length === 0 ? (
                                                                <p className="text-muted text-sm">
                                                                    {t('statistics.custom_views_no_data')}
                                                                </p>
                                                            ) : (
                                                                <div
                                                                    ref={(el) => {
                                                                        presetContainerRefs.current.set(preset.id, el);
                                                                    }}
                                                                    style={{ height: 220 }}
                                                                >
                                                                    <ResponsiveContainer width="100%" height="100%">
                                                                        <BarChart data={data}>
                                                                            <XAxis
                                                                                dataKey="name"
                                                                                tick={{ fontSize: 11 }}
                                                                                interval={0}
                                                                                angle={-20}
                                                                                textAnchor="end"
                                                                                height={50}
                                                                            />
                                                                            <YAxis tick={{ fontSize: 11 }} />
                                                                            <Tooltip />
                                                                            <Bar
                                                                                dataKey="value"
                                                                                fill={color}
                                                                                radius={[4, 4, 0, 0]}
                                                                            />
                                                                        </BarChart>
                                                                    </ResponsiveContainer>
                                                                </div>
                                                            )}
                                                        </div>
                                                    );
                                                }
                                            )}
                                        </div>
                                    </div>
                                )}

                                {/* Criterion heat map — click a student's name to expand score/grade detail */}
                                {show('heatmap') && tableData.length > 0 && rubric && (
                                    <div className="card">
                                        <h2 className="card-heading" style={{ marginBottom: 4 }}>
                                            {t('statistics.heatmap')}
                                        </h2>
                                        <p className="text-muted text-sm" style={{ marginBottom: 16 }}>
                                            {t('statistics.heatmap_subtitle')}
                                        </p>
                                        <CriterionHeatmap
                                            students={tableData.map((d) => ({
                                                id: d.student.id,
                                                name: d.student.name,
                                            }))}
                                            criteria={rubric.criteria.map((c) => ({ id: c.id, title: c.title }))}
                                            scores={heatmapScores}
                                            expandedId={expandedHeatmapStudentId}
                                            onToggleExpand={(id) =>
                                                setExpandedHeatmapStudentId((cur) => (cur === id ? null : id))
                                            }
                                            renderDetail={(studentId) => {
                                                const row = tableData.find((d) => d.student.id === studentId);
                                                /* v8 ignore start -- the expanded row always exists in tableData */
                                                if (!row) return null;
                                                /* v8 ignore stop */
                                                const { sr, summary } = row;
                                                return (
                                                    <div
                                                        style={{
                                                            display: 'flex',
                                                            gap: 20,
                                                            flexWrap: 'wrap',
                                                            fontSize: '0.82rem',
                                                            background: 'var(--bg-elevated)',
                                                            borderRadius: 6,
                                                            padding: '8px 12px',
                                                        }}
                                                    >
                                                        <span>
                                                            {t('statistics.table_score')}:{' '}
                                                            <strong>{summary.modifiedPercentage.toFixed(1)}%</strong>
                                                        </span>
                                                        <span>
                                                            {t('statistics.table_raw')}:{' '}
                                                            <strong>
                                                                {summary.rawScore}/{summary.maxRawScore}
                                                            </strong>
                                                        </span>
                                                        <span>
                                                            {t('statistics.table_grade')}:{' '}
                                                            <strong style={{ color: summary.gradeColor }}>
                                                                {summary.letterGrade}
                                                            </strong>
                                                        </span>
                                                        <span>
                                                            {t('statistics.table_criteria_done')}:{' '}
                                                            <strong>
                                                                {summary.gradedCount}/{summary.totalCriteria}
                                                            </strong>
                                                        </span>
                                                        {sr.notHandedIn && <span className="text-muted">(NHI)</span>}
                                                    </div>
                                                );
                                            }}
                                        />
                                    </div>
                                )}
                            </>
                        )}
                    </>
                )}

                {/* ── Advanced query view ── */}
                {chartsReady && viewMode === 'query' && (
                    <StatsQueryPanel
                        records={queryRecords}
                        classes={filteredClasses}
                        savedQueries={settings.statisticsSavedQueries ?? []}
                        onSavedQueriesChange={(statisticsSavedQueries) => updateSettings({ statisticsSavedQueries })}
                    />
                )}

                {/* ── Student view ── */}
                {chartsReady && viewMode === 'student' && (
                    <>
                        {!selectedStudentId ? (
                            <EmptyState icon={Users} description={t('statistics.select_student_prompt')} />
                        ) : studentViewTableData.length === 0 && studentTestData.length === 0 ? (
                            <EmptyState icon={BookOpen} description={t('statistics.student_not_graded')} />
                        ) : (
                            <>
                                {/* Graded rubrics table */}
                                {show('gradedRubrics') && studentViewTableData.length > 0 && (
                                    <div className="card" style={{ marginBottom: 20 }}>
                                        <h2 style={{ marginBottom: 14 }}>{t('statistics.graded_rubrics')}</h2>
                                        <table className="data-table">
                                            <thead>
                                                <tr>
                                                    <th>{t('statistics.label_rubric')}</th>
                                                    <th>{t('statistics.table_subject')}</th>
                                                    <th>{t('statistics.table_score')}</th>
                                                    <th>{t('statistics.table_raw')}</th>
                                                    <th>{t('statistics.table_grade')}</th>
                                                    <th>{t('statistics.table_date_graded')}</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {studentViewTableData.map(({ sr, rubric: r, summary }) => (
                                                    <tr
                                                        key={sr.id}
                                                        style={{
                                                            borderLeft: `4px solid ${summary.gradeColor}`,
                                                            background: `${summary.gradeColor}08`,
                                                        }}
                                                    >
                                                        <td style={{ fontWeight: 500, paddingLeft: 16 }}>{r.name}</td>
                                                        <td className="text-muted text-sm">{r.subject || '—'}</td>
                                                        <td>{summary.modifiedPercentage.toFixed(1)}%</td>
                                                        <td>
                                                            {summary.rawScore}/{summary.maxRawScore}
                                                        </td>
                                                        <td>
                                                            <span
                                                                style={{ color: summary.gradeColor, fontWeight: 700 }}
                                                            >
                                                                {summary.letterGrade}
                                                            </span>
                                                        </td>
                                                        <td className="text-muted text-sm">
                                                            {sr.gradedAt
                                                                ? new Date(sr.gradedAt).toLocaleDateString()
                                                                : '—'}
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                )}

                                {/* Test results table */}
                                {show('testResults') && studentTestData.length > 0 && (
                                    <div className="card" style={{ marginBottom: 20 }}>
                                        <h2 style={{ marginBottom: 14 }}>{t('statistics.test_results')}</h2>
                                        <table className="data-table">
                                            <thead>
                                                <tr>
                                                    <th>{t('statistics.label_test')}</th>
                                                    <th>{t('statistics.table_score')}</th>
                                                    <th>{t('statistics.table_raw')}</th>
                                                    <th>{t('statistics.table_date_graded')}</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {studentTestData.map(({ st, test, effective, maxPts, pct }) => (
                                                    <tr key={st.id}>
                                                        <td style={{ fontWeight: 500 }}>{test.name}</td>
                                                        <td>{pct.toFixed(1)}%</td>
                                                        <td>
                                                            {effective}/{maxPts}
                                                        </td>
                                                        <td className="text-muted text-sm">
                                                            {new Date(
                                                                st.gradedAt || st.submittedAt || st.startedAt
                                                            ).toLocaleDateString()}
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                )}

                                {show('studentProgress') && studentProgressTimeline.length >= 2 && (
                                    <div className="card" style={{ marginBottom: 20 }}>
                                        <h2 style={{ marginBottom: 6 }}>{t('statistics.student_progress_title')}</h2>
                                        <p className="text-muted text-sm" style={{ marginBottom: 16 }}>
                                            {t('statistics.student_progress_desc')}
                                        </p>
                                        <ProfileTimelineChart history={studentProgressTimeline} />
                                    </div>
                                )}

                                {/* Elo-scaled CEFR progression across placement-test attempts */}
                                {show('eloProgress') && eloProgressPoints.length > 0 && (
                                    <div className="card" style={{ marginBottom: 20 }}>
                                        <EloProgressChart points={eloProgressPoints} />
                                    </div>
                                )}

                                {/* Criterion radar comparison */}
                                {show('criterionRadar') && selectedStudentRubricId && (
                                    <>
                                        {/* Multi-student comparison chips */}
                                        {rubricPeers.length > 0 && (
                                            <div className="card" style={{ marginBottom: 16, padding: '12px 16px' }}>
                                                <div
                                                    style={{
                                                        fontSize: '0.75rem',
                                                        color: 'var(--text-muted)',
                                                        fontWeight: 600,
                                                        textTransform: 'uppercase',
                                                        marginBottom: 8,
                                                    }}
                                                >
                                                    {t('statistics.compare_with')}
                                                </div>
                                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                                                    {rubricPeers.map((peer) => {
                                                        const isSelected = comparedStudentIds.includes(peer.id);
                                                        const colorIdx = comparedStudentIds.indexOf(peer.id) + 1;
                                                        const color = isSelected ? STUDENT_COLORS[colorIdx] : undefined;
                                                        const maxReached =
                                                            !isSelected && comparedStudentIds.length >= 3;
                                                        return (
                                                            <button
                                                                key={peer.id}
                                                                className={`btn btn-sm ${isSelected ? 'btn-primary' : 'btn-secondary'}`}
                                                                style={color ? { borderColor: color, color } : {}}
                                                                disabled={maxReached}
                                                                onClick={() =>
                                                                    setComparedStudentIds((prev) =>
                                                                        isSelected
                                                                            ? prev.filter((id) => id !== peer.id)
                                                                            : [...prev, peer.id]
                                                                    )
                                                                }
                                                            >
                                                                {peer.name.split(' ')[0]}
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                        )}

                                        {studentRadarData && studentRadarData.length >= 3 ? (
                                            <div className="card">
                                                <h2 style={{ marginBottom: 16 }}>
                                                    {t('statistics.criterion_comparison')}
                                                </h2>
                                                <CriterionRadarChart
                                                    data={studentRadarData}
                                                    accentColor={settings.accentColor || 'var(--accent)'}
                                                    selectedStudents={radarSelectedStudents}
                                                    classAverageLabel={classAvgLabel}
                                                />
                                            </div>
                                        ) : (
                                            studentRadarData && (
                                                <p className="text-muted text-sm" style={{ textAlign: 'center' }}>
                                                    {t('statistics.radar_min_criteria')}
                                                </p>
                                            )
                                        )}
                                    </>
                                )}
                            </>
                        )}
                    </>
                )}
            </div>

            {/* ── Fullscreen overlay ── */}
            {criterionFullscreen &&
                // Portalled to <body>: a fixed overlay inside page content is positioned against
                // the nearest transformed ancestor instead of the viewport (#1017).
                createPortal(
                    <div
                        style={{
                            position: 'fixed',
                            inset: 0,
                            zIndex: 1000,
                            background: 'rgba(0,0,0,0.85)',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            justifyContent: 'center',
                            padding: 32,
                        }}
                        onClick={() => setCriterionFullscreen(false)}
                    >
                        <div
                            style={{
                                background: 'var(--bg-card)',
                                borderRadius: 12,
                                padding: 24,
                                width: '100%',
                                maxWidth: '95vw',
                            }}
                            onClick={(e) => e.stopPropagation()}
                        >
                            <div
                                style={{
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'center',
                                    marginBottom: 16,
                                }}
                            >
                                <h2 style={{ margin: 0 }}>{t('statistics.criterion_avg')}</h2>
                                <button className="btn btn-ghost btn-sm" onClick={() => setCriterionFullscreen(false)}>
                                    {t('statistics.action_close_fullscreen')}
                                </button>
                            </div>
                            {renderCriterionChart(Math.min(window.innerHeight * 0.7, 600))}
                        </div>
                    </div>,
                    document.body
                )}
        </>
    );
}
