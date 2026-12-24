import type { Page } from '@playwright/test';
import JSZip from 'jszip';
import { test, expect } from '../fixtures/app.fixture';
import { readLocalStorage } from '../fixtures/storage.helpers';

/**
 * An uploaded export template's .docx lives in the `rm_files` IndexedDB database under `tpl_`; the
 * template record keeps only the styling parsed from it, which is all an export reads.
 */

type StoredTemplate = { id: string; name: string; dataUrl: string; size: number; headingFont?: string };

async function styleTemplateDocx(): Promise<Buffer> {
    const zip = new JSZip();
    zip.file(
        'word/styles.xml',
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:rPr><w:rFonts w:ascii="Georgia"/><w:sz w:val="36"/></w:rPr>
  </w:style>
</w:styles>`
    );
    return zip.generateAsync({ type: 'nodebuffer' });
}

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

test.describe('Export templates on the device (offline mode)', () => {
    test('an uploaded template keeps its .docx in IndexedDB and only its styling in localStorage', async ({
        appPage,
    }) => {
        const docx = await styleTemplateDocx();
        await appPage.goto('/#/settings?tab=teaching');
        await appPage.getByRole('button', { name: /upload template/i }).click();
        const dialog = appPage.getByRole('dialog');
        await dialog.getByRole('button', { name: /essay \/ report style/i }).click();
        await dialog.locator('input[type="file"]').setInputFiles({
            name: 'house-style.docx',
            mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            buffer: docx,
        });
        await dialog.getByRole('button', { name: /save template/i }).click();
        await expect(dialog).toBeHidden();

        await expect
            .poll(async () => (await readLocalStorage<StoredTemplate[]>(appPage, 'rm_export_templates'))?.length ?? 0)
            .toBe(1);
        const [record] = (await readLocalStorage<StoredTemplate[]>(appPage, 'rm_export_templates'))!;
        expect(record.headingFont).toBe('Georgia');
        expect(record.dataUrl.length, 'bytes left inline in localStorage').toBe(0);
        await expect.poll(() => storedBlobSize(appPage, `tpl_${record.id}`)).toBe(docx.length);

        await appPage.reload();
        await expect(appPage.getByText('house-style')).toBeVisible({ timeout: 15_000 });
    });
});
