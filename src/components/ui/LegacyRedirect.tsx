import { Navigate, useLocation, useParams, type Params } from 'react-router-dom';

/**
 * Sends an old URL to its new path, keeping the query string and hash so shared links still work.
 * When the new path carries its own query (`/progress?tab=grammar`), the old link's parameters are
 * added to it and the new path's win.
 */
export function LegacyRedirect({ to }: { to: (params: Readonly<Params<string>>) => string }) {
    const params = useParams();
    const { search, hash } = useLocation();
    const [path, targetQuery = ''] = to(params).split('?');
    const merged = new URLSearchParams(search);
    new URLSearchParams(targetQuery).forEach((value, key) => merged.set(key, value));
    const query = merged.toString();
    return <Navigate to={`${path}${query ? `?${query}` : ''}${hash}`} replace />;
}
