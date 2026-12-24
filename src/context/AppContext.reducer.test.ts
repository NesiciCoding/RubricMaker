import React from 'react';
import { render } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { reducer, recordAutoVersion, summarizeAction, flushToLocalStorage, useContextOrThrow } from './storeCore';
import { deleteRubricVersions, saveFolders, upsertRubricVersion } from '../store/storage';
import type { StoreData } from '../store/storage';
import { DEFAULT_FORMAT } from '../types';
import type {
    AppSettings,
    Attachment,
    Class,
    DocumentComment,
    DocumentMark,
    EssayAssignment,
    EssaySubmission,
    EssayTemplate,
    ExportTemplate,
    FlashcardAssignment,
    FlashcardDeck,
    FlashcardReview,
    FolderKind,
    GradeScale,
    GradingTask,
    Message,
    NewsFlash,
    NewsFlashRead,
    NotificationDismissal,
    QuestionBankItem,
    Rubric,
    SelfAssessment,
    SpeakingSession,
    StandardMasteryTarget,
    Student,
    StudentRubric,
    StudentTest,
    Test,
    UserTemplate,
    VocabularyItem,
} from '../types';

// The reducer only touches storage when isOffline() is true; jsdom keeps
// navigator.onLine = true and getDb() stays null, so save* is never reached.
// Mocking storage still keeps deleteRubricVersions (called unconditionally by
// DELETE_RUBRIC) deterministic.
vi.mock('../store/storage', () => {
    const names = [
        'loadStore',
        'saveRubrics',
        'saveFolders',
        'saveStudents',
        'saveClasses',
        'saveStudentRubrics',
        'saveStudentRubricsCache',
        'loadCachedStudentRubrics',
        'stripAudioForOfflineCache',
        'saveAttachments',
        'saveGradeScales',
        'saveSettings',
        'saveFavoriteStandards',
        'saveCommentBank',
        'saveExportTemplates',
        'savePeerReviews',
        'saveSelfAssessments',
        'saveSpeakingSessions',
        'saveAnalysisResults',
        'saveTests',
        'saveStudentTests',
        'saveEssayAssignments',
        'saveEssaySubmissions',
        'saveEssayTemplates',
        'saveGradingTasks',
        'saveMessages',
        'saveFlashcardDecks',
        'saveFlashcardAssignments',
        'saveFlashcardReviews',
        'saveStandardMasteryTargets',
        'saveNewsFlashes',
        'saveNewsFlashReads',
        'saveQuestionBank',
        'saveDocumentComments',
        'saveDocumentMarks',
        'saveNotificationDismissals',
        'saveComparativeMatchups',
        'saveUserTemplates',
        'importFullBackup',
        'loadPendingQueue',
        'onStorageQuotaExceeded',
        'onVoiceFeedbackDropped',
        'onAttachmentNotSaved',
        'notifyAttachmentNotSaved',
        'clearLocalData',
        'sanitizeClassYears',
        'loadRubricVersions',
        'upsertRubricVersion',
        'deleteRubricVersions',
        'isCollectionPersisted',
        'currentPersistGeneration',
        'markCollectionPersisted',
        'forgetPersistedCollection',
        'storageWriteFailureCount',
        'storagePartialWriteCount',
        'commitWatermarks',
        'invalidateWatermark',
    ];
    return Object.fromEntries(names.map((n) => [n, vi.fn()]));
});

// Controls whether isOffline() reports connected — flips the `if (isOffline())`
// save guards in the reducer so their falsy (skip-write) sides are covered, and
// lets recordAutoVersion exercise its pushOne branch.
const dbControl = vi.hoisted(() => ({
    connected: false,
    pushOne: vi.fn(),
    pushMany: vi.fn(),
}));
vi.mock('../services/database/lazyDb', () => ({
    getDb: () =>
        dbControl.connected
            ? {
                  storageSync: {
                      isConnected: () => true,
                      pushOne: dbControl.pushOne,
                      pushMany: dbControl.pushMany,
                  },
              }
            : null,
    loadDb: vi.fn(() => Promise.resolve({ storageSync: {} })),
}));

const pruneOrphanedBlobs = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock('../services/mediaStore', () => ({
    pruneOrphanedBlobs,
}));

type Action = Parameters<typeof reducer>[1];

// ─── Fixtures ────────────────────────────────────────────────────────────────

const now = '2024-01-01T00:00:00Z';

const rubric: Rubric = {
    id: 'r1',
    name: 'R1',
    subject: 'English',
    description: '',
    criteria: [{ id: 'c1', title: 'C1', description: '', weight: 100, levels: [] }],
    gradeScaleId: 'gs1',
    format: DEFAULT_FORMAT,
    attachmentIds: [],
    createdAt: now,
    updatedAt: now,
    totalMaxPoints: 100,
    scoringMode: 'weighted-percentage',
};

const student: Student = { id: 's1', name: 'Alice', classId: 'c1' };
const cls: Class = { id: 'c1', name: 'Class A' };
const gradeScale: GradeScale = { id: 'gs1', name: 'Scale', type: 'letter', ranges: [] };
const settings: AppSettings = {
    defaultGradeScaleId: 'gs1',
    theme: 'light',
    language: 'en',
    accentColor: '#3b82f6',
    defaultFormat: DEFAULT_FORMAT,
};

const studentRubric: StudentRubric = {
    id: 'sr1',
    rubricId: 'r1',
    studentId: 's1',
    entries: [{ criterionId: 'c1', levelId: null, checkedSubItems: [], comment: '' }],
    overallComment: '',
    isPeerReview: false,
};

function makeState(overrides: Partial<StoreData> = {}): StoreData {
    return {
        rubrics: [rubric],
        folders: [],
        students: [student],
        classes: [cls],
        studentRubrics: [studentRubric],
        attachments: [],
        gradeScales: [gradeScale],
        settings,
        favoriteStandards: [],
        commentBank: [],
        exportTemplates: [],
        peerReviews: [],
        selfAssessments: [],
        speakingSessions: [],
        analysisResults: [],
        userTemplates: [],
        tests: [],
        studentTests: [],
        essayAssignments: [],
        essaySubmissions: [],
        essayTemplates: [],
        gradingTasks: [],
        messages: [],
        flashcardDecks: [],
        flashcardAssignments: [],
        flashcardReviews: [],
        standardMasteryTargets: [],
        newsFlashes: [],
        newsFlashReads: [],
        questionBank: [],
        documentComments: [],
        documentMarks: [],
        notificationDismissals: [],
        comparativeMatchups: [],
        ...overrides,
    };
}

const run = (state: StoreData, action: Action): StoreData => reducer(state, action);

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('AppContext reducer — rubrics, students, classes', () => {
    beforeEach(() => vi.clearAllMocks());

    it('SET_ALL replaces the whole store', () => {
        const fresh = makeState({ rubrics: [] });
        const next = run(makeState(), { type: 'SET_ALL', payload: fresh });
        expect(next).toBe(fresh);
    });

    it('updates and deletes a rubric', () => {
        let state = makeState();
        state = run(state, { type: 'UPDATE_RUBRIC', payload: { ...rubric, name: 'R2' } });
        expect(state.rubrics[0].name).toBe('R2');

        state = run(state, { type: 'DELETE_RUBRIC', id: 'r1' });
        expect(state.rubrics).toHaveLength(0);
        expect(vi.mocked(deleteRubricVersions)).toHaveBeenCalledWith('r1');
    });

    it('archives a rubric without touching its grades, and restores it', () => {
        const grade = {
            id: 'g1',
            rubricId: 'r1',
            studentId: 's1',
            entries: [],
            overallComment: '',
            isPeerReview: false,
        } as never;
        let state = makeState({ studentRubrics: [grade] });

        state = run(state, { type: 'ARCHIVE_RUBRIC', id: 'r1' });
        expect(state.rubrics[0].archivedAt).toBeDefined();
        expect(state.studentRubrics).toHaveLength(1);
        expect(vi.mocked(deleteRubricVersions)).not.toHaveBeenCalled();

        state = run(state, { type: 'RESTORE_RUBRIC', id: 'r1' });
        expect(state.rubrics[0].archivedAt).toBeUndefined();
        expect(state.studentRubrics).toHaveLength(1);
    });

    it('moves a deleted folder\u2019s subfolders up to where it sat, and unfiles its rubrics', () => {
        const rubricInFolder = { ...rubric, folderId: 'child' };
        let state = makeState({
            rubrics: [rubricInFolder],
            folders: [
                { id: 'parent', name: 'Year 1', kind: 'rubric', createdAt: '2026-01-01T00:00:00.000Z' },
                {
                    id: 'child',
                    name: 'Essays',
                    kind: 'rubric',
                    parentId: 'parent',
                    createdAt: '2026-01-01T00:00:00.000Z',
                },
                {
                    id: 'grandchild',
                    name: 'Drafts',
                    kind: 'rubric',
                    parentId: 'child',
                    createdAt: '2026-01-01T00:00:00.000Z',
                },
                { id: 'elsewhere', name: 'Unrelated', kind: 'rubric', createdAt: '2026-01-01T00:00:00.000Z' },
            ],
        });

        state = run(state, { type: 'DELETE_FOLDER', id: 'child', kind: 'rubric' });

        expect(state.folders.map((f) => f.id)).toEqual(['parent', 'grandchild', 'elsewhere']);
        // The grandchild moves up to its grandparent rather than pointing at a folder that is gone.
        expect(state.folders.find((f) => f.id === 'grandchild')?.parentId).toBe('parent');
        expect(state.folders.find((f) => f.id === 'parent')?.parentId).toBeUndefined();
        expect(state.rubrics[0].folderId).toBeUndefined();
    });

    it('deletes a rubric together with its grades and peer reviews, leaving other rubrics alone', () => {
        const grade = (id: string, rubricId: string) =>
            ({ id, rubricId, studentId: 's1', entries: [], overallComment: '', isPeerReview: false }) as never;
        let state = makeState({
            studentRubrics: [grade('g1', 'r1'), grade('g2', 'r2')],
            peerReviews: [grade('p1', 'r1'), grade('p2', 'r2')],
        });
        state = run(state, { type: 'DELETE_RUBRIC', id: 'r1' });
        expect(state.studentRubrics.map((sr) => sr.id)).toEqual(['g2']);
        expect(state.peerReviews.map((pr) => pr.id)).toEqual(['p2']);
    });

    it('updates, archives, restores, and anonymizes students', () => {
        let state = makeState();
        state = run(state, { type: 'UPDATE_STUDENT', payload: { ...student, name: 'Bobby' } });
        expect(state.students[0].name).toBe('Bobby');

        state = run(state, { type: 'DELETE_STUDENT', id: 's1' });
        expect(state.students[0].archivedAt).toBeDefined();

        state = run(state, { type: 'RESTORE_STUDENT', id: 's1' });
        expect(state.students[0].archivedAt).toBeUndefined();

        state = run(state, { type: 'ANONYMIZE_STUDENT', id: 's1' });
        expect(state.students[0].name).toBe('Student-s1');
        expect(state.students[0].anonymizedAt).toBeDefined();
    });

    it('adds, updates, and deletes classes', () => {
        let state = makeState();
        state = run(state, { type: 'ADD_CLASS', payload: { id: 'c2', name: 'Class B' } });
        expect(state.classes).toHaveLength(2);

        state = run(state, { type: 'UPDATE_CLASS', payload: { ...cls, name: 'Renamed' } });
        expect(state.classes.find((c) => c.id === 'c1')?.name).toBe('Renamed');

        state = run(state, { type: 'DELETE_CLASS', id: 'c2' });
        expect(state.classes).toHaveLength(1);
    });

    it('saves a student rubric as new and updates it', () => {
        let state = makeState({ studentRubrics: [] });
        state = run(state, { type: 'SAVE_STUDENT_RUBRIC', payload: studentRubric });
        expect(state.studentRubrics).toHaveLength(1);

        state = run(state, {
            type: 'SAVE_STUDENT_RUBRIC',
            payload: { ...studentRubric, overallComment: 'Great' },
        });
        expect(state.studentRubrics).toHaveLength(1);
        expect(state.studentRubrics[0].overallComment).toBe('Great');
    });

    it('fans out collaborative entries to group siblings but keeps per-student criteria', () => {
        const collaborativeRubric: Rubric = {
            ...rubric,
            criteria: [
                { id: 'shared', title: 'Shared', description: '', weight: 50, levels: [] },
                { id: 'own', title: 'Own', description: '', weight: 50, levels: [], collaborative: false },
            ],
        };
        const groupLead: StudentRubric = {
            id: 'srA',
            rubricId: 'r1',
            studentId: 's1',
            entries: [
                { criterionId: 'shared', levelId: 'l1', checkedSubItems: [], comment: '' },
                { criterionId: 'own', levelId: 'l1', checkedSubItems: [], comment: '' },
            ],
            overallComment: 'Team',
            groupId: 'g1',
            isPeerReview: false,
        };
        const sibling: StudentRubric = {
            id: 'srB',
            rubricId: 'r1',
            studentId: 's2',
            entries: [
                { criterionId: 'shared', levelId: null, checkedSubItems: [], comment: '' },
                { criterionId: 'own', levelId: null, checkedSubItems: [], comment: '' },
            ],
            overallComment: '',
            groupId: 'g1',
            isPeerReview: false,
        };
        let state = makeState({ rubrics: [collaborativeRubric], studentRubrics: [groupLead, sibling] });
        state = run(state, { type: 'SAVE_STUDENT_RUBRIC', payload: groupLead });

        const nextSibling = state.studentRubrics.find((sr) => sr.id === 'srB')!;
        expect(nextSibling.entries.find((e) => e.criterionId === 'shared')?.levelId).toBe('l1');
        expect(nextSibling.entries.find((e) => e.criterionId === 'own')?.levelId).toBeNull();
        expect(nextSibling.overallComment).toBe('Team');
    });

    it('leaves group siblings untouched when a save opts out of the group fan-out', () => {
        const lead: StudentRubric = {
            id: 'srA',
            rubricId: 'r1',
            studentId: 's1',
            entries: [{ criterionId: 'shared', levelId: null, checkedSubItems: [], comment: '' }],
            overallComment: 'Not handed in',
            groupId: 'g1',
            isPeerReview: false,
        };
        const sibling: StudentRubric = {
            ...lead,
            id: 'srB',
            studentId: 's2',
            entries: [{ criterionId: 'shared', levelId: 'l1', checkedSubItems: [], comment: '' }],
            overallComment: 'Own comment',
        };
        let state = makeState({ studentRubrics: [lead, sibling] });
        state = run(state, { type: 'SAVE_STUDENT_RUBRIC', payload: lead, skipGroupFanOut: true });
        const untouched = state.studentRubrics.find((sr) => sr.id === 'srB')!;
        expect(untouched.overallComment).toBe('Own comment');
        expect(untouched.entries[0].levelId).toBe('l1');
    });

    it("fans out by the grade's saved rubric version when its collaborative flags differ from the live rubric", () => {
        // The live rubric marks both criteria collaborative...
        const liveRubric: Rubric = {
            ...rubric,
            criteria: [
                { id: 'shared', title: 'Shared', description: '', weight: 50, levels: [] },
                { id: 'own', title: 'Own', description: '', weight: 50, levels: [] },
            ],
        };
        // ...but this grade was taken against a version that scored 'own' individually.
        const savedVersion: Rubric = {
            ...rubric,
            criteria: [
                { id: 'shared', title: 'Shared', description: '', weight: 50, levels: [] },
                { id: 'own', title: 'Own', description: '', weight: 50, levels: [], collaborative: false },
            ],
        };
        const groupLead: StudentRubric = {
            id: 'srA',
            rubricId: 'r1',
            studentId: 's1',
            entries: [
                { criterionId: 'shared', levelId: 'l1', checkedSubItems: [], comment: '' },
                { criterionId: 'own', levelId: 'l1', checkedSubItems: [], comment: '' },
            ],
            overallComment: 'Team',
            groupId: 'g1',
            isPeerReview: false,
            rubricSnapshot: savedVersion,
        };
        const sibling: StudentRubric = {
            ...groupLead,
            id: 'srB',
            studentId: 's2',
            entries: [
                { criterionId: 'shared', levelId: null, checkedSubItems: [], comment: '' },
                { criterionId: 'own', levelId: null, checkedSubItems: [], comment: '' },
            ],
            overallComment: '',
        };
        let state = makeState({ rubrics: [liveRubric], studentRubrics: [groupLead, sibling] });
        state = run(state, { type: 'SAVE_STUDENT_RUBRIC', payload: groupLead });

        const nextSibling = state.studentRubrics.find((sr) => sr.id === 'srB')!;
        expect(nextSibling.entries.find((e) => e.criterionId === 'shared')?.levelId).toBe('l1');
        // The saved version scored 'own' individually, so the sibling keeps its own entry.
        expect(nextSibling.entries.find((e) => e.criterionId === 'own')?.levelId).toBeNull();
    });

    it("keeps a group sibling's ticks on other tiers' statements when a tiered grade fans out", () => {
        const tieredRubric: Rubric = {
            ...rubric,
            criteria: [
                {
                    id: 'shared',
                    title: 'Shared',
                    description: '',
                    weight: 100,
                    subItemMode: 'checklist',
                    levels: [
                        {
                            id: 'l1',
                            label: 'B',
                            minPoints: 1,
                            maxPoints: 1,
                            description: '',
                            subItems: [
                                { id: 'havo1', label: 'Havo', tierId: 'havo' },
                                { id: 'mavo1', label: 'Mavo', tierId: 'mavo' },
                                { id: 'both', label: 'Both' },
                            ],
                        },
                    ],
                },
            ],
        };
        const entry = (checkedSubItems: string[]) => ({
            criterionId: 'shared',
            levelId: 'l1',
            checkedSubItems,
            comment: '',
        });
        const havoLead: StudentRubric = {
            id: 'srA',
            rubricId: 'r1',
            studentId: 's1',
            entries: [entry(['havo1', 'both'])],
            overallComment: '',
            groupId: 'g1',
            isPeerReview: false,
            tierId: 'havo',
            rubricSnapshot: tieredRubric,
        };
        const mavoSibling: StudentRubric = {
            ...havoLead,
            id: 'srB',
            studentId: 's2',
            tierId: 'mavo',
            entries: [entry(['mavo1'])],
        };
        let state = makeState({ rubrics: [tieredRubric], studentRubrics: [havoLead, mavoSibling] });
        state = run(state, { type: 'SAVE_STUDENT_RUBRIC', payload: havoLead });

        const sibling = state.studentRubrics.find((sr) => sr.id === 'srB')!;
        expect(sibling.entries[0].checkedSubItems).toEqual(['havo1', 'both', 'mavo1']);
        expect(sibling.tierId).toBe('mavo');
    });

    it('soft-deletes student rubrics by student and by group scope, and restores them', () => {
        const srB: StudentRubric = { ...studentRubric, id: 'srB', studentId: 's2', groupId: 'g1' };
        let state = makeState({ studentRubrics: [{ ...studentRubric, groupId: 'g1' }, srB] });

        // group scope: both siblings soft-deleted
        state = run(state, { type: 'DELETE_STUDENT_RUBRIC', id: 'sr1', scope: 'group' });
        expect(state.studentRubrics.every((sr) => sr.deletedAt)).toBe(true);

        // student scope: only the target is deleted and detached from the group
        state = makeState({ studentRubrics: [{ ...studentRubric, groupId: 'g1' }, srB] });
        state = run(state, { type: 'DELETE_STUDENT_RUBRIC', id: 'sr1', scope: 'student' });
        expect(state.studentRubrics.find((sr) => sr.id === 'sr1')?.deletedAt).toBeDefined();
        expect(state.studentRubrics.find((sr) => sr.id === 'sr1')?.groupId).toBeUndefined();
        expect(state.studentRubrics.find((sr) => sr.id === 'srB')?.deletedAt).toBeUndefined();

        state = run(state, { type: 'RESTORE_STUDENT_RUBRIC', id: 'sr1' });
        expect(state.studentRubrics.find((sr) => sr.id === 'sr1')?.deletedAt).toBeUndefined();
    });

    it('saves rubric self-assessments only when the student rubric exists', () => {
        let state = makeState();
        state = run(state, {
            type: 'SAVE_RUBRIC_SELF_ASSESSMENT',
            id: 'sr1',
            levels: { c1: 'A1' },
            reflection: 'Reflection',
        });
        expect(state.studentRubrics[0].selfAssessmentLevels).toEqual({ c1: 'A1' });
        expect(state.studentRubrics[0].selfAssessmentReflection).toBe('Reflection');

        const before = state;
        const unchanged = run(state, {
            type: 'SAVE_RUBRIC_SELF_ASSESSMENT',
            id: 'missing',
            levels: {},
            reflection: '',
        });
        expect(unchanged).toBe(before);
    });
});

describe('AppContext reducer — settings, standards, comment bank, templates', () => {
    it('manages attachments', () => {
        let state = makeState();
        const att = { id: 'a1', name: 'F', mimeType: 'docx', dataUrl: 'data', size: 1, addedAt: now };
        state = run(state, { type: 'ADD_ATTACHMENT', payload: att });
        expect(state.attachments).toHaveLength(1);
        state = run(state, { type: 'DELETE_ATTACHMENT', id: 'a1' });
        expect(state.attachments).toHaveLength(0);
    });

    it('drops the inline bytes of attachments once they are in the device blob store', () => {
        const inline = {
            id: 'a1',
            name: 'F',
            mimeType: 'text/plain',
            dataUrl: 'data:text/plain;base64,aGk=',
            size: 2,
            addedAt: now,
        };
        const other = { ...inline, id: 'a2' };
        let state = run(makeState(), { type: 'ADD_ATTACHMENT', payload: inline });
        state = run(state, { type: 'ADD_ATTACHMENT', payload: other });

        state = run(state, { type: 'ATTACHMENT_BYTES_STORED', moved: [{ id: 'a1', dataUrl: inline.dataUrl }] });

        expect(state.attachments.map((a) => a.dataUrl)).toEqual(['', other.dataUrl]);
        expect(state.attachments[0]).toEqual({ ...inline, dataUrl: '' });
        expect(
            run(state, {
                type: 'ATTACHMENT_BYTES_STORED',
                moved: [
                    { id: 'a1', dataUrl: inline.dataUrl },
                    { id: 'missing', dataUrl: inline.dataUrl },
                ],
            })
        ).toBe(state);
    });

    it('drops the inline .docx of export templates once it is in the device blob store', () => {
        const inline = {
            id: 't1',
            name: 'Style',
            dataUrl: 'data:application/octet-stream;base64,aGk=',
            levelHeaders: [],
            size: 2,
            addedAt: now,
        };
        let state = run(makeState(), { type: 'ADD_EXPORT_TEMPLATE', payload: inline });
        state = run(state, { type: 'ADD_EXPORT_TEMPLATE', payload: { ...inline, id: 't2' } });

        const moved = [{ id: 't1', dataUrl: inline.dataUrl }];
        state = run(state, { type: 'EXPORT_TEMPLATE_BYTES_STORED', moved });

        expect(state.exportTemplates.map((t) => t.dataUrl)).toEqual(['', inline.dataUrl]);
        expect(run(state, { type: 'EXPORT_TEMPLATE_BYTES_STORED', moved })).toBe(state);
    });

    it('keeps bytes that replaced the ones being stored, such as a restore while the write ran', () => {
        const inline = {
            id: 't1',
            name: 'Style',
            dataUrl: 'data:application/octet-stream;base64,QQ==',
            levelHeaders: [],
            size: 1,
            addedAt: now,
        };
        const restored = { ...inline, dataUrl: 'data:application/octet-stream;base64,Qg==' };
        let state = run(makeState(), { type: 'ADD_EXPORT_TEMPLATE', payload: inline });
        state = run(state, { type: 'SET_ALL', payload: { ...state, exportTemplates: [restored] } });

        const after = run(state, {
            type: 'EXPORT_TEMPLATE_BYTES_STORED',
            moved: [{ id: 't1', dataUrl: inline.dataUrl }],
        });

        expect(after).toBe(state);
        expect(after.exportTemplates[0].dataUrl).toBe(restored.dataUrl);
    });

    it('moves saved inline voice feedback to its device key without counting it as an edit', () => {
        const inline = 'data:audio/webm;base64,aGk=';
        const entry = (criterionId: string, audioDataUrl?: string) => ({
            criterionId,
            levelId: null,
            checkedSubItems: [],
            comment: '',
            audioDataUrl,
        });
        const sr = {
            id: 'sr1',
            rubricId: 'r1',
            studentId: 's1',
            entries: [entry('c1', inline), entry('c2', 'data:audio/webm;base64,bmV3')],
            overallComment: '',
            isPeerReview: false,
            createdAt: now,
            updatedAt: now,
        } as StudentRubric;
        const other = { ...sr, id: 'sr2', entries: [entry('c1')] } as StudentRubric;
        const state = makeState({ studentRubrics: [sr, other] });

        const next = run(state, {
            type: 'FEEDBACK_AUDIO_STORED',
            moves: [
                { studentRubricId: 'sr1', criterionId: 'c1', audioDataUrl: inline, audioBlobKey: 'fba_1' },
                // re-recorded since the move began: the newer recording stays
                { studentRubricId: 'sr1', criterionId: 'c2', audioDataUrl: inline, audioBlobKey: 'fba_2' },
            ],
        });

        expect(next.studentRubrics[0].updatedAt).toBe(now);
        expect(next.studentRubrics[0].entries[0]).toMatchObject({ audioBlobKey: 'fba_1', audioDataUrl: undefined });
        expect(next.studentRubrics[0].entries[1]).toBe(sr.entries[1]);
        expect(next.studentRubrics[1]).toBe(other);
        expect(
            run(state, {
                type: 'FEEDBACK_AUDIO_STORED',
                moves: [{ studentRubricId: 'sr2', criterionId: 'c1', audioDataUrl: inline, audioBlobKey: 'k' }],
            })
        ).toBe(state);
    });

    it('marks an attachment whose file was lost, once', () => {
        const att = { id: 'a1', name: 'F', mimeType: 'text/plain', dataUrl: '', size: 2, addedAt: now };
        let state = run(makeState(), { type: 'ADD_ATTACHMENT', payload: att });

        state = run(state, { type: 'ATTACHMENT_FILE_LOST', id: 'a1' });

        expect(state.attachments[0]).toEqual({ ...att, fileLost: true });
        expect(run(state, { type: 'ATTACHMENT_FILE_LOST', id: 'a1' })).toBe(state);
        expect(run(state, { type: 'ATTACHMENT_FILE_LOST', id: 'missing' })).toBe(state);
    });

    it('stores and clears a corrected copy without changing the original payload', () => {
        const original: Attachment = {
            id: 'a1',
            name: 'Essay.html',
            mimeType: 'text/html',
            dataUrl: 'data:text/html;base64,PGgxPk9yaWdpbmFsPC9oMT4=',
            size: 20,
            studentId: 's1',
            addedAt: now,
        };
        let state = makeState({ attachments: [original] });

        state = run(state, { type: 'UPDATE_ATTACHMENT_CORRECTION', id: 'a1', html: '<p>Corrected</p>' });

        expect(state.attachments[0]).toMatchObject({
            dataUrl: original.dataUrl,
            correctedHtml: '<p>Corrected</p>',
            correctedAt: expect.any(String),
        });

        state = run(state, { type: 'UPDATE_ATTACHMENT_CORRECTION', id: 'a1', html: null });

        expect(state.attachments[0].dataUrl).toBe(original.dataUrl);
        expect(state.attachments[0]).not.toHaveProperty('correctedHtml');
        expect(state.attachments[0]).not.toHaveProperty('correctedAt');
    });

    it('remaps only the named attachment’s anchors and keeps the snippet hash', () => {
        const mark: DocumentMark = {
            id: 'm1',
            attachmentId: 'a1',
            authorId: 't1',
            symbolId: 'del',
            anchor: { from: 2, to: 6 },
            snippetHash: 'abc',
            status: 'noted',
            createdAt: now,
        };
        const otherMark: DocumentMark = { ...mark, id: 'm2', attachmentId: 'a2' };
        const comment: DocumentComment = {
            id: 'c1',
            attachmentId: 'a1',
            authorId: 't1',
            text: 'Check',
            anchor: { from: 2, to: 6 },
            createdAt: now,
            resolved: false,
        };

        const state = run(makeState({ documentMarks: [mark, otherMark], documentComments: [comment] }), {
            type: 'REMAP_DOCUMENT_ANCHORS',
            attachmentId: 'a1',
            marks: [{ id: 'm1', anchor: { from: 3, to: 7 } }],
            comments: [{ id: 'c1', anchor: { from: 4, to: 4 } }],
        });

        expect(state.documentMarks[0]).toMatchObject({ anchor: { from: 3, to: 7 }, snippetHash: 'abc' });
        expect(state.documentComments[0].anchor).toEqual({ from: 4, to: 4 });
        expect(state.documentMarks[1]).toBe(otherMark);
    });

    it('leaves state untouched for a remap with no changes or another document', () => {
        const mark: DocumentMark = {
            id: 'm1',
            attachmentId: 'a1',
            authorId: 't1',
            symbolId: 'del',
            anchor: { from: 2, to: 6 },
            status: 'noted',
            createdAt: now,
        };
        const state = makeState({ documentMarks: [mark] });

        expect(run(state, { type: 'REMAP_DOCUMENT_ANCHORS', attachmentId: 'a1', marks: [], comments: [] })).toBe(state);
        expect(
            run(state, {
                type: 'REMAP_DOCUMENT_ANCHORS',
                attachmentId: 'other',
                marks: [{ id: 'm1', anchor: { from: 0, to: 1 } }],
                comments: [],
            })
        ).toBe(state);
    });

    it('adds, updates, and deletes grade scales', () => {
        let state = makeState();
        const gs2: GradeScale = { id: 'gs2', name: 'B', type: 'points', ranges: [] };
        state = run(state, { type: 'ADD_GRADE_SCALE', payload: gs2 });
        expect(state.gradeScales).toHaveLength(2);
        state = run(state, { type: 'UPDATE_GRADE_SCALE', payload: { ...gs2, name: 'C' } });
        expect(state.gradeScales.find((g) => g.id === 'gs2')?.name).toBe('C');
        state = run(state, { type: 'DELETE_GRADE_SCALE', id: 'gs2' });
        expect(state.gradeScales).toHaveLength(1);
    });

    it('updates settings', () => {
        const next = run(makeState(), { type: 'UPDATE_SETTINGS', payload: { theme: 'dark' } });
        expect(next.settings.theme).toBe('dark');
        expect(next.settings.language).toBe('en');
    });

    it('adds favorite standards once and removes them', () => {
        const std = { guid: 'g1', description: 'd', standardSetTitle: 's', jurisdictionTitle: 'j' };
        let state = run(makeState(), { type: 'ADD_FAVORITE_STANDARD', payload: std });
        expect(state.favoriteStandards).toHaveLength(1);

        const before = state;
        expect(run(state, { type: 'ADD_FAVORITE_STANDARD', payload: std })).toBe(before);

        state = run(state, { type: 'REMOVE_FAVORITE_STANDARD', guid: 'g1' });
        expect(state.favoriteStandards).toHaveLength(0);
    });

    it('manages comment bank items and usage counts', () => {
        const item = { id: 'cb1', text: 'Good', tags: ['a'], createdAt: now, updatedAt: now };
        let state = run(makeState(), { type: 'ADD_COMMENT_BANK_ITEM', payload: item });
        state = run(state, { type: 'UPDATE_COMMENT_BANK_ITEM', payload: { ...item, text: 'Better' } });
        expect(state.commentBank[0].text).toBe('Better');
        state = run(state, { type: 'RECORD_COMMENT_BANK_USAGE', id: 'cb1' });
        expect(state.commentBank[0].usageCount).toBe(1);
        expect(state.commentBank[0].lastUsedAt).toBeDefined();
        state = run(state, { type: 'DELETE_COMMENT_BANK_ITEM', id: 'cb1' });
        expect(state.commentBank).toHaveLength(0);
    });

    it('adds and deletes export templates', () => {
        const tpl: ExportTemplate = {
            id: 't1',
            name: 'T',
            dataUrl: 'data',
            levelHeaders: ['H1'],
            size: 1,
            addedAt: now,
        };
        let state = run(makeState(), { type: 'ADD_EXPORT_TEMPLATE', payload: tpl });
        expect(state.exportTemplates).toHaveLength(1);
        state = run(state, { type: 'DELETE_EXPORT_TEMPLATE', id: 't1' });
        expect(state.exportTemplates).toHaveLength(0);
    });
});

describe('AppContext reducer — peer reviews, self assessments, speaking, sync, vocabulary', () => {
    it('saves and deletes peer reviews', () => {
        const pr: StudentRubric = { ...studentRubric, id: 'pr1', isPeerReview: true };
        let state = run(makeState(), { type: 'SAVE_PEER_REVIEW', payload: pr });
        expect(state.peerReviews).toHaveLength(1);
        state = run(state, { type: 'SAVE_PEER_REVIEW', payload: { ...pr, overallComment: 'v2' } });
        expect(state.peerReviews).toHaveLength(1);
        expect(state.peerReviews[0].overallComment).toBe('v2');
        state = run(state, { type: 'DELETE_PEER_REVIEW', id: 'pr1' });
        expect(state.peerReviews).toHaveLength(0);
    });

    it('saves and deletes self assessments', () => {
        const sa: SelfAssessment = { id: 'sa1', rubricId: 'r1', studentId: 's1', ratings: [], submittedAt: now };
        let state = run(makeState(), { type: 'SAVE_SELF_ASSESSMENT', payload: sa });
        expect(state.selfAssessments).toHaveLength(1);
        state = run(state, { type: 'SAVE_SELF_ASSESSMENT', payload: { ...sa, reflection: 'x' } });
        expect(state.selfAssessments[0].reflection).toBe('x');
        state = run(state, { type: 'DELETE_SELF_ASSESSMENT', id: 'sa1' });
        expect(state.selfAssessments).toHaveLength(0);
    });

    it('saves, updates, and deletes speaking sessions', () => {
        const session: SpeakingSession = {
            id: 'ss1',
            rubricId: 'r1',
            studentId: 's1',
            durationSeconds: 60,
            elapsedSeconds: 30,
            pronunciationMarks: [],
            entries: [],
            overallComment: '',
            gradedAt: now,
        };
        let state = run(makeState(), { type: 'SAVE_SPEAKING_SESSION', payload: session });
        state = run(state, { type: 'SAVE_SPEAKING_SESSION', payload: { ...session, overallComment: 'x' } });
        expect(state.speakingSessions[0].overallComment).toBe('x');
        state = run(state, { type: 'DELETE_SPEAKING_SESSION', id: 'ss1' });
        expect(state.speakingSessions).toHaveLength(0);
    });

    it('syncRubricSnapshot appends entries for new criteria in student rubrics and peer reviews', () => {
        const updatedRubric: Rubric = {
            ...rubric,
            criteria: [...rubric.criteria, { id: 'c2', title: 'C2', description: '', weight: 50, levels: [] }],
        };
        const pr: StudentRubric = { ...studentRubric, id: 'pr1', isPeerReview: true };
        let state = makeState({ peerReviews: [pr] });
        state = run(state, { type: 'SYNC_RUBRIC_SNAPSHOT', rubricId: 'r1', updatedRubric });
        expect(state.studentRubrics[0].entries.some((e) => e.criterionId === 'c2')).toBe(true);
        expect(state.studentRubrics[0].rubricSnapshot?.criteria).toHaveLength(2);
        expect(state.peerReviews[0].entries.some((e) => e.criterionId === 'c2')).toBe(true);
    });

    it('restores a rubric version only when the rubric exists', () => {
        const state = run(makeState(), {
            type: 'RESTORE_RUBRIC_VERSION',
            rubricId: 'r1',
            snapshot: { ...rubric, name: 'Restored' },
        });
        expect(state.rubrics[0].name).toBe('Restored');

        const before = state;
        expect(run(state, { type: 'RESTORE_RUBRIC_VERSION', rubricId: 'missing', snapshot: rubric })).toBe(before);
    });

    it('adds, updates, deletes, and batch-deletes vocabulary items', () => {
        let state = makeState();
        const v1: VocabularyItem = { id: 'v1', phrase: 'hello', category: 'vocabulary' };
        const v2: VocabularyItem = { id: 'v2', phrase: 'bye', category: 'grammar' };
        state = run(state, { type: 'ADD_VOCABULARY_ITEM', rubricId: 'r1', payload: v1 });
        state = run(state, { type: 'ADD_VOCABULARY_ITEM', rubricId: 'r1', payload: v2 });
        expect(state.rubrics[0].vocabularyItems).toHaveLength(2);

        state = run(state, { type: 'UPDATE_VOCABULARY_ITEM', rubricId: 'r1', payload: { ...v1, phrase: 'hi' } });
        expect(state.rubrics[0].vocabularyItems!.find((v) => v.id === 'v1')?.phrase).toBe('hi');

        state = run(state, { type: 'DELETE_VOCABULARY_ITEM', rubricId: 'r1', itemId: 'v1' });
        expect(state.rubrics[0].vocabularyItems).toHaveLength(1);

        state = run(state, { type: 'DELETE_VOCABULARY_ITEMS_BATCH', rubricId: 'r1', itemIds: ['v2'] });
        expect(state.rubrics[0].vocabularyItems).toHaveLength(0);
    });
});

describe('AppContext reducer — tests, essays', () => {
    const test1: Test = {
        id: 't1',
        name: 'T',
        questions: [],
        requireSEB: false,
        shuffleQuestions: false,
        createdAt: now,
    };
    const st1: StudentTest = {
        id: 'st1',
        testId: 't1',
        studentId: 's1',
        answers: [],
        status: 'in_progress',
        startedAt: now,
    };

    it('adds, updates, and deletes tests (cascading student tests)', () => {
        let state = run(makeState(), { type: 'ADD_TEST', payload: test1 });
        state = run(state, { type: 'SAVE_STUDENT_TEST', payload: st1 });
        state = run(state, { type: 'UPDATE_TEST', payload: { ...test1, name: 'T2' } });
        expect(state.tests[0].name).toBe('T2');

        state = run(state, { type: 'DELETE_TEST', id: 't1' });
        expect(state.tests).toHaveLength(0);
        expect(state.studentTests).toHaveLength(0);
    });

    it('archives a test while keeping its results, and restores it', () => {
        let state = run(makeState(), { type: 'ADD_TEST', payload: test1 });
        state = run(state, { type: 'SAVE_STUDENT_TEST', payload: st1 });

        state = run(state, { type: 'ARCHIVE_TEST', id: 't1' });
        expect(state.tests[0].archivedAt).toBeDefined();
        expect(state.studentTests).toHaveLength(1);

        state = run(state, { type: 'RESTORE_TEST', id: 't1' });
        expect(state.tests[0].archivedAt).toBeUndefined();
        expect(state.studentTests).toHaveLength(1);
    });

    it('updates and deletes student tests', () => {
        let state = run(makeState(), { type: 'SAVE_STUDENT_TEST', payload: st1 });
        state = run(state, { type: 'SAVE_STUDENT_TEST', payload: { ...st1, status: 'submitted' } });
        expect(state.studentTests[0].status).toBe('submitted');
        state = run(state, { type: 'DELETE_STUDENT_TEST', id: 'st1' });
        expect(state.studentTests).toHaveLength(0);
    });

    it('adds, patches, and deletes essay assignment groups', () => {
        const assign: EssayAssignment = {
            rubricId: 'r1',
            studentId: 's1',
            teacherKey: 'tk1',
            title: 'Essay',
            readOnlyAfterSubmit: true,
            createdAt: now,
        };
        const sub: EssaySubmission = {
            id: 'es1',
            assignmentRubricId: 'r1',
            assignmentStudentId: 's1',
            teacherKey: 'tk1',
            contentHtml: '<p>x</p>',
            wordCount: 10,
            submittedAt: now,
        };
        let state = run(makeState(), { type: 'ADD_ESSAY_ASSIGNMENTS', payload: [assign] });
        expect(state.essayAssignments).toHaveLength(1);

        state = run(state, { type: 'UPDATE_ESSAY_GROUP', teacherKey: 'tk1', patch: { title: 'Essay v2' } });
        expect(state.essayAssignments[0].title).toBe('Essay v2');

        state = run(state, { type: 'ADD_ESSAY_SUBMISSION', payload: sub });
        state = run(state, {
            type: 'ADD_ESSAY_SUBMISSION',
            payload: { ...sub, wordCount: 20 },
        });
        expect(state.essaySubmissions).toHaveLength(1);
        expect(state.essaySubmissions[0].wordCount).toBe(20);

        state = run(state, { type: 'DELETE_ESSAY_GROUP', teacherKey: 'tk1' });
        expect(state.essayAssignments).toHaveLength(0);
        expect(state.essaySubmissions).toHaveLength(0);
    });

    it('archives every row of an essay group and keeps its submissions', () => {
        const rows: EssayAssignment[] = ['s1', 's2'].map((studentId) => ({
            rubricId: 'r1',
            studentId,
            teacherKey: 'tk1',
            title: 'Essay',
            readOnlyAfterSubmit: true,
            createdAt: now,
        }));
        const sub: EssaySubmission = {
            id: 'es1',
            assignmentRubricId: 'r1',
            assignmentStudentId: 's1',
            teacherKey: 'tk1',
            contentHtml: '<p>x</p>',
            wordCount: 10,
            submittedAt: now,
        };
        let state = run(makeState(), { type: 'ADD_ESSAY_ASSIGNMENTS', payload: rows });
        state = run(state, { type: 'ADD_ESSAY_SUBMISSION', payload: sub });

        state = run(state, { type: 'ARCHIVE_ESSAY_GROUP', teacherKey: 'tk1' });
        expect(state.essayAssignments.every((a) => !!a.archivedAt)).toBe(true);
        expect(state.essaySubmissions).toHaveLength(1);

        state = run(state, { type: 'RESTORE_ESSAY_GROUP', teacherKey: 'tk1' });
        expect(state.essayAssignments.every((a) => !a.archivedAt)).toBe(true);
        expect(state.essaySubmissions).toHaveLength(1);
    });

    it('saves, updates, and deletes essay templates', () => {
        const tpl: EssayTemplate = {
            id: 'et1',
            rubricId: 'r1',
            title: 'T',
            requireSEB: false,
            readOnlyAfterSubmit: true,
            createdAt: now,
        };
        let state = run(makeState(), { type: 'SAVE_ESSAY_TEMPLATE', payload: tpl });
        state = run(state, { type: 'SAVE_ESSAY_TEMPLATE', payload: { ...tpl, title: 'T2' } });
        expect(state.essayTemplates[0].title).toBe('T2');
        state = run(state, { type: 'DELETE_ESSAY_TEMPLATE', id: 'et1' });
        expect(state.essayTemplates).toHaveLength(0);
    });
});

describe('AppContext reducer — grading, messages, flashcards, mastery, news', () => {
    it('adds and deletes grading tasks', () => {
        const task: GradingTask = {
            id: 'gt1',
            rubricId: 'r1',
            studentId: 's1',
            assignedToTeacher: 'teacher-1',
            assignedAt: now,
        };
        let state = run(makeState(), { type: 'ADD_GRADING_TASKS', payload: [task, { ...task, id: 'gt2' }] });
        expect(state.gradingTasks).toHaveLength(2);

        // Re-adding with the same id upserts
        state = run(state, { type: 'ADD_GRADING_TASKS', payload: [{ ...task, dueDate: now }] });
        expect(state.gradingTasks).toHaveLength(2);
        expect(state.gradingTasks.find((t) => t.id === 'gt1')?.dueDate).toBe(now);

        state = run(state, { type: 'DELETE_GRADING_TASK', id: 'gt1' });
        expect(state.gradingTasks).toHaveLength(1);
    });

    it('sends, updates, and marks messages read', () => {
        const msg: Message = {
            id: 'm1',
            studentId: 's1',
            contextType: 'general',
            contextId: null,
            contextLabel: null,
            sender: 'student',
            body: 'hi',
            createdAt: now,
            readByTeacher: false,
            readByStudent: false,
        };
        let state = run(makeState(), { type: 'SEND_MESSAGE', payload: msg });
        state = run(state, { type: 'SEND_MESSAGE', payload: { ...msg, body: 'hi again' } });
        expect(state.messages).toHaveLength(1);
        state = run(state, { type: 'MARK_MESSAGE_READ_BY_TEACHER', id: 'm1' });
        expect(state.messages[0].readByTeacher).toBe(true);
    });

    it('adds, updates, and deletes flashcard decks (cascading assignments and reviews)', () => {
        const deck: FlashcardDeck = { id: 'd1', name: 'Deck', cards: [], createdAt: now };
        const assign: FlashcardAssignment = {
            deckId: 'd1',
            studentId: 's1',
            deckName: 'Deck',
            cardCount: 0,
            createdAt: now,
        };
        const review: FlashcardReview = { id: 'd1:s1', deckId: 'd1', studentId: 's1', cardStates: {}, updatedAt: now };
        let state = run(makeState(), { type: 'ADD_FLASHCARD_DECK', payload: deck });
        state = run(state, { type: 'ADD_FLASHCARD_ASSIGNMENTS', payload: [assign] });
        state = run(state, { type: 'SAVE_FLASHCARD_REVIEW', payload: review });
        state = run(state, { type: 'UPDATE_FLASHCARD_DECK', payload: { ...deck, name: 'Deck2' } });
        expect(state.flashcardDecks[0].name).toBe('Deck2');

        // Re-assigning same deck+student replaces instead of duplicating
        state = run(state, { type: 'ADD_FLASHCARD_ASSIGNMENTS', payload: [{ ...assign, cardCount: 5 }] });
        expect(state.flashcardAssignments).toHaveLength(1);

        state = run(state, { type: 'SAVE_FLASHCARD_REVIEW', payload: { ...review, cardStates: { x: {} } as never } });
        expect(Object.keys(state.flashcardReviews[0].cardStates)).toHaveLength(1);

        state = run(state, { type: 'DELETE_FLASHCARD_DECK', id: 'd1' });
        expect(state.flashcardDecks).toHaveLength(0);
        expect(state.flashcardAssignments).toHaveLength(0);
        expect(state.flashcardReviews).toHaveLength(0);
    });

    it('adds, updates, and deletes standard mastery targets', () => {
        const target: StandardMasteryTarget = {
            id: 'mt1',
            standardGuid: 'g1',
            standardDescription: 'd',
            standardSetTitle: 's',
            year: 'jaar-1',
            targetPercentage: 70,
        };
        let state = run(makeState(), { type: 'ADD_STANDARD_MASTERY_TARGET', payload: target });
        state = run(state, { type: 'UPDATE_STANDARD_MASTERY_TARGET', payload: { ...target, targetPercentage: 80 } });
        expect(state.standardMasteryTargets[0]).toMatchObject({ targetPercentage: 80 });
        state = run(state, { type: 'DELETE_STANDARD_MASTERY_TARGET', id: 'mt1' });
        expect(state.standardMasteryTargets).toHaveLength(0);
    });

    it('adds, updates, deletes news flashes and tracks reads', () => {
        const flash: NewsFlash = { id: 'nf1', title: 'N', summary: '', kind: 'article', tags: [], createdAt: now };
        const read: NewsFlashRead = { id: 'nf1:s1', flashId: 'nf1', studentId: 's1', readAt: now };
        let state = run(makeState(), { type: 'ADD_NEWS_FLASH', payload: flash });
        state = run(state, { type: 'SAVE_NEWS_FLASH_READ', payload: read });
        state = run(state, { type: 'UPDATE_NEWS_FLASH', payload: { ...flash, title: 'N2' } });
        expect(state.newsFlashes[0].title).toBe('N2');
        expect(state.newsFlashReads).toHaveLength(1);

        // Re-saving the same read updates in place
        state = run(state, { type: 'SAVE_NEWS_FLASH_READ', payload: { ...read, readAt: '2024-02-01T00:00:00Z' } });
        expect(state.newsFlashReads).toHaveLength(1);

        state = run(state, { type: 'DELETE_NEWS_FLASH', id: 'nf1' });
        expect(state.newsFlashes).toHaveLength(0);
        expect(state.newsFlashReads).toHaveLength(0);
    });
});

describe('AppContext reducer — templates, question bank, comments, notifications', () => {
    it('saves user templates newest-first and deletes them', () => {
        const tpl: UserTemplate = { id: 'ut1', name: 'T', subject: 'English', criteria: [], savedAt: now };
        let state = run(makeState(), { type: 'SAVE_USER_TEMPLATE', payload: tpl });
        state = run(state, { type: 'SAVE_USER_TEMPLATE', payload: { ...tpl, id: 'ut2' } });
        expect(state.userTemplates.map((t) => t.id)).toEqual(['ut2', 'ut1']);

        // Saving the same id again replaces without duplicating
        state = run(state, { type: 'SAVE_USER_TEMPLATE', payload: { ...tpl, id: 'ut2', name: 'T2' } });
        expect(state.userTemplates).toHaveLength(2);
        expect(state.userTemplates[0].name).toBe('T2');

        state = run(state, { type: 'DELETE_USER_TEMPLATE', id: 'ut1' });
        expect(state.userTemplates).toHaveLength(1);
    });

    it('manages question bank items individually and in bulk', () => {
        const item: QuestionBankItem = { id: 'qb1', tags: [], createdAt: now };
        const item2: QuestionBankItem = { id: 'qb2', tags: ['old'], createdAt: now };
        let state = run(makeState(), { type: 'ADD_QUESTION_BANK_ITEM', payload: item });
        state = run(state, { type: 'ADD_QUESTION_BANK_ITEMS', payload: [item2] });
        expect(state.questionBank).toHaveLength(2);

        state = run(state, { type: 'UPDATE_QUESTION_BANK_ITEM', payload: { ...item, tags: ['new'] } });
        expect(state.questionBank.find((i) => i.id === 'qb1')?.tags).toEqual(['new']);

        state = run(state, {
            type: 'BULK_UPDATE_QUESTION_BANK_ITEMS',
            ids: ['qb1', 'qb2'],
            patch: { addTags: ['a', 'b'], removeTags: ['old'], cefrLevel: 'B1' },
        });
        expect(state.questionBank.find((i) => i.id === 'qb1')?.tags).toEqual(['new', 'a', 'b']);
        expect(state.questionBank.find((i) => i.id === 'qb2')?.tags).toEqual(['a', 'b']);
        expect(state.questionBank.find((i) => i.id === 'qb1')?.cefrLevel).toBe('B1');

        // cefrLevel: null clears the facet
        state = run(state, {
            type: 'BULK_UPDATE_QUESTION_BANK_ITEMS',
            ids: ['qb1'],
            patch: { cefrLevel: null },
        });
        expect(state.questionBank.find((i) => i.id === 'qb1')?.cefrLevel).toBeUndefined();

        state = run(state, { type: 'DELETE_QUESTION_BANK_ITEMS', ids: ['qb1', 'qb2'] });
        expect(state.questionBank).toHaveLength(0);

        state = run(state, { type: 'ADD_QUESTION_BANK_ITEM', payload: item });
        state = run(state, { type: 'DELETE_QUESTION_BANK_ITEM', id: 'qb1' });
        expect(state.questionBank).toHaveLength(0);
    });

    it('adds, resolves, and deletes document comments', () => {
        const comment: DocumentComment = {
            id: 'dc1',
            attachmentId: 'a1',
            authorId: 'teacher-1',
            text: 'Nice',
            createdAt: now,
            resolved: false,
            anchor: { from: 0, to: 5 },
        };
        let state = run(makeState(), { type: 'ADD_DOCUMENT_COMMENT', payload: comment });
        state = run(state, { type: 'RESOLVE_DOCUMENT_COMMENT', id: 'dc1', resolved: true });
        expect(state.documentComments[0].resolved).toBe(true);
        state = run(state, { type: 'DELETE_DOCUMENT_COMMENT', id: 'dc1' });
        expect(state.documentComments).toHaveLength(0);
    });

    it('adds, retags, updates, and deletes document marks', () => {
        const mark: DocumentMark = {
            id: 'dm1',
            attachmentId: 'a1',
            authorId: 'teacher-1',
            symbolId: 'sp',
            anchor: { from: 1, to: 4 },
            snippetHash: 'hash',
            status: 'noted',
            createdAt: now,
        };
        let state = run(makeState(), { type: 'ADD_DOCUMENT_MARK', payload: mark });
        expect(state.documentMarks).toHaveLength(1);

        state = run(state, { type: 'SET_DOCUMENT_MARK_STATUS', id: 'dm1', status: 'accepted' });
        expect(state.documentMarks[0].status).toBe('accepted');
        expect(state.documentMarks[0].updatedAt).toBeTruthy();

        state = run(state, { type: 'UPDATE_DOCUMENT_MARK', id: 'dm1', patch: { note: 'See p.2' } });
        expect(state.documentMarks[0].note).toBe('See p.2');

        state = run(state, { type: 'DELETE_DOCUMENT_MARK', id: 'dm1' });
        expect(state.documentMarks).toHaveLength(0);
    });

    it('deleting an attachment also drops the marks anchored to it, leaving others untouched', () => {
        const onA1: DocumentMark = {
            id: 'dm1',
            attachmentId: 'a1',
            authorId: 'teacher-1',
            symbolId: 'sp',
            anchor: { from: 1, to: 4 },
            status: 'noted',
            createdAt: now,
        };
        const onA2: DocumentMark = { ...onA1, id: 'dm2', attachmentId: 'a2' };
        let state = run(makeState(), { type: 'ADD_DOCUMENT_MARK', payload: onA1 });
        state = run(state, { type: 'ADD_DOCUMENT_MARK', payload: onA2 });
        state = {
            ...state,
            attachments: [{ id: 'a1', name: 'F', mimeType: 'docx', dataUrl: 'data', size: 1, addedAt: now }],
        };

        state = run(state, { type: 'DELETE_ATTACHMENT', id: 'a1' });

        expect(state.attachments).toHaveLength(0);
        expect(state.documentMarks.map((m) => m.id)).toEqual(['dm2']);
    });

    it('dismisses notifications, upserting by id', () => {
        const dismissal: NotificationDismissal = {
            id: 'overdue_grading:s1',
            type: 'overdue_grading',
            entityId: 's1',
            fingerprint: 'f1',
            dismissedAt: now,
        };
        let state = run(makeState(), { type: 'DISMISS_NOTIFICATION', payload: dismissal });
        state = run(state, {
            type: 'DISMISS_NOTIFICATION',
            payload: { ...dismissal, fingerprint: 'f2' },
        });
        expect(state.notificationDismissals).toHaveLength(1);
        expect(state.notificationDismissals[0].fingerprint).toBe('f2');
    });

    it('returns state unchanged for unknown action types', () => {
        const state = makeState();
        expect(run(state, { type: 'NOT_A_REAL_ACTION' } as never)).toBe(state);
    });
});

// ─── Connected-mode coverage ────────────────────────────────────────────────
// With isOffline() false, every `if (isOffline()) saveX(...)` guard skips its
// write, and every map/ternary over a two-item collection visits both sides.

const vocab1: VocabularyItem = { id: 'v1', phrase: 'hello', category: 'vocabulary' };
const vocab2: VocabularyItem = { id: 'v2', phrase: 'bye', category: 'grammar' };
const cardState = {
    due: now,
    stability: 1,
    difficulty: 0.5,
    elapsed_days: 0,
    scheduled_days: 1,
    learning_steps: 1,
    reps: 1,
    lapses: 0,
    state: 1,
};

function richState(): StoreData {
    return makeState({
        rubrics: [rubric, { ...rubric, id: 'r2', name: 'R2', vocabularyItems: [vocab1, vocab2] }],
        students: [student, { id: 's2', name: 'Bob', classId: 'c1' }],
        classes: [cls, { id: 'c2', name: 'Class B' }],
        studentRubrics: [studentRubric, { ...studentRubric, id: 'sr2', rubricId: 'r2', studentId: 's2' }],
        gradeScales: [gradeScale, { id: 'gs2', name: 'Scale B', type: 'points', ranges: [] }],
        favoriteStandards: [{ guid: 'g1', description: 'd', standardSetTitle: 's', jurisdictionTitle: 'j' }],
        commentBank: [
            { id: 'cb1', text: 'Good', tags: ['a'], createdAt: now, updatedAt: now },
            { id: 'cb2', text: 'Also good', tags: [], createdAt: now, updatedAt: now },
        ],
        exportTemplates: [{ id: 'et1', name: 'T', dataUrl: 'd', levelHeaders: ['H'], size: 1, addedAt: now }],
        peerReviews: [
            { ...studentRubric, id: 'pr1', isPeerReview: true },
            { ...studentRubric, id: 'pr2', rubricId: 'r2', studentId: 's2', isPeerReview: true },
        ],
        selfAssessments: [
            { id: 'sa1', rubricId: 'r1', studentId: 's1', ratings: [], submittedAt: now },
            { id: 'sa2', rubricId: 'r2', studentId: 's2', ratings: [], submittedAt: now },
        ],
        speakingSessions: [
            {
                id: 'ss1',
                rubricId: 'r1',
                studentId: 's1',
                durationSeconds: 60,
                elapsedSeconds: 30,
                pronunciationMarks: [],
                entries: [],
                overallComment: '',
                gradedAt: now,
            },
            {
                id: 'ss2',
                rubricId: 'r2',
                studentId: 's2',
                durationSeconds: 30,
                elapsedSeconds: 15,
                pronunciationMarks: [],
                entries: [],
                overallComment: '',
                gradedAt: now,
            },
        ],
        analysisResults: [
            {
                id: 'ar1',
                studentId: 's1',
                rubricId: 'r1',
                attachmentId: 'a1',
                extractedText: '',
                analyzedAt: now,
                detectedItems: [],
                grammarErrors: [],
                grammarCheckerUsed: 'none',
            },
            {
                id: 'ar2',
                studentId: 's2',
                rubricId: 'r2',
                attachmentId: 'a2',
                extractedText: '',
                analyzedAt: now,
                detectedItems: [],
                grammarErrors: [],
                grammarCheckerUsed: 'none',
            },
        ],
        tests: [
            { id: 't1', name: 'T', questions: [], requireSEB: false, shuffleQuestions: false, createdAt: now },
            { id: 't2', name: 'T2', questions: [], requireSEB: false, shuffleQuestions: false, createdAt: now },
        ],
        studentTests: [
            { id: 'st1', testId: 't1', studentId: 's1', answers: [], status: 'in_progress', startedAt: now },
            { id: 'st2', testId: 't2', studentId: 's2', answers: [], status: 'in_progress', startedAt: now },
        ],
        essayAssignments: [
            {
                teacherKey: 'tk1',
                studentId: 's1',
                title: 'E',
                prompt: 'P',
                readOnlyAfterSubmit: false,
                createdAt: now,
                rubricId: 'r1',
            },
            {
                teacherKey: 'tk2',
                studentId: 's2',
                title: 'E2',
                prompt: 'P2',
                readOnlyAfterSubmit: false,
                createdAt: now,
                rubricId: 'r2',
            },
        ],
        essaySubmissions: [
            {
                id: 'es1',
                assignmentRubricId: 'r1',
                assignmentStudentId: 's1',
                teacherKey: 'tk1',
                contentHtml: '',
                wordCount: 0,
                submittedAt: now,
            },
            {
                id: 'es2',
                assignmentRubricId: 'r2',
                assignmentStudentId: 's2',
                teacherKey: 'tk2',
                contentHtml: '',
                wordCount: 0,
                submittedAt: now,
            },
        ],
        essayTemplates: [
            {
                id: 'ett1',
                title: 'T',
                prompt: 'P',
                rubricId: 'r1',
                requireSEB: false,
                readOnlyAfterSubmit: false,
                createdAt: now,
            },
            {
                id: 'ett2',
                title: 'T2',
                prompt: 'P2',
                rubricId: 'r2',
                requireSEB: false,
                readOnlyAfterSubmit: false,
                createdAt: now,
            },
        ],
        gradingTasks: [{ id: 'gt1', rubricId: 'r1', studentId: 's1', assignedToTeacher: 't1', assignedAt: now }],
        messages: [
            {
                id: 'm1',
                studentId: 's1',
                contextType: 'general',
                contextId: null,
                contextLabel: null,
                sender: 'teacher',
                body: 'B',
                createdAt: now,
                readByTeacher: false,
                readByStudent: false,
            },
            {
                id: 'm2',
                studentId: 's2',
                contextType: 'general',
                contextId: null,
                contextLabel: null,
                sender: 'teacher',
                body: 'B2',
                createdAt: now,
                readByTeacher: false,
                readByStudent: false,
            },
        ],
        flashcardDecks: [
            { id: 'd1', name: 'D', cards: [], createdAt: now },
            { id: 'd2', name: 'D2', cards: [], createdAt: now },
        ],
        flashcardAssignments: [{ deckId: 'd1', studentId: 's1', deckName: 'D', cardCount: 0, createdAt: now }],
        flashcardReviews: [
            { id: 'd1:s1', deckId: 'd1', studentId: 's1', cardStates: {}, updatedAt: now },
            { id: 'd2:s2', deckId: 'd2', studentId: 's2', cardStates: {}, updatedAt: now },
        ],
        standardMasteryTargets: [
            {
                id: 'mt1',
                standardGuid: 'g1',
                standardDescription: 'd',
                standardSetTitle: 's',
                year: 'jaar-1',
                targetPercentage: 80,
            },
            {
                id: 'mt2',
                standardGuid: 'g2',
                standardDescription: 'd',
                standardSetTitle: 's',
                year: 'jaar-1',
                targetPercentage: 90,
            },
        ],
        newsFlashes: [
            { id: 'nf1', title: 'N', summary: 'S', kind: 'article', tags: [], createdAt: now },
            { id: 'nf2', title: 'N2', summary: 'S2', kind: 'article', tags: [], createdAt: now },
        ],
        newsFlashReads: [
            { id: 'nf1:s1', flashId: 'nf1', studentId: 's1', readAt: now },
            { id: 'nf2:s2', flashId: 'nf2', studentId: 's2', readAt: now },
        ],
        userTemplates: [{ id: 'ut1', name: 'T', subject: '', criteria: [], savedAt: now }],
        questionBank: [{ id: 'qb1', tags: [], createdAt: now }],
        documentComments: [
            {
                id: 'dc1',
                attachmentId: 'a1',
                authorId: 'teacher-1',
                text: 'Nice',
                createdAt: now,
                resolved: false,
                anchor: { from: 0, to: 5 },
            },
            {
                id: 'dc2',
                attachmentId: 'a2',
                authorId: 'teacher-1',
                text: 'Also nice',
                createdAt: now,
                resolved: false,
                anchor: { from: 0, to: 3 },
            },
        ],
        notificationDismissals: [
            { id: 'overdue_grading:s1', type: 'overdue_grading', entityId: 's1', fingerprint: 'f1', dismissedAt: now },
            { id: 'overdue_grading:s2', type: 'overdue_grading', entityId: 's2', fingerprint: 'f2', dismissedAt: now },
        ],
    });
}

describe('AppContext reducer — connected mode and edge branches', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        dbControl.connected = false;
        dbControl.pushOne.mockClear();
        dbControl.pushMany.mockClear();
        pruneOrphanedBlobs.mockClear();
    });

    it('skips every localStorage write while connected, across all action types', () => {
        dbControl.connected = true;
        const base = richState();

        const actions: Action[] = [
            { type: 'UPDATE_RUBRIC', payload: { ...base.rubrics[0], name: 'U' } },
            { type: 'DELETE_RUBRIC', id: 'r2' },
            { type: 'UPDATE_STUDENT', payload: { ...base.students[0], name: 'U' } },
            { type: 'DELETE_STUDENT', id: 's2' },
            { type: 'RESTORE_STUDENT', id: 's2' },
            { type: 'ANONYMIZE_STUDENT', id: 's1' },
            { type: 'UPDATE_CLASS', payload: { ...base.classes[0], name: 'U' } },
            { type: 'DELETE_CLASS', id: 'c2' },
            { type: 'SAVE_STUDENT_RUBRIC', payload: { ...base.studentRubrics[0], overallComment: 'U' } },
            { type: 'DELETE_STUDENT_RUBRIC', id: 'sr2', scope: 'student' },
            { type: 'RESTORE_STUDENT_RUBRIC', id: 'sr2' },
            {
                type: 'SAVE_RUBRIC_SELF_ASSESSMENT',
                id: 'sr1',
                levels: { c1: 'A1' },
                reflection: 'R',
            },
            {
                type: 'ADD_ATTACHMENT',
                payload: { id: 'a1', name: 'F', mimeType: 'docx', dataUrl: 'd', size: 1, addedAt: now },
            },
            { type: 'DELETE_ATTACHMENT', id: 'a1' },
            { type: 'ADD_GRADE_SCALE', payload: { id: 'gs3', name: 'G', type: 'letter', ranges: [] } },
            { type: 'UPDATE_GRADE_SCALE', payload: { ...base.gradeScales[0], name: 'U' } },
            { type: 'DELETE_GRADE_SCALE', id: 'gs2' },
            { type: 'UPDATE_SETTINGS', payload: { theme: 'dark' } },
            {
                type: 'ADD_FAVORITE_STANDARD',
                payload: { guid: 'g2', description: 'd', standardSetTitle: 's', jurisdictionTitle: 'j' },
            },
            { type: 'REMOVE_FAVORITE_STANDARD', guid: 'g1' },
            {
                type: 'ADD_COMMENT_BANK_ITEM',
                payload: { id: 'cb2', text: 'T', tags: [], createdAt: now, updatedAt: now },
            },
            { type: 'UPDATE_COMMENT_BANK_ITEM', payload: { ...base.commentBank[0], text: 'U' } },
            { type: 'DELETE_COMMENT_BANK_ITEM', id: 'cb1' },
            { type: 'RECORD_COMMENT_BANK_USAGE', id: 'cb1' },
            {
                type: 'ADD_EXPORT_TEMPLATE',
                payload: { id: 'et2', name: 'T', dataUrl: 'd', levelHeaders: [], size: 1, addedAt: now },
            },
            { type: 'DELETE_EXPORT_TEMPLATE', id: 'et1' },
            { type: 'SAVE_PEER_REVIEW', payload: { ...base.peerReviews[0], overallComment: 'U' } },
            { type: 'DELETE_PEER_REVIEW', id: 'pr1' },
            { type: 'SAVE_SELF_ASSESSMENT', payload: { ...base.selfAssessments[0], reflection: 'U' } },
            { type: 'DELETE_SELF_ASSESSMENT', id: 'sa1' },
            { type: 'SAVE_SPEAKING_SESSION', payload: { ...base.speakingSessions[0], overallComment: 'U' } },
            { type: 'DELETE_SPEAKING_SESSION', id: 'ss1' },
            {
                type: 'SYNC_RUBRIC_SNAPSHOT',
                rubricId: 'r1',
                updatedRubric: {
                    ...base.rubrics[0],
                    criteria: [
                        ...base.rubrics[0].criteria,
                        { id: 'c2', title: 'C2', description: '', weight: 50, levels: [] },
                    ],
                },
            },
            { type: 'RESTORE_RUBRIC_VERSION', rubricId: 'r2', snapshot: { ...base.rubrics[1] } },
            { type: 'ADD_VOCABULARY_ITEM', rubricId: 'r1', payload: vocab1 },
            { type: 'UPDATE_VOCABULARY_ITEM', rubricId: 'r2', payload: { ...vocab1, phrase: 'U' } },
            { type: 'DELETE_VOCABULARY_ITEM', rubricId: 'r2', itemId: 'v1' },
            { type: 'DELETE_VOCABULARY_ITEMS_BATCH', rubricId: 'r2', itemIds: ['v2'] },
            // r1 has no vocabularyItems yet — the (?? []) guards fall back to an empty list.
            { type: 'UPDATE_VOCABULARY_ITEM', rubricId: 'r1', payload: { ...vocab1, phrase: 'U' } },
            { type: 'DELETE_VOCABULARY_ITEM', rubricId: 'r1', itemId: 'v1' },
            { type: 'DELETE_VOCABULARY_ITEMS_BATCH', rubricId: 'r1', itemIds: ['v1'] },
            { type: 'SAVE_ANALYSIS_RESULT', payload: { ...base.analysisResults[0], extractedText: 'U' } },
            { type: 'DELETE_ANALYSIS_RESULT', id: 'ar1' },
            {
                type: 'ADD_TEST',
                payload: {
                    id: 't2',
                    name: 'T',
                    questions: [],
                    requireSEB: false,
                    shuffleQuestions: false,
                    createdAt: now,
                },
            },
            { type: 'UPDATE_TEST', payload: { ...base.tests[0], name: 'U' } },
            { type: 'DELETE_TEST', id: 't1' },
            { type: 'SAVE_STUDENT_TEST', payload: { ...base.studentTests[0], status: 'submitted' } },
            { type: 'DELETE_STUDENT_TEST', id: 'st1' },
            { type: 'ADD_ESSAY_ASSIGNMENTS', payload: [{ ...base.essayAssignments[0], teacherKey: 'tk2' }] },
            { type: 'UPDATE_ESSAY_GROUP', teacherKey: 'tk1', patch: { title: 'U' } },
            { type: 'DELETE_ESSAY_GROUP', teacherKey: 'tk1' },
            { type: 'ADD_ESSAY_SUBMISSION', payload: { ...base.essaySubmissions[0], id: 'es2' } },
            { type: 'SAVE_ESSAY_TEMPLATE', payload: { ...base.essayTemplates[0], title: 'U' } },
            { type: 'DELETE_ESSAY_TEMPLATE', id: 'ett1' },
            { type: 'ADD_GRADING_TASKS', payload: [{ ...base.gradingTasks[0], id: 'gt2' }] },
            { type: 'DELETE_GRADING_TASK', id: 'gt1' },
            { type: 'SEND_MESSAGE', payload: { ...base.messages[0], body: 'U' } },
            { type: 'MARK_MESSAGE_READ_BY_TEACHER', id: 'm1' },
            { type: 'ADD_FLASHCARD_DECK', payload: { id: 'd2', name: 'D', cards: [], createdAt: now } },
            { type: 'UPDATE_FLASHCARD_DECK', payload: { ...base.flashcardDecks[0], name: 'U' } },
            { type: 'DELETE_FLASHCARD_DECK', id: 'd1' },
            {
                type: 'ADD_STANDARD_MASTERY_TARGET',
                payload: {
                    id: 'mt2',
                    scope: 'standard',
                    standardGuid: 'g2',
                    standardDescription: 'd',
                    standardSetTitle: 's',
                    year: 'jaar-1',
                    targetPercentage: 90,
                },
            },
            {
                type: 'UPDATE_STANDARD_MASTERY_TARGET',
                payload: {
                    ...(base.standardMasteryTargets[0] as StandardMasteryTarget),
                    targetPercentage: 85,
                },
            },
            { type: 'DELETE_STANDARD_MASTERY_TARGET', id: 'mt1' },
            { type: 'ADD_FLASHCARD_ASSIGNMENTS', payload: [{ ...base.flashcardAssignments[0], deckId: 'd2' }] },
            { type: 'SAVE_FLASHCARD_REVIEW', payload: { ...base.flashcardReviews[0], cardStates: { c: cardState } } },
            {
                type: 'ADD_NEWS_FLASH',
                payload: { id: 'nf2', title: 'N', summary: 'S', kind: 'article', tags: [], createdAt: now },
            },
            { type: 'UPDATE_NEWS_FLASH', payload: { ...base.newsFlashes[0], title: 'U' } },
            { type: 'DELETE_NEWS_FLASH', id: 'nf1' },
            { type: 'SAVE_NEWS_FLASH_READ', payload: { ...base.newsFlashReads[0], readAt: now } },
            { type: 'SAVE_USER_TEMPLATE', payload: { ...base.userTemplates[0], name: 'U' } },
            { type: 'DELETE_USER_TEMPLATE', id: 'ut1' },
            { type: 'ADD_QUESTION_BANK_ITEM', payload: { id: 'qb2', tags: [], createdAt: now } },
            { type: 'ADD_QUESTION_BANK_ITEMS', payload: [{ id: 'qb3', tags: [], createdAt: now }] },
            { type: 'UPDATE_QUESTION_BANK_ITEM', payload: { ...base.questionBank[0], tags: ['u'] } },
            { type: 'DELETE_QUESTION_BANK_ITEM', id: 'qb1' },
            { type: 'DELETE_QUESTION_BANK_ITEMS', ids: ['qb1'] },
            { type: 'ADD_DOCUMENT_COMMENT', payload: { ...base.documentComments[0], id: 'dc2' } },
            { type: 'RESOLVE_DOCUMENT_COMMENT', id: 'dc1', resolved: true },
            { type: 'DELETE_DOCUMENT_COMMENT', id: 'dc1' },
            { type: 'DISMISS_NOTIFICATION', payload: { ...base.notificationDismissals[0], fingerprint: 'f2' } },
            {
                type: 'BULK_UPDATE_QUESTION_BANK_ITEMS',
                ids: ['qb1'],
                patch: { addTags: ['x'], removeTags: ['y'], cefrLevel: 'B2' },
            },
            // Tags-only patch: cefrLevel is absent, so the ?? falls back to the stored facet.
            {
                type: 'BULK_UPDATE_QUESTION_BANK_ITEMS',
                ids: ['qb1'],
                patch: { addTags: ['z'] },
            },
        ];

        // Every dispatch must complete without throwing; isOffline() is false so no
        // save* is called. Running the full catalog also visits the map/ternary
        // alternates in the two-item collections above.
        for (const action of actions) {
            expect(() => run(base, action)).not.toThrow();
        }
    });

    it('pushes rubric versions to the server when connected and evicts old snapshots', () => {
        dbControl.connected = true;
        vi.mocked(upsertRubricVersion).mockReturnValue({ versions: [], evictedIds: ['v-old'] });
        recordAutoVersion(rubric);
        expect(dbControl.pushOne).toHaveBeenCalledWith(
            'rubricVersion',
            'upsert',
            expect.objectContaining({ rubricId: 'r1', label: 'auto:' }),
            expect.any(String)
        );
        expect(dbControl.pushOne).toHaveBeenCalledWith('rubricVersion', 'delete', null, 'v-old');
    });

    it('keeps auto-versions local-only while disconnected', () => {
        vi.mocked(upsertRubricVersion).mockReturnValue({ versions: [], evictedIds: [] });
        recordAutoVersion(rubric);
        expect(dbControl.pushOne).not.toHaveBeenCalled();
    });

    it('keeps the last grade scale when deleting the only one', () => {
        const single = makeState({ gradeScales: [gradeScale] });
        const next = run(single, { type: 'DELETE_GRADE_SCALE', id: 'gs1' });
        expect(next).toBe(single);
        expect(next.gradeScales).toHaveLength(1);
    });

    it('falls back to the fan-out entry when a sibling lacks a non-collaborative criterion', () => {
        const rubricWithoutShared: Rubric = {
            ...rubric,
            criteria: [{ id: 'own', title: 'Own', description: '', weight: 100, levels: [], collaborative: false }],
        };
        const sibling: StudentRubric = {
            id: 'srB',
            rubricId: 'r1',
            studentId: 's2',
            entries: [],
            overallComment: '',
            groupId: 'g1',
            isPeerReview: false,
        };
        let state = makeState({ rubrics: [rubricWithoutShared], studentRubrics: [sibling] });
        state = run(state, {
            type: 'SAVE_STUDENT_RUBRIC',
            payload: {
                ...studentRubric,
                id: 'srA',
                studentId: 's1',
                groupId: 'g1',
                entries: [{ criterionId: 'own', levelId: 'l1', checkedSubItems: [], comment: '' }],
            },
        });
        // The sibling had no matching entry, so the group fan-out entry was copied over.
        expect(state.studentRubrics.find((sr) => sr.id === 'srB')?.entries[0].levelId).toBe('l1');
    });

    it('fans out to siblings when the rubric is missing from state', () => {
        const sibling: StudentRubric = {
            id: 'srB',
            rubricId: 'r1',
            studentId: 's2',
            entries: [{ criterionId: 'c1', levelId: 'l1', checkedSubItems: [], comment: 'mine' }],
            overallComment: '',
            groupId: 'g1',
            isPeerReview: false,
        };
        // No rubric in state → the collaborative-criteria set is empty, so every fan-out
        // entry falls back to the sibling's own existing entry (the ?? alternate).
        let state = makeState({ rubrics: [], studentRubrics: [sibling] });
        state = run(state, {
            type: 'SAVE_STUDENT_RUBRIC',
            payload: {
                ...studentRubric,
                id: 'srA',
                studentId: 's1',
                groupId: 'g1',
                entries: [{ criterionId: 'c1', levelId: 'l2', checkedSubItems: [], comment: '' }],
            },
        });
        expect(state.studentRubrics.find((sr) => sr.id === 'srB')?.entries[0].comment).toBe('mine');
    });

    it('summarizes actions for the stress-test logger', () => {
        expect(summarizeAction({ type: 'ADD_RUBRIC', payload: { id: 'r1', name: 'R' } } as never)).toEqual({
            id: 'r1',
        });
        expect(summarizeAction({ type: 'DELETE_RUBRIC', id: 'r1' } as never)).toEqual({ id: 'r1' });
        expect(
            summarizeAction({
                type: 'DELETE_VOCABULARY_ITEMS_BATCH',
                rubricId: 'r1',
                itemIds: ['v1', 'v2'],
            } as never)
        ).toEqual({ rubricId: 'r1', itemIds: 2 });
        // A bare action with no payload or tracked keys produces an empty summary.
        expect(summarizeAction({ type: 'SET_ALL', payload: {} } as never)).toEqual({});
    });

    it('flushes every collection to storage and prunes orphaned recording blobs', async () => {
        const withRecordings = makeState({
            speakingSessions: [
                {
                    id: 'ss1',
                    rubricId: 'r1',
                    studentId: 's1',
                    durationSeconds: 60,
                    elapsedSeconds: 30,
                    pronunciationMarks: [],
                    entries: [],
                    overallComment: '',
                    gradedAt: now,
                    recordings: [
                        {
                            id: 'rec1',
                            mediaType: 'audio',
                            mimeType: 'audio/webm',
                            durationSec: 10,
                            sizeBytes: 100,
                            createdAt: now,
                        },
                    ],
                },
                {
                    id: 'ss2',
                    rubricId: 'r2',
                    studentId: 's2',
                    durationSeconds: 30,
                    elapsedSeconds: 15,
                    pronunciationMarks: [],
                    entries: [],
                    overallComment: '',
                    gradedAt: now,
                },
            ],
        });
        await flushToLocalStorage(withRecordings);
        expect(pruneOrphanedBlobs).toHaveBeenCalledWith(new Set(['rec1']));
    });

    it('skips the blob sweep when only unrelated collections changed', async () => {
        await flushToLocalStorage(makeState(), new Set(['rubrics']));
        expect(pruneOrphanedBlobs).not.toHaveBeenCalled();
    });

    it('caches folders in the offline snapshot, so a synced folder survives an offline reload (#850)', async () => {
        const folder = { id: 'f1', name: 'Essays', kind: 'rubric' as const, createdAt: now };
        await flushToLocalStorage(makeState({ folders: [folder] }), new Set(['folders']));
        expect(saveFolders).toHaveBeenCalledWith([folder]);
    });

    it('throws when a context hook is used outside its provider', () => {
        const NullCtx = React.createContext<string | null>(null);
        const Probe = () => useContextOrThrow(NullCtx, 'Probe');
        expect(() => render(React.createElement(Probe))).toThrow('Probe must be used within AppProvider');
    });
});

describe('AppContext reducer — deleting a folder unfiles the list that owns it', () => {
    beforeEach(() => vi.clearAllMocks());

    const essayRow = {
        rubricId: 'r1',
        studentId: 's1',
        teacherKey: 'tk1',
        title: 'Filed essay',
        readOnlyAfterSubmit: false,
        createdAt: now,
        folderId: 'f-essay',
    };

    it('keeps essays but clears their folder when an essay folder is deleted', () => {
        const folder = { id: 'f-essay', name: 'Term 1', kind: 'essay' as const, createdAt: now };
        const next = run(makeState({ folders: [folder], essayAssignments: [essayRow] }), {
            type: 'DELETE_FOLDER',
            id: 'f-essay',
            kind: 'essay',
        });

        expect(next.folders).toEqual([]);
        expect(next.essayAssignments).toHaveLength(1);
        expect(next.essayAssignments[0].folderId).toBeUndefined();
        // Rubrics are a different kind's list and must come through untouched.
        expect(next.rubrics).toEqual(makeState().rubrics);
    });

    it('leaves decks filed under a different folder alone', () => {
        const folder = { id: 'f-keep', name: 'Keep', kind: 'flashcard' as const, createdAt: now };
        const other = { id: 'f-other', name: 'Other', kind: 'flashcard' as const, createdAt: now };
        const decks = [
            { id: 'd1', name: 'Deck in keep', cards: [], createdAt: now, folderId: 'f-keep' },
            { id: 'd2', name: 'Deck in other', cards: [], createdAt: now, folderId: 'f-other' },
            { id: 'd3', name: 'Unfiled deck', cards: [], createdAt: now },
        ];
        const next = run(makeState({ folders: [folder, other], flashcardDecks: decks }), {
            type: 'DELETE_FOLDER',
            id: 'f-other',
            kind: 'flashcard',
        });

        expect(next.folders.map((f) => f.id)).toEqual(['f-keep']);
        expect(next.flashcardDecks.map((d) => d.folderId)).toEqual(['f-keep', undefined, undefined]);
        expect(next.flashcardDecks.map((d) => d.name)).toEqual(['Deck in keep', 'Deck in other', 'Unfiled deck']);
    });

    it('still unfiles rubrics for a rubric folder', () => {
        const folder = { id: 'f-rubric', name: 'Rubrics', kind: 'rubric' as const, createdAt: now };
        const state = makeState({ folders: [folder], rubrics: [{ ...makeState().rubrics[0], folderId: 'f-rubric' }] });
        const next = run(state, { type: 'DELETE_FOLDER', id: 'f-rubric', kind: 'rubric' });

        expect(next.folders).toEqual([]);
        expect(next.rubrics[0].folderId).toBeUndefined();
    });

    // Which collection each kind owns. This Record is the point of the table below: a new
    // FolderKind fails typecheck here until it is given an owner, and the reducer's `never`
    // branch fails typecheck until it handles the kind, so neither can be forgotten silently.
    const OWNED_BY: Record<FolderKind, keyof StoreData> = {
        rubric: 'rubrics',
        test: 'tests',
        essay: 'essayAssignments',
        flashcard: 'flashcardDecks',
    };

    it.each(Object.entries(OWNED_BY) as [FolderKind, keyof StoreData][])(
        'unfiles only the %s list when a %s folder is deleted',
        (kind, owned) => {
            const shared = { id: 'f-shared', name: 'Shared', kind, createdAt: now };
            // Every list holds one item filed under the same folder id, so an unfiling branch that
            // picks the wrong collection cannot pass by accident.
            const filed = makeState({
                folders: [shared],
                rubrics: [{ ...makeState().rubrics[0], folderId: 'f-shared' }],
                tests: [
                    {
                        id: 't1',
                        title: 'Filed test',
                        sections: [],
                        createdAt: now,
                        updatedAt: now,
                        folderId: 'f-shared',
                    } as unknown as Test,
                ],
                essayAssignments: [{ ...essayRow, folderId: 'f-shared' }],
                flashcardDecks: [{ id: 'd1', name: 'Filed deck', cards: [], createdAt: now, folderId: 'f-shared' }],
            });

            const next = run(filed, { type: 'DELETE_FOLDER', id: 'f-shared', kind });

            expect(next.folders).toEqual([]);
            expect((next[owned] as { folderId?: string }[]).every((item) => item.folderId === undefined)).toBe(true);
            for (const collection of Object.values(OWNED_BY)) {
                if (collection === owned) continue;
                expect(
                    (next[collection] as { folderId?: string }[]).every((item) => item.folderId === 'f-shared')
                ).toBe(true);
            }
            expect(next.rubrics).toHaveLength(1);
        }
    );
});
