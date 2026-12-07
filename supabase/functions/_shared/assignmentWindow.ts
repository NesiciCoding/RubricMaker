// The availability window of a test or essay assignment: `opens_at` (students may not open it
// before) and `expires_at` (they may not submit after). The edge functions and the student pages
// both read it from here, so the server refuses exactly what the browser shows as locked.

/** True while an assignment's start time lies in the future; no start time means open at once. */
export function isAssignmentNotYetOpen(opensAt: string | null | undefined, now: Date = new Date()): boolean {
    if (!opensAt) return false;
    const opens = new Date(opensAt).getTime();
    return Number.isFinite(opens) && now.getTime() < opens;
}

/** True when both ends are set and the assignment would close before (or as) it opens. */
export function isAssignmentWindowInvalid(
    opensAt: string | null | undefined,
    expiresAt: string | null | undefined
): boolean {
    if (!opensAt || !expiresAt) return false;
    const opens = new Date(opensAt).getTime();
    const expires = new Date(expiresAt).getTime();
    return Number.isFinite(opens) && Number.isFinite(expires) && expires <= opens;
}
