import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { DEFAULT_FORMAT } from '../../types';
import type { Rubric, Student, StudentRubric } from '../../types';
import PeerReviewAnalyticsPage from '../PeerReviewAnalyticsPage';
import React from 'react';

const mockRubric: Rubric = {
    id: 'r1',
    name: 'Essay Rubric',
    subject: 'English',
    description: 'Assess the essay',
    criteria: [
        {
            id: 'c1',
            title: 'Structure',
            description: '',
            weight: 50,
            levels: [
                { id: 'l1', label: 'Good', minPoints: 8, maxPoints: 10, description: '', subItems: [] },
                { id: 'l2', label: 'Weak', minPoints: 0, maxPoints: 5, description: '', subItems: [] },
            ],
        },
        {
            id: 'c2',
            title: 'Grammar',
            description: '',
            weight: 50,
            levels: [
                { id: 'l1', label: 'Good', minPoints: 8, maxPoints: 10, description: '', subItems: [] },
                { id: 'l2', label: 'Weak', minPoints: 0, maxPoints: 5, description: '', subItems: [] },
            ],
        },
    ],
    gradeScaleId: 'gs1',
    format: DEFAULT_FORMAT,
    attachmentIds: [],
    createdAt: '',
    updatedAt: '',
    totalMaxPoints: 20,
    scoringMode: 'total-points',
};

const mockStudentA: Student = { id: 's1', name: 'Alice', classId: 'c1' };
const mockStudentReviewer: Student = { id: 's2', name: 'Bob', classId: 'c1' };

const teacherBaseline: StudentRubric = {
    id: 'sr-baseline',
    rubricId: 'r1',
    studentId: 's1',
    overallComment: '',
    isPeerReview: false,
    entries: [
        { criterionId: 'c1', levelId: 'l1', overridePoints: 8, checkedSubItems: [], comment: '' },
        { criterionId: 'c2', levelId: 'l1', overridePoints: 8, checkedSubItems: [], comment: '' },
    ],
};

const peerReview: StudentRubric = {
    id: 'pr1',
    rubricId: 'r1',
    studentId: 's1',
    overallComment: '',
    isPeerReview: true,
    gradedBy: 's2',
    round: 1,
    entries: [
        { criterionId: 'c1', levelId: 'l1', overridePoints: 10, checkedSubItems: [], comment: 'Nice intro' },
        { criterionId: 'c2', levelId: 'l1', overridePoints: 9, checkedSubItems: [], comment: '' },
    ],
};

let mockUseApp: Record<string, unknown> & { settings?: Record<string, unknown> };

vi.mock('../../context/AppContext', () => ({
    useRoster: () => mockUseApp,
    useStudents: () => mockUseApp,
    useClasses: () => mockUseApp,
    useGrading: () => mockUseApp,
    useAuthoring: () => mockUseApp,
    useAssessment: () => mockUseApp,
    useEssays: () => mockUseApp,
    useFlashcards: () => mockUseApp,
    useSettings: () => mockUseApp,
    usePlatform: () => mockUseApp,
}));

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: Record<string, unknown>) => {
            if (opts && 'count' in opts) return `${key} (${opts.count})`;
            if (opts && 'n' in opts) return `${key} ${opts.n}`;
            if (opts && 'rubricName' in opts) return `${key}: ${opts.rubricName}`;
            return key;
        },
        i18n: { language: 'en' },
    }),
}));

const mocks = vi.hoisted(() => ({
    aggregatePeerReviews: vi.fn(),
}));

const mockNavigate = vi.fn();

// Real aggregation unless a test sets a return value.
vi.mock('../../utils/peerReviewAggregator', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../../utils/peerReviewAggregator')>();
    mocks.aggregatePeerReviews.mockImplementation(actual.aggregatePeerReviews);
    return { ...actual, aggregatePeerReviews: mocks.aggregatePeerReviews };
});

vi.mock('react-router-dom', async () => {
    const actual = await vi.importActual('react-router-dom');
    return { ...actual, useNavigate: () => mockNavigate };
});

function renderPage(initialEntries: string[] = ['/rubrics/r1/peer-analytics']) {
    return render(
        <MemoryRouter initialEntries={initialEntries}>
            <Routes>
                <Route path="/rubrics/:rubricId/peer-analytics" element={<PeerReviewAnalyticsPage />} />
            </Routes>
        </MemoryRouter>
    );
}

describe('PeerReviewAnalyticsPage', () => {
    const baseApp = {
        settings: { theme: 'dark', overdueReminderThreshold: 7 },
        updateSettings: vi.fn(),
    };

    it('shows the empty state when there are no peer reviews', () => {
        mockUseApp = {
            ...baseApp,
            rubrics: [mockRubric],
            students: [mockStudentA, mockStudentReviewer],
            peerReviews: [],
            studentRubrics: [teacherBaseline],
        };

        renderPage();

        expect(screen.getByText('peerAnalytics.empty_state')).toBeInTheDocument();
    });

    it('offers the page tour in the empty state, anchored on the rubric summary card', () => {
        mockUseApp = {
            ...baseApp,
            rubrics: [mockRubric],
            students: [mockStudentA, mockStudentReviewer],
            peerReviews: [],
            studentRubrics: [teacherBaseline],
        };

        const { container } = renderPage();

        expect(screen.getByText('tutorial.page_tour_button')).toBeInTheDocument();
        expect(container.querySelector('[data-tour="pa-header"]')).not.toBeNull();
        expect(container.querySelector('[data-tour="pa-heatmap"]')).not.toBeNull();
    });

    it('shows rubric-not-found state for an unknown rubric', () => {
        mockUseApp = {
            ...baseApp,
            rubrics: [],
            students: [],
            peerReviews: [],
            studentRubrics: [],
        };

        renderPage(['/rubrics/unknown/peer-analytics']);

        expect(screen.getByText('peerAnalytics.rubric_not_found')).toBeInTheDocument();
    });

    it('renders reviewer table and heatmap when peer reviews exist', async () => {
        mockUseApp = {
            ...baseApp,
            rubrics: [mockRubric],
            students: [mockStudentA, mockStudentReviewer],
            peerReviews: [peerReview],
            studentRubrics: [teacherBaseline],
        };

        renderPage();

        // The heatmap is deferred one frame, so the chart placeholder paints first — no blank gap.
        expect(document.querySelectorAll('.skeleton').length).toBeGreaterThan(0);
        // Reviewer name resolved via gradedBy (the table is not deferred)
        expect(screen.getByText('Bob')).toBeInTheDocument();
        // Heatmap renders the criteria headers once the frame lands
        expect(await screen.findByText('Structure')).toBeInTheDocument();
        expect(screen.getByText('Grammar')).toBeInTheDocument();
    });

    it('shows "Anonymous reviewer" when gradedBy is missing', () => {
        const anonymousReview: StudentRubric = { ...peerReview, id: 'pr2', gradedBy: undefined };
        mockUseApp = {
            ...baseApp,
            rubrics: [mockRubric],
            students: [mockStudentA, mockStudentReviewer],
            peerReviews: [anonymousReview],
            studentRubrics: [teacherBaseline],
        };

        renderPage();

        expect(screen.getByText('peerAnalytics.anonymous_reviewer')).toBeInTheDocument();
    });
});

describe('PeerReviewAnalyticsPage', () => {
    const mockRubric: Rubric = {
        id: 'r1',
        name: 'Essay Rubric',
        subject: 'English',
        description: 'Assess the essay',
        criteria: [{ id: 'c1', title: 'Structure', description: '', weight: 100, levels: [] }],
        gradeScaleId: 'gs1',
        format: DEFAULT_FORMAT,
        attachmentIds: [],
        createdAt: '',
        updatedAt: '',
        totalMaxPoints: 10,
        scoringMode: 'weighted-percentage',
    };

    const baseAnalytics = {
        totalReviews: 4,
        totalComparisons: 3,
        totalMissingBaseline: 2,
        criteria: [
            { criterionId: 'c1', commentCount: 5 },
            { criterionId: 'c2', commentCount: 1 },
        ],
        reviewers: [
            { reviewerId: 's2', reviewCount: 3, consistency: 0.857, leniencyBias: 0.123 },
            { reviewerId: 'anon', reviewCount: 1, consistency: null, leniencyBias: null },
            { reviewerId: 'neg', reviewCount: 1, consistency: 0.5, leniencyBias: -0.2 },
        ],
        rounds: [
            { round: 1, consistency: 0.8, leniencyBias: -0.1 },
            { round: 2, consistency: null, leniencyBias: 0.2 },
            { round: 3, consistency: 0.5, leniencyBias: null },
        ],
    };

    const oneRoundAnalytics = {
        ...baseAnalytics,
        rounds: [{ round: 1, consistency: 0.7, leniencyBias: 0 }],
    };

    function renderPage(initialEntries: string[] = ['/rubrics/r1/peer-analytics']) {
        return render(
            <MemoryRouter initialEntries={initialEntries}>
                <Routes>
                    <Route path="/rubrics/:rubricId/peer-analytics" element={<PeerReviewAnalyticsPage />} />
                </Routes>
            </MemoryRouter>
        );
    }

    let PeerReviewAnalyticsPage: React.ComponentType;

    beforeEach(async () => {
        mockNavigate.mockClear();
        mocks.aggregatePeerReviews.mockReturnValue(baseAnalytics);
        mockUseApp = {
            settings: { theme: 'dark', overdueReminderThreshold: 7 },
            updateSettings: vi.fn(),
            rubrics: [mockRubric],
            students: [{ id: 's2', name: 'Bob', classId: 'c1' }],
            peerReviews: [
                { id: 'pr1', round: 1 },
                { id: 'pr2', round: 2 },
                { id: 'pr3' }, // no round field → defaults to 1
            ],
            studentRubrics: [],
        };
        PeerReviewAnalyticsPage = (await import('../PeerReviewAnalyticsPage')).default;
    });

    it('renders the full analytics with round filter, reviewer rows, and trend', async () => {
        renderPage();
        expect(screen.getByText('peerAnalytics.title: Essay Rubric')).toBeInTheDocument();
        // missing baseline badge
        expect(screen.getByText('peerAnalytics.missing_baseline (2)')).toBeInTheDocument();
        // reviewer rows: resolved name, toFixed values, no-baseline fallbacks, positive bias sign
        expect(screen.getByText('Bob')).toBeInTheDocument();
        expect(screen.getByText('0.86')).toBeInTheDocument();
        expect(screen.getByText('+0.12')).toBeInTheDocument();
        expect(screen.getAllByText('peerAnalytics.no_baseline')).toHaveLength(2);
        // negative leniency renders with the minus sign already in toFixed
        expect(screen.getByText('-0.20')).toBeInTheDocument();
        // round buttons (round 3's null leniency exercises the trend `: 0` fallback)
        expect(screen.getByText('peerReview.round_n 1')).toBeInTheDocument();
        expect(screen.getByText('peerReview.round_n 2')).toBeInTheDocument();
        expect(screen.getByText('peerReview.round_n 3')).toBeInTheDocument();
        // Charts are deferred one frame; the trend placeholder precedes the real card.
        expect(document.querySelectorAll('.skeleton').length).toBeGreaterThan(0);
        // two rounds → trend chart renders
        expect(await screen.findByText('peerAnalytics.round_trend')).toBeInTheDocument();
    });

    it('filters by round via the selector buttons', () => {
        renderPage();
        fireEvent.click(screen.getByText('peerReview.round_n 1'));
        // the last aggregation ran on the round-filtered reviews (StrictMode may double-invoke earlier ones)
        const calls = mocks.aggregatePeerReviews.mock.calls;
        const last = calls[calls.length - 1];
        expect(last[1].some((pr: { round?: number }) => pr.round === 2)).toBe(false);
        // the all-rounds button re-selects everything (the memo short-circuits, no new call)
        const callsBefore = mocks.aggregatePeerReviews.mock.calls.length;
        fireEvent.click(screen.getByText('peerAnalytics.all_rounds'));
        expect(mocks.aggregatePeerReviews.mock.calls.length).toBe(callsBefore);
    });

    it('hides the trend chart for a single-round analytics', () => {
        mocks.aggregatePeerReviews.mockReturnValue(oneRoundAnalytics);
        renderPage();
        expect(screen.getByText('peerReview.round_n 1')).toBeInTheDocument();
        expect(screen.queryByText('peerAnalytics.round_trend')).not.toBeInTheDocument();
    });

    it('shows the empty state when analytics reports no reviews', () => {
        mocks.aggregatePeerReviews.mockReturnValue({ ...baseAnalytics, totalReviews: 0 });
        renderPage();
        expect(screen.getByText('peerAnalytics.empty_state')).toBeInTheDocument();
    });

    it('renders anonymous reviewer rows without a reviewer id', () => {
        mocks.aggregatePeerReviews.mockReturnValue({
            ...baseAnalytics,
            reviewers: [
                { reviewerId: undefined, reviewCount: 1, consistency: 0.5, leniencyBias: 0.1 },
                ...baseAnalytics.reviewers,
            ],
        });
        renderPage();
        expect(screen.getAllByText('peerAnalytics.anonymous_reviewer').length).toBeGreaterThan(0);
        expect(screen.getByText('peerAnalytics.missing_baseline (2)')).toBeInTheDocument();
    });

    it('shows the no-reviewers state and the not-found back button', () => {
        mocks.aggregatePeerReviews.mockReturnValueOnce({ ...baseAnalytics, reviewers: [] });
        renderPage();
        expect(screen.getByText('peerAnalytics.no_reviewers')).toBeInTheDocument();
        expect(screen.queryByText('Bob')).not.toBeInTheDocument();

        mockUseApp = { ...mockUseApp, rubrics: [] };
        renderPage(['/rubrics/unknown/peer-analytics']);
        fireEvent.click(screen.getByText('gradeStudent.action_back'));
        expect(mockNavigate).toHaveBeenCalledWith(-1);
    });
});
