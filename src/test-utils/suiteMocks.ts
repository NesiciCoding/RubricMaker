type ImportOriginal = <T = unknown>() => Promise<T>;
type MockFactory = (importOriginal: ImportOriginal) => unknown;

/**
 * Lets the suites of one test file mock a module differently. `vi.mock` is file-wide, so a mock built with
 * `pick` reads each export from the factory of the suite that is running: suite 0 uses `base`, and a suite
 * that sets `active` to its number in a `beforeEach` (and while it is collected) uses its own entry in
 * `bySuite`, or `base` when it has none.
 *
 *     const suiteMocks = await vi.hoisted(async () => (await import('../test-utils/suiteMocks')).createSuiteMocks());
 *     vi.mock('../api', (importOriginal) => suiteMocks.pick(importOriginal, () => ({ load: vi.fn() }), { 1: (io) => io() }));
 */
export function createSuiteMocks() {
    const suiteMocks = {
        active: 0,
        async pick(importOriginal: ImportOriginal, base: MockFactory, bySuite: Record<number, MockFactory>) {
            const modules = new Map<number, Record<string, unknown>>();
            modules.set(0, (await base(importOriginal)) as Record<string, unknown>);
            for (const [suite, factory] of Object.entries(bySuite))
                modules.set(Number(suite), (await factory(importOriginal)) as Record<string, unknown>);
            const out: Record<string, unknown> = {};
            for (const key of new Set([...modules.values()].flatMap((m) => Object.keys(m))))
                Object.defineProperty(out, key, {
                    enumerable: true,
                    get: () => (modules.get(suiteMocks.active) ?? modules.get(0)!)[key],
                });
            return out;
        },
    };
    return suiteMocks;
}
