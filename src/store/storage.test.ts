import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
    loadStore,
    saveRubrics,
    saveFolders,
    saveStudents,
    saveClasses,
    saveStudentRubrics,
    stripAudioForOfflineCache,
    saveStudentRubricsCache,
    saveAttachments,
    saveDocumentMarks,
    saveGradeScales,
    saveSettings,
    saveFavoriteStandards,
    saveCommentBank,
    mergeLegacyCommentSnippets,
    setLocalMode,
    isLocalMode,
    markMigrationDone,
    saveCriterionClipboard,
    loadCriterionClipboard,
    loadUserTemplates,
    saveUserTemplates,
    loadTestDraft,
    saveTestDraft,
    clearTestDraft,
    loadBuilderDraft,
    saveBuilderDraft,
    pruneBuilderDrafts,
    saveExportTemplates,
    savePeerReviews,
    saveSelfAssessments,
    saveSpeakingSessions,
    saveAnalysisResults,
    exportStore,
    exportFullBackup,
    markMigrationPending,
    isMigrationPending,
    skipMigrationForSession,
    isMigrationSkippedForSession,
    importFullBackup,
    localStorageCharsAfterSavingGrades,
    updateDefaultFormat,
    DEFAULT_GRADE_SCALES,
    loadPendingQueue,
    addToPendingQueue,
    removePendingWrites,
    getPendingSyncSummary,
    savePendingSyncError,
    subscribePendingSync,
    unconfirmedWriteIds,
    retargetPendingUpsertToDelete,
    loadTestTimer,
    saveTestTimer,
    clearTestTimer,
    onStorageQuotaExceeded,
    onVoiceFeedbackDropped,
    localStorageUsedChars,
    LOCAL_STORAGE_QUOTA_CHARS,
    clearLocalData,
    loadWatermarks,
    commitWatermarks,
    invalidateWatermark,
    loadWithdrawnWatermarks,
    loadHydrateTally,
    onHydrateTallyChange,
    saveHydrateTally,
    loadRubricVersions,
    upsertRubricVersion,
    deleteRubricVersions,
    migrateLegacyRubricVersions,
    migrateLegacyRubricSharing,
} from './storage';
import type {
    Rubric,
    Student,
    Class,
    AppSettings,
    RubricFormat,
    SpeakingSession,
    StudentRubric,
    RubricVersion,
    DocumentMark,
} from '../types';
import { DEFAULT_FORMAT } from '../types';
import { markCloudHydrated, resetCloudHydratedForTests } from '../services/snapshotCache';

const makeRubric = (id = 'r1'): Rubric => ({
    id,
    name: 'Test',
    subject: 'Math',
    description: '',
    criteria: [],
    gradeScaleId: 'gs1',
    format: DEFAULT_FORMAT,
    attachmentIds: [],
    createdAt: '2024-01-01',
    updatedAt: '2024-01-01',
    totalMaxPoints: 100,
    scoringMode: 'weighted-percentage',
});

const makeSettings = (): AppSettings => ({
    defaultGradeScaleId: 'letter-10',
    theme: 'dark',
    language: 'en',
    accentColor: '#3b82f6',
    defaultFormat: DEFAULT_FORMAT,
});

beforeEach(() => {
    localStorage.clear();
    resetCloudHydratedForTests();
    onStorageQuotaExceeded(() => {});
});

describe('DEFAULT_GRADE_SCALES', () => {
    it('contains at least 3 default scales', () => {
        expect(DEFAULT_GRADE_SCALES.length).toBeGreaterThanOrEqual(3);
    });
});

describe('loadStore', () => {
    it('returns defaults when localStorage is empty', () => {
        const store = loadStore();
        expect(store.rubrics).toEqual([]);
        expect(store.students).toEqual([]);
        expect(store.classes).toHaveLength(1);
        expect(store.classes[0].name).toBe('Default Class');
        expect(store.gradeScales).toEqual(DEFAULT_GRADE_SCALES);
        expect(store.settings.theme).toBe('light');
    });

    it('loads previously saved rubrics', () => {
        const rubrics = [makeRubric('r1'), makeRubric('r2')];
        saveRubrics(rubrics);
        const store = loadStore();
        expect(store.rubrics).toHaveLength(2);
        expect(store.rubrics[0].id).toBe('r1');
    });

    it('fills defaults into settings saved before defaultFormat existed (#706)', () => {
        localStorage.setItem(
            'rm_settings',
            JSON.stringify({ language: 'en', theme: 'light', defaultGradeScaleId: 'letter-10' })
        );
        const store = loadStore();
        expect(store.settings.defaultFormat.fontFamily).toBe(DEFAULT_FORMAT.fontFamily);
        expect(store.settings.defaultGradeScaleId).toBe('letter-10');
    });

    it('gracefully handles corrupted localStorage data', () => {
        localStorage.setItem('rm_rubrics', 'not-json{{{');
        const store = loadStore();
        expect(store.rubrics).toEqual([]);
    });

    it('clears a pre-Phase-15.1 free-text Class.year that no longer matches the SchoolYear enum', () => {
        // Cast bypasses the SchoolYear type at the boundary to simulate old data on disk.
        const classes = [{ id: 'c1', name: 'Class A', year: '2024' } as unknown as Class];
        saveClasses(classes);
        const store = loadStore();
        expect(store.classes[0].year).toBeUndefined();
    });

    it('keeps a valid SchoolYear value on Class.year untouched', () => {
        const classes: Class[] = [{ id: 'c1', name: 'Class A', year: 'jaar-3' }];
        saveClasses(classes);
        const store = loadStore();
        expect(store.classes[0].year).toBe('jaar-3');
    });
});

describe('save functions', () => {
    it('saveRubrics persists and loadStore reads back', () => {
        saveRubrics([makeRubric()]);
        expect(loadStore().rubrics[0].id).toBe('r1');
    });

    it('saveStudents persists', () => {
        const students: Student[] = [{ id: 's1', name: 'Alice', classId: 'c1' }];
        saveStudents(students);
        expect(loadStore().students[0].name).toBe('Alice');
    });

    it('saveClasses persists', () => {
        const classes: Class[] = [{ id: 'c1', name: 'Class A' }];
        saveClasses(classes);
        expect(loadStore().classes[0].name).toBe('Class A');
    });

    it('saveStudentRubrics persists', () => {
        saveStudentRubrics([
            {
                id: 'sr1',
                rubricId: 'r1',
                studentId: 's1',
                entries: [],
                overallComment: '',
                isPeerReview: false,
            },
        ]);
        expect(loadStore().studentRubrics[0].id).toBe('sr1');
    });

    it('stripAudioForOfflineCache removes embedded audio but leaves everything else, and skips entries without it', () => {
        const srs: StudentRubric[] = [
            {
                id: 'sr1',
                rubricId: 'r1',
                studentId: 's1',
                entries: [
                    {
                        criterionId: 'c1',
                        levelId: 'l1',
                        checkedSubItems: [],
                        comment: 'nice work',
                        audioDataUrl: 'data:audio/webm;base64,AAAA',
                    },
                    { criterionId: 'c2', levelId: 'l2', checkedSubItems: [], comment: '' },
                ],
                overallComment: 'good',
                isPeerReview: false,
            },
        ];

        const stripped = stripAudioForOfflineCache(srs);

        expect(stripped[0].entries[0].audioDataUrl).toBeUndefined();
        expect(stripped[0].entries[0].comment).toBe('nice work');
        expect(stripped[0].entries[1]).toEqual(srs[0].entries[1]);
        expect(stripped[0].overallComment).toBe('good');
        expect(srs[0].entries[0].audioDataUrl).toBe('data:audio/webm;base64,AAAA'); // input untouched
    });

    it('retries without embedded audio when the raw write exceeds quota, and does not notify the handler if that succeeds', () => {
        const handler = vi.fn();
        onStorageQuotaExceeded(handler);
        const setItemSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
            throw new DOMException('quota exceeded', 'QuotaExceededError');
        });

        const srs: StudentRubric[] = [
            {
                id: 'sr1',
                rubricId: 'r1',
                studentId: 's1',
                entries: [
                    {
                        criterionId: 'c1',
                        levelId: 'l1',
                        checkedSubItems: [],
                        comment: 'nice work',
                        audioDataUrl: 'data:audio/webm;base64,AAAA',
                    },
                ],
                overallComment: 'good',
                isPeerReview: false,
            },
        ];

        expect(() => saveStudentRubrics(srs)).not.toThrow();
        expect(handler).not.toHaveBeenCalled();

        const persisted = loadStore().studentRubrics;
        expect(persisted[0].entries[0].audioDataUrl).toBeUndefined();
        expect(persisted[0].entries[0].comment).toBe('nice work');
        expect(persisted[0].overallComment).toBe('good');

        setItemSpy.mockRestore();
        onStorageQuotaExceeded(() => {});
    });

    it('drops the write and notifies the registered handler when localStorage quota is exceeded', () => {
        const handler = vi.fn();
        onStorageQuotaExceeded(handler);
        const setItemSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new DOMException('quota exceeded', 'QuotaExceededError');
        });

        expect(() => saveStudentRubrics([])).not.toThrow();
        expect(handler).toHaveBeenCalledTimes(1);

        setItemSpy.mockRestore();
        onStorageQuotaExceeded(() => {});
    });

    it('re-throws non-quota write errors instead of swallowing them', () => {
        const setItemSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new Error('disk error');
        });

        expect(() => saveStudentRubrics([])).toThrow('disk error');

        setItemSpy.mockRestore();
    });

    it('notifies the handler and drops the write from the shared save path on quota', () => {
        const handler = vi.fn();
        onStorageQuotaExceeded(handler);
        const setItemSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new DOMException('quota exceeded', 'QuotaExceededError');
        });

        expect(() => saveRubrics([])).not.toThrow();
        expect(handler).toHaveBeenCalledTimes(1);

        setItemSpy.mockRestore();
        onStorageQuotaExceeded(() => {});
    });

    it('retries once after dropping the legacy rm_student_rubrics copy before notifying quota', () => {
        const handler = vi.fn();
        onStorageQuotaExceeded(handler);
        // Legacy duplicate is only disposable once the cloud holds every record.
        markCloudHydrated();
        localStorage.setItem('rm_student_rubrics', JSON.stringify([{ id: 'legacy' }]));
        const origSetItem = Storage.prototype.setItem;
        let calls = 0;
        const setItemSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
            this: Storage,
            ...args: [string, string]
        ) {
            calls++;
            if (calls === 1) throw new DOMException('quota exceeded', 'QuotaExceededError');
            return origSetItem.apply(this, args);
        });

        expect(() =>
            saveRubrics([
                {
                    id: 'r1',
                    name: 'Retry rubric',
                    criteria: [],
                    createdAt: '2026-01-01',
                    updatedAt: '2026-01-01',
                } as unknown as Rubric,
            ])
        ).not.toThrow();
        expect(handler).not.toHaveBeenCalled();
        expect(localStorage.getItem('rm_student_rubrics')).toBeNull();
        expect(JSON.parse(localStorage.getItem('rm_rubrics') ?? '[]')[0].id).toBe('r1');

        setItemSpy.mockRestore();
        onStorageQuotaExceeded(() => {});
    });

    it('preserves rm_student_rubrics when the cloud has never hydrated (offline-only copy)', () => {
        const handler = vi.fn();
        onStorageQuotaExceeded(handler);
        // No markCloudHydrated(): localStorage may be the only copy.
        const legacy = JSON.stringify([{ id: 'legacy-offline' }]);
        localStorage.setItem('rm_student_rubrics', legacy);
        const setItemSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new DOMException('quota exceeded', 'QuotaExceededError');
        });

        expect(() => saveRubrics([makeRubric('r1')])).not.toThrow();
        expect(handler).toHaveBeenCalledTimes(1);
        expect(localStorage.getItem('rm_student_rubrics')).toBe(legacy);

        setItemSpy.mockRestore();
        onStorageQuotaExceeded(() => {});
    });

    it('preserves rm_student_rubrics while a studentRubric edit is queued for sync', () => {
        const handler = vi.fn();
        onStorageQuotaExceeded(handler);
        markCloudHydrated();
        addToPendingQueue({ entity: 'studentRubric', action: 'upsert', payload: { id: 'sr-1' } });
        const legacy = JSON.stringify([{ id: 'legacy-queued' }]);
        localStorage.setItem('rm_student_rubrics', legacy);
        const setItemSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new DOMException('quota exceeded', 'QuotaExceededError');
        });

        expect(() => saveRubrics([makeRubric('r1')])).not.toThrow();
        expect(handler).toHaveBeenCalledTimes(1);
        expect(localStorage.getItem('rm_student_rubrics')).toBe(legacy);

        setItemSpy.mockRestore();
        onStorageQuotaExceeded(() => {});
    });

    it('restores the stashed rm_student_rubrics copy when the retry still hits quota', () => {
        const handler = vi.fn();
        onStorageQuotaExceeded(handler);
        markCloudHydrated();
        const legacy = JSON.stringify([{ id: 'legacy-restore' }]);
        localStorage.setItem('rm_student_rubrics', legacy);
        const origSetItem = Storage.prototype.setItem;
        // Only the retried collection still exceeds quota; restoring the smaller
        // stashed copy succeeds, so it must survive instead of being lost.
        const setItemSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
            this: Storage,
            key: string,
            value: string
        ) {
            if (key === 'rm_student_rubrics') return origSetItem.apply(this, [key, value]);
            throw new DOMException('quota exceeded', 'QuotaExceededError');
        });

        expect(() => saveRubrics([makeRubric('r1')])).not.toThrow();
        expect(handler).toHaveBeenCalledTimes(1);
        expect(localStorage.getItem('rm_student_rubrics')).toBe(legacy);

        setItemSpy.mockRestore();
        onStorageQuotaExceeded(() => {});
    });

    it('saveAttachments persists', () => {
        saveAttachments([
            {
                id: 'a1',
                name: 'file.pdf',
                mimeType: 'application/pdf',
                dataUrl: 'data:...',
                size: 1000,
                addedAt: '2024-01-01',
            },
        ]);
        expect(loadStore().attachments[0].id).toBe('a1');
    });

    it('saveGradeScales persists', () => {
        saveGradeScales([{ id: 'gs1', name: 'Test', type: 'letter', ranges: [] }]);
        expect(loadStore().gradeScales[0].id).toBe('gs1');
    });

    it('saveSettings persists', () => {
        const settings = { ...makeSettings(), theme: 'light' as const };
        saveSettings(settings);
        expect(loadStore().settings.theme).toBe('light');
    });

    it('saveFavoriteStandards persists', () => {
        saveFavoriteStandards([
            {
                guid: 'g1',
                description: 'Standard 1',
                standardSetTitle: 'CCSS',
                jurisdictionTitle: 'US',
            },
        ]);
        expect(loadStore().favoriteStandards[0].guid).toBe('g1');
    });

    it('saveCommentBank persists', () => {
        saveCommentBank([
            {
                id: 'cb1',
                text: 'Well done',
                tags: ['positive'],
                createdAt: '2024-01-01',
            },
        ]);
        expect(loadStore().commentBank[0].id).toBe('cb1');
    });

    it('saveExportTemplates persists', () => {
        saveExportTemplates([
            {
                id: 'et1',
                name: 'Template A',
                dataUrl: 'data:...',
                levelHeaders: [],
                size: 100,
                addedAt: '2024-01-01',
            },
        ]);
        expect(loadStore().exportTemplates[0].id).toBe('et1');
    });

    it('savePeerReviews persists', () => {
        savePeerReviews([
            {
                id: 'pr1',
                rubricId: 'r1',
                studentId: 's1',
                entries: [],
                overallComment: '',
                isPeerReview: true,
            },
        ]);
        expect(loadStore().peerReviews[0].id).toBe('pr1');
    });

    it('saveSelfAssessments persists', () => {
        saveSelfAssessments([
            {
                id: 'sa1',
                rubricId: 'r1',
                studentId: 's1',
                ratings: [],
                submittedAt: '2024-01-01',
            },
        ]);
        expect(loadStore().selfAssessments[0].id).toBe('sa1');
    });

    it('saveSpeakingSessions persists', () => {
        saveSpeakingSessions([
            {
                id: 'ss1',
                rubricId: 'r1',
                studentId: 's1',
                criteria: [],
                overallComment: '',
                gradedAt: '2024-01-01',
            } as unknown as SpeakingSession,
        ]);
        expect(loadStore().speakingSessions[0].id).toBe('ss1');
    });

    it('saveSpeakingSessions persists recording metadata without storing blob data in any rm_* key', () => {
        saveSpeakingSessions([
            {
                id: 'ss2',
                rubricId: 'r1',
                studentId: 's1',
                durationSeconds: 120,
                elapsedSeconds: 60,
                pronunciationMarks: [],
                entries: [],
                overallComment: '',
                gradedAt: '2024-01-01',
                recordings: [
                    {
                        id: 'rec1',
                        mediaType: 'audio',
                        mimeType: 'audio/webm',
                        durationSec: 30,
                        sizeBytes: 12345,
                        createdAt: '2024-01-01T00:00:00.000Z',
                    },
                ],
            },
        ]);
        const saved = loadStore().speakingSessions.find((s) => s.id === 'ss2');
        expect(saved?.recordings?.[0]?.id).toBe('rec1');

        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i)!;
            if (!key.startsWith('rm_')) continue;
            const value = localStorage.getItem(key) ?? '';
            expect(value).not.toContain('blob:');
            expect(value).not.toMatch(/data:(audio|video)\//);
        }
    });

    it('saveAnalysisResults persists', () => {
        saveAnalysisResults([
            {
                id: 'ar1',
                studentId: 's1',
                rubricId: 'r1',
                attachmentId: 'a1',
                extractedText: 'text',
                analyzedAt: '2024-01-01',
                detectedItems: [],
                grammarErrors: [],
                grammarCheckerUsed: 'none',
            },
        ]);
        expect(loadStore().analysisResults[0].id).toBe('ar1');
    });
});

describe('exportStore', () => {
    it('returns the passed state unchanged', () => {
        const state = loadStore();
        expect(exportStore(state)).toBe(state);
    });
});

describe('exportFullBackup', () => {
    it('returns valid JSON string', () => {
        const json = exportFullBackup();
        expect(() => JSON.parse(json)).not.toThrow();
    });

    it('uses the live state passed in instead of the localStorage cache (#1543)', () => {
        saveRubrics([makeRubric('stored')]);
        const live = { ...loadStore(), rubrics: [makeRubric('live')] };
        const fromLive = JSON.parse(exportFullBackup(live));
        expect(fromLive.rubrics.map((r: Rubric) => r.id)).toEqual(['live']);
        const fromCache = JSON.parse(exportFullBackup());
        expect(fromCache.rubrics.map((r: Rubric) => r.id)).toEqual(['stored']);
    });

    it('includes all keys', () => {
        const data = JSON.parse(exportFullBackup());
        expect(data).toHaveProperty('rubrics');
        expect(data).toHaveProperty('folders');
        expect(data).toHaveProperty('students');
        expect(data).toHaveProperty('classes');
        expect(data).toHaveProperty('settings');
    });

    it('leaves out identity and credential settings (#633)', () => {
        saveSettings({
            ...makeSettings(),
            theme: 'light',
            userRole: 'admin',
            userEmail: 'me@school.nl',
            adminPin: '1234',
            standardsApiKey: 'secret',
            schoolId: 'school-1',
        });
        const { settings } = JSON.parse(exportFullBackup());
        expect(settings.theme).toBe('light');
        for (const key of ['userRole', 'userEmail', 'adminPin', 'standardsApiKey', 'schoolId']) {
            expect(settings).not.toHaveProperty(key);
        }
    });
});

describe('localStorageCharsAfterSavingGrades', () => {
    it('replaces what the grade key holds now with what saving these grades would write', () => {
        localStorage.clear();
        localStorage.setItem('other', 'abc');
        const grades = [{ id: 'sr1', entries: [] }] as unknown as StudentRubric[];
        const written = 'rm_student_rubrics'.length + JSON.stringify(grades).length;

        expect(localStorageCharsAfterSavingGrades(grades)).toBe('other'.length + 3 + written);
        localStorage.setItem('rm_student_rubrics', 'x'.repeat(1000));
        expect(localStorageCharsAfterSavingGrades(grades)).toBe('other'.length + 3 + written);
        localStorage.clear();
    });
});

describe('importFullBackup', () => {
    it('never changes role, PIN, email, school or API key, but restores other settings (#633)', () => {
        saveSettings({
            ...makeSettings(),
            theme: 'dark',
            userRole: 'admin',
            userEmail: 'me@school.nl',
            adminPin: '1234',
            standardsApiKey: 'mine',
        });
        const ok = importFullBackup(
            JSON.stringify({
                settings: {
                    ...makeSettings(),
                    theme: 'light',
                    userRole: 'student',
                    userEmail: 'someone@else.nl',
                    standardsApiKey: 'theirs',
                    schoolId: 'other-school',
                },
            })
        );
        expect(ok).toBe(true);
        const { settings } = loadStore();
        expect(settings.theme).toBe('light');
        expect(settings.userRole).toBe('admin');
        expect(settings.userEmail).toBe('me@school.nl');
        expect(settings.adminPin).toBe('1234');
        expect(settings.standardsApiKey).toBe('mine');
        expect(settings.schoolId).toBeUndefined();
    });

    it('keeps protected values from the live settings passed in, not the stored copy (#633)', () => {
        saveSettings({ ...makeSettings(), userRole: 'teacher', schoolId: 'stale-school' });
        const live = { ...makeSettings(), userRole: 'admin' as const, schoolId: 'live-school' };
        importFullBackup(
            JSON.stringify({ settings: { ...makeSettings(), theme: 'light', userRole: 'student' } }),
            live
        );
        const { settings } = loadStore();
        expect(settings.theme).toBe('light');
        expect(settings.userRole).toBe('admin');
        expect(settings.schoolId).toBe('live-school');
    });

    it('drops device audio keys a backup carries, so a file cannot point into this device store', () => {
        const grade = {
            id: 'sr1',
            rubricId: 'r1',
            studentId: 's1',
            entries: [{ criterionId: 'c1', levelId: null, checkedSubItems: [], comment: '', audioBlobKey: 'att_x' }],
        };
        expect(importFullBackup(JSON.stringify({ studentRubrics: [grade] }))).toBe(true);
        expect(loadStore().studentRubrics[0].entries[0]).not.toHaveProperty('audioBlobKey');
    });

    it('restores data from valid JSON', () => {
        saveRubrics([makeRubric('r1')]);
        const backup = exportFullBackup();

        localStorage.clear();
        const result = importFullBackup(backup);
        expect(result).toBe(true);
        expect(loadStore().rubrics[0].id).toBe('r1');
    });

    it('restores folder definitions, so filed rubrics and tests stay filed (#850)', () => {
        const folder = {
            id: 'f1',
            name: 'Essays',
            kind: 'rubric' as const,
            displayOrder: 0,
            createdAt: '2024-01-01T00:00:00.000Z',
        };
        saveFolders([folder]);
        saveRubrics([{ ...makeRubric('r1'), folderId: 'f1' }]);
        const backup = exportFullBackup();

        localStorage.clear();
        expect(importFullBackup(backup)).toBe(true);
        expect(loadStore().folders).toEqual([folder]);
        expect(loadStore().rubrics[0].folderId).toBe('f1');
    });

    it('skips invalid folders instead of aborting the restore', () => {
        expect(importFullBackup(JSON.stringify({ folders: [{ name: 'no id' }] }))).toBe(true);
        expect(loadStore().folders).toEqual([]);
    });

    it('returns false on invalid JSON', () => {
        const result = importFullBackup('not-json');
        expect(result).toBe(false);
    });

    it('returns false when top-level value is an array', () => {
        expect(importFullBackup(JSON.stringify([]))).toBe(false);
    });

    it('returns false when top-level value is a primitive', () => {
        expect(importFullBackup(JSON.stringify(42))).toBe(false);
        expect(importFullBackup(JSON.stringify('string'))).toBe(false);
    });

    it('handles partial backup (only some keys present)', () => {
        const partial = JSON.stringify({ rubrics: [makeRubric('r-partial')] });
        const result = importFullBackup(partial);
        expect(result).toBe(true);
        expect(loadStore().rubrics[0].id).toBe('r-partial');
    });

    it('skips rubrics field when it is not an array', () => {
        saveRubrics([makeRubric('original')]);
        const result = importFullBackup(JSON.stringify({ rubrics: 'not-an-array' }));
        expect(result).toBe(true);
        // rubrics were not overwritten
        expect(loadStore().rubrics[0].id).toBe('original');
    });

    it('skips rubrics field when items are missing id', () => {
        saveRubrics([makeRubric('original')]);
        const result = importFullBackup(JSON.stringify({ rubrics: [{ name: 'no-id', criteria: [] }] }));
        expect(result).toBe(true);
        expect(loadStore().rubrics[0].id).toBe('original');
    });

    it('skips rubrics field when items have non-array criteria', () => {
        saveRubrics([makeRubric('original')]);
        const result = importFullBackup(JSON.stringify({ rubrics: [{ id: 'x', criteria: 'bad' }] }));
        expect(result).toBe(true);
        expect(loadStore().rubrics[0].id).toBe('original');
    });

    it('skips students field when it is not an array of objects with id', () => {
        saveStudents([{ id: 's-orig', name: 'Alice', classId: 'c1' }]);
        const result = importFullBackup(JSON.stringify({ students: [{ name: 'no-id' }] }));
        expect(result).toBe(true);
        expect(loadStore().students[0].id).toBe('s-orig');
    });

    it('skips settings field when it is not a plain object', () => {
        const original = makeSettings();
        saveSettings(original);
        const result = importFullBackup(JSON.stringify({ settings: ['invalid'] }));
        expect(result).toBe(true);
        expect(loadStore().settings.theme).toBe('dark');
    });

    it('imports valid fields even when another field is invalid', () => {
        const result = importFullBackup(
            JSON.stringify({
                rubrics: 'bad',
                students: [{ id: 's-valid', name: 'Bob', classId: 'c1' }],
            })
        );
        expect(result).toBe(true);
        expect(loadStore().students[0].id).toBe('s-valid');
        expect(loadStore().rubrics).toEqual([]);
    });
});

describe('updateDefaultFormat', () => {
    it('updates the defaultFormat in settings', () => {
        saveSettings(makeSettings());
        const newFormat: RubricFormat = { ...DEFAULT_FORMAT, fontSize: 18 };
        updateDefaultFormat(newFormat);
        expect(loadStore().settings.defaultFormat.fontSize).toBe(18);
    });

    it('works when no settings previously saved (uses defaults)', () => {
        const newFormat = { ...DEFAULT_FORMAT, theme: 'light' } as RubricFormat;
        updateDefaultFormat(newFormat);
        expect(loadStore().settings.defaultFormat).toMatchObject({ fontSize: newFormat.fontSize });
    });
});

describe('pending sync queue', () => {
    it('re-reads the queue when storage changes underneath the cached parse', () => {
        addToPendingQueue({ entity: 'rubric', action: 'upsert', payload: { id: 'r1' } });
        expect(loadPendingQueue()).toHaveLength(1);
        localStorage.setItem('rm_pending_sync', '[]');
        expect(loadPendingQueue()).toEqual([]);
        localStorage.removeItem('rm_pending_sync');
        expect(loadPendingQueue()).toEqual([]);
    });

    it('does not let a caller mutating the returned array corrupt later reads', () => {
        addToPendingQueue({ entity: 'rubric', action: 'upsert', payload: { id: 'r1' } });
        addToPendingQueue({ entity: 'rubric', action: 'upsert', payload: { id: 'r2' } });
        loadPendingQueue().length = 0;
        loadPendingQueue().pop();
        expect(loadPendingQueue().map((op) => op.entityId ?? (op.payload as { id: string }).id)).toEqual(['r1', 'r2']);
    });

    it('keeps the cache consistent across add, dedupe and remove', () => {
        addToPendingQueue({ entity: 'rubric', action: 'upsert', payload: { id: 'r1', v: 1 }, entityId: 'r1' });
        addToPendingQueue({ entity: 'rubric', action: 'upsert', payload: { id: 'r1', v: 2 }, entityId: 'r1' });
        addToPendingQueue({ entity: 'rubric', action: 'delete', payload: null, entityId: 'r2' });
        const queue = loadPendingQueue();
        expect(queue).toHaveLength(2);
        expect((queue[0].payload as { v: number }).v).toBe(2);
        removePendingWrites([queue[0].id]);
        expect(loadPendingQueue().map((op) => op.entityId)).toEqual(['r2']);
        expect(JSON.parse(localStorage.getItem('rm_pending_sync') ?? '[]')).toHaveLength(1);
    });

    it('getPendingSyncSummary reports count, oldest queued time and error, then clears on drain', () => {
        const older = {
            id: 'a',
            entity: 'rubric',
            action: 'upsert',
            payload: { id: 'r1' },
            queuedAt: '2026-01-01T10:00:00.000Z',
        };
        const newer = { ...older, id: 'b', payload: { id: 'r2' }, queuedAt: '2026-01-01T11:00:00.000Z' };
        localStorage.setItem('rm_pending_sync', JSON.stringify([newer, older]));
        const onChange = vi.fn();
        const unsubscribe = subscribePendingSync(onChange);

        savePendingSyncError('network down');
        expect(getPendingSyncSummary()).toEqual({
            count: 2,
            oldestQueuedAt: older.queuedAt,
            lastError: 'network down',
        });
        expect(onChange).toHaveBeenCalled();

        removePendingWrites(['a']);
        expect(getPendingSyncSummary()).toEqual({
            count: 1,
            oldestQueuedAt: newer.queuedAt,
            lastError: 'network down',
        });

        removePendingWrites(['b']);
        expect(getPendingSyncSummary()).toEqual({ count: 0, oldestQueuedAt: null, lastError: null });
        unsubscribe();
    });

    it('notifies pending-sync subscribers when the queue changes', () => {
        const onChange = vi.fn();
        const unsubscribe = subscribePendingSync(onChange);
        addToPendingQueue({ entity: 'rubric', action: 'upsert', payload: { id: 'r1' } });
        expect(onChange).toHaveBeenCalledTimes(1);
        unsubscribe();
        addToPendingQueue({ entity: 'rubric', action: 'upsert', payload: { id: 'r2' } });
        expect(onChange).toHaveBeenCalledTimes(1);
    });

    it('loadPendingQueue returns empty array when nothing queued', () => {
        expect(loadPendingQueue()).toEqual([]);
    });

    it('loadPendingQueue returns empty array on corrupted data', () => {
        localStorage.setItem('rm_pending_sync', 'not-json{{{');
        expect(loadPendingQueue()).toEqual([]);
    });

    it('addToPendingQueue persists an upsert op', () => {
        addToPendingQueue({ entity: 'rubric', action: 'upsert', payload: { id: 'r1', name: 'Test' } });
        const queue = loadPendingQueue();
        expect(queue).toHaveLength(1);
        expect(queue[0]).toMatchObject({ entity: 'rubric', action: 'upsert' });
        expect(queue[0].id).toBeTruthy();
        expect(queue[0].queuedAt).toBeTruthy();
    });

    it('addToPendingQueue persists a delete op', () => {
        addToPendingQueue({ entity: 'student', action: 'delete', payload: null, entityId: 's1' });
        const queue = loadPendingQueue();
        expect(queue).toHaveLength(1);
        expect(queue[0]).toMatchObject({ entity: 'student', action: 'delete', entityId: 's1' });
    });

    it('addToPendingQueue deduplicates by entity+id (last write wins)', () => {
        addToPendingQueue({ entity: 'rubric', action: 'upsert', payload: { id: 'r1', name: 'First' } });
        addToPendingQueue({ entity: 'rubric', action: 'upsert', payload: { id: 'r1', name: 'Second' } });
        const queue = loadPendingQueue();
        expect(queue).toHaveLength(1);
        expect((queue[0].payload as { name: string }).name).toBe('Second');
    });

    it('addToPendingQueue keeps distinct entities separate', () => {
        addToPendingQueue({ entity: 'rubric', action: 'upsert', payload: { id: 'r1' } });
        addToPendingQueue({ entity: 'student', action: 'upsert', payload: { id: 's1' } });
        expect(loadPendingQueue()).toHaveLength(2);
    });

    it('addToPendingQueue swallows non-quota queue write failures without notifying', () => {
        const handler = vi.fn();
        onStorageQuotaExceeded(handler);
        const setItemSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new Error('disk error');
        });

        expect(() => addToPendingQueue({ entity: 'rubric', action: 'upsert', payload: { id: 'r1' } })).not.toThrow();
        expect(handler).not.toHaveBeenCalled();

        setItemSpy.mockRestore();
        onStorageQuotaExceeded(() => {});
    });

    it('addToPendingQueue notifies the quota handler when the queue write fails', () => {
        const handler = vi.fn();
        onStorageQuotaExceeded(handler);
        const setItemSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new DOMException('quota exceeded', 'QuotaExceededError');
        });

        expect(() => addToPendingQueue({ entity: 'rubric', action: 'upsert', payload: { id: 'r1' } })).not.toThrow();
        expect(handler).toHaveBeenCalledTimes(1);

        setItemSpy.mockRestore();
        onStorageQuotaExceeded(() => {});
    });

    it('saveStudentRubrics reports how many recordings were dropped to fit the quota (#678)', () => {
        const dropped = vi.fn();
        const quota = vi.fn();
        onVoiceFeedbackDropped(dropped);
        onStorageQuotaExceeded(quota);
        const realSetItem = Storage.prototype.setItem;
        const setItemSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
            this: Storage,
            key: string,
            value: string
        ) {
            if (value.includes('data:audio')) throw new DOMException('quota exceeded', 'QuotaExceededError');
            realSetItem.call(this, key, value);
        });
        const entry = (audio?: string) => ({
            criterionId: 'c',
            levelId: 'l',
            comment: '',
            checkedSubItems: [],
            audioDataUrl: audio,
        });
        saveStudentRubrics([
            {
                id: 'sr1',
                rubricId: 'r1',
                studentId: 's1',
                entries: [entry('data:audio/webm;base64,AAA'), entry('data:audio/webm;base64,BBB')],
                overallComment: '',
                isPeerReview: false,
            },
            { id: 'sr2', rubricId: 'r1', studentId: 's2', entries: [entry()], overallComment: '', isPeerReview: false },
        ]);
        expect(dropped).toHaveBeenCalledWith(2);
        expect(quota).not.toHaveBeenCalled();
        setItemSpy.mockRestore();
        onVoiceFeedbackDropped(() => {});
        onStorageQuotaExceeded(() => {});
    });

    it('localStorageUsedChars counts keys and values', () => {
        localStorage.clear();
        localStorage.setItem('ab', 'cdef');
        expect(localStorageUsedChars()).toBe(6);
        expect(LOCAL_STORAGE_QUOTA_CHARS).toBeGreaterThan(0);
    });

    it('localStorageUsedChars reports null when storage cannot be read', () => {
        localStorage.setItem('ab', 'cdef');
        const keySpy = vi.spyOn(Storage.prototype, 'key').mockImplementation(() => {
            throw new Error('denied');
        });
        expect(localStorageUsedChars()).toBeNull();
        keySpy.mockRestore();
    });

    it('stripAudioForOfflineCache passes rubrics without any audio through unchanged', () => {
        const srs: StudentRubric[] = [
            { id: 'sr1', rubricId: 'r1', studentId: 's1', entries: [], overallComment: '', isPeerReview: false },
        ];
        expect(stripAudioForOfflineCache(srs)).toEqual(srs);
    });

    it('addToPendingQueue replaces upsert with delete for same entity+id', () => {
        addToPendingQueue({ entity: 'rubric', action: 'upsert', payload: { id: 'r1' } });
        addToPendingQueue({ entity: 'rubric', action: 'delete', payload: null, entityId: 'r1' });
        const queue = loadPendingQueue();
        expect(queue).toHaveLength(1);
        expect(queue[0].action).toBe('delete');
    });

    it('unconfirmedWriteIds lists only the ids still awaiting their first confirmed upload', () => {
        addToPendingQueue({ entity: 'studentRubric', action: 'upsert', payload: { id: 'sr-temp' } });
        addToPendingQueue({ entity: 'studentRubric', action: 'delete', payload: null, entityId: 'sr-gone' });
        addToPendingQueue({ entity: 'rubric', action: 'upsert', payload: { id: 'r1' } });
        expect(unconfirmedWriteIds('studentRubric')).toEqual(new Set(['sr-temp']));
    });

    it('retargetPendingUpsertToDelete swaps a queued upsert for the intended delete', () => {
        addToPendingQueue({ entity: 'studentRubric', action: 'upsert', payload: { id: 'sr-temp' } });
        retargetPendingUpsertToDelete('studentRubric', 'sr-temp');
        const queue = loadPendingQueue();
        expect(queue).toHaveLength(1);
        expect(queue[0]).toMatchObject({ entity: 'studentRubric', action: 'delete', entityId: 'sr-temp' });
    });

    it('retargetPendingUpsertToDelete leaves the queue alone when the id is not queued', () => {
        addToPendingQueue({ entity: 'studentRubric', action: 'upsert', payload: { id: 'sr-temp' } });
        retargetPendingUpsertToDelete('studentRubric', 'sr-other');
        const queue = loadPendingQueue();
        expect(queue).toHaveLength(1);
        expect(queue[0]).toMatchObject({ action: 'upsert' });
    });

    it('removePendingWrites removes entries by id', () => {
        addToPendingQueue({ entity: 'rubric', action: 'upsert', payload: { id: 'r1' } });
        addToPendingQueue({ entity: 'student', action: 'upsert', payload: { id: 's1' } });
        const [first, second] = loadPendingQueue();
        removePendingWrites([first.id]);
        const remaining = loadPendingQueue();
        expect(remaining).toHaveLength(1);
        expect(remaining[0].id).toBe(second.id);
    });

    it('removePendingWrites with unknown id is a no-op', () => {
        addToPendingQueue({ entity: 'rubric', action: 'upsert', payload: { id: 'r1' } });
        removePendingWrites(['nonexistent-id']);
        expect(loadPendingQueue()).toHaveLength(1);
    });

    it('removePendingWrites with empty array leaves queue unchanged', () => {
        addToPendingQueue({ entity: 'rubric', action: 'upsert', payload: { id: 'r1' } });
        removePendingWrites([]);
        expect(loadPendingQueue()).toHaveLength(1);
    });

    it('settings singleton op is deduplicated correctly', () => {
        addToPendingQueue({ entity: 'settings', action: 'upsert', payload: { theme: 'dark' } });
        addToPendingQueue({ entity: 'settings', action: 'upsert', payload: { theme: 'light' } });
        const queue = loadPendingQueue();
        expect(queue).toHaveLength(1);
        expect((queue[0].payload as { theme: string }).theme).toBe('light');
    });

    it('drops the oldest entry when the queue is at capacity', () => {
        for (let i = 0; i < 500; i++) {
            addToPendingQueue({ entity: 'rubric', action: 'upsert', payload: { id: `r${i}` } });
        }
        addToPendingQueue({ entity: 'rubric', action: 'upsert', payload: { id: 'overflow' } });
        const queue = loadPendingQueue();
        expect(queue).toHaveLength(500);
        expect(queue.some((q) => (q.payload as { id: string }).id === 'r0')).toBe(false);
        expect(queue.some((q) => (q.payload as { id: string }).id === 'overflow')).toBe(true);
    });

    it('fires the quota handler when the queue write hits a full localStorage', () => {
        const handler = vi.fn();
        onStorageQuotaExceeded(handler);
        const original = localStorage.setItem.bind(localStorage);
        const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => {
            if (key === 'rm_pending_sync') throw new DOMException('full', 'QuotaExceededError');
            original(key, value);
        });
        try {
            addToPendingQueue({ entity: 'rubric', action: 'upsert', payload: { id: 'r1' } });
            expect(handler).toHaveBeenCalledOnce();
        } finally {
            spy.mockRestore();
            onStorageQuotaExceeded(() => {});
        }
    });
});

describe('clearLocalData', () => {
    it('wipes rm_-prefixed data keys but preserves connection settings', () => {
        localStorage.setItem('rm_rubrics', '[]');
        localStorage.setItem('rm_pending_sync', '[]');
        localStorage.setItem('rm_migration_done', 'true');
        localStorage.setItem('rm_last_sync_at', '2024-01-01');
        localStorage.setItem('rm_owner_uid', 'user-a');
        localStorage.setItem('rm_supabase_config', '{"supabaseUrl":"https://x"}');
        localStorage.setItem('rm_local_mode', 'true');
        localStorage.setItem('unrelated_key', 'kept');

        clearLocalData();

        expect(localStorage.getItem('rm_rubrics')).toBeNull();
        expect(localStorage.getItem('rm_pending_sync')).toBeNull();
        expect(localStorage.getItem('rm_migration_done')).toBeNull();
        expect(localStorage.getItem('rm_last_sync_at')).toBeNull();
        expect(localStorage.getItem('rm_owner_uid')).toBeNull();
        expect(localStorage.getItem('rm_supabase_config')).toBe('{"supabaseUrl":"https://x"}');
        expect(localStorage.getItem('rm_local_mode')).toBe('true');
        expect(localStorage.getItem('unrelated_key')).toBe('kept');
    });
});

describe('test timer storage', () => {
    const key = 'rm_test_draft_abc_timer';

    beforeEach(() => {
        sessionStorage.removeItem(key);
    });

    it('round-trips a saved timer value', () => {
        saveTestTimer(key, 120);
        expect(loadTestTimer(key)).toBe(120);
    });

    it('returns null when nothing is stored', () => {
        expect(loadTestTimer(key)).toBeNull();
    });

    it('returns null for a non-numeric stored value instead of NaN', () => {
        sessionStorage.setItem(key, 'not-a-number');
        expect(loadTestTimer(key)).toBeNull();
    });

    it('clearTestTimer removes the stored value', () => {
        saveTestTimer(key, 60);
        clearTestTimer(key);
        expect(loadTestTimer(key)).toBeNull();
    });
});

describe('rubric version history (Phase 18.4)', () => {
    const makeVersion = (id: string, label?: string): RubricVersion => ({
        id,
        savedAt: '2024-01-01T00:00:00Z',
        label,
        snapshot: makeRubric(),
    });

    it('round-trips manual and auto versions, newest auto capped at 20', () => {
        upsertRubricVersion('r1', makeVersion('manual1', 'v1'));
        for (let i = 0; i < 25; i++) {
            upsertRubricVersion('r1', makeVersion(`auto${i}`, 'auto:'));
        }
        const versions = loadRubricVersions('r1');
        const manuals = versions.filter((v) => v.label === 'v1');
        const autos = versions.filter((v) => v.label === 'auto:');
        expect(manuals).toHaveLength(1);
        expect(autos).toHaveLength(20);
        expect(autos[0].id).toBe('auto5'); // oldest 5 evicted
        expect(autos[19].id).toBe('auto24');
    });

    it('reports evicted auto-version ids so the caller can prune them server-side', () => {
        for (let i = 0; i < 20; i++) {
            expect(upsertRubricVersion('r1', makeVersion(`auto${i}`, 'auto:')).evictedIds).toEqual([]);
        }
        expect(upsertRubricVersion('r1', makeVersion('auto20', 'auto:')).evictedIds).toEqual(['auto0']);
        expect(upsertRubricVersion('r1', makeVersion('manual1', 'v1')).evictedIds).toEqual([]);
    });

    it('upserting the same id replaces rather than duplicates', () => {
        upsertRubricVersion('r1', makeVersion('v1', 'first'));
        upsertRubricVersion('r1', { ...makeVersion('v1', 'first'), label: 'renamed' });
        const versions = loadRubricVersions('r1');
        expect(versions).toHaveLength(1);
        expect(versions[0].label).toBe('renamed');
    });

    it('deleteRubricVersions clears only that rubric', () => {
        upsertRubricVersion('r1', makeVersion('v1'));
        upsertRubricVersion('r2', makeVersion('v2'));
        deleteRubricVersions('r1');
        expect(loadRubricVersions('r1')).toEqual([]);
        expect(loadRubricVersions('r2')).toHaveLength(1);
    });

    // Pre-Phase-18.4 data: the embedded entries predate RubricVersion.id, so the raw
    // shape genuinely lacks it (that's exactly what the migration has to backfill).
    const makeLegacyRubric = () =>
        ({
            ...makeRubric('r1'),
            versions: [{ savedAt: '2024-01-01', label: 'old', snapshot: makeRubric() }],
        }) as unknown as Rubric & { versions?: RubricVersion[] };

    it('migrateLegacyRubricVersions lifts an embedded versions array into the per-rubric store', () => {
        const migrated = migrateLegacyRubricVersions(makeLegacyRubric());
        expect((migrated as { versions?: unknown }).versions).toBeUndefined();
        expect(loadRubricVersions('r1')).toHaveLength(1);
        expect(loadRubricVersions('r1')[0].label).toBe('old');
    });

    it('migrateLegacyRubricVersions is a no-op (same reference) for a rubric without embedded versions', () => {
        const rubric = makeRubric('r1');
        expect(migrateLegacyRubricVersions(rubric)).toBe(rubric);
    });

    it('migrateLegacyRubricVersions does not duplicate on repeated runs', () => {
        migrateLegacyRubricVersions(makeLegacyRubric());
        migrateLegacyRubricVersions(makeLegacyRubric());
        expect(loadRubricVersions('r1')).toHaveLength(1);
    });

    it('migrateLegacyRubricSharing turns sharedWithSchool into school view sharing', () => {
        const legacy = { ...makeRubric('r1'), sharedWithSchool: true } as Rubric;
        const migrated = migrateLegacyRubricSharing(legacy);
        expect(migrated).not.toHaveProperty('sharedWithSchool');
        expect(migrated.sharing).toEqual({ visibility: 'school', access: 'view' });
    });

    it('migrateLegacyRubricSharing drops a false flag and keeps an existing sharing setting', () => {
        const off = migrateLegacyRubricSharing({ ...makeRubric('r1'), sharedWithSchool: false } as Rubric);
        expect(off).not.toHaveProperty('sharedWithSchool');
        expect(off.sharing).toBeUndefined();
        const both = migrateLegacyRubricSharing({
            ...makeRubric('r1'),
            sharedWithSchool: true,
            sharing: { visibility: 'coteachers', access: 'edit' },
        } as Rubric);
        expect(both.sharing).toEqual({ visibility: 'coteachers', access: 'edit' });
        const plain = makeRubric('r2');
        expect(migrateLegacyRubricSharing(plain)).toBe(plain);
    });

    it('mergeLegacyCommentSnippets converts a snippet into a tagged bank item and appends it', () => {
        const bank = [{ id: 'cb1', text: 'Existing', tags: ['general'], createdAt: '2024-01-01T00:00:00.000Z' }];
        const snippets = [
            { id: 'cs1', text: 'Legacy snippet', tag: 'positive', updatedAt: '2024-02-01T00:00:00.000Z' },
        ];
        const merged = mergeLegacyCommentSnippets(snippets, bank);
        expect(merged).toHaveLength(2);
        expect(merged[1]).toEqual({
            id: 'cs1',
            text: 'Legacy snippet',
            tags: ['positive'],
            createdAt: '2024-02-01T00:00:00.000Z',
            updatedAt: '2024-02-01T00:00:00.000Z',
        });
    });

    it('mergeLegacyCommentSnippets is a no-op (same reference) when there are no legacy snippets', () => {
        const bank = [{ id: 'cb1', text: 'Existing', tags: ['general'], createdAt: '2024-01-01T00:00:00.000Z' }];
        expect(mergeLegacyCommentSnippets([], bank)).toBe(bank);
    });

    it('mergeLegacyCommentSnippets skips a snippet whose id already exists in the bank (no duplicate on repeated runs)', () => {
        const bank = [
            { id: 'cs1', text: 'Already migrated', tags: ['positive'], createdAt: '2024-01-01T00:00:00.000Z' },
        ];
        const snippets = [{ id: 'cs1', text: 'Legacy snippet', tag: 'positive' }];
        const merged = mergeLegacyCommentSnippets(snippets, bank);
        expect(merged).toHaveLength(1);
        expect(merged[0].text).toBe('Already migrated');
    });
});

describe('local-mode and migration flags', () => {
    it('setLocalMode / isLocalMode / markMigrationDone round-trip through localStorage', () => {
        expect(isLocalMode()).toBe(false);
        setLocalMode();
        expect(isLocalMode()).toBe(true);
        localStorage.removeItem('rm_local_mode');
        expect(isLocalMode()).toBe(false);

        markMigrationDone();
        expect(localStorage.getItem('rm_migration_done')).toBe('true');
    });
});

describe('save() error handling', () => {
    it('rethrows non-quota errors so callers see real failures', () => {
        const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new Error('storage is corrupted');
        });
        try {
            expect(() => saveSettings(makeSettings())).toThrow('storage is corrupted');
        } finally {
            spy.mockRestore();
        }
    });
});

describe('loadStore migrations', () => {
    it('lifts embedded legacy rubric versions into the per-rubric version store', () => {
        localStorage.setItem(
            'rm_rubrics',
            JSON.stringify([
                {
                    ...makeRubric(),
                    versions: [{ id: 'v1', savedAt: '2024-01-02', label: 'v1', snapshot: makeRubric() }],
                },
            ])
        );
        const store = loadStore();
        expect(store.rubrics).toHaveLength(1);
        expect((store.rubrics[0] as Rubric & { versions?: unknown }).versions).toBeUndefined();
        expect(loadRubricVersions('r1')).toHaveLength(1);
    });

    it('lifts legacy comment snippets into the comment bank and removes the old key', () => {
        localStorage.setItem('rm_comment_snippets', JSON.stringify([{ id: 'cs1', text: 'Legacy', tag: 'positive' }]));
        localStorage.setItem('rm_comment_bank', JSON.stringify([]));
        const store = loadStore();
        expect(store.commentBank).toHaveLength(1);
        expect(store.commentBank[0].id).toBe('cs1');
        expect(localStorage.getItem('rm_comment_snippets')).toBeNull();
        // The lifted snippet had no updatedAt → createdAt falls back to now.
        expect(store.commentBank[0].createdAt).toBeTruthy();
    });

    it('re-seeds an empty stored grade-scale collection with the defaults', () => {
        localStorage.setItem('rm_grade_scales', JSON.stringify([]));
        const store = loadStore();
        expect(store.gradeScales).toEqual(DEFAULT_GRADE_SCALES);
        expect(JSON.parse(localStorage.getItem('rm_grade_scales')!)).toEqual(DEFAULT_GRADE_SCALES);
    });
});

describe('stripAudioForOfflineCache', () => {
    it('strips audioDataUrl only from entries that carry it', () => {
        const srs: StudentRubric[] = [
            {
                id: 'sr1',
                rubricId: 'r1',
                studentId: 's1',
                entries: [
                    { criterionId: 'c1', levelId: null, comment: '', checkedSubItems: [], audioDataUrl: 'data:audio' },
                    { criterionId: 'c2', levelId: null, comment: '', checkedSubItems: [] },
                ],
                overallComment: '',
                isPeerReview: false,
            },
        ];
        const stripped = stripAudioForOfflineCache(srs);
        expect(stripped[0].entries[0].audioDataUrl).toBeUndefined();
        expect(stripped[0].entries[1].audioDataUrl).toBeUndefined();
        // Original entries untouched.
        expect(srs[0].entries[0].audioDataUrl).toBe('data:audio');
    });
});

describe('importFullBackup — every field', () => {
    const validBackup = {
        rubrics: [{ id: 'r1', criteria: [] }],
        students: [{ id: 's1', name: 'A', classId: 'c1' }],
        classes: [{ id: 'c1', name: 'C' }],
        studentRubrics: [
            { id: 'sr1', rubricId: 'r1', studentId: 's1', entries: [], overallComment: '', isPeerReview: false },
        ],
        attachments: [{ id: 'a1', name: 'A', mimeType: 'docx', size: 1, dataUrl: 'd' }],
        gradeScales: [{ id: 'gs1', name: 'G', type: 'points', ranges: [] }],
        settings: { theme: 'dark' },
        favoriteStandards: [{ guid: 'fs1', description: 'd', standardSetTitle: '', jurisdictionTitle: '' }],
        commentBank: [{ id: 'cb1', text: 'T', tags: [] }],
        commentSnippets: [{ id: 'cs1', text: 'T', tag: 'x' }],
        exportTemplates: [{ id: 'et1', name: 'T', dataUrl: 'd', levelHeaders: [], size: 1 }],
        peerReviews: [
            {
                id: 'pr1',
                rubricId: 'r1',
                studentId: 's1',
                reviewerId: 's2',
                entries: [],
                overallComment: '',
                isPeerReview: true,
            },
        ],
        selfAssessments: [{ id: 'sa1', rubricId: 'r1', studentId: 's1', ratings: [], submittedAt: '2024-01-01' }],
        speakingSessions: [
            { id: 'ss1', rubricId: 'r1', studentId: 's1', criteria: [], overallComment: '', gradedAt: '2024-01-01' },
        ],
        analysisResults: [
            {
                id: 'ar1',
                studentId: 's1',
                rubricId: 'r1',
                attachmentId: 'a1',
                extractedText: '',
                analyzedAt: '2024-01-01',
                detectedItems: [],
                grammarErrors: [],
                grammarCheckerUsed: 'none',
            },
        ],
        tests: [{ id: 't1', name: 'T', questions: [], requireSEB: false, shuffleQuestions: false }],
        studentTests: [
            { id: 'st1', testId: 't1', studentId: 's1', answers: [], status: 'submitted', startedAt: '2024-01-01' },
        ],
        essayAssignments: [
            {
                teacherKey: 'tk1',
                studentId: 's1',
                title: 'E',
                prompt: 'P',
                assignedAt: '2024-01-01',
                createdAt: '2024-01-01',
                rubricId: 'r1',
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
                submittedAt: '2024-01-01',
            },
        ],
        essayTemplates: [{ id: 'ett1', title: 'T', prompt: 'P', rubricId: 'r1', createdAt: '2024-01-01' }],
        gradingTasks: [
            { id: 'gt1', rubricId: 'r1', studentId: 's1', assignedToTeacher: 't1', assignedAt: '2024-01-01' },
        ],
        messages: [
            {
                id: 'm1',
                studentId: 's1',
                contextType: 'general',
                contextId: null,
                contextLabel: null,
                sender: 'teacher',
                body: 'B',
                createdAt: '2024-01-01',
                readByTeacher: false,
                readByStudent: false,
            },
        ],
        userTemplates: [{ id: 'ut1', name: 'T', subject: '', criteria: [], savedAt: '2024-01-01' }],
        flashcardDecks: [{ id: 'd1', name: 'D', cards: [] }],
        flashcardAssignments: [{ deckId: 'd1', studentId: 's1', deckName: 'D', cardCount: 0, createdAt: '2024-01-01' }],
        flashcardReviews: [{ id: 'd1:s1', deckId: 'd1', studentId: 's1', cardStates: {}, updatedAt: '2024-01-01' }],
        standardMasteryTargets: [{ id: 'mt1', standardGuid: 'g1', year: '1', targetPercentage: 80 }],
        newsFlashes: [{ id: 'nf1', title: 'N', kind: 'article' }],
        newsFlashReads: [{ id: 'nf1:s1', flashId: 'nf1', studentId: 's1', readAt: '2024-01-01' }],
        questionBank: [
            { id: 'q1', question: { type: 'multiple-choice', text: 'Q' }, tags: [], createdAt: '2024-01-01' },
        ],
        documentComments: [
            {
                id: 'dc1',
                attachmentId: 'a1',
                authorId: 't1',
                text: 'X',
                createdAt: '2024-01-01',
                resolved: false,
                anchor: { from: 0, to: 1 },
            },
        ],
        documentMarks: [],
        notificationDismissals: [
            { id: 'od:s1', type: 'overdue_grading', entityId: 's1', fingerprint: 'f', dismissedAt: '2024-01-01' },
        ],
    };

    it('restores every field from a valid backup', () => {
        const result = importFullBackup(JSON.stringify(validBackup));
        expect(result).toBe(true);
        const store = loadStore();
        expect(store.rubrics).toHaveLength(1);
        expect(store.students).toHaveLength(1);
        expect(store.classes).toHaveLength(1);
        expect(store.studentRubrics).toHaveLength(1);
        expect(store.attachments).toHaveLength(1);
        expect(store.gradeScales).toHaveLength(1);
        expect(store.settings.theme).toBe('dark');
        expect(store.favoriteStandards).toHaveLength(1);
        // The backup's legacy commentSnippets entry is lifted into the bank.
        expect(store.commentBank).toHaveLength(2);
        expect(store.commentBank.find((c) => c.id === 'cs1')?.tags).toEqual(['x']);
        expect(store.exportTemplates).toHaveLength(1);
        expect(store.peerReviews).toHaveLength(1);
        expect(store.selfAssessments).toHaveLength(1);
        expect(store.speakingSessions).toHaveLength(1);
        expect(store.analysisResults).toHaveLength(1);
        expect(store.tests).toHaveLength(1);
        expect(store.studentTests).toHaveLength(1);
        expect(store.essayAssignments).toHaveLength(1);
        expect(store.essaySubmissions).toHaveLength(1);
        expect(store.essayTemplates).toHaveLength(1);
        expect(store.gradingTasks).toHaveLength(1);
        expect(store.messages).toHaveLength(1);
        expect(store.userTemplates).toHaveLength(1);
        expect(store.flashcardDecks).toHaveLength(1);
        expect(store.flashcardAssignments).toHaveLength(1);
        expect(store.flashcardReviews).toHaveLength(1);
        expect(store.standardMasteryTargets).toHaveLength(1);
        expect(store.newsFlashes).toHaveLength(1);
        expect(store.newsFlashReads).toHaveLength(1);
        expect(store.questionBank).toHaveLength(1);
        expect(store.documentComments).toHaveLength(1);
        expect(store.notificationDismissals).toHaveLength(1);
    });

    it('skips every field when its value fails validation', () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const invalid = Object.fromEntries(Object.keys(validBackup).map((key) => [key, 'not-an-array-or-object']));
        // Override the fields whose validators differ from a plain non-array string.
        const result = importFullBackup(JSON.stringify(invalid));
        expect(result).toBe(true);
        expect(warnSpy).toHaveBeenCalled();
        warnSpy.mockRestore();
        // Nothing was restored.
        const store = loadStore();
        expect(store.rubrics).toEqual([]);
        expect(store.students).toEqual([]);
        expect(store.tests).toEqual([]);
    });
});

describe('clipboard, user templates, and test drafts', () => {
    it('saveCriterionClipboard / loadCriterionClipboard round-trip', () => {
        expect(loadCriterionClipboard()).toBeNull();
        saveCriterionClipboard({ id: 'c1', title: 'T', description: '', weight: 50, levels: [] });
        expect(loadCriterionClipboard()?.title).toBe('T');
    });

    it('loadUserTemplates defaults to empty and round-trips saves', () => {
        expect(loadUserTemplates()).toEqual([]);
        saveUserTemplates([{ id: 'ut1', name: 'T', subject: '', criteria: [], savedAt: '2024-01-01' }]);
        expect(loadUserTemplates()).toHaveLength(1);
    });

    it('loadTestDraft / saveTestDraft / clearTestDraft round-trip', () => {
        expect(loadTestDraft('draft:1')).toBeNull();
        saveTestDraft('draft:1', { answers: { q1: 'a' }, savedAt: '2024-01-01' });
        expect(loadTestDraft('draft:1')?.answers.q1).toBe('a');
        clearTestDraft('draft:1');
        expect(loadTestDraft('draft:1')).toBeNull();
    });

    it('saveBuilderDraft reports a refused write instead of pretending it saved', () => {
        const draft = { baseUpdatedAt: null, savedAt: '2024-01-01T10:00:00.000Z', form: { name: 'Draft' } } as never;
        const key = 'rm_test_builder_draft:t1';
        const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new Error('QuotaExceededError');
        });
        try {
            expect(saveBuilderDraft(key, draft)).toBe(false);
            expect(loadBuilderDraft(key)).toBeNull();
        } finally {
            setItem.mockRestore();
        }

        expect(saveBuilderDraft(key, draft)).toBe(true);
        expect(loadBuilderDraft(key)).not.toBeNull();
    });

    it('pruneBuilderDrafts drops abandoned drafts and keeps the one in use', () => {
        const keep = 'rm_test_builder_draft:t1';
        const old = 'rm_test_builder_draft:new-old';
        const other = 'rm_unrelated_key';
        localStorage.setItem(keep, JSON.stringify({ savedAt: '2020-01-01T00:00:00.000Z' }));
        localStorage.setItem(old, JSON.stringify({ savedAt: '2020-01-01T00:00:00.000Z' }));
        localStorage.setItem(other, 'keep me');

        pruneBuilderDrafts(keep, 7 * 24 * 60 * 60 * 1000);

        expect(loadBuilderDraft(keep)).not.toBeNull();
        expect(localStorage.getItem(old)).toBeNull();
        expect(localStorage.getItem(other)).toBe('keep me');
    });

    it('loadTestTimer returns null when sessionStorage throws or holds garbage', () => {
        const original = sessionStorage.getItem.bind(sessionStorage);
        const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
            throw new Error('blocked');
        });
        try {
            expect(loadTestTimer('timer:1')).toBeNull();
        } finally {
            spy.mockRestore();
        }
        void original;
        // Garbage and negative values are already covered by the existing timer tests.
    });
});

describe('saveStudentRubricsCache', () => {
    const mk = (id: string, updatedAt: string, extra: Partial<StudentRubric> = {}): StudentRubric => ({
        id,
        rubricId: 'r1',
        studentId: 's1',
        entries: [],
        overallComment: 'x'.repeat(100),
        isPeerReview: false,
        updatedAt,
        ...extra,
    });
    const stored = () => JSON.parse(localStorage.getItem('rm_student_rubrics') ?? '[]') as StudentRubric[];

    it('drops soft-deleted grades', async () => {
        await saveStudentRubricsCache([mk('a', '2026-01-01'), mk('b', '2026-01-02', { deletedAt: '2026-02-01' })]);
        expect(stored().map((s) => s.id)).toEqual(['a']);
    });

    it('keeps the most recently updated records that fit when over quota', async () => {
        const original = Storage.prototype.setItem;
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) {
            if (k === 'rm_student_rubrics' && (JSON.parse(v) as unknown[]).length > 2) {
                throw new DOMException('quota', 'QuotaExceededError');
            }
            original.call(this, k, v);
        });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        await saveStudentRubricsCache([
            mk('old', '2026-01-01'),
            mk('mid', '2026-01-02'),
            mk('new', '2026-01-03'),
            mk('newest', '2026-01-04'),
        ]);
        expect(stored().map((s) => s.id)).toEqual(['newest', 'new']);
        expect(warn).toHaveBeenCalled();
        vi.restoreAllMocks();
    });
});

describe('migration flags (#636)', () => {
    beforeEach(() => {
        localStorage.clear();
        sessionStorage.clear();
    });

    it('tracks never-uploaded local data until the migration is done', () => {
        expect(isMigrationPending()).toBe(false);
        markMigrationPending();
        expect(isMigrationPending()).toBe(true);
        markMigrationDone();
        expect(isMigrationPending()).toBe(false);
        expect(localStorage.getItem('rm_migration_done')).toBe('true');
    });

    it('still reports pending data for this session when the flag cannot be written', () => {
        const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new DOMException('quota', 'QuotaExceededError');
        });
        try {
            expect(() => markMigrationPending()).not.toThrow();
        } finally {
            setItem.mockRestore();
        }
        expect(localStorage.getItem('rm_migration_pending')).toBeNull();
        expect(isMigrationPending()).toBe(true);
        markMigrationDone();
        expect(isMigrationPending()).toBe(false);
    });

    it('scopes Skip for now to the browser session', () => {
        expect(isMigrationSkippedForSession()).toBe(false);
        skipMigrationForSession();
        expect(isMigrationSkippedForSession()).toBe(true);
        expect(localStorage.getItem('rm_migration_done')).toBeNull();
    });
});

describe('document marks persistence', () => {
    const mark: DocumentMark = {
        id: 'dm1',
        attachmentId: 'a1',
        authorId: 't1',
        symbolId: 'sp',
        anchor: { from: 1, to: 4 },
        snippetHash: 'hash',
        status: 'noted',
        createdAt: '2024-01-01',
    };

    it('round-trips marks through storage', () => {
        saveDocumentMarks([mark]);
        expect(loadStore().documentMarks).toEqual([mark]);
    });

    it('restores marks from a full backup', () => {
        saveDocumentMarks([mark]);
        const backup = exportFullBackup();
        clearLocalData();
        expect(importFullBackup(backup)).toBe(true);
        expect(loadStore().documentMarks).toEqual([mark]);
    });
});

describe('sync watermarks', () => {
    const wm = (at: string) => ({ wm: at, fullAt: '2026-12-01T00:00:00.000Z' });

    it('has none until something is committed', () => {
        expect(loadWatermarks('u1')).toEqual({});
    });

    it('keeps watermarks per account', () => {
        commitWatermarks('u1', { students: wm('2026-12-01T10:00:00.000Z') });
        expect(loadWatermarks('u1').students.wm).toBe('2026-12-01T10:00:00.000Z');
        expect(loadWatermarks('u2')).toEqual({});
    });

    it('merges commits, and a different account starts over', () => {
        commitWatermarks('u1', { students: wm('a') });
        commitWatermarks('u1', { classes: wm('b') });
        expect(Object.keys(loadWatermarks('u1')).sort()).toEqual(['classes', 'students']);
        commitWatermarks('u2', { students: wm('c') });
        expect(loadWatermarks('u1')).toEqual({});
        expect(Object.keys(loadWatermarks('u2'))).toEqual(['students']);
    });

    it('withdraws one collection and leaves the rest', () => {
        commitWatermarks('u1', { students: wm('a'), classes: wm('b') });
        invalidateWatermark('students');
        expect(Object.keys(loadWatermarks('u1'))).toEqual(['classes']);
        invalidateWatermark('never-there');
        expect(Object.keys(loadWatermarks('u1'))).toEqual(['classes']);
    });

    it('remembers why a watermark was withdrawn until the next one is recorded', () => {
        commitWatermarks('u1', { students: wm('a'), classes: wm('b') });
        invalidateWatermark('students', { userId: 'u1', cause: 'write-dropped' });
        expect(Object.keys(loadWatermarks('u1'))).toEqual(['classes']);
        expect(loadWithdrawnWatermarks('u1')).toEqual({ students: 'write-dropped' });
        expect(loadWithdrawnWatermarks('u2')).toEqual({});

        commitWatermarks('u1', { students: wm('c') });
        expect(loadWithdrawnWatermarks('u1')).toEqual({});
        expect(Object.keys(loadWatermarks('u1')).sort()).toEqual(['classes', 'students']);
    });

    it('remembers a withdrawal for a collection that never had a watermark, under the right account', () => {
        commitWatermarks('u2', { students: wm('a') });
        invalidateWatermark('studentRubrics', { userId: 'u1', cause: 'write-trimmed' });
        expect(loadWithdrawnWatermarks('u1')).toEqual({ studentRubrics: 'write-trimmed' });
        expect(loadWatermarks('u2')).toEqual({});
    });

    it('keeps other withdrawals when one collection gets its watermark back', () => {
        invalidateWatermark('students', { userId: 'u1', cause: 'write-dropped' });
        invalidateWatermark('classes', { userId: 'u1', cause: 'write-trimmed' });
        commitWatermarks('u1', { students: wm('a') });
        expect(loadWithdrawnWatermarks('u1')).toEqual({ classes: 'write-trimmed' });
    });

    it('keeps the causes already saved, and the other watermarks, when full storage refuses the new cause', () => {
        commitWatermarks('u1', { students: wm('a'), classes: wm('b') });
        invalidateWatermark('classes', { userId: 'u1', cause: 'write-trimmed' });
        const real = Storage.prototype.setItem;
        const failing = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
            if (key === 'rm_sync_watermarks' && value.includes('write-dropped')) {
                throw new DOMException('full', 'QuotaExceededError');
            }
            real.call(this, key, value);
        });

        invalidateWatermark('students', { userId: 'u1', cause: 'write-dropped' });
        invalidateWatermark('studentRubrics', { userId: 'u1', cause: 'write-dropped' });
        failing.mockRestore();

        expect(loadWatermarks('u1')).toEqual({});
        expect(loadWithdrawnWatermarks('u1')).toEqual({ classes: 'write-trimmed' });
    });

    it('leaves the file as it was when full storage refuses a cause for a collection that had no watermark', () => {
        commitWatermarks('u1', { students: wm('a') });
        const failing = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new DOMException('full', 'QuotaExceededError');
        });

        invalidateWatermark('classes', { userId: 'u1', cause: 'write-dropped' });
        failing.mockRestore();

        expect(Object.keys(loadWatermarks('u1'))).toEqual(['students']);
    });

    it('treats a corrupt file as no watermarks', () => {
        localStorage.setItem('rm_sync_watermarks', 'not json');
        expect(loadWatermarks('u1')).toEqual({});
        localStorage.setItem('rm_sync_watermarks', JSON.stringify({ userId: 5 }));
        expect(loadWatermarks('u1')).toEqual({});
        commitWatermarks('u1', { students: wm('a') });
        expect(Object.keys(loadWatermarks('u1'))).toEqual(['students']);
    });

    it('is wiped with the rest of the local data', () => {
        commitWatermarks('u1', { students: wm('a') });
        clearLocalData();
        expect(loadWatermarks('u1')).toEqual({});
    });

    it('never throws when storage is full', () => {
        const failing = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new DOMException('full', 'QuotaExceededError');
        });
        expect(() => commitWatermarks('u1', { students: wm('a') })).not.toThrow();
        failing.mockRestore();
        expect(loadWatermarks('u1')).toEqual({});
    });
});

describe('hydrate tally', () => {
    const tally = { since: '2026-12-01T00:00:00.000Z', hydrates: 2, collections: { students: { delta: 1, full: {} } } };

    it('round-trips and can be cleared', () => {
        expect(loadHydrateTally()).toBeNull();
        saveHydrateTally(tally);
        expect(loadHydrateTally()).toEqual(tally);
        saveHydrateTally(null);
        expect(loadHydrateTally()).toBeNull();
    });

    it('treats a tally whose collection entries are malformed as none, so adding to it cannot throw', () => {
        const withEntry = (entry: unknown) =>
            localStorage.setItem('rm_hydrate_tally', JSON.stringify({ ...tally, collections: { students: entry } }));
        for (const entry of [
            { delta: 0 },
            { delta: 0, full: null },
            { delta: '1', full: {} },
            { delta: 0, full: { x: 'a' } },
            null,
        ]) {
            withEntry(entry);
            expect(loadHydrateTally()).toBeNull();
        }
        localStorage.setItem('rm_hydrate_tally', JSON.stringify({ ...tally, collections: [] }));
        expect(loadHydrateTally()).toBeNull();
        withEntry({ delta: 2, full: { 'no-watermark': 1 } });
        expect(loadHydrateTally()?.collections.students).toEqual({ delta: 2, full: { 'no-watermark': 1 } });
    });

    it('tells subscribers about every change, until they unsubscribe', () => {
        const listener = vi.fn();
        const stop = onHydrateTallyChange(listener);
        saveHydrateTally(tally);
        saveHydrateTally(null);
        window.dispatchEvent(new StorageEvent('storage', { key: 'rm_hydrate_tally' }));
        window.dispatchEvent(new StorageEvent('storage', { key: 'rm_other' }));
        expect(listener).toHaveBeenCalledTimes(3);
        stop();
        saveHydrateTally(tally);
        expect(listener).toHaveBeenCalledTimes(3);
    });

    it('treats an unreadable tally as none', () => {
        localStorage.setItem('rm_hydrate_tally', '{oops');
        expect(loadHydrateTally()).toBeNull();
        localStorage.setItem('rm_hydrate_tally', JSON.stringify({ since: 1 }));
        expect(loadHydrateTally()).toBeNull();
    });

    it('is wiped with the rest of the local data', () => {
        saveHydrateTally(tally);
        clearLocalData();
        expect(loadHydrateTally()).toBeNull();
    });

    it('drops a tally it cannot write instead of throwing', () => {
        const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new DOMException('full', 'QuotaExceededError');
        });
        expect(() => saveHydrateTally(tally)).not.toThrow();
        spy.mockRestore();
    });
});

describe('wiping local data forgets shared snapshots', () => {
    it('does not hand a later account a snapshot object from the wiped one', async () => {
        const { internSnapshots } = await import('../utils/snapshotIntern');
        const make = () => ({ rubricSnapshot: { id: 'r', updatedAt: 'v', criteria: [] } as never });
        const before = internSnapshots(make());
        expect(internSnapshots(make()).rubricSnapshot).toBe(before.rubricSnapshot);
        clearLocalData();
        expect(internSnapshots(make()).rubricSnapshot).not.toBe(before.rubricSnapshot);
    });
});
