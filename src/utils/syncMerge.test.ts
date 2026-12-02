import { describe, it, expect } from 'vitest';
import { applyRowChanges, dedupeStudentRubrics, mergeCollection, mergeStoreData } from './syncMerge';
import type { RowChange } from './syncMerge';
import type { StoreData, PendingWrite } from '../store/storage';
import type {
    Rubric,
    Student,
    LinkedStandard,
    StudentRubric,
    Class,
    GradeScale,
    CommentBankItem,
    SelfAssessment,
    SpeakingSession,
    DocumentAnalysisResult,
    StudentTest,
} from '../types';

interface Item {
    id: string;
    label: string;
    updatedAt?: string;
}

function item(id: string, label: string, updatedAt?: string): Item {
    return { id, label, updatedAt };
}

const idOpts = { getId: (x: Item) => x.id, pendingIds: new Set<string>() };
const lwwOpts = (pendingIds: Set<string> = new Set<string>(), deletedIds?: Set<string>) => ({
    getId: (x: Item) => x.id,
    getUpdatedAt: (x: Item) => x.updatedAt,
    pendingIds,
    deletedIds,
});

describe('mergeCollection', () => {
    it('takes remote-only records', () => {
        const local: Item[] = [];
        const remote = [item('a', 'remote-a')];
        const result = mergeCollection(local, remote, idOpts);
        expect(result).toEqual([item('a', 'remote-a')]);
    });

    it('drops local-only records by default', () => {
        const local = [item('a', 'local-a')];
        const remote: Item[] = [];
        const result = mergeCollection(local, remote, idOpts);
        expect(result).toEqual([]);
    });

    it('keeps local-only records when id is in pendingIds', () => {
        const local = [item('a', 'local-a')];
        const remote: Item[] = [];
        const result = mergeCollection(local, remote, { ...idOpts, pendingIds: new Set(['a']) });
        expect(result).toEqual([item('a', 'local-a')]);
    });

    it('remote wins by default when both present and no getUpdatedAt', () => {
        const local = [item('a', 'local-a')];
        const remote = [item('a', 'remote-a')];
        const result = mergeCollection(local, remote, idOpts);
        expect(result).toEqual([item('a', 'remote-a')]);
    });

    it('LWW: local newer wins', () => {
        const local = [item('a', 'local-a', '2024-01-02T00:00:00.000Z')];
        const remote = [item('a', 'remote-a', '2024-01-01T00:00:00.000Z')];
        const result = mergeCollection(local, remote, lwwOpts());
        expect(result).toEqual([item('a', 'local-a', '2024-01-02T00:00:00.000Z')]);
    });

    it('LWW: remote newer wins', () => {
        const local = [item('a', 'local-a', '2024-01-01T00:00:00.000Z')];
        const remote = [item('a', 'remote-a', '2024-01-02T00:00:00.000Z')];
        const result = mergeCollection(local, remote, lwwOpts());
        expect(result).toEqual([item('a', 'remote-a', '2024-01-02T00:00:00.000Z')]);
    });

    it('LWW: equal timestamps -> remote wins', () => {
        const ts = '2024-01-01T00:00:00.000Z';
        const local = [item('a', 'local-a', ts)];
        const remote = [item('a', 'remote-a', ts)];
        const result = mergeCollection(local, remote, lwwOpts());
        expect(result).toEqual([item('a', 'remote-a', ts)]);
    });

    it('LWW: missing local timestamp -> remote wins', () => {
        const local = [item('a', 'local-a', undefined)];
        const remote = [item('a', 'remote-a', '2024-01-01T00:00:00.000Z')];
        const result = mergeCollection(local, remote, lwwOpts());
        expect(result).toEqual([item('a', 'remote-a', '2024-01-01T00:00:00.000Z')]);
    });

    it('LWW: missing remote timestamp -> remote wins', () => {
        const local = [item('a', 'local-a', '2024-01-01T00:00:00.000Z')];
        const remote = [item('a', 'remote-a', undefined)];
        const result = mergeCollection(local, remote, lwwOpts());
        expect(result).toEqual([item('a', 'remote-a', undefined)]);
    });

    it('LWW: unparseable timestamps -> remote wins', () => {
        const local = [item('a', 'local-a', 'not-a-date')];
        const remote = [item('a', 'remote-a', 'also-not-a-date')];
        const result = mergeCollection(local, remote, lwwOpts());
        expect(result).toEqual([item('a', 'remote-a', 'also-not-a-date')]);
    });

    it('pending overrides LWW: local wins even if remote is newer', () => {
        const local = [item('a', 'local-a', '2024-01-01T00:00:00.000Z')];
        const remote = [item('a', 'remote-a', '2024-01-02T00:00:00.000Z')];
        const result = mergeCollection(local, remote, lwwOpts(new Set(['a'])));
        expect(result).toEqual([item('a', 'local-a', '2024-01-01T00:00:00.000Z')]);
    });

    it('deletedIds excludes the record from the result entirely, even if pending', () => {
        const local = [item('a', 'local-a', '2024-01-02T00:00:00.000Z')];
        const remote = [item('a', 'remote-a', '2024-01-01T00:00:00.000Z')];
        const result = mergeCollection(local, remote, lwwOpts(new Set(['a']), new Set(['a'])));
        expect(result).toEqual([]);
    });

    it('deletedIds does NOT drop a local-only pending record (it only filters the remote loop)', () => {
        const local = [item('a', 'local-a')];
        const remote: Item[] = [];
        const result = mergeCollection(local, remote, {
            ...idOpts,
            pendingIds: new Set(['a']),
            deletedIds: new Set(['a']),
        });
        // 'a' is not in remote, so the local-only loop applies; deletedIds only filters the remote loop.
        // The pendingIds check still applies for local-only records.
        expect(result).toEqual([item('a', 'local-a')]);
    });

    it('handles empty local array', () => {
        const remote = [item('a', 'remote-a'), item('b', 'remote-b')];
        const result = mergeCollection([], remote, idOpts);
        expect(result).toEqual(remote);
    });

    it('handles empty remote array, dropping all local except pending', () => {
        const local = [item('a', 'local-a'), item('b', 'local-b')];
        const result = mergeCollection(local, [], { ...idOpts, pendingIds: new Set(['b']) });
        expect(result).toEqual([item('b', 'local-b')]);
    });

    it('preserves remote ordering, with local-only pending items appended afterward', () => {
        const local = [item('z', 'local-z'), item('a', 'local-a')];
        const remote = [item('a', 'remote-a'), item('b', 'remote-b')];
        const result = mergeCollection(local, remote, { ...idOpts, pendingIds: new Set(['z']) });
        expect(result.map((x) => x.id)).toEqual(['a', 'b', 'z']);
    });

    it('is stable across multiple invocations with the same inputs', () => {
        const local = [item('a', 'local-a', '2024-01-02T00:00:00.000Z'), item('b', 'local-b')];
        const remote = [item('a', 'remote-a', '2024-01-01T00:00:00.000Z'), item('c', 'remote-c')];
        const opts = lwwOpts(new Set(['b']));
        const result1 = mergeCollection(local, remote, opts);
        const result2 = mergeCollection(local, remote, opts);
        expect(result1).toEqual(result2);
        expect(result1.map((x) => x.id)).toEqual(['a', 'c', 'b']);
    });
});

// ─── mergeStoreData fixtures ────────────────────────────────────────────────

function makeRubric(id: string, updatedAt: string): Rubric {
    return {
        id,
        name: `Rubric ${id}`,
        subject: 'Math',
        description: '',
        criteria: [],
        gradeScaleId: 'gs1',
        format: 'analytic',
        attachmentIds: [],
        createdAt: updatedAt,
        updatedAt,
        totalMaxPoints: 100,
        scoringMode: 'weighted-percentage',
    } as unknown as Rubric;
}

function makeStudent(id: string, name: string): Student {
    return { id, name, classId: 'default' };
}

function makeStudentRubric(id: string, updatedAt?: string, isPeerReview = false): StudentRubric {
    return {
        id,
        rubricId: 'r1',
        studentId: 's1',
        entries: [],
        overallComment: '',
        isPeerReview,
        updatedAt,
    };
}

function makeClass(id: string, name: string, updatedAt?: string): Class {
    return { id, name, updatedAt };
}

function makeGradeScale(id: string, name: string, updatedAt?: string): GradeScale {
    return { id, name, type: 'percentage', ranges: [], updatedAt };
}

function makeCommentBankItem(id: string, text: string, updatedAt?: string): CommentBankItem {
    return { id, text, tags: [], createdAt: '2024-01-01T00:00:00.000Z', updatedAt };
}

function makeSelfAssessment(id: string, updatedAt?: string): SelfAssessment {
    return { id, rubricId: 'r1', studentId: 's1', ratings: [], submittedAt: '2024-01-01T00:00:00.000Z', updatedAt };
}

function makeSpeakingSession(id: string, updatedAt?: string): SpeakingSession {
    return {
        id,
        rubricId: 'r1',
        studentId: 's1',
        durationSeconds: 120,
        elapsedSeconds: 100,
        pronunciationMarks: [],
        entries: [],
        overallComment: '',
        gradedAt: '2024-01-01T00:00:00.000Z',
        updatedAt,
    };
}

function makeAnalysisResult(id: string, updatedAt?: string): DocumentAnalysisResult {
    return {
        id,
        studentId: 's1',
        rubricId: 'r1',
        attachmentId: 'a1',
        extractedText: '',
        analyzedAt: '2024-01-01T00:00:00.000Z',
        detectedItems: [],
        grammarErrors: [],
        grammarCheckerUsed: 'none',
        updatedAt,
    };
}

function makeStandard(guid: string, title: string): LinkedStandard {
    return {
        guid,
        description: title,
        standardSetTitle: 'CCSS',
        jurisdictionTitle: 'US',
    };
}

function baseStoreData(overrides: Partial<StoreData> = {}): StoreData {
    return {
        rubrics: [],
        students: [],
        classes: [{ id: 'default', name: 'Default Class' }],
        studentRubrics: [],
        attachments: [],
        gradeScales: [],
        settings: {
            defaultGradeScaleId: 'gs1',
            theme: 'light',
            language: 'en',
            accentColor: '#000000',
            defaultFormat: 'analytic',
        },
        favoriteStandards: [],
        commentBank: [],
        exportTemplates: [],
        peerReviews: [],
        selfAssessments: [],
        speakingSessions: [],
        analysisResults: [],
        userTemplates: [],
        ...overrides,
    } as StoreData;
}

function pendingWrite(overrides: Partial<PendingWrite>): PendingWrite {
    return {
        id: 'pw-1',
        entity: 'rubric',
        action: 'upsert',
        payload: null,
        queuedAt: '2024-01-01T00:00:00.000Z',
        ...overrides,
    };
}

describe('mergeCollection reference stability', () => {
    it('hands back the same array when every remote row equals its local row', () => {
        const local = [item('a', 'A', '2024-01-01'), item('b', 'B', '2024-01-01')];
        const remote = [item('a', 'A', '2024-01-01'), item('b', 'B', '2024-01-01')];
        const result = mergeCollection(local, remote, lwwOpts());
        expect(result).toBe(local);
    });

    it('keeps the local object for an unchanged row but takes the changed one', () => {
        const local = [item('a', 'A', '2024-01-01'), item('b', 'B', '2024-01-01')];
        const remote = [item('a', 'A', '2024-01-01'), item('b', 'B2', '2024-02-01')];
        const result = mergeCollection(local, remote, lwwOpts());
        expect(result).not.toBe(local);
        expect(result[0]).toBe(local[0]);
        expect(result[1]).toEqual(item('b', 'B2', '2024-02-01'));
    });

    it('returns a new array when rows are added, removed or reordered', () => {
        const a = item('a', 'A');
        const b = item('b', 'B');
        expect(mergeCollection([a], [item('a', 'A'), item('b', 'B')], idOpts)).not.toBe([a]);
        expect(mergeCollection([a, b], [item('a', 'A')], idOpts)).toEqual([a]);
        const reordered = mergeCollection([a, b], [item('b', 'B'), item('a', 'A')], idOpts);
        expect(reordered).toEqual([b, a]);
        expect(reordered[0]).toBe(b);
    });

    it('does not treat a row as unchanged just because its timestamp matches', () => {
        const local = [item('a', 'old', '2024-01-01')];
        const result = mergeCollection(local, [item('a', 'new', '2024-01-01')], lwwOpts());
        expect(result).not.toBe(local);
        expect(result[0].label).toBe('new');
    });

    it('compares after mergeRemoteWin, so carried-over local fields do not read as a change', () => {
        type Row = { id: string; v: number; keep?: string };
        const local: Row[] = [{ id: 'a', v: 1, keep: 'mine' }];
        const result = mergeCollection(local, [{ id: 'a', v: 1 }] as Row[], {
            getId: (x) => x.id,
            pendingIds: new Set<string>(),
            mergeRemoteWin: (remote, loc) => ({ ...remote, keep: loc.keep }),
        });
        expect(result).toBe(local);
    });
});

describe('mergeStoreData', () => {
    it('protects a local-only rubric when a pending upsert references it', () => {
        const localRubric = makeRubric('r1', '2024-01-01T00:00:00.000Z');
        const local = baseStoreData({ rubrics: [localRubric] });
        const remote: Partial<StoreData> = { rubrics: [] };
        const queue: PendingWrite[] = [pendingWrite({ entity: 'rubric', action: 'upsert', payload: localRubric })];

        const result = mergeStoreData(local, remote, queue);
        expect(result.rubrics).toEqual([localRubric]);
    });

    it('a pending delete prevents a remote record from being resurrected', () => {
        const remoteRubric = makeRubric('r1', '2024-01-01T00:00:00.000Z');
        const local = baseStoreData({ rubrics: [] });
        const remote: Partial<StoreData> = { rubrics: [remoteRubric] };
        const queue: PendingWrite[] = [
            pendingWrite({ entity: 'rubric', action: 'delete', payload: null, entityId: 'r1' }),
        ];

        const result = mergeStoreData(local, remote, queue);
        expect(result.rubrics).toEqual([]);
    });

    it('a delete followed by a re-add of the same id counts as a pending upsert (last action wins)', () => {
        const readded = makeRubric('r1', '2024-01-01T00:00:00.000Z');
        const local = baseStoreData({ rubrics: [readded] });
        const remote: Partial<StoreData> = { rubrics: [] };
        const queue: PendingWrite[] = [
            pendingWrite({ entity: 'rubric', action: 'delete', payload: null, entityId: 'r1' }),
            pendingWrite({ entity: 'rubric', action: 'upsert', payload: readded }),
        ];

        const result = mergeStoreData(local, remote, queue);
        expect(result.rubrics).toEqual([readded]);
    });

    it('an upsert followed by a delete of the same id counts as a pending delete (last action wins)', () => {
        const remoteRubric = makeRubric('r1', '2024-01-01T00:00:00.000Z');
        const local = baseStoreData({ rubrics: [] });
        const remote: Partial<StoreData> = { rubrics: [remoteRubric] };
        const queue: PendingWrite[] = [
            pendingWrite({ entity: 'rubric', action: 'upsert', payload: remoteRubric }),
            pendingWrite({ entity: 'rubric', action: 'delete', payload: null, entityId: 'r1' }),
        ];

        const result = mergeStoreData(local, remote, queue);
        expect(result.rubrics).toEqual([]);
    });

    it('keeps local settings when a settings upsert is queued (offline change not stomped)', () => {
        const local = baseStoreData();
        const remoteSettings = { ...local.settings, theme: 'dark' as const };
        const remote: Partial<StoreData> = { settings: remoteSettings };
        const queue: PendingWrite[] = [pendingWrite({ entity: 'settings', action: 'upsert', payload: local.settings })];

        const result = mergeStoreData(local, remote, queue);
        expect(result.settings).toEqual(local.settings);
    });

    it('rubric LWW works end-to-end via updatedAt: local newer wins', () => {
        const localRubric = makeRubric('r1', '2024-02-01T00:00:00.000Z');
        const remoteRubric = makeRubric('r1', '2024-01-01T00:00:00.000Z');
        const local = baseStoreData({ rubrics: [localRubric] });
        const remote: Partial<StoreData> = { rubrics: [remoteRubric] };

        const result = mergeStoreData(local, remote, []);
        expect(result.rubrics).toEqual([localRubric]);
    });

    it('rubric LWW works end-to-end via updatedAt: remote newer wins', () => {
        const localRubric = makeRubric('r1', '2024-01-01T00:00:00.000Z');
        const remoteRubric = makeRubric('r1', '2024-02-01T00:00:00.000Z');
        const local = baseStoreData({ rubrics: [localRubric] });
        const remote: Partial<StoreData> = { rubrics: [remoteRubric] };

        const result = mergeStoreData(local, remote, []);
        expect(result.rubrics).toEqual([remoteRubric]);
    });

    it('studentRubric (grade) LWW works end-to-end via updatedAt: local newer wins', () => {
        const localSr = makeStudentRubric('sr1', '2024-02-01T00:00:00.000Z');
        const remoteSr = makeStudentRubric('sr1', '2024-01-01T00:00:00.000Z');
        const local = baseStoreData({ studentRubrics: [localSr] });
        const remote: Partial<StoreData> = { studentRubrics: [remoteSr] };

        const result = mergeStoreData(local, remote, []);
        expect(result.studentRubrics).toEqual([localSr]);
    });

    it('studentRubric (grade) LWW works end-to-end via updatedAt: remote newer wins', () => {
        const localSr = makeStudentRubric('sr1', '2024-01-01T00:00:00.000Z');
        const remoteSr = makeStudentRubric('sr1', '2024-02-01T00:00:00.000Z');
        const local = baseStoreData({ studentRubrics: [localSr] });
        const remote: Partial<StoreData> = { studentRubrics: [remoteSr] };

        const result = mergeStoreData(local, remote, []);
        expect(result.studentRubrics).toEqual([remoteSr]);
    });

    it('peerReview LWW works end-to-end via updatedAt: local newer wins', () => {
        const localPr = makeStudentRubric('pr1', '2024-02-01T00:00:00.000Z', true);
        const remotePr = makeStudentRubric('pr1', '2024-01-01T00:00:00.000Z', true);
        const local = baseStoreData({ peerReviews: [localPr] });
        const remote: Partial<StoreData> = { peerReviews: [remotePr] };

        const result = mergeStoreData(local, remote, []);
        expect(result.peerReviews).toEqual([localPr]);
    });

    it('class LWW: local newer wins', () => {
        const localClass = makeClass('c1', 'Local Name', '2024-02-01T00:00:00.000Z');
        const remoteClass = makeClass('c1', 'Remote Name', '2024-01-01T00:00:00.000Z');
        const local = baseStoreData({ classes: [localClass] });
        const remote: Partial<StoreData> = { classes: [remoteClass] };

        const result = mergeStoreData(local, remote, []);
        expect(result.classes).toEqual([localClass]);
    });

    it('student LWW: remote newer wins', () => {
        const localStudent = { ...makeStudent('s1', 'Local Name'), updatedAt: '2024-01-01T00:00:00.000Z' };
        const remoteStudent = { ...makeStudent('s1', 'Remote Name'), updatedAt: '2024-02-01T00:00:00.000Z' };
        const local = baseStoreData({ students: [localStudent] });
        const remote: Partial<StoreData> = { students: [remoteStudent] };

        const result = mergeStoreData(local, remote, []);
        expect(result.students).toEqual([remoteStudent]);
    });

    it('gradeScale LWW: local newer wins', () => {
        const localGs = makeGradeScale('gs1', 'Local Scale', '2024-02-01T00:00:00.000Z');
        const remoteGs = makeGradeScale('gs1', 'Remote Scale', '2024-01-01T00:00:00.000Z');
        const local = baseStoreData({ gradeScales: [localGs] });
        const remote: Partial<StoreData> = { gradeScales: [remoteGs] };

        const result = mergeStoreData(local, remote, []);
        expect(result.gradeScales).toEqual([localGs]);
    });

    it('commentBank item LWW: remote newer wins', () => {
        const localCb = makeCommentBankItem('cb1', 'Local text', '2024-01-01T00:00:00.000Z');
        const remoteCb = makeCommentBankItem('cb1', 'Remote text', '2024-02-01T00:00:00.000Z');
        const local = baseStoreData({ commentBank: [localCb] });
        const remote: Partial<StoreData> = { commentBank: [remoteCb] };

        const result = mergeStoreData(local, remote, []);
        expect(result.commentBank).toEqual([remoteCb]);
    });

    it('commentBank item LWW: local newer wins', () => {
        const localCb = makeCommentBankItem('cb1', 'Local text', '2024-02-01T00:00:00.000Z');
        const remoteCb = makeCommentBankItem('cb1', 'Remote text', '2024-01-01T00:00:00.000Z');
        const local = baseStoreData({ commentBank: [localCb] });
        const remote: Partial<StoreData> = { commentBank: [remoteCb] };

        const result = mergeStoreData(local, remote, []);
        expect(result.commentBank).toEqual([localCb]);
    });

    it('selfAssessment LWW: remote newer wins', () => {
        const localSa = makeSelfAssessment('sa1', '2024-01-01T00:00:00.000Z');
        const remoteSa = makeSelfAssessment('sa1', '2024-02-01T00:00:00.000Z');
        const local = baseStoreData({ selfAssessments: [localSa] });
        const remote: Partial<StoreData> = { selfAssessments: [remoteSa] };

        const result = mergeStoreData(local, remote, []);
        expect(result.selfAssessments).toEqual([remoteSa]);
    });

    it('speakingSession LWW: local newer wins', () => {
        const localSs = makeSpeakingSession('ss1', '2024-02-01T00:00:00.000Z');
        const remoteSs = makeSpeakingSession('ss1', '2024-01-01T00:00:00.000Z');
        const local = baseStoreData({ speakingSessions: [localSs] });
        const remote: Partial<StoreData> = { speakingSessions: [remoteSs] };

        const result = mergeStoreData(local, remote, []);
        expect(result.speakingSessions).toEqual([localSs]);
    });

    it('analysisResult LWW: remote newer wins', () => {
        const localAr = makeAnalysisResult('ar1', '2024-01-01T00:00:00.000Z');
        const remoteAr = makeAnalysisResult('ar1', '2024-02-01T00:00:00.000Z');
        const local = baseStoreData({ analysisResults: [localAr] });
        const remote: Partial<StoreData> = { analysisResults: [remoteAr] };

        const result = mergeStoreData(local, remote, []);
        expect(result.analysisResults).toEqual([remoteAr]);
    });

    it('non-LWW collection (students) only keeps local-only records when pending', () => {
        const localOnlyPending = makeStudent('s1', 'Pending Student');
        const localOnlyDropped = makeStudent('s2', 'Dropped Student');
        const both = makeStudent('s3', 'Both Student Local');
        const remoteBoth = makeStudent('s3', 'Both Student Remote');
        const remoteOnly = makeStudent('s4', 'Remote Student');

        const local = baseStoreData({ students: [localOnlyPending, localOnlyDropped, both] });
        const remote: Partial<StoreData> = { students: [remoteBoth, remoteOnly] };
        const queue: PendingWrite[] = [
            pendingWrite({ entity: 'student', action: 'upsert', payload: localOnlyPending }),
        ];

        const result = mergeStoreData(local, remote, queue);
        // s2 dropped (local-only, not pending); s3 remote wins (no LWW for students); s4 remote-only kept; s1 kept (pending local-only)
        expect(result.students).toEqual(expect.arrayContaining([remoteBoth, remoteOnly, localOnlyPending]));
        expect(result.students).toHaveLength(3);
        expect(result.students.find((s) => s.id === 's2')).toBeUndefined();
    });

    it('keeps local collection unchanged when remote collection is absent (undefined)', () => {
        const localRubric = makeRubric('r1', '2024-01-01T00:00:00.000Z');
        const local = baseStoreData({ rubrics: [localRubric] });
        const remote: Partial<StoreData> = {}; // rubrics not present at all

        const result = mergeStoreData(local, remote, []);
        expect(result.rubrics).toEqual([localRubric]);
    });

    it('replaces settings when present in remote', () => {
        const local = baseStoreData();
        const remoteSettings = { ...local.settings, theme: 'dark' as const, language: 'nl' };
        const remote: Partial<StoreData> = { settings: remoteSettings };

        const result = mergeStoreData(local, remote, []);
        expect(result.settings).toEqual(remoteSettings);
    });

    it('keeps local settings when absent from remote', () => {
        const local = baseStoreData();
        const remote: Partial<StoreData> = {};

        const result = mergeStoreData(local, remote, []);
        expect(result.settings).toEqual(local.settings);
    });

    it('favoriteStandards: keys by guid; remote-only kept, local-only dropped unless pending', () => {
        const localOnly = makeStandard('guid-local', 'Local Standard');
        const remoteOnly = makeStandard('guid-remote', 'Remote Standard');
        const local = baseStoreData({ favoriteStandards: [localOnly] });
        const remote: Partial<StoreData> = { favoriteStandards: [remoteOnly] };

        const result = mergeStoreData(local, remote, []);
        expect(result.favoriteStandards).toEqual([remoteOnly]);
    });

    it('favoriteStandards: a pending upsert payload with only .guid (no .id) protects the local-only record', () => {
        const localOnly = makeStandard('guid-local', 'Local Standard');
        const local = baseStoreData({ favoriteStandards: [localOnly] });
        const remote: Partial<StoreData> = { favoriteStandards: [] };
        const queue: PendingWrite[] = [
            pendingWrite({
                entity: 'favoriteStandard',
                action: 'upsert',
                payload: { guid: 'guid-local' }, // no .id field, only .guid
            }),
        ];

        const result = mergeStoreData(local, remote, queue);
        expect(result.favoriteStandards).toEqual([localOnly]);
    });

    it('userTemplates: remote-only templates survive the merge and a pending upsert protects a local-only one', () => {
        const localOnly = { id: 't1', name: 'Local Template' } as unknown as StoreData['userTemplates'][number];
        const remoteOnly = { id: 't2', name: 'Remote Template' } as unknown as StoreData['userTemplates'][number];
        const local = baseStoreData({ userTemplates: [localOnly] });
        const remote: Partial<StoreData> = { userTemplates: [remoteOnly] };
        const queue: PendingWrite[] = [pendingWrite({ entity: 'userTemplate', action: 'upsert', payload: localOnly })];

        const result = mergeStoreData(local, remote, queue);
        expect(result.userTemplates).toEqual(expect.arrayContaining([localOnly, remoteOnly]));
        expect(result.userTemplates).toHaveLength(2);
    });

    it('does not crash on malformed pending queue entries missing entityId and payload', () => {
        const localRubric = makeRubric('r1', '2024-01-01T00:00:00.000Z');
        const local = baseStoreData({ rubrics: [localRubric] });
        const remote: Partial<StoreData> = { rubrics: [] };
        const queue: PendingWrite[] = [
            pendingWrite({ entity: 'rubric', action: 'upsert', payload: null }),
            pendingWrite({ entity: 'rubric', action: 'delete', payload: null, entityId: undefined }),
            pendingWrite({ entity: 'rubric', action: 'upsert', payload: {} }),
            pendingWrite({ entity: 'unknownEntity', action: 'upsert', payload: { id: 'r1' } }),
        ];

        expect(() => mergeStoreData(local, remote, queue)).not.toThrow();
        const result = mergeStoreData(local, remote, queue);
        // None of the malformed entries reference 'r1', so it is dropped (local-only, not pending).
        expect(result.rubrics).toEqual([]);
    });

    it('a well-formed pending entry among malformed ones still protects its record', () => {
        const localRubric = makeRubric('r1', '2024-01-01T00:00:00.000Z');
        const local = baseStoreData({ rubrics: [localRubric] });
        const remote: Partial<StoreData> = { rubrics: [] };
        const queue: PendingWrite[] = [
            pendingWrite({ entity: 'rubric', action: 'upsert', payload: null }),
            pendingWrite({ entity: 'rubric', action: 'upsert', payload: { id: 'r1' } }),
        ];

        const result = mergeStoreData(local, remote, queue);
        expect(result.rubrics).toEqual([localRubric]);
    });

    it('remote-only essayTemplates survive the merge (cross-device visibility)', () => {
        const remoteTemplate = {
            id: 'et1',
            rubricId: 'r1',
            title: 'Remote',
        } as unknown as StoreData['essayTemplates'][number];
        const local = baseStoreData({ essayTemplates: [] });
        const remote: Partial<StoreData> = { essayTemplates: [remoteTemplate] };

        const result = mergeStoreData(local, remote, []);
        expect(result.essayTemplates).toEqual([remoteTemplate]);
    });

    it('remote-only gradingTasks survive the merge and a pending delete is honored', () => {
        const kept = { id: 'gt1', rubricId: 'r1', studentId: 's1' } as unknown as StoreData['gradingTasks'][number];
        const deleted = { id: 'gt2', rubricId: 'r1', studentId: 's2' } as unknown as StoreData['gradingTasks'][number];
        const local = baseStoreData({ gradingTasks: [] });
        const remote: Partial<StoreData> = { gradingTasks: [kept, deleted] };
        const queue: PendingWrite[] = [
            pendingWrite({ entity: 'gradingTask', action: 'delete', payload: null, entityId: 'gt2' }),
        ];

        const result = mergeStoreData(local, remote, queue);
        expect(result.gradingTasks).toEqual([kept]);
    });

    it('essayAssignments are keyed by teacherKey:studentId — remote-only rows survive, a pending upsert for one student protects only that student', () => {
        const localOnly = {
            teacherKey: 'tk1',
            studentId: 's-local',
            title: 'Local only',
        } as unknown as StoreData['essayAssignments'][number];
        const remoteOnly = {
            teacherKey: 'tk1',
            studentId: 's-remote',
            title: 'Remote only',
        } as unknown as StoreData['essayAssignments'][number];
        const local = baseStoreData({ essayAssignments: [localOnly] });
        const remote: Partial<StoreData> = { essayAssignments: [remoteOnly] };
        const queue: PendingWrite[] = [
            pendingWrite({
                entity: 'essayBatchAssignment',
                action: 'upsert',
                payload: localOnly,
                entityId: 'tk1:s-local',
            }),
        ];

        const result = mergeStoreData(local, remote, queue);
        expect(result.essayAssignments).toEqual(expect.arrayContaining([localOnly, remoteOnly]));
        expect(result.essayAssignments).toHaveLength(2);
    });

    it('two essayAssignments sharing a teacherKey but different studentIds do not collide during merge', () => {
        const a = {
            teacherKey: 'tk1',
            studentId: 's1',
            title: 'A',
        } as unknown as StoreData['essayAssignments'][number];
        const b = {
            teacherKey: 'tk1',
            studentId: 's2',
            title: 'B',
        } as unknown as StoreData['essayAssignments'][number];
        const local = baseStoreData({ essayAssignments: [] });
        const remote: Partial<StoreData> = { essayAssignments: [a, b] };

        const result = mergeStoreData(local, remote, []);
        expect(result.essayAssignments).toEqual([a, b]);
    });

    it('remote-only essaySubmissions survive the merge and a pending delete is honored', () => {
        const kept = { id: 'sub1', teacherKey: 'tk1' } as unknown as StoreData['essaySubmissions'][number];
        const deleted = { id: 'sub2', teacherKey: 'tk1' } as unknown as StoreData['essaySubmissions'][number];
        const local = baseStoreData({ essaySubmissions: [] });
        const remote: Partial<StoreData> = { essaySubmissions: [kept, deleted] };
        const queue: PendingWrite[] = [
            pendingWrite({ entity: 'essayOfflineSubmission', action: 'delete', payload: null, entityId: 'sub2' }),
        ];

        const result = mergeStoreData(local, remote, queue);
        expect(result.essaySubmissions).toEqual([kept]);
    });

    it('remote-only standardMasteryTargets survive the merge (cross-device visibility)', () => {
        const remoteTarget = {
            id: 'smt1',
            standardGuid: 'guid-1',
            updatedAt: '2024-01-01T00:00:00.000Z',
        } as unknown as StoreData['standardMasteryTargets'][number];
        const local = baseStoreData({ standardMasteryTargets: [] });
        const remote: Partial<StoreData> = { standardMasteryTargets: [remoteTarget] };

        const result = mergeStoreData(local, remote, []);
        expect(result.standardMasteryTargets).toEqual([remoteTarget]);
    });

    it('applies LWW via updatedAt for every remaining timestamped collection', () => {
        const lwwCollections = [
            'tests',
            'studentTests',
            'flashcardDecks',
            'flashcardReviews',
            'newsFlashes',
            'questionBank',
            'documentComments',
            'documentMarks',
            'notificationDismissals',
            'standardMasteryTargets',
        ] as const;
        for (const key of lwwCollections) {
            const localItem = {
                id: 'x',
                updatedAt: '2024-01-01T00:00:00.000Z',
            } as unknown as StoreData[(typeof lwwCollections)[number]][number];
            const remoteItem = {
                id: 'x',
                updatedAt: '2024-01-02T00:00:00.000Z',
            } as unknown as StoreData[(typeof lwwCollections)[number]][number];
            const local = baseStoreData({ [key]: [localItem] } as Partial<StoreData>);
            const remote: Partial<StoreData> = { [key]: [remoteItem] };

            const result = mergeStoreData(local, remote, []);
            expect(result[key]).toEqual([remoteItem]);
        }
    });

    it('merges the non-timestamped collections: remote-only kept, local-only dropped', () => {
        const collections = [
            { key: 'attachments', local: { id: 'att-local' }, remote: { id: 'att-remote' } },
            { key: 'exportTemplates', local: { id: 'et-local' }, remote: { id: 'et-remote' } },
            { key: 'messages', local: { id: 'msg-local' }, remote: { id: 'msg-remote' } },
            {
                key: 'flashcardAssignments',
                local: { deckId: 'd1', studentId: 's1' },
                remote: { deckId: 'd1', studentId: 's2' },
            },
            { key: 'newsFlashReads', local: { id: 'read-local' }, remote: { id: 'read-remote' } },
        ] as const;

        for (const c of collections) {
            const local = baseStoreData({ [c.key]: [c.local] } as Partial<StoreData>);
            const remote = { [c.key]: [c.remote] } as Partial<StoreData>;

            const result = mergeStoreData(local, remote, []);
            expect(result[c.key]).toEqual([c.remote]);
        }
    });

    it('keeps a locally corrected attachment while its attachmentMeta write is queued', () => {
        const localAttachment = {
            id: 'a1',
            name: 'essay.html',
            mimeType: 'text/html',
            dataUrl: 'data:text/html;base64,PGgxPk9yaWdpbmFsPC9oMT4=',
            size: 20,
            addedAt: '2026-01-01T00:00:00.000Z',
            correctedHtml: '<h1>Corrected</h1>',
            correctedAt: '2026-01-02T00:00:00.000Z',
        } as StoreData['attachments'][number];
        const remoteAttachment = { ...localAttachment } as StoreData['attachments'][number];
        delete remoteAttachment.correctedHtml;
        delete remoteAttachment.correctedAt;
        const local = baseStoreData({ attachments: [localAttachment] });
        const remote: Partial<StoreData> = { attachments: [remoteAttachment] };
        const queued: PendingWrite[] = [
            {
                id: 'q1',
                entity: 'attachmentMeta',
                action: 'upsert',
                entityId: 'a1',
                payload: localAttachment,
                queuedAt: '2026-01-02T00:00:00.000Z',
            },
        ];

        const result = mergeStoreData(local, remote, queued);

        expect(result.attachments).toEqual([localAttachment]);
    });
});

describe('dedupeStudentRubrics (#799)', () => {
    const grade = (id: string, extra: Partial<StudentRubric> = {}): StudentRubric => ({
        id,
        rubricId: 'r1',
        studentId: 's1',
        isPeerReview: false,
        overallComment: id,
        entries: [],
        ...extra,
    });

    it('returns the same array when nothing is duplicated', () => {
        const records = [grade('a'), grade('b', { studentId: 's2' }), grade('c', { rubricId: 'r2' })];
        const result = dedupeStudentRubrics(records);
        expect(result.records).toBe(records);
        expect(result.dropped).toEqual([]);
    });

    it("keeps the newest edit under the oldest record's id, in the oldest record's position", () => {
        const cloud = grade('cloud', { updatedAt: '2026-10-01T00:00:00Z' });
        const other = grade('other', { studentId: 's2' });
        const offline = grade('offline', { updatedAt: '2026-10-02T00:00:00Z' });
        const { records, dropped } = dedupeStudentRubrics([cloud, other, offline]);
        expect(records.map((r) => r.id)).toEqual(['cloud', 'other']);
        expect(records[0]).toEqual({ ...offline, id: 'cloud' });
        expect(dropped).toEqual([offline]);
    });

    it('collapses three copies and falls back to gradedAt, then id, for ordering', () => {
        const a = grade('a', { gradedAt: '2026-01-03T00:00:00Z' });
        const b = grade('b');
        const c = grade('c', { gradedAt: '2026-01-02T00:00:00Z' });
        const { records, dropped } = dedupeStudentRubrics([a, b, c]);
        expect(records).toEqual([{ ...a, id: 'b' }]);
        expect(dropped.map((r) => r.id)).toEqual(['c', 'a']);
    });

    it('never merges peer reviews, separate rounds or soft-deleted grades', () => {
        const records = [
            grade('teacher'),
            grade('peer', { isPeerReview: true, gradedBy: 's9' }),
            grade('second-marker', { isPeerReview: true, gradedBy: 'colleague' }),
            grade('round2', { round: 2 }),
            grade('deleted', { deletedAt: '2026-01-01T00:00:00Z' }),
        ];
        expect(dedupeStudentRubrics(records)).toEqual({ records, dropped: [] });
    });

    it('never hands the identity to a duplicate the cloud has not confirmed', () => {
        // The temporary grade was minted offline and is still queued for upload; the cloud row was
        // edited later on another device, so edit time alone would take the temporary id and delete
        // the established row. The confirmed id has to win instead.
        const temporary = grade('temporary', { updatedAt: '2026-10-02T00:00:00Z' });
        const cloud = grade('cloud', { updatedAt: '2026-10-03T00:00:00Z', overallComment: 'edited elsewhere' });

        const { records, dropped } = dedupeStudentRubrics([temporary, cloud], {
            unconfirmedIds: new Set(['temporary']),
        });

        expect(records).toEqual([{ ...cloud, id: 'cloud' }]);
        expect(dropped.map((r) => r.id)).toEqual(['temporary']);
    });

    it('re-attaches independently authored fields the winning record does not carry', () => {
        const assessed = grade('assessed', {
            updatedAt: '2026-10-01T00:00:00Z',
            submittedAt: '2026-09-30T08:00:00Z',
            selfAssessmentLevels: { c1: 'A2' },
            selfAssessmentReflection: 'I rushed the last part',
            selfAssessedAt: '2026-10-01T12:00:00Z',
        });
        const newer = grade('newer', { updatedAt: '2026-10-02T00:00:00Z' });

        const { records } = dedupeStudentRubrics([assessed, newer]);

        expect(records).toEqual([
            {
                ...newer,
                id: 'assessed',
                submittedAt: '2026-09-30T08:00:00Z',
                selfAssessmentLevels: { c1: 'A2' },
                selfAssessmentReflection: 'I rushed the last part',
                selfAssessedAt: '2026-10-01T12:00:00Z',
            },
        ]);
    });
});

describe('studentTests merge keeps teacher-authored fields', () => {
    const submission = (over: Partial<StudentTest>): StudentTest => ({
        id: 'st1',
        testId: 't1',
        studentId: 's1',
        answers: [],
        status: 'in_progress',
        startedAt: '2026-01-01T00:00:00.000Z',
        ...over,
    });

    function mergeOne(local: StudentTest, remote: StudentTest): StudentTest {
        const merged = mergeStoreData(baseStoreData({ studentTests: [local] }), { studentTests: [remote] }, []);
        expect(merged.studentTests).toHaveLength(1);
        return merged.studentTests[0];
    }

    it('carries review flags onto a newer copy that does not know about them', () => {
        const local = submission({ updatedAt: '2026-01-01T00:00:00.000Z', reviewFlags: ['q1'] });
        const remote = submission({
            updatedAt: '2026-01-02T00:00:00.000Z',
            status: 'submitted',
            answers: [{ questionId: 'q1', response: 'answer' }],
        });

        const merged = mergeOne(local, remote);

        expect(merged.status).toBe('submitted');
        expect(merged.answers).toEqual(remote.answers);
        expect(merged.reviewFlags).toEqual(['q1']);
    });

    it('carries a class-wide adjustment the same way', () => {
        const local = submission({
            updatedAt: '2026-01-01T00:00:00.000Z',
            adjustmentPoints: 1.5,
            adjustment: { points: 1.5, appliedAt: '2026-01-01T00:00:00.000Z' },
            lastEditedBy: 'teacher-1',
        });
        const remote = submission({ updatedAt: '2026-01-02T00:00:00.000Z' });

        const merged = mergeOne(local, remote);

        expect(merged.adjustmentPoints).toBe(1.5);
        expect(merged.adjustment).toEqual(local.adjustment);
        expect(merged.lastEditedBy).toBe('teacher-1');
    });

    it('does not take flags from the copy a newer local value replaced', () => {
        const local = submission({ updatedAt: '2026-01-03T00:00:00.000Z' });
        const remote = submission({ updatedAt: '2026-01-02T00:00:00.000Z', reviewFlags: ['q1'] });

        const merged = mergeOne(local, remote);

        expect(merged.reviewFlags).toBeUndefined();
    });

    it('keeps an explicit clear when the newer remote copy cleared the flag', () => {
        // Device B cleared the flag and synced; device A still holds the stale flagged copy.
        const local = submission({ updatedAt: '2026-01-01T00:00:00.000Z', reviewFlags: ['q1'] });
        const remote = submission({ updatedAt: '2026-01-02T00:00:00.000Z', reviewFlags: [] });

        const merged = mergeOne(local, remote);

        expect(merged.reviewFlags).toEqual([]);
    });

    it('keeps a flag the winning copy already carries', () => {
        const local = submission({ updatedAt: '2026-01-01T00:00:00.000Z', reviewFlags: ['q1'] });
        const remote = submission({ updatedAt: '2026-01-02T00:00:00.000Z', reviewFlags: ['q2'] });

        expect(mergeOne(local, remote).reviewFlags).toEqual(['q2']);
    });
});

describe('mergeStoreData reference stability', () => {
    it('keeps every untouched collection and the settings object identical', () => {
        const rubric = makeRubric('r1', '2024-01-01T00:00:00.000Z');
        const local = baseStoreData({ rubrics: [rubric] });
        const remote: Partial<StoreData> = {
            rubrics: [{ ...rubric }],
            settings: { ...local.settings },
            students: [],
        };
        const result = mergeStoreData(local, remote, []);
        expect(result.rubrics).toBe(local.rubrics);
        expect(result.students).toBe(local.students);
        expect(result.settings).toBe(local.settings);
    });

    it('replaces settings when the cloud copy differs', () => {
        const local = baseStoreData({});
        const remote: Partial<StoreData> = { settings: { ...local.settings, userRole: 'admin' } };
        expect(mergeStoreData(local, remote, []).settings).toEqual(remote.settings);
    });
});

describe('applyRowChanges', () => {
    const upsert = (key: RowChange['key'], id: string, item: unknown): RowChange => ({
        key,
        action: 'upsert',
        id,
        item,
    });
    const remove = (key: RowChange['key'], id: string): RowChange => ({ key, action: 'delete', id });

    it('replaces a row in place, appends a new one and leaves other collections out', () => {
        const local = baseStoreData({ students: [makeStudent('a', 'A'), makeStudent('b', 'B')] });
        const result = applyRowChanges(local, [
            upsert('students', 'b', makeStudent('b', 'B2')),
            upsert('students', 'c', makeStudent('c', 'C')),
        ]);
        expect(Object.keys(result)).toEqual(['students']);
        expect(result.students!.map((s) => s.name)).toEqual(['A', 'B2', 'C']);
        expect(result.students![0]).toBe(local.students[0]);
    });

    it('removes a deleted row and ignores a delete for a row it does not hold', () => {
        const local = baseStoreData({ students: [makeStudent('a', 'A'), makeStudent('b', 'B')] });
        const result = applyRowChanges(local, [remove('students', 'a'), remove('students', 'zzz')]);
        expect(result.students!.map((s) => s.id)).toEqual(['b']);
    });

    it('lets the latest event for a row win, in arrival order', () => {
        const local = baseStoreData({ students: [makeStudent('a', 'A')] });
        const gone = applyRowChanges(local, [upsert('students', 'a', makeStudent('a', 'A2')), remove('students', 'a')]);
        expect(gone.students).toEqual([]);
        const back = applyRowChanges(local, [remove('students', 'a'), upsert('students', 'a', makeStudent('a', 'A3'))]);
        expect(back.students!.map((s) => s.name)).toEqual(['A3']);
        const created = applyRowChanges(local, [
            upsert('students', 'n', makeStudent('n', 'N')),
            remove('students', 'n'),
        ]);
        expect(created.students!.map((s) => s.id)).toEqual(['a']);
    });

    it('keys favourite standards and composite-id collections by what the merge uses', () => {
        const fav = { guid: 'g1', title: 'x' } as unknown as LinkedStandard;
        const local = baseStoreData({ favoriteStandards: [fav] });
        const result = applyRowChanges(local, [remove('favoriteStandards', 'g1')]);
        expect(result.favoriteStandards).toEqual([]);
    });
});

describe('applying row changes through mergeStoreData', () => {
    const upsert = (id: string, item: Student): RowChange => ({ key: 'students', action: 'upsert', id, item });

    it('treats the echo of an already-held row as no change at all', () => {
        const local = baseStoreData({ students: [makeStudent('a', 'A')] });
        const fresh = applyRowChanges(local, [upsert('a', { ...makeStudent('a', 'A') })]);
        expect(mergeStoreData(local, fresh, []).students).toBe(local.students);
    });

    it('keeps a locally pending edit over a remote change to the same row', () => {
        const local = baseStoreData({ students: [makeStudent('a', 'Mine')] });
        const fresh = applyRowChanges(local, [upsert('a', makeStudent('a', 'Theirs'))]);
        const queue = [
            pendingWrite({ entity: 'student', action: 'upsert', entityId: 'a', payload: local.students[0] }),
        ];
        expect(mergeStoreData(local, fresh, queue).students[0].name).toBe('Mine');
    });

    it('does not let a remote delete drop a row with an unsent local edit', () => {
        const local = baseStoreData({ students: [makeStudent('a', 'Mine')] });
        const fresh = applyRowChanges(local, [{ key: 'students', action: 'delete', id: 'a' }]);
        const queue = [
            pendingWrite({ entity: 'student', action: 'upsert', entityId: 'a', payload: local.students[0] }),
        ];
        expect(mergeStoreData(local, fresh, queue).students).toHaveLength(1);
        expect(mergeStoreData(local, fresh, []).students).toHaveLength(0);
    });

    it('applies a remote edit and leaves the untouched rows by reference', () => {
        const local = baseStoreData({ students: [makeStudent('a', 'A'), makeStudent('b', 'B')] });
        const fresh = applyRowChanges(local, [upsert('b', makeStudent('b', 'B2'))]);
        const merged = mergeStoreData(local, fresh, []);
        expect(merged.students[0]).toBe(local.students[0]);
        expect(merged.students[1].name).toBe('B2');
    });
});
