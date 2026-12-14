import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { encodeTestAssignment } from '../../utils/shareCode';
import { decodeTestSubmission } from '../../utils/shareCode';
import { encodeAudioResponse } from '../../utils/audioResponseCode';
import type { Test, TestAssignmentPayload } from '../../types';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: Record<string, unknown>) => {
            if (opts) return `${key} ${JSON.stringify(opts)}`;
            return key;
        },
    }),
}));

// useLiveSessionTelemetry's channel setup calls the real @supabase/supabase-js
// createClient whenever an assignment carries supabaseUrl (DB mode) — stub it so
// DB-mode tests below never attempt a real Realtime connection. Offline tests never
// set supabaseUrl, so hasDb is false there and this mock is simply never exercised,
// leaving their real-telemetry seb_status assertion unaffected.
vi.mock('@supabase/supabase-js', () => ({
    createClient: vi.fn(() => ({
        channel: vi.fn(() => ({
            on: vi.fn().mockReturnThis(),
            send: vi.fn(),
            subscribe: vi.fn().mockReturnThis(),
        })),
        removeChannel: vi.fn(),
    })),
}));

const mockEnsureSession = vi.fn();
const mockFetchAssignmentContent = vi.fn();
const mockSubmitTest = vi.fn();

vi.mock('../../services/database/TestAdapter', () => ({
    TestAdapter: class {
        ensureSession = mockEnsureSession;
        fetchAssignmentContent = mockFetchAssignmentContent;
        submitTest = mockSubmitTest;
        getClient = () => ({});
    },
}));

// Keeps the real buildSebQuitUrl/isRunningInSEB (so the auto-quit effect runs against the
// genuinely stubbed navigator.userAgent below) while letting tests observe/stub the actual
// window navigation.
vi.mock('../../utils/sebConfig', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../../utils/sebConfig')>();
    return { ...actual, quitSafeExamBrowser: vi.fn() };
});

import StudentTestPage from '../StudentTestPage';
import { buildSebQuitUrl, quitSafeExamBrowser } from '../../utils/sebConfig';

function stubInSeb() {
    const original = window.navigator.userAgent;
    Object.defineProperty(window.navigator, 'userAgent', {
        value: 'Mozilla/5.0 SEB/3.5',
        configurable: true,
    });
    return () => Object.defineProperty(window.navigator, 'userAgent', { value: original, configurable: true });
}

const makeTest = (overrides: Partial<Test> = {}): Test => ({
    id: 'test1',
    name: 'Sample Test',
    questions: [
        {
            id: 'q1',
            prompt: 'What is 2 + 2?',
            type: 'multiple-choice',
            points: 1,
            options: [
                { id: 'a', text: '3', isCorrect: false },
                { id: 'b', text: '4', isCorrect: true },
            ],
        },
        {
            id: 'q2',
            prompt: 'Describe your favourite season.',
            type: 'open',
            points: 2,
        },
    ],
    requireSEB: false,
    shuffleQuestions: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
});

const makeAssignment = (
    overrides: Partial<TestAssignmentPayload> = {},
    test: Test = makeTest()
): TestAssignmentPayload & { test: Test } => ({
    testId: 'test1',
    studentId: 's1',
    teacherKey: 'tk1',
    requireSEB: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    test,
    ...overrides,
});

function renderPage(assignment: TestAssignmentPayload & { test?: Test }) {
    const code = encodeTestAssignment(assignment as TestAssignmentPayload);
    render(
        <MemoryRouter initialEntries={[`/test/${code}`]}>
            <Routes>
                <Route path="/test/:code" element={<StudentTestPage />} />
            </Routes>
        </MemoryRouter>
    );
    return code;
}

// Submitting with unanswered questions first opens the review dialog.
async function submitAnywayIfAsked() {
    const button = screen.queryByText('tests.taking.review_submit_anyway');
    if (button) await act(async () => fireEvent.click(button));
}

describe('StudentTestPage — decode and render', () => {
    beforeEach(() => {
        localStorage.clear();
        sessionStorage.clear();
    });

    it('shows an invalid-link message for an undecodable code', () => {
        render(
            <MemoryRouter initialEntries={['/test/not-a-real-code']}>
                <Routes>
                    <Route path="/test/:code" element={<StudentTestPage />} />
                </Routes>
            </MemoryRouter>
        );
        expect(screen.getByText('tests.taking.invalid_link_title')).toBeInTheDocument();
    });

    it('shows an expired message when the assignment has passed its expiry', () => {
        renderPage(makeAssignment({ expiresAt: '2020-01-01T00:00:00.000Z' }));
        expect(screen.getByText(/tests\.taking\.expired_title/)).toBeInTheDocument();
    });

    it('locks an offline link until its start time and unlocks it on time', () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
        try {
            vi.setSystemTime(new Date('2026-03-02T08:00:00.000Z'));
            renderPage(makeAssignment({ opensAt: '2026-03-02T08:30:00.000Z' }));
            expect(screen.getByText('tests.taking.not_open_title')).toBeInTheDocument();
            expect(screen.queryByText('What is 2 + 2?')).not.toBeInTheDocument();

            act(() => {
                vi.advanceTimersByTime(30 * 60 * 1000 + 1000);
            });
            expect(screen.queryByText('tests.taking.not_open_title')).not.toBeInTheDocument();
            expect(screen.getByText('Sample Test')).toBeInTheDocument();
        } finally {
            vi.useRealTimers();
        }
    });

    it('does not lock an offline link whose start time has passed', () => {
        renderPage(makeAssignment({ opensAt: '2020-01-01T00:00:00.000Z' }));
        expect(screen.queryByText('tests.taking.not_open_title')).not.toBeInTheDocument();
        expect(screen.getByText('Sample Test')).toBeInTheDocument();
    });

    it('offers a way out of Safe Exam Browser while the test is locked', () => {
        const restore = stubInSeb();
        try {
            renderPage(makeAssignment({ opensAt: '2999-01-01T09:00:00.000Z' }));
            expect(screen.queryByText('What is 2 + 2?')).not.toBeInTheDocument();
            fireEvent.click(screen.getByRole('button', { name: /tests\.taking\.seb_quit/ }));
            expect(quitSafeExamBrowser).toHaveBeenCalledWith(buildSebQuitUrl());
        } finally {
            restore();
        }
    });

    it('renders the test name and the first question', () => {
        renderPage(makeAssignment());
        expect(screen.getByText('Sample Test')).toBeInTheDocument();
        expect(screen.getByText('What is 2 + 2?')).toBeInTheDocument();
    });

    it('renders multiple-choice options as radio buttons', () => {
        renderPage(makeAssignment());
        expect(screen.getByRole('radio', { name: '3' })).toBeInTheDocument();
        expect(screen.getByRole('radio', { name: '4' })).toBeInTheDocument();
    });

    it('navigates to the next question and renders the open-answer textarea', () => {
        renderPage(makeAssignment());
        fireEvent.click(screen.getByText('tests.taking.next'));
        expect(screen.getByText('Describe your favourite season.')).toBeInTheDocument();
        expect(screen.getByPlaceholderText('tests.taking.open_answer_placeholder')).toBeInTheDocument();
    });
});

describe('StudentTestPage — answering and offline submission', () => {
    beforeEach(() => {
        localStorage.clear();
        sessionStorage.clear();
    });

    it('produces a decodable submission code containing answers and events on submit', async () => {
        renderPage(makeAssignment());

        // Answer Q1 (multiple choice)
        fireEvent.click(screen.getByRole('radio', { name: '4' }));

        // Move to Q2 and answer (open)
        fireEvent.click(screen.getByText('tests.taking.next'));
        fireEvent.change(screen.getByPlaceholderText('tests.taking.open_answer_placeholder'), {
            target: { value: 'I love autumn.' },
        });

        // Submit
        await act(async () => {
            fireEvent.click(screen.getByText('tests.taking.submit_btn'));
        });

        expect(screen.getByText(/tests\.taking\.submitted_title\b/)).toBeInTheDocument();

        const textarea = screen.getByDisplayValue(/.+/) as HTMLTextAreaElement;
        const decoded = decodeTestSubmission(textarea.value);
        expect(decoded).not.toBeNull();
        expect(decoded!.testId).toBe('test1');
        expect(decoded!.studentId).toBe('s1');
        expect(decoded!.answers).toEqual(
            expect.arrayContaining([
                expect.objectContaining({ questionId: 'q1', response: 'b' }),
                expect.objectContaining({ questionId: 'q2', response: 'I love autumn.' }),
            ])
        );
        expect(Array.isArray(decoded!.events)).toBe(true);
        expect(decoded!.events!.some((e) => e.type === 'seb_status')).toBe(true);
    });

    it('asks how sure on closed questions of a cbm test and hands the rating in with the answer', async () => {
        renderPage(makeAssignment({}, makeTest({ mode: 'practice', confidenceMode: 'cbm' })));
        expect(screen.getByTestId('cbm-rules')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('radio', { name: '4' }));
        fireEvent.click(screen.getByRole('radio', { name: /tests\.taking\.confidence_3/ }));
        fireEvent.click(screen.getByText('tests.taking.next'));
        // The open question is not rated.
        expect(screen.queryByTestId('confidence-picker')).not.toBeInTheDocument();
        fireEvent.change(screen.getByPlaceholderText('tests.taking.open_answer_placeholder'), {
            target: { value: 'Spring.' },
        });
        await act(async () => {
            fireEvent.click(screen.getByText('tests.taking.submit_btn'));
        });
        const decoded = decodeTestSubmission((screen.getByDisplayValue(/.+/) as HTMLTextAreaElement).value);
        expect(decoded!.answers).toEqual([
            { questionId: 'q1', response: 'b', confidence: 3 },
            { questionId: 'q2', response: 'Spring.' },
        ]);
    });

    it('hands in a rating given after the answer', async () => {
        const test = makeTest({ mode: 'practice', confidenceMode: 'cbm' });
        renderPage(makeAssignment({}, { ...test, questions: test.questions.slice(0, 1) }));
        fireEvent.click(screen.getByRole('radio', { name: '4' }));
        fireEvent.click(screen.getByRole('radio', { name: /tests\.taking\.confidence_1/ }));
        await act(async () => {
            fireEvent.click(screen.getByText('tests.taking.submit_btn'));
        });
        const decoded = decodeTestSubmission((screen.getByDisplayValue(/.+/) as HTMLTextAreaElement).value);
        expect(decoded!.answers[0]).toEqual({ questionId: 'q1', response: 'b', confidence: 1 });
    });

    it('never asks how sure on a placement test', () => {
        renderPage(makeAssignment({}, makeTest({ mode: 'placement', confidenceMode: 'cbm' })));
        expect(screen.queryByTestId('cbm-rules')).not.toBeInTheDocument();
        expect(screen.queryByTestId('confidence-picker')).not.toBeInTheDocument();
    });

    it('shows per-question explanations after submitting a practice-mode test', async () => {
        const test = makeTest({
            mode: 'practice',
            questions: [
                {
                    id: 'q1',
                    prompt: 'What is 2 + 2?',
                    type: 'multiple-choice',
                    points: 1,
                    options: [
                        { id: 'a', text: '3', isCorrect: false },
                        { id: 'b', text: '4', isCorrect: true },
                    ],
                    explanation: '4 is the sum of 2 and 2.',
                },
            ],
        });
        renderPage(makeAssignment({}, test));

        fireEvent.click(screen.getByRole('radio', { name: '4' }));

        await act(async () => {
            fireEvent.click(screen.getByText('tests.taking.submit_btn'));
        });

        expect(screen.getByText('4 is the sum of 2 and 2.')).toBeInTheDocument();
        expect(screen.getByText('4 is the sum of 2 and 2.').closest('[lang]')?.getAttribute('lang')).toBe('en');
        expect(screen.getByText('What is 2 + 2?').getAttribute('lang')).toBe('en');
    });

    it('shows the sanitized instruction instead of raw cloze markup in the practice review', async () => {
        const test = makeTest({
            mode: 'practice',
            questions: [
                {
                    id: 'q1',
                    prompt: 'The capital of France is {{Paris}}.',
                    type: 'cloze',
                    points: 1,
                },
            ],
        });
        renderPage(makeAssignment({}, test));

        fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: 'Paris' } });

        await act(async () => {
            fireEvent.click(screen.getByText('tests.taking.submit_btn'));
        });

        expect(screen.getByText('tests.taking.cloze_instruction')).toBeInTheDocument();
        expect(screen.queryByText(/\{\{Paris\}\}/)).not.toBeInTheDocument();
        expect(screen.getByText('tests.taking.cloze_instruction').closest('[lang]:not(html)')).toBeNull();
    });

    it('does not show explanations after submitting an assessment-mode test', async () => {
        const test = makeTest({
            questions: [
                {
                    id: 'q1',
                    prompt: 'What is 2 + 2?',
                    type: 'multiple-choice',
                    points: 1,
                    options: [
                        { id: 'a', text: '3', isCorrect: false },
                        { id: 'b', text: '4', isCorrect: true },
                    ],
                    explanation: '4 is the sum of 2 and 2.',
                },
            ],
        });
        renderPage(makeAssignment({}, test));

        fireEvent.click(screen.getByRole('radio', { name: '4' }));

        await act(async () => {
            fireEvent.click(screen.getByText('tests.taking.submit_btn'));
        });

        expect(screen.queryByText('4 is the sum of 2 and 2.')).not.toBeInTheDocument();
    });

    it('restores a draft answer from localStorage on reload', () => {
        const assignment = makeAssignment();
        const code = encodeTestAssignment(assignment as TestAssignmentPayload);
        localStorage.setItem(
            `rm_test_draft_${code}`,
            JSON.stringify({ answers: { q1: 'b' }, savedAt: new Date().toISOString() })
        );

        render(
            <MemoryRouter initialEntries={[`/test/${code}`]}>
                <Routes>
                    <Route path="/test/:code" element={<StudentTestPage />} />
                </Routes>
            </MemoryRouter>
        );

        expect(screen.getByText('tests.taking.draft_restored')).toBeInTheDocument();
        expect(screen.getByRole('radio', { name: '4' })).toBeChecked();
    });
});

describe('StudentTestPage — timer auto-submit', () => {
    afterEach(() => {
        vi.useRealTimers();
        localStorage.clear();
        sessionStorage.clear();
    });

    it('auto-submits when the countdown reaches zero', async () => {
        vi.useFakeTimers();
        renderPage(makeAssignment({ durationMinutes: 1 }));

        await act(async () => {
            vi.advanceTimersByTime(61_000);
        });

        expect(screen.getByText(/tests\.taking\.submitted_title\b/)).toBeInTheDocument();
    });
});

describe('StudentTestPage — audio-response answer', () => {
    beforeEach(() => {
        localStorage.clear();
        sessionStorage.clear();
    });

    const audioTest = makeTest({
        questions: [{ id: 'q1', prompt: 'Describe your weekend.', type: 'audio-response', points: 3 }],
    });

    it('shows a start-recording button and the max-duration note', () => {
        renderPage(makeAssignment({}, audioTest));
        expect(screen.getByText('tests.taking.start_recording')).toBeInTheDocument();
        expect(screen.getByText(/tests\.taking\.max_recording_note/)).toBeInTheDocument();
    });

    it('shows the microphone error when getUserMedia is unavailable (jsdom has no media devices)', async () => {
        renderPage(makeAssignment({}, audioTest));
        await act(async () => {
            fireEvent.click(screen.getByText('tests.taking.start_recording'));
        });
        expect(screen.getByText('tests.taking.microphone_error')).toBeInTheDocument();
    });

    it('restores an existing recording as playable audio with a re-record button', () => {
        const assignment = makeAssignment({}, audioTest);
        const code = encodeTestAssignment(assignment as TestAssignmentPayload);
        const encoded = encodeAudioResponse({
            dataUri: 'data:audio/webm;base64,AA==',
            mimeType: 'audio/webm',
            durationSec: 5,
        });
        localStorage.setItem(
            `rm_test_draft_${code}`,
            JSON.stringify({ answers: { q1: encoded }, savedAt: new Date().toISOString() })
        );

        render(
            <MemoryRouter initialEntries={[`/test/${code}`]}>
                <Routes>
                    <Route path="/test/:code" element={<StudentTestPage />} />
                </Routes>
            </MemoryRouter>
        );

        expect(screen.getByText('tests.taking.re_record')).toBeInTheDocument();
        const audioEl = document.querySelector('audio');
        expect(audioEl).not.toBeNull();
        expect(audioEl?.getAttribute('src')).toBe('data:audio/webm;base64,AA==');
    });

    it('does not render a restored recording whose data URI is not an audio MIME type', () => {
        const assignment = makeAssignment({}, audioTest);
        const code = encodeTestAssignment(assignment as TestAssignmentPayload);
        const encoded = encodeAudioResponse({
            dataUri: 'data:text/html,<script>alert(1)</script>',
            mimeType: 'audio/webm',
            durationSec: 5,
        });
        localStorage.setItem(
            `rm_test_draft_${code}`,
            JSON.stringify({ answers: { q1: encoded }, savedAt: new Date().toISOString() })
        );

        render(
            <MemoryRouter initialEntries={[`/test/${code}`]}>
                <Routes>
                    <Route path="/test/:code" element={<StudentTestPage />} />
                </Routes>
            </MemoryRouter>
        );

        expect(document.querySelector('audio')).toBeNull();
    });

    it('disables Next while actively recording (getUserMedia + MediaRecorder mocked)', async () => {
        class FakeMediaRecorder {
            mimeType = 'audio/webm';
            start() {}
            stop() {}
        }
        const getUserMedia = vi.fn().mockResolvedValue({ getTracks: () => [{ stop: vi.fn() }] });
        Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true });
        (globalThis as unknown as { MediaRecorder: typeof FakeMediaRecorder }).MediaRecorder = FakeMediaRecorder;

        try {
            const twoQuestionTest = makeTest({
                questions: [
                    { id: 'q1', prompt: 'Describe your weekend.', type: 'audio-response', points: 3 },
                    { id: 'q2', prompt: 'Describe your favourite season.', type: 'open', points: 2 },
                ],
            });
            renderPage(makeAssignment({}, twoQuestionTest));

            expect(screen.getByText('tests.taking.next')).not.toBeDisabled();

            await act(async () => {
                fireEvent.click(screen.getByText('tests.taking.start_recording'));
            });

            expect(screen.getByText('tests.taking.next')).toBeDisabled();
        } finally {
            // @ts-expect-error test cleanup — restore jsdom's undefined mediaDevices
            delete navigator.mediaDevices;
            delete (globalThis as unknown as { MediaRecorder?: unknown }).MediaRecorder;
        }
    });

    it('records and stops, producing a playable recording (getUserMedia + MediaRecorder mocked)', async () => {
        class FakeMediaRecorder {
            mimeType = 'audio/webm';
            state: 'inactive' | 'recording' = 'inactive';
            ondataavailable: ((e: { data: Blob }) => void) | null = null;
            onstop: (() => void) | null = null;
            start() {
                this.state = 'recording';
            }
            stop() {
                this.state = 'inactive';
                this.ondataavailable?.({ data: new Blob(['audio-bytes'], { type: 'audio/webm' }) });
                this.onstop?.();
            }
        }
        const getUserMedia = vi.fn().mockResolvedValue({ getTracks: () => [{ stop: vi.fn() }] });
        Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true });
        (globalThis as unknown as { MediaRecorder: typeof FakeMediaRecorder }).MediaRecorder = FakeMediaRecorder;

        try {
            renderPage(makeAssignment({}, audioTest));

            await act(async () => {
                fireEvent.click(screen.getByText('tests.taking.start_recording'));
            });
            expect(screen.getByText('tests.taking.stop_recording')).toBeInTheDocument();

            await act(async () => {
                fireEvent.click(screen.getByText('tests.taking.stop_recording'));
            });

            await waitFor(() => expect(screen.getByText('tests.taking.re_record')).toBeInTheDocument());
            expect(document.querySelector('audio')).not.toBeNull();
        } finally {
            // @ts-expect-error test cleanup — restore jsdom's undefined mediaDevices
            delete navigator.mediaDevices;
            delete (globalThis as unknown as { MediaRecorder?: unknown }).MediaRecorder;
        }
    });
});

describe('StudentTestPage — DB mode (TestAdapter, short-code link)', () => {
    // A real DB-mode link is just the bare test_assignments row id (teacherKey) —
    // encodeTestAssignment strips everything else once supabaseUrl is set. The page
    // must reconstruct supabaseUrl/supabaseAnonKey from rm_supabase_config (same as
    // StudentEssayPage's short-code handling) and fetch testId/studentId/the test
    // itself from the edge function — none of that travels in the URL.
    const SHORT_CODE = 'test-assignment-row-id-21c';

    function renderDbPage() {
        localStorage.setItem(
            'rm_supabase_config',
            JSON.stringify({ supabaseUrl: 'https://x.supabase.co', supabaseAnonKey: 'anon-key' })
        );
        render(
            <MemoryRouter initialEntries={[`/test/${SHORT_CODE}`]}>
                <Routes>
                    <Route path="/test/:code" element={<StudentTestPage />} />
                </Routes>
            </MemoryRouter>
        );
    }

    beforeEach(() => {
        localStorage.clear();
        sessionStorage.clear();
        mockEnsureSession.mockReset();
        mockFetchAssignmentContent.mockReset();
        mockSubmitTest.mockReset();
    });

    it('shows an invalid-link message for a short-code link with no reachable Supabase config', () => {
        // No rm_supabase_config set and no VITE_SUPABASE_* env vars in this test env —
        // a short-code link has nowhere to source credentials from, so it must not
        // silently proceed (this was the actual bug: decodeTestAssignment alone can
        // never parse a bare teacherKey, since it expects base64 JSON).
        render(
            <MemoryRouter initialEntries={[`/test/${SHORT_CODE}`]}>
                <Routes>
                    <Route path="/test/:code" element={<StudentTestPage />} />
                </Routes>
            </MemoryRouter>
        );
        expect(screen.getByText('tests.taking.invalid_link_title')).toBeInTheDocument();
        expect(mockEnsureSession).not.toHaveBeenCalled();
    });

    it('fetches content via TestAdapter and renders the test once loaded', async () => {
        mockEnsureSession.mockResolvedValue({ ok: true });
        mockFetchAssignmentContent.mockResolvedValue({
            ok: true,
            data: {
                testId: 'test1',
                studentId: 's1',
                requireSEB: false,
                durationMinutes: null,
                expiresAt: null,
                test: makeTest(),
            },
        });

        renderDbPage();

        await waitFor(() => expect(screen.getByText('Sample Test')).toBeInTheDocument());
        // Not asserting an exact call count: this file's inline useTranslation mock
        // returns a new `t` identity every render (unlike the real hook, which
        // memoizes it), which can trigger a harmless extra effect re-run here.
        expect(mockEnsureSession).toHaveBeenCalled();
        expect(mockFetchAssignmentContent).toHaveBeenCalledWith(SHORT_CODE);
    });

    it('shows a load error when the edge function fetch fails', async () => {
        mockEnsureSession.mockResolvedValue({ ok: true });
        mockFetchAssignmentContent.mockResolvedValue({ ok: false, reason: 'not_found' });

        renderDbPage();

        await waitFor(() => expect(screen.getByText('tests.taking.load_error_title')).toBeInTheDocument());
    });

    it('shows the expired guard (no date) when the edge function returns expired', async () => {
        mockEnsureSession.mockResolvedValue({ ok: true });
        mockFetchAssignmentContent.mockResolvedValue({ ok: false, reason: 'expired' });

        renderDbPage();

        await waitFor(() => expect(screen.getByText(/tests\.taking\.expired_title/)).toBeInTheDocument());
        expect(screen.getByText('tests.taking.expired_desc_no_date')).toBeInTheDocument();
    });

    it('shows the locked page when the edge function says the test is not open yet', async () => {
        mockEnsureSession.mockResolvedValue({ ok: true });
        mockFetchAssignmentContent.mockResolvedValue({
            ok: false,
            reason: 'not_open',
            opensAt: '2999-01-01T09:00:00.000Z',
        });

        renderDbPage();

        await waitFor(() => expect(screen.getByText('tests.taking.not_open_title')).toBeInTheDocument());
        expect(screen.getByText(/tests\.taking\.not_open_desc/)).toBeInTheDocument();
        expect(screen.queryByText('Sample Test')).not.toBeInTheDocument();
    });

    it('asks the server again once the start time has passed', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
        try {
            vi.setSystemTime(new Date('2026-03-02T08:00:00.000Z'));
            mockEnsureSession.mockResolvedValue({ ok: true });
            mockFetchAssignmentContent
                .mockResolvedValueOnce({ ok: false, reason: 'not_open', opensAt: '2026-03-02T08:01:00.000Z' })
                .mockResolvedValue({
                    ok: true,
                    data: {
                        testId: 'test1',
                        studentId: 's1',
                        requireSEB: false,
                        durationMinutes: null,
                        expiresAt: null,
                        opensAt: '2026-03-02T08:01:00.000Z',
                        test: makeTest(),
                    },
                });

            renderDbPage();
            await act(async () => {
                await vi.advanceTimersByTimeAsync(0);
            });
            expect(screen.getByText('tests.taking.not_open_title')).toBeInTheDocument();

            await act(async () => {
                await vi.advanceTimersByTimeAsync(60 * 1000 + 500);
            });
            await act(async () => {
                await vi.advanceTimersByTimeAsync(5000);
            });
            await act(async () => {
                await vi.advanceTimersByTimeAsync(0);
            });
            expect(screen.getByText('Sample Test')).toBeInTheDocument();
            expect(mockFetchAssignmentContent.mock.calls.length).toBeGreaterThanOrEqual(2);
        } finally {
            vi.useRealTimers();
        }
    });

    it('starts the attempt when the server lets the test open, even with a device clock running ahead', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
        try {
            // The device already reads past the start time the server still refuses.
            vi.setSystemTime(new Date('2026-03-02T08:05:00.000Z'));
            mockEnsureSession.mockResolvedValue({ ok: true });
            const content = {
                ok: true,
                data: {
                    testId: 'test1',
                    studentId: 's1',
                    requireSEB: false,
                    durationMinutes: null,
                    expiresAt: null,
                    opensAt: '2026-03-02T08:01:00.000Z',
                    test: makeTest(),
                },
            };
            // The retry's answer takes 3 s to arrive; that wait is not part of the attempt either.
            mockFetchAssignmentContent
                .mockResolvedValueOnce({ ok: false, reason: 'not_open', opensAt: '2026-03-02T08:01:00.000Z' })
                .mockImplementation(() => new Promise((resolve) => setTimeout(() => resolve(content), 3000)));
            mockSubmitTest.mockResolvedValue({ success: true });

            renderDbPage();
            await act(async () => {
                await vi.advanceTimersByTimeAsync(0);
            });
            expect(screen.getByText('tests.taking.not_open_title')).toBeInTheDocument();
            await act(async () => {
                await vi.advanceTimersByTimeAsync(5000);
            });
            await act(async () => {
                await vi.advanceTimersByTimeAsync(3000);
            });
            await act(async () => {
                await vi.advanceTimersByTimeAsync(0);
            });
            expect(screen.getByText('Sample Test')).toBeInTheDocument();

            fireEvent.click(screen.getByRole('radio', { name: '4' }));
            await act(async () => {
                fireEvent.click(screen.getByText('tests.taking.next'));
            });
            await act(async () => {
                fireEvent.click(screen.getByText('tests.taking.submit_btn'));
            });
            await submitAnywayIfAsked();
            await act(async () => {
                await vi.advanceTimersByTimeAsync(0);
            });
            const startedAt = mockSubmitTest.mock.calls[0][3] as string;
            expect(new Date(startedAt).getTime()).toBeGreaterThanOrEqual(
                new Date('2026-03-02T08:05:08.000Z').getTime()
            );
        } finally {
            vi.useRealTimers();
        }
    });

    it('shows a load error when anonymous sign-in fails', async () => {
        mockEnsureSession.mockResolvedValue({ ok: false, error: 'Anonymous sign-ins are disabled' });

        renderDbPage();

        await waitFor(() => expect(screen.getByText('tests.taking.load_error_title')).toBeInTheDocument());
        expect(mockFetchAssignmentContent).not.toHaveBeenCalled();
    });

    it('submits via adapter.submitTest and shows the DB success message', async () => {
        mockEnsureSession.mockResolvedValue({ ok: true });
        mockFetchAssignmentContent.mockResolvedValue({
            ok: true,
            data: {
                testId: 'test1',
                studentId: 's1',
                requireSEB: false,
                durationMinutes: null,
                expiresAt: null,
                test: makeTest(),
            },
        });
        mockSubmitTest.mockResolvedValue({ success: true });

        renderDbPage();
        await waitFor(() => expect(screen.getByText('Sample Test')).toBeInTheDocument());

        fireEvent.click(screen.getByRole('radio', { name: '4' }));
        fireEvent.click(screen.getByText('tests.taking.next'));
        fireEvent.change(screen.getByPlaceholderText('tests.taking.open_answer_placeholder'), {
            target: { value: 'I love autumn.' },
        });

        await act(async () => {
            fireEvent.click(screen.getByText('tests.taking.submit_btn'));
        });

        expect(screen.getByText('tests.taking.submitted_title_db')).toBeInTheDocument();
        expect(mockSubmitTest).toHaveBeenCalledWith(
            SHORT_CODE,
            expect.any(String),
            expect.arrayContaining([
                expect.objectContaining({ questionId: 'q1', response: 'b' }),
                expect.objectContaining({ questionId: 'q2', response: 'I love autumn.' }),
            ]),
            expect.any(String),
            expect.any(String),
            expect.any(Array),
            undefined,
            undefined,
            undefined
        );
    });

    it('hands in answers for only one member of an easier-cloze family', async () => {
        const base = makeTest();
        const mc = base.questions[0];
        const test = makeTest({
            questions: [mc, { ...mc, id: 'q1v', variantOfQuestionId: 'q1' }, base.questions[1]],
        });
        mockEnsureSession.mockResolvedValue({ ok: true });
        mockFetchAssignmentContent.mockResolvedValue({
            ok: true,
            data: { testId: 'test1', studentId: 's1', requireSEB: false, durationMinutes: null, expiresAt: null, test },
        });
        mockSubmitTest.mockResolvedValue({ success: true });

        renderDbPage();
        await waitFor(() => expect(screen.getByText('Sample Test')).toBeInTheDocument());

        fireEvent.click(screen.getByRole('radio', { name: '4' }));
        fireEvent.click(screen.getByText('tests.taking.next'));
        fireEvent.change(screen.getByPlaceholderText('tests.taking.open_answer_placeholder'), {
            target: { value: 'I love autumn.' },
        });
        await act(async () => {
            fireEvent.click(screen.getByText('tests.taking.submit_btn'));
        });

        const answers = mockSubmitTest.mock.calls[0][2] as { questionId: string }[];
        const ids = answers.map((a) => a.questionId);
        expect(ids).toHaveLength(2);
        expect(ids).toContain('q2');
        expect(ids.filter((id) => id === 'q1' || id === 'q1v')).toHaveLength(1);
    });

    it('shows submitError and still offers the legacy code when submitTest fails', async () => {
        mockEnsureSession.mockResolvedValue({ ok: true });
        mockFetchAssignmentContent.mockResolvedValue({
            ok: true,
            data: {
                testId: 'test1',
                studentId: 's1',
                requireSEB: false,
                durationMinutes: null,
                expiresAt: null,
                test: makeTest(),
            },
        });
        mockSubmitTest.mockResolvedValue({ success: false, error: 'Server error 500' });

        renderDbPage();
        await waitFor(() => expect(screen.getByText('Sample Test')).toBeInTheDocument());

        fireEvent.click(screen.getByRole('radio', { name: '4' }));
        fireEvent.click(screen.getByText('tests.taking.next'));

        await act(async () => {
            fireEvent.click(screen.getByText('tests.taking.submit_btn'));
        });
        await submitAnywayIfAsked();

        expect(screen.getByText('tests.taking.submit_error_db')).toBeInTheDocument();
        // Falls back to the legacy code textarea so the student isn't stuck.
        const textarea = screen.getByDisplayValue(/.+/) as HTMLTextAreaElement;
        expect(decodeTestSubmission(textarea.value)).not.toBeNull();
    });

    it('does not auto-quit SEB when the DB submission fails (still retrying in the background)', async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        const restoreUserAgent = stubInSeb();
        mockEnsureSession.mockResolvedValue({ ok: true });
        mockFetchAssignmentContent.mockResolvedValue({
            ok: true,
            data: {
                testId: 'test1',
                studentId: 's1',
                requireSEB: true,
                durationMinutes: null,
                expiresAt: null,
                test: makeTest({ requireSEB: true }),
            },
        });
        mockSubmitTest.mockResolvedValue({ success: false, error: 'Server error 500' });

        try {
            renderDbPage();
            await waitFor(() => expect(screen.getByText('Sample Test')).toBeInTheDocument());

            fireEvent.click(screen.getByRole('radio', { name: '4' }));
            fireEvent.click(screen.getByText('tests.taking.next'));

            await act(async () => {
                fireEvent.click(screen.getByText('tests.taking.submit_btn'));
            });
            await submitAnywayIfAsked();

            expect(screen.getByText('tests.taking.submit_error_db')).toBeInTheDocument();
            await act(async () => {
                vi.advanceTimersByTime(5000);
            });
            expect(quitSafeExamBrowser).not.toHaveBeenCalled();
        } finally {
            restoreUserAgent();
            vi.useRealTimers();
        }
    });

    it('does not auto-quit SEB for a practice-mode submission', async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        const restoreUserAgent = stubInSeb();
        mockEnsureSession.mockResolvedValue({ ok: true });
        mockFetchAssignmentContent.mockResolvedValue({
            ok: true,
            data: {
                testId: 'test1',
                studentId: 's1',
                requireSEB: true,
                durationMinutes: null,
                expiresAt: null,
                test: makeTest({ requireSEB: true, mode: 'practice' }),
            },
        });
        mockSubmitTest.mockResolvedValue({ success: true });

        try {
            renderDbPage();
            await waitFor(() => expect(screen.getByText('Sample Test')).toBeInTheDocument());

            fireEvent.click(screen.getByRole('radio', { name: '4' }));
            fireEvent.click(screen.getByText('tests.taking.next'));

            await act(async () => {
                fireEvent.click(screen.getByText('tests.taking.submit_btn'));
            });
            await submitAnywayIfAsked();

            expect(screen.getByText('tests.taking.submitted_title_db')).toBeInTheDocument();
            await act(async () => {
                vi.advanceTimersByTime(5000);
            });
            expect(quitSafeExamBrowser).not.toHaveBeenCalled();
        } finally {
            restoreUserAgent();
            vi.useRealTimers();
        }
    });

    it('auto-quits SEB once a DB submission succeeds', async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        const restoreUserAgent = stubInSeb();
        mockEnsureSession.mockResolvedValue({ ok: true });
        mockFetchAssignmentContent.mockResolvedValue({
            ok: true,
            data: {
                testId: 'test1',
                studentId: 's1',
                requireSEB: true,
                durationMinutes: null,
                expiresAt: null,
                test: makeTest({ requireSEB: true }),
            },
        });
        mockSubmitTest.mockResolvedValue({ success: true });

        try {
            renderDbPage();
            await waitFor(() => expect(screen.getByText('Sample Test')).toBeInTheDocument());

            fireEvent.click(screen.getByRole('radio', { name: '4' }));
            fireEvent.click(screen.getByText('tests.taking.next'));

            await act(async () => {
                fireEvent.click(screen.getByText('tests.taking.submit_btn'));
            });
            await submitAnywayIfAsked();

            expect(screen.getByText('tests.taking.submitted_title_db')).toBeInTheDocument();
            await act(async () => {
                vi.advanceTimersByTime(5000);
            });
            expect(quitSafeExamBrowser).toHaveBeenCalled();
        } finally {
            restoreUserAgent();
            vi.useRealTimers();
        }
    });
});

describe('StudentTestPage — SEB quit button', () => {
    const originalUserAgent = window.navigator.userAgent;

    beforeEach(() => {
        vi.clearAllMocks();
        localStorage.clear();
        sessionStorage.clear();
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

        fireEvent.click(screen.getByRole('radio', { name: '4' }));
        fireEvent.click(screen.getByText('tests.taking.next'));
        fireEvent.change(screen.getByPlaceholderText('tests.taking.open_answer_placeholder'), {
            target: { value: 'Autumn.' },
        });
        await act(async () => {
            fireEvent.click(screen.getByText('tests.taking.submit_btn'));
        });

        fireEvent.click(screen.getByRole('button', { name: 'tests.taking.seb_quit' }));

        expect(quitSafeExamBrowser).toHaveBeenCalledWith(buildSebQuitUrl());
    });
});
