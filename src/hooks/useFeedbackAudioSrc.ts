import { useEffect, useState } from 'react';
import { storageSync } from '../services/database';
import { getFeedbackAudioBlob } from '../services/feedbackAudioStore';

/**
 * Resolves a ScoreEntry's voice feedback to a playable `<audio src>`:
 * - a freshly-recorded / not-yet-uploaded / legacy base64 `audioDataUrl` is used as-is;
 * - a recording kept on this device (`audioBlobKey`) is played from an object URL;
 * - otherwise an `audioStoragePath` is resolved to a (session-cached) signed URL.
 * Returns undefined while resolving or when there is no audio.
 */
export function useFeedbackAudioSrc(
    audioDataUrl?: string,
    audioStoragePath?: string,
    audioBlobKey?: string
): string | undefined {
    const [src, setSrc] = useState<string | undefined>(audioDataUrl);

    useEffect(() => {
        if (audioDataUrl) {
            setSrc(audioDataUrl);
            return;
        }
        if (!audioBlobKey && !audioStoragePath) {
            setSrc(undefined);
            return;
        }
        let alive = true;
        let objectUrl: string | undefined;
        setSrc(undefined);
        void (async () => {
            const blob = audioBlobKey ? await getFeedbackAudioBlob(audioBlobKey) : null;
            if (!alive) return;
            if (blob) {
                objectUrl = URL.createObjectURL(blob);
                setSrc(objectUrl);
                return;
            }
            if (!audioStoragePath) return;
            const url = await storageSync.feedbackAudioSync.resolveUrl(audioStoragePath);
            if (alive) setSrc(url || undefined);
        })();
        return () => {
            alive = false;
            if (objectUrl) URL.revokeObjectURL(objectUrl);
        };
    }, [audioDataUrl, audioStoragePath, audioBlobKey]);

    return src;
}
