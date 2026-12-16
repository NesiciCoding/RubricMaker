import { test, expect } from '../fixtures/app.fixture';
import { buildClass, buildStudent } from '../fixtures/data.factory';
import type { StudentTest, Test, TestQuestion } from '../../src/types';

const questions: TestQuestion[] = [0, 1, 2, 3].map(
    (i) => ({ id: `q${i}`, prompt: `Question ${i + 1}`, type: 'short-answer', points: 5 }) as TestQuestion
);

const quiz: Test = {
    id: 'stats-quiz',
    name: 'Past tenses quiz',
    questions,
    requireSEB: false,
    shuffleQuestions: false,
    createdAt: '2026-03-01T00:00:00Z',
};

const practice: Test = { ...quiz, id: 'stats-practice', name: 'Practice set', mode: 'practice' };

test.describe('Statistics — By Test view', () => {
    test.beforeEach(async ({ appPage, seedStorage }) => {
        const clsA = buildClass({ id: 'cls-a', name: 'Class A' });
        const clsB = buildClass({ id: 'cls-b', name: 'Class B' });
        const studentsA = ['Anna', 'Bas', 'Celia'].map((n) => buildStudent(clsA.id, { name: n }));
        const studentsB = ['Eva', 'Frank', 'Gina'].map((n) => buildStudent(clsB.id, { name: n }));
        // Class A scores 5/4/3/2 per question per student; Class B 2/1/0/0 — Gina is absent.
        const result = (studentId: string, points: number[], extra: Partial<StudentTest> = {}): StudentTest => ({
            id: `res-${studentId}`,
            testId: quiz.id,
            studentId,
            answers: points.map((pointsEarned, i) => ({ questionId: `q${i}`, response: 'x', pointsEarned })),
            status: 'graded',
            startedAt: '2026-03-02T09:00:00Z',
            gradedAt: '2026-03-03T09:00:00Z',
            ...extra,
        });
        const results = [
            ...studentsA.map((s) => result(s.id, [5, 4, 3, 2])),
            result(studentsB[0].id, [2, 1, 0, 0]),
            result(studentsB[1].id, [2, 1, 0, 0]),
            result(studentsB[2].id, [], { absent: true }),
        ];
        await seedStorage({
            rm_classes: [clsA, clsB],
            rm_students: [...studentsA, ...studentsB],
            rm_tests: [quiz, practice],
            rm_student_tests: results,
        });
        await appPage.reload();
        await appPage.waitForSelector('.main-area', { timeout: 15_000 });
    });

    test('shows the results of one test across classes', async ({ appPage }) => {
        await appPage.goto('/#/statistics');
        await appPage.getByRole('button', { name: 'By Test' }).click();

        const picker = appPage.getByLabel('Test', { exact: true });
        await expect(picker).toHaveValue(quiz.id);
        // Practice tests are not graded, so they are not offered.
        await expect(picker.locator('option')).toHaveText([quiz.name]);

        await expect(appPage.getByText('Students with a result')).toBeVisible();
        await expect(appPage.getByText('5 / 6')).toBeVisible();
        await expect(appPage.getByText('Marked absent (left out of the statistics)')).toBeVisible();
        await expect(appPage.getByRole('heading', { name: 'Per-Question Average (%)' })).toBeVisible();
        await expect(appPage.getByRole('heading', { name: 'Class Comparison' })).toBeVisible();
        await expect(appPage.getByRole('heading', { name: 'Test quality' })).toBeVisible();

        await appPage.getByRole('button', { name: 'Anna' }).click();
        await expect(appPage.getByRole('link', { name: 'Open result' })).toBeVisible();

        const download = appPage.waitForEvent('download');
        await appPage.getByRole('button', { name: 'Download CSV' }).click();
        expect((await download).suggestedFilename()).toContain('Past_tenses_quiz');
    });

    test('narrows to one class and opens from a ?test= link', async ({ appPage }) => {
        await appPage.goto(`/#/statistics?test=${quiz.id}&class=cls-b`);
        await expect(appPage.getByRole('button', { name: 'By Test' })).toHaveClass(/btn-primary/);
        await expect(appPage.getByText('2 / 3')).toBeVisible();
        // A single class has nothing to be compared with.
        await expect(appPage.getByRole('heading', { name: 'Class Comparison' })).toHaveCount(0);
        await expect(appPage.getByRole('button', { name: 'Anna' })).toHaveCount(0);
        await expect(appPage.getByRole('button', { name: 'Eva' })).toBeVisible();
    });
});
