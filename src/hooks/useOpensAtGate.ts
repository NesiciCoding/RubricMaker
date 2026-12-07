import { useEffect, useState } from 'react';
import { isAssignmentNotYetOpen } from '../utils/assignmentWindow';

// setTimeout overflows past ~24.8 days and fires at once; longer waits are taken in steps.
const MAX_TIMEOUT_MS = 2 ** 31 - 1;
const WAKE_SLACK_MS = 250;

/**
 * Whether an assignment with this start time is still locked. Re-renders the caller when the
 * start time passes, so a student who opened the link early sees the page unlock on its own.
 */
export function useOpensAtGate(opensAt: string | null | undefined): boolean {
    const [tick, setTick] = useState(0);
    const locked = isAssignmentNotYetOpen(opensAt);

    useEffect(() => {
        if (!locked || !opensAt) return;
        const wait = Math.min(new Date(opensAt).getTime() - Date.now() + WAKE_SLACK_MS, MAX_TIMEOUT_MS);
        const timer = setTimeout(() => setTick((n) => n + 1), Math.max(wait, 0));
        return () => clearTimeout(timer);
    }, [locked, opensAt, tick]);

    return locked;
}
