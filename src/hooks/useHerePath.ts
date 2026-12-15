import { useLocation } from 'react-router-dom';

/** The current page as an in-app path with its query string, for links that should come back here. */
export function useHerePath(): string {
    const { pathname, search } = useLocation();
    return `${pathname}${search}`;
}
