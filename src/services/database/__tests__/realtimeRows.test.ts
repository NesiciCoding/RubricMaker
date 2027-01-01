import { describe, it, expect } from 'vitest';
import { canApplyRow, decodeRealtimeEvent, hydrateCanOverwrite, ROSTER_SCOPED_TABLES } from '../realtimeRows';
import { AttachmentSync } from '../AttachmentSync';
import { adapterWithClient, makePagedClient } from './supabaseTestUtils';

type Row = Record<string, unknown>;
const item = (id: string) => ({ id, marker: 'M' });
const dataRow = (id = 'x1'): Row => ({ id, owner_id: 'o1', data: item(id) });

// table → [fetch method on the adapter, the collection key it fills, sample row]
const CASES: Array<[string, string, string, Row]> = [
    ['rubrics', 'fetchRubrics', 'rubrics', dataRow()],
    ['folders', 'fetchFolders', 'folders', dataRow()],
    ['classes', 'fetchClasses', 'classes', dataRow()],
    ['students', 'fetchStudents', 'students', dataRow()],
    ['student_rubrics', 'fetchStudentRubrics', 'studentRubrics', { ...dataRow(), is_peer_review: false }],
    ['student_rubrics', 'fetchPeerReviews', 'peerReviews', { ...dataRow(), is_peer_review: true }],
    [
        'favorite_standards',
        'fetchFavoriteStandards',
        'favoriteStandards',
        { guid: 'x1', owner_id: 'o1', data: item('x1') },
    ],
    ['self_assessments', 'fetchSelfAssessments', 'selfAssessments', dataRow()],
    ['speaking_sessions', 'fetchSpeakingSessions', 'speakingSessions', dataRow()],
    ['analysis_results', 'fetchAnalysisResults', 'analysisResults', dataRow()],
    ['tests', 'fetchTests', 'tests', dataRow()],
    ['student_tests', 'fetchStudentTests', 'studentTests', dataRow()],
    ['essay_templates', 'fetchEssayTemplates', 'essayTemplates', dataRow()],
    ['grading_tasks', 'fetchGradingTasks', 'gradingTasks', dataRow()],
    ['essay_batch_assignments', 'fetchEssayBatchAssignments', 'essayAssignments', dataRow()],
    ['essay_offline_submissions', 'fetchEssayOfflineSubmissions', 'essaySubmissions', dataRow()],
    ['user_templates', 'fetchUserTemplates', 'userTemplates', dataRow()],
    ['flashcard_decks', 'fetchFlashcardDecks', 'flashcardDecks', dataRow()],
    ['flashcard_assignments', 'fetchFlashcardAssignments', 'flashcardAssignments', dataRow()],
    ['flashcard_reviews', 'fetchFlashcardReviews', 'flashcardReviews', dataRow()],
    ['standard_mastery_targets', 'fetchStandardMasteryTargets', 'standardMasteryTargets', dataRow()],
    ['news_flashes', 'fetchNewsFlashes', 'newsFlashes', dataRow()],
    ['news_flash_reads', 'fetchNewsFlashReads', 'newsFlashReads', dataRow()],
    ['question_bank_items', 'fetchQuestionBank', 'questionBank', dataRow()],
    ['document_comments', 'fetchDocumentComments', 'documentComments', dataRow()],
    ['notification_dismissals', 'fetchNotificationDismissals', 'notificationDismissals', dataRow()],
    ['comparative_matchups', 'fetchComparativeMatchups', 'comparativeMatchups', dataRow()],
    [
        'messages',
        'fetchMessages',
        'messages',
        {
            id: 'x1',
            student_id: 's1',
            context_type: 'rubric',
            context_id: 'r1',
            context_label: 'Rubric',
            sender: 'teacher',
            body: 'hello',
            created_at: '2026-01-01T00:00:00.000Z',
            read_by_teacher: true,
            read_by_student: false,
        },
    ],
];

describe('realtime row decoding matches the fetch it replaces', () => {
    it.each(CASES)('%s → %s', async (table, fetchMethod, key, row) => {
        const adapter = adapterWithClient(makePagedClient(table, [row]), 'o1') as unknown as Record<
            string,
            () => Promise<unknown[]>
        >;
        const fetched = await adapter[fetchMethod]();

        const insert = decodeRealtimeEvent(table, { eventType: 'INSERT', new: row, old: {}, errors: null });
        const update = decodeRealtimeEvent(table, { eventType: 'UPDATE', new: row, old: { id: 'x1' }, errors: [] });

        expect(insert).toEqual([{ key, action: 'upsert', id: (row.id ?? row.guid) as string, item: fetched[0] }]);
        expect(update).toEqual(insert);
    });

    it.each([...new Set(CASES.map((c) => c[0]))])('%s: a delete is matched on its key column', (table) => {
        const row = CASES.find((c) => c[0] === table)![3];
        const idColumn = table === 'favorite_standards' ? 'guid' : 'id';
        const changes = decodeRealtimeEvent(table, { eventType: 'DELETE', new: {}, old: { [idColumn]: 'x1' } });
        expect(changes).not.toBeNull();
        expect(changes!.every((c) => c.action === 'delete' && c.id === 'x1')).toBe(true);
        expect(changes!.map((c) => c.key)).toEqual(
            table === 'student_rubrics' ? ['studentRubrics', 'peerReviews'] : [CASES.find((c) => c[0] === table)![2]]
        );
        void row;
    });
});

// table → collection key, the AttachmentSync hydrate it must match
const FILE_TABLES = [['attachments', 'attachments', 'hydrateAttachments']] as const;

describe.each(FILE_TABLES)('%s rows', (table, key, hydrate) => {
    // A row from before the device blob store can still hold the file inline; neither path may
    // bring those bytes back into state.
    const meta = { id: 'a1', name: 'file', size: 3, dataUrl: 'data:x;base64,AAA' };
    it.each([
        ['an uploaded file', { id: 'a1', owner_id: 'o1', data: meta, storage_path: 'o1/a1' }],
        ['a file never uploaded', { id: 'a1', owner_id: 'o1', data: meta, storage_path: null }],
    ])('decode %s exactly as the hydrate builds it', async (_label, row) => {
        const adapter = adapterWithClient(makePagedClient(table, [row]), 'o1');
        const [hydrated] = await new AttachmentSync(adapter)[hydrate]();

        const changes = decodeRealtimeEvent(table, { eventType: 'UPDATE', new: row, old: { id: 'a1' } });

        expect(changes).toEqual([{ key, action: 'upsert', id: 'a1', item: hydrated }]);
        expect(hydrated.dataUrl).toBe('');
    });

    it('match a delete on its id', () => {
        expect(decodeRealtimeEvent(table, { eventType: 'DELETE', old: { id: 'a1' } })).toEqual([
            { key, action: 'delete', id: 'a1' },
        ]);
    });
});

describe('rows a hydrate in flight could overwrite', () => {
    it('are those whose collection has no updatedAt to keep the newer copy by', () => {
        expect(hydrateCanOverwrite('attachments')).toBe(true);
        expect(hydrateCanOverwrite('favorite_standards')).toBe(true);
        expect(hydrateCanOverwrite('students')).toBe(false);
        expect(hydrateCanOverwrite('student_rubrics')).toBe(false);
        expect(hydrateCanOverwrite('no_such_table')).toBe(false);
    });
});

describe('events that cannot be applied safely', () => {
    const row = dataRow();
    it.each([
        ['an unknown table', 'comment_bank', { eventType: 'INSERT', new: row }],
        ['a server-flagged error', 'students', { eventType: 'UPDATE', new: row, errors: ['payload too large'] }],
        ['a missing row', 'students', { eventType: 'UPDATE', new: undefined }],
        ['a row without its data column', 'students', { eventType: 'UPDATE', new: { id: 'x1', owner_id: 'o1' } }],
        ['a row without an id', 'students', { eventType: 'INSERT', new: { data: item('x1') } }],
        ['a delete that does not name the row', 'students', { eventType: 'DELETE', old: {} }],
        ['an unknown event type', 'students', { eventType: 'TRUNCATE', new: row }],
    ])('returns null for %s', (_label, table, event) => {
        expect(decodeRealtimeEvent(table, event)).toBeNull();
    });

    it('knows which tables it can apply and which depend on a roster scope', () => {
        expect(canApplyRow('students')).toBe(true);
        expect(canApplyRow('attachments')).toBe(true);
        for (const t of ['comment_bank', 'comment_snippets', 'user_settings']) {
            expect(canApplyRow(t)).toBe(false);
        }
        expect([...ROSTER_SCOPED_TABLES].sort()).toEqual(['classes', 'student_rubrics', 'students']);
    });

    it.each(['grade_scales', 'export_templates'])('%s is refetched so shared-row markers stay correct', (table) => {
        expect(canApplyRow(table)).toBe(false);
        expect(decodeRealtimeEvent(table, { eventType: 'UPDATE', new: dataRow() })).toBeNull();
    });
});
