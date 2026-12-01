/** Runs at most `limit` of the queued tasks at once; each call resolves with its own task's result. */
export function createLimiter(limit: number): <T>(task: () => Promise<T>) => Promise<T> {
    let active = 0;
    const waiting: Array<() => void> = [];
    // A finishing task hands its slot straight to the next waiter; dropping `active` first would
    // let a call that arrives before the waiter resumes start a task beyond the limit.
    const release = () => {
        const next = waiting.shift();
        if (next) next();
        else active--;
    };
    return async <T>(task: () => Promise<T>): Promise<T> => {
        if (active < limit) active++;
        else await new Promise<void>((resolve) => waiting.push(resolve));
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
