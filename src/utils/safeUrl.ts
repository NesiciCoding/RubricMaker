const ALLOWED_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

export function safeHref(raw: string | undefined | null): string | undefined {
    const value = raw?.trim();
    if (!value) return undefined;
    try {
        return ALLOWED_PROTOCOLS.has(new URL(value).protocol) ? value : undefined;
    } catch {
        return undefined;
    }
}

const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;
const MAILTO_ADDRESS = /^mailto:[^\s@?/]+@[^\s@?/.]+(?:\.[^\s@?/.]+)+(?:\?|$)/i;
const BARE_HOST = /^(?:localhost|[^\s/:?#]+\.[^\s/:?#]+)(?::\d+)?(?:[/?#]|$)/i;

/**
 * Normalises a link a teacher typed: `www.bbc.com/news` and `//bbc.com` gain `https://`, so the
 * stored value is absolute and doesn't resolve against the app's own origin.
 */
export function normalizeLinkUrl(raw: string | undefined | null): string | undefined {
    const value = raw?.trim();
    if (!value) return undefined;
    let candidate = value;
    if (value.startsWith('//')) candidate = `https:${value}`;
    else if (!HAS_SCHEME.test(value) && !/^mailto:/i.test(value) && BARE_HOST.test(value)) {
        candidate = `https://${value}`;
    }
    const href = safeHref(candidate);
    if (!href) return undefined;
    if (href.toLowerCase().startsWith('mailto:')) return MAILTO_ADDRESS.test(href) ? href : undefined;
    // `https:example.com` parses to an external host but a browser resolves the raw string against
    // the app's own origin, so only the `//` form is accepted.
    if (!HAS_SCHEME.test(href)) return undefined;
    const { hostname } = new URL(href);
    return hostname === 'localhost' || hostname.includes('.') ? href : undefined;
}

// Recorded feedback travels inside share links as a base64 data URL. It is decoded into a Blob rather than
// handed to an element's src, so nothing from a hand-edited link reaches the DOM as a URL.
const AUDIO_DATA_URL = /^data:(audio\/[a-z0-9.+-]+)(?:;[a-z0-9=.+-]+)*;base64,([a-z0-9+/]*={0,2})$/i;
const AUDIO_TYPES = new Map(
    ['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/aac', 'audio/flac'].map(
        (type) => [type, type]
    )
);

export function audioDataUrlToBlob(raw: string | undefined | null): Blob | undefined {
    const match = raw ? AUDIO_DATA_URL.exec(raw) : null;
    if (!match) return undefined;
    let binary: string;
    try {
        binary = atob(match[2]);
    } catch {
        return undefined;
    }
    // An unlisted audio type plays from an untyped Blob: the browser sniffs the format.
    return new Blob([Uint8Array.from(binary, (c) => c.charCodeAt(0))], {
        type: AUDIO_TYPES.get(match[1].toLowerCase()) ?? '',
    });
}
