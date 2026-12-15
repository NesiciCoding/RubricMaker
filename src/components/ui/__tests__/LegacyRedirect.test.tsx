import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { LegacyRedirect } from '../LegacyRedirect';
import { comparePath } from '../../../utils/rubricPaths';

function Where() {
    const { pathname, search, hash } = useLocation();
    return <output>{`${pathname}${search}${hash}`}</output>;
}

function renderAt(url: string) {
    const router = createMemoryRouter(
        [
            {
                path: '/grade-comparative/:classId/:rubricId',
                element: (
                    <LegacyRedirect
                        to={(p) => comparePath(p.rubricId ?? '', p.classId === 'all' ? undefined : p.classId)}
                    />
                ),
            },
            { path: '/rubrics/:rubricId/compare/:classId?', element: <Where /> },
        ],
        { initialEntries: [url] }
    );
    render(<RouterProvider router={router} />);
    return router;
}

describe('LegacyRedirect', () => {
    it('forwards an old URL to the new path and keeps its query string and hash', () => {
        const router = renderAt('/grade-comparative/c1/r1?start=s2#top');
        expect(screen.getByRole('status')).toHaveTextContent('/rubrics/r1/compare/c1?start=s2#top');
        expect(router.state.historyAction).toBe('REPLACE');
    });

    it('maps the old "all" pseudo-class to the class picker', () => {
        renderAt('/grade-comparative/all/r1');
        expect(screen.getByRole('status')).toHaveTextContent(/^\/rubrics\/r1\/compare$/);
    });
});
