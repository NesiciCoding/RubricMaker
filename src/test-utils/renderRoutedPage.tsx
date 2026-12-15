import { useEffect, type ReactElement } from 'react';
import { render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider, useRouteError } from 'react-router-dom';

let routeError: { error: unknown } | null = null;

/**
 * Throws when a page rendered by `renderRoutedPage` has crashed since it was rendered. Without this a crashing
 * page is replaced by React Router's error screen, which audits and asserts as if it were the page. Call it from
 * an `afterEach` too, so a crash that happens after the first render (an effect, a lazy chunk) still fails.
 */
export function assertRoutedPageDidNotCrash() {
    if (!routeError) return;
    const { error } = routeError;
    routeError = null;
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`The page crashed and React Router rendered its error screen instead: ${detail}`, {
        cause: error,
    });
}

export function renderRoutedPage(element: ReactElement, route = '/', path = '/') {
    routeError = null;
    function RouteErrorTrap() {
        const error = useRouteError();
        useEffect(() => {
            routeError = { error };
        }, [error]);
        return null;
    }
    const router = createMemoryRouter([{ path, element, errorElement: <RouteErrorTrap /> }], {
        initialEntries: [route],
    });
    const result = render(<RouterProvider router={router} />);
    assertRoutedPageDidNotCrash();
    return result;
}
