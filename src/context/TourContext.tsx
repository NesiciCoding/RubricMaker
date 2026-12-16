import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';

interface TourContextValue {
    hasPageTour: boolean;
    startPageTour: () => void;
    registerPageTour: (start: () => void, tourId?: string) => () => void;
    requestTour: (tourId: string) => void;
    pendingTourId: string | null;
    clearTourRequest: () => void;
}

const TourContext = createContext<TourContextValue>({
    hasPageTour: false,
    startPageTour: () => {},
    registerPageTour: () => () => {},
    requestTour: () => {},
    pendingTourId: null,
    clearTourRequest: () => {},
});

const TOUR_REQUEST_TTL_MS = 15000;

export function TourProvider({ children }: { children: ReactNode }) {
    const [starter, setStarter] = useState<(() => void) | null>(null);
    const [pendingTourId, setPendingTourId] = useState<string | null>(null);
    const requestTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    const registerPageTour = useCallback((start: () => void, _tourId?: string) => {
        setStarter(() => start);
        return () => setStarter((current) => (current === start ? null : current));
    }, []);

    const clearTourRequest = useCallback(() => {
        if (requestTimer.current) clearTimeout(requestTimer.current);
        requestTimer.current = null;
        setPendingTourId(null);
    }, []);

    const requestTour = useCallback((tourId: string) => {
        if (requestTimer.current) clearTimeout(requestTimer.current);
        setPendingTourId(tourId);
        requestTimer.current = setTimeout(
            () => setPendingTourId((current) => (current === tourId ? null : current)),
            TOUR_REQUEST_TTL_MS
        );
    }, []);

    const value = useMemo<TourContextValue>(
        () => ({
            hasPageTour: starter !== null,
            startPageTour: () => starter?.(),
            registerPageTour,
            requestTour,
            pendingTourId,
            clearTourRequest,
        }),
        [starter, registerPageTour, requestTour, pendingTourId, clearTourRequest]
    );

    return <TourContext.Provider value={value}>{children}</TourContext.Provider>;
}

export function usePageTourRegistry() {
    return useContext(TourContext);
}
