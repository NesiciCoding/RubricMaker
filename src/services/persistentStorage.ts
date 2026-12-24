/**
 * Whether the browser has agreed to keep this site's data (localStorage and IndexedDB) when space
 * runs low, instead of clearing it like a cache. Without it the device copy of offline work can be
 * evicted; with it the browser may still clear it (Safari after seven days of use without a visit, unless the app is on the Home Screen), so a
 * backup or the cloud copy remains the only real protection.
 */
/** `unknown`: the browser threw instead of answering, so neither a yes nor a no can be shown. */
export type PersistState = 'persisted' | 'not-persisted' | 'unsupported' | 'unknown';

function storageManager(): StorageManager | undefined {
    return typeof navigator === 'undefined' ? undefined : navigator.storage;
}

export async function persistState(): Promise<PersistState> {
    const storage = storageManager();
    if (typeof storage?.persisted !== 'function') return 'unsupported';
    try {
        return (await storage.persisted()) ? 'persisted' : 'not-persisted';
    } catch {
        return 'unknown';
    }
}

/** Asks the browser to keep this site's data. Firefox shows a prompt; others decide on their own. */
export async function requestPersistentStorage(): Promise<PersistState> {
    const storage = storageManager();
    if (typeof storage?.persist !== 'function') return 'unsupported';
    try {
        if ((await storage.persisted?.()) === true) return 'persisted';
        return (await storage.persist()) ? 'persisted' : 'not-persisted';
    } catch {
        return 'unknown';
    }
}

let askedThisSession: Promise<PersistState> | null = null;

/**
 * Asks once per session, for the moments offline work starts to matter: choosing local mode, or the
 * first file or recording kept on the device. The Settings card asks again on request.
 */
export function askToKeepDeviceData(): Promise<PersistState> {
    askedThisSession ??= requestPersistentStorage();
    return askedThisSession;
}

export function resetPersistRequestForTests(): void {
    askedThisSession = null;
}
