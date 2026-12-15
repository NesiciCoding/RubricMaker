import { test, expect } from '../fixtures/app.fixture';
import { buildClass, buildRubric, buildStudent } from '../fixtures/data.factory';

test.describe('In-app docs', () => {
    test('the sidebar Docs link opens the section about the current page', async ({ appPage: page, seedStorage }) => {
        const cls = buildClass();
        const rubric = buildRubric();
        await seedStorage({ rm_classes: [cls], rm_rubrics: [rubric], rm_students: [buildStudent(cls.id)] });
        await page.goto(`/#/rubrics/${rubric.id}/grade`);
        await page.reload();
        await page.waitForSelector('[data-tour="rq-summary"]');

        const href = await page.locator('[data-tour="help"]').getAttribute('href');
        expect(href).toBe('#/docs?section=grading');

        await page.goto(`/${href}`);
        const sections = page.getByRole('navigation', { name: 'Documentation sections' });
        await expect(sections.getByRole('button', { name: 'Grading' })).toHaveAttribute('aria-current', 'true');
    });

    test('search covers the text of every section and steps through matches', async ({ appPage: page }) => {
        await page.goto('/#/docs');
        const search = page.getByRole('searchbox', { name: 'Search all documentation sections' });
        await search.fill('score sheet');

        const sections = page.getByRole('navigation', { name: 'Documentation sections' });
        await expect(sections.getByRole('button', { name: /^Grading, \d+ matches$/ })).toBeVisible();
        await expect(sections.getByRole('button', { name: /^Live writing/ })).toHaveCount(0);

        const grading = sections.getByRole('button', { name: /^Grading,/ });
        await grading.click();
        await expect(grading).toHaveAttribute('aria-current', 'true');
        const hint = page.locator('#docs-search-hint');
        await expect(hint).toHaveText(/^Match 1 of \d+ in this section$/);
        await search.press('Enter');
        await expect(hint).toHaveText(/^Match 2 of \d+ in this section$/);
        await search.press('Shift+Enter');
        await expect(hint).toHaveText(/^Match 1 of \d+ in this section$/);
    });
});
