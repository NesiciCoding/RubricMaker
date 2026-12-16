import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import StudentMarkedEssaysPage from '../StudentMarkedEssaysPage';
import { hashSnippet } from '../../utils/proofRail';
import type { StudentMarkedDocument } from '../../types';

const fetchMyMarkedDocuments = vi.fn<() => Promise<StudentMarkedDocument[]>>();
let dbDown = false;
vi.mock('../../services/database/lazyDb', () => ({
    loadDb: () =>
        dbDown ? Promise.reject(new Error('down')) : Promise.resolve({ storageSync: { fetchMyMarkedDocuments } }),
}));

const doc: StudentMarkedDocument = {
    attachmentId: 'att',
    studentId: 's1',
    name: 'Holiday essay',
    correctedHtml: '<p>I recieve the letter.</p>',
    marks: [
        {
            id: 'm1',
            attachmentId: 'att',
            symbolId: 'sp',
            anchor: { from: 3, to: 10 },
            snippetHash: hashSnippet('recieve'),
            payload: { text: 'receive' },
            status: 'noted',
        },
    ],
};

function renderPage() {
    return render(
        <MemoryRouter initialEntries={['/portal/s1/marks']}>
            <Routes>
                <Route path="/portal/:studentId/marks" element={<StudentMarkedEssaysPage />} />
            </Routes>
        </MemoryRouter>
    );
}

describe('StudentMarkedEssaysPage', () => {
    beforeEach(() => {
        fetchMyMarkedDocuments.mockReset();
        dbDown = false;
    });

    it('shows the marked essay with its legend and the instruction list', async () => {
        fetchMyMarkedDocuments.mockResolvedValue([doc, { ...doc, attachmentId: 'other', studentId: 'sibling' }]);
        renderPage();
        expect(await screen.findByRole('heading', { name: 'Holiday essay' })).toBeTruthy();
        expect(screen.getAllByRole('article')).toHaveLength(1);
        expect(document.querySelector('u.proof-cue-replace')?.textContent).toBe('recieve');
        expect(screen.getByText(/recieve → receive/)).toBeTruthy();
        expect(screen.getByRole('heading', { name: /studentMarks\.legend_title|symbols mean/i })).toBeTruthy();
    });

    it('offers no way to change a mark', async () => {
        fetchMyMarkedDocuments.mockResolvedValue([doc]);
        renderPage();
        const article = await screen.findByRole('article');
        expect(article.querySelectorAll('button, input, textarea, select')).toHaveLength(0);
        expect(screen.getAllByRole('button')).toHaveLength(1);
    });

    it('goes back to the grades and feedback tab of the portal', async () => {
        fetchMyMarkedDocuments.mockResolvedValue([doc]);
        renderPage();
        await screen.findByRole('article');
        expect(screen.getByRole('link', { name: /studentMarks\.back|back/i }).getAttribute('href')).toBe(
            '/portal/s1?tab=feedback'
        );
    });

    it('says so when nothing is marked yet', async () => {
        fetchMyMarkedDocuments.mockResolvedValue([]);
        renderPage();
        expect(await screen.findByText(/studentMarks\.empty_title|No marked essays yet/)).toBeTruthy();
    });

    it('reports a load failure', async () => {
        dbDown = true;
        renderPage();
        expect((await screen.findByRole('alert')).textContent).toMatch(/studentMarks\.load_failed|could not be loaded/);
    });
});
