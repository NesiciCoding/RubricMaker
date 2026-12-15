import { describe, expect, it } from 'vitest';
import { normalizeLinkUrl, safeHref, audioDataUrlToBlob } from './safeUrl';

describe('safeHref', () => {
    it('keeps http, https and mailto links', () => {
        expect(safeHref('https://example.com/a?b=1')).toBe('https://example.com/a?b=1');
        expect(safeHref(' http://example.com ')).toBe('http://example.com');
        expect(safeHref('mailto:a@example.com')).toBe('mailto:a@example.com');
    });

    it.each([
        'javascript:alert(1)',
        'JaVaScRiPt:alert(1)',
        'data:text/html,x',
        'vbscript:x',
        'not a url',
        '//example.com',
    ])('drops %s', (value) => {
        expect(safeHref(value)).toBeUndefined();
    });

    it('treats empty input as no link', () => {
        expect(safeHref('')).toBeUndefined();
        expect(safeHref(undefined)).toBeUndefined();
    });
});

describe('normalizeLinkUrl', () => {
    it.each([
        ['www.bbc.com/news', 'https://www.bbc.com/news'],
        ['bbc.co.uk', 'https://bbc.co.uk'],
        ['  example.com:8080/a?b=1 ', 'https://example.com:8080/a?b=1'],
        ['//example.com/x', 'https://example.com/x'],
        ['http://example.com', 'http://example.com'],
        ['HTTPS://Example.com/A', 'HTTPS://Example.com/A'],
        ['mailto:a@example.com', 'mailto:a@example.com'],
        ['mailto:a@example.com?subject=Hi', 'mailto:a@example.com?subject=Hi'],
        ['localhost:5173/x', 'https://localhost:5173/x'],
    ])('normalises %s', (input, expected) => {
        expect(normalizeLinkUrl(input)).toBe(expected);
    });

    it.each([
        'javascript:alert(1)',
        'not a url',
        'news',
        'https://intranet',
        'ftp://example.com',
        'data:text/html,x',
        'mailto:hello',
        'mailto:a@localhost',
        'https:example.com/x',
        'http:/example.com',
    ])('rejects %s', (value) => {
        expect(normalizeLinkUrl(value)).toBeUndefined();
    });

    it('treats empty input as no link', () => {
        expect(normalizeLinkUrl('  ')).toBeUndefined();
        expect(normalizeLinkUrl(null)).toBeUndefined();
    });
});

describe('audioDataUrlToBlob', () => {
    it('decodes a recorded audio data URL into a typed Blob', () => {
        const webm = audioDataUrlToBlob('data:audio/webm;codecs=opus;base64,GkXfo0==');
        expect(webm?.type).toBe('audio/webm');
        expect(webm?.size).toBe(4);
        expect(audioDataUrlToBlob('data:audio/MP4;base64,AAAA')?.type).toBe('audio/mp4');
    });

    it('leaves an unlisted audio type for the browser to sniff', () => {
        const blob = audioDataUrlToBlob('data:audio/x-custom;base64,AAAA');
        expect(blob?.type).toBe('');
        expect(blob?.size).toBe(3);
    });

    it('rejects other schemes, non-audio data URLs and payloads that are not base64', () => {
        expect(audioDataUrlToBlob('javascript:alert(1)')).toBeUndefined();
        expect(audioDataUrlToBlob('data:text/html;base64,PHNjcmlwdD4=')).toBeUndefined();
        expect(audioDataUrlToBlob('https://evil.example/a.mp3')).toBeUndefined();
        expect(audioDataUrlToBlob('data:audio/wav,%3Cscript%3E')).toBeUndefined();
        expect(audioDataUrlToBlob('data:audio/wav;base64,AA"onerror=x')).toBeUndefined();
        expect(audioDataUrlToBlob('data:audio/wav;base64,A')).toBeUndefined();
        expect(audioDataUrlToBlob(undefined)).toBeUndefined();
        expect(audioDataUrlToBlob('')).toBeUndefined();
    });
});
