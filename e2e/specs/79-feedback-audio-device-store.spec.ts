import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures/app.fixture';
import { buildClass, buildRubric, buildStudent, buildStudentRubric } from '../fixtures/data.factory';
import { readLocalStorage } from '../fixtures/storage.helpers';
import { GradeStudentPage } from '../pages/GradeStudentPage';

/**
 * Voice feedback waiting for upload lives in the `rm_files` IndexedDB database, not inline in the
 * grade: the entry keeps only a device key. Runs only on the `chromium-fake-media` project, whose
 * synthetic microphone gives MediaRecorder a stream to capture.
 */

type StoredEntry = { criterionId: string; audioDataUrl?: string; audioBlobKey?: string };
type StoredGrade = { id: string; studentId: string; entries: StoredEntry[] };

async function storedBlobSize(page: Page, key: string): Promise<number | null> {
    return page.evaluate(
        (k) =>
            new Promise<number | null>((resolve, reject) => {
                const open = indexedDB.open('rm_files');
                open.onerror = () => reject(open.error);
                open.onsuccess = () => {
                    const db = open.result;
                    if (!db.objectStoreNames.contains('blobs')) return resolve(null);
                    const get = db.transaction('blobs', 'readonly').objectStore('blobs').get(k);
                    get.onsuccess = () => {
                        // WebKit's private mode keeps the bytes as an ArrayBuffer instead of a Blob.
                        const record = get.result as { blob?: Blob; bytes?: ArrayBuffer } | undefined;
                        resolve(record?.blob?.size ?? record?.bytes?.byteLength ?? null);
                    };
                    get.onerror = () => reject(get.error);
                };
            }),
        key
    );
}

async function storedEntry(page: Page, studentId: string): Promise<StoredEntry | undefined> {
    const grades = await readLocalStorage<StoredGrade[]>(page, 'rm_student_rubrics');
    return grades?.find((g) => g.studentId === studentId)?.entries[0];
}

test.describe('Voice feedback on the device (offline mode)', () => {
    test('a recording is kept on the device, not in the grade, and plays after a reload', async ({
        appPage,
        seedStorage,
    }) => {
        const cls = buildClass({ id: 'fba-class' });
        const rubric = buildRubric({ id: 'fba-rubric' });
        const student = buildStudent(cls.id, { id: 'fba-student', name: 'Voice Student' });
        await seedStorage({ rm_classes: [cls], rm_rubrics: [rubric], rm_students: [student] });

        const page = new GradeStudentPage(appPage);
        await page.goto(rubric.id, student.id);
        await page.selectLevel(0, 'Good');
        await appPage.getByRole('button', { name: 'Open Comment Bank' }).click();
        await appPage.getByRole('button', { name: 'Record', exact: true }).first().click();
        await expect(appPage.getByRole('button', { name: 'Stop', exact: true }).first()).toBeVisible();
        await appPage.waitForTimeout(1_500);
        // The stop button pulses while recording, so it never counts as stable for a normal click.
        await appPage.getByRole('button', { name: 'Stop', exact: true }).first().click({ force: true });
        await expect(appPage.locator('audio').first()).toHaveAttribute('src', /^blob:/, { timeout: 10_000 });

        await page.save();
        await page.waitForSaved();

        await expect.poll(async () => (await storedEntry(appPage, student.id))?.audioBlobKey).toMatch(/^fba_/);
        const entry = (await storedEntry(appPage, student.id))!;
        expect(entry.audioDataUrl).toBeUndefined();
        expect(await storedBlobSize(appPage, entry.audioBlobKey!)).toBeGreaterThan(0);

        await appPage.reload();
        await page.goto(rubric.id, student.id);
        await appPage.getByRole('button', { name: 'Open Comment Bank' }).click();
        await expect(appPage.locator('audio').first()).toHaveAttribute('src', /^blob:/, { timeout: 10_000 });
    });

    test('a grade cached with inline audio moves the recording to the device store', async ({
        appPage,
        seedStorage,
    }) => {
        const cls = buildClass({ id: 'fba-class-2' });
        const rubric = buildRubric({ id: 'fba-rubric-2' });
        const student = buildStudent(cls.id, { id: 'fba-student-2' });
        const grade = buildStudentRubric(rubric, student, { updatedAt: '2026-01-01T00:00:00.000Z' });
        const bytes = Buffer.alloc(2048, 3);
        grade.entries[0].audioDataUrl = `data:audio/webm;base64,${bytes.toString('base64')}`;
        await seedStorage({
            rm_classes: [cls],
            rm_rubrics: [rubric],
            rm_students: [student],
            rm_student_rubrics: [grade],
        });
        await appPage.reload();

        await expect
            .poll(async () => (await storedEntry(appPage, student.id))?.audioBlobKey, { timeout: 10_000 })
            .toBe(`fba_${grade.id}.${rubric.criteria[0].id}.2026-01-01T00:00:00.000Z`);
        const entry = (await storedEntry(appPage, student.id))!;
        expect(entry.audioDataUrl).toBeUndefined();
        expect(await storedBlobSize(appPage, entry.audioBlobKey!)).toBe(bytes.length);
    });
});
