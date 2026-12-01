import { describe, it, expect } from 'vitest';
import { createLimiter, mapLimit } from './concurrency';

const tick = () => new Promise((r) => setTimeout(r, 1));

describe('createLimiter', () => {
    it('never runs more than the limit at once and starts queued tasks as slots free up', async () => {
        const run = createLimiter(3);
        let active = 0;
        let peak = 0;
        await Promise.all(
            Array.from({ length: 10 }, () =>
                run(async () => {
                    peak = Math.max(peak, ++active);
                    await tick();
                    active--;
                })
            )
        );
        expect(peak).toBe(3);
    });

    it('frees the slot when a task throws', async () => {
        const run = createLimiter(1);
        await expect(
            run(async () => {
                throw new Error('boom');
            })
        ).rejects.toThrow('boom');
        await expect(run(async () => 'ok')).resolves.toBe('ok');
    });
});

describe('mapLimit', () => {
    it('keeps input order regardless of completion order', async () => {
        const out = await mapLimit([30, 1, 10], 2, async (ms, i) => {
            await new Promise((r) => setTimeout(r, ms));
            return i;
        });
        expect(out).toEqual([0, 1, 2]);
    });
});
