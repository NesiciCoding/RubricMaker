import { renderHook, act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useOpensAtGate } from '../useOpensAtGate';

describe('useOpensAtGate', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date('2026-03-02T08:00:00.000Z'));
    });
    afterEach(() => vi.useRealTimers());

    it('is open without a start time', () => {
        const { result } = renderHook(() => useOpensAtGate(null));
        expect(result.current).toBe(false);
    });

    it('stays locked until the start time, then unlocks without a new prop', () => {
        const { result } = renderHook(() => useOpensAtGate('2026-03-02T08:10:00.000Z'));
        expect(result.current).toBe(true);
        act(() => vi.advanceTimersByTime(9 * 60 * 1000));
        expect(result.current).toBe(true);
        act(() => vi.advanceTimersByTime(60 * 1000 + 500));
        expect(result.current).toBe(false);
    });

    it('waits in steps for a start time beyond the longest single timeout', () => {
        const { result } = renderHook(() => useOpensAtGate('2026-05-01T08:00:00.000Z'));
        act(() => vi.advanceTimersByTime(30 * 24 * 60 * 60 * 1000));
        expect(result.current).toBe(true);
        act(() => vi.advanceTimersByTime(31 * 24 * 60 * 60 * 1000));
        expect(result.current).toBe(false);
    });
});
