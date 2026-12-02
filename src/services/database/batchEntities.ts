import type {
    Rubric,
    Folder,
    GradeScale,
    CommentBankItem,
    QuestionBankItem,
    DocumentComment,
    DocumentMark,
    NotificationDismissal,
    ComparativeMatchup,
    SelfAssessment,
    DocumentAnalysisResult,
    Test,
    StudentTest,
    EssayTemplate,
    EssayAssignment,
    EssaySubmission,
    GradingTask,
    UserTemplate,
    FlashcardDeck,
    FlashcardAssignment,
    FlashcardReview,
    MasteryTarget,
    NewsFlash,
    NewsFlashRead,
    StudentRubric,
} from '../../types';

type Row = Record<string, unknown>;

export interface BatchSpec<T> {
    table: string;
    /** Conflict target of the upsert; every registered table here is keyed on `id`. */
    onConflict: string;
    /** Column the id lives in, and the column a delete must also match on (ownership). */
    idColumn: string;
    ownerColumn: string;
    id(item: T): string;
    row(item: T, uid: string): Row;
    /** False for write-only tables (no per-row delete exists either). */
    deletable: boolean;
}

function simple<T extends { id: string }>(table: string, extra?: (item: T) => Row): BatchSpec<T> {
    return {
        table,
        onConflict: 'id',
        idColumn: 'id',
        ownerColumn: 'owner_id',
        deletable: true,
        id: (item) => item.id,
        row: (item, uid) => ({ id: item.id, owner_id: uid, ...extra?.(item), data: item }),
    };
}

/**
 * Entities that can be written many-at-once. Each `row` must produce exactly what the matching
 * per-row `upsertX` in SupabaseAdapter sends — a test pins the two together, so a column added to
 * one has to be added to the other.
 */
export const BATCH_ENTITIES: Record<string, BatchSpec<never>> = {
    rubric: simple<Rubric>('rubrics', (r) => ({ created_at: r.createdAt, updated_at: r.updatedAt })),
    folder: simple<Folder>('folders', (f) => ({ created_at: f.createdAt, updated_at: f.updatedAt ?? f.createdAt })),
    gradeScale: simple<GradeScale>('grade_scales'),
    commentBankItem: simple<CommentBankItem>('comment_bank'),
    questionBankItem: simple<QuestionBankItem>('question_bank_items'),
    documentComment: simple<DocumentComment>('document_comments'),
    documentMark: simple<DocumentMark>('document_marks', () => ({ updated_at: new Date().toISOString() })),
    notificationDismissal: simple<NotificationDismissal>('notification_dismissals'),
    comparativeMatchup: simple<ComparativeMatchup>('comparative_matchups'),
    selfAssessment: simple<SelfAssessment>('self_assessments', (sa) => ({
        rubric_id: sa.rubricId,
        student_id: sa.studentId,
    })),
    analysisResult: simple<DocumentAnalysisResult>('analysis_results', (r) => ({
        student_id: r.studentId,
        rubric_id: r.rubricId,
    })),
    test: simple<Test>('tests'),
    studentTest: simple<StudentTest>('student_tests'),
    essayTemplate: simple<EssayTemplate>('essay_templates'),
    gradingTask: simple<GradingTask>('grading_tasks'),
    essayOfflineSubmission: simple<EssaySubmission>('essay_offline_submissions'),
    userTemplate: simple<UserTemplate>('user_templates'),
    flashcardDeck: simple<FlashcardDeck>('flashcard_decks'),
    standardMasteryTarget: simple<MasteryTarget>('standard_mastery_targets'),
    newsFlash: simple<NewsFlash>('news_flashes'),
    flashcardReview: simple<FlashcardReview>('flashcard_reviews', (r) => ({
        deck_id: r.deckId,
        student_id: r.studentId,
    })),
    flashcardAssignment: {
        table: 'flashcard_assignments',
        onConflict: 'id',
        idColumn: 'id',
        ownerColumn: 'owner_id',
        deletable: true,
        id: (a: FlashcardAssignment) => `${a.deckId}:${a.studentId}`,
        row: (a: FlashcardAssignment, uid: string) => ({
            id: `${a.deckId}:${a.studentId}`,
            owner_id: uid,
            deck_id: a.deckId,
            student_id: a.studentId,
            data: a,
        }),
    },
    essayBatchAssignment: {
        table: 'essay_batch_assignments',
        onConflict: 'id',
        idColumn: 'id',
        ownerColumn: 'owner_id',
        deletable: true,
        id: (a: EssayAssignment) => `${a.teacherKey}:${a.studentId}`,
        row: (a: EssayAssignment, uid: string) => ({ id: `${a.teacherKey}:${a.studentId}`, owner_id: uid, data: a }),
    },
    newsFlashRead: {
        ...simple<NewsFlashRead>('news_flash_reads', (r) => ({ flash_id: r.flashId, student_id: r.studentId })),
        deletable: false,
    },
    // Peer reviews are rows of the grades table, owned by whoever graded them.
    peerReview: {
        table: 'student_rubrics',
        onConflict: 'id',
        idColumn: 'id',
        ownerColumn: 'grader_id',
        deletable: true,
        id: (sr: StudentRubric) => sr.id,
        row: (sr: StudentRubric, uid: string) => ({
            id: sr.id,
            grader_id: uid,
            rubric_id: sr.rubricId,
            student_id: sr.studentId,
            is_peer_review: true,
            data: sr,
        }),
    },
} as unknown as Record<string, BatchSpec<never>>;

export function isBatchEntity(entity: string): boolean {
    return Object.prototype.hasOwnProperty.call(BATCH_ENTITIES, entity);
}

/** Rows per request: keeps one body comfortably under typical gateway limits. */
export const BATCH_CHUNK_SIZE = 200;
