# Route map and click-through paths (December 2026)

Every route in `src/App.tsx` and `src/main.tsx`, and every in-page link between them, as of the navigation fixes in #1507–#1517 (see [NAVIGATION_AUDIT_2026-12.md](NAVIGATION_AUDIT_2026-12.md)) and the follow-up fixes for the gaps this map found (section 6). Use it to look for a connection you expect and don't find.

How the charts were built: the routes come from the router; the arrows from every `navigate(…)`, `<Link to>`, `href="#/…"` and path helper (`gradeStudentPath`, `comparePath`, `speakingPath`, `selfAssessPath`, `peerReviewPath`, `peerAnalyticsPath`, `toGradePath`, `studentTabPath`, `teachingSettingsPath`) in `src/`. A link inside a modal or card is drawn from the page that shows it. _Back_ buttons that use browser history (`navigate(-1)`, or `useGoBack` when the URL has no `?from=`) are left out, because they go wherever you came from.

How to read them:

- A solid arrow is a button or link on the page.
- A dotted arrow is a redirect, or a _Back_ that returns to the page grading was opened from (`?from=`).
- ☁ marks pages that need a cloud connection. In local mode the sidebar marks them too.

The sidebar, the command palette (Ctrl/Cmd+K) and the notification bell reach the pages in chart 1 from anywhere. So does the route map in the in-app docs (`/docs?section=route-map`): every path in it without a `:parameter` is a link. Charts 2–5 show only the links _inside_ pages, so an arrow that is missing there is a click a teacher can only make through the sidebar or the palette.

1. [Global navigation](#1-global-navigation): [sidebar and bell](#1a-sidebar-and-notification-bell), [command palette](#1b-command-palette-ctrlcmdk)
2. [Grading](#2-grading) ([2b. Test grading](#2b-test-grading))
3. [Building and assigning](#3-building-and-assigning)
4. [Students and insights](#4-students-and-insights)
5. [Students and public links](#5-students-and-public-links)
6. [Things to look at](#6-things-to-look-at)

## 1. Global navigation

### 1a. Sidebar and notification bell

```mermaid
flowchart TB
    SB{{Sidebar}}
    BELL{{Notification bell}}

    subgraph OV[Overview]
        D["/ Dashboard"]
        ACT["/activity-dashboard"]
    end
    subgraph AS[Assessments]
        TG["/to-grade"]
        R["/rubrics"]
        T["/tests"]
        E["/essays"]
        L["/live ☁"]
        F["/flashcards"]
        NF["/news-flashes"]
        MP["/marketplace ☁"]
        MOD["/moderation (Second marking)"]
    end
    subgraph STU[Students]
        S["/students"]
        CO["/cefr-overview"]
        GO["/grammar-overview"]
        V["/vocabulary"]
        MSG["/messages"]
    end
    subgraph INS[Insights]
        ST["/statistics"]
        EX["/export"]
        N["/notifications"]
    end
    subgraph LIB[Library]
        CB["/comments"]
        QB["/question-bank"]
        AT["/attachments"]
    end
    subgraph FT[Footer]
        SET["/settings"]
        DOC["/docs"]
        ADM["/admin (admins)"]
        PRIV["/privacy"]
    end

    SB --> OV
    SB --> AS
    SB --> STU
    SB --> INS
    SB --> LIB
    SB --> FT

    BELL --> MSG
    BELL --> MOD
    BELL --> N

    DOC -.->|"route map: every path without a :parameter"| SB
```

### 1b. Command palette (Ctrl/Cmd+K)

Besides everything below, the palette opens every sidebar page in 1a by name.

```mermaid
flowchart LR
    PAL{{"Command palette"}}
    NEW["/rubrics/new · /tests/new · /essays/new · /live/new"]
    SETS["/settings?tab=teaching#settings-standards<br/>…#settings-grade-scales · …#settings-export-templates"]
    FT["/settings · /docs · /privacy · /admin"]
    SP["/students/:id"]
    ITEM["/rubrics/:id · /tests/:testId<br/>/essays/:teacherKey · /flashcards/:id"]
    GS["/rubrics/:rubricId/grade/:studentId"]
    NFE["/news-flashes?edit=:id"]
    S["/students"]

    PAL -->|"actions: create"| NEW
    PAL -->|"settings sections"| SETS
    PAL -->|"footer pages"| FT
    PAL -->|"search: student"| SP
    PAL -->|"search: rubric, test, essay, deck"| ITEM
    PAL -->|"search: grade"| GS
    PAL -->|"search: news flash"| NFE
    PAL -.->|"search: class (sets the active class)"| S
```

## 2. Grading

Rubric grading; tests follow in 2b.

```mermaid
flowchart LR
    D["/ Dashboard"]
    TG["/to-grade"]
    N["/notifications"]
    MOD["/moderation"]
    CB["/comments"]
    R["/rubrics"]
    RB["/rubrics/:id (builder)"]
    RQ["/rubrics/:rubricId/grade (queue)"]
    GS["/rubrics/:rubricId/grade/:studentId"]
    CMP["/rubrics/:rubricId/compare (pick class)"]
    CMPC["/rubrics/:rubricId/compare/:classId"]
    SPK["/rubrics/:rubricId/speaking/:studentId"]
    SA["/rubrics/:rubricId/self-assess/:studentId"]
    PRR["/rubrics/:rubricId/peer-review"]
    PRV["/rubrics/:rubricId/peer-review/:studentId"]
    PA["/rubrics/:rubricId/peer-analytics"]
    S["/students"]
    SP["/students/:id"]
    ESB["/essays/:teacherKey"]
    ST["/statistics"]
    EX["/export"]
    AT["/attachments (?rubric= &student=)"]

    D -->|"Needs grading tile, View queue"| TG
    D -->|"a waiting student"| GS
    TG -->|essay| GS
    CB -->|"Use while grading"| TG
    TG -->|disputes| MOD
    N -->|overdue item| GS
    N --> MOD
    MOD --> GS

    R -->|Grade students| RQ
    R --> RB
    R --> CMP
    R --> CMPC
    R --> SPK
    R --> PRR
    R --> GS
    R -->|"?rubric="| ST
    R -->|"?rubric="| EX
    RB --> RQ
    RB --> GS
    RB --> PRR
    RB --> ST
    RB --> EX

    RQ --> GS
    RQ -->|mode bar| CMP
    RQ -->|mode bar| SPK
    RQ -->|mode bar| SA
    RQ -->|mode bar| PRR
    RQ --> RB
    RQ --> ST
    RQ --> EX
    CMP --> CMPC

    GS -->|next student| GS
    GS -->|a reviewer's review| PRV
    GS -->|"attachments panel: manage files"| AT
    GS -.->|"Back (?from=)"| ORIGIN(("page it was opened from"))
    GS -.->|Back, no ?from=| RQ
    CMPC -.->|"Back (?from=)"| ORIGIN
    SPK -.->|"Back (?from=)"| ORIGIN
    SA -.->|"Back (?from=)"| ORIGIN
    PRV -.->|"Back (?from=)"| ORIGIN

    PRR --> PRV
    PRR --> PA
    PRR --> RQ
    PRR --> RB
    PRV --> PA

    S --> SP
    S --> GS
    SP -->|Edit grade| GS
    SP --> SPK
    SP --> SA
    SP --> PRV
    ESB --> GS

    ST -->|"peer reviews exist"| PA
    ST --> SP
    EX -->|"no graded students yet"| RQ

    OLD1["/grade-comparative/:classId/:rubricId"] -.->|redirect| CMPC
    OLD2["/speaking/:rubricId/:studentId"] -.->|redirect| SPK
    OLD3["/peer-analytics/:rubricId"] -.->|redirect| PA
```

### 2b. Test grading

```mermaid
flowchart LR
    D["/ Dashboard"]
    TG["/to-grade"]
    N["/notifications"]
    TL["/tests"]
    TB["/tests/:testId (builder)"]
    TGQ["/tests/:testId/grade"]
    TR["/tests/:testId/results/:studentTestId"]
    TS["/tests/:testId/scores"]
    SP["/students/:id"]
    ORIGIN(("page it was opened from"))

    D -->|"Needs grading tile"| TG
    TG -->|"a student's answers"| TR
    TG -->|"test group header"| TGQ
    N -->|overdue item| TR
    TL -->|"Grade queue (once handed in)"| TGQ
    TL --> TR
    TL -->|"score sheet, ?tab=analysis"| TS
    TL --> TB
    TGQ --> TS
    TR -->|"?view=student"| TGQ
    TR --> TS
    TR --> TB
    TR --> SP
    TR -.->|"Back (?from=)"| ORIGIN
    TS --> TGQ
    TS --> TB
```

## 3. Building and assigning

```mermaid
flowchart LR
    D["/ Dashboard"]
    R["/rubrics"]
    RN["/rubrics/new"]
    RB["/rubrics/:id"]
    RPV["/preview/:code (public)"]
    RIM["/rubrics/import/:code"]
    MP["/marketplace ☁ (?kind=)"]
    TL["/tests"]
    TN["/tests/new"]
    TB["/tests/:testId"]
    TM["/tests/:testId/monitor ☁"]
    TS["/tests/:testId/scores"]
    E["/essays"]
    EN["/essays/new"]
    ESB["/essays/:teacherKey"]
    EM["/essays/:teacherKey/monitor ☁"]
    EP["/essays/:teacherKey/monitor/project/:studentId"]
    L["/live ☁"]
    LN["/live/new"]
    LS["/live/:sessionId"]
    LP["/live/:sessionId/project"]
    F["/flashcards"]
    FD["/flashcards/:id"]
    V["/vocabulary"]
    QB["/question-bank"]
    CB["/comments"]
    GS["/rubrics/:rubricId/grade/:studentId"]
    NF["/news-flashes"]
    MSG["/messages"]
    SET["/settings"]
    SETT["/settings?tab=teaching (standards key, grade scales, export templates)"]
    ADM["/admin"]
    EX["/export"]
    SP["/students/:id"]
    S["/students"]

    D -->|quick actions| RN
    D --> TN
    D --> EN
    D --> LN
    D -->|"?add=1"| S
    D -->|"?new=1"| NF

    R --> RN
    R --> RB
    R -->|"?kind=rubric"| MP
    RPV --> RIM
    RIM --> RB
    RB -->|"grade scales, standards key"| SETT

    TL --> TN
    TL --> TB
    TL --> TM
    TL --> TS
    TL -->|"?kind=test"| MP
    TB --> TL
    TB -->|"seed a deck from a section"| FD
    TS --> TB

    E --> EN
    E --> ESB
    E --> EM
    ESB --> EM
    ESB --> GS
    EM -->|projector| EP
    EP --> EM

    L --> LN
    L --> LS
    LS --> LP
    LP --> LS
    MP -->|"use a live prompt"| LN

    F --> FD
    F --> V
    FD --> QB
    FD --> SP
    V --> F
    V --> FD

    GS -->|"comment bank modal (new tab)"| CB
    QB -->|"Build a test"| TN
    MSG --> NF
    NF -->|"linked deck"| FD
    NF -->|"linked test"| TB
    NF -->|"linked rubric"| RB
    EX -->|"template help"| SETT
    SET --> ADM
    ADM -->|"?tab=administration"| SET
```

## 4. Students and insights

```mermaid
flowchart LR
    D["/ Dashboard"]
    ACT["/activity-dashboard"]
    S["/students"]
    SP["/students/:id (?tab=cefr · path · grammar, ?view=)"]
    SCO["/students/:id/cefr-overview"]
    SLP["/students/:id/learning-path"]
    SGO["/students/:id/grammar-overview"]
    CO["/cefr-overview"]
    GO["/grammar-overview"]
    V["/vocabulary"]
    F["/flashcards"]
    FD["/flashcards/:id"]
    RB["/rubrics/:id"]
    TB["/tests/:testId"]
    ESB["/essays/:teacherKey"]
    ST["/statistics"]
    EX["/export"]
    PA["/rubrics/:rubricId/peer-analytics"]
    LS["/live/:sessionId"]
    POR["/portal/:studentId (preview)"]

    D -->|class snapshot| SP
    D -->|"Activity dashboard"| ACT
    D -->|Class CEFR card| CO
    D --> EX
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
    SP -->|student portal preview| POR

    CO --> SP
    GO --> SP
    V --> SP
    V --> F
    V --> FD

    ACT --> RB
    ACT --> TB
    ACT --> ESB

    ST --> SP
    ST --> CO
    ST --> PA
    ST --> EX
    LS -->|finals table| SP
```

## 5. Students and public links

A student who signs in only ever sees the portal routes: every other path redirects to their own portal. The two student pages inside the teacher app (peer review view, self-assessment) are opened by the teacher on their own device; a student working at home self-assesses in the portal itself (the self-assessment button on a graded rubric under _Grades & feedback_), which needs no route of its own.

```mermaid
flowchart LR
    SP["/students/:id (teacher)"]
    TEACH{{"teacher shares a code or link"}}

    subgraph PORTAL["Student portal"]
        POR["/portal/:studentId (?tab=home · assignments · feedback · progress)"]
        MARKS["/portal/:studentId/marks"]
        PFC["/portal/:studentId/flashcards/:deckId"]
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
    PRVW["/rubrics/:rubricId/peer-review/:studentId"]
    SA["/rubrics/:rubricId/self-assess/:studentId"]

    SP --> POR
    TEACH --> POR
    TEACH --> ESSAY
    TEACH --> TEST
    TEACH --> FB
    TEACH --> PRV
    TEACH --> JOINC
    TEACH -->|"on the classroom screen"| LP

    POR -->|"Assignments: an essay"| ESSAY
    POR -->|"Assignments: a test"| TEST
    POR -->|"Grades & feedback"| MARKS
    POR -->|"Assignments, news flash"| PFC
    POR -->|"live writing join"| JOINC
    POR --> PRIV
    MARKS -.->|"Back (?tab=feedback)"| POR
    PFC --> POR
    JOIN --> JOINC
    PRV --> RIM

    TEACH -->|"on a teacher's device"| PRVW
    TEACH -->|"on a teacher's device"| SA
```

## 6. Things to look at

These came out of drawing the charts. The first four were fixed in the same pull request, and the charts above show the result.

Fixed:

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

Still open:

- **`/notifications` is reached only from the bell** (and the sidebar). That is where you'd look for it, so it is left as it is.
- **Student-badged pages inside the teacher app.** The peer review view and self-assessment pages are for a student at the teacher's device, and the portal doesn't link to them. The portal has its own self-assessment (chart 5) and lists the peer reviews a student received. A student _writing_ a peer review still needs the teacher's device. Linking that from the portal needs a student-side route and row-level security for it, which is a feature rather than a navigation fix: [#1521](https://github.com/NesiciCoding/RubricMaker/issues/1521).
