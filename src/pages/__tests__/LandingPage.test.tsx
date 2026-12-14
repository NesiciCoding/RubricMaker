import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import {
    DEFAULT_FORMAT,
    type AppSettings,
    type Class,
    type Student,
    type Rubric,
    type StudentRubric,
} from '../../types';

const mockEnterLocalMode = vi.fn();
const mockConnectForOAuth = vi.fn();
const mockLoadSupabaseConfig = vi.fn();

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

const mockEnterLocalMode2 = vi.hoisted(() => vi.fn());

vi.mock('../../context/AppContext', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        () => ({
            usePlatform: () => ({
                enterLocalMode: mockEnterLocalMode,
                connectForOAuth: mockConnectForOAuth,
            }),
        }),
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

vi.mock('../../services/database/supabaseConfig', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        () => ({
            loadSupabaseConfig: mockLoadSupabaseConfig,
        }),
        (importOriginal) => importOriginal()
    )
);

vi.mock('../../components/auth/LoginButtons', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        () => ({
            default: ({ onNeedConfig }: { onNeedConfig: () => void }) =>
                React.createElement(
                    'button',
                    { onClick: onNeedConfig, 'data-testid': 'login-buttons' },
                    'login-buttons'
                ),
        }),
        (importOriginal) => importOriginal()
    )
);

vi.mock('react-i18next', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        (importOriginal) => importOriginal(),
        () => ({
            useTranslation: () => ({
                t: (key: string) => key,
                i18n: { language: 'en' },
            }),
            Trans: ({ i18nKey }: { i18nKey: string }) => React.createElement('span', null, i18nKey),
        })
    )
);

beforeEach(() => {
    mockSide.extra = false;
});

let PageComp: React.ComponentType;

describe('LandingPage', () => {
    beforeEach(async () => {
        mockEnterLocalMode.mockClear();
        mockConnectForOAuth.mockReset();
        mockConnectForOAuth.mockResolvedValue(true);
        mockLoadSupabaseConfig.mockReset();
        mockLoadSupabaseConfig.mockReturnValue(null);
        const mod = await import('../LandingPage');
        PageComp = mod.default;
    });

    it('renders the landing page and enters local mode', () => {
        render(<PageComp />);
        expect(screen.getByText('tooltips.landing_tryout_title')).toBeInTheDocument();
        expect(screen.getByText('tooltips.landing_teacher_title')).toBeInTheDocument();
        expect(screen.getByText('tooltips.landing_student_title')).toBeInTheDocument();
        expect(screen.getByText("What's included")).toBeInTheDocument();
        expect(screen.getByText('For teachers')).toBeInTheDocument();
        expect(screen.getByText('For students')).toBeInTheDocument();
        // Feature titles from both groups.
        expect(screen.getByText('Rubric Builder')).toBeInTheDocument();
        expect(screen.getByText('View Feedback')).toBeInTheDocument();
        // Offline notice + privacy link.
        expect(screen.getByText('Privacy statement')).toBeInTheDocument();
        // Enter local mode.
        fireEvent.click(screen.getByText('Continue without account'));
        expect(mockEnterLocalMode).toHaveBeenCalled();
    });

    // F3: self-hosted Supabase config was removed from the landing page — cloud
    // sync is connected via Settings → Database. The login buttons' need-config
    // callback now shows a hint instead of opening an inline config form.
    it('shows a cloud hint instead of self-hosted config when login needs configuration', () => {
        render(<PageComp />);
        expect(screen.queryByText('Self-hosted / advanced')).not.toBeInTheDocument();
        expect(screen.queryByPlaceholderText('https://your-project.supabase.co')).not.toBeInTheDocument();
        fireEvent.click(screen.getAllByTestId('login-buttons')[0]);
        expect(screen.getByText(/Cloud sync is not configured on this device/)).toBeInTheDocument();
    });

    it('does not show the cloud hint when cloud sync is already configured', () => {
        mockLoadSupabaseConfig.mockReturnValue({ supabaseUrl: 'https://x.supabase.co', supabaseAnonKey: 'key-1' });
        render(<PageComp />);
        fireEvent.click(screen.getAllByTestId('login-buttons')[0]);
        expect(screen.queryByText(/Cloud sync is not configured on this device/)).not.toBeInTheDocument();
    });
});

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
    enterLocalMode: mockEnterLocalMode2,
    connectForOAuth: vi.fn(() => Promise.resolve(true)),
    showMigrationPrompt: false,
    dismissMigrationPrompt: vi.fn(),
    getActiveGradeScale: vi.fn(),
});

// ─── Helper ────────────────────────────────────────────────────────────────────

function renderPage(element: React.ReactElement, route = '/', path = '/') {
    return render(
        <MemoryRouter initialEntries={[route]}>
            <Routes>
                <Route path={path} element={element} />
            </Routes>
        </MemoryRouter>
    );
}

describe('LandingPage', () => {
    mockSide.extra = true;

    beforeEach(() => {
        mockSide.extra = true;
    });

    beforeEach(() => vi.clearAllMocks());

    it('renders without crash', async () => {
        const { default: LandingPage } = await import('../LandingPage');
        const { container } = renderPage(<LandingPage />);
        expect(container.firstChild).toBeTruthy();
    });

    it('shows the RubricMaker title', async () => {
        const { default: LandingPage } = await import('../LandingPage');
        renderPage(<LandingPage />);
        expect(screen.getByText('RubricMaker')).toBeInTheDocument();
    });

    it('shows the Teacher Login card', async () => {
        const { default: LandingPage } = await import('../LandingPage');
        renderPage(<LandingPage />);
        expect(screen.getByText('tooltips.landing_teacher_title')).toBeInTheDocument();
    });

    it('shows the Try-out / Offline card', async () => {
        const { default: LandingPage } = await import('../LandingPage');
        renderPage(<LandingPage />);
        expect(screen.getByText('tooltips.landing_tryout_title')).toBeInTheDocument();
    });

    it('shows the Student Login card', async () => {
        const { default: LandingPage } = await import('../LandingPage');
        renderPage(<LandingPage />);
        expect(screen.getByText('tooltips.landing_student_title')).toBeInTheDocument();
    });

    it('clicking "Continue without account" calls enterLocalMode', async () => {
        const { default: LandingPage } = await import('../LandingPage');
        renderPage(<LandingPage />);
        fireEvent.click(screen.getByRole('button', { name: /continue without account/i }));
        expect(mockEnterLocalMode2).toHaveBeenCalled();
    });

    // F3: self-hosted config removed from landing — connect via Settings → Database.
    it('does not render a Self-hosted section on the landing page', async () => {
        const { default: LandingPage } = await import('../LandingPage');
        renderPage(<LandingPage />);
        expect(screen.queryByText(/self-hosted/i)).not.toBeInTheDocument();
        expect(screen.queryByPlaceholderText(/your-project\.supabase\.co/i)).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /use this supabase instance/i })).not.toBeInTheDocument();
    });
});
