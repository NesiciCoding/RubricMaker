import React, { Suspense } from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import StudentWorkspacePage from '../StudentWorkspacePage';
import StudentTabRedirect from '../../components/Students/StudentTabRedirect';

vi.mock('../StudentProfilePage', () => ({ default: () => <div>profile tab</div> }));
vi.mock('../StudentCefrOverviewPage', () => ({ default: () => <div>cefr tab</div> }));
vi.mock('../StudentLearningPathPage', () => ({ default: () => <div>path tab</div> }));
vi.mock('../StudentGrammarOverviewPage', () => ({ default: () => <div>grammar tab</div> }));

function renderAt(entry: string) {
    const router = createMemoryRouter(
        [
            { path: '/students/:id', element: <StudentWorkspacePage /> },
            { path: '/students/:id/cefr-overview', element: <StudentTabRedirect tab="cefr" /> },
            { path: '/students/:id/learning-path', element: <StudentTabRedirect tab="path" /> },
            { path: '/students/:id/grammar-overview', element: <StudentTabRedirect tab="grammar" /> },
        ],
        { initialEntries: [entry] }
    );
    render(
        <Suspense fallback={<div>loading</div>}>
            <RouterProvider router={router} />
        </Suspense>
    );
    return router;
}

describe('StudentWorkspacePage', () => {
    it('shows the profile tab by default and for an unknown ?tab=', async () => {
        renderAt('/students/s1');
        expect(await screen.findByText('profile tab')).toBeInTheDocument();
    });

    it('treats an unknown ?tab= as the profile tab', async () => {
        renderAt('/students/s1?tab=nonsense');
        expect(await screen.findByText('profile tab')).toBeInTheDocument();
    });

    it.each([
        ['cefr', 'cefr tab'],
        ['path', 'path tab'],
        ['grammar', 'grammar tab'],
    ])('shows the %s tab', async (tab, text) => {
        renderAt(`/students/s1?tab=${tab}`);
        expect(await screen.findByText(text)).toBeInTheDocument();
    });

    it.each([
        ['/students/s1/cefr-overview', 'cefr tab', '?tab=cefr'],
        ['/students/s1/learning-path', 'path tab', '?tab=path'],
        ['/students/s1/grammar-overview', 'grammar tab', '?tab=grammar'],
    ])('redirects the old URL %s to its tab', async (url, text, search) => {
        const router = renderAt(url);
        expect(await screen.findByText(text)).toBeInTheDocument();
        expect(router.state.location.pathname).toBe('/students/s1');
        expect(router.state.location.search).toBe(search);
    });
});
