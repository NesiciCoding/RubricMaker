import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import NotFoundPage from '../NotFoundPage';
import React from 'react';
import {
    DEFAULT_FORMAT,
    type AppSettings,
    type Class,
    type Student,
    type Rubric,
    type StudentRubric,
} from '../../types';

const mockNavigate = vi.fn();
let mockLocationKey = 'default';

// The two suites in this file mock some modules differently: each such mock reads its exports from the
// suite that is running, which `mockSide.extra` names.
const mockSide = vi.hoisted(() => {
    const side = {
        extra: false,
        async pick(
            importOriginal: <T = unknown>() => Promise<T>,
            base: (importOriginal: <T = unknown>() => Promise<T>) => unknown,
            extra: (importOriginal: <T = unknown>() => Promise<T>) => unknown
        ) {
            const modules = [await base(importOriginal), await extra(importOriginal)] as Record<string, unknown>[];
            const out: Record<string, unknown> = {};
            for (const key of new Set(modules.flatMap((m) => Object.keys(m))))
                Object.defineProperty(out, key, { enumerable: true, get: () => modules[side.extra ? 1 : 0][key] });
            return out;
        },
    };
    return side;
});

// ─── Hoisted mock refs ────────────────────────────────────────────────────────

const mockEnterLocalMode = vi.hoisted(() => vi.fn());

vi.mock('react-router-dom', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        async (importOriginal) => {
            const actual = await importOriginal<typeof import('react-router-dom')>();
            return {
                ...actual,
                useNavigate: () => mockNavigate,
                useLocation: () => ({ pathname: '/nowhere/stale-link', key: mockLocationKey }),
            };
        },
        (importOriginal) => importOriginal()
    )
);

vi.mock('react-i18next', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        () => ({
            useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
        }),
        () => ({
            useTranslation: () => ({
                t: (key: string) => key,
                i18n: { language: 'en' },
            }),
            Trans: ({ i18nKey }: { i18nKey: string }) => React.createElement('span', null, i18nKey),
        })
    )
);

vi.mock('../../components/Layout/Topbar', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        () => ({ default: () => null }),
        (importOriginal) => importOriginal()
    )
);

vi.mock('../../context/AppContext', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        (importOriginal) => importOriginal(),
        () => ({
            useRoster: () => makeAppContextMock(),
            useStudents: () => makeAppContextMock(),
            useClasses: () => makeAppContextMock(),
            useGrading: () => makeAppContextMock(),
            useAuthoring: () => makeAppContextMock(),
            useAssessment: () => makeAppContextMock(),
            useEssays: () => makeAppContextMock(),
            useFlashcards: () => makeAppContextMock(),
            useSettings: () => makeAppContextMock(),
            usePlatform: () => makeAppContextMock(),
        })
    )
);

vi.mock('../../data/voTracks', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        (importOriginal) => importOriginal(),
        () => ({
            VO_TRACKS: [],
            VO_TRACK_LABELS: {},
            VO_TRACK_COLORS: {},
            VO_TRACK_DEFAULT_CEFR: {},
            getTrackBadgeColor: vi.fn(() => '#000'),
            getEffectiveVoTrack: vi.fn((s, c) => s?.voTrack ?? c?.voTrack),
            getClassVoTracks: vi.fn((c) => (c?.voTracks?.length ? c.voTracks : c?.voTrack ? [c.voTrack] : [])),
            classHasVoTrack: vi.fn((c, t) =>
                (c?.voTracks?.length ? c.voTracks : c?.voTrack ? [c.voTrack] : []).includes(t)
            ),
        })
    )
);

beforeEach(() => {
    mockSide.extra = false;
});

function renderPage() {
    return render(
        <MemoryRouter initialEntries={['/nowhere/stale-link']}>
            <NotFoundPage />
        </MemoryRouter>
    );
}

beforeEach(() => {
    mockNavigate.mockClear();
    mockLocationKey = 'default';
});

describe('NotFoundPage', () => {
    it('shows the requested path and links back into the app', () => {
        renderPage();

        expect(screen.getByText('/nowhere/stale-link')).toBeInTheDocument();
        expect(screen.getByText('notFound.quick_links')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'navigation.rubrics' })).toHaveAttribute('href', '/rubrics');
        expect(screen.getByRole('link', { name: 'navigation.students' })).toHaveAttribute('href', '/students');
        expect(screen.getByRole('link', { name: 'navigation.docs' })).toHaveAttribute('href', '/docs');
    });

    it('goes home instead of stepping back when the page was opened directly', () => {
        renderPage();

        fireEvent.click(screen.getByRole('button', { name: 'notFound.go_back' }));

        expect(mockNavigate).toHaveBeenCalledWith('/', { replace: true });
    });

    it('steps back through history when there is history to step through', () => {
        mockLocationKey = 'abc123';
        renderPage();

        fireEvent.click(screen.getByRole('button', { name: 'notFound.go_back' }));

        expect(mockNavigate).toHaveBeenCalledWith(-1);
    });
});

mockSide.extra = true;

// ─── Shared mock data ──────────────────────────────────────────────────────────

const mockSettings: AppSettings = {
    defaultGradeScaleId: 'gs1',
    theme: 'dark',
    language: 'en',
    accentColor: '#3b82f6',
    defaultFormat: DEFAULT_FORMAT,
};

const mockStudent: Student = { id: 's1', name: 'Alice', classId: 'c1' };

const mockClass: Class = { id: 'c1', name: 'Class A' };

const mockRubric: Rubric = {
    id: 'r1',
    name: 'Test Rubric',
    subject: 'English',
    description: '',
    criteria: [],
    gradeScaleId: 'gs1',
    format: DEFAULT_FORMAT,
    attachmentIds: [],
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
    totalMaxPoints: 100,
    scoringMode: 'weighted-percentage',
};

// ─── Module mocks ──────────────────────────────────────────────────────────────

const makeAppContextMock = () => ({
    rubrics: [mockRubric],
    students: [mockStudent],
    classes: [mockClass],
    studentRubrics: [] as StudentRubric[],
    selfAssessments: [],
    settings: mockSettings,
    updateSettings: vi.fn(),
    enterLocalMode: mockEnterLocalMode,
    connectForOAuth: vi.fn(() => Promise.resolve(true)),
    showMigrationPrompt: false,
    dismissMigrationPrompt: vi.fn(),
    getActiveGradeScale: vi.fn(),
});

// ─── Helper ────────────────────────────────────────────────────────────────────

function renderPage2(element: React.ReactElement, route = '/', path = '/') {
    return render(
        <MemoryRouter initialEntries={[route]}>
            <Routes>
                <Route path={path} element={element} />
            </Routes>
        </MemoryRouter>
    );
}

mockSide.extra = false;

describe('NotFoundPage', () => {
    mockSide.extra = true;

    beforeEach(() => {
        mockSide.extra = true;
    });

    it('renders without crash', async () => {
        const { default: NotFoundPage } = await import('../NotFoundPage');
        const { container } = renderPage2(<NotFoundPage />);
        expect(container.firstChild).toBeTruthy();
    });

    it('shows a 404 heading', async () => {
        const { default: NotFoundPage } = await import('../NotFoundPage');
        renderPage2(<NotFoundPage />);
        expect(screen.getByText('notFound.heading')).toBeInTheDocument();
    });

    it('shows a link to the dashboard', async () => {
        const { default: NotFoundPage } = await import('../NotFoundPage');
        renderPage2(<NotFoundPage />);
        expect(screen.getByRole('link', { name: 'notFound.go_dashboard' })).toBeInTheDocument();
    });

    it('renders the page title in the topbar', async () => {
        const { default: NotFoundPage } = await import('../NotFoundPage');
        renderPage2(<NotFoundPage />);
        expect(screen.getByText('tooltips.page_not_found')).toBeInTheDocument();
    });
});
