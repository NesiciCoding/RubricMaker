# Documentation

User-facing help lives in the app (`/docs`) and the [wiki](https://github.com/NesiciCoding/RubricMaker/wiki). This folder holds the reference material for people who deploy, operate or develop RubricMaker. Contributor conventions are in [`CLAUDE.md`](../CLAUDE.md) and [`supabase/CLAUDE.md`](../supabase/CLAUDE.md).

## Deploying and operating

| Document                                                   | What it covers                                                                        |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| [SELF_HOSTING_OPS.md](SELF_HOSTING_OPS.md)                 | Backup and restore, upgrades, sizing, pg_cron, attachment retention, troubleshooting  |
| [HESTIACP_SETUP.md](HESTIACP_SETUP.md)                     | Deploying on a HestiaCP VPS                                                           |
| [VIRTUALMIN_SETUP.md](VIRTUALMIN_SETUP.md)                 | Deploying on a Virtualmin VPS                                                         |
| [OBSERVABILITY_HESTIACP.md](OBSERVABILITY_HESTIACP.md)     | Loki, Alloy and Grafana behind their own HTTPS subdomain                              |
| [OBSERVABILITY_DASHBOARDS.md](OBSERVABILITY_DASHBOARDS.md) | What the provisioned Grafana dashboards show                                          |
| [ERROR_REPORTING.md](ERROR_REPORTING.md)                   | The browser error log: what is sent, retention, where to read it                      |
| [LOAD_TESTING_STAGING.md](LOAD_TESTING_STAGING.md)         | Running the k6 harness against a staging VM                                           |
| [SECURITY_HEADERS.md](SECURITY_HEADERS.md)                 | CSP and other headers across the deploy configs, and the test that keeps them in step |
| [BRANCH_PROTECTION.md](BRANCH_PROTECTION.md)               | Required checks on `main`, the merge queue and production-deploy reviewers            |
| [SAFE_EXAM_BROWSER.md](SAFE_EXAM_BROWSER.md)               | Running tests inside Safe Exam Browser                                                |
| [MAGISTER_INTEGRATION.md](MAGISTER_INTEGRATION.md)         | Importing students from the Magister SIS                                              |

## Engineering reference

| Document                                                       | What it covers                                                                |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| [CONCURRENCY.md](CONCURRENCY.md)                               | Where concurrent edits can lose an update, and how each case is guarded       |
| [SYNC_MEASUREMENT.md](SYNC_MEASUREMENT.md)                     | How often hydrate tops collections up or refetches them, and why              |
| [VOCAB_WORDLISTS_PROVENANCE.md](VOCAB_WORDLISTS_PROVENANCE.md) | Sources and licences of the bundled and downloadable word lists               |
| [a11y/REPORT.md](a11y/REPORT.md)                               | Accessibility audit and the status of each WCAG criterion; scripts in `a11y/` |

## Audits

Point-in-time reviews. Their findings were filed as issues; code comments and migrations cite them by section.

| Document                                                      | Date          |
| ------------------------------------------------------------- | ------------- |
| [UX_AUDIT.md](UX_AUDIT.md)                                    | June 2026     |
| [STACK_AUDIT_2026-10.md](STACK_AUDIT_2026-10.md)              | October 2026  |
| [PERFORMANCE_AUDIT_2026-11.md](PERFORMANCE_AUDIT_2026-11.md)  | November 2026 |
| [NAVIGATION_AUDIT_2026-12.md](NAVIGATION_AUDIT_2026-12.md)    | December 2026 |
| [ROUTE_MAP.md](ROUTE_MAP.md) (route and click-through charts) | December 2026 |

## Design plans and research

[`plans/`](plans/) keeps the specs features were built from, and proposals that were not (or not yet) built. Several were written before the work started and were not updated after, so check the status below (taken from the plan and the code) before reading one as a description of the current app.

| Document                                                                                     | Status                                            |
| -------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| [EPIC-PROOFREADING-MARKS.md](plans/EPIC-PROOFREADING-MARKS.md)                               | Epic in progress                                  |
| [TEST_CREATOR_REDESIGN_PLAN.md](plans/TEST_CREATOR_REDESIGN_PLAN.md)                         | Built; the mockup in `plans/mockups/` is the spec |
| [tests-page-redesign.md](plans/tests-page-redesign.md)                                       | Card redesign built; folder changes a draft       |
| [OPTION_B_PHASE_36-42_PLAN.md](plans/OPTION_B_PHASE_36-42_PLAN.md)                           | Partly built                                      |
| [PHASE_33_SCAN_OCR_PLAN.md](plans/PHASE_33_SCAN_OCR_PLAN.md)                                 | Built                                             |
| [PHASE_34_WRITING_ANALYTICS_PLAN.md](plans/PHASE_34_WRITING_ANALYTICS_PLAN.md)               | Built                                             |
| [PHASE_42_VOCABKITCHEN_INTEGRATION_PLAN.md](plans/PHASE_42_VOCABKITCHEN_INTEGRATION_PLAN.md) | Built                                             |
| [PHASE_43_LIVE_WRITING_SESSION_PLAN.md](plans/PHASE_43_LIVE_WRITING_SESSION_PLAN.md)         | Built                                             |
| [TEST_BUILDER_EFL_EXPANSION_PLAN.md](plans/TEST_BUILDER_EFL_EXPANSION_PLAN.md)               | Exploration; parts built                          |
| [EXPORT_PAGE_REDESIGN_PLAN.md](plans/EXPORT_PAGE_REDESIGN_PLAN.md)                           | Proposal                                          |
| [TRACK_MATRIX_RUBRIC_PLAN.md](plans/TRACK_MATRIX_RUBRIC_PLAN.md)                             | Draft                                             |
| [RIGHT_CLICK_RESEARCH.md](plans/RIGHT_CLICK_RESEARCH.md)                                     | Research only                                     |
| [ux-audit-plan.md](plans/ux-audit-plan.md)                                                   | Method for the UX audit                           |
