/**
 * Structural equality for JSON-shaped data (what a Supabase `data` column round-trips): key order
 * is ignored and an `undefined` property counts as absent, because JSON drops it on the way up.
 */
export function deepEqual(a: unknown, b: unknown): boolean {
    if (Object.is(a, b)) return true;
    if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
    if (Array.isArray(a) !== Array.isArray(b)) return false;
    if (Array.isArray(a) && Array.isArray(b)) {
        if (a.length !== b.length) return false;
        for (let i = 0; i < a.length; i++) if (!deepEqual(a[i], b[i])) return false;
        return true;
    }
    const left = a as Record<string, unknown>;
    const right = b as Record<string, unknown>;
    let leftKeys = 0;
    for (const key in left) {
        if (left[key] === undefined) continue;
        leftKeys++;
        if (!deepEqual(left[key], right[key])) return false;
    }
    let rightKeys = 0;
    for (const key in right) if (right[key] !== undefined) rightKeys++;
    return leftKeys === rightKeys;
}
