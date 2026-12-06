import { describe, expect, it } from 'vitest';
import {
    blockedCharacterShortcut,
    characterKeyShortcutsEnabled,
    isCharacterKeyShortcut,
} from './characterKeyShortcuts';

const key = (k: string, mods: Partial<Record<'ctrlKey' | 'metaKey' | 'altKey', boolean>> = {}) => ({
    key: k,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    ...mods,
});

describe('isCharacterKeyShortcut', () => {
    it.each(['a', 'J', '1', '?', ' ', 'é'])('treats a bare %j as a character key', (k) => {
        expect(isCharacterKeyShortcut(key(k))).toBe(true);
    });

    it.each(['Enter', 'Escape', 'ArrowDown', 'Delete', 'Tab'])('leaves the named key %s alone', (k) => {
        expect(isCharacterKeyShortcut(key(k))).toBe(false);
    });

    it.each(['ctrlKey', 'metaKey', 'altKey'] as const)('leaves a letter chorded with %s alone', (mod) => {
        expect(isCharacterKeyShortcut(key('s', { [mod]: true }))).toBe(false);
    });
});

describe('characterKeyShortcutsEnabled', () => {
    it('is on by default and when set, off only when turned off', () => {
        expect(characterKeyShortcutsEnabled({})).toBe(true);
        expect(characterKeyShortcutsEnabled({ characterKeyShortcuts: true })).toBe(true);
        expect(characterKeyShortcutsEnabled({ characterKeyShortcuts: false })).toBe(false);
    });
});

describe('blockedCharacterShortcut', () => {
    it('blocks only bare character keys, and only while the setting is off', () => {
        const off = { characterKeyShortcuts: false };
        expect(blockedCharacterShortcut(key('a'), off)).toBe(true);
        expect(blockedCharacterShortcut(key('ArrowUp'), off)).toBe(false);
        expect(blockedCharacterShortcut(key('s', { ctrlKey: true }), off)).toBe(false);
        expect(blockedCharacterShortcut(key('a'), {})).toBe(false);
    });
});
