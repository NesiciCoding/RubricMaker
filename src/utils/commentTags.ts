/**
 * Tag chips are typed by hand, so they arrive in whatever shape the teacher used. Show the
 * readable form ('connected_speech' → 'Connected speech') without touching the stored value,
 * and leave already-formatted tags such as 'EFL' or 'B1' alone.
 */
export function humaniseTag(tag: string): string {
    const spaced = tag.replace(/[_-]+/g, ' ').trim();
    // Single all-lowercase words ('reading') read as typos next to Title Case chips;
    // anything with capitals or digits ('EFL', 'B1', 'Positive') is left byte-identical.
    if (spaced === tag) {
        if (/^[a-z]+$/.test(tag)) return tag.charAt(0).toUpperCase() + tag.slice(1);
        return tag;
    }
    return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/**
 * Display label for a raw tag. When two raw tags collide on the same humanised
 * label (e.g. `positive` and `Positive` both render as `Positive`), disambiguate
 * by appending the raw value so each filter option stays distinguishable.
 * Without a collision the humanised label is used unchanged (display-only).
 */
export function displayTag(tag: string, allTags: string[] = []): string {
    const label = humaniseTag(tag);
    if (allTags.length === 0) return label;
    const collides = allTags.some((other) => other !== tag && humaniseTag(other) === label);
    return collides ? `${label} (${tag})` : label;
}
