import { test, expect } from '../fixtures/app.fixture';
import { buildClass, buildRubric, buildStudent } from '../fixtures/data.factory';
import { GradeStudentPage } from '../pages/GradeStudentPage';
import { PROOF_MARK_DEMO_ESSAY, buildProofMarkDemo } from '../../src/data/proofMarkDemo';
import { hashSnippet } from '../../src/utils/proofRail';
import type { Attachment, DocumentMark } from '../../src/types';

/**
 * PM-15: the margin rail's geometry gate, run by every browser project (chromium, firefox, webkit).
 *
 * Browser zoom is modelled as a smaller CSS-pixel viewport (1600 / 1280 / 1067 px ≈ 100 / 125 / 150 %),
 * as the Phase 0 harness did. The gate compares drift, overlaps and off-page counts, never
 * screenshots, so a font-metric difference between engines shows up as a number, not a diff.
 */

const ZOOM_VIEWPORTS = [
    { zoom: '100%', width: 1600 },
    { zoom: '125%', width: 1280 },
    // The app shell leaves ~830 px for the page at this width, under the 900 px rail threshold, so the
    // marks must move to the list below the text instead of vanishing.
    { zoom: '150%', width: 1067, listed: true },
];

const PARAGRAPHS = Array.from(PROOF_MARK_DEMO_ESSAY.matchAll(/<p>([\s\S]*?)<\/p>/g), (m) => m[1]);

function wordsOf(paragraphIndex: number): { text: string; from: number }[] {
    let contentStart = 1;
    for (let i = 0; i < paragraphIndex; i += 1) contentStart += PARAGRAPHS[i].length + 2;
    return Array.from(PARAGRAPHS[paragraphIndex].matchAll(/[A-Za-z]{3,}/g), (m) => ({
        text: m[0],
        from: contentStart + (m.index ?? 0),
    }));
}

function mark(id: string, attachmentId: string, word: { text: string; from: number }, symbolId = 'sp'): DocumentMark {
    return {
        id,
        attachmentId,
        authorId: 'teacher',
        symbolId,
        anchor: { from: word.from, to: word.from + word.text.length },
        snippetHash: hashSnippet(word.text),
        status: 'noted',
        createdAt: '2026-10-01T10:00:00.000Z',
    };
}

const FIXTURES: { name: string; build: (attachmentId: string) => DocumentMark[]; minChips: number }[] = [
    {
        name: 'one mark per line',
        // The first word of each paragraph starts its own line, so no two marks share one.
        build: (att) => PARAGRAPHS.map((_, i) => mark(`one-${i}`, att, wordsOf(i)[0])),
        minChips: PARAGRAPHS.length,
    },
    {
        name: 'dense cluster',
        // Five marks in the opening words of one line: they can only stack.
        build: (att) =>
            wordsOf(0)
                .slice(0, 5)
                .map((w, i) => mark(`dense-${i}`, att, w)),
        minChips: 1,
    },
    {
        name: '40 marks grouped',
        build: (att) => buildProofMarkDemo(att, 'teacher'),
        minChips: 10,
    },
];

interface RailMeasure {
    chips: number;
    marks: number;
    maxDrift: number;
    overlaps: number;
    offPage: number;
}

test.describe('Proofreading-mark rail gate (PM-15)', () => {
    for (const fixture of FIXTURES) {
        for (const { zoom, width, listed } of ZOOM_VIEWPORTS) {
            test(`${fixture.name} at ${zoom} zoom`, async ({ appPage, seedStorage }) => {
                const cls = buildClass({ name: 'Marks class' });
                const rubric = buildRubric({ id: 'rubric-marks', name: 'Marks rubric' });
                const student = buildStudent(cls.id, { id: 'student-marks', name: 'Marks Student' });
                const attachment: Attachment = {
                    id: 'att-marks',
                    name: 'Essay.html',
                    mimeType: 'text/html',
                    dataUrl: `data:text/html;base64,${Buffer.from(PROOF_MARK_DEMO_ESSAY, 'utf8').toString('base64')}`,
                    studentId: student.id,
                    size: PROOF_MARK_DEMO_ESSAY.length,
                    addedAt: '2026-10-01T10:00:00.000Z',
                };
                await seedStorage({
                    rm_classes: [cls],
                    rm_rubrics: [rubric],
                    rm_students: [student],
                    rm_attachments: [attachment],
                    rm_document_marks: fixture.build(attachment.id),
                });
                await appPage.setViewportSize({ width, height: 1000 });
                const grade = new GradeStudentPage(appPage);
                await grade.goto(rubric.id, student.id);
                await grade.openHeaderAction(/attachments/i);

                if (listed) {
                    const list = appPage.getByTestId('proof-mark-list');
                    await expect(list).toBeVisible({ timeout: 15_000 });
                    await expect(appPage.getByTestId('proof-rail')).toHaveCount(0);
                    // Every mark is listed, none lost to the missing rail.
                    const toggle = list.locator('.proof-mark-list-toggle');
                    if (await toggle.count()) await toggle.click();
                    await expect(list.locator('[data-mark-id]')).toHaveCount(fixture.build(attachment.id).length);
                    return;
                }

                const rail = appPage.getByTestId('proof-rail');
                await expect(rail).toBeVisible({ timeout: 15_000 });
                await expect(rail.locator('button[data-mark-line]').first()).toBeVisible();
                // Layout settles after the editor measures the page box.
                await appPage.waitForTimeout(500);

                const measure = await rail.evaluate((node): RailMeasure => {
                    const railRect = node.getBoundingClientRect();
                    const chips = Array.from(node.querySelectorAll<HTMLElement>('button[data-mark-line]'));
                    const editor = node.parentElement as HTMLElement;
                    const rects = chips.map((chip) => chip.getBoundingClientRect());
                    let maxDrift = 0;
                    let marks = 0;
                    chips.forEach((chip, i) => {
                        const ids = (chip.dataset.markIds ?? '').split(' ').filter(Boolean);
                        marks += ids.length;
                        const cue = editor.querySelector<HTMLElement>(`[data-mark-id="${ids[0]}"]`);
                        const line = cue?.getClientRects()[0];
                        if (!line) return;
                        const drift = Math.abs(rects[i].top + rects[i].height / 2 - (line.top + line.height / 2));
                        maxDrift = Math.max(maxDrift, drift);
                    });
                    let overlaps = 0;
                    for (let i = 0; i < rects.length; i += 1) {
                        for (let j = i + 1; j < rects.length; j += 1) {
                            const a = rects[i];
                            const b = rects[j];
                            if (
                                a.left < b.right - 1 &&
                                b.left < a.right - 1 &&
                                a.top < b.bottom - 1 &&
                                b.top < a.bottom - 1
                            ) {
                                overlaps += 1;
                            }
                        }
                    }
                    const offPage = rects.filter(
                        (r) => r.top < railRect.top - 2 || r.bottom > railRect.bottom + 2
                    ).length;
                    return { chips: chips.length, marks, maxDrift, overlaps, offPage };
                });

                expect(measure.chips).toBeGreaterThanOrEqual(fixture.minChips);
                expect(measure.overlaps, 'chips must never overlap').toBe(0);
                expect(measure.offPage, 'no chip may sit past the page edge').toBe(0);
                if (fixture.name !== 'dense cluster') {
                    // 1 px absorbs sub-pixel rounding; the Phase 0 harness measured 0.0 px in Chromium.
                    expect(measure.maxDrift, 'each chip stays on its own line').toBeLessThanOrEqual(1.5);
                }
                // Every mark is reachable through some chip.
                expect(measure.marks).toBe(fixture.build(attachment.id).length);
            });
        }
    }

    test('keyboard only: roving focus, open the panel, Escape returns focus to the chip', async ({
        appPage,
        seedStorage,
    }) => {
        const cls = buildClass({ name: 'Marks class' });
        const rubric = buildRubric({ id: 'rubric-marks', name: 'Marks rubric' });
        const student = buildStudent(cls.id, { id: 'student-marks', name: 'Marks Student' });
        const attachment: Attachment = {
            id: 'att-marks',
            name: 'Essay.html',
            mimeType: 'text/html',
            dataUrl: `data:text/html;base64,${Buffer.from(PROOF_MARK_DEMO_ESSAY, 'utf8').toString('base64')}`,
            studentId: student.id,
            size: PROOF_MARK_DEMO_ESSAY.length,
            addedAt: '2026-10-01T10:00:00.000Z',
        };
        await seedStorage({
            rm_classes: [cls],
            rm_rubrics: [rubric],
            rm_students: [student],
            rm_attachments: [attachment],
            rm_document_marks: buildProofMarkDemo(attachment.id, 'teacher'),
        });
        await appPage.setViewportSize({ width: 1600, height: 1000 });
        const grade = new GradeStudentPage(appPage);
        await grade.goto(rubric.id, student.id);
        await grade.openHeaderAction(/attachments/i);

        const rail = appPage.getByTestId('proof-rail');
        await expect(rail).toBeVisible({ timeout: 15_000 });
        const chips = rail.locator('button[data-mark-line]');

        await chips.first().focus();
        await expect(chips.first()).toBeFocused();
        // One tab stop for the whole rail, arrows move within it.
        await expect(chips.first()).toHaveAttribute('tabindex', '0');
        await expect(chips.nth(1)).toHaveAttribute('tabindex', '-1');

        await appPage.keyboard.press('ArrowDown');
        await expect(chips.nth(1)).toBeFocused();
        await appPage.keyboard.press('ArrowUp');
        await expect(chips.first()).toBeFocused();
        await appPage.keyboard.press('End');
        await expect(chips.last()).toBeFocused();
        await appPage.keyboard.press('Home');
        await expect(chips.first()).toBeFocused();

        await appPage.keyboard.press('Enter');
        const panel = appPage.getByRole('dialog');
        await expect(panel).toBeVisible();
        await appPage.keyboard.press('Escape');
        await expect(panel).toBeHidden();
        await expect(chips.first()).toBeFocused();
    });
});
