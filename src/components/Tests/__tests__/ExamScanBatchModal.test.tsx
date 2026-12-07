import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import ExamScanBatchModal from '../ExamScanBatchModal';
import type { Student, Test } from '../../../types';
import { ANSWER_SHEET_LAYOUT } from '../../../utils/testExamContent';
import { versionedTest } from '../../../utils/testVersions';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: Record<string, unknown>) =>
            opts && typeof opts.number === 'number' ? `${key}:${opts.number}` : key,
    }),
}));

const { start, capture, stop, videoRef } = vi.hoisted(() => ({
    start: vi.fn(async () => true),
    capture: vi.fn(async () => ({ blob: new Blob(['cam'], { type: 'image/png' }), mimeType: 'image/png' })),
    stop: vi.fn(),
    videoRef: { current: null },
}));
vi.mock('../../../hooks/useCameraCapture', () => ({
    useCameraCapture: () => ({ status: 'idle', error: null, videoRef, start, capture, stop }),
}));

const { importScanFiles } = vi.hoisted(() => ({ importScanFiles: vi.fn() }));
vi.mock('../../../utils/scanImport', () => ({ importScanFiles }));

vi.mock('../../../utils/fileToDataUrl', () => ({
    fileToDataUrl: vi.fn(async () => 'data:image/png;base64,raw'),
}));

const { imageSourceToRgbaImage, rgbaImageToDataUrl } = vi.hoisted(() => ({
    imageSourceToRgbaImage: vi.fn(async () => ({ data: new Uint8ClampedArray(16), width: 2, height: 2 })),
    rgbaImageToDataUrl: vi.fn(() => 'data:image/png;base64,region'),
}));
vi.mock('../../../utils/rgbaImageCanvas', () => ({ imageSourceToRgbaImage, rgbaImageToDataUrl }));

vi.mock('../../../utils/documentCrop', () => ({
    orderCorners: (points: unknown) => points,
    cropQuadrilateral: vi.fn(() => ({ data: new Uint8ClampedArray(16), width: 2, height: 2 })),
}));

vi.mock('../../../utils/preprocessScan', () => ({ preprocessScan: (img: unknown) => img }));

const { detectScannedAnswers } = vi.hoisted(() => ({ detectScannedAnswers: vi.fn() }));
vi.mock('../../../utils/examScanAnswers', async () => {
    const actual = await vi.importActual<typeof import('../../../utils/examScanAnswers')>(
        '../../../utils/examScanAnswers'
    );
    return { ...actual, detectScannedAnswers };
});

const { decodeAnswerSheetQr } = vi.hoisted(() => ({ decodeAnswerSheetQr: vi.fn() }));
vi.mock('../../../utils/examScanQr', () => ({ decodeAnswerSheetQr }));

const { ocrRecognize, ocrTerminate, createOcrSession } = vi.hoisted(() => ({
    ocrRecognize: vi.fn(async () => ({ text: '', confidence: 0, words: [] })),
    ocrTerminate: vi.fn(async () => undefined),
    createOcrSession: vi.fn(),
}));
vi.mock('../../../utils/textExtraction', () => ({ createOcrSession }));

const students: Student[] = [
    { id: 's1', name: 'Ada Lovelace', classId: 'c1' },
    { id: 's2', name: 'Grace Hopper', classId: 'c1' },
];

const test: Test = {
    id: 't1',
    name: 'Quiz',
    requireSEB: false,
    shuffleQuestions: false,
    createdAt: new Date().toISOString(),
    questions: [
        {
            id: 'q1',
            type: 'multiple-choice',
            points: 1,
            prompt: 'Capital of France?',
            partialCredit: true,
            options: [
                { id: 'o1', text: 'Paris', isCorrect: true },
                { id: 'o2', text: 'Berlin', isCorrect: false },
            ],
        },
        {
            id: 'q2',
            type: 'true-false',
            points: 1,
            prompt: 'The sky is blue.',
            partialCredit: true,
            expectedAnswer: 'true',
        },
    ],
};

function pickTwoPages() {
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const files = [
        new File(['a'], 'stack.pdf', { type: 'application/pdf' }),
        new File(['b'], 'more.pdf', { type: 'application/pdf' }),
    ];
    fireEvent.change(input, { target: { files } });
}

function renderModal(onSave = vi.fn(), testOverride: Test = test) {
    render(
        <ExamScanBatchModal
            test={testOverride}
            students={students}
            studentTests={[]}
            defaultLang="eng"
            onSave={onSave}
            onClose={vi.fn()}
        />
    );
    return onSave;
}

beforeEach(() => {
    vi.clearAllMocks();
    start.mockResolvedValue(true);
    ocrRecognize.mockResolvedValue({ text: '', confidence: 0, words: [] });
    ocrTerminate.mockResolvedValue(undefined);
    createOcrSession.mockResolvedValue({ recognize: ocrRecognize, terminate: ocrTerminate });
    importScanFiles.mockResolvedValue({
        images: [
            {
                blob: new Blob(['a'], { type: 'image/png' }),
                mimeType: 'image/png',
                sourceName: 'stack.pdf',
                pageIndex: 0,
            },
            {
                blob: new Blob(['b'], { type: 'image/png' }),
                mimeType: 'image/png',
                sourceName: 'stack.pdf',
                pageIndex: 1,
            },
        ],
        skipped: [],
    });
    // Each student's scan starts at page 1; the page content differs, so vary by call order.
    let detectCall = 0;
    detectScannedAnswers.mockImplementation(async () => {
        detectCall += 1;
        return detectCall === 1
            ? [{ questionId: 'q1', number: 1, response: 'o1', source: 'bubble' }]
            : [{ questionId: 'q2', number: 2, response: 'false', source: 'bubble' }];
    });
});

describe('ExamScanBatchModal', () => {
    it('assigns pages from their QR codes, reads every page, and saves all students in one action', async () => {
        decodeAnswerSheetQr
            .mockReturnValueOnce({ testId: 't1', studentId: 's1', pages: 1 })
            .mockReturnValueOnce({ testId: 't1', studentId: 's2', pages: 1 });
        const onSave = renderModal();

        pickTwoPages();

        const firstPage = await screen.findByLabelText('tests.scan.batch_page_student:1');
        const secondPage = screen.getByLabelText('tests.scan.batch_page_student:2');
        await waitFor(() => expect((firstPage as HTMLSelectElement).value).toBe('s1'));
        expect((secondPage as HTMLSelectElement).value).toBe('s2');

        fireEvent.click(await screen.findByText('tests.scan.batch_detect_button'));

        await screen.findByText('tests.scan.batch_save_all');
        expect(detectScannedAnswers).toHaveBeenCalledTimes(2);
        expect((detectScannedAnswers.mock.calls[0] as unknown[])[2]).toBe(1);
        expect((detectScannedAnswers.mock.calls[1] as unknown[])[2]).toBe(1);
        // This fixture's test is choice-only (multiple-choice + true-false) — detectScannedAnswers
        // never calls recognize() for those blocks, so the OCR engine must never load (perf audit
        // #1112 follow-up: the session is created lazily on the first recognize() call, not up front,
        // so a choice-only batch can't be made to depend on the OCR engine being available).
        expect(createOcrSession).not.toHaveBeenCalled();
        expect(ocrTerminate).not.toHaveBeenCalled();

        fireEvent.click(screen.getByText('tests.scan.batch_save_all'));

        expect(onSave).toHaveBeenCalledTimes(2);
        const saved = onSave.mock.calls.map(
            (call) => call[0] as { studentId: string; answers: { questionId: string; response: string }[] }
        );
        const ada = saved.find((st) => st.studentId === 's1');
        const grace = saved.find((st) => st.studentId === 's2');
        // Each student's page read one question; the other was on no scanned page, so it is queued, not scored 0.
        expect(ada?.answers).toEqual([
            { questionId: 'q1', response: 'o1' },
            { questionId: 'q2', response: '', notTranscribed: true },
        ]);
        expect(grace?.answers).toEqual([
            { questionId: 'q1', response: '', notTranscribed: true },
            { questionId: 'q2', response: 'false' },
        ]);
    });

    it('warns when a page was printed with an older answer-sheet layout', async () => {
        decodeAnswerSheetQr
            .mockReturnValueOnce({ testId: 't1', studentId: 's1', pages: 1, layout: 1 })
            .mockReturnValueOnce({ testId: 't1', studentId: 's2', pages: 1, layout: ANSWER_SHEET_LAYOUT });
        renderModal();
        pickTwoPages();
        expect(await screen.findByText('tests.scan.batch_old_layout_warning')).toBeInTheDocument();
    });

    it('says nothing about the layout when every page has the current one', async () => {
        decodeAnswerSheetQr
            .mockReturnValueOnce({ testId: 't1', studentId: 's1', pages: 1, layout: ANSWER_SHEET_LAYOUT })
            .mockReturnValueOnce({ testId: 't1', studentId: 's2', pages: 1, layout: ANSWER_SHEET_LAYOUT });
        renderModal();
        pickTwoPages();
        const second = await screen.findByLabelText('tests.scan.batch_page_student:2');
        await waitFor(() => expect((second as HTMLSelectElement).value).toBe('s2'));
        expect(screen.queryByText('tests.scan.batch_old_layout_warning')).not.toBeInTheDocument();
    });

    it('shows a scanned bubble grid as one lettered choice per row, flags unclear rows, and saves the edit', async () => {
        const matchingTest: Test = {
            ...test,
            questions: [
                {
                    id: 'm1',
                    type: 'matching',
                    points: 2,
                    prompt: 'Match the animals',
                    partialCredit: true,
                    matchingPairs: [
                        { id: 'p1', left: 'Dog', right: 'Woof' },
                        { id: 'p2', left: 'Cat', right: 'Meow' },
                    ],
                },
            ],
        };
        decodeAnswerSheetQr
            .mockReturnValueOnce({ testId: 't1', studentId: 's1', pages: 1 })
            .mockReturnValueOnce({ testId: 't1', studentId: 's1', pages: 1 });
        detectScannedAnswers.mockImplementation(async () => [
            {
                questionId: 'm1',
                number: 1,
                response: JSON.stringify({ p1: 'p1' }),
                source: 'bubble',
                ambiguousParts: [2],
            },
        ]);
        const onSave = renderModal(vi.fn(), matchingTest);
        pickTwoPages();
        fireEvent.click(await screen.findByText('tests.scan.batch_detect_button'));
        await screen.findByText('tests.scan.batch_save_all');

        expect(screen.getByText('tests.scan.grid_ambiguous_note')).toBeInTheDocument();
        const dog = screen.getByLabelText(/Dog/) as HTMLSelectElement;
        const cat = screen.getByLabelText(/Cat/) as HTMLSelectElement;
        expect(dog.value).toBe('p1');
        expect(cat.value).toBe('');
        expect(cat).toHaveAttribute('aria-invalid', 'true');
        expect(dog).not.toHaveAttribute('aria-invalid');
        expect([...cat.options].map((o) => o.textContent)).toEqual(
            expect.arrayContaining([expect.stringMatching(/^[AB] — Meow$/)])
        );

        fireEvent.change(cat, { target: { value: 'p2' } });
        fireEvent.click(screen.getByText('tests.scan.batch_save_all'));
        const saved = onSave.mock.calls[0][0] as { answers: { questionId: string; response: string }[] };
        expect(JSON.parse(saved.answers[0].response)).toEqual({ p1: 'p1', p2: 'p2' });
    });

    it('reads grids only on a sheet whose QR proves the current layout, and queues unresolved or blank grids', async () => {
        const gridTest: Test = {
            ...test,
            questions: [
                {
                    id: 'm1',
                    type: 'matching',
                    points: 2,
                    prompt: 'Match the animals',
                    partialCredit: true,
                    matchingPairs: [
                        { id: 'p1', left: 'Dog', right: 'Woof' },
                        { id: 'p2', left: 'Cat', right: 'Meow' },
                    ],
                },
            ],
        };
        decodeAnswerSheetQr
            .mockReturnValueOnce({ testId: 't1', studentId: 's1', pages: 1, layout: ANSWER_SHEET_LAYOUT })
            .mockReturnValueOnce({ testId: 't1', studentId: 's2', pages: 1 });
        let call = 0;
        detectScannedAnswers.mockImplementation(async () => {
            call += 1;
            return [
                call === 1
                    ? {
                          questionId: 'm1',
                          number: 1,
                          response: JSON.stringify({ p1: 'p1' }),
                          source: 'bubble',
                          ambiguousParts: [2],
                      }
                    : { questionId: 'm1', number: 1, response: '', source: 'bubble' },
            ];
        });
        const onSave = renderModal(vi.fn(), gridTest);
        pickTwoPages();
        fireEvent.click(await screen.findByText('tests.scan.batch_detect_button'));
        await screen.findByText('tests.scan.batch_save_all');
        const options = detectScannedAnswers.mock.calls.map((c) => (c as unknown[])[4]);
        expect(options).toEqual([{ readGrids: true }, { readGrids: false }]);

        fireEvent.click(screen.getByText('tests.scan.batch_save_all'));
        const byStudent = new Map(
            onSave.mock.calls.map((c) => [(c[0] as { studentId: string }).studentId, c[0].answers])
        );
        expect(byStudent.get('s1')).toEqual([
            { questionId: 'm1', response: JSON.stringify({ p1: 'p1' }), scanUnreadParts: [2] },
        ]);
        expect(byStudent.get('s2')).toEqual([{ questionId: 'm1', response: '', notTranscribed: true }]);
    });

    it("decides grid reading per page when one student's sheet mixes layouts", async () => {
        decodeAnswerSheetQr
            .mockReturnValueOnce({ testId: 't1', studentId: 's1', pages: 2, layout: ANSWER_SHEET_LAYOUT })
            .mockReturnValueOnce({ testId: 't1', studentId: 's1', pages: 2 });
        detectScannedAnswers.mockResolvedValue([]);
        renderModal();
        pickTwoPages();
        fireEvent.click(await screen.findByText('tests.scan.batch_detect_button'));
        await screen.findByText('tests.scan.batch_save_all');
        const options = detectScannedAnswers.mock.calls.map((c) => (c as unknown[])[4]);
        expect(options).toEqual([{ readGrids: true }, { readGrids: false }]);
    });

    it('lets the teacher type unscanned written parts next to the scanned block, and queues what is left empty', async () => {
        const writtenTest: Test = {
            ...test,
            questions: [
                {
                    id: 'c1',
                    type: 'cloze',
                    points: 2,
                    prompt: 'I {{have}} lived here {{since}} 2010.',
                    partialCredit: true,
                },
                {
                    id: 'e1',
                    type: 'error-correction',
                    points: 2,
                    prompt: 'Fix it',
                    partialCredit: true,
                    errorPassage: 'She [[go|goes]] home.',
                },
                { id: 'a1', type: 'audio-response', points: 2, prompt: 'Say it', partialCredit: true },
            ],
        };
        decodeAnswerSheetQr
            .mockReturnValueOnce({ testId: 't1', studentId: 's1', pages: 1 })
            .mockReturnValueOnce({ testId: 't1', studentId: 's1', pages: 1 });
        detectScannedAnswers.mockImplementation(async () => [
            {
                questionId: 'c1',
                number: 1,
                response: '',
                source: 'unscanned',
                imageDataUrl: 'data:image/png;base64,c1',
            },
            {
                questionId: 'e1',
                number: 2,
                response: '',
                source: 'unscanned',
                imageDataUrl: 'data:image/png;base64,e1',
            },
            { questionId: 'a1', number: 3, response: '', source: 'unscanned' },
        ]);
        const onSave = renderModal(vi.fn(), writtenTest);
        pickTwoPages();
        fireEvent.click(await screen.findByText('tests.scan.batch_detect_button'));
        await screen.findByText('tests.scan.batch_save_all');

        expect(screen.getAllByAltText(/^tests.scan.answer_crop_alt/).map((img) => img.getAttribute('src'))).toEqual([
            'data:image/png;base64,c1',
            'data:image/png;base64,e1',
        ]);
        expect(screen.getByText('tests.scan.audio_graded_later')).toBeInTheDocument();
        expect(screen.getAllByText('tests.scan.not_transcribed_hint')).toHaveLength(2);

        const [gap1, gap2] = screen.getAllByRole('textbox');
        fireEvent.change(gap1, { target: { value: 'have' } });
        fireEvent.change(gap2, { target: { value: 'since' } });
        fireEvent.click(screen.getByText('tests.scan.batch_save_all'));

        const saved = onSave.mock.calls[0][0] as {
            answers: { questionId: string; response: string; notTranscribed?: true }[];
        };
        expect(saved.answers).toEqual([
            { questionId: 'c1', response: expect.any(String) },
            { questionId: 'e1', response: '', notTranscribed: true },
            { questionId: 'a1', response: '', notTranscribed: true },
        ]);
        expect(Object.values(JSON.parse(saved.answers[0].response))).toEqual(['have', 'since']);
    });

    it('labels every choice with the letter printed on the student’s version of the sheet', async () => {
        const choiceTest: Test = {
            ...test,
            versionCount: 2,
            questions: [
                {
                    id: 'q1',
                    type: 'multiple-choice',
                    points: 1,
                    prompt: 'Pick one',
                    partialCredit: true,
                    options: ['red', 'green', 'blue', 'white', 'black'].map((text, i) => ({
                        id: `o${i}`,
                        text,
                        isCorrect: i === 0,
                    })),
                },
                {
                    id: 'q2',
                    type: 'multiple-response',
                    points: 1,
                    prompt: 'Pick some',
                    partialCredit: true,
                    options: [
                        { id: 'm1', text: 'cat', isCorrect: true },
                        { id: 'm2', text: 'dog', isCorrect: true },
                    ],
                },
                {
                    id: 'q3',
                    type: 'true-false',
                    points: 1,
                    prompt: 'True?',
                    partialCredit: true,
                    expectedAnswer: 'true',
                },
            ],
        };
        decodeAnswerSheetQr
            .mockReturnValueOnce({ testId: 't1', studentId: 's1', pages: 1 })
            .mockReturnValueOnce({ testId: 't1', studentId: 's1', pages: 1 });
        detectScannedAnswers.mockImplementation(async () => [
            { questionId: 'q1', number: 1, response: 'o0', source: 'bubble', imageDataUrl: 'data:image/png;base64,q1' },
            { questionId: 'q2', number: 2, response: '[]', source: 'bubble' },
            { questionId: 'q3', number: 3, response: 'true', source: 'bubble' },
        ]);
        renderModal(vi.fn(), choiceTest);
        pickTwoPages();
        await screen.findByLabelText('tests.scan.batch_page_student:1');
        fireEvent.change(screen.getByLabelText(/tests.versioning_scan_label/), { target: { value: 'B' } });
        fireEvent.click(await screen.findByText('tests.scan.batch_detect_button'));
        await screen.findByText('tests.scan.batch_save_all');

        const printed = versionedTest(choiceTest, 'B').questions[0].options!.map((o) => o.text);
        expect(printed).not.toEqual(['red', 'green', 'blue', 'white', 'black']);
        const [mc, tf] = screen
            .getAllByRole('combobox')
            .filter((el) => el.getAttribute('aria-label')?.startsWith('tests.scan.answer_for_label'));
        expect([...(mc as HTMLSelectElement).options].slice(1).map((o) => o.textContent)).toEqual(
            printed.map((text, i) => `${'ABCDE'[i]} — ${text}`)
        );
        expect((mc as HTMLSelectElement).selectedOptions[0].textContent).toBe(
            `${'ABCDE'[printed.indexOf('red')]} — red`
        );
        expect([...(tf as HTMLSelectElement).options].slice(1).map((o) => o.textContent)).toEqual([
            'A — tests.true_false_true',
            'B — tests.true_false_false',
        ]);
        expect(screen.getByLabelText(/— cat$/)).toBeInTheDocument();
        expect(screen.getByLabelText(/— dog$/)).toBeInTheDocument();
        expect(screen.getByAltText(/^tests.scan.answer_crop_alt/)).toHaveAttribute('src', 'data:image/png;base64,q1');
    });

    it('records the printed version picked in the intake on every saved attempt', async () => {
        decodeAnswerSheetQr
            .mockReturnValueOnce({ testId: 't1', studentId: 's1', pages: 1 })
            .mockReturnValueOnce({ testId: 't1', studentId: 's2', pages: 1 });
        const onSave = renderModal(vi.fn(), { ...test, versionCount: 2 });

        pickTwoPages();
        await screen.findByLabelText('tests.scan.batch_page_student:1');
        fireEvent.change(screen.getByLabelText(/tests.versioning_scan_label/), { target: { value: 'B' } });

        fireEvent.click(await screen.findByText('tests.scan.batch_detect_button'));
        fireEvent.click(await screen.findByText('tests.scan.batch_save_all'));

        const saved = onSave.mock.calls.map((call) => call[0] as { testVersion?: string });
        expect(saved).toHaveLength(2);
        expect(saved.every((st) => st.testVersion === 'B')).toBe(true);
    });

    it('leaves the version unrecorded when no printed version is picked', async () => {
        decodeAnswerSheetQr
            .mockReturnValueOnce({ testId: 't1', studentId: 's1', pages: 1 })
            .mockReturnValueOnce({ testId: 't1', studentId: 's2', pages: 1 });
        const onSave = renderModal(vi.fn(), { ...test, versionCount: 2 });

        pickTwoPages();
        fireEvent.click(await screen.findByText('tests.scan.batch_detect_button'));
        fireEvent.click(await screen.findByText('tests.scan.batch_save_all'));

        expect((onSave.mock.calls[0][0] as { testVersion?: string }).testVersion).toBeUndefined();
    });

    it('saves answers only for the question set each student was given', async () => {
        const variantTest: Test = {
            ...test,
            questions: [
                test.questions[0],
                { ...test.questions[0], id: 'q1v', variantOfQuestionId: 'q1' },
                test.questions[1],
            ],
        };
        decodeAnswerSheetQr
            .mockReturnValueOnce({ testId: 't1', studentId: 's1', pages: 1 })
            .mockReturnValueOnce({ testId: 't1', studentId: 's2', pages: 1 });
        const onSave = renderModal(vi.fn(), variantTest);

        pickTwoPages();
        fireEvent.click(await screen.findByText('tests.scan.batch_detect_button'));
        fireEvent.click(await screen.findByText('tests.scan.batch_save_all'));

        const saved = onSave.mock.calls.map(
            (call) => call[0] as { studentId: string; answers: { questionId: string }[] }
        );
        expect(saved).toHaveLength(2);
        for (const attempt of saved) {
            const ids = attempt.answers.map((a) => a.questionId);
            expect(ids).toHaveLength(2);
            expect(ids.filter((id) => id === 'q1' || id === 'q1v')).toHaveLength(1);
            expect(ids).toContain('q2');
        }
    });

    it('creates one shared OCR session lazily when a block actually needs recognition', async () => {
        decodeAnswerSheetQr
            .mockReturnValueOnce({ testId: 't1', studentId: 's1', pages: 1 })
            .mockReturnValueOnce({ testId: 't1', studentId: 's2', pages: 1 });
        // Simulate an open-answer block by calling the recognize() function detectAll passed in —
        // the real detectScannedAnswers does this for short/numeric/long-answer blocks.
        detectScannedAnswers.mockImplementation(
            async (
                _img: unknown,
                _test: unknown,
                _pageNumber: unknown,
                recognize: (dataUrl: string, opts?: unknown) => Promise<unknown>
            ) => {
                await recognize('data:image/png;base64,region', { captureHint: 'sparse' });
                return [{ questionId: 'q1', number: 1, response: 'ocr text', source: 'ocr' as const }];
            }
        );
        renderModal();

        pickTwoPages();
        await screen.findByLabelText('tests.scan.batch_page_student:1');
        fireEvent.click(await screen.findByText('tests.scan.batch_detect_button'));

        await screen.findByText('tests.scan.batch_save_all');
        expect(detectScannedAnswers).toHaveBeenCalledTimes(2);
        // One session shared across both students' sheets, created on the first recognize() call.
        expect(createOcrSession).toHaveBeenCalledTimes(1);
        expect(ocrRecognize).toHaveBeenCalledTimes(2);
        expect(ocrTerminate).toHaveBeenCalledTimes(1);
    });

    it('waits for a manual assignment when no QR is readable', async () => {
        decodeAnswerSheetQr.mockReturnValue(null);
        renderModal();

        pickTwoPages();
        await screen.findByLabelText('tests.scan.batch_page_student:1');
        expect(screen.getByText('tests.scan.batch_detect_button').closest('button')).toBeDisabled();
        expect(screen.getByText('tests.scan.batch_unassigned_warning')).toBeInTheDocument();

        fireEvent.change(screen.getByLabelText('tests.scan.batch_page_student:1'), { target: { value: 's1' } });

        await waitFor(() =>
            expect(screen.getByText('tests.scan.batch_detect_button').closest('button')).not.toBeDisabled()
        );
    });
    it('names the files it could not read while keeping the pages it could', async () => {
        decodeAnswerSheetQr.mockReturnValue(null);
        importScanFiles.mockResolvedValueOnce({
            images: [{ blob: new Blob(['a'], { type: 'image/png' }), mimeType: 'image/png', sourceName: 'stack.pdf' }],
            skipped: [{ name: 'broken.pdf', reason: 'pdf-render-failed' }],
        });
        renderModal();

        pickTwoPages();

        await screen.findByLabelText('tests.scan.batch_page_student:1');
        expect(await screen.findByText('tests.scan.batch_files_skipped')).toBeInTheDocument();
    });

    it('mounts the camera preview before the stream starts, so the stream has a video to attach to', async () => {
        let mountedWhenStreamReady: boolean | undefined;
        start.mockImplementationOnce(async () => {
            // getUserMedia resolves on a later task; that is when the hook attaches the stream.
            await new Promise((resolve) => setTimeout(resolve, 0));
            mountedWhenStreamReady = document.querySelector('video') !== null;
            return true;
        });
        renderModal();

        fireEvent.click(screen.getByText('scan.use_camera'));

        await waitFor(() => expect(start).toHaveBeenCalled());
        await waitFor(() => expect(mountedWhenStreamReady).toBe(true));
        expect(screen.getByText('scan.take_photo')).toBeInTheDocument();
    });

    it('closes the camera preview again when the camera cannot start', async () => {
        start.mockResolvedValueOnce(false);
        renderModal();

        fireEvent.click(screen.getByText('scan.use_camera'));

        expect(await screen.findByText('scan.camera_error')).toBeInTheDocument();
        expect(document.querySelector('video')).toBeNull();
    });
});
