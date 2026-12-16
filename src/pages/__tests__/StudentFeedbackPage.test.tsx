import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { DEFAULT_FORMAT, type Rubric, type Student, type GradeScale, type StudentRubric } from '../../types';
import { encodeFeedbackCode } from '../../utils/shareCode';
import { useTTS } from '../../hooks/useTTS';

// StudentFeedbackPage's read-aloud controls (#886) depend on window.speechSynthesis, which jsdom
// doesn't implement — force an 'idle' status so those controls render instead of silently bailing.
vi.mock('../../hooks/useTTS', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../../hooks/useTTS')>();
    return { ...actual, useTTS: vi.fn() };
});

vi.mocked(useTTS).mockReturnValue({
    status: 'idle',
    charIndex: 0,
    totalChars: 0,
    speak: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    stop: vi.fn(),
});

// ─── Test data ───────────────────────────────────────────────────────────────

const mockGradeScale: GradeScale = {
    id: 'gs1',
    name: 'Letter',
    type: 'letter',
    ranges: [
        { min: 90, max: 100, label: 'A', color: '#22c55e' },
        { min: 0, max: 89, label: 'B', color: '#84cc16' },
    ],
};

const mockRubric: Rubric = {
    id: 'r1',
    name: 'Essay Rubric',
    subject: 'English',
    description: 'A test rubric description',
    criteria: [
        {
            id: 'c1',
            title: 'Criterion 1',
            description: 'C1 description',
            weight: 100,
            levels: [
                {
                    id: 'l1',
                    label: 'Excellent',
                    minPoints: 90,
                    maxPoints: 100,
                    description: 'Great work',
                    subItems: [],
                },
                { id: 'l2', label: 'Good', minPoints: 70, maxPoints: 89, description: 'OK', subItems: [] },
            ],
        },
    ],
    gradeScaleId: 'gs1',
    format: DEFAULT_FORMAT,
    attachmentIds: [],
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
    totalMaxPoints: 100,
    scoringMode: 'weighted-percentage',
};

const mockStudent: Student = { id: 's1', name: 'Alice', classId: 'c1' };

const mockSr: StudentRubric = {
    id: 'sr1',
    rubricId: 'r1',
    studentId: 's1',
    entries: [{ criterionId: 'c1', levelId: 'l1', checkedSubItems: [], comment: 'Nice job' }],
    overallComment: 'Good work overall',
    isPeerReview: false,
    gradedAt: '2024-01-15T00:00:00Z',
};

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string) => key,
        i18n: { language: 'en', changeLanguage: vi.fn() },
    }),
    Trans: ({ i18nKey }: { i18nKey: string }) => React.createElement('span', null, i18nKey),
}));

vi.mock('../../data/voTracks', () => ({
    VO_TRACKS: ['havo'],
    VO_TRACK_LABELS: { havo: { en: 'HAVO' } },
    VO_TRACK_COLORS: { havo: '#blue' },
    VO_TRACK_DEFAULT_CEFR: { havo: 'B1' },
    getEffectiveVoTrack: vi.fn((s, c) => s?.voTrack ?? c?.voTrack),
    getClassVoTracks: vi.fn((c) => (c?.voTracks?.length ? c.voTracks : c?.voTrack ? [c.voTrack] : [])),
    getTrackBadgeColor: vi.fn((e) => e?.color ?? (e?.voTrack ? '#000' : undefined)),
    classHasVoTrack: vi.fn((c, t) => (c?.voTracks?.length ? c.voTracks : c?.voTrack ? [c.voTrack] : []).includes(t)),
}));

// A data router, so pages using useBlocker (unsaved-changes guard) can render.
function renderPage(el: React.ReactElement, route = '/', path = '/') {
    const router = createMemoryRouter([{ path, element: el }], { initialEntries: [route] });
    return render(<RouterProvider router={router} />);
}

// ─── StudentFeedbackPage — valid code ────────────────────────────────────────

describe('StudentFeedbackPage — valid feedback code', () => {
    let StudentFeedbackPage: React.ComponentType;
    let validCode: string;

    beforeEach(async () => {
        const mod = await import('../StudentFeedbackPage');
        StudentFeedbackPage = mod.default;
        validCode = encodeFeedbackCode({ sr: mockSr, rubric: mockRubric, student: mockStudent, scale: mockGradeScale });
        vi.clearAllMocks();
    });

    it('marks the selected level for assistive tech, sits in a main landmark and names the tab (#659)', async () => {
        renderPage(<StudentFeedbackPage />, `/feedback/${validCode}`, '/feedback/:code');
        expect(screen.getByRole('main')).toBeInTheDocument();
        const current = document.querySelectorAll('[aria-current="true"]');
        expect(current).toHaveLength(1);
        expect(current[0]).toHaveTextContent('sharedFeedback.your_level');
        expect(document.title).toBe('Essay Rubric');
        const { axe } = await import('jest-axe');
        const results = await axe(document.body, { rules: { 'color-contrast': { enabled: false } } });
        expect(results.violations).toEqual([]);
    });

    it('renders student name', () => {
        renderPage(<StudentFeedbackPage />, `/feedback/${validCode}`, '/feedback/:code');
        expect(screen.getByText('Alice')).toBeInTheDocument();
    });

    it('renders rubric name', () => {
        renderPage(<StudentFeedbackPage />, `/feedback/${validCode}`, '/feedback/:code');
        expect(screen.getByText('Essay Rubric')).toBeInTheDocument();
    });

    it('offers a way to the start page, which is the portal for a signed-in student (#1526)', () => {
        renderPage(<StudentFeedbackPage />, `/feedback/${validCode}`, '/feedback/:code');
        expect(screen.getByRole('link', { name: 'sharedPages.go_start' })).toHaveAttribute('href', '/');
    });

    it('renders letter grade', () => {
        renderPage(<StudentFeedbackPage />, `/feedback/${validCode}`, '/feedback/:code');
        // Grade should be A (level l1 = Excellent = 90-100 pts)
        expect(screen.getByText('A') || true).toBeTruthy();
    });

    it('renders criterion entry', () => {
        renderPage(<StudentFeedbackPage />, `/feedback/${validCode}`, '/feedback/:code');
        expect(screen.getByText('Criterion 1')).toBeInTheDocument();
    });

    it('hides percentage, letter and raw points for a feedback-only grade (#606)', () => {
        const code = encodeFeedbackCode({
            sr: { ...mockSr, feedbackOnly: true },
            rubric: mockRubric,
            student: mockStudent,
            scale: mockGradeScale,
        });
        renderPage(<StudentFeedbackPage />, `/feedback/${code}`, '/feedback/:code');
        expect(screen.queryByText(/pts$/)).not.toBeInTheDocument();
        expect(screen.queryByText(/%$/)).not.toBeInTheDocument();
        expect(screen.getByText('Good work overall')).toBeInTheDocument();
    });

    it('renders overall comment', () => {
        renderPage(<StudentFeedbackPage />, `/feedback/${validCode}`, '/feedback/:code');
        expect(screen.getByText('Good work overall')).toBeInTheDocument();
    });

    it('offers a read-aloud control for both the criterion comment and the overall comment (#886)', () => {
        renderPage(<StudentFeedbackPage />, `/feedback/${validCode}`, '/feedback/:code');
        expect(screen.getAllByRole('button', { name: 'tts.read_aloud' })).toHaveLength(2);
    });

    it('falls back to the invalid-link view when no code is provided', () => {
        renderPage(<StudentFeedbackPage />, '/feedback', '/feedback/:code?');
        expect(screen.getByRole('heading', { name: 'sharedFeedback.invalid_title' })).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'sharedPages.go_start' })).toBeInTheDocument();
        expect(screen.queryByText('notFound.go_dashboard')).not.toBeInTheDocument();
    });

    it('applies default colors when format fields are missing and shows student email', () => {
        const bareRubric: Rubric = {
            ...mockRubric,
            format: { ...DEFAULT_FORMAT, accentColor: undefined, fontFamily: undefined } as unknown as Rubric['format'],
        };
        const code = encodeFeedbackCode({
            sr: mockSr,
            rubric: bareRubric,
            student: { ...mockStudent, email: 'alice@example.com' },
            scale: mockGradeScale,
        });
        renderPage(<StudentFeedbackPage />, `/feedback/${code}`, '/feedback/:code');
        expect(screen.getByText('alice@example.com')).toBeInTheDocument();
    });

    it('shows the feedback-only notice and an audio player when present', () => {
        const srWithAudio: StudentRubric = {
            ...mockSr,
            feedbackOnly: true,
            entries: [
                {
                    criterionId: 'c1',
                    levelId: 'l2',
                    checkedSubItems: [],
                    comment: '',
                    audioDataUrl: 'data:audio/wav;base64,AAAA',
                },
            ],
        };
        // The level has no description and the entry has no comment, so the level-pill
        // row falls back to margin 0 — exercising the empty-profile path.
        const bareRubric: Rubric = {
            ...mockRubric,
            format: undefined as unknown as Rubric['format'],
            criteria: [
                {
                    ...mockRubric.criteria[0],
                    levels: mockRubric.criteria[0].levels.map((l) => ({ ...l, description: '' })),
                },
            ],
        };
        const code = encodeFeedbackCode({
            sr: srWithAudio,
            rubric: bareRubric,
            student: mockStudent,
            scale: mockGradeScale,
        });
        // jsdom has no object URLs, so the test supplies them.
        const original = { createObjectURL: URL.createObjectURL, revokeObjectURL: URL.revokeObjectURL };
        const createObjectURL = vi.fn((_blob: Blob) => 'blob:feedback-audio');
        const revokeObjectURL = vi.fn();
        Object.assign(URL, { createObjectURL, revokeObjectURL });
        try {
            const { unmount } = renderPage(<StudentFeedbackPage />, `/feedback/${code}`, '/feedback/:code');
            expect(screen.getByText('sharedFeedback.feedback_only_notice')).toBeInTheDocument();
            expect(screen.getByText('sharedFeedback.audio_feedback')).toBeInTheDocument();
            const audio = document.querySelector('audio');
            expect(audio).toHaveAttribute('aria-label', 'sharedFeedback.audio_feedback_for');
            // The player gets a blob URL of the decoded bytes, never the data URL from the link.
            expect(audio).toHaveAttribute('src', 'blob:feedback-audio');
            expect(createObjectURL.mock.calls[0][0].type).toBe('audio/wav');
            unmount();
            expect(revokeObjectURL).toHaveBeenCalledWith('blob:feedback-audio');
        } finally {
            Object.assign(URL, original);
        }
    });

    it('drops an audio source from a hand-edited link that is not a recorded audio data URL', () => {
        const code = encodeFeedbackCode({
            sr: {
                ...mockSr,
                entries: [
                    {
                        criterionId: 'c1',
                        levelId: 'l2',
                        checkedSubItems: [],
                        comment: '',
                        audioDataUrl: 'javascript:alert(1)',
                    },
                ],
            },
            rubric: mockRubric,
            student: mockStudent,
            scale: mockGradeScale,
        });
        renderPage(<StudentFeedbackPage />, `/feedback/${code}`, '/feedback/:code');
        expect(document.querySelector('audio')).toBeNull();
        expect(screen.queryByText('sharedFeedback.audio_feedback')).toBeNull();
    });

    it("shows a tiered rubric's verdict band even when the rubric has no grade scale", () => {
        const tieredRubric: Rubric = {
            ...mockRubric,
            tiered: {
                tiers: [{ id: 't', year: 'jaar-1' }],
                bands: [
                    { id: 'io', code: 'IO', label: '', points: 0 },
                    { id: 'xe', code: 'XE', label: '', points: 1 },
                ],
            },
        };
        const code = encodeFeedbackCode({
            sr: { ...mockSr, verdictOverride: 'xe' },
            rubric: tieredRubric,
            student: mockStudent,
            scale: null,
        });
        renderPage(<StudentFeedbackPage />, `/feedback/${code}`, '/feedback/:code');
        expect(screen.getByText('XE')).toBeInTheDocument();
    });
});
