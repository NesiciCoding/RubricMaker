import { fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { useGoBack } from './useGoBack';

function Screen() {
    const goBack = useGoBack();
    return <button onClick={goBack}>back</button>;
}

function Where() {
    const { pathname, search } = useLocation();
    return <output>{`${pathname}${search}`}</output>;
}

function renderAt(entries: string[]) {
    const router = createMemoryRouter(
        [
            { path: '/screen', element: <Screen /> },
            { path: '*', element: <Where /> },
        ],
        { initialEntries: entries, initialIndex: entries.length - 1 }
    );
    render(<RouterProvider router={router} />);
}

describe('useGoBack', () => {
    it('returns to the page named by ?from=', () => {
        renderAt(['/elsewhere', `/screen?from=${encodeURIComponent('/students/s1?tab=cefr')}`]);
        fireEvent.click(screen.getByText('back'));
        expect(screen.getByRole('status')).toHaveTextContent('/students/s1?tab=cefr');
    });

    it('steps back in history without ?from=', () => {
        renderAt(['/previous', '/screen']);
        fireEvent.click(screen.getByText('back'));
        expect(screen.getByRole('status')).toHaveTextContent('/previous');
    });

    it('ignores a ?from= that leaves the app', () => {
        renderAt(['/previous', `/screen?from=${encodeURIComponent('//evil.example')}`]);
        fireEvent.click(screen.getByText('back'));
        expect(screen.getByRole('status')).toHaveTextContent('/previous');
    });
});
