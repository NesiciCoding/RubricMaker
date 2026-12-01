/**
 * Proofreading-marks gate (PM-15): the rail's geometry at three zoom levels, keyboard-only
 * operation, and axe on the review surface. It carries no engine-specific code, so the chromium,
 * firefox and webkit projects each run it — that is the cross-engine gate.
 */
import { test, expect, type Page } from '@playwright/test';
import { PROOF_MARK_DEMO_ESSAY, buildProofMarkDemo } from '../../src/data/proofMarkDemo';
import {
    A11Y_THEMES,
    GATED_IMPACTS,
    RUBRIC_ID,
    STUDENT_ID,
    runAxe,
    seedApp,
    waitForRoute,
} from '../fixtures/a11y.fixture';

const ATTACHMENT_ID = 'att-proof-gate';
const ZOOMS = [1, 1.25, 1.5] as const;
const MAX_DRIFT_PX = 1.5;

// The first paragraphs of the demo essay: a prefix keeps every ProseMirror position valid, and
// three paragraphs fit one A4 sheet, so the margin rail renders rather than the multi-sheet list.
const ESSAY_HTML = PROOF_MARK_DEMO_ESSAY.split('</p>').slice(0, 3).join('</p>') + '</p>';

async function seedMarkedEssay(page: Page, theme: (typeof A11Y_THEMES)[number]) {
    await seedApp(page, theme);
    const attachment = {
        id: ATTACHMENT_ID,
        name: 'Marked essay.html',
        mimeType: 'text/html',
        dataUrl: `data:text/html;base64,${Buffer.from(ESSAY_HTML).toString('base64')}`,
        studentId: STUDENT_ID,
        size: ESSAY_HTML.length,
        addedAt: '2026-10-15T09:00:00.000Z',
    };
    const paragraphEnd = ESSAY_HTML.replace(/<\/?p>/g, '').length + 6;
    const marks = buildProofMarkDemo(ATTACHMENT_ID, 'teacher-a11y', '2026-10-15T09:00:00.000Z').filter(
        (m) => m.anchor.to <= paragraphEnd
    );
    await page.addInitScript(
        (data: Record<string, unknown>) => {
            for (const [key, value] of Object.entries(data)) localStorage.setItem(key, JSON.stringify(value));
        },
        { rm_attachments: [attachment], rm_document_marks: marks }
    );
}

async function openReview(page: Page) {
    await page.goto(`/#/rubrics/${RUBRIC_ID}/grade/${STUDENT_ID}`);
    await waitForRoute(page);
    await page.getByRole('button', { name: 'More actions' }).click();
    await page.getByRole('menuitem', { name: 'Attachments' }).click();
    await page.locator('.proof-cue').first().waitFor({ state: 'attached', timeout: 15_000 });
}

interface RailMeasure {
    mode: 'rail' | 'other';
    chips: number;
    maxDrift: number;
    overlaps: number;
    offPage: number;
}

async function measureRail(page: Page): Promise<RailMeasure> {
    return page.evaluate(() => {
        const rail = Array.from(document.querySelectorAll('[data-testid="proof-rail"]')).find(
            (el) => (el as HTMLElement).getClientRects().length > 0
        );
        if (!rail) return { mode: 'other', chips: 0, maxDrift: 0, overlaps: 0, offPage: 0 };
        const chips = Array.from(rail.querySelectorAll<HTMLButtonElement>('button[data-mark-ids]'));
        const rects = chips.map((chip) => chip.getBoundingClientRect());
        let maxDrift = 0;
        chips.forEach((chip, i) => {
            const id = chip.dataset.markIds!.split(' ')[0];
            const cue = document.querySelector(`.proof-cue[data-mark-id="${CSS.escape(id)}"]`);
            const line = cue?.getClientRects()[0];
            if (!line) return;
            const drift = Math.abs(rects[i].top + rects[i].height / 2 - (line.top + line.height / 2));
            maxDrift = Math.max(maxDrift, drift);
        });
        let overlaps = 0;
        const sorted = [...rects].sort((a, b) => a.top - b.top);
        for (let i = 1; i < sorted.length; i += 1) if (sorted[i].top < sorted[i - 1].bottom - 0.5) overlaps += 1;
        const host = rail.parentElement!.getBoundingClientRect();
        const offPage = rects.filter((r) => r.top < host.top - 1 || r.bottom > host.bottom + 1).length;
        return { mode: 'rail', chips: chips.length, maxDrift, overlaps, offPage };
    });
}

test.describe('proofreading marks gate', () => {
    // The rail needs a text column of at least COMPACT_RAIL_MAX_WIDTH beside the app's sidebar.
    test.use({ viewport: { width: 1700, height: 1000 } });

    for (const zoom of ZOOMS) {
        test.describe(`at ${zoom * 100}% zoom`, () => {
            // Browser zoom is a fractional device pixel ratio: layout stays in CSS px while every
            // rect snaps to a different physical grid, which is where per-engine drift comes from.
            test.use({ deviceScaleFactor: zoom });

            test('rail sits on its lines', async ({ page }) => {
                await seedMarkedEssay(page, 'light');
                await openReview(page);

                const result = await measureRail(page);
                test.info().annotations.push({ type: 'rail', description: JSON.stringify(result) });
                expect(result.mode, 'a one-sheet essay renders the margin rail, not the list').toBe('rail');
                expect(result.chips).toBeGreaterThan(0);
                expect(result.maxDrift).toBeLessThanOrEqual(MAX_DRIFT_PX);
                expect(result.overlaps).toBe(0);
                expect(result.offPage).toBe(0);
            });
        });
    }

    test('chips reveal their marks from the keyboard alone', async ({ page }) => {
        await seedMarkedEssay(page, 'light');
        await openReview(page);
        const chips = page.locator('[data-testid="proof-rail"] button[data-mark-ids]');
        expect(await chips.count(), 'the margin rail renders for a one-sheet essay').toBeGreaterThan(0);

        await chips.first().focus();
        await page.keyboard.press('ArrowDown');
        await expect(chips.nth(1)).toBeFocused();
        await page.keyboard.press('Home');
        await expect(chips.first()).toBeFocused();
        await page.keyboard.press('End');
        await expect(chips.last()).toBeFocused();

        await page.keyboard.press('Home');
        await page.keyboard.press('Enter');
        const popover = page.getByRole('dialog').first();
        await expect(popover).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(popover).toBeHidden();
        await expect(chips.first()).toBeFocused();
    });

    for (const theme of A11Y_THEMES) {
        test(`review surface has no serious axe violations in ${theme} mode`, async ({ page }) => {
            await seedMarkedEssay(page, theme);
            await openReview(page);
            const results = await runAxe(page);
            const inMarks = (target: unknown[]) =>
                target.some((t) => /proof|mark|commentable|document/i.test(String(t)));
            const offending = results.violations
                .filter((v) => GATED_IMPACTS.includes(v.impact ?? null))
                .flatMap((v) => v.nodes.filter((n) => inMarks(n.target)).map((n) => `${v.id}: ${n.target.join(' ')}`));
            expect(offending, offending.join('\n')).toEqual([]);
        });
    }
});
