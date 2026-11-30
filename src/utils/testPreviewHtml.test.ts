import { describe, it, expect } from 'vitest';
import '../i18n';
import type { Test } from '../types';
import {
    DEFAULT_TEST_PREVIEW_OPTIONS,
    buildExamBookletHtml,
    buildTestPreviewHtml,
    buildTestPreviewSections,
} from './testExamExportHtml';
import { DEFAULT_EXAM_EXPORT_OPTIONS } from './testExamContent';

function makeTest(extra: Partial<Test> = {}): Test {
    return {
        id: 't1',
        name: 'Unit quiz',
        requireSEB: false,
        shuffleQuestions: false,
        createdAt: '2026-01-01T00:00:00.000Z',
        questions: [
            {
                id: 'q1',
                type: 'multiple-choice',
                points: 3,
                prompt: 'Capital of France?',
                partialCredit: true,
                options: [
                    { id: 'o1', text: 'Paris', isCorrect: true },
                    { id: 'o2', text: 'Berlin', isCorrect: false },
                ],
            },
        ],
        ...extra,
    };
}

function sectionedTest(): Test {
    return makeTest({
        printHeader: '<p>Springfield High</p>',
        printFooter: '<p>Good luck</p>',
        sections: [
            { id: 'sec-a', title: 'Text A', content: '<p>Passage A</p>' },
            { id: 'sec-b', title: 'Text B', content: '<p>Passage B</p>' },
        ],
        questions: [
            {
                id: 'q1',
                type: 'short-answer',
                points: 2,
                prompt: 'Reading A?',
                partialCredit: true,
                sectionId: 'sec-a',
            },
            {
                id: 'q2',
                type: 'short-answer',
                points: 2,
                prompt: 'Reading A?',
                partialCredit: true,
                sectionId: 'sec-a',
            },
            {
                id: 'q3',
                type: 'short-answer',
                points: 2,
                prompt: 'Reading B?',
                partialCredit: true,
                sectionId: 'sec-b',
            },
        ],
    });
}

describe('test A4 preview html', () => {
    it('renders the title, name box and numbered questions with points', () => {
        const { top, questions } = buildTestPreviewSections(makeTest(), DEFAULT_TEST_PREVIEW_OPTIONS);
        expect(top).toContain('Unit quiz');
        expect(questions).toContain('Capital of France?');
        expect(questions).toContain('3 pts');
    });

    it('hides points and shows the answer key only when asked', () => {
        const student = buildTestPreviewSections(makeTest(), {
            ...DEFAULT_TEST_PREVIEW_OPTIONS,
            answerKey: false,
            showPoints: false,
        }).questions;
        expect(student).not.toContain('3 pts');
        expect(student).not.toContain('#16a34a');
        const key = buildTestPreviewSections(makeTest(), {
            ...DEFAULT_TEST_PREVIEW_OPTIONS,
            answerKey: true,
            showPoints: true,
        }).questions;
        expect(key).toContain('#16a34a');
    });

    it('prints only the current section, with the header and footer still applied', () => {
        const test = sectionedTest();
        const html = buildTestPreviewHtml(
            test,
            { ...DEFAULT_TEST_PREVIEW_OPTIONS, scope: 'section' },
            { sectionId: 'sec-b' }
        );
        expect(html).toContain('Springfield High');
        expect(html).toContain('Good luck');
        expect(html).toContain('Text B');
        expect(html).toContain('Reading B?');
        expect(html).not.toContain('Text A');
        expect(html).not.toContain('Reading A?');
    });

    it('prints only the current question together with its section passage', () => {
        const test = sectionedTest();
        const { questions } = buildTestPreviewSections(
            test,
            { ...DEFAULT_TEST_PREVIEW_OPTIONS, scope: 'question' },
            { questionId: 'q2', sectionId: 'sec-a' }
        );
        expect(questions).toContain('Text A');
        expect(questions).toContain('Passage A');
        expect(questions).toContain('Reading A?');
        expect(questions).not.toContain('Reading B?');
        // Numbering stays test-wide even when only one card is printed.
        expect(questions).toContain('>2<');
    });

    it('falls back to the whole test when a narrowed scope has no target', () => {
        const test = sectionedTest();
        const scoped = buildTestPreviewSections(test, { ...DEFAULT_TEST_PREVIEW_OPTIONS, scope: 'section' });
        expect(scoped.questions).toContain('Reading A?');
        expect(scoped.questions).toContain('Reading B?');
    });

    it('applies the chosen side margin beyond the print body padding and zooms the whole sheet', () => {
        const html = buildTestPreviewHtml(makeTest(), {
            ...DEFAULT_TEST_PREVIEW_OPTIONS,
            marginMm: 20,
            scale: 0.9,
        });
        // printHtml already pads the body by the 10mm base margin.
        expect(html).toContain('padding:0 10mm');
        // `zoom` scales every box on the sheet, not just the text that inherits a font size.
        expect(html).toContain('zoom:0.9');

        const atBase = buildTestPreviewHtml(makeTest(), DEFAULT_TEST_PREVIEW_OPTIONS);
        expect(atBase).toContain('padding:0 0mm');
        expect(atBase).toContain('zoom:1');
    });

    it('places sanitised header, intro and footer around the questions and skips empty ones', () => {
        const html = buildTestPreviewHtml(
            makeTest({
                printHeader: '<p>Springfield High</p><script>x()</script>',
                printIntro: '<p>Read well</p>',
                printFooter: '<p></p>',
            }),
            DEFAULT_TEST_PREVIEW_OPTIONS
        );
        expect(html.indexOf('Springfield High')).toBeLessThan(html.indexOf('Unit quiz'));
        expect(html.indexOf('Unit quiz')).toBeLessThan(html.indexOf('Read well'));
        expect(html.indexOf('Read well')).toBeLessThan(html.indexOf('Capital of France?'));
        expect(html).not.toContain('<script');
        expect(html.match(/exam-rich/g)?.length).toBeGreaterThan(0);
    });

    it('also prints the header, intro and footer on the exam booklet export', () => {
        const html = buildExamBookletHtml(
            makeTest({
                printHeader: '<p>Letterhead</p>',
                printIntro: '<p>Be quiet</p>',
                printFooter: '<p>Good luck</p>',
            }),
            DEFAULT_EXAM_EXPORT_OPTIONS
        );
        expect(html).toContain('Letterhead');
        expect(html).toContain('Be quiet');
        expect(html).toContain('Good luck');
    });
});

describe('hasRichContent', () => {
    it('is false for blank markup and true for text or images, even with split script tags', async () => {
        const { hasRichContent } = await import('./exportDataPrep');
        expect(hasRichContent(undefined)).toBe(false);
        expect(hasRichContent('<p> </p>')).toBe(false);
        expect(hasRichContent('<scr<script>ipt>x</scr</script>ipt>')).toBe(true);
        expect(hasRichContent('<p><img src="a.png"></p>')).toBe(true);
        expect(hasRichContent('<p>Hi</p>')).toBe(true);
    });
});
