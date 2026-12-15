import { Navigate, useLocation, useParams, type Params } from 'react-router-dom';

/** Sends an old URL to its new path, keeping the query string and hash so shared links still work. */
export function LegacyRedirect({ to }: { to: (params: Readonly<Params<string>>) => string }) {
    const params = useParams();
    const { search, hash } = useLocation();
    return <Navigate to={`${to(params)}${search}${hash}`} replace />;
}
