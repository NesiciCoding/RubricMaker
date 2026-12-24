import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures/app.fixture';
import { readLocalStorage } from '../fixtures/storage.helpers';
import { buildClass, buildRubric, buildStudent } from '../fixtures/data.factory';

/**
 * Attachment bytes live in the `rm_files` IndexedDB database, not in localStorage: the attachment
 * record keeps metadata only. That is what lets offline (no database) mode take files well past
 * the old 2 MB localStorage limit, and keep them across reloads.
 */

type StoredAttachment = { id: string; name: string; dataUrl: string; size: number };

const THREE_MB = 3 * 1024 * 1024;

async function storedBlobSize(page: Page, attachmentId: string): Promise<number | null> {
    return page.evaluate(
        (key) =>
            new Promise<number | null>((resolve, reject) => {
                const open = indexedDB.open('rm_files');
                open.onerror = () => reject(open.error);
                open.onsuccess = () => {
                    const db = open.result;
                    if (!db.objectStoreNames.contains('blobs')) return resolve(null);
                    const get = db.transaction('blobs', 'readonly').objectStore('blobs').get(key);
                    get.onsuccess = () => {
                        // WebKit's private mode keeps the bytes as an ArrayBuffer instead of a Blob.
                        const record = get.result as { blob?: Blob; bytes?: ArrayBuffer } | undefined;
                        resolve(record?.blob?.size ?? record?.bytes?.byteLength ?? null);
                    };
                    get.onerror = () => reject(get.error);
                };
            }),
        `att_${attachmentId}`
    );
}

const SVG_RAN = 'rm_e2e_svg_script_ran';
// Script in an SVG document opened from a blob: URL would run on the app's origin and could read its storage.
const SCRIPTED_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><script>localStorage.setItem('${SVG_RAN}', '1')</script><rect width="10" height="10"/></svg>`;

async function openAttachmentsTab(page: Page) {
    await page.goto('/#/library?tab=attachments');
    await expect(page.getByText(/up to 50\.0 MB per file/i)).toBeVisible({ timeout: 15_000 });
}

test.describe('Attachments on the device (offline mode)', () => {
    test('a file over the old 2 MB limit is kept on the device, survives a reload and downloads intact', async ({
        appPage,
    }) => {
        await openAttachmentsTab(appPage);

        await appPage.locator('input[type="file"]').setInputFiles({
            name: 'big-scan.pdf',
            mimeType: 'application/pdf',
            buffer: Buffer.alloc(THREE_MB, 7),
        });
        await expect(appPage.getByText('big-scan.pdf')).toBeVisible({ timeout: 15_000 });

        await expect
            .poll(async () => (await readLocalStorage<StoredAttachment[]>(appPage, 'rm_attachments'))?.length ?? 0)
            .toBe(1);
        const [record] = (await readLocalStorage<StoredAttachment[]>(appPage, 'rm_attachments'))!;
        // Compared by length: a failure must not print the 4 MB data URL it would otherwise diff.
        expect(record.dataUrl.length, 'bytes left inline in localStorage').toBe(0);
        expect(await storedBlobSize(appPage, record.id)).toBe(THREE_MB);

        await appPage.reload();
        await openAttachmentsTab(appPage);
        await expect(appPage.getByText('big-scan.pdf')).toBeVisible();

        const downloadPromise = appPage.waitForEvent('download');
        await appPage.getByTitle('Download').first().click();
        const download = await downloadPromise;
        expect(download.suggestedFilename()).toBe('big-scan.pdf');
        const bytes = await (await download.createReadStream()).toArray();
        expect(Buffer.concat(bytes).length).toBe(THREE_MB);
    });

    test('an attachment saved inline by an older version moves to the device store on start', async ({
        appPage,
        seedStorage,
    }) => {
        await seedStorage({
            rm_attachments: [
                {
                    id: 'legacy-1',
                    name: 'old-notes.txt',
                    mimeType: 'text/plain',
                    dataUrl: `data:text/plain;base64,${Buffer.from('kept from before').toString('base64')}`,
                    size: 16,
                    addedAt: '2026-01-01T00:00:00.000Z',
                },
            ],
        });
        await appPage.reload();
        await openAttachmentsTab(appPage);
        await expect(appPage.getByText('old-notes.txt')).toBeVisible();

        await expect
            .poll(async () => (await readLocalStorage<StoredAttachment[]>(appPage, 'rm_attachments'))?.[0]?.dataUrl)
            .toBe('');
        expect(await storedBlobSize(appPage, 'legacy-1')).toBe(16);

        const downloadPromise = appPage.waitForEvent('download');
        await appPage.getByTitle('Download').first().click();
        const download = await downloadPromise;
        const bytes = await (await download.createReadStream()).toArray();
        expect(Buffer.concat(bytes).toString()).toBe('kept from before');
    });

    test('the grading view shows stored files through object URLs, not data URLs', async ({ appPage, seedStorage }) => {
        const cls = buildClass();
        const rubric = buildRubric({ id: 'rubric-files' });
        const student = buildStudent(cls.id, { id: 'student-files' });
        const inline = (mime: string, body: string) => `data:${mime};base64,${Buffer.from(body).toString('base64')}`;
        const file = { size: 32, addedAt: '2026-01-01T00:00:00.000Z', studentId: student.id };
        await seedStorage({
            rm_classes: [cls],
            rm_rubrics: [rubric],
            rm_students: [student],
            rm_attachments: [
                {
                    ...file,
                    id: 'pdf-1',
                    name: 'essay.pdf',
                    mimeType: 'application/pdf',
                    dataUrl: inline('application/pdf', '%PDF-1.4\n%%EOF'),
                },
                {
                    ...file,
                    id: 'html-1',
                    name: 'essay.html',
                    mimeType: 'text/html',
                    dataUrl: inline('text/html', '<p>Fietsen naar school</p>'),
                },
            ],
        });
        await appPage.reload();
        await expect
            .poll(async () =>
                (await readLocalStorage<StoredAttachment[]>(appPage, 'rm_attachments'))?.map((a) => a.dataUrl).join('')
            )
            .toBe('');

        await appPage.goto(`/#/rubrics/${rubric.id}/grade/${student.id}`);
        await appPage.getByRole('button', { name: 'More actions' }).click();
        await appPage.getByRole('menuitem', { name: /^attachments$/i }).click();

        await expect(appPage.locator('iframe[title="essay.pdf"]')).toHaveAttribute('src', /^blob:/);
        await expect(appPage.getByText('Fietsen naar school')).toBeVisible();
    });

    test('a scripted SVG never runs on the app origin, whatever type it was uploaded as', async ({ appPage }) => {
        await openAttachmentsTab(appPage);
        const ran = () => appPage.evaluate((key) => localStorage.getItem(key), SVG_RAN);
        const upload = async (name: string, mimeType: string) => {
            await appPage
                .locator('input[type="file"]')
                .setInputFiles({ name, mimeType, buffer: Buffer.from(SCRIPTED_SVG) });
            await expect(appPage.getByText(name)).toBeVisible({ timeout: 15_000 });
        };
        const preview = (name: string) =>
            appPage
                .getByRole('row', { name: new RegExp(name.replace('.', '\\.')) })
                .getByRole('button', { name: 'Preview' });

        // Declared as a PNG, with the stored bytes themselves claiming to be an SVG (as a doctored backup
        // could): the tab still gets an image document, which runs no script.
        await upload('chart.png', 'image/png');
        await appPage.evaluate(
            () =>
                new Promise<void>((resolve, reject) => {
                    const open = indexedDB.open('rm_files');
                    open.onerror = () => reject(open.error);
                    open.onsuccess = () => {
                        const store = open.result.transaction('blobs', 'readwrite').objectStore('blobs');
                        const all = store.getAll();
                        all.onsuccess = () => {
                            for (const record of all.result as { id: string; blob?: Blob }[]) {
                                if (!record.id.startsWith('att_') || !record.blob) continue;
                                store.put({ ...record, blob: new Blob([record.blob], { type: 'image/svg+xml' }) });
                            }
                            store.transaction.oncomplete = () => resolve();
                        };
                        all.onerror = () => reject(all.error);
                    };
                })
        );
        const [tab] = await Promise.all([appPage.waitForEvent('popup'), preview('chart.png').click()]);
        await tab.waitForURL(/^blob:/);
        await tab.waitForLoadState('load');
        expect(await tab.evaluate(() => document.contentType)).toBe('image/png');
        await appPage.waitForTimeout(500);
        expect(await ran()).toBeNull();
        await tab.close();

        // Declared as an SVG: saved as a file, never opened as a document.
        await upload('drawing.svg', 'image/svg+xml');
        const opened: unknown[] = [];
        appPage.on('popup', (p) => opened.push(p));
        const [download] = await Promise.all([appPage.waitForEvent('download'), preview('drawing.svg').click()]);
        expect(download.suggestedFilename()).toBe('drawing.svg');
        expect(opened).toHaveLength(0);
        expect(await ran()).toBeNull();

        // The check above can fail: the same bytes opened as an SVG document do run their script.
        const [control] = await Promise.all([
            appPage.waitForEvent('popup'),
            appPage.evaluate((svg) => {
                window.open(URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })), '_blank');
            }, SCRIPTED_SVG),
        ]);
        await control.waitForLoadState('load');
        await expect.poll(ran).toBe('1');
    });
});
