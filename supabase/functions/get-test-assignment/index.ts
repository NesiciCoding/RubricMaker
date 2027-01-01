// Edge Function: get-test-assignment
// Returns the student-facing content of a test assignment.
//
// Mirrors get-essay-assignment: this is the only way an anonymous (or portal)
// student session can read test content for a bare share-code link. Direct REST
// access to `tests` for anonymous users is not granted (only the owning teacher,
// and — via a separate scoped policy from migration 044 — a portal-authenticated
// student with a persisted test_assignments row).
//
// Security model:
//   - Caller must supply a valid JWT (anonymous or email-authenticated).
//   - Any authenticated user who presents a valid assignment ID can read it. The
//     random nanoid ID is the access credential; brute-force is infeasible.
//   - test_assignments.test_id has no FK-enforced owner match, so the lookup below
//     also checks owner_id to prevent an assignment row from leaking a different
//     teacher's test content.

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import {
    sentenceBuilderTiles,
    stripErrorKey,
    stripProofKey,
    stripMatrixKey,
    stripParadigmKey,
    stripTwoPartKey,
    stripImageLabelKey,
    stripNumberLineKey,
    stripEiKey,
    stripRateSampleKey,
    stripGjtKey,
    stripVocabChecklistKey,
    type ScorableQuestion,
} from '../_shared/testScoring.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { isAssignmentNotYetOpen } from '../_shared/assignmentWindow.ts';
import { parseExtraTimePercent } from '../_shared/accommodations.ts';

const CORS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function json(body: unknown, status = 200) {
    return new Response(JSON.stringify(body), {
        status,
        headers: { ...CORS, 'Content-Type': 'application/json' },
    });
}

interface RawOption {
    feedback?: unknown;
    isCorrect?: boolean;
    [key: string]: unknown;
}

interface RawCategorizeItem {
    categoryId?: unknown;
    [key: string]: unknown;
}

interface RawMatrixRow {
    correctColumnId?: unknown;
    [key: string]: unknown;
}

interface RawQuestion {
    options?: RawOption[];
    matrixRows?: RawMatrixRow[];
    dictationText?: unknown;
    transcript?: unknown;
    explanation?: unknown;
    errorPassage?: unknown;
    proofPassage?: unknown;
    sentenceTargets?: unknown;
    categorizeItems?: RawCategorizeItem[];
    expectedAnswer?: unknown;
    expectedAnswers?: unknown;
    partialAnswers?: unknown;
    markingPoints?: unknown;
    twoPart?: unknown;
    vocabChecklistItems?: unknown;
    expectedNumericValue?: unknown;
    numericTolerance?: unknown;
    numericTolerancePercent?: unknown;
    correctBoolean?: unknown;
    hotTextCorrectIndices?: unknown;
    eloRating?: unknown;
    [key: string]: unknown;
}

// Removes fields that only exist to score an answer or calibrate item difficulty, not to render
// the question — options[].isCorrect, expectedAnswer(s), partialAnswers, markingPoints, expectedNumericValue, numericTolerance(Percent),
// correctBoolean, hotTextCorrectIndices, categorizeItems[].categoryId, matrixRows[].correctColumnId(s), each image-label zone's
// correctLabel/isTarget (its labels go as one alphabetical list), and eloRating (roadmap
// Phase 25.4/25.5 staircase self-calibration, teacher-only) are read server/teacher-side only, so
// a student reading this response (e.g. via devtools) must never see them.
//
// matchingPairs/orderItems are NOT stripped here: their correctness is structurally inherent to
// the same fields StudentTestPage's QuestionCard needs to render the question (paired left/right
// text, item order), and the offline-embedded-test-content link format already ships that same
// structure today. Untangling that is a data-model change affecting the offline path too —
// tracked separately, not part of this endpoint's scope. categorizeItems is different: the
// student-facing category *options* come from the separate `categories` field (CategorizeAnswer
// in StudentTestPage renders `question.categories`, not categorizeItems[].categoryId), so
// categoryId is a pure answer key with no rendering dependency and is safe to strip.
// paradigm-table keeps its given cells and loses every gap's accepted answers;
// error-correction keeps its fragments but loses the corrections; sentence-builder swaps the accepted
// sentences for the shuffled tiles so the answer order isn't shipped.
function studentSafeBuilderFields(q: RawQuestion, errorPassage: unknown, sentenceTargets: unknown) {
    return {
        ...(typeof errorPassage === 'string' ? { errorPassage: stripErrorKey(errorPassage) } : {}),
        ...(Array.isArray(sentenceTargets)
            ? { sentenceTiles: sentenceBuilderTiles({ ...q, sentenceTargets } as unknown as ScorableQuestion) }
            : {}),
    };
}

function toStudentSafeTest(test: { questions?: RawQuestion[]; [key: string]: unknown }) {
    if (!test || !Array.isArray(test.questions)) return test;
    // Explanations and listening transcripts are only revealed after submission in practice mode;
    // everywhere else the client gate is not enough, so they never leave the server.
    const practice = test.mode === 'practice';
    const sections = Array.isArray(test.sections)
        ? (test.sections as Record<string, unknown>[]).map(({ transcript, ...section }) =>
              practice && transcript !== undefined ? { ...section, transcript } : section
          )
        : undefined;
    return {
        ...test,
        ...(sections ? { sections } : {}),
        questions: test.questions.map((q) => {
            const {
                expectedAnswer: _ea,
                expectedAnswers: _eas,
                partialAnswers: _pas,
                markingPoints: _mp,
                expectedNumericValue: _env,
                numericTolerance: _nt,
                numericTolerancePercent: _ntp,
                correctBoolean: _cb,
                hotTextCorrectIndices: _hci,
                eloRating: _er,
                options,
                categorizeItems,
                matrixRows,
                paradigmRows,
                twoPart,
                vocabChecklistItems,
                imageLabelZones,
                imageLabelDistractors,
                imageLabelLabels: _ill,
                numberLineTargets,
                numberLineBands: _nlb,
                eiSentences,
                rateSample,
                gjtItems,
                dictationText,
                transcript,
                explanation,
                errorPassage,
                proofPassage,
                sentenceTargets,
                ...rest
            } = q;
            return {
                ...rest,
                ...(options
                    ? {
                          options: options.map(({ isCorrect: _ic, feedback, ...opt }) =>
                              practice && feedback !== undefined ? { ...opt, feedback } : opt
                          ),
                      }
                    : {}),
                ...(categorizeItems
                    ? { categorizeItems: categorizeItems.map(({ categoryId: _cid, ...item }) => item) }
                    : {}),
                ...(practice && transcript !== undefined ? { transcript } : {}),
                ...(practice && explanation !== undefined ? { explanation } : {}),
                // A TTS dictation needs its text on the client to be spoken; with an uploaded clip it's a pure answer key.
                ...studentSafeBuilderFields(q, errorPassage, sentenceTargets),
                ...(typeof proofPassage === 'string' ? { proofPassage: stripProofKey(proofPassage) } : {}),
                ...(dictationText !== undefined && !rest.audioUrl ? { dictationText } : {}),
                ...(matrixRows ? { matrixRows: stripMatrixKey(matrixRows) } : {}),
                ...(paradigmRows !== undefined ? { paradigmRows: stripParadigmKey(paradigmRows) } : {}),
                ...(twoPart !== undefined ? { twoPart: stripTwoPartKey(twoPart, practice) } : {}),
                ...(vocabChecklistItems !== undefined
                    ? { vocabChecklistItems: stripVocabChecklistKey(vocabChecklistItems) }
                    : {}),
                ...(imageLabelZones !== undefined ? stripImageLabelKey(imageLabelZones, imageLabelDistractors) : {}),
                ...(eiSentences !== undefined ? { eiSentences: stripEiKey(eiSentences) } : {}),
                ...(rateSample !== undefined ? { rateSample: stripRateSampleKey(rateSample) } : {}),
                ...(numberLineTargets !== undefined
                    ? { numberLineTargets: stripNumberLineKey(numberLineTargets) }
                    : {}),
                ...(gjtItems !== undefined ? { gjtItems: stripGjtKey(gjtItems) } : {}),
            };
        }),
    };
}

serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
    if (req.method !== 'POST') {
        return new Response(JSON.stringify({ error: 'Method not allowed' }), {
            status: 405,
            headers: { ...CORS, 'Content-Type': 'application/json', Allow: 'POST, OPTIONS' },
        });
    }

    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return json({ error: 'Unauthorized' }, 401);

    const admin = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '');

    const {
        data: { user },
        error: authErr,
    } = await admin.auth.getUser(authHeader.replace('Bearer ', ''));
    if (authErr || !user) return json({ error: 'Invalid or expired token' }, 401);

    let body: { assignmentId?: string };
    try {
        body = await req.json();
    } catch {
        return json({ error: 'Invalid request body' }, 400);
    }

    const { assignmentId } = body;
    if (!assignmentId || typeof assignmentId !== 'string') {
        return json({ error: 'Missing required field: assignmentId' }, 400);
    }

    const { data: assignment, error: assignErr } = await admin
        .from('test_assignments')
        .select('owner_id, test_id, student_id, require_seb, duration_minutes, expires_at, opens_at')
        .eq('id', assignmentId)
        .single();

    if (assignErr || !assignment) return json({ error: 'Assignment not found' }, 404);

    if (assignment.expires_at && new Date(assignment.expires_at) < new Date()) {
        return json({ error: 'Assignment has expired' }, 410);
    }

    if (isAssignmentNotYetOpen(assignment.opens_at)) {
        return json({ error: 'Assignment is not open yet', opensAt: assignment.opens_at }, 423);
    }

    const { data: test, error: testErr } = await admin
        .from('tests')
        .select('data')
        .eq('id', assignment.test_id)
        .eq('owner_id', assignment.owner_id)
        .single();

    if (testErr || !test) return json({ error: 'Test not found' }, 404);

    // Best-effort: a missing/anonymized student row must not fail the whole request, the
    // accommodation just defaults off.
    const { data: student } = await admin
        .from('students')
        .select('data')
        .eq('id', assignment.student_id)
        .eq('owner_id', assignment.owner_id)
        .single();
    const readAloudAccommodation = !!(student?.data as { readAloudAccommodation?: boolean } | null)
        ?.readAloudAccommodation;
    const rawTimeAccommodation = (student?.data as { timeAccommodation?: unknown } | null)?.timeAccommodation;
    const timeAccommodation =
        rawTimeAccommodation === 'extra' || rawTimeAccommodation === 'untimed' ? rawTimeAccommodation : undefined;
    const extraTimePercent = parseExtraTimePercent(
        (student?.data as { extraTimePercent?: unknown } | null)?.extraTimePercent
    );

    return json({
        testId: assignment.test_id,
        studentId: assignment.student_id,
        requireSEB: assignment.require_seb,
        durationMinutes: assignment.duration_minutes ?? null,
        expiresAt: assignment.expires_at ?? null,
        opensAt: assignment.opens_at ?? null,
        test: toStudentSafeTest(test.data),
        readAloudAccommodation,
        timeAccommodation,
        extraTimePercent,
    });
});
