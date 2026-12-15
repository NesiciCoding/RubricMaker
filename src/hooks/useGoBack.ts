import { useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { FROM_QUEUE_PARAM, returnPathFromParam } from '../utils/gradingQueue';

/** Back to the page named by `?from=` when the link carried one, else one step back in history. */
export function useGoBack(): () => void {
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const target = returnPathFromParam(searchParams.get(FROM_QUEUE_PARAM));
    return useCallback(() => {
        if (target) navigate(target);
        else navigate(-1);
    }, [navigate, target]);
}
