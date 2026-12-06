# Test builder: next question types (theory outline)

**Status:** Theory only. Nothing is built. Each entry should give enough to start a proof of concept
(PoC). The PoC then turns into a question type through the usual touchpoints.

**Tracked in:** epic [#1412](https://github.com/NesiciCoding/RubricMaker/issues/1412), with one issue per question type and per shared foundation.

**Builds on:** `docs/TEST_BUILDER_EFL_EXPANSION_PLAN.md`. Most of that plan's Tier B has shipped:
matrix, cloze-bank, dictation, error correction, key word transformation, word formation, sentence
builder and rubric-scored tasks. Its §1 "Cost of a new question type" table still lists where a
new type has to be wired in, so this document doesn't repeat it. Several Tier C items from that plan
(vocabulary size test, picture labelling) are worked out in more detail below.

**Constraints (from `CLAUDE.md`):**

- No AI or LLM scoring or generation. Auto-grading is allowed and expected, as long as it is
  deterministic and rule-based (see "How auto-grading works" below).
- All scoring lives only in `supabase/functions/_shared/testScoring.ts`.
- Answer keys are stripped by `get-test-assignment` before a student sees the question, the same
  way `errorPassage` and `sentenceTargets` are today.
- The app must work offline.
- All UI text goes into the five locale files.

### How auto-grading works (the contract every new type has to meet)

Auto-grading already works like this, and each candidate below is designed to fit it:

1. **Rule-based scorer.** `autoScoreResponse` gives a deterministic score.
2. **Verdict.** `autoGradeVerdict` adds `confident` and, when it isn't, a `reason`: `manual-type`,
   `no-answer-model`, `near-miss` or `unparseable`.
3. **Review state.** `answerReviewState` (`src/utils/testAutoConfirm.ts`) auto-confirms confident
   scores, unless the test turns that off with `autoConfirmScores: false`. Everything else goes to
   the grading queue, showing the reason.
4. **Teacher decides in the queue.** The teacher marks the answer right, wrong or partial credit.
5. **The key learns from that decision.** `src/utils/answerKey.ts` adopts the decision into the
   answer key, either as an accepted answer, a remembered partial answer or a per-gap credit.
   `markAdoptedAnswersCorrect` then applies it to other students who gave the same answer, so the
   same answer never comes up twice.

A new type therefore has to define four things, not just a scorer:

| Part               | Question it answers                                                                          |
| ------------------ | -------------------------------------------------------------------------------------------- |
| **Scorer**         | What score does the rule give?                                                               |
| **Confident when** | When is that score safe to auto-confirm without a teacher looking at it?                     |
| **Queued when**    | Which cases go to the queue, with which `AutoGradeReason` (new ones get i18n labels)?        |
| **Adoption unit**  | What does the teacher's decision add to the key: the whole answer, a cell, a chunk, a point? |

The rule of thumb used throughout: **confident when the rule's outcome can't reasonably be
disputed** (an exact match, a clean miss, or an option pick). **Queued when a human would plausibly
disagree with the rule** (a near miss, a partial match, a pattern the rule can't interpret). The
adoption unit should be as small as the scoring unit, so one queue decision settles that part for
every later answer.

---

## 0. How the ranking works

There are 19 types today (`src/data/questionTypes.ts`): multiple-choice, multiple-response,
true-false, short-answer, open, cloze, cloze-dropdown, cloze-bank, matrix, dictation,
key-word-transformation, error-correction, sentence-builder, matching, ordering, categorize,
hot-text, numeric and audio-response.

Each candidate gets a score from 1 to 5 on three criteria, in the priority order you set:

| Criterion | 5 means…                                                                                                                            |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| **R**euse | The scorer, data shape and student UI mostly exist already. The new type is a composition or a mode of existing code.               |
| **V**alue | A teacher would use it weekly. It replaces work done on paper or in another tool, and its results give insight a plain score can't. |
| **E**ase  | Small PoC, no new interaction model, no new tables or edge functions, and accessibility is straightforward.                         |

**Rank = 3·R + 2·V + 1·E** (maximum 30). The weights follow your priority order, so reuse always
counts most, but a small reuse difference can still lose to a large value difference. When two
candidates tie, the one with higher reuse goes first. If reuse is also equal, the one that reuses
the more central model (the scorer or the placement engine) goes first.

### Ranked summary

| #   | Candidate                                   | Delivered as                       | R   | V   | E   | Score |
| --- | ------------------------------------------- | ---------------------------------- | --- | --- | --- | ----- |
| 1   | Paradigm table (form table)                 | new type `paradigm-table`          | 5   | 5   | 4   | 29    |
| 2   | Chunked translation                         | new type `translation`             | 5   | 5   | 4   | 29    |
| 3   | Can-do self-rating                          | new type `can-do-rating`, unscored | 5   | 4   | 4   | 27    |
| 4   | Evidence-linked two-part (EBSR / two-tier)  | new type `two-part`                | 5   | 4   | 3   | 26    |
| 5   | Letter-tile spelling                        | mode of `sentence-builder`         | 5   | 3   | 5   | 26    |
| 6   | Multi-select grid (collocation grid)        | mode of `matrix`                   | 5   | 3   | 4   | 25    |
| 7   | Marking-point short answer                  | new type `marking-points`          | 4   | 5   | 3   | 25    |
| 8   | Confidence rating (certainty-based marking) | layer on closed types              | 4   | 4   | 4   | 24    |
| 9   | Yes/No vocabulary checklist                 | new type `vocab-checklist`         | 4   | 4   | 3   | 23    |
| 10  | Oral reading fluency (running record)       | new type `read-aloud`              | 4   | 4   | 3   | 23    |
| 11  | Dictogloss (text reconstruction)            | new type `dictogloss`              | 4   | 3   | 3   | 21    |
| 12  | Image labelling / hotspot                   | new type `image-label`             | 3   | 5   | 2   | 21    |
| 13  | Number line / timeline placement            | new type `number-line`             | 3   | 3   | 3   | 18    |

Five shared foundations (§2) sit under several candidates. If they're built first, candidates 1,
2, 4, 6, 7, 8 and 11 get cheaper.

The rule-based auto-grading contract doesn't change the ranking. It does change how marking points
(#7), translation (#2) and dictogloss (#11) are designed: clear-cut answers auto-confirm, and only
the doubtful ones reach the teacher. That makes their value in practice higher than a "teacher
always confirms" design would.

---

## 1. Candidates

Each entry follows the same template:

- **Student does:** what the student sees and does
- **Teacher uses it for:** the most likely uses
- **Theory:** the research it rests on
- **Reuses:** existing code it builds on
- **New:** what has to be built
- **Data / response / scoring:** a sketch, not a final schema
- **Auto-grading:** when the score is final, when it goes to the queue and with which reason, and
  what the teacher's decision adds to the answer key
- **Insight:** what the results show beyond a score
- **PoC:** the smallest slice worth building
- **Risks:** open questions and pitfalls

### 1. Paradigm table (`paradigm-table`), score 29

**Student does:** Fills in the empty cells of a table whose rows are lexemes and whose columns are
forms. Some cells are given. Example: _go | went | **\_\_** | gaan_.

**Teacher uses it for:** Irregular-verb tests (infinitive, past simple, past participle, meaning),
French and German conjugation tables, articles with plurals, comparatives and superlatives. Outside
languages: element symbols and names, unit conversions, capitals. In Dutch secondary schools this
is one of the most common written test formats, and it is still mostly done on paper.

**Theory:**

- Retrieval practice and the testing effect (Roediger & Karpicke 2006).
- Inflectional morphology learned as paradigms, not as isolated forms (Bybee 1985). Processability
  Theory (Pienemann 1998) explains why some cells, like participles, are acquired later than others.
- Interleaving (Rohrer & Taylor 2007): hiding a different cell in each row makes students switch
  between forms instead of filling down one column on autopilot.

**Reuses:**

- Each cell is a cloze gap. `gapAccepts`, `answersMatch` with `AnswerTolerance`, `gapPartials`,
  `effectiveGapWeights` and the near-miss verdict all apply unchanged.
- `MatrixRow`/`MatrixColumn` give the row-and-column structure and the editor layout
  (`MatrixEditor`).
- Generating questions from a deck (`deckToQuestions.ts`, plan A4) and `seededShuffle` give
  per-student hidden-cell patterns.
- The grading queue's per-gap partial credit.

**New:** A table editor where each cell is set to "given" or "gap"; a table renderer for students;
grading by row; and a "generate from deck or list" action.

**Data / response / scoring:**

```ts
paradigmColumns?: { id: string; label: string; grammarItemId?: string }[];
paradigmRows?: { id: string; cells: Record<columnId, { given?: string; accept?: string[] }> }[];
paradigmHide?: 'authored' | 'one-random-per-row' | 'all-but-first';   // seeded per student
paradigmScoring?: 'per-cell' | 'per-row-all-or-nothing';              // "a verb only counts if all forms are right"
// response: JSON Record<`${rowId}:${colId}`, string>
```

Scoring reuses the cloze per-gap logic cell by cell. A cell with `given` set is never scored. When
cells are hidden at random, the server has to know the pattern, so it stores the seed and works the
hidden cells out again when it scores. Variant delivery (`_shared/variantDelivery.ts`) already does
this.

**Auto-grading:**

- **Confident when** every cell is an exact match or a clean miss. This is the same per-gap rule
  open cloze follows.
- **Queued when** a cell is a near miss (`near-miss`), for example _brung_ for _brought_ or a slip
  with an accent. The queue shows the doubtful cells only, not the whole table.
- **Adoption unit:** the cell. A teacher's right or partial decision becomes an alternative or a
  partial credit for that cell (the cell equivalent of `withClozeGapCredits` and
  `gapPartials`). It is then applied to every other student who typed the same thing in that cell.

**Insight:** Error rate per column, for example "past participles are this class's weak form".
Error rate per row, for example "_lie / lay_ is the problem". If a column has a `grammarItemId`, its
results go to the grammar mastery aggregator. Wrong cells can go into the test-to-flashcards loop
(plan §5).

**PoC:** One authored table, per-cell scoring, no random hiding, and a results view that shows
per-column percentages.

**Risks:** Tables on phones (needs a stacked layout under about 480 px). Typing accented
characters (use the existing `characterKeyShortcuts`). Printed exam export needs a table renderer.

### 2. Chunked translation (`translation`), score 29

**Student does:** Translates a sentence (L1 to L2 or the reverse). Points are given per marked
chunk, not for the sentence as a whole.

**Teacher uses it for:** "Vertaal de zin" items in French, German and English tests, which check
grammar in context (word order, agreement, tense) and set phrases. It also works for L2-to-L1
comprehension checks.

**Theory:**

- Analytic chunk marking: the way Dutch and German school exams mark translation sentences per
  "onderdeel".
- Translation in Language Teaching (Cook 2010).
- Cross-linguistic influence and contrastive analysis (Odlin 1989): chunks are where L1 transfer
  shows, for example Dutch V2 word order carried into English.
- Focus on form (Long 1991).

**Reuses:**

- `keyWordMarks` already finds `//`-separated chunks in order as contiguous token runs, with
  tolerance and best-of-several-answers. Translation is that scorer without the key word and
  without the word-count limit.
- `partialAnswers` (grading-queue answers that are learned and reused).
- `isNearMiss` and the `near-miss` verdict.
- `contentLanguage` for each question, which sets the read-aloud voice and `lang` attributes for
  the source sentence.
- The grammar tags (`linkedGrammarItemIds`).

**New:**

- A source sentence and its language.
- An `ordered` flag: chunk order matters for German word order but often doesn't for meaning.
- Optional grammar tags per chunk.
- A grading-queue action that adds the student's wording as an accepted alternative.

**Data / response / scoring:**

```ts
translationSource?: string;               // rich text allowed
translationSourceLanguage?: string;       // BCP-47; target = question.contentLanguage
expectedAnswers: string[];                // "Ich habe // gestern // das Buch gelesen"
chunkTags?: (string | undefined)[];       // grammar item per chunk index
chunksOrdered?: boolean;                  // default true
// response: plain string
```

Scoring is `keyWordMarks` built on the marking-point engine (§2 F1), with no key word, no limit and
the `ordered` setting.

**Auto-grading:**

- **Confident when** every chunk is found (full marks), or when no chunk is found and nothing is
  a near miss to any accepted answer (zero).
- **Queued when** some chunks are found but not all (`near-miss`). This is the same rule
  `key-word-transformation` follows, because a partly matched sentence is usually a valid
  translation the key doesn't know yet. A complete answer that is close to an accepted one is also
  queued.
- **Adoption unit:** the chunk. The queue shows the sentence with matched chunks highlighted, and
  the teacher marks each unmatched part right, wrong or partial. A "right" adds that wording as an
  alternative for the chunk (written as `[[gelesen|durchgelesen]]` in the key), so it combines with
  every other chunk's alternatives. Without that, every combination of alternatives would need its
  own accepted sentence. Whole-answer `partialAnswers` stays as the fallback.

**Insight:** Which chunk failed is more useful than the total. With chunk tags, a failed "perfect
tense with _sein_" chunk counts as grammar evidence (the mastery aggregator already weights
evidence from tests).

**PoC:** One direction only, ordered chunks, no per-chunk tags, and the existing queue flow.

**Risks:** The number of valid translations grows fast. Adopting decisions per chunk is what
keeps the queue short after the first class has been marked. Teachers have to learn the chunk notation; the `//`
syntax from key word transformation is already familiar.

### 3. Can-do self-rating (`can-do-rating`), score 27 (unscored)

**Student does:** At the end of a test or section, rates three to eight CEFR Can-Do statements on
the existing four-point scale (Not yet, Sometimes, Usually, Confident).

**Teacher uses it for:** Reflection at the start and end of a unit, exit tickets, and evidence for
an ELP-style language portfolio. Above all it lets the teacher compare how a student rates
themselves with how they actually did on the items linked to the same descriptor.

**Theory:**

- Self-regulated learning (Zimmerman 2002).
- Assessment as learning (Earl 2003).
- European Language Portfolio and DIALANG self-assessment grids.
- Calibration of metacognitive judgements (Dunlosky & Metcalfe 2009): a gap between self-rating
  and performance is itself diagnostic.

**Reuses:**

- `ConfidenceLevel` and `SelfAssessmentRating` (`src/types/index.ts`).
- The `SelfAssessPage` UI.
- The `cefrDescriptors` data.
- `LinkedCefrDescriptor` on questions, which joins the rating to performance.
- The CEFR aggregator.
- The matrix-style row UI.

**New:** A type with no points; a way to keep it out of totals and item statistics; a calibration
view (self-rating against performance on linked items).

**Data / response / scoring:**

```ts
canDoDescriptors?: LinkedCefrDescriptor[];   // reuse type as-is
// response: JSON Record<descriptorId, ConfidenceLevel>
```

The type has no points and no scorer, so it has to be excluded in `isAutoScorable`, in
`calcTestQuality` / Cronbach's alpha and in the placement engines.

**Auto-grading:** Not applicable. There is nothing to score and nothing goes to the queue. The type
must not show up in `attemptNeedsReview` as an undecided answer (§2 F4).

**Insight:** A 2×2 per descriptor: rates high and performs high, rates high but performs low
(overconfident), and so on. It is also a self-assessment record that could feed the existing
self-assessment views.

**PoC:** Pick descriptors in the editor, rate them in the student view, and show a simple
self-rating against performance table on the results page.

**Risks:** `SelfAssessment` is keyed on `rubricId`. Either add a nullable `testId` (a migration on
`self_assessments`, plus a new `owner_data_tables`/`student_data_tables` definition) or keep the
ratings inside the answer only. Keeping them in the answer is enough for a PoC.

### 4. Evidence-linked two-part (`two-part`), score 26

**Student does:**

- Part A: answers a question (multiple choice or multiple response).
- Part B: either picks the sentence or sentences in the passage that support the answer (hot-text
  mode), or picks the reason for the answer (multiple-choice mode, which makes it a two-tier
  diagnostic).

**Teacher uses it for:**

- Reading comprehension where guessing has to be ruled out: "which line tells you this?"
- Science and grammar misconceptions: "Which is correct? Why?"

**Theory:**

- Evidence-Based Selected Response, the PARCC and Smarter Balanced item format behind the CCSS
  "cite textual evidence" standards.
- Two-tier diagnostic tests (Treagust 1988) and three-tier tests (two-tier plus confidence, see #8).
- Conceptual change theory (Posner et al. 1982): misconceptions show up in reasoning, not in answers.

**Reuses:** The multiple-choice and multiple-response scorers, `scoreHotText` with
`parseHotTextFragments`, section passages, per-option `feedback`, and the item-analysis "top
distractor".

**New:** One question holding two answer models (§2 F2), and a dependency rule between them.

**Data / response / scoring:**

```ts
partA: { prompt; options: TestOption[]; multi?: boolean };
partB: { prompt; mode: 'options' | 'evidence'; options?: TestOption[]; hotTextPassage?: string; hotTextCorrectIndices?: number[] };
twoPartScoring?: 'dependent' | 'independent' | 'all-or-nothing';
// response: JSON { a: string | string[], b: string | number[] }
```

PARCC scoring is the "dependent" setting: A and B both right gets full marks, A right gets partial
credit, and B earns credit only when A is right.

**Auto-grading:**

- **Confident** in every case. Both parts are picks (options or hot-text fragments), so the scorer
  can't be wrong about them. It joins `OPTION_TYPES`.
- **Queued when:** never by default. If the teacher marks one of the "evidence" sentences as only
  partially supporting, that becomes a weighted fragment in the key, still deterministic.
- **Adoption unit:** not needed.

**Insight:** A contingency table of A against B for each item. "Right answer, wrong reason" points
to guessing or a hidden misconception. "Wrong answer, right reason" points to a slip. A plain total
can't show either.

**PoC:** Part B in options mode only (two-tier), dependent scoring, and the A×B table in results.

**Risks:** Nesting is a modelling trap. Keep it to exactly two fixed parts and don't build generic
sub-questions. Printed export and the response grid need a two-cell layout.

### 5. Letter-tile spelling (mode of `sentence-builder`), score 26

**Student does:** Arranges letter tiles (or syllable tiles) into a word, with or without hearing
it first.

**Teacher uses it for:** Young learners (A1–A2), spelling of target vocabulary, and spelling after
listening (with `spokenText`).

**Theory:**

- Orthographic mapping (Ehri 2005).
- Phonics and syllable awareness.
- Recognition gives an easier retrieval cue than free recall, so it suits early levels.

**Reuses:** All of the sentence-builder: `sentenceBuilderTiles`, the longest-run scorer,
`isExactSentenceOrder`, server-side tile shuffling, and the TTS stimulus.

**New:** A `builderUnit: 'word' | 'letter' | 'syllable'` field. Syllables are authored with
hyphens: `pho-to-graph`.

**Scoring:** Unchanged. Longest correct run, or all-or-nothing.

**Auto-grading:** The sentence-builder rule, unchanged.

- **Confident when** the word is spelt exactly, or no letters are in a correct run.
- **Queued when** the spelling is only partly ordered (`near-miss`).
- **Adoption unit:** the whole answer. An alternative spelling the teacher accepts (_colour_ /
  _color_) is added to `sentenceTargets`.

**PoC:** Letter unit only.

**Risks:** Repeated letters make tiles identical. The scorer has to compare tile text, not tile
identity, and has to be checked for that. Also check how a screen reader announces single letters.

### 6. Multi-select grid (mode of `matrix`), score 25

**Student does:** Ticks every column that applies in each row, not just one.

**Teacher uses it for:**

- Collocation grids (_make / do / take_ × _a decision, homework, a photo_).
- "Which character does each statement apply to?" where there can be several answers.
- Property tables (metal and non-metal properties).

**Theory:**

- The lexical approach (Lewis 1993) and collocational competence (Nesselhauf 2005).
- Nation's (2001) aspects of word knowledge, specifically the collocations part of "use".
- Read's Word Associates Test (1993) on depth of vocabulary knowledge.

**Reuses:** `MatrixRow`/`MatrixColumn`, `MatrixAnswer`, `MatrixEditor`, and the per-option scoring
logic of `scoreMultipleResponse`.

**New:** `matrixMultiSelect?: boolean` and `correctColumnIds?: string[]` on each row.

**Scoring:** Each cell scores like multiple-response, per row, or per cell when partial credit is
on.

**Auto-grading:**

- **Confident** in every case. Ticks are picks, as in multiple-response, so it stays in
  `OPTION_TYPES`.
- **Queued when:** never.
- **Adoption unit:** not needed.

**PoC:** Editor toggle, a checkbox rendering, and the scorer.

**Risks:** The response format changes from a single column id to an array of ids. Every place that
reads matrix answers has to handle both: the response grid, CSV/answer text, OMR scanning
(`examScanAnswers`, which would need multi-mark detection), and item analysis.

### 7. Marking-point short answer (`marking-points`), score 25

**Student does:** Writes a short explanation, for example "Give two reasons why…".

**Teacher uses it for:** Explanation questions in science, history, geography and reading
comprehension, marked against a list of points. UK mark schemes call this "1 mark each for any of
the following, max 2"; Dutch "antwoordmodel" keys work the same way.

**Theory:**

- Analytic marking against marking points (exam-board mark-scheme practice).
- Idea-unit scoring (Kintsch's propositional analysis, as used in recall scoring).
- SOLO taxonomy (Biggs & Collis 1982): the number of distinct, relevant points separates
  unistructural from multistructural answers.

This is not concept scoring by AI. It is deterministic phrase matching: rule-based, with doubtful
cases sent to the teacher.

**Reuses:** `answerTokens`, `tokensMatch`/`AnswerTolerance`, the contiguous-run search in
`indexOfTokens`, `partialAnswers`, the grading queue, and `autoGradeVerdict`.

**New:** Matching that ignores the order of points, a "max N" cap, and a negation guard (see
Risks). This is the core of §2 F1.

**Data / response / scoring:**

```ts
markingPoints?: { id: string; accept: string[]; label?: string }[];  // accept = alternative phrasings
markingMax?: number;                                                 // "any 2 of 4"
// response: plain string
```

The score is min(points found, max) ÷ max × the question's points.

**Auto-grading:**

- **Confident when** the cap is reached with clean matches (no negation flag, every match exact
  rather than a tolerance slip), or when nothing matches and nothing is a near miss to any point
  (a blank or off-topic answer).
- **Queued when:**
    - Fewer points are found than the cap (`near-miss`). This is the common case where the student
      probably made a point in words the key doesn't have yet.
    - A matched phrase follows a negation (new reason `negation`, see Risks).
    - A match relies on a tolerance slip (`near-miss`).
- **In the queue,** the matched points are ticked and shown against the answer. The teacher ticks
  or unticks points, or gives partial credit for a point.
- **Adoption unit:** the point. When a teacher ticks a point the rule missed, they select the
  student's phrase for it, and that phrase is added to that point's `accept` list. It is then
  applied to other answers that contain the same phrase. An untick on a negated match can be
  remembered for that exact phrase, so the same pattern is marked wrong in later answers.

**Insight:** How often each marking point is found across a class shows which ideas the class
never mentions.

**PoC:** Unordered matching, the max cap, the confident/queued rules above, and per-point
adoption from the queue. The negation guard is added right after, before real use.

**Risks:**

- Students can stuff answers with keywords.
- Negation: "it is _not_ because of X" matches X. A guard that flags a match within three tokens
  after _not / no / never / niet / pas / nicht_ as doubtful is cheap and deterministic.
- The confident rule is what stops keyword stuffing from earning auto-confirmed full marks. A
  "suspiciously long list" check (more points matched than sentences written) is a cheap extra
  reason to queue an answer.

### 8. Confidence rating / certainty-based marking (layer), score 24

**Student does:** After answering a closed question, picks how sure they are: 1 (unsure), 2, or
3 (sure).

**Teacher uses it for:** Practice tests and retrieval quizzes, to show where students are
confidently wrong (misconceptions that resist correction). It can also be used with real marks in
higher years.

**Theory:**

- Certainty-Based Marking (Gardner-Medwin & Gahan 2003; UCL LAPT). It is a proper scoring rule, so
  honest reporting is the best strategy.
- The hypercorrection effect (Butterfield & Metcalfe 2001): errors made with high confidence are
  corrected best once feedback is given.
- Metacognitive monitoring and calibration (Koriat 1997).

**Reuses:** The four-point `ConfidenceLevel` idea (reduced to three levels here), every existing
closed-type scorer (the layer turns their score into a CBM score), and per-option `feedback` in
practice mode.

**New:** `TestAnswer.confidence?: 1|2|3`; `Test.confidenceMode?: 'off' | 'report' | 'cbm'`;
transforming the score; a confidence-by-correctness quadrant view.

**Scoring (CBM, Gardner-Medwin):** right answers earn 1, 2 or 3 at confidence 1, 2 or 3; wrong
answers earn 0, −2 or −6. The result is rescaled to the question's points, with zero as the floor
of the test total. In `report` mode the confidence is only recorded and the score is unchanged.

**Auto-grading:** The layer doesn't change the underlying question's verdict. A confident answer is
auto-confirmed and then the CBM transform is applied. A queued answer gets the transform once the
teacher has decided, so the transform always runs on a final score. In `report` mode there is
nothing to transform.

**Insight:** For each item, the share of students who were confident and wrong. These are the items
where re-teaching has the biggest effect. Each student also gets a calibration curve.

**PoC:** `report` mode on multiple-choice, true-false and matrix, plus the quadrant view. No score
changes.

**Risks:** Negative marking is high-stakes, so `cbm` mode should be practice-only by default and
explained to students first. Placement engines must ignore confidence.

### 9. Yes/No vocabulary checklist (`vocab-checklist`), score 23

**Student does:** Sees 40–100 words, one at a time or in a fast grid, and answers "I know this
word: yes / no". About a third of the words are pseudowords: they follow English spelling rules but
don't exist.

**Teacher uses it for:** A two-to-three-minute estimate of receptive vocabulary as part of a
placement test, a start-of-year baseline, and grouping students.

**Theory:**

- The Yes/No test (Meara & Buxton 1987; Meara's X_Lex and Y_Lex).
- LexTALE (Lemhöfer & Broersma 2012).
- Signal detection theory: hit rate H on real words and false-alarm rate F on pseudowords. The
  score is corrected for guessing (H − F, or the index of Huibregtse, Admiraal & Meara 2002).
- Nation (2006) on how much vocabulary coverage reading needs, which is why band estimates
  matter.

**Reuses:**

- The 64k-word CEFR index (`src/data/cefrLevels.ts`) to sample real words by level band.
- `seededShuffle` for sampling per student.
- The matrix row UI (two columns).
- `placementResult`, to show the estimate next to the CEFR placement.
- The staircase/Elo engine is not needed.

**New:**

- A curated pseudoword list for each language (static data, separate provenance doc, see
  `VOCAB_WORDLISTS_PROVENANCE.md`).
- A scorer that works at question level instead of per item.
- A per-band estimate shown in results.

**Data / response / scoring:**

```ts
vocabChecklist?: { bands: CefrLevel[]; perBand: number; pseudoRatio: number; seed?: string };
// items are generated server-side (answer key = which are pseudowords → must be stripped)
// response: JSON Record<itemId, boolean>
```

The score is `max(0, H − F)` for each band. The question's points scale with the mean across
bands, or the type is marked unscored and reported only.

**Auto-grading:**

- **Confident when** the false-alarm rate is within a set threshold. Each answer is a pick, so the
  scoring itself is never doubtful.
- **Queued when** the response pattern makes the score unreliable (new reason `unreliable`):
    - F is above the threshold (for example 0.25, or roughly every fourth pseudoword claimed);
    - every word is answered "yes", or every word "no";
    - the answers were given too fast to have been read (timing is already known from the
      proctoring data).

    The teacher then chooses to accept the corrected score, set it to zero, or ask for a retake.

- **Adoption unit:** none per item. A pseudoword that turns out to be a real word in a student's
  dialect or L1 (it happens) is removed from the list instead.

**Insight:** A vocabulary profile by band, for example "knows about 90 % of A2 words and about 40 %
of B2 words". A high false-alarm rate is itself a warning that the student is guessing or
overclaiming.

**PoC:** English only. A fixed authored list instead of sampling. H − F per band.

**Risks:**

- Pseudoword quality decides whether the test is valid. Bad pseudowords give inflated scores.
- The CEFR index is level-banded, not frequency-banded. Report CEFR bands honestly instead of
  claiming "word families known".
- Generating items on the server needs either a stripped answer key in `get-test-assignment` or
  items fixed when the test is authored.

### 10. Oral reading fluency / running record (`read-aloud`), score 23

**Student does:** Reads a passage aloud while their browser records it.

**Teacher does:** Plays the recording back and taps words to mark miscues (substitution, omission,
insertion, self-correction) on the passage text. The app works out accuracy and words correct per
minute (WCPM). A prosody rubric gives the points.

**Teacher uses it for:** Fluency in primary and early EFL, pronunciation follow-up, dyslexia
monitoring, and fluency trends over a year.

**Theory:**

- Curriculum-Based Measurement of oral reading fluency (Deno 1985; Fuchs et al. 2001).
- Running records (Clay 1993) and miscue analysis (Goodman 1969).
- Automaticity theory (LaBerge & Samuels 1974).
- The NAEP Oral Reading Fluency Scale for prosody. It could ship as a rubric template.
- Hasbrouck & Tindal WCPM norms apply to English as a first language only. Show them for reference,
  never as a cut-off for EFL learners.

**Reuses:**

- The `audio-response` recording path (`useMediaRecorder`, `mediaStore`, the `recordings` bucket,
  `prepSeconds`).
- Hot-text style tokenisation of the passage into tappable words.
- Rubric-scored tasks (`rubricId`, `rubricEntries`).
- Speaking dimensions.

No speech recognition is involved, in line with plan §6.1: the teacher marks everything.

**New:**

- A miscue-marking overlay synced with the player (click a word, cycle through miscue codes).
- Recording timing (duration is already known from the recording).
- Storing the marks for each answer.
- A WCPM trend chart for each student.

**Data / response / scoring:**

```ts
// question: passage (reuse hotTextPassage-style plain text), timeLimitSeconds? (e.g. 60, CBM standard), rubricId?
// answer: response = recording ref (as audio-response);
//         readingMarks?: { wordIndex: number; code: 'sub'|'omit'|'insert'|'self-correct' }[]
```

`accuracy = (words − errors) / words`. `WCPM = (words read − errors) / minutes`. Self-corrections
are not errors. Points come from the rubric, and WCPM and accuracy are shown alongside. The type is
manually graded (`manual-type`).

**Auto-grading:** Always queued (`manual-type`), because the teacher's miscue marks are the input.
Once the marks are made, WCPM, accuracy and the accuracy-based part of the score are computed by
rule, so the teacher doesn't do any arithmetic. Only the prosody rubric is a judgement.

**Insight:** WCPM and accuracy trends per student, and the most common kinds of miscue (for example
a run of substitutions on _-ed_ endings).

**PoC:** Record, play back, tap miscues, and show the computed WCPM and accuracy. No rubric link
and no trend chart yet.

**Risks:** Recordings are sensitive. They follow the existing retention and erasure rules for
recordings. Marking takes the teacher about as long as the reading itself, which is still cheaper
than doing it live.

### 11. Dictogloss / text reconstruction (`dictogloss`), score 21

**Student does:** Hears a short text (played a limited number of times) and takes notes. The notes
are then hidden and the student rewrites the text.

**Teacher uses it for:** Integrated listening and writing, and noticing target grammar in a text.
It is a classic communicative-classroom task.

**Theory:**

- Dictogloss (Wajnryb 1990).
- The output hypothesis and noticing (Swain 1995; Schmidt 1990).
- Focus on form (Long 1991).

**Reuses:**

- Section or question audio with `maxPlays` and `LimitedAudio`, or TTS through `spokenText`.
- A notes phase shaped like the prep-time flow (`prepSeconds`).
- Unordered marking points (§2 F1) for content.
- A rubric for language.

**New:** A two-phase student flow (notes, then reconstruction). Content coverage scoring reuses
marking points.

**Scoring:** Split in two. Content is the marking points found. Language is scored with a rubric.

**Auto-grading:**

- **Content** follows the marking-point rules (#7): confident when the cap is reached cleanly,
  queued otherwise, adopted per point.
- **Language** is a rubric judgement, so the question as a whole goes to the queue
  (`manual-type`) unless the teacher leaves out the language rubric. In the queue, the content
  part arrives already scored, and only the rubric is left for the teacher.
- **Adoption unit:** the point, as in #7.

**PoC:** Build after marking points (#7). Audio, notes, reconstruction, and content scored by
marking points. No rubric part yet.

**Risks:** The phase change has to be enforced on the client and recorded as a proctor event so
students can't keep their notes open during reconstruction.

### 12. Image labelling / hotspot (`image-label`), score 21

**Student does:** Drags labels onto zones of an image (`graphicGapMatch` mode) or clicks the right
zones (`hotspot` mode). The keyboard alternative is a dropdown per zone.

**Teacher uses it for:** A1–A2 vocabulary (rooms, body parts), "listen and label" in the style of
Cambridge YLE, maps in geography, diagrams in biology and physics.

**Theory:**

- Dual coding (Paivio 1986).
- Mayer's multimedia learning principles, particularly spatial contiguity.
- The QTI `graphicGapMatchInteraction` and `hotspotInteraction` formats, which an import/export
  path could map to later.

**Reuses:**

- The image upload and display pipeline (`ItemImage`, data-URI and URL handling).
- The matching scorer: a zone is a left item, a label is a right item.
- `@hello-pangea/dnd` and the categorize interactions.
- The idea of normalised rectangle geometry from `examScanRegions` (`MmRect`); here in percent.
- The dropdown fallback from `MatchingAnswer`.

**New:** A zone editor (draw or drag rectangles over the image), an overlay that scales with the
image, a printed rendering, and accessible names for zones.

**Data / response / scoring:**

```ts
imageLabelZones?: { id: string; rect: { x: number; y: number; w: number; h: number } /* % */; correctLabel: string }[];
imageLabelDistractors?: string[];
imageLabelMode?: 'labels' | 'hotspot';
// response: JSON Record<zoneId, label> (labels) | string[] zoneIds (hotspot)
```

Scoring is per zone like `scoreMatching`, or like multiple-response in hotspot mode.

**Auto-grading:**

- **Confident** in every case. Labels are picks from a fixed set and zones are fixed areas, so it
  joins `OPTION_TYPES`.
- **Queued when:** never. Hotspot clicks are tested against the zone rectangle, so there is no
  "almost on it" case, provided zones are drawn with a margin. The zone editor should suggest one.
- **Adoption unit:** not needed.

**PoC:** Rectangle zones, labels mode, and the dropdown fallback. Building the dropdown fallback
first also gives the accessible baseline.

**Risks:** This type has the highest UI and accessibility cost: target size, a keyboard path, and
alt text for each zone. The WCAG AAA gate in `e2e/specs/51-a11y.spec.ts` will catch shortcuts.
Value is high but reuse is the lowest of the list, which is why it ranks here.

### 13. Number line / timeline placement (`number-line`), score 18

**Student does:** Places a marker (or several labelled markers) on a scale.

**Teacher uses it for:**

- Maths: estimating fractions and decimals.
- History: placing events in time.
- EFL: tense timelines, for example "mark when the action happened" for the past perfect against
  the past simple.

**Theory:**

- Number-line estimation (Siegler & Opfer 2003; Siegler & Booth 2004). The error measure is
  percent absolute error (PAE).
- Timeline diagrams as concept checks in grammar teaching (Thornbury 1999).

**Reuses:** `scoreNumeric` with `numericTolerance` and `numericTolerancePercent`; `ordering` for
multi-marker timelines that only check order.

**New:** An accessible slider or marker control with step and snapping, and a scale editor.

**Scoring:** Credit falls in bands of PAE, for example within 5 % gives full credit and within 10 %
gives half.

**Auto-grading:**

- **Confident when** the marker falls inside a credit band, or clearly outside all of them.
- **Queued when** the marker is within a small margin of a band edge (`near-miss`), because a
  pixel of dragging shouldn't decide between full and half credit.
- **Adoption unit:** the band edges. A teacher who keeps accepting just-outside answers is shown a
  prompt to widen the band, which is then applied to all answers.

**PoC:** One marker on a numeric scale.

**Risks:** Lower value for the EFL-first audience. The timeline variant needs labelled, non-numeric
scales.

---

## 2. Shared foundations

Build these once and several candidates get cheaper.

**F1. Marking-point engine.** Generalise `keyWordMarks` into a single `markingPointMarks(points, response, { ordered, max, keyWord?, wordLimit?, negationGuard? })`:

- Key word transformation becomes `{ ordered: true, keyWord, wordLimit }`, and its golden fixtures
  must stay byte-identical.
- Translation is `{ ordered: chunksOrdered }`.
- Marking points are `{ ordered: false, max }`.
- Dictogloss uses the same settings as marking points.

It lives in `_shared/testScoring.ts`. The fixture test `src/__tests__/testScoringFixtures.test.ts`
pins the key word transformation behaviour before anything is refactored.

**F2. Composite answer.** One `TestAnswer.response` holding a small JSON object of sub-answers
(`{ a, b }`), plus per-part correctness helpers like `clozeGapCorrectness` and
`matrixRowCorrectness`. Used by the two-part question (#4) and, through `TestAnswer.confidence`, by
the confidence layer (#8). Keep it to fixed, named parts and don't allow recursive nesting.

**F3. Tags per part.** Optional `grammarItemId` on a cell, chunk or column, so results feed the
grammar mastery aggregator at a finer level than one tag per question. Used by the paradigm table
(#1) and translation (#2). It needs one adapter in the aggregator that reads per-part correctness.

**F4. Unscored item class.** One predicate, `isScoredType`, used by totals, `calcTestQuality`,
alpha, placement engines and the response grid. Today `isAutoScorable` only excludes `open`. Used
by can-do self-rating (#3), and by the vocabulary checklist (#9) if it is report-only. It also
keeps unscored answers out of `attemptNeedsReview`.

**F5. Adoption per part.** Today `answerKey.ts` adopts decisions per whole answer (short answer,
key word transformation, open) or per gap (cloze types). Generalise this into one "adoption unit"
interface per type: `partsOf(question, response)`, `withAdoptedPart(question, partId, value,
credit)` and `responsesMatchingPart(...)` for the "apply to other students" step. Cells (#1),
chunks (#2), points (#7, #11) and band edges (#13) each implement it. The cloze path is the first
implementation to move over, and its tests pin the behaviour. The queue UI then needs only one
per-part review component instead of one per type. New `AutoGradeReason` values (`negation`,
`unreliable`) are added here too, with their queue labels in all five locales.

---

## 3. Considered, but not new types

These are better delivered as authoring aids or modes of existing types:

- **Word or sentence stress marking:** a hot-text authoring aid. Syllables are split with hyphens,
  and the stressed syllable is the correct fragment.
- **Odd one out / word associates:** multiple-choice or multiple-response with a layout hint.
- **Table cloze in rich text:** the cloze editor has no table extension. The paradigm table (#1)
  covers the real need with structure and per-column insight.
- **Comparative judgement of open answers:** a grading mode, not a question type. The existing
  `ComparativeGrading` and matchup log could be pointed at the open answers of a test.
- **Integrated skills tasks:** a combination of section audio or passage with a rubric-scored
  `open` or `audio-response`. The builder can already do this.
- **Concept maps:** low reuse, and they can't be scored deterministically without heavy
  constraints. Not worth it now.
- **Anything scored by AI or another non-deterministic model** (free-text meaning, pronunciation
  through speech recognition): out of scope under `CLAUDE.md` and plan §6.1. Rule-based scoring
  with the queue handling doubtful cases covers the same ground in a form a teacher can check.

---

## 4. Suggested PoC order

| Step | Contents                                                                                        | Why                                                                                                                                          |
| ---- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | Paradigm table (#1), letter tiles (#5)                                                          | No scorer work (cloze and sentence-builder scorers as they are), high weekly use, proves the per-column insight view                         |
| 2    | F1 marking-point engine and F5 adoption per part, then translation (#2) and marking points (#7) | One scorer refactor and one adoption refactor unlock the two highest-value text types. Key word transformation and cloze fixtures guard both |
| 3    | F4 unscored class, then can-do self-rating (#3); confidence layer in `report` mode (#8)         | Both are metacognition features that share the calibration view                                                                              |
| 4    | F2 composite answer, then two-part (#4); multi-select grid (#6)                                 | Both change response shapes, so the readers of answers get updated once                                                                      |
| 5    | Vocabulary checklist (#9), read-aloud (#10), dictogloss (#11)                                   | Each needs data curation or a new interaction, and each benefits from steps 2–3                                                              |
| 6    | Image labelling (#12), number line (#13)                                                        | New interaction models with the highest accessibility cost                                                                                   |

Before a PoC becomes a real type, also cover the items new types tend to miss:

1. Stripping the answer key in `get-test-assignment`.
2. The type's four-part auto-grading contract (scorer, confident rule, queue reasons, adoption
   unit) pinned by golden fixtures in `testScoringFixtures.test.ts`.
3. Its entry in `QUESTION_TYPE_GROUPS`, which `questionTypes.test.ts` checks. Then the docs: the
   in-app docs, the README and possibly the landing page.

---

## 5. Brainstorm round 2

A second pass, looking for types that build on what round 1 adds (the marking-point engine, the
paradigm table layout, the unscored class, the read-aloud overlay) or on parts of the app round 1
didn't use (proofreading marks, rubric scoring by students, linker data, the mediation part of
CEFR). Scored the same way (3·R + 2·V + E). The scores assume the round-1 foundations already
exist, because most of these reuse them.

| #     | Candidate                               | Delivered as                               | R   | V   | E   | Score |
| ----- | --------------------------------------- | ------------------------------------------ | --- | --- | --- | ----- |
| R2-1  | Word-limited note / table completion    | mode of cloze (`gapWordLimit`)             | 5   | 4   | 5   | 28    |
| R2-2  | Sentence combining                      | mode of key word transformation            | 5   | 4   | 4   | 27    |
| R2-3  | Rating scale / questionnaire            | generalisation of #3, unscored             | 5   | 3   | 5   | 26    |
| R2-4  | Rate-the-sample (calibrated assessment) | new type                                   | 4   | 4   | 3   | 23    |
| R2-5  | Mediation (relay an L1 text in L2)      | source mode of dictogloss (#11)            | 4   | 4   | 3   | 23    |
| R2-6  | Grammaticality judgement (timed)        | new type on matrix + error correction      | 4   | 3   | 4   | 22    |
| R2-7  | Proofreading-marks task                 | new type                                   | 4   | 3   | 3   | 21    |
| R2-8  | Elicited imitation (listen and repeat)  | new type, shares the read-aloud overlay    | 4   | 3   | 3   | 21    |
| R2-9  | Phonemic (IPA) transcription            | mode of short answer                       | 4   | 2   | 4   | 20    |
| R2-10 | Discourse completion (pragmatics)       | MC layout + rubric template; branching new | 3   | 4   | 2   | 19    |

### R2-1 Word-limited note / table completion (28)

- **What:** Gap-fill in notes, a table or a flow-chart, under a rule like "NO MORE THAN TWO
  WORDS AND/OR A NUMBER". The answer is copied from a reading text or heard in a listening clip.
- **Teacher use:** Cambridge Listening and Reading note/sentence completion, IELTS completion
  tasks, and lessons on reading for specific information.
- **Theory:**
    - Information-transfer tasks (Palmer 1982).
    - Scanning and selective listening as sub-skills (Field 2008).
    - The word limit separates finding the answer from producing language: the construct is
      comprehension, not writing.
- **Reuses:**
    - Cloze gaps and tolerance.
    - The word-limit rule and `answerWordCount` from key word transformation.
    - The paradigm table layout (#1) for table completion.
    - Section passages and audio.
- **Auto-grading:** The cloze contract per gap. An answer over the word limit is wrong, as in the
  exams, and that counts as confident. The adoption unit is the gap.

### R2-2 Sentence combining (27)

- **What:** Two or three short sentences plus a required linker (_although, despite, which,
  unless_). The student writes one sentence.
- **Teacher use:** Linkers, relative clauses, cohesion practice before writing tasks.
- **Theory:**
    - Sentence-combining research (Strong 1986; meta-analysis in Graham & Perin 2007).
    - Cohesion (Halliday & Hasan 1976).
    - The CEFR coherence and cohesion scale.
- **Reuses:**
    - Key word transformation, with the key word as the linker.
    - The marking-point engine (F1) for ordered chunks.
    - Grammar tagging through `linkedGrammarItemIds`. The relative-clause items in
      `src/data/grammarStandards.ts` cover the most common combining targets.
- **Auto-grading:** The key word transformation contract. The adoption unit is the chunk.

### R2-3 Rating scale / questionnaire (26, unscored)

- **What:** Free Likert-style statements (a 3–7 point scale or a slider) with an optional comment.
  It generalises #3 from Can-Do descriptors to any statement.
- **Teacher use:**
    - Motivation and attitude questionnaires.
    - Unit evaluations.
    - Anxiety checks such as items adapted from FLCAS (Horwitz, Horwitz & Cope 1986).
    - Exit tickets.
- **Theory:** The L2 Motivational Self System (Dörnyei 2005), student voice, and Likert scaling.
- **Reuses:** The #3 UI, the matrix layout, and F4.
- **Auto-grading:** Not applicable.
- **Risk:** Questions about wellbeing collect sensitive data. It needs an "anonymous results"
  option (class aggregates only), and the privacy page has to be updated.

### R2-4 Rate-the-sample (23)

- **What:** The student scores an exemplar answer with the task's rubric, and optionally explains
  one score. Credit depends on how close each criterion is to the teacher's reference score.
- **Teacher use:**
    - Teaching the rubric before a writing task.
    - Preparing students for peer review.
    - Checking whether students understand what "good" looks like.
- **Theory:**
    - Sadler (1989) on formative assessment and "guild knowledge".
    - Calibrated Peer Review (Russell 2004).
    - Feedback literacy (Carless & Boud 2018).
- **Reuses:**
    - `RubricTaskScorer`, rubric snapshots, `rubricTaskScoring.ts`.
    - The peer review aggregator, which already compares raters.
- **Auto-grading:** Confident on the distance per criterion (a level within ±tolerance gives full
  credit, one level further gives half). The optional explanation makes it `manual-type` for that
  part only.

### R2-5 Mediation (23)

- **What:** Read an L1 (Dutch) text, then pass on specific information in L2, for example an email
  to an exchange partner.
- **Teacher use:** Mediation tasks, which the CEFR Companion Volume (2020) added and newer
  curricula increasingly assess.
- **Theory:**
    - The CEFR CV mediation scales: relaying specific information, processing text.
    - The communicative purpose of translation (Cook 2010).
- **Reuses:**
    - The dictogloss contract (#11): marking points for the information, a rubric for the language.
    - Section passages with `contentLanguage` for the L1 source.
- **Recommendation:** Make the source of #11 configurable (`audio | text`) instead of adding a
  separate type.

### R2-6 Grammaticality judgement (22)

- **What:** A list of sentences. The student decides "correct / incorrect" for each within a short
  per-item time limit, and optionally corrects the incorrect ones.
- **Teacher use:** Quick grammar diagnostics. The timed version separates knowledge a student can
  use automatically from rules they have only memorised.
- **Theory:**
    - Implicit versus explicit knowledge measured with a timed grammaticality judgement test
      (Ellis 2005; Ellis et al. 2009).
    - Noticing (Schmidt 1990).
- **Reuses:**
    - Matrix rows (two columns).
    - Error correction for the correction step.
    - The proctoring timer.
- **New:** A time limit per row.
- **Auto-grading:** The judgement is a pick, so it's confident. The correction follows the
  short-answer / near-miss rules.

### R2-7 Proofreading-marks task (21)

- **What:** The student marks the errors in a passage with the app's proofreading symbols (from
  the proofreading-marks epic, #1346).
- **Teacher use:** Teaching students the code their teacher uses on their essays, and practising
  editing.
- **Theory:**
    - Ferris (2002, 2006) on coded error feedback in L2 writing: students who understand the code
      act on more of the feedback.
    - Metalinguistic awareness.
- **Reuses:**
    - The `proofMarks` registry, glyphs and mark palette.
    - `DocumentMark` anchors.
    - The `errorPassage` key format from error correction, with a symbol per error.
- **Auto-grading:**
    - Location and symbol both right: full credit, confident.
    - Right location, wrong symbol: partial credit, confident.
    - The anchor only partly overlaps an error: queued (`near-miss`).
    - Adoption unit: an accepted alternative symbol for that error.

### R2-8 Elicited imitation (21)

- **What:** The student hears a sentence once and repeats it while recording. The sentences get
  longer and harder.
- **Teacher use:** A quick oral proficiency check, either for speaking placement or as a speaking
  baseline.
- **Theory:**
    - Elicited imitation as a global proficiency measure (Ortega et al. 2002).
    - Elicited imitation as a measure of implicit knowledge (Erlam 2006).
    - Chunking limits in working memory.
- **Reuses:**
    - The `audio-response` recording.
    - `dictationText` as the target sentence.
    - The read-aloud miscue overlay (#10), so the teacher taps missing or changed words.
    - Ortega's 0–4 per-sentence scale as a rubric template.
- **Auto-grading:** `manual-type`. The score is computed from the teacher's marks, as in #10.

### R2-9 Phonemic (IPA) transcription (20)

- **What:** A short answer typed in IPA, using an on-screen symbol palette.
- **Teacher use:** Pronunciation units in upper secondary, and teacher-training courses.
- **Theory:** Phonological awareness, and phonemic notation as a support for perception.
- **Reuses:**
    - Short answer.
    - `characterKeyShortcuts` for the palette.
    - The Free Dictionary API phonetics as an authoring aid.
- **New:** IPA-aware tolerance (optional length and stress marks, and treating `ɹ` and `r` as the
  same).
- **Auto-grading:** The short-answer contract.

### R2-10 Discourse completion (19)

- **What:** A situation and a dialogue with one turn missing. Either the student picks the most
  appropriate reply (multiple-choice discourse completion), or writes it (written discourse
  completion, scored with a rubric). Optional branching dialogues are the expensive part.
- **Teacher use:**
    - Requests, apologies and refusals.
    - Register and politeness.
    - Opening and closing emails.
- **Theory:**
    - Discourse Completion Tasks (Blum-Kulka, House & Kasper 1989).
    - Pragmatic competence (Bachman & Palmer 1996; Kasper & Rose 2002).
    - The CEFR sociolinguistic appropriateness scale.
- **Recommendation:** Ship the multiple-choice and written versions as a dialogue layout for
  multiple choice plus a rubric template for `open`. Branching only if there is demand.

### Round 2: not new types

- **Spot the difference while listening:** hot-text with section audio, where the student clicks
  the words that differ from the clip. This is an authoring aid.
- **Timed sprint ("as many as you can in 60 s"):** a section or test mode, not a question type.
- **Mathematical expressions:** checking that two expressions are equal by evaluating them at
  seeded points is deterministic. It is outside the EFL-first focus, so revisit if maths teachers
  ask for it.
- **Free-hand drawing on a canvas:** manual grading only, and the paper/scan route already covers
  it.
