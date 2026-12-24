# Measuring incremental sync

Hydrate tops a collection up from the rows changed since its watermark when it can, and downloads it
in full otherwise (see the Storage rule in [`CLAUDE.md`](../CLAUDE.md)). A full download is safe but
costs time on a slow connection. This page explains how to see how often each happens, and why. It is
the measurement item 10 of [#1563](https://github.com/NesiciCoding/RubricMaker/issues/1563) is decided
on: moving the entity collections from `localStorage` to IndexedDB only pays off if collections keep
losing their watermark because `localStorage` is full.

## Why a collection is downloaded in full

Each hydrate leaves a `HydrateReport` (`storageSync.getHydrateReport()`,
`src/services/database/hydrateReport.ts`) with a `FallbackReason` per collection that was not topped up.

| Reason                                                                  | Meaning                                                                                   | Expected?             |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | --------------------- |
| `no-watermark`                                                          | Nothing recorded yet: first sign-in on the device, a wiped cache, another account's cache | Routine               |
| `stale-watermark`                                                       | The weekly full rebuild                                                                   | Routine               |
| `empty`, `no-local-state`, `roster-narrowed`                            | Nothing to top up, or an admin's partial view                                             | Routine               |
| `write-dropped`                                                         | The previous hydrate's cache write for this collection was refused (storage full)         | **Storage**           |
| `write-trimmed`                                                         | The previous cache write was trimmed to fit, so the cache no longer held every row        | **Storage**           |
| `horizon-failed`, `delta-failed`, `undecodable-row`, `too-many-missing` | The delta path failed or could not be trusted                                             | Bug or server problem |

`write-dropped` and `write-trimmed` used to show up as `no-watermark`: `flushToLocalStorage` withdrew
the watermark and nothing remembered why. Now the cause stays in the watermark file until the
collection's next watermark is recorded.

## On one device

Settings → Teaching → **Data on this device** → **Sync on this device** shows, per collection, how
many hydrates topped it up, how many downloaded it in full, and how many of those were for a
storage reason. The counts are kept in `rm_hydrate_tally` across sessions, are wiped with the rest of
the local data, and can be reset to measure from a point in time (for example before and after
installing a release).

For the full breakdown by reason, read the key in the browser console:

```js
JSON.parse(localStorage.getItem('rm_hydrate_tally'));
```

## Across devices

The unexpected reasons, the two storage reasons included, are sent once per session per collection to
the production error log as `sync:incremental-fallback`, with only the collection and the reason
(see [ERROR_REPORTING.md](ERROR_REPORTING.md)). Routine reasons are not sent. To count them:

```sql
select meta->>'collection' as collection,
       meta->>'reason'     as reason,
       count(distinct session_id) as sessions,
       count(distinct user_id)    as users
from public.client_logs
where name = 'sync:incremental-fallback'
  and created_at > now() - interval '30 days'
group by 1, 2
order by sessions desc;
```

Rows are kept for 30 days. The result counts the sessions and users that reported each reason, not the
share of all sessions: errors-only logging records nothing for a session without an error-category row,
so `client_logs` has no count of the signed-in sessions to divide by (its "Active sessions" panel is
stress-test only). For a share, use the per-device tally above, which counts every hydrate on that device,
or a stress-test window, which logs every session.

These rows are logged at level `warn`. They have their own allowance of 5 per session, apart from the
20 error rows, so they cannot crowd out a real error, and the "Burst of browser errors" alert and the
"JS errors" panel count `level = 'error'` only.
