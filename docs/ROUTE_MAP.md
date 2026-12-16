# Route map and click-through paths (December 2026)

This is every route in `src/App.tsx` and `src/main.tsx`, and every in-page link between them. It reflects the navigation fixes in #1507–#1517 (see [NAVIGATION_AUDIT_2026-12.md](NAVIGATION_AUDIT_2026-12.md)), the follow-up fixes for gaps this map found (section 7), and the page merges in #1468–#1472: _Progress_, _Library_, _Writing_, the dashboard's _Activity_ tab and the notification bell as the one feed, and the clean-up in #1523–#1530: second marking on the grading screen, one CEFR self-assessment under the student, _To grade_ as the one work list, student pages that lead back to the portal, and administration in one place. Use it to look for a connection you expect and don't find. Section 7 lists the gaps the map found and how each was fixed; section 8 the naming conventions kept on purpose.

How the charts were built:

- The routes come from the router.
- The arrows come from every `navigate(…)`, `<Link to>`, `href="#/…"` and path helper in `src/`: `gradeStudentPath`, `comparePath`, `speakingPath`, `selfAssessPath`, `secondMarkingPath`, `peerReviewPath`, `peerAnalyticsPath`, `toGradePath`, `adminPath`, `studentTabPath`, `teachingSettingsPath` and `docsHref`.
- A link inside a modal, card or toast is drawn from the page that shows it.
- _Back_ buttons that use browser history (`navigate(-1)`, or `useGoBack` when the URL has no `?from=`) are left out, because they go wherever you came from.

How to read them:

- A solid arrow is a button or link on the page.
- A dotted arrow is a redirect, a copied link, or a _Back_ that returns to the page that opened the screen (`?from=`).
- ☁ marks pages that need a cloud connection. In local mode the sidebar marks them too.
- Each chart covers one task, so a page can appear in several charts. The [route index](#6-route-index) lists every route with the charts it appears in.

The sidebar, the command palette (Ctrl/Cmd+K) and the notification bell reach the pages in chart 1 from anywhere. So does the route map in the in-app docs (`/docs?section=route-map`): every path in it without a `:parameter` is a link. Charts 2–5 show only the links _inside_ pages, so a missing arrow there is a click a teacher can only make through the sidebar or the palette.

1. [Global navigation](#1-global-navigation): [sidebar and bell](#1a-sidebar-and-notification-bell), [command palette](#1b-command-palette-ctrlcmdk), [old paths of merged pages](#1c-old-paths-of-merged-pages)
2. [Grading](#2-grading): [ways in](#2a-ways-into-grading), [rubric grading modes](#2b-rubric-grading-modes), [peer review](#2c-peer-review), [old paths](#2d-old-paths), [test grading](#2e-test-grading)
3. [Building and assigning](#3-building-and-assigning): [rubrics](#3a-rubrics), [tests](#3b-tests-and-the-question-bank), [essays and live writing](#3c-essays-and-live-writing), [flashcards and the library](#3d-flashcards-vocabulary-and-the-library)
4. [Students and insights](#4-students-and-insights)
5. [Students and public links](#5-students-and-public-links)
6. [Route index](#6-route-index)
7. [Gaps fixed](#7-gaps-fixed)
8. [Conventions kept](#8-conventions-kept)

## 1. Global navigation

### 1a. Sidebar and notification bell

```mermaid
flowchart TB
    SB{{Sidebar}}
    BELL{{Notification bell}}
    NF404["* (page not found)"]

    subgraph OV[Dashboard]
        D["/ Dashboard (?tab=activity)"]
    end
    subgraph AS[Assessments]
        TG["/to-grade (badge: the same count as the bell)"]
        R["/rubrics"]
        T["/tests"]
        E["/essays (Writing)"]
        L["/live ☁ (Writing tab)"]
        F["/flashcards"]
        NF["/news-flashes"]
        MP["/marketplace ☁"]
    end
    MOD["/second-marking"]
    subgraph STU[Students]
        S["/students"]
        PRG["/progress (?tab=grammar · vocabulary, ?class=)"]
        MSG["/messages"]
    end
    subgraph INS[Insights]
        ST["/statistics"]
        EX["/export"]
    end
    subgraph LIB[Library]
        LB["/library (?tab=questions · attachments)"]
    end
    subgraph FT[Footer]
        SET["/settings"]
        DOC["/docs (?section= for the current page)"]
        ADM["/admin (admins, ?tab=backup …)"]
        PRIV["/privacy"]
    end

    SB --> OV
    SB --> AS
    SB --> STU
    SB --> INS
    SB --> LIB
    SB --> FT

    E <-->|"Writing toggle"| L

    BELL -->|"unread message, Open messages"| MSG
    BELL -->|"To grade row (overdue work can be snoozed)"| TG
    TG -->|"disputed second marks"| MOD

    DOC -.->|"route map: every path without a :parameter"| SB
    NF404 --> D
    NF404 --> R
    NF404 --> S
    NF404 --> DOC
```

### 1b. Command palette (Ctrl/Cmd+K)

Besides everything below, the palette opens every sidebar page in 1a by name, and every tab of a merged page by its old name (_CEFR overview_, _Question bank_, _Activity dashboard_, _Live writing_ …). _Notifications_ opens the bell.

```mermaid
flowchart LR
    PAL{{"Command palette"}}
    NEW["/rubrics/new · /tests/new · /essays/new · /live/new"]
    SETS["/settings?tab=teaching#settings-standards<br/>…#settings-grade-scales · …#settings-export-templates"]
    FT["/settings · /docs · /privacy · /admin"]
    SP["/students/:id"]
    ITEM["/rubrics/:rubricId · /tests/:testId<br/>/essays/:teacherKey · /flashcards/:id"]
    GS["/rubrics/:rubricId/grade/:studentId"]
    NFE["/news-flashes?edit=:id"]
    S["/students"]
    MOD["/second-marking"]

    PAL -->|"actions: create"| NEW
    PAL -->|"settings sections"| SETS
    PAL -->|"footer pages"| FT
    PAL -->|"search: student"| SP
    PAL -->|"search: rubric, test, essay, deck"| ITEM
    PAL -->|"search: grade"| GS
    PAL -->|"search: news flash"| NFE
    PAL -.->|"search: class (sets the active class)"| S
    PAL -->|"Second marking"| MOD
```

### 1c. Old paths of merged pages

Pages that became tabs keep their old address as a redirect, so bookmarks and shared links still work. The old link's query is kept (`/attachments?rubric=&student=` still preselects).

```mermaid
flowchart LR
    OCO["/cefr-overview"] -.->|redirect| PRG["/progress"]
    OGO["/grammar-overview"] -.->|redirect| PRGG["/progress?tab=grammar"]
    OV["/vocabulary"] -.->|redirect| PRGV["/progress?tab=vocabulary"]
    OCB["/comments"] -.->|redirect| LB["/library"]
    OQB["/question-bank"] -.->|redirect| LBQ["/library?tab=questions"]
    OAT["/attachments"] -.->|redirect| LBA["/library?tab=attachments"]
    OACT["/activity-dashboard"] -.->|redirect| ACT["/ Dashboard, ?tab=activity"]
    ON["/notifications"] -.->|"redirect, opens the bell"| MSG["/messages"]
```

## 2. Grading

### 2a. Ways into grading

Every way to open one student's rubric grade, and where the grading screen leads. _Back_ returns to the page that opened the screen when the URL has `?from=`, and to the rubric's queue otherwise.

```mermaid
flowchart LR
    subgraph INBOX[Inboxes]
        D["/ Dashboard"]
        TG["/to-grade"]
        BELL{{"Notification bell"}}
        MOD["/second-marking"]
    end
    subgraph RUB[Rubric pages]
        R["/rubrics"]
        RB["/rubrics/:rubricId"]
        RQ["/rubrics/:rubricId/grade"]
    end
    subgraph WORK[Students and work]
        S["/students"]
        SP["/students/:id"]
        ESB["/essays/:teacherKey"]
    end
    GS[["/rubrics/:rubricId/grade/:studentId"]]
    GSM[["/rubrics/:rubricId/grade/:studentId?secondMarker= (second marking)"]]
    subgraph OUT[From the grading screen]
        AT["/library?tab=attachments"]
        CB["/library (Comments)"]
        ORIGIN(("page it was opened from"))
    end

    D -->|"Needs grading, View queue"| TG
    D -->|"a waiting student, recent grade"| GS
    TG -->|"an essay"| GS
    TG -->|"disputed second marks"| MOD
    BELL -->|"To grade row"| TG
    MOD --> GS
    R -->|"Grade students"| RQ
    RB --> RQ
    R -->|"group grading"| GS
    RB -->|"first graded student"| GS
    RQ --> GS
    S -->|"last rubric"| GS
    SP -->|"Edit grade"| GS
    ESB -->|"a hand-in"| GS

    GS -->|"next student"| GS
    GS -->|"Co-grade: a colleague"| GSM
    GSM -->|"Save & next"| GSM
    GSM -->|"banner"| MOD
    GS -->|"attachments panel"| AT
    GS -->|"comment bank modal (new tab)"| CB
    GS -.->|"Back (?from=)"| ORIGIN
    GS -.->|"Back, no ?from="| RQ
```

### 2b. Rubric grading modes

Comparing a class, speaking and the CEFR self-assessment. Each goes _Back_ to `?from=`, which every page that opens it passes. The CEFR self-assessment lives under the student and is opened on the teacher's device; the rubric self-assessment a student fills in the portal shows under the grade, on the grading screen and in the student profile's history.

```mermaid
flowchart LR
    R["/rubrics"]
    RQ["/rubrics/:rubricId/grade (mode bar)"]
    SP["/students/:id"]
    CMP["/rubrics/:rubricId/compare (pick class)"]
    CMPC["/rubrics/:rubricId/compare/:classId"]
    SPK["/rubrics/:rubricId/speaking/:studentId"]
    SA["/students/:id/self-assess/:rubricId (CEFR)"]

    R --> CMP
    R -->|"active class set"| CMPC
    RQ --> CMP
    CMP --> CMPC
    R --> SPK
    RQ --> SPK
    SP --> SPK
    RQ --> SA
    SP -->|"CEFR self-assessment on this device"| SA
```

### 2c. Peer review

The peer review view also goes _Back_ to `?from=`. It always shows one reviewer's review: there are no self-reviews, and an old link without a reviewer opens the grading screen. The roster assigns reviewers within each class; students then write their reviews in the portal (chart 5), and the roster's _Read_ opens a sent review in the peer review view. Second marks are not peer reviews: they stay out of the roster, the peer analytics and the portal.

```mermaid
flowchart LR
    R["/rubrics"]
    RB["/rubrics/:rubricId"]
    RQ["/rubrics/:rubricId/grade (mode bar)"]
    GS["/rubrics/:rubricId/grade/:studentId"]
    GSM["/rubrics/:rubricId/grade/:studentId?secondMarker="]
    ST["/statistics"]
    PRR["/rubrics/:rubricId/peer-review (roster)"]
    PRV["/rubrics/:rubricId/peer-review/:studentId"]
    PA["/rubrics/:rubricId/peer-analytics"]

    R --> PRR
    RB --> PRR
    RQ --> PRR
    PRR -->|"a reviewer, or Read on an assigned review"| PRV
    PRR -->|"Grade"| GS
    PRV -.->|"old link without a reviewer"| GS
    PRV -.->|"old link to a colleague's second mark"| GSM
    PRR --> PA
    PRV --> PA
    ST -->|"peer reviews exist"| PA
    PRR -->|"back to grading"| RQ
    PRR -->|"edit the rubric"| RB
```

### 2d. Old paths

Links saved before the rubric screens moved under `/rubrics/:rubricId/`, before the CEFR self-assessment moved under the student, and before _Second marking_ got its own path still work: they redirect, keeping the query string and hash.

```mermaid
flowchart LR
    OLD1["/grade-comparative/:classId/:rubricId"] -.->|redirect| CMPC["/rubrics/:rubricId/compare/:classId"]
    OLD2["/speaking/:rubricId/:studentId"] -.->|redirect| SPK["/rubrics/:rubricId/speaking/:studentId"]
    OLD3["/peer-analytics/:rubricId"] -.->|redirect| PA["/rubrics/:rubricId/peer-analytics"]
    OLD4["/rubrics/:rubricId/self-assess/:studentId"] -.->|redirect| SA["/students/:id/self-assess/:rubricId"]
    OLD5["/moderation"] -.->|redirect| MOD["/second-marking"]
```

### 2e. Test grading

```mermaid
flowchart LR
    D["/ Dashboard"]
    TG["/to-grade"]
    BELL{{"Notification bell"}}
    TL["/tests"]
    TB["/tests/:testId (builder)"]
    TGQ["/tests/:testId/grade"]
    TR["/tests/:testId/results/:studentTestId"]
    TS["/tests/:testId/scores"]
    SP["/students/:id"]
    FD["/flashcards/:id"]
    SETT["/settings?tab=teaching#settings-standards"]
    ORIGIN(("page it was opened from"))

    D -->|"Needs grading tile"| TG
    TG -->|"a student's answers"| TR
    TG -->|"test group header"| TGQ
    BELL -->|"To grade row"| TG
    TL -->|"Grade queue (once handed in)"| TGQ
    TL --> TR
    TL -->|"score sheet, ?tab=analysis"| TS
    TGQ --> TS
    TGQ --> TL
    TR -->|"?view=student"| TGQ
    TR --> TS
    TR --> TB
    TR --> SP
    TR -->|"review deck toast: Open"| FD
    TR -.->|"Back (?from=)"| ORIGIN
    TS --> TGQ
    TS --> TB
    TS --> TL
    TS -->|"review deck toast: Open"| FD
    TS -->|"standards columns: no key"| SETT
```

## 3. Building and assigning

### 3a. Rubrics

```mermaid
flowchart LR
    D["/ Dashboard"]
    R["/rubrics"]
    RN["/rubrics/new"]
    RB["/rubrics/:rubricId"]
    MP["/marketplace ☁ (?kind=rubric)"]
    RPV["/preview/:code (public)"]
    RIM["/rubrics/import/:code"]
    SETT["/settings?tab=teaching<br/>(grade scales, standards key)"]
    RQ["/rubrics/:rubricId/grade"]
    ST["/statistics?rubric="]
    EX["/export?rubric="]

    D -->|"quick action"| RN
    D -->|"Rubrics card"| R
    R --> RN
    R -->|"open, duplicate"| RB
    R --> MP
    RN --> RB
    RPV --> RIM
    RIM --> RB
    RIM -->|cancel| RPV
    RB -->|duplicate| RB
    RB --> SETT
    RB --> RQ
    RB --> ST
    RB --> EX
    R --> ST
    R --> EX
    RQ --> ST
    RQ --> EX
    EX -->|"no graded students yet"| RQ
```

### 3b. Tests and the question bank

```mermaid
flowchart LR
    D["/ Dashboard"]
    TL["/tests"]
    TN["/tests/new"]
    TB["/tests/:testId"]
    TM["/tests/:testId/monitor ☁"]
    TS["/tests/:testId/scores"]
    MP["/marketplace ☁ (?kind=test)"]
    QB["/library?tab=questions"]
    FD["/flashcards/:id"]
    TEST["/test/:code (student)"]

    D -->|"quick action"| TN
    TL --> TN
    TL -->|"open, duplicate, import"| TB
    TL --> TM
    TL --> TS
    TL --> MP
    TL -.->|"assign: copy each student's link"| TEST
    QB -->|"Build a test"| TN
    TN --> TB
    TB --> TL
    TB -->|"seed a deck from a section"| FD
    FD -->|"generate questions from a deck"| QB
```

### 3c. Essays and live writing

```mermaid
flowchart LR
    D["/ Dashboard"]
    E["/essays (Writing)"]
    EN["/essays/new"]
    ESB["/essays/:teacherKey"]
    EM["/essays/:teacherKey/monitor ☁"]
    EP["/essays/:teacherKey/monitor/project/:studentId"]
    GS["/rubrics/:rubricId/grade/:studentId"]
    ESSAY["/essay/:code (student)"]
    L["/live ☁ (Writing tab)"]
    LN["/live/new"]
    LS["/live/:sessionId"]
    LP["/live/:sessionId/project"]
    MP["/marketplace ☁"]
    SP["/students/:id"]

    D -->|"quick action"| EN
    E --> EN
    E --> ESB
    E --> EM
    EN --> ESB
    ESB --> EM
    ESB --> E
    ESB -->|"a hand-in"| GS
    ESB -.->|"copy each student's link"| ESSAY
    EM -->|projector| EP
    EP --> EM
    E <-->|"Writing toggle"| L

    D -->|"quick action"| LN
    L --> LN
    L --> LS
    LN --> LS
    LS --> L
    LS --> LP
    LP --> LS
    LS -->|"finals table"| SP
    MP -->|"use a live prompt"| LN
```

### 3d. Flashcards, vocabulary and the library

```mermaid
flowchart LR
    D["/ Dashboard"]
    F["/flashcards"]
    FD["/flashcards/:id"]
    V["/progress?tab=vocabulary"]
    QB["/library?tab=questions"]
    TN["/tests/new"]
    CB["/library (Comments)"]
    TG["/to-grade"]
    GS["/rubrics/:rubricId/grade/:studentId"]
    NF["/news-flashes (?new=1, ?edit=)"]
    MSG["/messages"]
    TB["/tests/:testId"]
    RB["/rubrics/:rubricId"]
    SP["/students/:id"]
    SET["/settings"]
    ADM["/admin (?tab=backup: backup and restore, role reference)"]
    AT["/library?tab=attachments"]

    F --> FD
    F --> V
    FD --> F
    FD --> QB
    FD --> SP
    V --> F
    V --> FD
    V --> SP
    QB -->|"Build a test"| TN
    CB <-->|"Library tabs"| QB
    QB <-->|"Library tabs"| AT

    GS -->|"comment bank modal (new tab)"| CB
    CB -->|"Use while grading"| TG
    GS -->|"attachments panel"| AT

    D -->|"quick action"| NF
    MSG --> NF
    NF -->|"linked deck"| FD
    NF -->|"linked test"| TB
    NF -->|"linked rubric"| RB

    SET -->|"Administration: Backup & restore, Open the admin dashboard"| ADM
    ADM -->|"Admin password (?tab=administration)"| SET
    SET -->|"restart the tour"| D
```

## 4. Students and insights

```mermaid
flowchart LR
    D["/ Dashboard"]
    ACT["/?tab=activity (Activity tab)"]
    S["/students (?add=1)"]
    SP["/students/:id (?tab=cefr · path · grammar, ?view=)"]
    SCO["/students/:id/cefr-overview"]
    SLP["/students/:id/learning-path"]
    SGO["/students/:id/grammar-overview"]
    CO["/progress (CEFR tab, ?class=)"]
    GO["/progress?tab=grammar"]
    V["/progress?tab=vocabulary"]
    F["/flashcards"]
    FD["/flashcards/:id"]
    R["/rubrics"]
    RB["/rubrics/:rubricId"]
    TB["/tests/:testId"]
    ESB["/essays/:teacherKey"]
    ST["/statistics"]
    EX["/export"]
    PA["/rubrics/:rubricId/peer-analytics"]
    POR["/portal/:studentId (preview)"]

    D -->|"class snapshot"| SP
    D -->|"Class CEFR card"| CO
    D -->|"Students card, add student"| S
    D -->|"Export card"| EX
    D <-->|"Overview · Activity tabs"| ACT
    S --> SP
    SCO -.->|redirect| SP
    SLP -.->|redirect| SP
    SGO -.->|redirect| SP

    SP -->|"CEFR tab"| V
    SP -->|"learning path tab"| FD
    SP -->|"learning path tab"| RB
    SP -->|"learning path tab"| TB
    SP --> F
    SP -->|"Grammar tab"| GO
    SP -->|"student portal preview"| POR

    CO --> SP
    GO --> SP
    V --> SP
    CO <-->|"Progress tabs, class kept"| GO
    GO <-->|"Progress tabs, class kept"| V

    ACT --> R
    ACT --> RB
    ACT --> TB
    ACT --> ESB

    ST --> SP
    ST --> CO
    ST --> PA
    ST --> EX
```

## 5. Students and public links

A student who signs in only ever sees the portal routes: every other path redirects to their own portal. The two student pages inside the teacher app (the peer review view and the CEFR self-assessment) are opened by the teacher on their own device; there is no link to copy for them. A student reviews a classmate in the portal instead, once the teacher has assigned reviewers on the peer review roster: _Assignments_ lists the reviews to write, and released reviews of their own work appear under _Grades & feedback_. A student working at home self-assesses in the portal itself (the self-assessment button on a graded rubric under _Grades & feedback_), which needs no route of its own.

Every student task page leads back: the portal opens tests and essays with `?from=` naming its _Assignments_ tab, so handing in a test and the essay's _Exit_ return there. The start page (`/`) is the portal for a signed-in student and the landing page otherwise; it is where the feedback page, an essay opened from a shared link, and the invalid-link screens send the student. Inside Safe Exam Browser none of these links apply: the exam config lets the browser open any page of the app but never quit, so a link into the app would strand the student. There the essay has no _Exit_, the invalid-link screens offer _Quit Safe Exam Browser_ instead of _Go to the start page_, and handing in quits the browser; the chart draws these exits as _Safe Exam Browser quits_.

```mermaid
flowchart LR
    SP["/students/:id (teacher)"]
    TEACH{{"teacher shares a code or link"}}

    subgraph PORTAL["Student portal"]
        POR["/portal/:studentId (?tab=home · assignments · feedback · progress)"]
        MARKS["/portal/:studentId/marks"]
        PFC["/portal/:studentId/flashcards/:deckId"]
        PPR["/portal/:studentId/peer-review/:assignmentId"]
    end

    ESSAY["/essay/:code"]
    TEST["/test/:code"]
    FB["/feedback/:code"]
    PRV["/preview/:code"]
    RIM["/rubrics/import/:code (teacher)"]
    JOIN["/join"]
    JOINC["/join/:code"]
    LP["/live/:sessionId/project"]
    PRIV["/privacy"]
    HOME["/ (start page: the portal when signed in, else the landing page)"]
    SEBQ(("Safe Exam Browser quits"))
    PRVW["/rubrics/:rubricId/peer-review/:studentId"]
    SA["/students/:id/self-assess/:rubricId"]

    SP --> POR
    TEACH --> POR
    TEACH --> ESSAY
    TEACH --> TEST
    TEACH --> FB
    TEACH --> PRV
    TEACH --> JOINC
    TEACH -->|"on the classroom screen"| LP

    POR -->|"Assignments: an essay (?from=)"| ESSAY
    POR -->|"Assignments: a test (?from=)"| TEST
    TEST -.->|"after hand-in: Back to the portal"| POR
    TEST -->|"invalid link: Go to the start page"| HOME
    ESSAY -.->|"Exit"| POR
    ESSAY -.->|"Exit, opened from a shared link"| HOME
    ESSAY -->|"invalid link: Go to the start page"| HOME
    TEST -->|"in Safe Exam Browser: hand-in, Quit on a locked or invalid-link screen"| SEBQ
    ESSAY -->|"in Safe Exam Browser: hand-in, Quit on a locked or invalid-link screen (no Exit)"| SEBQ
    FB -->|"Go to the start page"| HOME
    POR -->|"Grades & feedback"| MARKS
    POR -->|"Assignments, news flash"| PFC
    POR -->|"Assignments: a peer review to write"| PPR
    PPR -.->|"Back or Send (?tab=assignments)"| POR
    POR -->|"live writing join"| JOINC
    POR --> PRIV
    MARKS -.->|"Back (?tab=feedback)"| POR
    PFC --> POR
    JOIN --> JOINC
    PRV --> RIM
    FB -->|"invalid or expired link: Go to the start page"| HOME
    PRV -->|"invalid or expired link: Go to the start page"| HOME
    HOME --> PRIV

    TEACH -->|"on a teacher's device"| PRVW
    SP -->|"on the teacher's device"| SA
```

## 6. Route index

Every route the router knows, and the charts it appears in. `src/__tests__/routeMapDoc.test.ts` fails when a route in `src/App.tsx` or `src/main.tsx` is missing from this table or from every chart, or when the table lists a route that no longer exists.

| Route                                            | Charts                               | Notes                         |
| ------------------------------------------------ | ------------------------------------ | ----------------------------- |
| `*`                                              | 1a                                   |                               |
| `/`                                              | 1a, 1c, 2a, 2e, 3a, 3b, 3c, 3d, 4, 5 |                               |
| `/activity-dashboard`                            | 1c                                   | redirect                      |
| `/admin`                                         | 1a, 1b, 3d                           |                               |
| `/attachments`                                   | 1c                                   | redirect                      |
| `/cefr-overview`                                 | 1c                                   | redirect                      |
| `/comments`                                      | 1c                                   | redirect                      |
| `/docs`                                          | 1a, 1b                               |                               |
| `/essay/:code`                                   | 3c, 5                                | public, outside the app shell |
| `/essays`                                        | 1a, 3c                               |                               |
| `/essays/:teacherKey`                            | 1b, 2a, 3c, 4                        |                               |
| `/essays/:teacherKey/monitor`                    | 3c                                   |                               |
| `/essays/:teacherKey/monitor/project/:studentId` | 3c                                   |                               |
| `/essays/new`                                    | 1b, 3c                               |                               |
| `/export`                                        | 1a, 3a, 4                            |                               |
| `/feedback/:code`                                | 5                                    | public, outside the app shell |
| `/flashcards`                                    | 1a, 3d, 4                            |                               |
| `/flashcards/:id`                                | 1b, 2e, 3b, 3d, 4                    |                               |
| `/grade-comparative/:classId/:rubricId`          | 2d                                   | redirect                      |
| `/grammar-overview`                              | 1c                                   | redirect                      |
| `/join`                                          | 5                                    | public, outside the app shell |
| `/join/:code`                                    | 5                                    | public, outside the app shell |
| `/library`                                       | 1a, 1c, 2a, 3b, 3d                   |                               |
| `/live`                                          | 1a, 3c                               |                               |
| `/live/:sessionId`                               | 3c                                   |                               |
| `/live/:sessionId/project`                       | 3c, 5                                | public, outside the app shell |
| `/live/new`                                      | 1b, 3c                               |                               |
| `/marketplace`                                   | 1a, 3a, 3b, 3c                       |                               |
| `/messages`                                      | 1a, 1c, 3d                           |                               |
| `/moderation`                                    | 2d                                   | redirect                      |
| `/news-flashes`                                  | 1a, 1b, 3d                           |                               |
| `/notifications`                                 | 1c                                   | redirect                      |
| `/peer-analytics/:rubricId`                      | 2d                                   | redirect                      |
| `/portal/:studentId`                             | 4, 5                                 | student portal                |
| `/portal/:studentId/flashcards/:deckId`          | 5                                    | student portal                |
| `/portal/:studentId/marks`                       | 5                                    | student portal                |
| `/portal/:studentId/peer-review/:assignmentId`   | 5                                    | student portal                |
| `/preview/:code`                                 | 3a, 5                                | public, outside the app shell |
| `/privacy`                                       | 1a, 1b, 5                            |                               |
| `/progress`                                      | 1a, 1c, 3d, 4                        |                               |
| `/question-bank`                                 | 1c                                   | redirect                      |
| `/rubrics`                                       | 1a, 2a, 2b, 2c, 3a, 4                |                               |
| `/rubrics/:rubricId`                             | 1b, 2a, 2c, 3a, 3d, 4                |                               |
| `/rubrics/:rubricId/compare`                     | 2b                                   |                               |
| `/rubrics/:rubricId/compare/:classId`            | 2b, 2d                               |                               |
| `/rubrics/:rubricId/grade`                       | 2a, 2b, 2c, 3a                       |                               |
| `/rubrics/:rubricId/grade/:studentId`            | 1b, 2a, 2c, 3c, 3d                   |                               |
| `/rubrics/:rubricId/peer-analytics`              | 2c, 2d, 4                            |                               |
| `/rubrics/:rubricId/peer-review`                 | 2c                                   |                               |
| `/rubrics/:rubricId/peer-review/:studentId`      | 2c, 5                                |                               |
| `/rubrics/:rubricId/self-assess/:studentId`      | 2d                                   | redirect                      |
| `/rubrics/:rubricId/speaking/:studentId`         | 2b, 2d                               |                               |
| `/rubrics/import/:code`                          | 3a, 5                                |                               |
| `/rubrics/new`                                   | 1b, 3a                               |                               |
| `/second-marking`                                | 1a, 1b, 2a, 2d                       |                               |
| `/settings`                                      | 1a, 1b, 2e, 3a, 3d                   |                               |
| `/speaking/:rubricId/:studentId`                 | 2d                                   | redirect                      |
| `/statistics`                                    | 1a, 2c, 3a, 4                        |                               |
| `/students`                                      | 1a, 1b, 2a, 4                        |                               |
| `/students/:id`                                  | 1b, 2a, 2b, 2e, 3c, 3d, 4, 5         |                               |
| `/students/:id/cefr-overview`                    | 4                                    | redirect                      |
| `/students/:id/grammar-overview`                 | 4                                    | redirect                      |
| `/students/:id/learning-path`                    | 4                                    | redirect                      |
| `/students/:id/self-assess/:rubricId`            | 2b, 2d, 5                            |                               |
| `/test/:code`                                    | 3b, 5                                | public, outside the app shell |
| `/tests`                                         | 1a, 2e, 3b                           |                               |
| `/tests/:testId`                                 | 1b, 2e, 3b, 3d, 4                    |                               |
| `/tests/:testId/grade`                           | 2e                                   |                               |
| `/tests/:testId/monitor`                         | 3b                                   |                               |
| `/tests/:testId/results/:studentTestId`          | 2e                                   |                               |
| `/tests/:testId/scores`                          | 2e, 3b                               |                               |
| `/tests/new`                                     | 1b, 3b, 3d                           |                               |
| `/to-grade`                                      | 1a, 2a, 2e, 3d                       |                               |
| `/vocabulary`                                    | 1c                                   | redirect                      |

## 7. Gaps fixed

The first edition of this map found these gaps. They were fixed in the same pull request, and the charts above show the result.

- **Pages only reachable from the sidebar or the palette.** The dashboard links `/activity-dashboard`. The grading screen's attachments panel links `/attachments`, which opens with that rubric and student already chosen (`?rubric=&student=`).
- **Pages with no links out.** Each now has one:
    - `/comments` links to _To grade_, where the bank is used.
    - `/question-bank` links to a new test.
    - `/news-flashes` badges open the linked deck, test or rubric.
    - `/admin` links to Settings → Administration.
- **The in-app route map was not clickable.** In `/docs?section=route-map`, every path without a `:parameter` is now a link.
- **Grading screens without a `?from=` return path.** These four screens now go _Back_ to the page that opened them:
    - comparative grading (also kept through the class picker)
    - speaking
    - self-assessment
    - the peer review view

    Every page that opens them passes `?from=`. Without it, _Back_ still uses browser history.

- Found on the way: _Copy self-assessment link_ on the student profile copied a URL without the `#`, which opened the dashboard instead of the form. It now copies the hash route.
- **Peer review from the student portal** ([#1521](https://github.com/NesiciCoding/RubricMaker/issues/1521)). The roster assigns reviewers within each class, the portal lists them under _Assignments_ and opens `/portal/:studentId/peer-review/:assignmentId`, and the teacher releases each review before the classmate sees it under _Grades & feedback_ (chart 2c, 5).

### Second pass (#1523–#1530)

Redrawing the map with every link in it found these. The charts that looked most tangled (2 and 3) were partly a drawing problem: chart 2 mixed every grading mode, and chart 3 every kind of content, so they are now split by task (2a–2e, 3a–3d). The rest was real, and each finding had an issue:

- **Second marking ran through the student peer review page** ([#1523](https://github.com/NesiciCoding/RubricMaker/issues/1523)). _Co-grade_ now opens the grading screen in second-marking mode (`?secondMarker=`), with a banner naming the colleague and every grading tool. Second marks carry `markerRole: 'second'` instead of being guessed from who saved them (migration 125 marks the older ones), and they stay out of the peer review roster, the peer analytics and the portal (chart 2a, 2c).
- **"Self-assessment" meant three things** ([#1524](https://github.com/NesiciCoding/RubricMaker/issues/1524)). The CEFR can-do self-assessment moved to `/students/:id/self-assess/:rubricId`; the old path redirects. The portal's rubric self-assessment shows under its grade, on the grading screen and in the student profile's history. The peer review page no longer writes self-reviews (chart 2b, 2c, 2d).
- **The copied self-assessment link didn't work for a student** ([#1525](https://github.com/NesiciCoding/RubricMaker/issues/1525)). It is gone: the student profile opens the CEFR self-assessment on the teacher's device, and a student self-assesses a graded rubric in the portal (chart 5).
- **Student task pages didn't lead back to the portal** ([#1526](https://github.com/NesiciCoding/RubricMaker/issues/1526)). Tests and essays opened from the portal return to its _Assignments_ tab; the feedback page, an essay from a shared link and the invalid-link screens offer _Go to the start page_. Inside Safe Exam Browser those exits become _Quit Safe Exam Browser_, and the essay has no _Exit_ (chart 5).
- **Administration lived in two places** ([#1527](https://github.com/NesiciCoding/RubricMaker/issues/1527)). Backup and restore, the sample data and the role reference moved to the _Backup & restore_ tab of `/admin`. Settings → Administration keeps the admin password and links to the admin page (chart 3d).
- **Three inboxes for the same work** ([#1528](https://github.com/NesiciCoding/RubricMaker/issues/1528)). _To grade_ is the one work list: its sidebar badge, the bell's _To grade_ row and the Dashboard's _Needs grading_ tile count the same work. _Second marking_ left the sidebar and is reached from _To grade_, which lights up on it, and the command palette (chart 1a, 2a, 2e).
- **Path names that didn't match the app** ([#1529](https://github.com/NesiciCoding/RubricMaker/issues/1529)). `/moderation` is now `/second-marking` (the old path redirects), and the rubric builder is `/rubrics/:rubricId` like every other rubric route. Section 8 lists the names that stay.
- **_Open_ on a new review deck opened the deck list** ([#1530](https://github.com/NesiciCoding/RubricMaker/issues/1530)). It opens the deck it just made (chart 2e).
- **Merged since this map was first drawn** (#1468–#1472): the class overviews are the tabs of _Progress_, the comment bank, question bank and attachments the tabs of _Library_, the activity dashboard a tab of the Dashboard, essays and live writing the two lists of _Writing_, and `/notifications` folded into the bell. Chart 1c lists the old paths, which redirect.

## 8. Conventions kept

These names looked inconsistent on the map, but stay as they are ([#1529](https://github.com/NesiciCoding/RubricMaker/issues/1529)):

- **Student pages use the singular** (`/test/:code`, `/essay/:code`, `/feedback/:code`) and teacher pages the plural (`/tests/…`, `/essays/…`). Codes are shared and printed on paper, so their links must not change; the student pages also sit outside the app shell, where the difference is visible.
- **Essays are addressed by `:teacherKey`.** An essay is one assignment row per student, and the key is what groups those rows into one essay (the Writing list groups by it), so there is no single id to use instead.
- **The essay projector stays inside the app** (`/essays/:teacherKey/monitor/project/:studentId`). It names the student from the teacher's roster and reads the draft through the teacher's own database connection; the live writing projector is public because it shows only the shared session.
- **_Activity_ is a Dashboard tab** (`/?tab=activity`), not a page of its own, since #1471.
- **`/comments` redirects to `/library`**, whose first tab is the comment bank, like the other old paths in chart 1c.
