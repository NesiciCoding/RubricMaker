import { ReactNode, useLayoutEffect, useRef } from 'react';
import { renderHook, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderWithRouter } from '../test-utils/renderWithProviders';
import {
    AppProvider,
    useRoster,
    useStudents,
    useGrading,
    useSettings,
    useAuthoring,
    useAssessment,
} from './AppContext';
import * as storage from '../store/storage';
import { storageSync } from '../services/database';
import type { Rubric, GradeScale, RubricVersion, SpeakingSession } from '../types';
import { DEFAULT_FORMAT } from '../types';

// The suites in this file mock some modules differently; see createSuiteMocks.
const suiteMocks = await vi.hoisted(async () => (await import('../test-utils/suiteMocks')).createSuiteMocks());

// Stateful so saveRubricVersion/fetchRubricVersions round-trip like the real
// per-rubric localStorage cache in storage.ts. vi.hoisted so the vi.mock
// factory below (itself hoisted above imports) can reference it safely.
const versionStore = vi.hoisted(() => new Map<string, RubricVersion[]>());

// vi.hoisted so this spy can be created before vi.mock('../hooks/useToast', ...) runs
// (vi.mock factories are hoisted above regular imports/consts) and still be referenced
// from inside tests below.
const mockShowToast = vi.hoisted(() => vi.fn());
const mockAskToKeepDeviceData = vi.hoisted(() => vi.fn().mockResolvedValue('persisted'));
vi.mock('../services/persistentStorage', () => ({ askToKeepDeviceData: mockAskToKeepDeviceData }));
vi.mock('../hooks/useToast', (importOriginal) =>
    suiteMocks.pick(
        importOriginal,
        () => ({
            useToast: () => ({ showToast: mockShowToast }),
        }),
        {
            1: (importOriginal) => importOriginal(),
        }
    )
);

// Mock storage functions so we don't actually write to localStorage/IndexedDB during tests
vi.mock('../store/storage', (importOriginal) =>
    suiteMocks.pick(
        importOriginal,
        () => ({
            loadCachedStudentRubrics: vi.fn(async () => []),
            localDataGeneration: vi.fn(() => 0),
            isMigrationDone: vi.fn(() => false),
            markMigrationDone: vi.fn(),
            loadStore: vi.fn(() => ({
                rubrics: [],
                students: [],
                classes: [],
                studentRubrics: [],
                attachments: [],
                gradeScales: [{ id: 'default-scale', name: 'Default', type: 'letter', ranges: [] }],
                settings: {
                    defaultGradeScaleId: 'default-scale',
                    theme: 'light',
                    language: 'en',
                    accentColor: '#3b82f6',
                    defaultFormat: {
                        criterionColWidth: 200,
                        levelColWidth: 160,
                        fontSize: 14,
                        headerColor: '#1e3a5f',
                        headerTextColor: '#ffffff',
                        accentColor: '#3b82f6',
                        fontFamily: 'Inter',
                        showWeights: true,
                        showPoints: true,
                        levelOrder: 'best-first',
                    },
                },
                favoriteStandards: [],
                commentBank: [],
                exportTemplates: [],
                peerReviews: [],
                documentMarks: [],
            })),
            saveRubrics: vi.fn(),
            saveStudents: vi.fn(),
            saveClasses: vi.fn(),
            saveStudentRubrics: vi.fn(),
            saveAttachments: vi.fn(),
            saveGradeScales: vi.fn(),
            saveSettings: vi.fn(),
            saveFavoriteStandards: vi.fn(),
            saveCommentBank: vi.fn(),
            saveExportTemplates: vi.fn(),
            savePeerReviews: vi.fn(),
            onStorageQuotaExceeded: vi.fn(),
            onVoiceFeedbackDropped: vi.fn(),
            onAttachmentNotSaved: vi.fn(),
            notifyAttachmentNotSaved: vi.fn(),
            exportStore: vi.fn((state) => state),
            importFullBackup: vi.fn(() => true),
            loadRubricVersions: vi.fn(() => []),
            upsertRubricVersion: vi.fn(() => ({ versions: [], evictedIds: [] })),
            deleteRubricVersions: vi.fn(),
        }),
        {
            1: () => ({
                loadCachedStudentRubrics: vi.fn(async () => []),
                isMigrationDone: vi.fn(() => false),
                markMigrationDone: vi.fn(),
                loadStore: vi.fn(() => ({
                    rubrics: [],
                    students: [],
                    classes: [],
                    studentRubrics: [],
                    attachments: [],
                    gradeScales: [{ id: 'gs1', name: 'Default', type: 'letter', ranges: [] }],
                    settings: {
                        defaultGradeScaleId: 'gs1',
                        theme: 'dark',
                        language: 'en',
                        accentColor: '#3b82f6',
                        defaultFormat: DEFAULT_FORMAT,
                    },
                    favoriteStandards: [],
                    commentBank: [],
                    exportTemplates: [],
                    peerReviews: [],
                    selfAssessments: [],
                    speakingSessions: [],
                    analysisResults: [],
                })),
                saveRubrics: vi.fn(),
                saveStudents: vi.fn(),
                saveClasses: vi.fn(),
                saveStudentRubrics: vi.fn(),
                saveAttachments: vi.fn(),
                saveGradeScales: vi.fn(),
                saveCommentSnippets: vi.fn(),
                saveSettings: vi.fn(),
                saveFavoriteStandards: vi.fn(),
                saveCommentBank: vi.fn(),
                saveExportTemplates: vi.fn(),
                savePeerReviews: vi.fn(),
                onStorageQuotaExceeded: vi.fn(),
                onVoiceFeedbackDropped: vi.fn(),
                onAttachmentNotSaved: vi.fn(),
                notifyAttachmentNotSaved: vi.fn(),
                saveSelfAssessments: vi.fn(),
                saveSpeakingSessions: vi.fn(),
                saveAnalysisResults: vi.fn(),
                exportStore: vi.fn((s) => s),
                importFullBackup: vi.fn(() => true),
                loadRubricVersions: vi.fn((rubricId: string) => versionStore.get(rubricId) ?? []),
                upsertRubricVersion: vi.fn((rubricId: string, version: RubricVersion) => {
                    const next = [...(versionStore.get(rubricId) ?? []), version];
                    versionStore.set(rubricId, next);
                    return { versions: next, evictedIds: [] };
                }),
                deleteRubricVersions: vi.fn((rubricId: string) => versionStore.delete(rubricId)),
            }),
        }
    )
);

// AppContext's DB-reconnect/OTP effects always dynamically import this module — mocked so
// tests don't pull in real @supabase/supabase-js and leave dangling imports past teardown.
vi.mock('../services/database', (importOriginal) =>
    suiteMocks.pick(
        importOriginal,
        () => ({
            storageSync: {
                isConnected: vi.fn(() => false),
                getCurrentUserId: () => null,
                adapter: { getClient: () => null },
                onNetworkReconnect: () => () => {},
                onAuthChange: () => () => {},
                configure: () => Promise.resolve(false),
                setToastFn: () => {},
                hydrate: () => Promise.resolve({ data: null, error: null }),
                didWipeLocalData: () => false,
                pushOne: vi.fn(),
                pushMany: vi.fn(),
            },
        }),
        {
            1: () => ({
                storageSync: {
                    isConnected: () => false,
                    getCurrentUserId: () => null,
                    adapter: { getClient: () => null },
                    onNetworkReconnect: () => () => {},
                    onAuthChange: () => () => {},
                    configure: () => Promise.resolve(false),
                    setToastFn: () => {},
                    hydrate: () => Promise.resolve({ data: null, error: null }),
                    didWipeLocalData: () => false,
                },
            }),
        }
    )
);

const lazyDb = vi.hoisted(() => ({ userId: null as string | null, loaded: false }));
vi.mock('../services/database/lazyDb', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../services/database/lazyDb')>();
    return {
        ...actual,
        getDb: () =>
            lazyDb.loaded
                ? ({ storageSync: { getCurrentUserId: () => lazyDb.userId, isConnected: () => false } } as never)
                : actual.getDb(),
    };
});

vi.mock('@azure/msal-react', (importOriginal) =>
    suiteMocks.pick(importOriginal, (importOriginal) => importOriginal(), {
        1: () => ({
            useMsal: vi.fn(() => ({ instance: {}, accounts: [] })),
            useIsAuthenticated: vi.fn(() => false),
        }),
    })
);

vi.mock('../services/msalConfig', (importOriginal) =>
    suiteMocks.pick(importOriginal, (importOriginal) => importOriginal(), {
        1: () => ({
            msalInstance: { getActiveAccount: vi.fn() },
            loginRequest: {},
        }),
    })
);

beforeEach(() => {
    suiteMocks.active = 0;
});

describe('AppContext', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    const wrapper = ({ children }: { children: ReactNode }) => <AppProvider>{children}</AppProvider>;

    it('should initialize with default loaded state', () => {
        const { result } = renderHook(() => ({ ...useRoster(), ...useAuthoring(), ...useSettings() }), { wrapper });
        expect(result.current.rubrics).toEqual([]);
        expect(result.current.students).toEqual([]);
        expect(result.current.classes).toEqual([]);
        expect(result.current.gradeScales).toHaveLength(1);
        expect(result.current.settings.theme).toBe('light');
    });

    it('should add a rubric', () => {
        const { result } = renderHook(() => ({ ...useAuthoring(), ...useSettings() }), { wrapper });

        const newRubric: Omit<Rubric, 'id' | 'createdAt' | 'updatedAt'> = {
            name: 'Test Rubric',
            subject: 'Math',
            description: 'Desc',
            criteria: [],
            gradeScaleId: 'default-scale',
            format: result.current.settings.defaultFormat,
            attachmentIds: [],
            totalMaxPoints: 100,
            scoringMode: 'weighted-percentage',
        };

        act(() => {
            const added = result.current.addRubric(newRubric);
            expect(added.id).toBeDefined();
            expect(added.createdAt).toBeDefined();
        });

        expect(result.current.rubrics).toHaveLength(1);
        expect(result.current.rubrics[0].name).toBe('Test Rubric');
        expect(storage.saveRubrics).toHaveBeenCalledWith(result.current.rubrics);
    });

    it('should update a rubric', () => {
        const { result } = renderHook(() => ({ ...useAuthoring(), ...useSettings() }), { wrapper });

        act(() => {
            result.current.addRubric({
                name: 'Old Name',
                subject: '',
                description: '',
                criteria: [],
                gradeScaleId: 'default-scale',
                format: result.current.settings.defaultFormat,
                attachmentIds: [],
                totalMaxPoints: 100,
                scoringMode: 'weighted-percentage',
            });
        });

        const addedRubric = result.current.rubrics[0];

        act(() => {
            result.current.updateRubric({ ...addedRubric, name: 'New Name' });
        });

        expect(result.current.rubrics[0].name).toBe('New Name');
        // UpdatedAt should be newer
        expect(new Date(result.current.rubrics[0].updatedAt).getTime()).toBeGreaterThanOrEqual(
            new Date(addedRubric.createdAt).getTime()
        );
        expect(storage.saveRubrics).toHaveBeenCalled();
    });

    it('should delete a rubric', () => {
        const { result } = renderHook(() => ({ ...useAuthoring(), ...useSettings() }), { wrapper });
        let addedId = '';

        act(() => {
            const added = result.current.addRubric({
                name: 'Delete Me',
                subject: '',
                description: '',
                criteria: [],
                gradeScaleId: 'default-scale',
                format: result.current.settings.defaultFormat,
                attachmentIds: [],
                totalMaxPoints: 100,
                scoringMode: 'weighted-percentage',
            });
            addedId = added.id;
        });

        expect(result.current.rubrics).toHaveLength(1);

        act(() => {
            result.current.deleteRubric(addedId);
        });

        expect(result.current.rubrics).toHaveLength(0);
        expect(storage.saveRubrics).toHaveBeenCalled();
    });

    it('should save and update student rubrics', () => {
        const { result } = renderHook(() => useRoster(), { wrapper });
        const sr = { id: 'sr1', rubricId: 'r1', studentId: 's1', entries: [], overallComment: '', isPeerReview: false };

        act(() => {
            result.current.saveStudentRubric(sr);
        });
        expect(result.current.studentRubrics).toHaveLength(1);

        act(() => {
            result.current.saveStudentRubric({ ...sr, overallComment: 'Updated' });
        });
        expect(result.current.studentRubrics[0].overallComment).toBe('Updated');
        expect(storage.saveStudentRubrics).toHaveBeenCalled();
    });

    it('should create a student rubric with default entries', () => {
        const { result } = renderHook(() => ({ ...useRoster(), ...useAuthoring(), ...useSettings() }), { wrapper });
        act(() => {
            result.current.addRubric({
                name: 'R1',
                subject: '',
                description: '',
                criteria: [{ id: 'c1', title: 'C1', description: '', weight: 100, levels: [] }],
                gradeScaleId: 'default-scale',
                format: result.current.settings.defaultFormat,
                attachmentIds: [],
                totalMaxPoints: 100,
                scoringMode: 'total-points',
            });
        });

        act(() => {
            result.current.createStudentRubric(result.current.rubrics[0].id, 's1');
        });

        expect(result.current.studentRubrics).toHaveLength(1);
        expect(result.current.studentRubrics[0].entries).toHaveLength(1);
    });

    it('should create group student rubrics sharing one groupId, and propagate scores on save', () => {
        const { result } = renderHook(() => ({ ...useRoster(), ...useAuthoring(), ...useSettings() }), { wrapper });
        act(() => {
            result.current.addRubric({
                name: 'Group Project',
                subject: '',
                description: '',
                criteria: [{ id: 'c1', title: 'C1', description: '', weight: 100, levels: [] }],
                gradeScaleId: 'default-scale',
                format: result.current.settings.defaultFormat,
                attachmentIds: [],
                totalMaxPoints: 100,
                scoringMode: 'total-points',
            });
        });
        const rubricId = result.current.rubrics[0].id;

        let group: ReturnType<typeof result.current.createGroupStudentRubrics> = [];
        act(() => {
            group = result.current.createGroupStudentRubrics(rubricId, ['s1', 's2', 's3']);
        });

        expect(group).toHaveLength(3);
        expect(new Set(group.map((sr) => sr.groupId)).size).toBe(1);
        expect(result.current.studentRubrics).toHaveLength(3);

        // Grade only the first member; the other two should pick up the same scores/comment.
        act(() => {
            result.current.saveStudentRubric({
                ...group[0],
                entries: [{ criterionId: 'c1', levelId: 'l1', comment: 'nice', checkedSubItems: [] }],
                overallComment: 'Great teamwork',
            });
        });

        for (const sr of result.current.studentRubrics) {
            expect(sr.overallComment).toBe('Great teamwork');
            expect(sr.entries[0].levelId).toBe('l1');
        }
        // Each member keeps its own id/studentId — duplication, not a shared record.
        expect(new Set(result.current.studentRubrics.map((sr) => sr.studentId))).toEqual(new Set(['s1', 's2', 's3']));
    });

    it('should keep each student’s existing grade when they are added to a group', () => {
        const { result } = renderHook(() => ({ ...useRoster(), ...useAuthoring(), ...useSettings() }), { wrapper });
        act(() => {
            result.current.addRubric({
                name: 'Group Project',
                subject: '',
                description: '',
                criteria: [{ id: 'c1', title: 'C1', description: '', weight: 100, levels: [] }],
                gradeScaleId: 'default-scale',
                format: result.current.settings.defaultFormat,
                attachmentIds: [],
                totalMaxPoints: 100,
                scoringMode: 'total-points',
            });
        });
        const rubricId = result.current.rubrics[0].id;

        let alice: ReturnType<typeof result.current.createStudentRubric> | undefined;
        act(() => {
            alice = result.current.createStudentRubric(rubricId, 's1');
        });
        act(() => {
            result.current.saveStudentRubric({
                ...alice!,
                entries: [{ criterionId: 'c1', levelId: 'l4', comment: 'Top marks', checkedSubItems: [] }],
                overallComment: 'Excellent',
                gradedAt: '2026-01-01T10:00:00.000Z',
            });
        });

        act(() => {
            result.current.createGroupStudentRubrics(rubricId, ['s1', 's2']);
        });

        const groupedAlice = result.current.studentRubrics.find((sr) => sr.studentId === 's1')!;
        expect(groupedAlice.entries[0].levelId).toBe('l4');
        expect(groupedAlice.entries[0].comment).toBe('Top marks');
        expect(groupedAlice.overallComment).toBe('Excellent');
        expect(groupedAlice.gradedAt).toBe('2026-01-01T10:00:00.000Z');
        expect(groupedAlice.groupId).toBeTruthy();
        // Grouping keeps Alice's grade rather than fanning it onto the new blank member.
        const bob = result.current.studentRubrics.find((sr) => sr.studentId === 's2')!;
        expect(bob.entries[0].levelId).toBeNull();
    });

    it('should ungroup members left out when a group is rebuilt', () => {
        const { result } = renderHook(() => ({ ...useRoster(), ...useAuthoring() }), { wrapper });
        act(() => {
            result.current.addRubric({
                name: 'Group Project',
                subject: '',
                description: '',
                criteria: [{ id: 'c1', title: 'C1', description: '', weight: 100, levels: [] }],
                gradeScaleId: 'default-scale',
                format: { showLevelDescriptions: true } as never,
                attachmentIds: [],
                totalMaxPoints: 100,
                scoringMode: 'total-points',
            });
        });
        const rubricId = result.current.rubrics[0].id;

        act(() => {
            result.current.createGroupStudentRubrics(rubricId, ['s1', 's2', 's3']);
        });
        let rebuilt: ReturnType<typeof result.current.createGroupStudentRubrics> = [];
        act(() => {
            rebuilt = result.current.createGroupStudentRubrics(rubricId, ['s1', 's2']);
        });

        const s3 = result.current.studentRubrics.find((sr) => sr.studentId === 's3')!;
        expect(s3.groupId).toBeUndefined();
        expect(rebuilt).toHaveLength(2);
        expect(new Set(rebuilt.map((sr) => sr.groupId)).size).toBe(1);
    });

    it('should store a group name and carry it through a membership edit', () => {
        const { result } = renderHook(() => ({ ...useRoster(), ...useAuthoring(), ...useSettings() }), { wrapper });
        act(() => {
            result.current.addRubric({
                name: 'Group Project',
                subject: '',
                description: '',
                criteria: [{ id: 'c1', title: 'C1', description: '', weight: 100, levels: [] }],
                gradeScaleId: 'default-scale',
                format: result.current.settings.defaultFormat,
                attachmentIds: [],
                totalMaxPoints: 100,
                scoringMode: 'total-points',
            });
        });
        const rubricId = result.current.rubrics[0].id;

        let created: ReturnType<typeof result.current.createGroupStudentRubrics> = [];
        act(() => {
            created = result.current.createGroupStudentRubrics(rubricId, ['s1', 's2'], 'Group 3');
        });
        expect(created.every((sr) => sr.groupName === 'Group 3')).toBe(true);
        const groupId = created[0].groupId!;

        act(() => {
            result.current.updateStudentGroup(groupId, ['s1', 's2', 's3'], 'Group 3 — Plastic');
        });
        const members = result.current.studentRubrics.filter((sr) => sr.groupId === groupId);
        expect(members.map((m) => m.studentId).sort()).toEqual(['s1', 's2', 's3']);
        expect(members.every((m) => m.groupName === 'Group 3 — Plastic')).toBe(true);

        // Dropping members keeps the group's identity and name; the leavers are fully ungrouped.
        act(() => {
            result.current.updateStudentGroup(groupId, ['s1']);
        });
        const remaining = result.current.studentRubrics.filter((sr) => sr.groupId === groupId);
        expect(remaining.map((m) => m.studentId)).toEqual(['s1']);
        expect(remaining[0].groupName).toBe('Group 3 — Plastic');
        for (const studentId of ['s2', 's3']) {
            const dropped = result.current.studentRubrics.find((sr) => sr.studentId === studentId)!;
            expect(dropped.groupId).toBeUndefined();
            expect(dropped.groupName).toBeUndefined();
        }
    });

    it('should only fan out collaborative criteria in group grading, leaving individually-scoped criteria per student', () => {
        const { result } = renderHook(() => ({ ...useRoster(), ...useAuthoring(), ...useSettings() }), { wrapper });
        act(() => {
            result.current.addRubric({
                name: 'Group Project',
                subject: '',
                description: '',
                criteria: [
                    { id: 'shared', title: 'Shared', description: '', weight: 50, levels: [] },
                    {
                        id: 'individual',
                        title: 'Individual',
                        description: '',
                        weight: 50,
                        levels: [],
                        collaborative: false,
                    },
                ],
                gradeScaleId: 'default-scale',
                format: result.current.settings.defaultFormat,
                attachmentIds: [],
                totalMaxPoints: 100,
                scoringMode: 'total-points',
            });
        });
        const rubricId = result.current.rubrics[0].id;

        let group: ReturnType<typeof result.current.createGroupStudentRubrics> = [];
        act(() => {
            group = result.current.createGroupStudentRubrics(rubricId, ['s1', 's2']);
        });

        act(() => {
            result.current.saveStudentRubric({
                ...group[0],
                entries: [
                    { criterionId: 'shared', levelId: 'l1', comment: '', checkedSubItems: [] },
                    { criterionId: 'individual', levelId: 'l1', comment: '', checkedSubItems: [] },
                ],
                overallComment: 'Great teamwork',
            });
        });

        const s1 = result.current.studentRubrics.find((sr) => sr.studentId === 's1')!;
        const s2 = result.current.studentRubrics.find((sr) => sr.studentId === 's2')!;
        expect(s2.entries.find((e) => e.criterionId === 'shared')?.levelId).toBe('l1');
        expect(s2.entries.find((e) => e.criterionId === 'individual')?.levelId).toBeNull();
        expect(s1.entries.find((e) => e.criterionId === 'individual')?.levelId).toBe('l1');
        expect(s2.overallComment).toBe('Great teamwork');
    });

    it('should still fan out overallComment/globalModifier for an all-individually-scoped rubric, while entries stay per-student', () => {
        const { result } = renderHook(() => ({ ...useRoster(), ...useAuthoring(), ...useSettings() }), { wrapper });
        act(() => {
            result.current.addRubric({
                name: 'Group Project',
                subject: '',
                description: '',
                criteria: [
                    {
                        id: 'individual',
                        title: 'Individual',
                        description: '',
                        weight: 100,
                        levels: [],
                        collaborative: false,
                    },
                ],
                gradeScaleId: 'default-scale',
                format: result.current.settings.defaultFormat,
                attachmentIds: [],
                totalMaxPoints: 100,
                scoringMode: 'total-points',
            });
        });
        const rubricId = result.current.rubrics[0].id;

        let group: ReturnType<typeof result.current.createGroupStudentRubrics> = [];
        act(() => {
            group = result.current.createGroupStudentRubrics(rubricId, ['s1', 's2']);
        });

        act(() => {
            result.current.saveStudentRubric({
                ...group[0],
                entries: [{ criterionId: 'individual', levelId: 'l1', comment: '', checkedSubItems: [] }],
                overallComment: 'Great teamwork',
                globalModifier: { type: 'points', value: 5, reason: 'Bonus' },
            });
        });

        const s2 = result.current.studentRubrics.find((sr) => sr.studentId === 's2')!;
        expect(s2.entries.find((e) => e.criterionId === 'individual')?.levelId).toBeNull();
        expect(s2.overallComment).toBe('Great teamwork');
        expect(s2.globalModifier).toEqual({ type: 'points', value: 5, reason: 'Bonus' });
    });

    it('should reuse an existing ungrouped StudentRubric instead of creating a duplicate', () => {
        const { result } = renderHook(() => ({ ...useRoster(), ...useAuthoring(), ...useSettings() }), { wrapper });
        act(() => {
            result.current.addRubric({
                name: 'Group Project',
                subject: '',
                description: '',
                criteria: [{ id: 'c1', title: 'C1', description: '', weight: 100, levels: [] }],
                gradeScaleId: 'default-scale',
                format: result.current.settings.defaultFormat,
                attachmentIds: [],
                totalMaxPoints: 100,
                scoringMode: 'total-points',
            });
        });
        const rubricId = result.current.rubrics[0].id;

        act(() => {
            result.current.createStudentRubric(rubricId, 's1');
        });
        const existingId = result.current.studentRubrics[0].id;

        let group: ReturnType<typeof result.current.createGroupStudentRubrics> = [];
        act(() => {
            group = result.current.createGroupStudentRubrics(rubricId, ['s1', 's2']);
        });

        // No duplicate record for s1 — the pre-existing StudentRubric gets the groupId instead.
        expect(result.current.studentRubrics).toHaveLength(2);
        const s1Record = group.find((sr) => sr.studentId === 's1');
        expect(s1Record?.id).toBe(existingId);
        expect(s1Record?.groupId).toBeDefined();
    });

    it('should merge classes', () => {
        const { result } = renderHook(() => useRoster(), { wrapper });
        let c1 = '',
            c2 = '';

        act(() => {
            c1 = result.current.addClass({ name: 'Class 1' }).id;
            c2 = result.current.addClass({ name: 'Class 2' }).id;
            result.current.addStudent({ name: 'S1', classId: c1 });
        });

        act(() => {
            result.current.mergeClasses(c1, c2);
        });

        expect(result.current.classes).toHaveLength(1);
        expect(result.current.students[0].classId).toBe(c2);
    });

    it('should manage favorite standards', () => {
        const { result } = renderHook(() => useAuthoring(), { wrapper });
        const std = { guid: 'std1', description: 'desc', standardSetTitle: '', jurisdictionTitle: '' };

        act(() => {
            result.current.addFavoriteStandard(std);
        });
        expect(result.current.favoriteStandards).toHaveLength(1);
        expect(result.current.isFavoriteStandard('std1')).toBe(true);

        act(() => {
            result.current.removeFavoriteStandard('std1');
        });
        expect(result.current.favoriteStandards).toHaveLength(0);
    });

    it('should manage comment bank items', () => {
        const { result } = renderHook(() => useAuthoring(), { wrapper });

        act(() => {
            result.current.addCommentBankItem('Good job', ['tag1']);
        });
        expect(result.current.commentBank).toHaveLength(1);

        const item = result.current.commentBank[0];
        act(() => {
            result.current.updateCommentBankItem({ ...item, text: 'Great job' });
        });
        expect(result.current.commentBank[0].text).toBe('Great job');

        act(() => {
            result.current.deleteCommentBankItem(item.id);
        });
        expect(result.current.commentBank).toHaveLength(0);
    });

    it('restores a deleted comment bank item unchanged, and ignores a restore of a live item', () => {
        const { result } = renderHook(() => useAuthoring(), { wrapper });

        act(() => {
            result.current.addCommentBankItem('Good job', ['tag1']);
        });
        const item = { ...result.current.commentBank[0], usageCount: 4 };
        act(() => {
            result.current.updateCommentBankItem(item);
        });
        const saved = result.current.commentBank[0];
        act(() => {
            result.current.deleteCommentBankItem(saved.id);
        });
        act(() => {
            result.current.restoreCommentBankItem(saved);
        });
        expect(result.current.commentBank).toHaveLength(1);
        expect(result.current.commentBank[0]).toMatchObject({ id: saved.id, usageCount: 4, text: 'Good job' });

        act(() => {
            result.current.restoreCommentBankItem(saved);
        });
        expect(result.current.commentBank).toHaveLength(1);
    });

    it('should track comment bank usage without requiring a full item replace', () => {
        const { result } = renderHook(() => useAuthoring(), { wrapper });

        act(() => {
            result.current.addCommentBankItem('Good job', ['tag1']);
        });
        const item = result.current.commentBank[0];
        expect(item.usageCount).toBeUndefined();

        act(() => {
            result.current.recordCommentBankUsage(item.id);
        });
        expect(result.current.commentBank[0].usageCount).toBe(1);
        expect(result.current.commentBank[0].lastUsedAt).toBeTruthy();

        act(() => {
            result.current.recordCommentBankUsage(item.id);
        });
        expect(result.current.commentBank[0].usageCount).toBe(2);
    });

    it('should mange grade scales', () => {
        const { result } = renderHook(() => useAuthoring(), { wrapper });

        act(() => {
            result.current.addGradeScale({ name: 'New Scale', type: 'points', ranges: [] });
        });
        expect(result.current.gradeScales).toHaveLength(2);

        const scale = result.current.gradeScales[1];
        act(() => {
            result.current.updateGradeScale({ ...scale, name: 'Updated Scale' });
        });
        expect(result.current.gradeScales[1].name).toBe('Updated Scale');

        act(() => {
            result.current.deleteGradeScale(scale.id);
        });
        expect(result.current.gradeScales).toHaveLength(1);
    });

    it('should manage attachments', () => {
        const { result } = renderHook(() => useRoster(), { wrapper });

        act(() => {
            result.current.addAttachment({ name: 'File 1', mimeType: 'docx', size: 100, dataUrl: 'data' });
        });
        expect(result.current.attachments).toHaveLength(1);

        const att = result.current.attachments[0];
        act(() => {
            result.current.deleteAttachment(att.id);
        });
        expect(result.current.attachments).toHaveLength(0);
    });

    it('adds an attachment whose bytes the device store cannot take with the bytes kept inline', async () => {
        // jsdom has no IndexedDB, so the blob store refuses the bytes and nothing may be lost.
        const { result } = renderHook(() => useRoster(), { wrapper });
        const dataUrl = 'data:text/plain;base64,' + btoa('essay');

        act(() => {
            result.current.addAttachment({ name: 'essay.txt', mimeType: 'text/plain', size: 5, dataUrl });
        });

        await waitFor(() => expect(result.current.attachments).toHaveLength(1));
        expect(result.current.attachments[0].dataUrl).toBe(dataUrl);
    });

    it('asks the browser to keep device data when a file is added offline', () => {
        const { result } = renderHook(() => useRoster(), { wrapper });
        const dataUrl = 'data:text/plain;base64,' + btoa('notes');
        const onLine = vi.spyOn(navigator, 'onLine', 'get');
        mockAskToKeepDeviceData.mockClear();

        onLine.mockReturnValue(false);
        act(() => {
            result.current.addAttachment({ name: 'a.txt', mimeType: 'text/plain', size: 5, dataUrl });
        });
        expect(mockAskToKeepDeviceData).toHaveBeenCalledTimes(1);

        onLine.mockRestore();
    });

    it('adds an export template whose .docx the device store cannot take with the bytes kept inline', async () => {
        const { result } = renderHook(() => useAuthoring(), { wrapper });
        const dataUrl = 'data:application/octet-stream;base64,' + btoa('docx');

        act(() => {
            result.current.addExportTemplate({ name: 'Style', dataUrl, levelHeaders: [], size: 4 });
        });

        await waitFor(() => expect(result.current.exportTemplates).toHaveLength(1));
        expect(result.current.exportTemplates[0].dataUrl).toBe(dataUrl);
    });

    it('refuses an offline file too large for localStorage when the device store cannot take it, and says so', async () => {
        // jsdom has no IndexedDB, so the blob store refuses the bytes; inline they would not survive a reload.
        const { result } = renderHook(() => useRoster(), { wrapper });
        const dataUrl = 'data:application/pdf;base64,' + 'A'.repeat(Math.ceil(((2 * 1024 * 1024 + 3) * 4) / 3));

        act(() => {
            result.current.addAttachment({ name: 'scan.pdf', mimeType: 'application/pdf', size: 3_000_000, dataUrl });
        });

        await waitFor(() => expect(storage.notifyAttachmentNotSaved).toHaveBeenCalledWith('scan.pdf'));
        expect(result.current.attachments).toHaveLength(0);
    });

    it('drops an attachment add that finishes after another account signed in', async () => {
        try {
            const { result } = renderHook(() => useRoster(), { wrapper });
            lazyDb.loaded = true;
            lazyDb.userId = 'teacher-a';
            const dataUrl = 'data:text/plain;base64,' + btoa('essay');

            act(() => {
                result.current.addAttachment({ name: 'essay.txt', mimeType: 'text/plain', size: 5, dataUrl });
            });
            lazyDb.userId = 'teacher-b';

            await act(async () => {
                await new Promise((r) => setTimeout(r, 0));
            });
            expect(result.current.attachments).toHaveLength(0);
        } finally {
            lazyDb.loaded = false;
            lazyDb.userId = null;
        }
    });

    it('deletes the stored bytes of an add whose device write succeeded after another account signed in', async () => {
        const media = await import('../services/mediaStore');
        const put = vi.spyOn(media, 'putBlob').mockImplementation(async (id, blob, mimeType) => {
            lazyDb.userId = 'teacher-b';
            return { id, blob, mimeType, createdAt: '' };
        });
        const del = vi.spyOn(media, 'deleteBlob').mockResolvedValue();
        try {
            const { result } = renderHook(() => useRoster(), { wrapper });
            lazyDb.loaded = true;
            lazyDb.userId = 'teacher-a';
            const dataUrl = 'data:text/plain;base64,' + btoa('essay');

            act(() => {
                result.current.addAttachment({ name: 'essay.txt', mimeType: 'text/plain', size: 5, dataUrl });
            });

            await waitFor(() => expect(del).toHaveBeenCalledWith(expect.stringMatching(/^att_/)));
            expect(put).toHaveBeenCalledTimes(1);
            expect(result.current.attachments).toHaveLength(0);
        } finally {
            put.mockRestore();
            del.mockRestore();
            lazyDb.loaded = false;
            lazyDb.userId = null;
        }
    });

    it('drops an export-template add, and its stored .docx, that finishes after another account signed in', async () => {
        const media = await import('../services/mediaStore');
        const put = vi.spyOn(media, 'putBlob').mockImplementation(async (id, blob, mimeType) => {
            lazyDb.userId = 'teacher-b';
            return { id, blob, mimeType, createdAt: '' };
        });
        const del = vi.spyOn(media, 'deleteBlob').mockResolvedValue();
        try {
            const { result } = renderHook(() => useAuthoring(), { wrapper });
            lazyDb.loaded = true;
            lazyDb.userId = 'teacher-a';
            const dataUrl = 'data:application/octet-stream;base64,' + btoa('docx');

            act(() => {
                result.current.addExportTemplate({ name: 'Style', dataUrl, levelHeaders: [], size: 4 });
            });

            await waitFor(() => expect(del).toHaveBeenCalledWith(expect.stringMatching(/^tpl_/)));
            expect(put).toHaveBeenCalledTimes(1);
            expect(result.current.exportTemplates).toHaveLength(0);
        } finally {
            put.mockRestore();
            del.mockRestore();
            lazyDb.loaded = false;
            lazyDb.userId = null;
        }
    });

    it('should manage export templates', () => {
        const { result } = renderHook(() => useAuthoring(), { wrapper });

        act(() => {
            result.current.addExportTemplate({ name: 'Template 1', dataUrl: 'data', levelHeaders: ['H1'], size: 100 });
        });
        expect(result.current.exportTemplates).toHaveLength(1);

        const template = result.current.exportTemplates[0];
        act(() => {
            result.current.deleteExportTemplate(template.id);
        });
        expect(result.current.exportTemplates).toHaveLength(0);
    });

    it('should manage peer reviews', () => {
        const { result } = renderHook(() => useAssessment(), { wrapper });
        const pr = {
            id: 'pr1',
            rubricId: 'r1',
            studentId: 's1',
            reviewerId: 's2',
            entries: [],
            overallComment: '',
            isPeerReview: true,
        };

        act(() => {
            result.current.savePeerReview(pr);
        });
        expect(result.current.peerReviews).toHaveLength(1);

        act(() => {
            result.current.deletePeerReview('pr1');
        });
        expect(result.current.peerReviews).toHaveLength(0);
    });

    it('should retrieve active grade scale', () => {
        const { result } = renderHook(() => useSettings(), { wrapper });

        let scale: GradeScale | undefined;
        act(() => {
            scale = result.current.getActiveGradeScale();
        });
        expect(scale?.id).toBe('default-scale');
    });

    it('should update settings', () => {
        const { result } = renderHook(() => useSettings(), { wrapper });

        act(() => {
            result.current.updateSettings({ theme: 'dark' });
        });

        expect(result.current.settings.theme).toBe('dark');
        expect(storage.saveSettings).toHaveBeenCalled();
    });

    // isOffline() = !navigator.onLine || !storageSync.isConnected() — jsdom's
    // navigator.onLine defaults to true, so these two branches are driven purely by
    // storageSync.isConnected().
    describe('storage-quota-exceeded toast gating', () => {
        function triggerQuotaExceeded() {
            const registered = vi.mocked(storage.onStorageQuotaExceeded).mock.calls[0]?.[0];
            expect(registered).toBeDefined();
            act(() => {
                registered!();
            });
        }

        it('shows the storage_full toast when the quota is exceeded while offline/disconnected', async () => {
            vi.mocked(storageSync.isConnected).mockReturnValue(false);
            renderHook(() => useSettings(), { wrapper });

            triggerQuotaExceeded();

            // Deferred so the toast never updates ToastProvider during AppProvider's render (#635).
            await waitFor(() => expect(mockShowToast).toHaveBeenCalledWith(expect.any(String), 'error'));
        });

        it('stays silent when the quota is exceeded while connected — Supabase already has the real data', async () => {
            vi.mocked(storageSync.isConnected).mockReturnValue(true);
            renderHook(() => useSettings(), { wrapper });

            triggerQuotaExceeded();
            await Promise.resolve();

            expect(mockShowToast).not.toHaveBeenCalled();
        });

        it('warns when voice recordings had to be dropped to fit while offline (#678)', () => {
            vi.mocked(storageSync.isConnected).mockReturnValue(false);
            renderHook(() => useSettings(), { wrapper });
            const registered = vi.mocked(storage.onVoiceFeedbackDropped).mock.calls[0]?.[0];
            expect(registered).toBeDefined();
            act(() => registered!(2));
            expect(mockShowToast).toHaveBeenCalledWith(expect.any(String), 'warning');
        });

        it('says when a file added offline could not be saved on the device', () => {
            renderHook(() => useSettings(), { wrapper });
            const registered = vi.mocked(storage.onAttachmentNotSaved).mock.calls[0]?.[0];
            expect(registered).toBeDefined();
            act(() => registered!('scan.pdf'));
            expect(mockShowToast).toHaveBeenCalledWith(expect.stringContaining('attachment_not_saved'), 'error');
        });

        it('stays silent about dropped recordings while connected (the cloud copy has them)', () => {
            vi.mocked(storageSync.isConnected).mockReturnValue(true);
            renderHook(() => useSettings(), { wrapper });
            act(() => vi.mocked(storage.onVoiceFeedbackDropped).mock.calls[0]?.[0]!(1));
            expect(mockShowToast).not.toHaveBeenCalled();
        });
    });

    it('only re-renders consumers of the domain whose data changed', () => {
        // Domain isolation: a dispatch that touches one collection must NOT re-render
        // consumers that only read a different domain. Each probe records every render
        // it performs; the probes are direct children of AppProvider so their re-render
        // is driven solely by the context value they subscribe to.
        const gradingRenders: number[] = [];
        const studentsRenders: number[] = [];
        const settingsRenders: string[] = [];
        let triggerGrade: (() => void) | null = null;

        function GradingProbe() {
            const { studentRubrics } = useGrading();
            gradingRenders.push(studentRubrics.length);
            return <div data-testid="grading-probe">{studentRubrics.length}</div>;
        }

        function StudentsProbe() {
            const { students } = useStudents();
            studentsRenders.push(students.length);
            return <div data-testid="students-probe">{students.length}</div>;
        }

        function SettingsProbe() {
            const { settings } = useSettings();
            settingsRenders.push(settings.language);
            return <div data-testid="settings-probe">{settings.language}</div>;
        }

        function TriggerProbe() {
            const { saveStudentRubric } = useGrading();
            triggerGrade = () =>
                saveStudentRubric({
                    id: 'sr1',
                    rubricId: 'r1',
                    studentId: 's1',
                    entries: [],
                    overallComment: '',
                    isPeerReview: false,
                });
            return null;
        }

        renderWithRouter(
            <>
                <GradingProbe />
                <StudentsProbe />
                <SettingsProbe />
                <TriggerProbe />
            </>,
            { withAppProvider: true }
        );

        // Baseline: every probe rendered once.
        expect(gradingRenders.length).toBe(1);
        expect(studentsRenders.length).toBe(1);
        expect(settingsRenders.length).toBe(1);

        act(() => {
            triggerGrade!();
        });

        // A grade save touches only the grading domain: the grading consumer re-renders,
        // but students-only and settings-only consumers do not.
        expect(gradingRenders.length).toBeGreaterThan(1);
        expect(studentsRenders.length).toBe(1);
        expect(settingsRenders.length).toBe(1);
    });

    it('roster consumers do not re-render when authoring data (rubrics) changes', () => {
        // Cross-domain action stability: createStudentRubric / createGroupStudentRubrics read
        // rubrics via currentStateRef, so their identity (and thus rosterValue) must not change
        // when the authoring rubrics collection changes.
        const rosterRenders: number[] = [];
        let triggerAddRubric: (() => void) | null = null;

        function RosterProbe() {
            const { students } = useRoster();
            rosterRenders.push(students.length);
            return <div data-testid="roster-probe">{students.length}</div>;
        }

        function TriggerProbe() {
            const { addRubric } = useAuthoring();
            triggerAddRubric = () =>
                addRubric({
                    name: 'New Rubric',
                    subject: '',
                    description: '',
                    criteria: [],
                    gradeScaleId: 'default-scale',
                    format: DEFAULT_FORMAT,
                    attachmentIds: [],
                    totalMaxPoints: 100,
                    scoringMode: 'weighted-percentage',
                });
            return null;
        }

        renderWithRouter(
            <>
                <RosterProbe />
                <TriggerProbe />
            </>,
            { withAppProvider: true }
        );

        expect(rosterRenders.length).toBe(1);

        act(() => {
            triggerAddRubric!();
        });

        expect(rosterRenders.length).toBe(1); // roster consumer did NOT re-render
    });

    it('settings consumers do not re-render when authoring data (grade scales) changes', () => {
        // getActiveGradeScale reads gradeScales via currentStateRef, so its identity (and thus
        // settingsValue) must not change when the authoring grade-scales collection changes.
        const settingsRenders: string[] = [];
        let triggerAddGradeScale: (() => void) | null = null;

        function SettingsProbe() {
            const { settings } = useSettings();
            settingsRenders.push(settings.language);
            return <div data-testid="settings-probe">{settings.language}</div>;
        }

        function TriggerProbe() {
            const { addGradeScale } = useAuthoring();
            triggerAddGradeScale = () => addGradeScale({ name: 'New Scale', type: 'points', ranges: [] });
            return null;
        }

        renderWithRouter(
            <>
                <SettingsProbe />
                <TriggerProbe />
            </>,
            { withAppProvider: true }
        );

        expect(settingsRenders.length).toBe(1);

        act(() => {
            triggerAddGradeScale!();
        });

        expect(settingsRenders.length).toBe(1); // settings consumer did NOT re-render
    });

    it('actions invoked from a layout effect see the latest rubric state', () => {
        // Regression for currentStateRef sync timing: the ref is written during render (not in an
        // effect), so the first layout-effect run below dispatches an update and the second run —
        // which fires after the re-render that dispatch produced — reads the ref's fresh snapshot
        // instead of the previous render's. An effect-based sync (layout or passive) would lag
        // behind by a commit and observe stale state.
        const entryCounts: number[] = [];
        const rubricIdRef: { current: string } = { current: '' };

        function LayoutEffectProbe() {
            const { createStudentRubric, createGroupStudentRubrics } = useRoster();
            const { addRubric } = useAuthoring();
            const runRef = useRef(0);

            useLayoutEffect(() => {
                runRef.current += 1;
                if (runRef.current === 1) {
                    const rubric = addRubric({
                        name: 'Layout Rubric',
                        subject: '',
                        description: '',
                        gradeScaleId: 'default-scale',
                        format: DEFAULT_FORMAT,
                        attachmentIds: [],
                        totalMaxPoints: 30,
                        scoringMode: 'weighted-percentage',
                        criteria: [
                            { id: 'c1', title: 'C1', description: '', weight: 34, levels: [] },
                            { id: 'c2', title: 'C2', description: '', weight: 33, levels: [] },
                            { id: 'c3', title: 'C3', description: '', weight: 33, levels: [] },
                        ],
                    });
                    rubricIdRef.current = rubric.id;
                } else if (runRef.current === 2) {
                    const single = createStudentRubric(rubricIdRef.current, 'student-1');
                    entryCounts.push(single.entries.length);
                    const group = createGroupStudentRubrics(rubricIdRef.current, ['student-1', 'student-2']);
                    entryCounts.push(group[0].entries.length);
                }
            });

            return <div data-testid="layout-rubric-probe" />;
        }

        renderWithRouter(<LayoutEffectProbe />, { withAppProvider: true });
        act(() => {}); // flush the re-render scheduled by the first layout effect

        // Each created StudentRubric must mirror the 3 criteria of the rubric added in run 1.
        expect(entryCounts).toEqual([3, 3]);
    });

    it('getActiveGradeScale invoked from a layout effect sees the latest grade-scale state', () => {
        const observedNames: string[] = [];

        function LayoutEffectScaleProbe() {
            const { getActiveGradeScale, updateSettings } = useSettings();
            const { addGradeScale } = useAuthoring();
            const runRef = useRef(0);

            useLayoutEffect(() => {
                runRef.current += 1;
                if (runRef.current === 1) {
                    const scale = addGradeScale({ name: 'Layout Scale', type: 'points', ranges: [] });
                    updateSettings({ defaultGradeScaleId: scale.id });
                } else if (runRef.current === 2) {
                    observedNames.push(getActiveGradeScale().name);
                }
            });

            return <div data-testid="layout-scale-probe" />;
        }

        renderWithRouter(<LayoutEffectScaleProbe />, { withAppProvider: true });
        act(() => {}); // flush the re-render scheduled by the first layout effect

        // The ref is written during render, so run 2 — which fires after the re-render caused by
        // run 1's dispatch — sees the scale added in run 1; with an effect-based sync it would lag
        // by a commit and still resolve the old default.
        expect(observedNames).toEqual(['Layout Scale']);
    });
});

const makeRubric = (): Omit<Rubric, 'id' | 'createdAt' | 'updatedAt'> => ({
    name: 'R1',
    subject: 'English',
    description: '',
    criteria: [{ id: 'c1', title: 'C1', description: '', weight: 100, levels: [] }],
    gradeScaleId: 'gs1',
    format: DEFAULT_FORMAT,
    attachmentIds: [],
    totalMaxPoints: 100,
    scoringMode: 'weighted-percentage',
});

describe('AppContext', () => {
    suiteMocks.active = 1;

    beforeEach(() => {
        suiteMocks.active = 1;
    });

    const wrapper = ({ children }: { children: ReactNode }) => <AppProvider>{children}</AppProvider>;

    beforeEach(() => {
        vi.clearAllMocks();
        versionStore.clear();
    });

    // ─── Students & Classes ───────────────────────────────────────────────────

    it('adds and deletes a student', () => {
        const { result } = renderHook(() => useRoster(), { wrapper });
        let id: string;
        act(() => {
            const s = result.current.addStudent({ name: 'Bob', classId: 'c1' });
            id = s.id;
        });
        expect(result.current.students[0].name).toBe('Bob');
        act(() => {
            result.current.deleteStudent(id!);
        });
        expect(result.current.students).toHaveLength(0);
    });

    it('updates a student', () => {
        const { result } = renderHook(() => useRoster(), { wrapper });
        act(() => {
            result.current.addStudent({ name: 'Bob', classId: 'c1' });
        });
        act(() => {
            result.current.updateStudent({ ...result.current.students[0], name: 'Bobby' });
        });
        expect(result.current.students[0].name).toBe('Bobby');
    });

    it('adds, updates, and deletes a class', () => {
        const { result } = renderHook(() => useRoster(), { wrapper });
        act(() => {
            result.current.addClass({ name: 'Class A' });
        });
        const cls = result.current.classes[0];
        act(() => {
            result.current.updateClass({ ...cls, name: 'Class B' });
        });
        expect(result.current.classes[0].name).toBe('Class B');
        act(() => {
            result.current.deleteClass(cls.id);
        });
        expect(result.current.classes).toHaveLength(0);
    });

    it('deleteClass with deleteStudents=true removes students in that class', () => {
        const { result } = renderHook(() => useRoster(), { wrapper });
        act(() => {
            result.current.addClass({ name: 'Class A' });
        });
        const cls = result.current.classes[0];
        act(() => {
            result.current.addStudent({ name: 'Alice', classId: cls.id });
        });
        expect(result.current.students).toHaveLength(1);
        act(() => {
            result.current.deleteClass(cls.id, true);
        });
        expect(result.current.students).toHaveLength(0);
    });

    // ─── Self Assessments ─────────────────────────────────────────────────────

    it('saves and deletes a self assessment', () => {
        const { result } = renderHook(() => useAssessment(), { wrapper });
        const sa = { id: 'sa1', rubricId: 'r1', studentId: 's1', ratings: [], submittedAt: '2024-01-01' };
        act(() => {
            result.current.saveSelfAssessment(sa);
        });
        expect(result.current.selfAssessments[0].id).toBe('sa1');
        act(() => {
            result.current.deleteSelfAssessment('sa1');
        });
        expect(result.current.selfAssessments).toHaveLength(0);
    });

    // ─── Speaking Sessions ────────────────────────────────────────────────────

    it('saves and updates a speaking session', () => {
        const { result } = renderHook(() => useAssessment(), { wrapper });
        const session = {
            id: 'ss1',
            rubricId: 'r1',
            studentId: 's1',
            criteria: [],
            overallComment: '',
            gradedAt: '2024-01-01',
        } as unknown as SpeakingSession;
        act(() => {
            result.current.saveSpeakingSession(session);
        });
        expect(result.current.speakingSessions[0].id).toBe('ss1');
        act(() => {
            result.current.saveSpeakingSession({ ...session, overallComment: 'Updated' });
        });
        expect(result.current.speakingSessions[0].overallComment).toBe('Updated');
    });

    it('deletes a speaking session', () => {
        const { result } = renderHook(() => useAssessment(), { wrapper });
        const session = {
            id: 'ss1',
            rubricId: 'r1',
            studentId: 's1',
            criteria: [],
            overallComment: '',
            gradedAt: '2024-01-01',
        } as unknown as SpeakingSession;
        act(() => {
            result.current.saveSpeakingSession(session);
        });
        act(() => {
            result.current.deleteSpeakingSession('ss1');
        });
        expect(result.current.speakingSessions).toHaveLength(0);
    });

    // ─── Rubric Versioning ────────────────────────────────────────────────────

    it('saves a rubric version', async () => {
        const { result } = renderHook(() => useAuthoring(), { wrapper });
        act(() => {
            result.current.addRubric(makeRubric());
        });
        const rubricId = result.current.rubrics[0].id;
        await act(async () => {
            await result.current.saveRubricVersion(rubricId, 'v1');
        });
        const versions = await result.current.fetchRubricVersions(rubricId);
        expect(versions).toHaveLength(1);
        expect(versions[0].label).toBe('v1');
    });

    it('restores a rubric version', async () => {
        const { result } = renderHook(() => useAuthoring(), { wrapper });
        act(() => {
            result.current.addRubric(makeRubric());
        });
        const rubricId = result.current.rubrics[0].id;
        await act(async () => {
            await result.current.saveRubricVersion(rubricId, 'v1');
        });
        act(() => {
            result.current.updateRubric({ ...result.current.rubrics[0], name: 'Modified' });
        });
        const [version] = await result.current.fetchRubricVersions(rubricId);
        act(() => {
            result.current.restoreRubricVersion(rubricId, version.snapshot);
        });
        expect(result.current.rubrics[0].name).toBe('R1');
        // Restoring snapshots the pre-restore ("Modified") state too, so that's
        // itself recoverable rather than only reachable via an intervening edit.
        const versionsAfterRestore = await result.current.fetchRubricVersions(rubricId);
        expect(versionsAfterRestore.some((v) => v.snapshot.name === 'Modified')).toBe(true);
    });

    it('saveRubricVersion does nothing for unknown rubricId', async () => {
        const { result } = renderHook(() => useAuthoring(), { wrapper });
        await act(async () => {
            await result.current.saveRubricVersion('unknown');
        });
        expect(result.current.rubrics).toHaveLength(0);
        expect(await result.current.fetchRubricVersions('unknown')).toEqual([]);
    });

    it('restoreRubricVersion does nothing for unknown rubricId', () => {
        const { result } = renderHook(() => useAuthoring(), { wrapper });
        act(() => {
            result.current.restoreRubricVersion('unknown', makeRubric() as Rubric);
        });
        expect(result.current.rubrics).toHaveLength(0);
    });

    // ─── Rubric Snapshot Sync ─────────────────────────────────────────────────

    it('syncRubricSnapshot updates student rubrics with new criteria', () => {
        const { result } = renderHook(() => ({ ...useRoster(), ...useAuthoring() }), { wrapper });
        act(() => {
            result.current.addRubric(makeRubric());
        });
        const rubric = result.current.rubrics[0];
        act(() => {
            result.current.addStudent({ name: 'Alice', classId: 'c1' });
        });
        act(() => {
            result.current.createStudentRubric(rubric.id, result.current.students[0].id);
        });

        const updatedRubric = {
            ...rubric,
            criteria: [
                ...rubric.criteria,
                { id: 'c2', title: 'New Criterion', description: '', weight: 50, levels: [] },
            ],
        };
        act(() => {
            result.current.syncRubricSnapshot(rubric.id, updatedRubric);
        });

        const sr = result.current.studentRubrics[0];
        expect(sr.rubricSnapshot?.criteria).toHaveLength(2);
        expect(sr.entries.some((e) => e.criterionId === 'c2')).toBe(true);
    });

    // ─── Soft-delete grades (Phase 15.3) ─────────────────────────────────────

    it('deleteStudentRubric soft-deletes a solo grade and restoreStudentRubric brings it back', () => {
        const { result } = renderHook(() => ({ ...useRoster(), ...useAuthoring() }), { wrapper });
        act(() => {
            result.current.addRubric(makeRubric());
        });
        const rubricId = result.current.rubrics[0].id;
        act(() => {
            result.current.addStudent({ name: 'Alice', classId: 'c1' });
        });
        act(() => {
            result.current.createStudentRubric(rubricId, result.current.students[0].id);
        });
        const srId = result.current.studentRubrics[0].id;

        act(() => {
            result.current.deleteStudentRubric(srId, 'student');
        });
        expect(result.current.studentRubrics).toHaveLength(0);
        expect(result.current.deletedStudentRubrics).toHaveLength(1);
        expect(result.current.deletedStudentRubrics[0].deletedAt).toBeDefined();

        act(() => {
            result.current.restoreStudentRubric(srId);
        });
        expect(result.current.studentRubrics).toHaveLength(1);
        expect(result.current.deletedStudentRubrics).toHaveLength(0);
    });

    it('deleteStudentRubric with scope "group" soft-deletes every sibling sharing groupId', () => {
        const { result } = renderHook(() => ({ ...useRoster(), ...useAuthoring() }), { wrapper });
        act(() => {
            result.current.addRubric(makeRubric());
        });
        const rubricId = result.current.rubrics[0].id;
        act(() => {
            result.current.addStudent({ name: 'Alice', classId: 'c1' });
            result.current.addStudent({ name: 'Bob', classId: 'c1' });
        });
        const studentIds = result.current.students.map((s) => s.id);
        act(() => {
            result.current.createGroupStudentRubrics(rubricId, studentIds);
        });
        const [srA] = result.current.studentRubrics;

        act(() => {
            result.current.deleteStudentRubric(srA.id, 'group');
        });
        expect(result.current.studentRubrics).toHaveLength(0);
        expect(result.current.deletedStudentRubrics).toHaveLength(2);
    });

    it('deleteStudentRubric with scope "student" only removes the target and detaches it from the group', () => {
        const { result } = renderHook(() => ({ ...useRoster(), ...useAuthoring() }), { wrapper });
        act(() => {
            result.current.addRubric(makeRubric());
        });
        const rubricId = result.current.rubrics[0].id;
        act(() => {
            result.current.addStudent({ name: 'Alice', classId: 'c1' });
            result.current.addStudent({ name: 'Bob', classId: 'c1' });
        });
        const studentIds = result.current.students.map((s) => s.id);
        act(() => {
            result.current.createGroupStudentRubrics(rubricId, studentIds);
        });
        const [srA, srB] = result.current.studentRubrics;

        act(() => {
            result.current.deleteStudentRubric(srA.id, 'student');
        });
        expect(result.current.studentRubrics).toHaveLength(1);
        expect(result.current.studentRubrics[0].id).toBe(srB.id);
        expect(result.current.studentRubrics[0].groupId).toBe(srB.groupId);
        expect(result.current.deletedStudentRubrics).toHaveLength(1);
        expect(result.current.deletedStudentRubrics[0].groupId).toBeUndefined();
    });

    // ─── Vocabulary Items ─────────────────────────────────────────────────────

    it('adds, updates, and deletes vocabulary items', () => {
        const { result } = renderHook(() => useAuthoring(), { wrapper });
        act(() => {
            result.current.addRubric(makeRubric());
        });
        const rubricId = result.current.rubrics[0].id;

        let itemId: string;
        act(() => {
            const item = result.current.addVocabularyItem(rubricId, { phrase: 'test', category: 'vocabulary' });
            itemId = item.id;
        });
        expect(result.current.rubrics[0].vocabularyItems).toHaveLength(1);

        act(() => {
            result.current.updateVocabularyItem(rubricId, { id: itemId!, phrase: 'updated', category: 'grammar' });
        });
        expect(result.current.rubrics[0].vocabularyItems![0].phrase).toBe('updated');

        act(() => {
            result.current.deleteVocabularyItem(rubricId, itemId!);
        });
        expect(result.current.rubrics[0].vocabularyItems).toHaveLength(0);
    });

    // ─── Analysis Results ─────────────────────────────────────────────────────

    it('saves and deletes analysis results', () => {
        const { result } = renderHook(() => useAssessment(), { wrapper });
        const ar = {
            id: 'ar1',
            studentId: 's1',
            rubricId: 'r1',
            attachmentId: 'a1',
            extractedText: 'text',
            analyzedAt: '2024-01-01',
            detectedItems: [],
            grammarErrors: [],
            grammarCheckerUsed: 'none' as const,
        };
        act(() => {
            result.current.saveAnalysisResult(ar);
        });
        expect(result.current.analysisResults[0].id).toBe('ar1');

        // Save again (update path)
        act(() => {
            result.current.saveAnalysisResult({ ...ar, extractedText: 'updated' });
        });
        expect(result.current.analysisResults).toHaveLength(1);
        expect(result.current.analysisResults[0].extractedText).toBe('updated');

        act(() => {
            result.current.deleteAnalysisResult('ar1');
        });
        expect(result.current.analysisResults).toHaveLength(0);
    });
});
