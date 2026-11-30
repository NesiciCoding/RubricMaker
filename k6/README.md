# Load testing (k6)

Load testing for RubricMaker's Supabase backend, runnable on your own machine
with one command, plus a weekly/on-demand CI run.

## What it exercises

`load-test.js` drives virtual users at the hot, student-facing backend paths:

1. **`get-test-assignment` edge function** — the endpoint a whole class hits when
   opening a test. Exercises `auth.getUser` + two Postgres reads + the
   student-safe transform. Idempotent, so it's safe to hammer.
2. **PostgREST RLS read of `tests`** — the sync/hydrate path every connected
   session drives on boot and after each edit.

The script **seeds its own pool** of tests and assignments (default 5 tests, 40
assignments) via the service_role key in k6's `setup()` — the `handle_new_user`
trigger auto-creates the teacher's profile — and each virtual user picks a random
assignment. Reads therefore hit many rows, not one cache-hot row, so the numbers
reflect a realistic access distribution. Seed rows are timestamped and left in
the DB; `npm run db:reset` clears them.

## Quick start (local)

```bash
npm run db:start        # start the local Supabase stack (needs Docker + supabase CLI)
npm run loadtest        # default 'load' profile — ~50 VUs against the local stack
```

`npm run loadtest` reads the anon + service_role keys straight from
`supabase status`, so you never copy keys by hand. Install k6 first with
`brew install k6` (macOS) or see
[k6 install](https://grafana.com/docs/k6/latest/set-up/install-k6/).

## Live-writing rooms

`live-writing-load.js` simulates one whole class in a live-writing session
(#1153): it seeds a teacher, a class, a roster and a session already in
`writing`, then every virtual user joins with the code (anon RPC, no account)
and autosaves a ~200-word draft every 1.2 s — the exact cadence
`StudentLiveWritePage` debounces to. It is the only per-student write in the
room.

```bash
npm run loadtest:live          # 100 students, 60 s hold
npm run loadtest:live:smoke    # 10 students, 20 s — sanity check
VUS=100 STUDENTS=100 npm run loadtest:live
```

Thresholds fail the run above 1 % failed requests or a p95 over 500 ms on
either the join or the autosave RPC. Teardown also fails when fewer students
joined than the seeded roster, so a broken join path cannot look healthy just
because the RPC answered quickly.

**Realtime fan-out is not in this script.** Supabase Realtime is a managed
service; the client only broadcasts phase hints (`LiveWritingAdapter`
`.broadcastSessionEvent`), never draft text. While a live run is going, open a
projector and one student screen against the same stack and confirm the board
keeps up; `useLiveSessionTelemetry` throttles the equivalent essay-monitor
snapshots and is the same pattern the live room follows.

## Load profiles

Pick a profile as the first argument (or via the `npm run loadtest:*` scripts):

| Profile  | npm script           | Shape                             | Answers                                          |
| -------- | -------------------- | --------------------------------- | ------------------------------------------------ |
| `smoke`  | `loadtest:smoke`     | 5 VUs, ~15s                       | Is the path alive under a little concurrency?    |
| `load`   | `loadtest` (default) | ramp to 50 VUs, hold 60s          | Does a class/small-school workload stay healthy? |
| `stress` | `loadtest:stress`    | climb 50→100→150→200 VUs in steps | Where does it start to break?                    |
| `spike`  | `loadtest:spike`     | jump to 150 VUs in 3s, hold       | Whole class hits "open test" at once             |
| `soak`   | `loadtest:soak`      | 30 VUs held for 10 min            | Leaks / slow degradation over time               |

Every profile's peak and hold are overridable:

```bash
VUS=300 npm run loadtest:stress          # climb to 300 VUs
VUS=80 DURATION=3m npm run loadtest       # 80 VUs held for 3 minutes
SEED_ASSIGNMENTS=200 npm run loadtest     # a bigger, less cache-hot read pool
scripts/loadtest.sh load -- --out json=run.json   # pass any flag through to k6
```

### Recording results to a table

Set `REPORT=<file.md>` to append one Markdown row per run — peak VUs, iters/s,
error rate, and the p95s — to a results table (created with a header on first
use). `LABEL` annotates the row (e.g. the VM spec under test):

```bash
REPORT=k6/results.md LABEL="4vCPU/8GB VM" VUS=150 npm run loadtest:stress
```

This is what fills in the sizing table in
[`docs/LOAD_TESTING_STAGING.md`](../docs/LOAD_TESTING_STAGING.md) as you test each
VM size. (Under the hood it runs the parser `scripts/loadtest-report.mjs` on k6's
exported summary; you can also run that directly on any `--summary-export` JSON.)

### Which tier: `TARGET`

`TARGET` picks which backend tier to exercise:

| `TARGET`         | Hits                                                     | Use when                                                                 |
| ---------------- | -------------------------------------------------------- | ------------------------------------------------------------------------ |
| `both` (default) | `get-test-assignment` edge fn **and** the PostgREST read | target has an edge runtime (Supabase Cloud / official self-hosted stack) |
| `edge`           | just the edge function                                   | isolating edge-function behaviour                                        |
| `rest`           | just the PostgREST / Postgres read                       | target has **no** edge runtime                                           |

**Important:** this repo's own `docker-compose.yml` runs **no edge functions**
(they live on Supabase Cloud or the official self-hosted stack behind Kong). Point
`TARGET=rest` at a bare-compose target, or the edge calls 404. Details in
[`docs/LOAD_TESTING_STAGING.md`](../docs/LOAD_TESTING_STAGING.md).

### Cleanup

Seeded rows (`id` prefix `loadtest-`) are left behind on purpose (a run can add
more). Remove them with `scripts/loadtest-cleanup.sh` (deletes the tests +
assignments via the service key; prints how to delete the seeded auth users). On
a throwaway VM, reverting a snapshot is simpler.

Steady profiles (`smoke`/`load`/`soak`) enforce **thresholds** that make the run
pass/fail. Two are always on: error rate < 1% and response-shape checks > 99%.
Latency gates by default too — edge p95 < 1500 ms, PostgREST p95 < 1000 ms — since
on a local or staging target a latency regression is worth failing on. Override
the budgets when the target is slower than your laptop's stack:

```bash
EDGE_P95_MS=3000 REST_P95_MS=2000 npm run loadtest   # slower target, still gated
LATENCY_GATE=off npm run loadtest                    # report p95, never fail on it
```

An absolute p95 budget only means something when the k6 generator does not share
a CPU with the stack it measures. The weekly CI job runs both on one hosted
runner, so it sets `LATENCY_GATE=off`: the smoke gates on error rate and response
shape only, and edge/rest/http p95 still land in the job summary and the
`k6-summary` artifact as plain numbers. Use that mode for any co-located setup;
keep the gate where the generator is a separate machine.

CI still surfaces slowdowns without failing on them: `scripts/loadtest-drift.mjs`
compares each p95 with the reference budgets (1500 ms edge, 1000 ms PostgREST)
**and** with a rolling baseline — the median p95 of up to ten recent healthy runs
on the default branch, whose `k6-summary` artifacts the workflow collects first.
It appends a labelled, informational row plus a GitHub warning annotation when a
run is over the reference, more than `P95_DRIFT_PCT` (default 25%) slower than the
baseline, or both. The baseline needs `P95_HISTORY_MIN` (default 3) healthy
samples; until then only the references apply. Each summary is tagged with the
value in [`k6/harness-version`](harness-version) and the baseline only samples
runs carrying the same tag, so measurements from different request shapes are
never averaged together — bump that file when the measured payload or workload
changes materially (the `select=data` hydrate read is v2; older untagged runs
are ignored). The script always exits 0, so it can never turn runner noise into
a red run. Set `EDGE_P95_REF_MS` / `REST_P95_REF_MS` to compare against a
different target.

`stress`/`spike` deliberately overload the target, so they report numbers without
pass/fail thresholds — read the summary to find the knee.

## Getting numbers that mean something

The honest constraint: on one machine the k6 generator and the **entire** Supabase
stack (Postgres, PostgREST, GoTrue, Kong, a **single** edge-runtime container) share
the same CPU. Two consequences you have to design around:

**1. Make sure you're measuring the server, not the generator.** k6 can create
thousands of VUs trivially; the stack is what saturates first. While a run is
going, watch host CPU (`htop`) and the k6 live output. If you see
`dropped_iterations`, climbing `http_req_blocked`, or connection errors _before_
the server's own latency rises, your machine — not RubricMaker — is the
bottleneck, and the numbers are about your laptop. Mitigations:

- Give Docker Desktop more CPUs/RAM (Settings → Resources) — the local Supabase
  containers are what you're testing, so starve them and you measure noise.
- Close other heavy apps; run on AC power (laptops throttle on battery).
- For the truest local read, run k6 on a **second machine** on the same LAN and
  point it at the stack host: `SUPABASE_URL=http://<host-ip>:54321` plus that
  stack's keys. Now the generator and the server aren't fighting for cores.

**2. The local stack is not production-shaped.** Local Postgres is untuned and one
edge-runtime container serves every function call, whereas production Supabase
autoscales edge functions and runs isolated, tuned Postgres. So use the local run
for **relative** questions — "did this change regress the hot paths?", "does 50
concurrent stay under my p95 bound?", "at what VU count does _my box_ fall over?"
— and treat absolute throughput as a floor, not the production ceiling.

To answer "can a real school of 100–200 students test simultaneously?", point the
**same script** at a **staging VM that mirrors a self-hosted deployment** (or a
staging Supabase project): export `SUPABASE_URL` + its anon/service keys, run k6
from a _separate_ machine, then `npm run loadtest:stress` with a high `VUS`. The
generator and the server are then fully separated and the target is real infra.
[`docs/LOAD_TESTING_STAGING.md`](../docs/LOAD_TESTING_STAGING.md) is the full
guide — VM bring-up, the "k6 stays outside the VM" rule, and a VU→spec sizing
table to find the server size each school needs.

## In CI

`.github/workflows/load-test.yml` runs the `load` profile against a fresh local
stack **weekly (Mondays 05:00 UTC)** and **on demand** (`workflow_dispatch`, with
`vus` / `duration` inputs). It is intentionally **not** a per-PR check — a
co-located stack's latency is too noisy to gate unrelated PRs on. The k6 summary
is uploaded as a run artifact.
