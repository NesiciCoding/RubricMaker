# Navigation and routing audit — December 2026

**Question:** can a teacher (or student) find the high-value features without knowing where they live, and do the pages hand them on to the next step?

**Method:** source review of the route table (`src/App.tsx`, `src/main.tsx`), the sidebar (`src/components/Layout/Sidebar.tsx`), the topbar and command palette (`Topbar.tsx`, `src/components/Search/GlobalSearch.tsx`, `src/utils/globalSearch.ts`), and the hub pages (Dashboard, rubric list and card, grading queue, test list, essay list, student profile, student portal). For each route, every place that links to it was counted (`navigate(...)`, `to=`, search results), so a route reachable from one deep page shows up as such. Nothing was changed in the app.

**Tracking issue:** [#1518](https://github.com/NesiciCoding/RubricMaker/issues/1518).

**Starting points:** the open page-audit issues [#1468](https://github.com/NesiciCoding/RubricMaker/issues/1468), [#1469](https://github.com/NesiciCoding/RubricMaker/issues/1469), [#1470](https://github.com/NesiciCoding/RubricMaker/issues/1470), [#1471](https://github.com/NesiciCoding/RubricMaker/issues/1471), [#1472](https://github.com/NesiciCoding/RubricMaker/issues/1472); the closed [#1467](https://github.com/NesiciCoding/RubricMaker/issues/1467) (student pages folded into tabs, done), [#200](https://github.com/NesiciCoding/RubricMaker/issues/200) (rail mis-highlight, fixed with `lastDomainKey`) and [#890](https://github.com/NesiciCoding/RubricMaker/issues/890) (command palette).

---

## Priority list

| #   | Finding                                                                                            | Area           | Issue                                                                                | Effort     |
| --- | -------------------------------------------------------------------------------------------------- | -------------- | ------------------------------------------------------------------------------------ | ---------- |
| 1   | [Grading has no home: no "to grade" inbox, no nav entry](#n1-grading-has-no-home)                  | Global nav     | [#1507](https://github.com/NesiciCoding/RubricMaker/issues/1507) (touches #1471)     | medium     |
| 2   | [Command palette finds data but not pages or actions](#n2-command-palette-has-no-pages-or-actions) | Search         | [#1508](https://github.com/NesiciCoding/RubricMaker/issues/1508) (follow-up to #890) | low        |
| 3   | [Standards setup sends teachers to the wrong page](#n3-standards-integration-dead-end)             | Dead end (bug) | [#1509](https://github.com/NesiciCoding/RubricMaker/issues/1509)                     | low        |
| 4   | [Leaving a grade always returns to the rubric queue](#n4-grading-forgets-where-you-came-from)      | In-page flow   | [#1510](https://github.com/NesiciCoding/RubricMaker/issues/1510)                     | low–medium |
| 5   | [Grading modes are scattered and partly hidden](#n5-grading-modes-are-scattered)                   | In-page flow   | [#1511](https://github.com/NesiciCoding/RubricMaker/issues/1511)                     | medium     |
| 6   | [Sidebar groups don't match how teachers think](#n6-sidebar-grouping)                              | Global nav     | umbrella for #1468, #1469, #1470, #1471, #1472                                       | medium     |
| 7   | [Tabs that aren't in the URL](#n7-tabs-that-arent-in-the-url)                                      | Deep linking   | [#1512](https://github.com/NesiciCoding/RubricMaker/issues/1512)                     | low each   |
| 8   | [Dashboard shortcuts point at low-value or generic targets](#n8-dashboard-shortcuts)               | Hub page       | [#1513](https://github.com/NesiciCoding/RubricMaker/issues/1513) (touches #1471)     | low        |
| 9   | [Features reachable from only one place](#n9-features-reachable-from-only-one-place)               | Cross-links    | [#1514](https://github.com/NesiciCoding/RubricMaker/issues/1514)                     | low each   |
| 10  | [Rubric sub-routes are half nested, half top-level](#n10-inconsistent-url-hierarchy)               | URLs           | [#1515](https://github.com/NesiciCoding/RubricMaker/issues/1515)                     | medium     |
| 11  | [Student portal: grades split across two tabs](#n11-student-portal)                                | Student side   | [#1516](https://github.com/NesiciCoding/RubricMaker/issues/1516)                     | low        |
| 12  | [Smaller labelling issues](#n12-smaller-labelling-issues)                                          | Polish         | [#1517](https://github.com/NesiciCoding/RubricMaker/issues/1517)                     | low        |

Items 1–5 are where a high-value feature is hard to find or a page leads nowhere; they are worth doing before the consolidation issues, because merging pages (#1468–#1472) doesn't fix them.

---

## A. Global navigation

### N1. Grading has no home

Grading is the most frequent teacher task, and there is no place in the app that answers "what do I still have to mark?".

- The sidebar has no Grading entry. Rubric grading is reached through Rubrics → card → _Grade students_; test marking through Tests → card menu → results → _Grade queue_ (`src/pages/TestListPage.tsx:760`); essay grading through Essays → open assignment → per-row link (`src/pages/EssayBuilderPage.tsx:649`).
- The Dashboard's _Needs grading_ widget only counts essay submissions (`src/pages/Dashboard.tsx:220`); tests waiting for manual marking don't appear. Its "see all" link and the _Needs grading_ stat tile both go to `/rubrics` (`Dashboard.tsx:594`, `:732`), which isn't a list of work to grade.
- Ungraded tests and essays reach the notification bell only once they are overdue (`src/utils/pendingGrading.ts`, threshold days).

**Proposal:** a "To grade" view (a Dashboard section or its own route) that lists everything handed in and not yet graded — rubric grades, essay submissions, tests needing manual marking, open moderation — each linking straight into the right grading screen. Point the Dashboard tile and "see all" at it. This fits naturally with #1471 (fold Activity Dashboard into Dashboard), whose assessments × classes matrix already shows per-class progress.

### N6. Sidebar grouping

The two-tier rail shows only the active domain's items, so a teacher has to guess the domain before seeing the item. Several items sit in a domain that doesn't describe them (`src/components/Layout/Sidebar.tsx:114-199`):

| Item                                   | Current domain | Why it's hard to find                                                                               |
| -------------------------------------- | -------------- | --------------------------------------------------------------------------------------------------- |
| Flashcards, News flashes               | Assessments    | Practice and announcements, not assessments                                                         |
| Marketplace                            | Assessments    | Sharing/library content                                                                             |
| Moderation                             | Assessments    | Grading follow-up, sits apart from the grading it moderates                                         |
| Messages                               | Students       | Related to Notifications, which is in Insights                                                      |
| Notifications                          | Insights       | Not an insight; duplicates the bell — #1469                                                         |
| CEFR / Grammar / Vocabulary overview   | Students       | Three items for one idea — #1468                                                                    |
| Activity dashboard                     | Overview       | Overview is a two-item domain — #1471                                                               |
| Comments / Question bank / Attachments | Library        | Three thin pages — #1470; comment bank also opens from Settings → Teaching (`SettingsPage.tsx:845`) |
| Essays, Live writing                   | Assessments    | Parallel stacks — #1472                                                                             |

**Proposal:** treat #1468–#1472 as one IA change rather than five, and land on a structure along these lines:

- **Home** — Dashboard (with To grade, N1, and the activity matrix, #1471)
- **Create** — Rubrics, Tests, Writing (essays + live, #1472), Flashcards, News flashes
- **Grade** — To grade, Moderation
- **Students** — Roster, Progress (CEFR/grammar/vocabulary tabs, #1468), Messages (with notifications folded in, #1469)
- **Insights** — Statistics, Export
- **Library** — one page with Comments / Questions / Attachments / Marketplace tabs (#1470)

On desktop, consider showing all groups expanded in the sub-panel (headings, not a rail) so nothing is hidden behind a domain click; keep the rail for narrow widths.

### N2. Command palette has no pages or actions

Ctrl/Cmd-K searches eight entity types — rubrics, tests, students, classes, essays, grades, flashcard decks, news flashes (`src/utils/globalSearch.ts:30-31`). Typing "export", "moderation", "grade scales", "statistics", "settings" or "new test" returns nothing. #890 asked for "actions, not only navigation" and was closed without them. Two results also land on a generic page: a class opens `/students` without selecting that class (`globalSearch.ts:420`), and a news flash opens the `/news-flashes` list rather than the item (`:453`).

**Proposal:** add a static "Pages" group (every sidebar item, Settings sections, Docs tabs) and an "Actions" group (new rubric / test / essay / live session, grade _rubric_, open _student_'s portal preview). It's the cheapest way to make every feature findable by name, and it works offline.

---

## B. Dead ends and broken hand-offs

### N3. Standards integration dead end

The rubric builder's standards picker says "Paste the key in **Settings → Standards Integration**" and its button navigates to `/settings` (`src/pages/RubricBuilder.tsx:2354`, `:2367`). The tests score sheet shows the same message (`tests.standards_api_key_required`, `ScoreSheetColumnsModal.tsx:283`). There is no Standards Integration section in Settings: it lives on the Admin page, Integrations tab (`src/pages/AdminPage.tsx:1500`), which a non-admin teacher in cloud mode can't open (`canOpenAdmin`, `src/utils/userRole.ts:22`). A teacher following the instructions finds nothing.

**Proposal:** link admins to `/admin?tab=integrations` (needs N7) and tell non-admins to ask their administrator; fix the copy in all five locales.

### N4. Grading forgets where you came from

_Back_ and _Save & finish_ on the grading screen always go to the rubric's grading queue (`queueBackPath`, `src/pages/GradeStudent.tsx:485`). Teachers arrive there from the Dashboard's _Needs grading_ list, a student profile, an essay assignment's results, the test score sheet and search; all of them are dropped into a rubric queue they didn't come from.

**Proposal:** carry the origin (`location.state.from` or a `?from=` param) and return there, falling back to the queue. The same pattern helps test results (`/tests/:testId/results/:studentTestId`) and the speaking session.

### N5. Grading modes are scattered

A rubric can be graded five ways — one by one, comparatively, as a group, in a speaking session, or as a student self-assessment — but they are offered in different places:

- The rubric card (`src/components/Rubric/RubricCard.tsx:308-383`) makes **Edit rubric** the primary button. Grading is four equal secondary buttons (Grade students, Compare, Group grade, Speaking) plus three unlabeled icons (peer review, statistics, export). The Speaking launcher renders only when the active class has students (`:340`), so with no class selected it isn't there at all. Self-assessment isn't on the card.
- The grading queue (`src/pages/RubricGradingQueuePage.tsx:339-375`) links to edit, peer review, statistics and export, but not to comparative, group or speaking grading. Once a teacher opens _Grade students_, switching mode means going back to the rubric list.
- Self-assessment (`/rubrics/:id/self-assess/:studentId`) is linked only from the student profile; speaking (`/speaking/:rubricId/:studentId`) only from the rubric card and the student profile.
- Comparative grading with no active class uses the literal class id `all` (`src/pages/RubricList.tsx:530`).

**Proposal:** make **Grade** the card's primary action, opening the queue; give the queue a mode switcher (One by one · Compare · Group · Speaking · Self-assessment) with the class picker in the queue. Label the icon-only buttons or move them into a "More" menu with text.

---

## C. Deep linking

### N7. Tabs that aren't in the URL

These pages keep their tab in component state only, so the tab can't be linked to, a refresh resets it and the browser's Back button leaves the page instead of the tab:

| Page                    | Tabs                                                                    | Where                                  |
| ----------------------- | ----------------------------------------------------------------------- | -------------------------------------- |
| Settings                | General, Teaching, Administration                                       | `src/pages/SettingsPage.tsx:103`       |
| Admin                   | Users, Schools, Database, Integrations, Data, Retention, Audit, Archive | `src/pages/AdminPage.tsx:2258`         |
| Docs                    | 9 tabs incl. Route map                                                  | `src/pages/DocsPage.tsx:65`            |
| Student portal          | Home, Assignments, Feedback, Progress                                   | `src/pages/StudentPortalPage.tsx:248`  |
| Student profile (inner) | Overview, Portfolio                                                     | `src/pages/StudentProfilePage.tsx:128` |

The student workspace, test score sheet and test grading queue already use `?tab=` (`src/utils/studentTabs.ts`). Following that pattern unblocks N3 (link to Admin → Integrations), lets the rubric builder open Settings → Teaching → Grade scales, lets a message notification open the portal's Feedback tab, and lets Docs link to a specific topic.

---

## D. Hub pages and cross-links

### N8. Dashboard shortcuts

- _Quick actions_ are Create rubric, Add student and Upload attachment (`src/pages/Dashboard.tsx:1009-1031`). There's no New test, New essay, Start live session or Grade. _Add student_ opens `/students` without opening the add dialog. _Upload attachment_ is low-value for a home screen.
- The _Class CEFR_ widget (`Dashboard.tsx:959`) has no link to `/cefr-overview`.

**Proposal:** replace the quick actions with New rubric / New test / New essay / Start live session, open the add-student dialog directly (`?add=1` or route state), and link the CEFR widget to the class overview.

### N9. Features reachable from only one place

Inbound links per route (excluding the route table, docs map and tests):

| Route                                   | Only reached from                            | Natural second entry point                             |
| --------------------------------------- | -------------------------------------------- | ------------------------------------------------------ |
| `/rubrics/:id/self-assess/:studentId`   | Student profile                              | Rubric card / grading queue (N5)                       |
| `/grade-comparative/:classId/:rubricId` | Rubric card                                  | Grading queue (N5)                                     |
| `/peer-analytics/:rubricId`             | Peer review roster and view                  | Statistics page with that rubric selected; rubric card |
| `/cefr-overview`                        | Sidebar                                      | Dashboard CEFR widget, Statistics                      |
| `/comments`                             | Sidebar (and a modal in Settings → Teaching) | Grading screen's comment panel ("Manage…")             |
| `/marketplace`                          | Sidebar                                      | Rubric list "New rubric" chooser, test list            |
| `/activity-dashboard`                   | Sidebar                                      | Dashboard (#1471)                                      |
| `/news-flashes`                         | Sidebar                                      | Dashboard, Messages                                    |
| `/tests/:testId/grade`                  | Results modal on test list, score sheet      | Test card, To grade (N1)                               |
| Export templates (Settings → Teaching)  | Settings                                     | Export page, next to the template picker               |
| Grade scales (Settings → Teaching)      | Settings                                     | Rubric builder's grade-scale picker                    |

---

## E. URLs

### N10. Inconsistent URL hierarchy

Rubric sub-views are partly nested under `/rubrics/:id` and partly top-level:

- nested: `/rubrics/:rubricId/grade`, `/grade/:studentId`, `/peer-review`, `/peer-review/:studentId`, `/self-assess/:studentId`
- top-level: `/peer-analytics/:rubricId`, `/grade-comparative/:classId/:rubricId`, `/speaking/:rubricId/:studentId`

The sidebar needs extra `matchPrefixes` for the top-level ones, and a breadcrumb ("Rubrics › Essay rubric › Compare") can't be derived from the URL. Parameter names also drift: `/tests/:id` and `/tests/:id/scores` next to `/tests/:testId/grade`; `/essays/:teacherKey` next to `/essays/:assignmentId/monitor`, which is actually given a teacher key (`src/pages/EssayListPage.tsx:426`) — the Docs route map repeats the wrong name.

**Proposal:** move the three to `/rubrics/:id/peer-analytics`, `/rubrics/:id/compare/:classId?`, `/rubrics/:id/speaking/:studentId` with redirects from the old paths; rename params consistently. With a regular hierarchy, a breadcrumb in the topbar (which today shows only a title) becomes cheap and helps on the deepest screens: grading, test results, essay monitor.

---

## F. Student side

### N11. Student portal

- Grades are split: _Grade history_ and _CEFR_ are on the Progress tab, _Rubric grades_ (the detailed feedback) on the Feedback tab (`SECTION_TAB`, `src/pages/StudentPortalPage.tsx:146-161`).
- Marked essays live on a separate route, `/portal/:studentId/marks`, linked from one component (`MarkedEssaysLink`).
- The active tab isn't in the URL (N7), so a notification or teacher link can't open a specific tab.

**Proposal:** put all grade views under one tab (Feedback: rubric grades + marked essays + peer reviews + messages; Progress: CEFR, learning path, trends), and add `?tab=`.

---

## G. Smaller labelling issues

### N12. Smaller labelling issues

- "Privacy & AVG" in the sidebar footer is hard-coded English (`Sidebar.tsx:323`), against the i18n rule.
- Grammar overview and Vocabulary share the `Languages` icon (`Sidebar.tsx:166-167`); Admin and Privacy share `Shield`.
- Cloud-only pages (Marketplace and, depending on the feature, Messages and Moderation) stay in the sidebar in local mode and only explain themselves after a click. A small "needs cloud" marker, or hiding them, would save a dead click.
- "Moderation" doesn't say what it is to a teacher who hasn't used co-grading; "Second marking" or "Grade disputes" would read faster in the sidebar.

---

## Mapping to existing issues

| Issue                                                                                 | Status in this audit                                                                                 |
| ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| [#1467](https://github.com/NesiciCoding/RubricMaker/issues/1467) student profile tabs | Done; uses `?tab=`, which is the pattern N7 asks the other tabbed pages to adopt                     |
| [#1468](https://github.com/NesiciCoding/RubricMaker/issues/1468) Progress page        | Part of N6; also gives the Dashboard CEFR widget (N8) a target                                       |
| [#1469](https://github.com/NesiciCoding/RubricMaker/issues/1469) notifications        | Part of N6; Messages and Notifications currently sit in two different domains                        |
| [#1470](https://github.com/NesiciCoding/RubricMaker/issues/1470) Library page         | Part of N6; should also absorb the Settings → Teaching comment-bank entry and could take Marketplace |
| [#1471](https://github.com/NesiciCoding/RubricMaker/issues/1471) Activity dashboard   | Part of N6; the natural place for the To grade view (N1)                                             |
| [#1472](https://github.com/NesiciCoding/RubricMaker/issues/1472) Writing list         | Part of N6; lower priority than N1–N5                                                                |
| [#890](https://github.com/NesiciCoding/RubricMaker/issues/890) command palette        | Closed without pages/actions — N2 is the follow-up                                                   |
| [#200](https://github.com/NesiciCoding/RubricMaker/issues/200) rail highlight         | Fixed; N10's URL cleanup would let the extra `matchPrefixes` go                                      |

New findings are filed as [#1507](https://github.com/NesiciCoding/RubricMaker/issues/1507)–[#1517](https://github.com/NesiciCoding/RubricMaker/issues/1517) and tracked, together with #1468–#1472, in [#1518](https://github.com/NesiciCoding/RubricMaker/issues/1518).
