import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi } from 'vitest';
import TestStatsView from '../TestStatsView';
import { buildTestStatistics } from '../../../utils/testStatistics';
import type { Class, Student, StudentTest, Test, TestQuestion } from '../../../types';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, params?: Record<string, unknown>) => (params?.number ? `${key}:${params.number}` : key),
        i18n: { language: 'en' },
    }),
}));

const classes: Class[] = [
    { id: 'c1', name: '3H1' },
    { id: 'c2', name: '3H2' },
];
const students: Student[] = Array.from({ length: 6 }, (_, i) => ({
    id: `s${i}`,
    name: `Student ${i}`,
    classId: i < 3 ? 'c1' : 'c2',
}));

const question = (id: string, sectionId: string, extra: Partial<TestQuestion> = {}) =>
    ({ id, prompt: `Part ${id}`, type: 'short-answer', points: 4, sectionId, ...extra }) as TestQuestion;

const test: Test = {
    id: 't1',
    name: 'Sections test',
    sections: [
        { id: 'sa', title: 'Reading' },
        { id: 'sb', title: 'Grammar' },
    ],
    questions: [
        question('q1', 'sa', {
            linkedCefrDescriptors: [
                {
                    descriptorId: 'd1',
                    level: 'B1',
                    skill: 'reading',
                    descriptionEn: 'Can read',
                    descriptionNl: 'Kan lezen',
                },
            ],
        }),
        question('q2', 'sa'),
        question('q3', 'sb'),
    ] as TestQuestion[],
    requireSEB: false,
    shuffleQuestions: false,
    createdAt: '2026-01-01T00:00:00Z',
    gradingNorm: { type: 'caesura', passPoints: 6 },
    gradeDecimals: 1,
};

const studentTests: StudentTest[] = students.map((s, i) => ({
    id: `st${i}`,
    testId: 't1',
    studentId: s.id,
    answers: ['q1', 'q2', 'q3'].map((questionId, qi) => ({
        questionId,
        response: 'x',
        pointsEarned: (i + qi) % 5,
    })),
    status: 'graded',
    startedAt: '2026-01-02T00:00:00Z',
    gradedAt: '2026-01-03T00:00:00Z',
}));

function renderView(overrides: Partial<Parameters<typeof TestStatsView>[0]> = {}) {
    const data = buildTestStatistics({ test, studentTests, students, classes, scale: null, passThreshold: 55 });
    return render(
        <MemoryRouter>
            <TestStatsView
                test={test}
                data={data}
                enrolledCount={students.length}
                show={() => true}
                distributionMode="letter"
                onDistributionModeChange={vi.fn()}
                questionChartType="bar"
                accentColor="#3b82f6"
                classTrend={[]}
                trendIncludesTests
                allClasses
                {...overrides}
            />
        </MemoryRouter>
    );
}

describe('TestStatsView', () => {
    it('shows norm grades, class comparison, skills, sections and the quality analysis', () => {
        renderView();
        expect(screen.getByText('statistics.tests.pass_rate', { selector: 'div' })).toBeInTheDocument();
        expect(screen.getByText('statistics.tests.mean_grade')).toBeInTheDocument();
        // A numeric norm buckets the distribution by grade, so the toggle reads "Grade".
        expect(screen.getByRole('button', { name: 'statistics.table_grade' })).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByText('statistics.tests.class_comparison')).toBeInTheDocument();
        expect(screen.getByText('statistics.tests.skills')).toBeInTheDocument();
        expect(screen.getByText('statistics.tests.sections')).toBeInTheDocument();
        expect(screen.getByText('statistics.tests.quality_title')).toBeInTheDocument();
        expect(screen.getByText('tests.quality.alpha')).toBeInTheDocument();
        expect(screen.getAllByText('Reading').length).toBeGreaterThan(0);
        expect(screen.getAllByText('Can read').length).toBeGreaterThan(0);
        expect(screen.getAllByText('statistics.tests.question_short:1').length).toBeGreaterThan(0);
    });

    it('labels score-only parts by name and hides cards the teacher switched off', () => {
        renderView({
            test: { ...test, scoreOnly: true },
            show: (id) => !['testSkills', 'testSections', 'testQuality', 'testClassComparison'].includes(id),
        });
        expect(screen.getAllByText('Part q1').length).toBeGreaterThan(0);
        expect(screen.queryByText('statistics.tests.skills')).not.toBeInTheDocument();
        expect(screen.queryByText('statistics.tests.sections')).not.toBeInTheDocument();
        expect(screen.queryByText('statistics.tests.quality_title')).not.toBeInTheDocument();
        expect(screen.queryByText('statistics.tests.class_comparison')).not.toBeInTheDocument();
    });

    it('switches the distribution mode and shows the percentage histogram', () => {
        const onChange = vi.fn();
        renderView({ distributionMode: 'percentage', onDistributionModeChange: onChange });
        fireEvent.click(screen.getByRole('button', { name: 'statistics.table_grade' }));
        expect(onChange).toHaveBeenCalledWith('letter');
        expect(screen.getByLabelText('statistics.score_histogram_aria_label')).toBeInTheDocument();
    });

    it('says when only totals were entered, so there is nothing per question', () => {
        const totals = studentTests.map((st) => ({ ...st, answers: [], rawTotalPoints: 6 }));
        const data = buildTestStatistics({
            test,
            studentTests: totals,
            students,
            classes,
            scale: null,
            passThreshold: 55,
        });
        render(
            <MemoryRouter>
                <TestStatsView
                    test={test}
                    data={data}
                    enrolledCount={students.length}
                    show={() => true}
                    distributionMode="letter"
                    onDistributionModeChange={vi.fn()}
                    questionChartType="radar"
                    accentColor="#3b82f6"
                    classTrend={[]}
                    trendIncludesTests={false}
                    allClasses={false}
                />
            </MemoryRouter>
        );
        expect(screen.getByText('statistics.tests.no_question_data')).toBeInTheDocument();
        expect(screen.queryByText('statistics.tests.heatmap')).not.toBeInTheDocument();
        expect(screen.getByText('statistics.tests.quality_no_data')).toBeInTheDocument();
    });

    it('counts absentees in the empty state', () => {
        const data = buildTestStatistics({
            test,
            studentTests: [{ ...studentTests[0], absent: true }],
            students,
            classes,
            scale: null,
            passThreshold: 55,
        });
        renderView({ data });
        expect(screen.getByText('statistics.tests.absent')).toBeInTheDocument();
        expect(screen.getByText('statistics.tests.no_results')).toBeInTheDocument();
    });
});
