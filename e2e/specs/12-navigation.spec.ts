import { test, expect } from '../fixtures/app.fixture';
import { buildClass, buildRubric, buildStudent, buildStudentRubric } from '../fixtures/data.factory';

// Two-tier nav: each sub-item only renders once its domain's rail icon is active.
// `rail` is omitted for items in the Overview domain, which is active by default at `/`.
const navItems = [
    { tour: '/', label: 'Dashboard', url: '/', rail: null },
    { tour: '/rubrics', label: 'Rubrics', url: '/rubrics', rail: 'rail:assessments' },
    { tour: '/students', label: 'Students', url: '/students', rail: 'rail:students' },
    { tour: '/export', label: 'Export', url: '/export', rail: 'rail:insights' },
    { tour: '/statistics', label: 'Statistics', url: '/statistics', rail: 'rail:insights' },
    { tour: '/comments', label: 'Comments', url: '/comments', rail: 'rail:library' },
    { tour: '/settings', label: 'Settings', url: '/settings', rail: null }, // footer link, not domain-gated
];

test.describe('Sidebar navigation', () => {
    test.beforeEach(async ({ appPage }) => {
        await appPage.goto('/#/');
    });

    for (const { tour, url, rail } of navItems) {
        test(`[data-tour="${tour}"] navigates to ${url}`, async ({ appPage, isMobile }) => {
            if (isMobile) {
                // Sidebar is an off-canvas drawer on mobile — open it via the hamburger first.
                await appPage.locator('.topbar-menu-btn').click();
                await expect(appPage.locator('.sidebar')).toHaveClass(/mobile-open/);
            }
            if (rail) {
                await appPage.click(`[data-tour="${rail}"]`);
                if (isMobile) {
                    // Switching domains navigates, which auto-closes the mobile drawer — reopen
                    // it before clicking the now-revealed sub-item.
                    await appPage.locator('.topbar-menu-btn').click();
                    await expect(appPage.locator('.sidebar')).toHaveClass(/mobile-open/);
                }
            }
            await appPage.click(`[data-tour="${tour}"]`);
            await expect(appPage).toHaveURL(new RegExp(url.replace('/', '\\/') + '($|\\?|#)'), {
                timeout: 10_000,
            });
            await expect(appPage.locator('.main-area')).toBeVisible();
        });
    }

    test('rail highlights the active domain when switching sections', async ({ appPage, isMobile }) => {
        if (isMobile) {
            await appPage.locator('.topbar-menu-btn').click();
            await expect(appPage.locator('.sidebar')).toHaveClass(/mobile-open/);
        }
        await appPage.click('[data-tour="rail:students"]');
        await expect(appPage.locator('[data-tour="rail:students"]')).toHaveClass(/active/);
        await expect(appPage.locator('[data-tour="/students"]')).toBeVisible();
    });

    test('unknown route shows 404 page', async ({ appPage }) => {
        await appPage.goto('/#/this-route-does-not-exist-xyz');
        await appPage.reload();
        await appPage.waitForSelector('.main-area', { timeout: 10_000 });
        await expect(appPage.getByRole('heading', { name: /404/i })).toBeVisible({ timeout: 10_000 });
    });
});

test.describe('Mobile navigation', () => {
    test('mobile menu button is visible on small viewport', async ({ appPage }) => {
        await appPage.setViewportSize({ width: 390, height: 844 });
        await appPage.goto('/#/');
        const mobileMenuBtn = appPage.locator(
            'button[aria-label*="menu" i], .mobile-menu-btn, button:has-text("Menu")'
        );
        await expect(mobileMenuBtn.first()).toBeVisible({ timeout: 5_000 });
    });
});

test.describe('Grading returns to where it was opened (#1510)', () => {
    test('Back on the grading screen returns to the student profile', async ({ appPage, seedStorage }) => {
        const cls = buildClass({ name: 'Return Class' });
        const rubric = buildRubric({ id: 'rubric-return', name: 'Return Rubric' });
        const student = buildStudent(cls.id, { id: 'student-return', name: 'Return Student' });
        await seedStorage({
            rm_classes: [cls],
            rm_rubrics: [rubric],
            rm_students: [student],
            rm_student_rubrics: [buildStudentRubric(rubric, student)],
        });

        await appPage.goto('/#/students/student-return');
        await appPage.reload();
        await appPage.getByRole('button', { name: 'Edit Grade' }).first().click();
        await expect(appPage).toHaveURL(/#\/rubrics\/rubric-return\/grade\/student-return\?from=/, {
            timeout: 10_000,
        });

        await appPage.getByRole('button', { name: 'Back', exact: true }).click();
        await expect(appPage).toHaveURL(/#\/students\/student-return$/, { timeout: 10_000 });
    });
});

test.describe('To grade (#1507)', () => {
    test('lists a handed-in test and returns to the list from its marking screen', async ({
        appPage,
        seedStorage,
        isMobile,
    }) => {
        const cls = buildClass({ name: 'Marking Class' });
        const student = buildStudent(cls.id, { id: 'student-mark', name: 'Marking Student' });
        const now = new Date().toISOString();
        await seedStorage({
            rm_classes: [cls],
            rm_students: [student],
            rm_tests: [
                {
                    id: 'test-mark',
                    name: 'Marking Quiz',
                    questions: [{ id: 'q-open', prompt: 'Explain.', type: 'short-answer', points: 3 }],
                    requireSEB: false,
                    shuffleQuestions: false,
                    createdAt: now,
                },
            ],
            rm_student_tests: [
                {
                    id: 'attempt-mark',
                    testId: 'test-mark',
                    studentId: student.id,
                    answers: [{ questionId: 'q-open', response: 'Because.' }],
                    status: 'submitted',
                    startedAt: now,
                    submittedAt: now,
                },
            ],
        });

        await appPage.goto('/#/');
        await appPage.reload();
        const openDrawer = async () => {
            await appPage.locator('.topbar-menu-btn').click();
            await expect(appPage.locator('.sidebar')).toHaveClass(/mobile-open/);
        };
        if (isMobile) await openDrawer();
        await appPage.click('[data-tour="rail:assessments"]');
        // Switching domains navigates, which closes the mobile drawer.
        if (isMobile) await openDrawer();
        await appPage.getByRole('link', { name: 'To grade' }).click();
        await expect(appPage).toHaveURL(/#\/to-grade$/);
        await expect(appPage.getByRole('heading', { name: /Marking Quiz/ })).toBeVisible();

        await appPage.getByRole('link', { name: /Marking Student/ }).click();
        await expect(appPage).toHaveURL(/#\/tests\/test-mark\/results\/attempt-mark\?from=/, { timeout: 10_000 });
        await appPage.getByRole('button', { name: 'Back', exact: true }).click();
        await expect(appPage).toHaveURL(/#\/to-grade$/, { timeout: 10_000 });
    });
});
