import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router-dom';
import { describe, it, expect } from 'vitest';
import { useTabParam } from './useTabParam';

const TABS = ['general', 'teaching', 'admin'] as const;

function setup(initial: string, allowed: readonly (typeof TABS)[number][] = TABS, param?: string) {
    let location = { pathname: '', search: '' };
    let router: ReturnType<typeof createMemoryRouter> | undefined;
    const routerFor = (children: ReactNode) =>
        (router ??= createMemoryRouter([{ path: '*', element: children }], { initialEntries: [initial] }));
    const result = renderHook(
        () => {
            const loc = useLocation();
            location = { pathname: loc.pathname, search: loc.search };
            return useTabParam(allowed, 'general', param);
        },
        { wrapper: ({ children }) => <RouterProvider router={routerFor(children)} /> }
    );
    return { ...result, location: () => location };
}

describe('useTabParam', () => {
    it('reads the tab from ?tab= and falls back for a missing, unknown or disallowed tab', () => {
        expect(setup('/settings?tab=teaching').result.current[0]).toBe('teaching');
        expect(setup('/settings').result.current[0]).toBe('general');
        expect(setup('/settings?tab=bogus').result.current[0]).toBe('general');
        expect(setup('/settings?tab=admin', ['general', 'teaching']).result.current[0]).toBe('general');
    });

    it('writes the tab to the URL, keeps other params and drops it for the default tab', () => {
        const { result, location } = setup('/settings?keep=1');
        act(() => result.current[1]('teaching'));
        expect(result.current[0]).toBe('teaching');
        expect(location().search).toBe('?keep=1&tab=teaching');
        act(() => result.current[1]('general'));
        expect(location().search).toBe('?keep=1');
    });

    it('uses another parameter for tabs inside a tab', () => {
        const { result, location } = setup('/students/s1?tab=profile&view=admin', TABS, 'view');
        expect(result.current[0]).toBe('admin');
        act(() => result.current[1]('teaching'));
        expect(location().search).toBe('?tab=profile&view=teaching');
    });
});
