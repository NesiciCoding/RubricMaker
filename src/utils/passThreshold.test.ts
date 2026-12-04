import { describe, it, expect } from 'vitest';
import { DEFAULT_PASS_THRESHOLD, resolvePassThreshold } from './passThreshold';

describe('resolvePassThreshold', () => {
    it('uses the stored mark', () => expect(resolvePassThreshold(60)).toBe(60));
    it('falls back to the default when unset or invalid', () => {
        for (const bad of [undefined, 0, -5, 101, NaN, Infinity]) {
            expect(resolvePassThreshold(bad)).toBe(DEFAULT_PASS_THRESHOLD);
        }
    });
});
