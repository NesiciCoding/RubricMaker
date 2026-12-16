import React from 'react';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { encodeEssayAssignment } from '../../utils/shareCode';
import type { EssayAssignment } from '../../types';

// ── Mocks ─────────────────────────────────────────────────────────────────────

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string) => key,
        // A non-English interface, so tests can tell essay content language from it.
        i18n: { language: 'nl', changeLanguage: vi.fn() },
    }),
    Trans: ({ i18nKey }: { i18nKey: string }) => React.createElement('span', null, i18nKey),
    initReactI18next: { type: '3rdParty', init: vi.fn() },
}));

// Replace TipTap-heavy editor with a plain textarea
vi.mock('../../components/Editor/EssayEditor', () => ({
    default: ({
        content,
        onChange,
        lang,
    }: {
        content: string;
        onChange: (html: string) => void;
        editable?: boolean;
        placeholder?: string;
        lang?: string;
    }) => (
        <textarea data-testid="essay-editor" lang={lang} value={content} onChange={(e) => onChange(e.target.value)} />
    ),
}));

// Stub TTS controls added in the main-branch merge
vi.mock('../../components/Essay/EssayTTSControls', () => ({
    default: ({ lang }: { lang: string }) => <div data-testid="essay-tts" data-lang={lang} />,
}));

// Capture what gets encoded so we can assert on wordLimitStatus without DB calls
vi.mock('../../utils/shareCode', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../../utils/shareCode')>();
    return { ...actual, encodeEssaySubmission: vi.fn().mockReturnValue('MOCK_SUBMISSION_CODE') };
});

vi.mock('../../utils/nanoid', () => ({ nanoid: () => 'test-submission-id' }));

// Default: telemetry disabled (no DB) so existing offline-path tests are unaffected.
const mockFlush = vi.fn().mockReturnValue([]);
let mockIsBroadcasting = false;
vi.mock('../../hooks/useLiveSessionTelemetry', () => ({
    useLiveSessionTelemetry: () => ({
        events: [],
        flush: mockFlush,
        confirmHandIn: vi.fn(),
        isBroadcasting: mockIsBroadcasting,
    }),
}));

import { encodeEssaySubmission } from '../../utils/shareCode';
vi.mock('../../utils/sebConfig', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../../utils/sebConfig')>();
    return { ...actual, quitSafeExamBrowser: vi.fn() };
});

import StudentEssayPage from '../StudentEssayPage';
import { buildSebQuitUrl, quitSafeExamBrowser } from '../../utils/sebConfig';

const mockEncode = vi.mocked(encodeEssaySubmission);

// ── Helpers ───────────────────────────────────────────────────────────────────

// Assignments without supabaseUrl/supabaseAnonKey use the offline (legacy-code) path,
// keeping tests free of network activity.
const makeAssignment = (overrides: Partial<EssayAssignment> = {}): EssayAssignment => ({
    rubricId: 'r1',
    studentId: 's1',
    teacherKey: 'tk1',
    title: 'Test Essay',
    readOnlyAfterSubmit: false,
    requireSEB: false,
    createdAt: '2025-01-01T00:00:00.000Z',
    ...overrides,
});

function renderPage(assignment: EssayAssignment, query = '') {
    const code = encodeEssayAssignment(assignment);
    render(
        <MemoryRouter initialEntries={[`/essay/${code}${query}`]}>
            <Routes>
                <Route path="/essay/:code" element={<StudentEssayPage />} />
                <Route path="/portal/:studentId" element={<p>portal-page</p>} />
                <Route path="/" element={<p>start-page</p>} />
            </Routes>
        </MemoryRouter>
    );
}

function setContent(words: number) {
    // Plain text works fine — countWords strips HTML so no tags needed
    const text = Array.from({ length: words }, (_, i) => `word${i + 1}`).join(' ');
    fireEvent.change(screen.getByTestId('essay-editor'), { target: { value: text } });
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('StudentEssayPage — Exit (#1526)', () => {
    it('returns to the portal tab that opened the essay', async () => {
        renderPage(makeAssignment(), '?from=%2Fportal%2Fs1%3Ftab%3Dassignments');
        fireEvent.click(await screen.findByRole('button', { name: 'essay.exit' }));
        expect(await screen.findByText('portal-page')).toBeInTheDocument();
    });

    it('goes to the start page from a shared link with nothing to go back to', async () => {
        renderPage(makeAssignment());
        fireEvent.click(await screen.findByRole('button', { name: 'essay.exit' }));
        expect(await screen.findByText('start-page')).toBeInTheDocument();
    });

    it('ignores a from that is not a portal page', async () => {
        renderPage(makeAssignment(), '?from=%2Fsettings');
        fireEvent.click(await screen.findByRole('button', { name: 'essay.exit' }));
        expect(await screen.findByText('start-page')).toBeInTheDocument();
    });

    it('offers no Exit inside Safe Exam Browser, where it would strand the student in the app', async () => {
        const original = window.navigator.userAgent;
        Object.defineProperty(window.navigator, 'userAgent', { value: 'Mozilla/5.0 SEB/3.10', configurable: true });
        try {
            renderPage(makeAssignment(), '?from=%2Fportal%2Fs1%3Ftab%3Dassignments');
            await screen.findByTestId('essay-editor');
            expect(screen.queryByRole('button', { name: 'essay.exit' })).toBeNull();
        } finally {
            Object.defineProperty(window.navigator, 'userAgent', { value: original, configurable: true });
        }
    });
});

describe('StudentEssayPage — submit button state', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        sessionStorage.clear();
        localStorage.clear();
    });

    it('treats the prompt, the essay and its read-aloud as English whatever the interface language is', () => {
        renderPage(makeAssignment({ prompt: 'Describe your town.' }));
        expect(screen.getByText('Describe your town.').getAttribute('lang')).toBe('en');
        expect(screen.getByTestId('essay-editor').getAttribute('lang')).toBe('en');
        expect(screen.getByTestId('essay-tts').getAttribute('data-lang')).toBe('en');
    });

    it('hides the prompt and editor until the essay opens', () => {
        renderPage(makeAssignment({ prompt: 'Describe your town.', opensAt: '2999-01-01T09:00:00.000Z' }));
        expect(screen.getByText('essay.not_open_title')).toBeInTheDocument();
        expect(screen.queryByText('Describe your town.')).not.toBeInTheDocument();
        expect(screen.queryByTestId('essay-editor')).not.toBeInTheDocument();
    });

    it('offers a way out of Safe Exam Browser while the essay is locked', () => {
        const original = window.navigator.userAgent;
        Object.defineProperty(window.navigator, 'userAgent', { value: 'Mozilla/5.0 SEB/3.5', configurable: true });
        try {
            renderPage(makeAssignment({ prompt: 'Describe your town.', opensAt: '2999-01-01T09:00:00.000Z' }));
            expect(screen.queryByText('Describe your town.')).not.toBeInTheDocument();
            fireEvent.click(screen.getByRole('button', { name: /tests\.taking\.seb_quit/ }));
            expect(quitSafeExamBrowser).toHaveBeenCalledWith(buildSebQuitUrl());
        } finally {
            Object.defineProperty(window.navigator, 'userAgent', { value: original, configurable: true });
        }
    });

    it('shows submit button and is enabled when no word limits are configured', () => {
        renderPage(makeAssignment());
        setContent(500);
        // t('essay.submit_btn') returns the key verbatim with the mock
        const btn = screen.getByRole('button', { name: /essay\.submit_btn/i });
        expect(btn).not.toBeDisabled();
    });

    it('shows submit button and is enabled when word count is within the configured range', () => {
        renderPage(makeAssignment({ minWords: 5, maxWords: 100 }));
        setContent(50);
        expect(screen.getByRole('button', { name: /essay\.submit_btn/i })).not.toBeDisabled();
    });

    it('shows word-limit warning and is disabled when word count exceeds maxWords', () => {
        renderPage(makeAssignment({ maxWords: 5 }));
        setContent(6);
        // t('essay.too_many_words') returns the key verbatim with the mock
        const btn = screen.getByRole('button', { name: /essay\.too_many_words/i });
        expect(btn).toBeInTheDocument();
        expect(btn).toBeDisabled();
    });

    it('shows over-limit message next to the button when over maxWords', () => {
        renderPage(makeAssignment({ maxWords: 5 }));
        setContent(6);
        // t('essay.over_limit', { count: 1 }) returns the key verbatim with the mock
        expect(screen.getByText(/essay\.over_limit/i)).toBeInTheDocument();
    });

    it('re-enables the submit button once word count drops back to or below maxWords', () => {
        renderPage(makeAssignment({ maxWords: 5 }));
        setContent(6); // over
        expect(screen.getByRole('button', { name: /essay\.too_many_words/i })).toBeDisabled();
        setContent(5); // exactly at limit
        expect(screen.getByRole('button', { name: /essay\.submit_btn/i })).not.toBeDisabled();
    });

    it('shows submit button and is enabled when under minWords (under-limit is flagged, not blocked)', () => {
        renderPage(makeAssignment({ minWords: 50, maxWords: 200 }));
        setContent(10); // under minWords — submission is still allowed
        expect(screen.getByRole('button', { name: /essay\.submit_btn/i })).not.toBeDisabled();
    });
});

describe('StudentEssayPage — wordLimitStatus in submission', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        sessionStorage.clear();
        localStorage.clear();
    });

    it('encodes wordLimitStatus "ok" when within range', async () => {
        renderPage(makeAssignment({ minWords: 2, maxWords: 10 }));
        setContent(5);
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /essay\.submit_btn/i }));
        });
        expect(mockEncode).toHaveBeenCalledWith(expect.objectContaining({ wordLimitStatus: 'ok' }));
    });

    it('encodes wordLimitStatus "under" when below minWords', async () => {
        renderPage(makeAssignment({ minWords: 10, maxWords: 100 }));
        setContent(3); // under minWords — submit is still allowed
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /essay\.submit_btn/i }));
        });
        expect(mockEncode).toHaveBeenCalledWith(expect.objectContaining({ wordLimitStatus: 'under' }));
    });

    it('encodes wordLimitStatus undefined when no limits are configured', async () => {
        renderPage(makeAssignment()); // no minWords / maxWords
        setContent(20);
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /essay\.submit_btn/i }));
        });
        expect(mockEncode).toHaveBeenCalledWith(expect.objectContaining({ wordLimitStatus: undefined }));
    });
});

describe('StudentEssayPage — timer auto-submit', () => {
    afterEach(() => {
        vi.useRealTimers();
        vi.clearAllMocks();
        sessionStorage.clear();
        localStorage.clear();
    });

    it('auto-submits when time expires and word count is within the limit', async () => {
        vi.useFakeTimers();
        renderPage(makeAssignment({ maxWords: 10, timeLimitMinutes: 1 }));
        setContent(5); // within limit

        await act(async () => {
            vi.advanceTimersByTime(61_000);
        });

        expect(mockEncode).toHaveBeenCalled();
        expect(mockEncode).toHaveBeenCalledWith(expect.objectContaining({ wordLimitStatus: 'ok' }));
    });

    it('auto-submits even when word count exceeds maxWords — word limit does not block the timer', async () => {
        vi.useFakeTimers();
        renderPage(makeAssignment({ maxWords: 3, timeLimitMinutes: 1 }));
        setContent(6); // over limit

        await act(async () => {
            vi.advanceTimersByTime(61_000);
        });

        // Submission must fire; word limit affects the button only, not the countdown
        expect(mockEncode).toHaveBeenCalled();
        expect(mockEncode).toHaveBeenCalledWith(expect.objectContaining({ wordLimitStatus: 'over' }));
    });
});

describe('StudentEssayPage — handed-in timed essay (#717)', () => {
    afterEach(() => {
        vi.useRealTimers();
        vi.clearAllMocks();
        sessionStorage.clear();
        localStorage.clear();
    });

    it('stays handed in after a reload instead of restarting the countdown', async () => {
        vi.useFakeTimers();
        const assignment = makeAssignment({ timeLimitMinutes: 1 });
        renderPage(assignment);
        setContent(5);
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /essay\.submit_btn/i }));
        });
        expect(mockEncode).toHaveBeenCalledTimes(1);
        cleanup();

        renderPage(assignment);
        expect(screen.getByDisplayValue('MOCK_SUBMISSION_CODE')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /essay\.submit_btn/i })).not.toBeInTheDocument();
        await act(async () => {
            vi.advanceTimersByTime(61_000);
        });
        expect(mockEncode).toHaveBeenCalledTimes(1);
    });
});

describe('StudentEssayPage — live monitoring telemetry', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        sessionStorage.clear();
        localStorage.clear();
        mockIsBroadcasting = false;
        mockFlush.mockReturnValue([]);
    });

    it('does not show the live-monitoring disclosure when telemetry is not broadcasting', () => {
        mockIsBroadcasting = false;
        renderPage(makeAssignment());
        setContent(10);
        expect(screen.queryByText('tests.monitor.liveDisclosure')).not.toBeInTheDocument();
    });

    it('shows the live-monitoring disclosure when telemetry is broadcasting', () => {
        mockIsBroadcasting = true;
        renderPage(makeAssignment());
        setContent(10);
        expect(screen.getByText('tests.monitor.liveDisclosure')).toBeInTheDocument();
    });

    it('hides the live-monitoring disclosure once the essay is submitted', async () => {
        mockIsBroadcasting = true;
        renderPage(makeAssignment());
        setContent(10);
        expect(screen.getByText('tests.monitor.liveDisclosure')).toBeInTheDocument();

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /essay\.submit_btn/i }));
        });

        expect(screen.queryByText('tests.monitor.liveDisclosure')).not.toBeInTheDocument();
    });

    it('flushes telemetry events into the submission', async () => {
        const flushedEvents = [{ type: 'tab_switch' as const, at: '2026-06-13T10:00:00.000Z' }];
        mockFlush.mockReturnValue(flushedEvents);
        renderPage(makeAssignment());
        setContent(10);

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /essay\.submit_btn/i }));
        });

        expect(mockFlush).toHaveBeenCalled();
        expect(mockEncode).toHaveBeenCalledWith(expect.objectContaining({ events: flushedEvents }));
    });
});

describe('StudentEssayPage — SEB quit button', () => {
    const originalUserAgent = window.navigator.userAgent;

    beforeEach(() => {
        vi.clearAllMocks();
        sessionStorage.clear();
        localStorage.clear();
        Object.defineProperty(window.navigator, 'userAgent', {
            value: 'Mozilla/5.0 (X11; Linux x86_64) SEB 3.10.2',
            configurable: true,
        });
    });

    afterEach(() => {
        Object.defineProperty(window.navigator, 'userAgent', { value: originalUserAgent, configurable: true });
        vi.restoreAllMocks();
    });

    it('offers a manual quit on the submitted screen that navigates to the quit URL', async () => {
        renderPage(makeAssignment());
        setContent(10);

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /essay\.submit_btn/i }));
        });

        fireEvent.click(screen.getByRole('button', { name: 'tests.taking.seb_quit' }));

        expect(quitSafeExamBrowser).toHaveBeenCalledWith(buildSebQuitUrl());
    });
});
