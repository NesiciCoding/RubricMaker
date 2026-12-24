import { useTranslation } from 'react-i18next';
import { useFeedbackAudioSrc } from '../../hooks/useFeedbackAudioSrc';

/**
 * Renders the voice-feedback `<audio>` player + remove button for a ScoreEntry, resolving
 * the inline base64 audio, a recording kept on this device or a storage-bucket path (signed URL).
 */
export function FeedbackAudioPlayer({
    audioDataUrl,
    audioStoragePath,
    audioBlobKey,
    onRemove,
}: {
    audioDataUrl?: string;
    audioStoragePath?: string;
    audioBlobKey?: string;
    onRemove: () => void;
}) {
    const { t } = useTranslation();
    const src = useFeedbackAudioSrc(audioDataUrl, audioStoragePath, audioBlobKey);
    // Show the controls whenever audio exists, even if the signed URL is still resolving or
    // failed (offline) — otherwise storage-backed audio can't be removed. The <audio> element
    // itself only renders once a playable src is available.
    if (!audioDataUrl && !audioStoragePath && !audioBlobKey) return null;
    return (
        <>
            {src && <audio controls src={src} style={{ height: 28, flex: 1 }} />}
            <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={onRemove}
                aria-label={t('gradeStudent.audio_remove')}
                title={t('gradeStudent.audio_remove')}
            >
                ✕
            </button>
        </>
    );
}
