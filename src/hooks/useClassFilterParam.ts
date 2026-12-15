import { useCallback, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useSettings } from '../context/AppContext';
import type { Class } from '../types';

/**
 * A page's class filter, kept in `?class=` so the tabs of one page share it and a link keeps it (#1468).
 * Without a choice it follows the Topbar's active class; changing that class later drops the page's own
 * choice so the page follows the Topbar again.
 */
export function useClassFilterParam(classes: readonly Pick<Class, 'id'>[]): [string, (classId: string) => void] {
    const { settings } = useSettings();
    const [searchParams, setSearchParams] = useSearchParams();
    const activeClassId = settings.activeClassId;
    const fallback = activeClassId && classes.some((c) => c.id === activeClassId) ? activeClassId : 'all';
    const requested = searchParams.get('class');
    const selected =
        requested && (requested === 'all' || classes.some((c) => c.id === requested)) ? requested : fallback;

    const lastActive = useRef(activeClassId);
    useEffect(() => {
        if (lastActive.current === activeClassId) return;
        lastActive.current = activeClassId;
        setSearchParams(
            (prev) => {
                const params = new URLSearchParams(prev);
                params.delete('class');
                return params;
            },
            { replace: true }
        );
    }, [activeClassId, setSearchParams]);

    const setSelected = useCallback(
        (classId: string) =>
            setSearchParams(
                (prev) => {
                    const params = new URLSearchParams(prev);
                    if (classId === fallback) params.delete('class');
                    else params.set('class', classId);
                    return params;
                },
                { replace: true }
            ),
        [setSearchParams, fallback]
    );

    return [selected, setSelected];
}
