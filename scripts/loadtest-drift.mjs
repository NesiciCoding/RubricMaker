#!/usr/bin/env node
// loadtest-drift.mjs — compare a k6 --summary-export's p95s with the reference
// budgets and with a rolling baseline built from recent runs, then report the
// differences as INFORMATION. This script never changes the run's verdict: it
// always exits 0, so it cannot fail CI on latency.
//
// Usage:
//   node scripts/loadtest-drift.mjs <summary.json> [out.md] [historyDir]
//
// With out.md, the Markdown section is written there (append it to
// $GITHUB_STEP_SUMMARY) and the workflow warning annotations are printed to
// stdout. Without out.md, both go to stdout.
//
// historyDir holds k6 summary JSON files from previous runs (searched
// recursively). Their p95s form the rolling baseline; only summaries whose
// workload was healthy (http_req_failed < 1% and checks > 99%) are sampled, so
// a run that broke on errors cannot raise the bar for "normal".
//
// References default to the local/staging budgets in k6/load-test.js and can be
// overridden for a different target:
//   EDGE_P95_REF_MS   (default 1500)
//   REST_P95_REF_MS   (default 1000)
//   P95_DRIFT_PCT     how far over the rolling baseline counts as drift (default 25)
//   P95_HISTORY_MIN   samples needed before the baseline is used (default 3)

import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [, , summaryPath, outPath, historyDir] = process.argv;

if (!summaryPath) {
    console.error('usage: node scripts/loadtest-drift.mjs <summary.json> [out.md] [historyDir]');
    process.exit(0);
}

const refs = {
    edge_get_test_assignment: Number(process.env.EDGE_P95_REF_MS || 1500),
    rest_tests_read: Number(process.env.REST_P95_REF_MS || 1000),
};
const LABELS = {
    edge_get_test_assignment: 'edge (get-test-assignment)',
    rest_tests_read: 'PostgREST (tests read)',
};
const DRIFT_PCT = Number(process.env.P95_DRIFT_PCT || 25);
const MIN_HISTORY = Number(process.env.P95_HISTORY_MIN || 3);
const MAX_HISTORY = 10;

function parseSummary(path) {
    try {
        return JSON.parse(readFileSync(path, 'utf8'));
    } catch {
        return null;
    }
}

const metricsOf = (summary) => summary.metrics ?? summary;

// Tagged summaries are only comparable with history carrying the same harness
// version; an untagged summary (e.g. a local run) only compares with untagged
// history.
function sameHarness(summary, version) {
    const tag = summary?.harness?.version;
    if (version === undefined) return tag === undefined;
    return tag !== undefined && String(tag) === String(version);
}

function summaryFiles(dir) {
    const found = [];
    const walk = (current) => {
        let entries;
        try {
            entries = readdirSync(current, { withFileTypes: true });
        } catch {
            return;
        }
        for (const entry of entries) {
            const path = join(current, entry.name);
            if (entry.isDirectory()) walk(path);
            else if (entry.name.endsWith('.json')) {
                try {
                    if (statSync(path).size > 0) found.push(path);
                } catch {
                    // Unreadable entry: ignore it, a baseline is best-effort.
                }
            }
        }
    };
    walk(dir);
    return found.sort().slice(-MAX_HISTORY);
}

function healthy(metrics) {
    const errorRate = metrics.http_req_failed?.value;
    const checks = metrics.checks?.value;
    if (errorRate !== undefined && errorRate >= 0.01) return false;
    if (checks !== undefined && checks <= 0.99) return false;
    return true;
}

function median(values) {
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

const current = parseSummary(summaryPath);
const metrics = current ? metricsOf(current) : null;
if (!metrics) {
    let reason = 'could not be read';
    try {
        JSON.parse(readFileSync(summaryPath, 'utf8'));
    } catch (err) {
        reason = err.code === 'ENOENT' ? 'not found' : `could not be parsed: ${err.message}`;
    }
    console.log(`::warning title=k6 p95 drift::summary ${summaryPath} ${reason}; p95 drift was not evaluated`);
    console.error(`loadtest-drift: summary ${summaryPath} ${reason}`);
    process.exit(0);
}

const harnessVersion = current.harness?.version;
const history = { edge_get_test_assignment: [], rest_tests_read: [] };
if (historyDir) {
    for (const file of summaryFiles(historyDir)) {
        const summary = parseSummary(file);
        if (!summary || !sameHarness(summary, harnessVersion)) continue;
        const pastMetrics = metricsOf(summary);
        if (!healthy(pastMetrics)) continue;
        for (const name of Object.keys(history)) {
            const value = pastMetrics[name]?.['p(95)'];
            if (typeof value === 'number' && Number.isFinite(value)) history[name].push(value);
        }
    }
}

const ms = (v) => `${Math.round(v)}ms`;
const pct = (v) => `${v >= 0 ? '+' : ''}${Math.round(v)}%`;
const rows = [];
const warnings = [];

for (const [name, ref] of Object.entries(refs)) {
    const value = metrics[name]?.['p(95)'];
    if (typeof value !== 'number' || !Number.isFinite(value)) continue;

    const samples = history[name];
    const baseline = samples.length >= MIN_HISTORY ? median(samples) : null;
    const vsRef = ref > 0 ? ((value - ref) / ref) * 100 : 0;
    const vsBaseline = baseline ? ((value - baseline) / baseline) * 100 : null;

    const overRef = value > ref;
    const drifted = vsBaseline !== null && vsBaseline > DRIFT_PCT;

    const conditions = [];
    if (overRef) conditions.push(`${pct(vsRef)} vs the ${ms(ref)} reference`);
    if (drifted) {
        conditions.push(
            `${pct(vsBaseline)} vs the ${ms(baseline)} rolling baseline (median of ${samples.length} runs)`
        );
    }
    if (conditions.length > 0) {
        warnings.push(`${LABELS[name]} p95 ${ms(value)}: ${conditions.join('; ')}`);
    }

    rows.push(
        [
            LABELS[name],
            ms(value),
            ms(ref),
            `${pct(vsRef)} — ${overRef ? 'over reference' : 'within reference'}`,
            baseline === null
                ? `— (${samples.length} run${samples.length === 1 ? '' : 's'}, need ${MIN_HISTORY})`
                : `${ms(baseline)} (${samples.length} runs)`,
            vsBaseline === null
                ? '—'
                : `${pct(vsBaseline)} — ${drifted ? 'slower than baseline' : 'in line with baseline'}`,
        ].join(' | ')
    );
}

if (rows.length === 0) {
    console.log('::warning title=k6 p95 drift::no edge/rest p95 in the k6 summary; p95 drift was not evaluated');
    process.exit(0);
}

for (const message of warnings) {
    console.log(`::warning title=k6 p95 drift::${message} (informational — the run still passes)`);
}

const anyBaseline = Object.values(history).some((samples) => samples.length >= MIN_HISTORY);
const baselineNote = anyBaseline
    ? `Rolling baseline: median of recent healthy runs (up to ${MAX_HISTORY}); drift warns above ${DRIFT_PCT}%.`
    : `Rolling baseline: not enough history yet (needs ${MIN_HISTORY} healthy runs); only the fixed references apply.`;
const harnessNote =
    harnessVersion === undefined
        ? 'Harness: untagged — the baseline only compares untagged summaries.'
        : `Harness: v${harnessVersion} — the baseline only samples runs tagged with the same version.`;

const markdown = [
    '### p95 vs reference and recent history (informational)',
    '',
    'Latency is reported here, not gated: these comparisons never fail the run.',
    '',
    '| Path | p95 | Reference | vs reference | Rolling baseline | vs baseline |',
    '| --- | --- | --- | --- | --- | --- |',
    ...rows.map((row) => `| ${row} |`),
    '',
    `Reference: ${ms(refs.edge_get_test_assignment)} edge / ${ms(refs.rest_tests_read)} PostgREST — the local/staging budgets in \`k6/load-test.js\`. CI runs co-located, so its p95 also reflects runner load.`,
    '',
    baselineNote,
    harnessNote,
    '',
].join('\n');

if (outPath) {
    try {
        writeFileSync(outPath, markdown);
    } catch (err) {
        console.log(`::warning title=k6 p95 drift::could not write ${outPath}: ${err.message}`);
        console.error(`loadtest-drift: could not write ${outPath}: ${err.message}`);
        process.exit(0);
    }
} else {
    console.log(markdown);
}
