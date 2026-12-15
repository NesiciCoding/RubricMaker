import { fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import PageTabs from '../PageTabs';

type Tab = 'one' | 'two';
const TABS = [
    { value: 'one' as const, label: 'One' },
    { value: 'two' as const, label: 'Two' },
];

function Where() {
    const { pathname, search } = useLocation();
    return <output>{`${pathname}${search}`}</output>;
}

function renderAt(url: string, element: (active: Tab) => React.ReactNode) {
    const router = createMemoryRouter(
        [
            {
                path: '/a',
                element: (
                    <>
                        {element('one')}
                        <Where />
                    </>
                ),
            },
            {
                path: '/b',
                element: (
                    <>
                        {element('two')}
                        <Where />
                    </>
                ),
            },
        ],
        { initialEntries: [url] }
    );
    render(<RouterProvider router={router} />);
    return router;
}

describe('PageTabs', () => {
    it('keeps the tab in ?tab= and leaves the other parameters alone', () => {
        const router = renderAt('/a?class=c1', () => (
            <PageTabs<Tab> tabs={TABS} active="one" fallback="one" ariaLabel="Tabs" />
        ));
        fireEvent.click(screen.getByRole('button', { name: 'Two' }));
        expect(screen.getByRole('status')).toHaveTextContent('/a?class=c1&tab=two');
        expect(router.state.historyAction).toBe('REPLACE');
    });

    it('goes to the tab’s own path when the tabs are routes', () => {
        renderAt('/a', (active) => (
            <PageTabs<Tab>
                tabs={TABS}
                active={active}
                fallback="one"
                ariaLabel="Tabs"
                paths={{ one: '/a', two: '/b' }}
            />
        ));
        expect(screen.getByRole('group', { name: 'Tabs' })).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Two' }));
        expect(screen.getByRole('status')).toHaveTextContent(/^\/b$/);
        expect(screen.getByRole('button', { name: 'Two' })).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByRole('button', { name: 'Two' })).toHaveFocus();
    });

    it('does nothing when the active tab is clicked', () => {
        renderAt('/a', () => <PageTabs<Tab> tabs={TABS} active="one" fallback="one" ariaLabel="Tabs" />);
        fireEvent.click(screen.getByRole('button', { name: 'One' }));
        expect(screen.getByRole('status')).toHaveTextContent(/^\/a$/);
    });
});
