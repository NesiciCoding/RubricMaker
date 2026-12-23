import { describe, it, expect, vi, afterEach, beforeEach, type Mock } from 'vitest';
import { storageSync } from '../StorageSync';
import type { RowChange } from '../../../utils/syncMerge';

const adapter = storageSync.adapter;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const internals = storageSync as any;

type Handler = (payload?: unknown) => void;

function connectFakeChannel() {
    const handlers = new Map<string, Handler>();
    let statusCallback: ((status: string) => void) | undefined;
    const channel = {
        on: vi.fn((_event: string, config: { table: string; filter?: string }, handler: Handler) => {
            if (!config.filter?.startsWith('owner_id=neq')) handlers.set(config.table, handler);
            return channel;
        }),
        subscribe: vi.fn((cb?: (status: string) => void) => {
            statusCallback = cb;
            return channel;
        }),
    };
    vi.spyOn(adapter, 'getClient').mockReturnValue({ channel: vi.fn(() => channel), removeChannel: vi.fn() } as never);
    vi.spyOn(adapter, 'getCurrentUserId').mockReturnValue('me');
    internals.startRealtimeSync();
    return {
        emit: (table: string, payload?: unknown) => handlers.get(table)!(payload),
        status: (s: string) => statusCallback?.(s),
        hasStatusCallback: () => statusCallback !== undefined,
    };
}

const student = (id: string) => ({ id, name: id, classId: 'c1' });
const insert = (id: string) => ({
    eventType: 'INSERT',
    new: { id, owner_id: 'o1', data: student(id) },
    old: {},
    errors: null,
});
const tick = () => vi.advanceTimersByTimeAsync(1000);

let rows: Mock<(changes: RowChange[]) => void>;
let tables: Mock<(tables: string[]) => void>;
let unsubs: Array<() => void>;

beforeEach(() => {
    vi.useFakeTimers();
    internals.stopRealtimeSync();
    storageSync.setRosterFetch('all');
    rows = vi.fn<(changes: RowChange[]) => void>();
    tables = vi.fn<(tables: string[]) => void>();
    unsubs = [storageSync.onRealtimeRows(rows), storageSync.onRealtimeChange(tables)];
});
afterEach(() => {
    unsubs.forEach((u) => u());
    internals.stopRealtimeSync();
    storageSync.setRosterFetch('all');
    vi.restoreAllMocks();
    vi.useRealTimers();
});

describe('realtime events applied as rows', () => {
    it('decodes an event into a row change and does not refetch the table', async () => {
        const rt = connectFakeChannel();
        rt.emit('students', insert('s1'));
        await tick();
        expect(rows).toHaveBeenCalledTimes(1);
        expect(rows.mock.calls[0][0]).toEqual([
            { key: 'students', action: 'upsert', id: 's1', item: { ...student('s1'), ownerId: 'o1' } },
        ]);
        expect(tables).not.toHaveBeenCalled();
    });

    it('batches the events of one tick into a single callback', async () => {
        const rt = connectFakeChannel();
        rt.emit('students', insert('s1'));
        rt.emit('students', insert('s2'));
        rt.emit('tests', { eventType: 'DELETE', new: {}, old: { id: 't1' } });
        await tick();
        expect(rows).toHaveBeenCalledTimes(1);
        expect((rows.mock.calls[0][0] as RowChange[]).map((c) => `${c.key}:${c.action}:${c.id}`)).toEqual([
            'students:upsert:s1',
            'students:upsert:s2',
            'tests:delete:t1',
        ]);
    });

    it('refetches only the table whose event is unusable and still applies the others as rows', async () => {
        const rt = connectFakeChannel();
        rt.emit('students', { ...insert('s1'), errors: ['payload too large'] });
        rt.emit('tests', { eventType: 'INSERT', new: { id: 't1', data: { id: 't1' } }, old: {}, errors: null });
        await tick();
        expect(tables).toHaveBeenCalledWith(['students']);
        expect((rows.mock.calls[0][0] as RowChange[]).map((c) => c.key)).toEqual(['tests']);
    });

    it('refetches a table when one of its events cannot be decoded, rather than half-applying it', async () => {
        const rt = connectFakeChannel();
        rt.emit('students', insert('s1'));
        rt.emit('students', { eventType: 'DELETE', new: {}, old: {} });
        await tick();
        expect(rows).not.toHaveBeenCalled();
        expect(tables).toHaveBeenCalledWith(['students']);
    });

    it('refetches a table that burst past the row limit', async () => {
        const rt = connectFakeChannel();
        for (let i = 0; i < 51; i++) rt.emit('students', insert(`s${i}`));
        await tick();
        expect(rows).not.toHaveBeenCalled();
        expect(tables).toHaveBeenCalledWith(['students']);
    });

    it('applies up to the row limit as rows', async () => {
        const rt = connectFakeChannel();
        for (let i = 0; i < 50; i++) rt.emit('students', insert(`s${i}`));
        await tick();
        expect(rows).toHaveBeenCalledTimes(1);
        expect(rows.mock.calls[0][0]).toHaveLength(50);
        expect(tables).not.toHaveBeenCalled();
    });

    it('refetches tables that have no row decoder, and events that arrive without a payload', async () => {
        const rt = connectFakeChannel();
        rt.emit('export_templates', { eventType: 'INSERT', new: { id: 't1', data: {} } });
        rt.emit('rubrics');
        await tick();
        expect(rows).not.toHaveBeenCalled();
        expect(new Set(tables.mock.calls[0][0])).toEqual(new Set(['export_templates', 'rubrics']));
    });

    it('refetches everything when nothing is listening for rows', async () => {
        unsubs[0]();
        const rt = connectFakeChannel();
        rt.emit('students', insert('s1'));
        await tick();
        expect(tables).toHaveBeenCalledWith(['students']);
    });

    it("refetches roster-scoped tables for an admin's narrowed view, but not others", async () => {
        storageSync.setRosterFetch('mine');
        const rt = connectFakeChannel();
        rt.emit('students', insert('s1'));
        rt.emit('student_rubrics', {
            eventType: 'INSERT',
            new: { id: 'g1', is_peer_review: false, data: { id: 'g1' } },
        });
        rt.emit('tests', { eventType: 'INSERT', new: { id: 't1', data: { id: 't1' } }, old: {} });
        await tick();
        expect(new Set(tables.mock.calls[0][0])).toEqual(new Set(['students', 'student_rubrics']));
        expect((rows.mock.calls[0][0] as RowChange[]).map((c) => c.key)).toEqual(['tests']);
    });

    it('refetches a table without timestamps while a hydrate runs, so the hydrate cannot land on top of it', async () => {
        const rt = connectFakeChannel();
        let finish!: () => void;
        vi.spyOn(internals, '_hydrateImpl').mockReturnValue(
            new Promise((resolve) => {
                finish = () => resolve({ data: null });
            })
        );
        const attachment = {
            eventType: 'UPDATE',
            new: { id: 'a1', data: { id: 'a1', name: 'b.pdf' }, storage_path: null },
            old: {},
            errors: null,
        };
        const hydrating = storageSync.hydrate();

        rt.emit('attachments', attachment);
        rt.emit('students', insert('s1'));
        await tick();
        expect(tables).toHaveBeenCalledWith(['attachments']);
        expect(rows.mock.calls.flat(2).map((c) => c.key)).toEqual(['students']);

        finish();
        await hydrating;
        tables.mockClear();
        rt.emit('attachments', attachment);
        await tick();
        expect(tables).not.toHaveBeenCalled();
        expect(rows.mock.calls.at(-1)![0]).toEqual([
            { key: 'attachments', action: 'upsert', id: 'a1', item: { id: 'a1', name: 'b.pdf', dataUrl: '' } },
        ]);
    });

    it('does nothing when no event arrived', async () => {
        connectFakeChannel();
        await tick();
        expect(rows).not.toHaveBeenCalled();
        expect(tables).not.toHaveBeenCalled();
    });
});

describe('realtime connection gaps', () => {
    const reconnect = () => {
        const cb = vi.fn();
        unsubs.push(storageSync.onNetworkReconnect(cb));
        return cb;
    };

    it('subscribes with a status callback', () => {
        expect(connectFakeChannel().hasStatusCallback()).toBe(true);
    });

    it('does not resync on the first successful subscribe', () => {
        const cb = reconnect();
        connectFakeChannel().status('SUBSCRIBED');
        expect(cb).not.toHaveBeenCalled();
    });

    it.each(['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'])('resyncs once when SUBSCRIBED returns after %s', (down) => {
        const cb = reconnect();
        const rt = connectFakeChannel();
        rt.status('SUBSCRIBED');
        rt.status(down);
        rt.status('SUBSCRIBED');
        expect(cb).toHaveBeenCalledTimes(1);
        rt.status('SUBSCRIBED');
        expect(cb).toHaveBeenCalledTimes(1);
    });

    it('ignores status changes from a channel that was shut down on purpose', () => {
        const cb = reconnect();
        const rt = connectFakeChannel();
        internals.stopRealtimeSync();
        rt.status('CLOSED');
        rt.status('SUBSCRIBED');
        expect(cb).not.toHaveBeenCalled();
    });

    it('does not carry a gap over to a fresh channel', () => {
        const cb = reconnect();
        const first = connectFakeChannel();
        first.status('CLOSED');
        internals.stopRealtimeSync();
        const second = connectFakeChannel();
        second.status('SUBSCRIBED');
        expect(cb).not.toHaveBeenCalled();
    });
});
