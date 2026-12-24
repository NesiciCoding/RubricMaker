// Stored records and device wipes share one millisecond clock. A wipe's cutoff is at or after every record
// written before it and strictly before every record this tab writes after it, so a sweep of "written up to
// the cutoff" never keeps an old record from the same millisecond nor deletes a new one.
let floor = 0;

export function recordTimestamp(): string {
    return new Date(Math.max(Date.now(), floor)).toISOString();
}

export function takeWipeCutoff(): string {
    const cutoff = Math.max(Date.now(), floor);
    floor = cutoff + 1;
    return new Date(cutoff).toISOString();
}
