import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

/**
 * A page's active tab, kept in `?tab=` (or `param`, for tabs inside a tab) so a tab can be linked to
 * and survives a refresh (#1512).
 * `allowed` lists the tabs this user may see, so a link to a role-gated tab falls back to `fallback`
 * like any unknown value. Switching replaces the history entry: Back leaves the page rather than
 * stepping through every tab that was clicked.
 */
export function useTabParam<T extends string>(
    allowed: readonly T[],
    fallback: T,
    param = 'tab'
): [T, (tab: T) => void] {
    const [searchParams, setSearchParams] = useSearchParams();
    const requested = searchParams.get(param);
    const tab = allowed.find((t) => t === requested) ?? fallback;

    const setTab = useCallback(
        (next: T) =>
            setSearchParams(
                (prev) => {
                    const params = new URLSearchParams(prev);
                    if (next === fallback) params.delete(param);
                    else params.set(param, next);
                    return params;
                },
                { replace: true }
            ),
        [setSearchParams, fallback, param]
    );

    return [tab, setTab];
}
