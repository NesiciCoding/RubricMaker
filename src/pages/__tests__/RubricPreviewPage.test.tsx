import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { DEFAULT_FORMAT, type Rubric } from '../../types';
import { encodeRubricShareCode } from '../../utils/rubricImport';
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

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string) => key,
        i18n: { language: 'en', changeLanguage: vi.fn() },
    }),
    Trans: ({ i18nKey }: { i18nKey: string }) => React.createElement('span', null, i18nKey),
}));

vi.mock('../../data/cefrDescriptors', () => ({
    CEFR_LEVELS: ['A1', 'B1'],
    CEFR_SKILLS: ['reading', 'writing'],
    CEFR_SKILL_LABELS: {
        reading: { en: 'Reading', nl: 'Lezen' },
        writing: { en: 'Writing', nl: 'Schrijven' },
    },
    CEFR_LEVEL_COLORS: { A1: '#green', B1: '#blue' },
    CEFR_LEVEL_DESCRIPTORS: {},
    CEFR_DESCRIPTORS: [],
    getCefrDescriptors: vi.fn(() => []),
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

// ─── RubricPreviewPage — valid code ──────────────────────────────────────────

describe('RubricPreviewPage — valid rubric code', () => {
    let RubricPreviewPage: React.ComponentType;
    let validCode: string;

    beforeEach(async () => {
        const mod = await import('../RubricPreviewPage');
        RubricPreviewPage = mod.default;
        validCode = encodeRubricShareCode(mockRubric);
        vi.clearAllMocks();
    });

    it('renders rubric name from valid code', () => {
        renderPage(<RubricPreviewPage />, `/preview/${validCode}`, '/preview/:code');
        expect(screen.getByText('Essay Rubric')).toBeInTheDocument();
    });

    it('renders rubric subject', () => {
        renderPage(<RubricPreviewPage />, `/preview/${validCode}`, '/preview/:code');
        expect(screen.getByText('English')).toBeInTheDocument();
    });

    it('renders criterion title', () => {
        renderPage(<RubricPreviewPage />, `/preview/${validCode}`, '/preview/:code');
        expect(screen.getByText('Criterion 1')).toBeInTheDocument();
    });

    it('renders level labels', () => {
        renderPage(<RubricPreviewPage />, `/preview/${validCode}`, '/preview/:code');
        expect(screen.getByText('Excellent')).toBeInTheDocument();
        expect(screen.getByText('Good')).toBeInTheDocument();
    });

    it('shows rubric description', () => {
        renderPage(<RubricPreviewPage />, `/preview/${validCode}`, '/preview/:code');
        expect(screen.getByText('A test rubric description')).toBeInTheDocument();
    });

    it('links to the import route so a shared rubric can be adopted', () => {
        renderPage(<RubricPreviewPage />, `/preview/${validCode}`, '/preview/:code');
        expect(screen.getByRole('link', { name: /rubricPreview\.import_cta/ })).toHaveAttribute(
            'href',
            `/rubrics/import/${validCode}`
        );
    });

    it('renders in a main landmark with the rubric name as the tab title (#659)', async () => {
        renderPage(<RubricPreviewPage />, `/preview/${encodeRubricShareCode(mockRubric)}`, '/preview/:code');
        expect(screen.getByRole('main')).toBeInTheDocument();
        expect(screen.getByText('rubricPreview.badge')).toBeInTheDocument();
        expect(document.title).toBe('Essay Rubric');
        const { axe } = await import('jest-axe');
        const results = await axe(document.body, { rules: { 'color-contrast': { enabled: false } } });
        expect(results.violations).toEqual([]);
    });

    it('falls back to the invalid-link view when no code is provided', () => {
        renderPage(<RubricPreviewPage />, '/preview', '/preview/:code?');
        expect(screen.getByRole('heading', { name: 'rubricPreview.invalid_title' })).toBeInTheDocument();
    });

    it('applies default format colors when format fields are missing', () => {
        const bareRubric: Rubric = {
            ...mockRubric,
            format: {
                ...DEFAULT_FORMAT,
                accentColor: undefined,
                headerColor: undefined,
                headerTextColor: undefined,
                fontFamily: undefined,
                showPoints: undefined,
            } as unknown as Rubric['format'],
        };
        renderPage(<RubricPreviewPage />, `/preview/${encodeRubricShareCode(bareRubric)}`, '/preview/:code');
        expect(screen.getByText('Essay Rubric')).toBeInTheDocument();
    });

    it('renders criteria and levels without ids or level lists', () => {
        const sparseRubric: Rubric = {
            ...mockRubric,
            criteria: [
                {
                    id: 'c-no-levels',
                    title: 'Sparse Criterion',
                    description: 'No id, no levels',
                    weight: 100,
                } as unknown as Rubric['criteria'][number],
            ],
        };
        renderPage(<RubricPreviewPage />, `/preview/${encodeRubricShareCode(sparseRubric)}`, '/preview/:code');
        expect(screen.getByText('Sparse Criterion')).toBeInTheDocument();
    });

    it('renders levels without ids and a fixed-point level label', () => {
        const sparseLevelsRubric: Rubric = {
            ...mockRubric,
            format: { ...DEFAULT_FORMAT, showPoints: true } as Rubric['format'],
            criteria: [
                {
                    title: 'Points Criterion',
                    description: 'Levels with equal min/max',
                    weight: 100,
                    levels: [
                        {
                            label: 'Fixed',
                            minPoints: 50,
                            maxPoints: 50,
                            description: 'Fixed point',
                            subItems: [],
                        } as unknown as Rubric['criteria'][number]['levels'][number],
                        {
                            label: 'Range',
                            minPoints: 30,
                            maxPoints: 49,
                            description: 'Range',
                            subItems: [],
                        } as unknown as Rubric['criteria'][number]['levels'][number],
                    ],
                } as unknown as Rubric['criteria'][number],
            ],
        };
        renderPage(<RubricPreviewPage />, `/preview/${encodeRubricShareCode(sparseLevelsRubric)}`, '/preview/:code');
        expect(screen.getByText('Fixed')).toBeInTheDocument();
        expect(screen.getByText('rubricPreview.points_single')).toBeInTheDocument();
        expect(screen.getByText('rubricPreview.points_range')).toBeInTheDocument();
    });
});
