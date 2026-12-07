import { describe, it, expect } from 'vitest';
import '../i18n';
import type { Student, Test } from '../types';
import {
    buildAnswerSheetHtml,
    buildExamAttachmentHtml,
    buildExamBookletHtml,
    buildGradingSheetHtml,
} from './testExamExportHtml';
import {
    ANSWER_BLOCK_PADDING_MM,
    ANSWER_LINE_SPACING_MM,
    ANSWER_NUMBER_LINE_MM,
    ANSWER_SHEET_CONTINUATION_MM,
    answerSheetPages,
    answerSheetPageMargins,
    CHOICE_CELL_WIDTH_MM,
    CHOICE_CELL_GAP_MM,
    DEFAULT_EXAM_EXPORT_OPTIONS,
    LONG_ANSWER_HEIGHT_MM,
    scanMarkerMarginsMm,
} from './testExamContent';
import { PRINT_MARGIN_MM } from './pdfExport';

function makeTest(): Test {
    return {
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
        ],
    };
}

describe('buildAnswerSheetHtml choice bubbles', () => {
    it('sizes and spaces MC bubbles from the same CHOICE_CELL_WIDTH_MM/CHOICE_CELL_GAP_MM constants examScanRegions.ts scans against', async () => {
        const html = await buildAnswerSheetHtml(makeTest(), DEFAULT_EXAM_EXPORT_OPTIONS);
        // box-sizing:border-box keeps the border inside the declared width, so the printed pitch
        // (width + gap) matches choiceCellRects()'s assumption exactly instead of growing by the
        // border thickness per cell.
        expect(html).toContain(
            `box-sizing:border-box;width:${CHOICE_CELL_WIDTH_MM}mm;height:${CHOICE_CELL_WIDTH_MM}mm`
        );
        expect(html).toContain(`gap:${CHOICE_CELL_GAP_MM}mm`);
        // Not the old hardcoded px sizing this used to diverge from the scanner geometry with.
        expect(html).not.toContain('width:20px');
        expect(html).not.toContain('gap:14px');
    });

    it('prints the bubble row exactly where choiceCellRects() crops it, below the question number', async () => {
        const html = await buildAnswerSheetHtml(makeTest(), DEFAULT_EXAM_EXPORT_OPTIONS);
        expect(html).toContain(`padding:${ANSWER_BLOCK_PADDING_MM}mm 0`);
        expect(html).toContain(`height:${ANSWER_NUMBER_LINE_MM}mm;box-sizing:border-box`);
        // The bubble row itself carries no extra top margin; ANSWER_SPACE_TOP_MM accounts for it.
        expect(html).toContain(`gap:${CHOICE_CELL_GAP_MM}mm;flex-wrap:wrap`);
    });
});

describe('buildExamBookletHtml rich prompt', () => {
    it('keeps line breaks, bold, italic and highlight from the question prompt', () => {
        const test = makeTest();
        test.questions[0].prompt =
            '<p>Read <strong>carefully</strong> and <em>think</em></p><p><mark style="background-color:#ff0">key</mark><br>next line</p><script>alert(1)</script>';
        const html = buildExamBookletHtml(test, DEFAULT_EXAM_EXPORT_OPTIONS);
        expect(html).toContain('<strong>carefully</strong>');
        expect(html).toContain('<em>think</em>');
        expect(html).toContain('<mark style="background-color:#ff0">key</mark><br>next line');
        expect(html).not.toContain('<script>');
    });

    it('preserves line breaks in legacy plain-text prompts', () => {
        const test = makeTest();
        test.questions[0].prompt = 'line one\nfish & chips';
        const html = buildExamBookletHtml(test, DEFAULT_EXAM_EXPORT_OPTIONS);
        expect(html).toContain('<p>line one</p><p>fish &amp; chips</p>');
    });
});

describe('booklet grid tables', () => {
    const matrixWith = (columns: number): Test => {
        const test = makeTest();
        test.questions = [
            {
                id: 'mx',
                type: 'matrix',
                points: 1,
                prompt: 'Tick',
                matrixColumns: Array.from({ length: columns }, (_, i) => ({ id: `c${i}`, text: `Column ${i}` })),
                matrixRows: [{ id: 'r', text: 'Statement', correctColumnId: 'c0' }],
            },
        ];
        return test;
    };

    it('keeps 18 mm answer columns while they fit, and spreads a wide grid across the text width', () => {
        const narrow = buildExamBookletHtml(matrixWith(4), DEFAULT_EXAM_EXPORT_OPTIONS);
        expect(narrow).toContain('min-width:18mm');
        expect(narrow).not.toContain('table-layout:fixed');
        const wide = buildExamBookletHtml(matrixWith(12), DEFAULT_EXAM_EXPORT_OPTIONS);
        expect(wide).toContain('width:100%;table-layout:fixed');
        expect(wide).not.toContain('min-width:18mm');
        expect(wide).not.toContain('width:18mm');
    });
});

describe('reading passage font sizes', () => {
    it('keeps the editor inline font sizes (inline and attachment)', () => {
        const test = makeTest();
        test.sections = [{ id: 's1', title: 'Reading', content: '<p style="font-size:12pt">Text <b>one</b></p>' }];
        test.questions[0].sectionId = 's1';
        const inline = buildExamBookletHtml(test, { ...DEFAULT_EXAM_EXPORT_OPTIONS, attachmentMode: 'inline' });
        const attachment = buildExamAttachmentHtml(test);
        for (const html of [inline, attachment]) {
            expect(html).toContain('Text <b>one</b>');
            expect(html).toContain('font-size:12pt');
        }
    });
});

describe('booklet images and cloze layout', () => {
    it('prints option images, and caps prompt/passage images via the rich-content styles', () => {
        const test = makeTest();
        test.sections = [
            { id: 's1', title: 'Reading', content: '<p>Passage</p><p><img src="data:image/png;base64,AAA"></p>' },
        ];
        test.questions[0].sectionId = 's1';
        test.questions[0].prompt = '<p>Look</p><p><img src="data:image/png;base64,BBB"></p>';
        test.questions[0].options![0].imageUrl = 'data:image/png;base64,CCC';
        const html = buildExamBookletHtml(test, { ...DEFAULT_EXAM_EXPORT_OPTIONS, attachmentMode: 'inline' });
        expect(html).toContain('src="data:image/png;base64,CCC"');
        expect(html).toContain('src="data:image/png;base64,BBB"');
        expect(html).toContain('src="data:image/png;base64,AAA"');
        expect(html).toContain('.exam-rich img{max-width:100%');
        expect(html.match(/class="exam-rich"/g)?.length).toBe(2);
    });

    it('gives the question image a fixed alt label and the option image an empty alt when the option already has text', () => {
        const test = makeTest();
        test.questions[0].imageUrl = 'data:image/png;base64,DDD';
        test.questions[0].options![0].imageUrl = 'data:image/png;base64,CCC';
        const html = buildExamBookletHtml(test, DEFAULT_EXAM_EXPORT_OPTIONS);
        expect(html).toContain('src="data:image/png;base64,DDD" alt="Question image"');
        expect(html).toContain('src="data:image/png;base64,CCC" alt=""');
    });

    it('falls back to a translated alt label for an option image when the option has no text', () => {
        const test = makeTest();
        test.questions[0].options![0] = { id: 'o1', text: '', isCorrect: true, imageUrl: 'data:image/png;base64,CCC' };
        const html = buildExamBookletHtml(test, DEFAULT_EXAM_EXPORT_OPTIONS);
        expect(html).toContain('src="data:image/png;base64,CCC" alt="Option image"');
    });

    it('keeps paragraph breaks in cloze questions', () => {
        const test = makeTest();
        test.questions[0] = {
            id: 'c',
            type: 'cloze',
            points: 1,
            prompt: 'Line one {{a}}\nLine two',
        } as Test['questions'][0];
        const html = buildExamBookletHtml(test, DEFAULT_EXAM_EXPORT_OPTIONS);
        expect(html).toContain('white-space:pre-line');
        expect(html).toContain('Line one');
        expect(html).toContain('\nLine two');
    });
});

describe('hot-text on paper', () => {
    function hotTextTest(): Test {
        const test = makeTest();
        test.questions[0] = {
            id: 'h',
            type: 'hot-text',
            points: 2,
            prompt: 'Which verbs are passive?',
            hotTextPassage: 'The bridge [[was built]] in 1890 and [[carries]] trains; it [[is still used]] today.',
            hotTextCorrectIndices: [0, 2],
        } as Test['questions'][0];
        return test;
    }

    it('numbers every selectable fragment in the booklet, so the numbers on the answer sheet refer to something', () => {
        const html = buildExamBookletHtml(hotTextTest(), DEFAULT_EXAM_EXPORT_OPTIONS);
        expect(html).toContain(
            '<sup style="font-weight:700">1</sup><span style="text-decoration:underline">was built</span>'
        );
        expect(html).toContain(
            '<sup style="font-weight:700">2</sup><span style="text-decoration:underline">carries</span>'
        );
        expect(html).toContain('<sup style="font-weight:700">3</sup>');
        expect(html).not.toContain('[[');
    });

    it('keys the grading sheet by fragment number', () => {
        expect(buildGradingSheetHtml(hotTextTest())).toContain('1 (was built), 3 (is still used)');
    });
});

describe('open-answer box', () => {
    it('draws its writing lines as real borders and keeps its own border inside the block', async () => {
        const test = makeTest();
        test.questions[0] = { id: 'o', type: 'open', points: 4, prompt: 'Describe your town.' } as Test['questions'][0];
        const html = await buildAnswerSheetHtml(test, DEFAULT_EXAM_EXPORT_OPTIONS);
        expect(html).not.toContain('repeating-linear-gradient');
        const lines = html.match(/border-bottom:0\.25mm solid #6b7280/g) ?? [];
        expect(lines.length).toBe(Math.floor(LONG_ANSWER_HEIGHT_MM / ANSWER_LINE_SPACING_MM));
        expect(html).toMatch(/box-sizing:border-box;border:1px solid #000;height:130mm;margin:0 0\.5mm/);
    });
});

describe('answer sheet scan markers', () => {
    const students = [
        { id: 's1', name: 'Ann', classId: 'c' },
        { id: 's2', name: 'Bob', classId: 'c' },
    ] as Student[];

    it('gives every student their own margin-wrapped sheet with markers in the repeated header, starting a fresh page between sheets', async () => {
        const html = await buildAnswerSheetHtml(
            makeTest(),
            { ...DEFAULT_EXAM_EXPORT_OPTIONS, scanMarkers: true },
            students
        );
        const sheets = html.split('<table').slice(1);
        expect(sheets).toHaveLength(2);
        expect(sheets[0]).toContain('page-break-after:always');
        expect(sheets[1]).not.toContain('page-break-after:always');
        for (const sheet of sheets) {
            const thead = sheet.slice(sheet.indexOf('<thead>'), sheet.indexOf('</thead>'));
            expect(thead.match(/position:absolute/g)).toHaveLength(4);
            expect(thead).toContain('<img src="data:image/png');
        }
        expect(sheets[0]).toContain('Ann');
        expect(sheets[1]).toContain('Bob');
    });

    it('omits the markers when the option is off', async () => {
        const html = await buildAnswerSheetHtml(makeTest(), DEFAULT_EXAM_EXPORT_OPTIONS, students);
        expect(html).not.toContain('position:absolute');
    });

    it('widens the header/footer band enough that the fiducials/QR never bleed into real content', async () => {
        const html = await buildAnswerSheetHtml(
            makeTest(),
            { ...DEFAULT_EXAM_EXPORT_OPTIONS, scanMarkers: true },
            students
        );
        const margins = scanMarkerMarginsMm();
        // The markers' own size/inset genuinely exceed the default print margin — pinning this
        // guards against the regression where scan markers overlapped page content.
        expect(margins.top).toBeGreaterThan(PRINT_MARGIN_MM);
        expect(margins.bottom).toBeGreaterThan(PRINT_MARGIN_MM);
        expect(html).toContain(`height:${margins.top}mm`);
        expect(html).toContain(`height:${margins.bottom}mm`);
    });

    it('reserves the same band when scan markers are off, so markerless sheets share the layout', async () => {
        const html = await buildAnswerSheetHtml(makeTest(), DEFAULT_EXAM_EXPORT_OPTIONS, students);
        const band = answerSheetPageMargins();
        expect(html).toContain(`height:${band.top}mm`);
        expect(html).toContain(`height:${band.bottom}mm`);
        expect(html).not.toContain('position:absolute');
    });
});

describe('answer sheet name and class fields', () => {
    const many = (): Test => ({
        ...makeTest(),
        questions: Array.from({ length: 30 }, (_, i) => ({ ...makeTest().questions[0], id: `q${i}` })),
    });

    it('prints the student’s class next to their name, from the class names passed in', async () => {
        const html = await buildAnswerSheetHtml(
            makeTest(),
            { ...DEFAULT_EXAM_EXPORT_OPTIONS, classNames: { c1: '3B' } },
            [{ id: 's1', name: 'Ann', classId: 'c1' } as Student]
        );
        expect(html).toMatch(/Candidate name:<\/strong> Ann<\/span><span><strong>Class:<\/strong> 3B/);
    });

    it('leaves write-in lines on a blank sheet', async () => {
        const html = await buildAnswerSheetHtml(makeTest(), DEFAULT_EXAM_EXPORT_OPTIONS);
        expect(html).toContain('<strong>Class:</strong> __________');
    });

    it('repeats name, class and page number on every later page, at the height the layout reserves', async () => {
        const html = await buildAnswerSheetHtml(many(), { ...DEFAULT_EXAM_EXPORT_OPTIONS, classNames: { c1: '3B' } }, [
            { id: 's1', name: 'Ann', classId: 'c1' } as Student,
        ]);
        const pageCount = answerSheetPages(many()).length;
        expect(pageCount).toBeGreaterThan(1);
        expect(html.match(/Ann/g)).toHaveLength(pageCount);
        expect(html.match(/3B/g)).toHaveLength(pageCount);
        expect(html).toContain(`Page 2 of ${pageCount}`);
        expect(html).not.toContain(`Page 1 of ${pageCount}`);
        expect(html).toContain(`height:${ANSWER_SHEET_CONTINUATION_MM}mm`);
    });
});

describe('audio notes and point labels', () => {
    it('prints a listen note for audio questions and audio sections', () => {
        const test = makeTest();
        test.sections = [{ id: 's1', title: 'Listening', audioUrl: 'https://example.com/a.mp3' }];
        test.questions[0].sectionId = 's1';
        test.questions[0].audioUrl = 'https://example.com/q.mp3';
        const html = buildExamBookletHtml(test, DEFAULT_EXAM_EXPORT_OPTIONS);
        expect(html.match(/Listen to the recording\./g)).toHaveLength(2);
    });

    it('prints no listen note without audio', () => {
        expect(buildExamBookletHtml(makeTest(), DEFAULT_EXAM_EXPORT_OPTIONS)).not.toContain('Listen to the recording');
    });

    it('formats the margin point label through i18n with plural forms', () => {
        const test = makeTest();
        test.questions.push({ ...test.questions[0], id: 'q2', points: 3 });
        const html = buildExamBookletHtml(test, DEFAULT_EXAM_EXPORT_OPTIONS);
        expect(html).toContain('>1 pt<');
        expect(html).toContain('>3 pts<');
    });
});

describe('teacher header, instructions and footer', () => {
    const withText = (): Test => ({
        ...makeTest(),
        sections: [{ id: 's1', title: 'Reading', content: '<p>Passage</p>' }],
        printHeader: '<p>HDR</p>',
        printIntro: '<p>INTRO</p>',
        printFooter: '<p>FTR</p>',
    });
    it('puts header and instructions on the booklet and attachment cover pages', () => {
        const opts = { ...DEFAULT_EXAM_EXPORT_OPTIONS, attachmentMode: 'separate' as const };
        for (const html of [buildExamBookletHtml(withText(), opts), buildExamAttachmentHtml(withText())]) {
            const afterCover = html.indexOf('Reading');
            expect(html.indexOf('HDR')).toBeLessThan(html.indexOf('Quiz'));
            expect(html.indexOf('INTRO')).toBeLessThan(afterCover);
            expect(html).toContain('FTR');
        }
    });

    it('prints header and footer on the answer sheet', async () => {
        const html = await buildAnswerSheetHtml(withText(), DEFAULT_EXAM_EXPORT_OPTIONS);
        expect(html).toContain('HDR');
        expect(html).toContain('FTR');
    });
});

describe('answer sheet pagination', () => {
    it('renders explicit printed pages with fixed-height blocks', async () => {
        const test = makeTest();
        test.questions = Array.from({ length: 30 }, (_, i) => ({
            ...test.questions[0],
            id: `q${i}`,
        }));
        const html = await buildAnswerSheetHtml(test, DEFAULT_EXAM_EXPORT_OPTIONS);
        expect(html.match(/class="print-page"/g)?.length ?? 0).toBeGreaterThan(1);
        expect(html).toContain('height:20mm;box-sizing:border-box;padding:2mm 0');
        expect(html).toContain('page-break-after:always');
    });

    it('keeps the answer-sheet band equal to the scan-marker band', () => {
        expect(answerSheetPageMargins()).toEqual(scanMarkerMarginsMm());
    });
});
