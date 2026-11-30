/**
 * Print regression for the slip sheets (#533): in both the 2- and the 4-column A4 layout every
 * student keeps a painted QR code that stays inside its own column, for both sheets that print
 * from the shared `SlipSheet` in local mode (test-assignment slips and essay slips).
 *
 * The clipping came from that shared grid. `repeat(n, 1fr)` tracks floor at their content's
 * min-content width, and `qrcode` writes the canvas' 192px render size as an inline style, so a
 * slip with long text widened its track and pushed the last column — and its QR — off the right
 * edge of the page. The grid now uses `minmax(0, 1fr)` tracks, the canvas is forced to
 * `--slip-qr-size` (96px at 2 columns, 72px at 4), and slip text wraps.
 *
 * The password slip sheet shares the same grid, QR sizing and print stylesheet, but generating
 * those slips calls the Supabase `set-student-password` edge function, so it cannot be opened in
 * local mode; `SlipSheet.test.tsx` covers its sheet behaviour.
 */
import { test, expect, type Page } from '../fixtures/app.fixture';
import { buildClass, buildRubric, buildStudent } from '../fixtures/data.factory';

/** A4 at 96dpi, the width the print stylesheet is laid out for. */
const A4_WIDTH_PX = 794;
const COLUMN_COUNTS = [2, 4] as const;
const QR_PX = { 2: 96, 4: 72 } as const;
const CLASS_ID = 'slip-print-class';
const CLASS_NAME = 'Class 4A';
const TEST_ID = 'slip-print-test';
const RUBRIC_ID = 'slip-print-rubric';
const RUBRIC_NAME = 'Slip print rubric';
const ESSAY_TITLE = 'Should school uniforms be mandatory?';

/** Twelve slips is six rows at 2 columns and three at 4, so a slip sits in every column. */
const STUDENTS = [
    'Alexandra Petronella van der Meer-Willemsen',
    'Bartholomeus Johannes de Groot',
    'Catharina Elisabeth Vermeulen',
    'Diederik Frederik van Leeuwen',
    'Eleonora Wilhelmina Bakker',
    'Florentijn Sebastiaan Hoekstra',
    'Gwendolyn Theodora Visser',
    'Hendrikus Marinus van den Berg',
    'Isabella Margaretha Jansen',
    'Jeronimus Cornelis de Wit',
    'Katarzyna Aleksandra Nowak',
    'Lodewijk Ferdinand Mulder',
];

type SlipMetrics = {
    index: number;
    darkPixels: number;
    qrWidth: number;
    qrHeight: number;
    qrLeft: number;
    qrRight: number;
    columnLeft: number;
    columnRight: number;
    columnTop: number;
    gridLeft: number;
    gridRight: number;
};

type SheetMetrics = {
    slips: SlipMetrics[];
    pageOverflow: number;
};

function measureSlips(page: Page): Promise<SheetMetrics> {
    return page.evaluate(() => {
        const grid = document.querySelector<HTMLElement>('.slip-sheet-grid');
        if (!grid) throw new Error('the slip grid is not rendered');
        const gridRect = grid.getBoundingClientRect();
        const slips = Array.from(grid.querySelectorAll<HTMLElement>('.slip-item')).map((item, index) => {
            const canvas = item.querySelector<HTMLCanvasElement>('canvas.slip-qr');
            const context = canvas?.getContext('2d');
            let darkPixels = 0;
            if (canvas && context && canvas.width > 0) {
                const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
                for (let i = 0; i < data.length; i += 4) {
                    // Alpha means "something was drawn"; the sum filters out the white background
                    // qrcode paints, so a blank canvas cannot pass for a rendered code.
                    if (data[i + 3] > 0 && data[i] + data[i + 1] + data[i + 2] < 200) darkPixels += 1;
                }
            }
            const qr = canvas?.getBoundingClientRect();
            const column = item.getBoundingClientRect();
            return {
                index,
                darkPixels,
                qrWidth: qr?.width ?? 0,
                qrHeight: qr?.height ?? 0,
                qrLeft: qr?.left ?? 0,
                qrRight: qr?.right ?? 0,
                columnLeft: column.left,
                columnRight: column.right,
                columnTop: Math.round(column.top),
                gridLeft: gridRect.left,
                gridRight: gridRect.right,
            };
        });
        const doc = document.documentElement;
        return { slips, pageOverflow: doc.scrollWidth - doc.clientWidth };
    });
}

/** Measure the open sheet in both column layouts, in print media at A4 width. */
async function expectColumnSafePrints(page: Page, columns: 2 | 4): Promise<void> {
    // The layout controls live in the on-screen bar, which print hides — switch columns first,
    // then emulate paper.
    await page.emulateMedia({ media: 'screen' });
    await page.setViewportSize({ width: A4_WIDTH_PX, height: 1123 });
    const columnsButton = page.getByRole('button', { name: `${columns} columns` });
    await columnsButton.click();
    await expect(columnsButton).toHaveClass(/btn-primary/);
    await page.emulateMedia({ media: 'print' });

    // qrcode paints asynchronously; wait until all twelve canvases carry ink.
    await expect
        .poll(async () => (await measureSlips(page)).slips.filter((slip) => slip.darkPixels > 0).length, {
            timeout: 15_000,
            message: `${columns}-column sheet: QRs not painted`,
        })
        .toBe(STUDENTS.length);

    const { slips, pageOverflow } = await measureSlips(page);
    expect(slips, `${columns} columns: one slip per student`).toHaveLength(STUDENTS.length);

    // The print stylesheet hides the on-screen controls, so what is measured is the sheet.
    expect(await page.locator('.slip-sheet-controls').isVisible()).toBe(false);

    // The chosen column count actually reached the print grid.
    const firstRow = slips.filter((slip) => slip.columnTop === slips[0].columnTop).length;
    expect(firstRow, `${columns} columns: slips per row`).toBe(columns);

    for (const slip of slips) {
        const where = `${columns} columns, slip ${slip.index + 1}`;
        expect(slip.darkPixels, `${where}: QR not painted`).toBeGreaterThan(0);
        // Inside its own column, not merely somewhere on the sheet.
        expect(slip.qrLeft, `${where}: QR starts left of its column`).toBeGreaterThanOrEqual(slip.columnLeft - 0.5);
        expect(slip.qrRight, `${where}: QR crosses its column's right edge`).toBeLessThanOrEqual(
            slip.columnRight + 0.5
        );
        // And the rightmost column still ends inside the A4 page.
        expect(slip.columnRight, `${where}: column runs off the page`).toBeLessThanOrEqual(A4_WIDTH_PX + 0.5);
        expect(slip.qrRight, `${where}: QR runs off the page`).toBeLessThanOrEqual(A4_WIDTH_PX + 0.5);
        expect(slip.gridRight, `${where}: grid runs off the page`).toBeLessThanOrEqual(A4_WIDTH_PX + 0.5);
        // The code is drawn at 2x its printed size and scaled down by CSS; losing that override
        // makes a 192px canvas spill out of the slip.
        expect(slip.qrWidth, `${where}: QR width`).toBeCloseTo(QR_PX[columns], 0);
        expect(slip.qrHeight, `${where}: QR height`).toBeCloseTo(QR_PX[columns], 0);
    }
    // Before the fix the overflowing grid made the printed page scroll sideways.
    expect(pageOverflow, `${columns} columns: page overflows horizontally`).toBeLessThanOrEqual(1);
}

type Seed = (data: Record<string, unknown>) => Promise<void>;

async function seedClass(seedStorage: Seed, testIds: string[] = []): Promise<void> {
    await seedStorage({
        rm_classes: [buildClass({ id: CLASS_ID, name: CLASS_NAME, testIds })],
        rm_students: STUDENTS.map((name, index) =>
            buildStudent(CLASS_ID, {
                id: `slip-print-student-${index}`,
                name,
                email: `student-${index}@example.com`,
                studentNumber: `SL${index + 1}`,
            })
        ),
        rm_rubrics: [buildRubric({ id: RUBRIC_ID, name: RUBRIC_NAME })],
    });
}

async function expectOpenSheet(page: Page): Promise<void> {
    const sheet = page.getByRole('dialog', { name: /Class slips/ });
    await expect(sheet.locator('.slip-item')).toHaveCount(STUDENTS.length);
    await expect(sheet.locator('.slip-sheet-grid canvas.slip-qr')).toHaveCount(STUDENTS.length);
}

async function openTestSlips(page: Page): Promise<void> {
    await page.goto('/#/tests');
    await page.reload();
    await page.waitForSelector('.main-area');
    // The card's actions live behind its overflow menu.
    await page.getByRole('button', { name: 'More actions' }).click();
    await page.getByRole('menuitem', { name: 'Assign to students' }).click();
    await page.locator('#ta-class').selectOption({ label: CLASS_NAME });
    await page.getByRole('button', { name: 'Print QR slips' }).click();
    await expectOpenSheet(page);
}

async function openEssaySlips(page: Page): Promise<void> {
    await page.goto('/#/essays/new');
    await page.reload();
    await page.waitForSelector('.main-area');
    await page.locator('#eb-title').fill(ESSAY_TITLE);
    await page.locator('select[aria-label="Rubric"]').selectOption({ label: RUBRIC_NAME });
    await page.getByRole('button', { name: 'Assign to students' }).first().click();
    const picker = page.getByRole('dialog', { name: 'Pick a class' });
    await picker.getByRole('button', { name: CLASS_NAME }).click();
    await page.getByRole('button', { name: /^Print class slips/ }).click();
    await expectOpenSheet(page);
}

test.describe('Slip sheet print layout', () => {
    test('test-assignment slips keep every QR inside its column at A4 width', async ({ appPage, seedStorage }) => {
        await seedClass(seedStorage, [TEST_ID]);
        await seedStorage({
            rm_tests: [
                {
                    id: TEST_ID,
                    name: 'Unit 3 Reading Test',
                    description: 'Reading comprehension',
                    questions: [
                        {
                            id: 'slip-print-question-1',
                            prompt: 'What is the main idea of the passage?',
                            type: 'multiple-choice',
                            points: 2,
                            options: [
                                { id: 'slip-print-option-1', text: 'The importance of sleep', isCorrect: true },
                                { id: 'slip-print-option-2', text: 'The history of tea', isCorrect: false },
                            ],
                        },
                    ],
                    requireSEB: false,
                    shuffleQuestions: false,
                    gradeScaleId: 'letter-10',
                    createdAt: '2026-01-01T00:00:00.000Z',
                },
            ],
        });

        await openTestSlips(appPage);
        for (const columns of COLUMN_COUNTS) await expectColumnSafePrints(appPage, columns);
    });

    test('essay slips keep every QR inside its column at A4 width', async ({ appPage, seedStorage }) => {
        await seedClass(seedStorage);

        await openEssaySlips(appPage);
        for (const columns of COLUMN_COUNTS) await expectColumnSafePrints(appPage, columns);
    });
});
