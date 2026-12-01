/** Runs at most `limit` of the queued tasks at once; each call resolves with its own task's result. */
export function createLimiter(limit: number): <T>(task: () => Promise<T>) => Promise<T> {
    let active = 0;
    const waiting: Array<() => void> = [];
    const release = () => {
        active--;
        waiting.shift()?.();
    };
    return async <T>(task: () => Promise<T>): Promise<T> => {
        if (active >= limit) await new Promise<void>((resolve) => waiting.push(resolve));
        active++;
        try {
            return await task();
        } finally {
            release();
        }
    };
}

/** `Array.map` with an async mapper and a concurrency cap; results keep input order. */
export function mapLimit<T, R>(
    items: readonly T[],
    limit: number,
    fn: (item: T, index: number) => Promise<R>
): Promise<R[]> {
    const run = createLimiter(limit);
    return Promise.all(items.map((item, i) => run(() => fn(item, i))));
}
