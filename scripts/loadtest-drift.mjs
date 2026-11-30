#!/usr/bin/env node
// loadtest-drift.mjs — compare a k6 --summary-export's p95s with the reference
// budgets and report the difference as INFORMATION. This script never changes
// the run's verdict: it always exits 0, so it cannot fail CI on latency.
//
// Usage:
//   node scripts/loadtest-drift.mjs <summary.json> [out.md]
//
// With out.md, the Markdown section is written there (append it to
// $GITHUB_STEP_SUMMARY) and the workflow warning annotations are printed to
// stdout. Without out.md, both go to stdout.
//
// References default to the local/staging budgets in k6/load-test.js and can be
// overridden for a different target:
//   EDGE_P95_REF_MS   (default 1500)
//   REST_P95_REF_MS   (default 1000)

import { readFileSync, writeFileSync } from 'node:fs';

const [, , summaryPath, outPath] = process.argv;

if (!summaryPath) {
    console.error('usage: node scripts/loadtest-drift.mjs <summary.json> [out.md]');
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

let summary;
try {
    summary = JSON.parse(readFileSync(summaryPath, 'utf8'));
} catch (err) {
    const reason = err.code === 'ENOENT' ? 'not found' : `could not be parsed: ${err.message}`;
    console.log(`::warning title=k6 p95 drift::summary ${summaryPath} ${reason}; p95 drift was not evaluated`);
    console.error(`loadtest-drift: summary ${summaryPath} ${reason}`);
    process.exit(0);
}

// --summary-export nests metrics under `metrics`; be tolerant if that changes.
const metrics = summary.metrics ?? summary;
const p95 = (name) => metrics[name]?.['p(95)'];

const ms = (v) => `${Math.round(v)}ms`;
const rows = [];
const over = [];

for (const [name, ref] of Object.entries(refs)) {
    const value = p95(name);
    if (value === undefined || value === null) continue;
    const delta = ref > 0 ? ((value - ref) / ref) * 100 : 0;
    const sign = delta >= 0 ? '+' : '';
    const verdict = value > ref ? 'over reference' : 'within reference';
    if (value > ref) {
        over.push(`${LABELS[name]} p95 ${ms(value)} is ${sign}${Math.round(delta)}% vs the ${ms(ref)} reference`);
    }
    rows.push(`| ${LABELS[name]} | ${ms(value)} | ${ms(ref)} | ${sign}${Math.round(delta)}% — ${verdict} |`);
}

if (rows.length === 0) {
    console.log('::warning title=k6 p95 drift::no edge/rest p95 in the k6 summary; p95 drift was not evaluated');
    process.exit(0);
}

for (const message of over) {
    console.log(`::warning title=k6 p95 drift::${message} (informational — the run still passes)`);
}

const markdown = [
    '### p95 vs reference (informational)',
    '',
    'Latency is reported here, not gated: these comparisons never fail the run.',
    '',
    '| Path | p95 | Reference | Difference |',
    '| --- | --- | --- | --- |',
    ...rows,
    '',
    `Reference: ${ms(refs.edge_get_test_assignment)} edge / ${ms(refs.rest_tests_read)} PostgREST — the local/staging budgets in \`k6/load-test.js\`. CI runs co-located, so its p95 also reflects runner load.`,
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
