import { describe, it, expect, vi } from 'vitest';
import mammoth from 'mammoth';
import { convertDocxToHtml, extractText } from './textExtraction';

vi.mock('mammoth', () => {
    const mock = {
        convertToHtml: vi.fn().mockResolvedValue({ value: '<p>Hello <script>alert(1)</script>World</p>' }),
        extractRawText: vi.fn().mockResolvedValue({ value: 'raw docx text' }),
    };
    return { ...mock, default: mock };
});

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const bytesSeen = (fn: unknown) => {
    const [input] = (fn as { mock: { lastCall: [{ arrayBuffer: ArrayBuffer }] } }).mock.lastCall;
    return new TextDecoder().decode(input.arrayBuffer);
};

describe('convertDocxToHtml', () => {
    it('converts a docx dataUrl to Mammoth HTML, sanitized via DOMPurify', async () => {
        const dataUrl = `data:${DOCX};base64,aGVsbG8=`;
        const html = await convertDocxToHtml(dataUrl);
        expect(html).toContain('Hello');
        expect(html).toContain('World');
        expect(html).not.toContain('<script>');
        expect(bytesSeen(mammoth.convertToHtml)).toBe('hello');
    });

    it('reads a Blob directly, without a data URL', async () => {
        await convertDocxToHtml(new Blob(['from the device'], { type: DOCX }));
        expect(bytesSeen(mammoth.convertToHtml)).toBe('from the device');
    });
});

describe('extractText from a Blob', () => {
    it('prefers the Blob over the record and decodes text as UTF-8', async () => {
        const text = await extractText(
            { name: 'notes.txt', mimeType: 'text/plain', dataUrl: '' },
            undefined,
            new Blob(['crème brûlée'])
        );
        expect(text).toBe('crème brûlée');
    });

    it('reads the text of an HTML essay', async () => {
        const html = new Blob(['<p>Één   essay over\nfietsen</p>']);
        expect(await extractText({ name: 'essay.html', mimeType: 'text/html' }, undefined, html)).toBe(
            'Één essay over fietsen'
        );
    });

    it('hands a Word document to Mammoth as bytes', async () => {
        const text = await extractText({ name: 'essay.docx', mimeType: DOCX }, undefined, new Blob(['docx bytes']));
        expect(text).toBe('raw docx text');
        expect(bytesSeen(mammoth.extractRawText)).toBe('docx bytes');
    });
});
