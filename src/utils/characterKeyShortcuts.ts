import type { AppSettings } from '../types';

type KeyEventLike = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey'>;

/**
 * A shortcut fired by a single printable key with no Ctrl/Cmd/Alt — what WCAG 2.1.4 calls a
 * character key shortcut. Speech-input users dictate words, so each letter they "type" outside a
 * field could trigger one; Shift is not a modifier here because `?` and capitals need it.
 */
export function isCharacterKeyShortcut(event: KeyEventLike): boolean {
    if (event.ctrlKey || event.metaKey || event.altKey) return false;
    return [...event.key].length === 1;
}

/** On unless the teacher turned them off: the WCAG 2.1.4 "turn off" mechanism. */
export function characterKeyShortcutsEnabled(settings: Pick<AppSettings, 'characterKeyShortcuts'>): boolean {
    return settings.characterKeyShortcuts !== false;
}

/** True when a page-level handler must ignore this key because single-key shortcuts are off. */
export function blockedCharacterShortcut(
    event: KeyEventLike,
    settings: Pick<AppSettings, 'characterKeyShortcuts'>
): boolean {
    return !characterKeyShortcutsEnabled(settings) && isCharacterKeyShortcut(event);
}
