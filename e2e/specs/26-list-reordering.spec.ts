/**
 * Item 26 — Manual list reordering (Phase 8.4 of the roadmap).
 *
 * Drag-to-reorder via @hello-pangea/dnd, applied identically to the Rubrics,
 * Tests, and Essays lists (and the Activity Dashboard, covered in spec 25's
 * fixtures indirectly via shared displayOrder logic — see
 * src/utils/displayOrder.ts). Order is stored on the entity itself
 * (`displayOrder`) and persists across reloads.
 */
import { test, expect } from '../fixtures/app.fixture';
import { buildRubric } from '../fixtures/data.factory';
import { RubricListPage } from '../pages/RubricListPage';
import { TestListPage } from '../pages/TestListPage';
import { EssayListPage } from '../pages/EssayListPage';
import type { Test as RmTest, EssayAssignment } from '../../src/types';

test.describe('Manual list reordering', () => {
    test('dragging a rubric card to the end reorders the list and persists after reload', async ({
        appPage,
        seedStorage,
    }) => {
        const rubrics = [
            buildRubric({ id: 'reorder-r1', name: 'Reorder Rubric A', createdAt: '2024-01-01T00:00:00.000Z' }),
            buildRubric({ id: 'reorder-r2', name: 'Reorder Rubric B', createdAt: '2024-01-02T00:00:00.000Z' }),
            buildRubric({ id: 'reorder-r3', name: 'Reorder Rubric C', createdAt: '2024-01-03T00:00:00.000Z' }),
        ];
        await seedStorage({ rm_rubrics: rubrics });

        const page = new RubricListPage(appPage);
        await page.goto();

        await expect(await page.cardTitles()).toEqual(['Reorder Rubric A', 'Reorder Rubric B', 'Reorder Rubric C']);

        await page.dragReorder(page.dragHandle('Reorder Rubric A'), page.dragHandle('Reorder Rubric C'));

        await expect(async () => {
            expect(await page.cardTitles()).toEqual(['Reorder Rubric B', 'Reorder Rubric C', 'Reorder Rubric A']);
        }).toPass({ timeout: 5_000 });

        await page.goto();
        await expect(await page.cardTitles()).toEqual(['Reorder Rubric B', 'Reorder Rubric C', 'Reorder Rubric A']);
    });

    test('dragging a rubric card onto a folder tile files it', async ({ appPage, seedStorage }) => {
        await seedStorage({
            rm_rubrics: [buildRubric({ id: 'file-r1', name: 'File Me' })],
            rm_folders: [{ id: 'folder-r1', name: 'Term 1', kind: 'rubric', displayOrder: 0 }],
        });

        const page = new RubricListPage(appPage);
        await page.goto();

        const tile = appPage.locator('.card').filter({ hasText: 'Term 1' }).first();
        await expect(tile).toContainText('0 items');

        await page.dragReorder(page.dragHandle('File Me'), tile);

        await expect(tile).toContainText('1 item');
        const stored = await appPage.evaluate(
            () => JSON.parse(localStorage.getItem('rm_rubrics') ?? '[]') as Array<{ id: string; folderId?: string }>
        );
        expect(stored.find((r) => r.id === 'file-r1')?.folderId).toBe('folder-r1');
    });

    test('dragging a test card onto a folder tile files it', async ({ appPage, seedStorage }) => {
        const tests: RmTest[] = [
            {
                id: 'file-t1',
                name: 'File Me Too',
                questions: [],
                requireSEB: false,
                shuffleQuestions: false,
                createdAt: '2024-01-01T00:00:00.000Z',
            },
        ];
        await seedStorage({
            rm_tests: tests,
            rm_folders: [{ id: 'folder-t1', name: 'Mock week', kind: 'test', displayOrder: 0 }],
        });

        const page = new TestListPage(appPage);
        await page.goto();

        const tile = appPage.locator('.card').filter({ hasText: 'Mock week' }).first();
        await page.dragReorder(page.dragHandle('File Me Too'), tile);

        await expect(tile).toContainText('1 item');
        const stored = await appPage.evaluate(
            () => JSON.parse(localStorage.getItem('rm_tests') ?? '[]') as Array<{ id: string; folderId?: string }>
        );
        expect(stored.find((t) => t.id === 'file-t1')?.folderId).toBe('folder-t1');
    });

    test('dragging a test card reorders the Tests list', async ({ appPage, seedStorage }) => {
        const tests: RmTest[] = [
            {
                id: 'reorder-t1',
                name: 'Reorder Test A',
                questions: [],
                requireSEB: false,
                shuffleQuestions: false,
                createdAt: '2024-01-01T00:00:00.000Z',
            },
            {
                id: 'reorder-t2',
                name: 'Reorder Test B',
                questions: [],
                requireSEB: false,
                shuffleQuestions: false,
                createdAt: '2024-01-02T00:00:00.000Z',
            },
        ];
        await seedStorage({ rm_tests: tests });

        const page = new TestListPage(appPage);
        await page.goto();

        await expect(await page.cardTitles()).toEqual(['Reorder Test A', 'Reorder Test B']);

        await page.dragReorder(page.dragHandle('Reorder Test A'), page.dragHandle('Reorder Test B'));

        await expect(async () => {
            expect(await page.cardTitles()).toEqual(['Reorder Test B', 'Reorder Test A']);
        }).toPass({ timeout: 5_000 });
    });

    test('dragging an essay card reorders the Essays list', async ({ appPage, seedStorage }) => {
        const essayAssignments: EssayAssignment[] = [
            {
                rubricId: 'rubric-x',
                studentId: 'student-x1',
                teacherKey: 'reorder-essay-1',
                title: 'Reorder Essay A',
                readOnlyAfterSubmit: false,
                createdAt: '2024-01-01T00:00:00.000Z',
            },
            {
                rubricId: 'rubric-x',
                studentId: 'student-x2',
                teacherKey: 'reorder-essay-2',
                title: 'Reorder Essay B',
                readOnlyAfterSubmit: false,
                createdAt: '2024-01-02T00:00:00.000Z',
            },
        ];
        await seedStorage({ rm_essay_assignments: essayAssignments });

        const page = new EssayListPage(appPage);
        await page.goto();

        await expect(await page.cardTitles()).toEqual(['Reorder Essay A', 'Reorder Essay B']);

        await page.dragReorder(page.dragHandle('Reorder Essay A'), page.dragHandle('Reorder Essay B'));

        await expect(async () => {
            expect(await page.cardTitles()).toEqual(['Reorder Essay B', 'Reorder Essay A']);
        }).toPass({ timeout: 5_000 });
    });

    test('dragging a row in the rubric list view reorders it, inside a folder too', async ({
        appPage,
        seedStorage,
    }) => {
        await seedStorage({
            rm_rubrics: [
                buildRubric({ id: 'row-r1', name: 'Row A', displayOrder: 0, folderId: 'row-f1' }),
                buildRubric({ id: 'row-r2', name: 'Row Outside', displayOrder: 1 }),
                buildRubric({ id: 'row-r3', name: 'Row B', displayOrder: 2, folderId: 'row-f1' }),
            ],
            rm_folders: [{ id: 'row-f1', name: 'Rows', kind: 'rubric', displayOrder: 0 }],
        });
        const page = new RubricListPage(appPage);
        await page.goto();
        await appPage.getByRole('button', { name: 'List', exact: true }).click();
        await appPage.getByRole('button', { name: 'Rows', exact: true }).click();

        const rowNames = () => appPage.locator('table.data-table tbody tr td:first-child').allInnerTexts();
        await expect.poll(rowNames).toEqual(['Row A', 'Row B']);
        const row = (name: string) => appPage.locator('table.data-table tbody tr').filter({ hasText: name });
        await page.dragReorder(row('Row A').getByLabel(/drag to reorder/i), row('Row B'));

        await expect.poll(rowNames).toEqual(['Row B', 'Row A']);
        const stored = await appPage.evaluate(
            () => JSON.parse(localStorage.getItem('rm_rubrics') ?? '[]') as Array<{ id: string; displayOrder: number }>
        );
        const order = Object.fromEntries(stored.map((r) => [r.id, r.displayOrder]));
        // The rubric outside the folder keeps its slot between the two.
        expect(order).toEqual({ 'row-r3': 0, 'row-r2': 1, 'row-r1': 2 });
    });

    test('dragging a filed rubric onto the "All" crumb takes it out of the folder', async ({
        appPage,
        seedStorage,
    }) => {
        await seedStorage({
            rm_rubrics: [buildRubric({ id: 'out-r1', name: 'Take Me Out', folderId: 'out-f1' })],
            rm_folders: [{ id: 'out-f1', name: 'Inbox', kind: 'rubric', displayOrder: 0 }],
        });
        const page = new RubricListPage(appPage);
        await page.goto();
        await appPage.getByRole('button', { name: 'Inbox', exact: true }).click();

        const crumbs = appPage.getByRole('navigation', { name: /folder path/i });
        await page.dragReorder(page.dragHandle('Take Me Out'), crumbs.getByRole('button', { name: 'All' }));

        await expect(appPage.getByText('Take Me Out', { exact: true })).toHaveCount(0);
        const stored = await appPage.evaluate(
            () => JSON.parse(localStorage.getItem('rm_rubrics') ?? '[]') as Array<{ id: string; folderId?: string }>
        );
        expect(stored.find((r) => r.id === 'out-r1')?.folderId).toBeUndefined();
    });
});
