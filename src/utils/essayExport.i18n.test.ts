import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('file-saver', () => ({ saveAs: vi.fn() }));

import { saveAs } from 'file-saver';
import i18n from 'i18next';
import { initTestI18n } from '../test-utils/initI18n';
import nl from '../locales/nl.json';
import type { EssayAssignment, EssaySubmission, Student } from '../types';
import { exportEssayMarkdown } from './essayExport';

const assignment = { title: 'Prompt' } as EssayAssignment;
const student = { id: 's1', name: 'Alice', classId: 'c1' } as Student;
const submittedAt = new Date(2026, 2, 5, 12, 0, 0).toISOString();
const submission = {
    id: 'sub1',
    submittedAt,
    wordCount: 3,
    contentHtml: '<p>Hi there</p>',
} as EssaySubmission;

async function markdownText(): Promise<string> {
    const [blob] = vi.mocked(saveAs).mock.calls.at(-1) as [Blob, string];
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsText(blob);
    });
}

describe('essay export header localization', () => {
    beforeAll(async () => {
        await initTestI18n();
        if (!i18n.hasResourceBundle('nl', 'translation')) {
            i18n.addResourceBundle('nl', 'translation', nl);
        }
    });

    afterAll(async () => {
        await i18n.changeLanguage('en');
    });

    it('uses the app-language date and translated word count in Markdown exports', async () => {
        await i18n.changeLanguage('en');
        await exportEssayMarkdown(assignment, student, submission);
        const english = await markdownText();
        expect(english).toContain(`Alice · ${new Date(submittedAt).toLocaleDateString('en')} · 3 words`);

        await i18n.changeLanguage('nl');
        await exportEssayMarkdown(assignment, student, submission);
        const dutch = await markdownText();
        expect(dutch).toContain(`Alice · ${new Date(submittedAt).toLocaleDateString('nl')} · 3 woorden`);
        expect(dutch).not.toContain('3 words');
    });
});
