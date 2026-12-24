import { ReactNode } from 'react';
import { render, renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, type Mock } from 'vitest';
import { AppProvider, usePlatform } from './AppContext';
import { useStoreSelector } from './useStore';
import * as storage from '../store/storage';
import type { StoreData } from '../store/storage';

const mockShowToast = vi.hoisted(() => vi.fn());
const mockAskToKeepDeviceData = vi.hoisted(() => vi.fn().mockResolvedValue('persisted'));
vi.mock('../services/persistentStorage', () => ({ askToKeepDeviceData: mockAskToKeepDeviceData }));
vi.mock('../hooks/useToast', () => ({
    useToast: () => ({ showToast: mockShowToast }),
}));

const mockEmptyState = vi.hoisted(() => (): StoreData => ({
    rubrics: [],
    folders: [],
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
            showCalculatedGrade: true,
            levelOrder: 'best-first',
            headerTextAlign: 'center',
            showBorders: true,
            rowStriping: false,
            orientation: 'portrait',
        },
    },
    favoriteStandards: [],
    commentBank: [],
    exportTemplates: [],
    peerReviews: [],
    selfAssessments: [],
    speakingSessions: [],
    analysisResults: [],
    essayTemplates: [],
    messages: [],
    essayAssignments: [],
    essaySubmissions: [],
    userTemplates: [],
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
    gradingTasks: [],
    tests: [],
    studentTests: [],
}));

vi.mock('../store/storage', () => ({
    LOCAL_MODE_KEY: 'rm_local_mode',
    MIGRATION_DONE_KEY: 'rm_migration_done',
    isMigrationDone: vi.fn(() => false),
    markMigrationDone: vi.fn(),
    markMigrationPending: vi.fn(),
    isMigrationPending: vi.fn(() => false),
    skipMigrationForSession: vi.fn(),
    isMigrationSkippedForSession: vi.fn(() => false),
    loadStore: vi.fn(mockEmptyState),
    loadPendingQueue: vi.fn(() => []),
    unconfirmedWriteIds: vi.fn(() => new Set<string>()),
    retargetPendingUpsertToDelete: vi.fn(),
    loadCachedStudentRubrics: vi.fn(async () => []),
    sanitizeClassYears: vi.fn((cls) => cls),
    clearLocalData: vi.fn(() => Promise.resolve()),
    importFullBackup: vi.fn(() => true),
    storageWriteFailureCount: vi.fn(() => 0),
    setLocalMode: vi.fn(),
    isLocalMode: vi.fn(() => false),
    onStorageQuotaExceeded: vi.fn(),
    onVoiceFeedbackDropped: vi.fn(),
    onAttachmentNotSaved: vi.fn(),
    notifyAttachmentNotSaved: vi.fn(),
    exportStore: vi.fn((s) => s),
    loadRubricVersions: vi.fn(() => []),
    upsertRubricVersion: vi.fn(() => ({ versions: [], evictedIds: [] })),
    deleteRubricVersions: vi.fn(),
    stripAudioForOfflineCache: vi.fn((srs) => srs),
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
    saveSelfAssessments: vi.fn(),
    saveSpeakingSessions: vi.fn(),
    saveAnalysisResults: vi.fn(),
    saveEssayAssignments: vi.fn(),
    saveEssaySubmissions: vi.fn(),
    saveEssayTemplates: vi.fn(),
    saveGradingTasks: vi.fn(),
    saveMessages: vi.fn(),
    saveNewsFlashes: vi.fn(),
    saveNewsFlashReads: vi.fn(),
    saveNotificationDismissals: vi.fn(),
    saveQuestionBank: vi.fn(),
    saveDocumentComments: vi.fn(),
    saveDocumentMarks: vi.fn(),
    saveUserTemplates: vi.fn(),
    saveFlashcardDecks: vi.fn(),
    saveFlashcardAssignments: vi.fn(),
    saveFlashcardReviews: vi.fn(),
    saveStandardMasteryTargets: vi.fn(),
    saveTests: vi.fn(),
    saveStudentTests: vi.fn(),
}));

// A fake Supabase-ish client shaped so AuditLogger's fire-and-forget insert never throws.
const fakeClient = vi.hoisted(() => ({
    from: vi.fn(() => ({
        insert: vi.fn(() => ({
            then: vi.fn(() => Promise.resolve({ error: null })),
        })),
    })),
}));

vi.mock('../services/database', () => ({
    storageSync: {
        isConnected: vi.fn(() => false),
        getCurrentUserId: vi.fn(() => null),
        adapter: { getClient: vi.fn(() => null) },
        onNetworkReconnect: () => () => {},
        onRealtimeChange: () => () => {},
        onAuthChange: () => () => {},
        configure: vi.fn(() => Promise.resolve(true)),
        setToastFn: vi.fn(),
        hydrate: vi.fn(() => Promise.resolve({ data: null, error: null })),
        hydratePartial: vi.fn(() => Promise.resolve({ data: null, fullFallback: false })),
        hasSession: () => false,
        initAuth: vi.fn(() => Promise.resolve()),
        didWipeLocalData: vi.fn(() => false),
        disconnect: vi.fn(),
        pushAll: vi.fn(() => Promise.resolve({ success: true })),
        pushOne: vi.fn(() => Promise.resolve()),
        pushMany: vi.fn(() => Promise.resolve()),
        fetchAllProfiles: vi.fn(() => Promise.resolve([])),
        updateUserRole: vi.fn(() => Promise.resolve({ success: true })),
        updateMyProfile: vi.fn(() => Promise.resolve({ success: true })),
        signInWithGoogle: vi.fn(() => Promise.resolve({})),
        signInWithMicrosoftPersonal: vi.fn(() => Promise.resolve({})),
        signInWithAzureAD: vi.fn(() => Promise.resolve({})),
        signOut: vi.fn(() => Promise.resolve()),
        deviceOnlyRecordingIds: vi.fn(() => Promise.resolve([] as string[])),
        fetchSchools: vi.fn(() => Promise.resolve([])),
        createSchool: vi.fn(() => Promise.resolve({ id: 'sch1' })),
        joinSchool: vi.fn(() => Promise.resolve()),
        updateSchool: vi.fn(() => Promise.resolve()),
        deleteSchool: vi.fn(() => Promise.resolve()),
        fetchSchoolMembers: vi.fn(() => Promise.resolve([])),
        removeSchoolMember: vi.fn(() => Promise.resolve()),
    },
}));

vi.mock('../services/database/supabaseConfig', () => ({
    loadSupabaseConfig: vi.fn(() => null),
    saveSupabaseConfig: vi.fn(),
    clearSupabaseConfig: vi.fn(),
}));

describe('platform actions', () => {
    const wrapper = ({ children }: { children: ReactNode }) => <AppProvider>{children}</AppProvider>;

    beforeEach(async () => {
        vi.clearAllMocks();
        mockShowToast.mockClear();
        const { storageSync } = (await import('../services/database')) as unknown as {
            storageSync: Record<string, Mock> & { adapter: { getClient: Mock } };
        };
        vi.mocked(storageSync.configure).mockResolvedValue(true);
        vi.mocked(storageSync.hydrate).mockResolvedValue({ data: null, error: null });
        vi.mocked(storageSync.pushAll).mockResolvedValue({ success: true });
        vi.mocked(storageSync.updateUserRole).mockResolvedValue({ success: true });
        vi.mocked(storageSync.adapter.getClient).mockReturnValue(null);
        vi.mocked(storageSync.getCurrentUserId).mockReturnValue(null);
        vi.mocked(storage.importFullBackup).mockReturnValue(true);
        vi.mocked(storage.loadPendingQueue).mockReturnValue([]);
        vi.mocked(storageSync.isConnected).mockReturnValue(false);
        vi.mocked(storage.isLocalMode).mockReturnValue(false);
    });

    it('connectDatabase configures, hydrates, and merges fresh data into state', async () => {
        const { storageSync } = (await import('../services/database')) as unknown as {
            storageSync: Record<string, Mock> & { adapter: { getClient: Mock } };
        };

        const fresh = { ...mockEmptyState(), students: [{ id: 's1', name: 'Remote', classId: 'c1' }] };
        vi.mocked(storageSync.hydrate).mockResolvedValue({ data: fresh, error: null });

        let platform: ReturnType<typeof usePlatform> | null = null;
        function Probe() {
            platform = usePlatform();
            const students = useStoreSelector((s) => s.students);
            return <div data-testid="students">{students.length}</div>;
        }
        const { getByTestId } = render(
            <AppProvider>
                <Probe />
            </AppProvider>
        );
        expect(getByTestId('students').textContent).toBe('0');

        let ok = false;
        await act(async () => {
            ok = await platform!.connectDatabase({
                supabaseUrl: 'https://example.supabase.co',
                supabaseAnonKey: 'key',
            });
        });
        expect(ok).toBe(true);
        expect(storageSync.configure).toHaveBeenCalled();

        // The hydrated students made it into the same store.
        expect(getByTestId('students').textContent).toBe('1');
    });

    it('warns when flushing the connect hydrate to localStorage fails', async () => {
        const { storageSync } = (await import('../services/database')) as unknown as {
            storageSync: Record<string, Mock> & { adapter: { getClient: Mock } };
        };

        const fresh = { ...mockEmptyState(), students: [{ id: 's1', name: 'Remote', classId: 'c1' }] };
        vi.mocked(storageSync.hydrate).mockResolvedValue({ data: fresh, error: null });
        vi.mocked(storage.saveStudents).mockImplementation(() => {
            throw new Error('quota exceeded');
        });

        let platform: ReturnType<typeof usePlatform> | null = null;
        function Probe() {
            platform = usePlatform();
            return null;
        }
        render(
            <AppProvider>
                <Probe />
            </AppProvider>
        );

        await act(async () => {
            await platform!.connectDatabase({
                supabaseUrl: 'https://example.supabase.co',
                supabaseAnonKey: 'key',
            });
        });
        expect(mockShowToast).toHaveBeenCalledWith(expect.any(String), 'error');
    });

    it('connectDatabase returns false when configure fails', async () => {
        const { result } = renderHook(() => usePlatform(), { wrapper });
        const { storageSync } = (await import('../services/database')) as unknown as {
            storageSync: Record<string, Mock> & { adapter: { getClient: Mock } };
        };
        vi.mocked(storageSync.configure).mockResolvedValue(false);

        let ok = true;
        await act(async () => {
            ok = await result.current.connectDatabase({
                supabaseUrl: 'https://example.supabase.co',
                supabaseAnonKey: 'key',
            });
        });
        expect(ok).toBe(false);
    });

    it('connectDatabase warns when the fresh hydrate reports an error', async () => {
        const { result } = renderHook(() => usePlatform(), { wrapper });
        const { storageSync } = (await import('../services/database')) as unknown as {
            storageSync: Record<string, Mock> & { adapter: { getClient: Mock } };
        };
        vi.mocked(storageSync.hydrate).mockResolvedValue({ data: null, error: 'boom' });

        await act(async () => {
            await result.current.connectDatabase({
                supabaseUrl: 'https://example.supabase.co',
                supabaseAnonKey: 'key',
            });
        });
        expect(mockShowToast).toHaveBeenCalledWith(expect.any(String), 'warning');
    });

    it('connectDatabase seeds the audit logger when a client and user are present', async () => {
        const { result } = renderHook(() => usePlatform(), { wrapper });
        const { storageSync } = (await import('../services/database')) as unknown as {
            storageSync: Record<string, Mock> & { adapter: { getClient: Mock } };
        };
        vi.mocked(storageSync.adapter.getClient).mockReturnValue(fakeClient as never);
        vi.mocked(storageSync.getCurrentUserId).mockReturnValue('u1');

        await act(async () => {
            await result.current.connectDatabase({
                supabaseUrl: 'https://example.supabase.co',
                supabaseAnonKey: 'key',
            });
        });
        expect(storageSync.adapter.getClient).toHaveBeenCalled();
    });

    it('disconnectDatabase clears the audit logger and disconnects', async () => {
        const { result } = renderHook(() => usePlatform(), { wrapper });
        const { storageSync } = (await import('../services/database')) as unknown as {
            storageSync: Record<string, Mock> & { adapter: { getClient: Mock } };
        };
        // Let the reconnect effect resolve loadDb() so getDb() is populated.
        await act(async () => {});

        act(() => {
            result.current.disconnectDatabase();
        });
        expect(storageSync.disconnect).toHaveBeenCalled();
    });

    it('pushAllToDatabase and pullFromDatabase round-trip through the adapter', async () => {
        const { storageSync } = (await import('../services/database')) as unknown as {
            storageSync: Record<string, Mock> & { adapter: { getClient: Mock } };
        };

        let platform: ReturnType<typeof usePlatform> | null = null;
        function Probe() {
            platform = usePlatform();
            const rubrics = useStoreSelector((s) => s.rubrics);
            return <div data-testid="rubrics">{rubrics.length}</div>;
        }
        render(
            <AppProvider>
                <Probe />
            </AppProvider>
        );

        let pushResult: { success: boolean } | undefined;
        await act(async () => {
            pushResult = await platform!.pushAllToDatabase();
        });
        expect(storageSync.pushAll).toHaveBeenCalled();
        expect(pushResult?.success).toBe(true);

        const fresh = { ...mockEmptyState(), rubrics: [{ id: 'r1', name: 'R', criteria: [] }] };
        vi.mocked(storageSync.hydrate).mockResolvedValue({ data: fresh, error: null });
        await act(async () => {
            await platform!.pullFromDatabase();
        });
        expect(storageSync.hydrate).toHaveBeenCalled();
        // pullFromDatabase applies the merged snapshot into the same store.
        await act(async () => {});
    });

    it('pullFromDatabase warns when the hydrate reports an error and skips an empty hydrate', async () => {
        const { storageSync } = (await import('../services/database')) as unknown as {
            storageSync: Record<string, Mock> & { adapter: { getClient: Mock } };
        };

        let platform: ReturnType<typeof usePlatform> | null = null;
        function Probe() {
            platform = usePlatform();
            return null;
        }
        render(
            <AppProvider>
                <Probe />
            </AppProvider>
        );
        await act(async () => {});

        // Hydrate error → warning toast, no merge.
        vi.mocked(storageSync.hydrate).mockResolvedValue({ data: null, error: 'boom' });
        await act(async () => {
            await platform!.pullFromDatabase();
        });
        expect(mockShowToast).toHaveBeenCalledWith(expect.any(String), 'warning');

        // Fresh-but-null hydrate → no-op.
        vi.mocked(storageSync.hydrate).mockResolvedValue({ data: null, error: null });
        await act(async () => {
            await platform!.pullFromDatabase();
        });
    });

    it('connectDatabase hydrates against the wiped store when didWipeLocalData is true', async () => {
        const { storageSync } = (await import('../services/database')) as unknown as {
            storageSync: Record<string, Mock> & { adapter: { getClient: Mock } };
        };
        vi.mocked(storageSync.didWipeLocalData).mockReturnValue(true);
        const fresh = { ...mockEmptyState(), students: [{ id: 's1', name: 'Remote', classId: 'c1' }] };
        vi.mocked(storageSync.hydrate).mockResolvedValue({ data: fresh, error: null });
        // The loadStore() branch of the didWipe ternary is exercised.
        vi.mocked(storage.loadStore).mockReturnValueOnce(mockEmptyState());

        let platform: ReturnType<typeof usePlatform> | null = null;
        function Probe() {
            platform = usePlatform();
            return null;
        }
        render(
            <AppProvider>
                <Probe />
            </AppProvider>
        );

        await act(async () => {
            await platform!.connectDatabase({
                supabaseUrl: 'https://example.supabase.co',
                supabaseAnonKey: 'key',
            });
        });
        expect(storage.loadStore).toHaveBeenCalled();
        vi.mocked(storageSync.didWipeLocalData).mockReturnValue(false);
    });

    it('signOutFromDatabase keeps the landing hidden in local mode', async () => {
        const { storageSync } = (await import('../services/database')) as unknown as {
            storageSync: Record<string, Mock> & { adapter: { getClient: Mock } };
        };
        // Local mode at startup hides the landing; a sign-out must NOT flip it back.
        localStorage.setItem('rm_local_mode', 'true');
        vi.mocked(storage.isLocalMode).mockReturnValue(true);

        let platform: ReturnType<typeof usePlatform> | null = null;
        function Probe() {
            platform = usePlatform();
            return null;
        }
        render(
            <AppProvider>
                <Probe />
            </AppProvider>
        );

        await act(async () => {
            await platform!.signOutFromDatabase();
        });
        expect(storageSync.signOut).toHaveBeenCalled();
        expect(platform!.showLanding).toBe(false);
        // Local mode is the only copy of the data — sign-out must never wipe it (#623).
        expect(storage.clearLocalData).not.toHaveBeenCalled();
        vi.mocked(storage.isLocalMode).mockReturnValue(false);
        localStorage.removeItem('rm_local_mode');
    });

    it('manages users and profiles', async () => {
        const { storageSync } = (await import('../services/database')) as unknown as {
            storageSync: Record<string, Mock> & { adapter: { getClient: Mock } };
        };

        let platform: ReturnType<typeof usePlatform> | null = null;
        function Probe() {
            platform = usePlatform();
            const role = useStoreSelector((s) => s.settings.userRole);
            return <div data-testid="role">{role ?? 'none'}</div>;
        }
        const { getByTestId } = render(
            <AppProvider>
                <Probe />
            </AppProvider>
        );

        await act(async () => {
            await platform!.fetchAllUsers();
        });
        expect(storageSync.fetchAllProfiles).toHaveBeenCalled();

        await act(async () => {
            await platform!.updateMyProfile({ displayName: 'New' });
        });
        expect(storageSync.updateMyProfile).toHaveBeenCalledWith({ displayName: 'New' });

        // Role change for another user: no local dispatch.
        vi.mocked(storageSync.getCurrentUserId).mockReturnValue('u1');
        await act(async () => {
            await platform!.updateUserRole('u2', 'teacher');
        });
        expect(storageSync.updateUserRole).toHaveBeenCalledWith('u2', 'teacher');
        expect(getByTestId('role').textContent).toBe('none');

        // Role change for self: settings update is dispatched.
        await act(async () => {
            await platform!.updateUserRole('u1', 'teacher');
        });
        expect(getByTestId('role').textContent).toBe('teacher');

        // Failed role change: no dispatch.
        vi.mocked(storageSync.updateUserRole).mockResolvedValue({ success: false, error: 'nope' });
        await act(async () => {
            await platform!.updateUserRole('u1', 'student');
        });
        expect(getByTestId('role').textContent).toBe('teacher');
    });

    it('enterLocalMode flags local mode and hides the landing page', () => {
        const { result } = renderHook(() => usePlatform(), { wrapper });

        act(() => {
            result.current.enterLocalMode();
        });
        expect(storage.setLocalMode).toHaveBeenCalled();
        expect(mockAskToKeepDeviceData).toHaveBeenCalled();
        expect(result.current.showLanding).toBe(false);
    });

    it('connectForOAuth saves the config and initializes auth', async () => {
        const { result } = renderHook(() => usePlatform(), { wrapper });
        const { storageSync } = (await import('../services/database')) as unknown as {
            storageSync: Record<string, Mock> & { adapter: { getClient: Mock } };
        };

        await act(async () => {
            await result.current.connectForOAuth({
                supabaseUrl: 'https://example.supabase.co',
                supabaseAnonKey: 'key',
            });
        });
        expect(storageSync.initAuth).toHaveBeenCalled();
    });

    it('dismissMigrationPrompt(false) skips for this session only, without uploading (#636)', async () => {
        const { result } = renderHook(() => usePlatform(), { wrapper });
        const { storageSync } = (await import('../services/database')) as unknown as {
            storageSync: Record<string, Mock> & { adapter: { getClient: Mock } };
        };

        await act(async () => {
            await result.current.dismissMigrationPrompt(false);
        });
        expect(storageSync.pushAll).not.toHaveBeenCalled();
        expect(storage.skipMigrationForSession).toHaveBeenCalled();
        expect(storage.markMigrationDone).not.toHaveBeenCalled();
    });

    it('dismissMigrationPrompt(true) marks the migration done only after a successful upload (#636)', async () => {
        const { result } = renderHook(() => usePlatform(), { wrapper });
        const { storageSync } = (await import('../services/database')) as unknown as {
            storageSync: Record<string, Mock> & { adapter: { getClient: Mock } };
        };

        let outcome: { success: boolean; error?: string } | undefined;
        await act(async () => {
            outcome = await result.current.dismissMigrationPrompt(true);
        });
        expect(storageSync.pushAll).toHaveBeenCalled();
        expect(outcome).toEqual({ success: true });
        expect(storage.markMigrationDone).toHaveBeenCalled();
        expect(mockShowToast).toHaveBeenCalledWith(expect.any(String), 'success');
    });

    it('dismissMigrationPrompt(true) returns the failure and keeps the migration pending (#636)', async () => {
        const { result } = renderHook(() => usePlatform(), { wrapper });
        const { storageSync } = (await import('../services/database')) as unknown as {
            storageSync: Record<string, Mock> & { adapter: { getClient: Mock } };
        };
        vi.mocked(storageSync.pushAll).mockResolvedValueOnce({ success: false, error: 'RLS violation' });

        let outcome: { success: boolean; error?: string } | undefined;
        await act(async () => {
            outcome = await result.current.dismissMigrationPrompt(true);
        });
        expect(outcome).toEqual({ success: false, error: 'RLS violation' });
        expect(storage.markMigrationDone).not.toHaveBeenCalled();

        vi.mocked(storageSync.pushAll).mockRejectedValueOnce(new Error('network down'));
        await act(async () => {
            outcome = await result.current.dismissMigrationPrompt(true);
        });
        expect(outcome).toEqual({ success: false, error: 'network down' });
        expect(storage.markMigrationDone).not.toHaveBeenCalled();
    });

    it('delegates OAuth sign-ins to the adapter', async () => {
        const { result } = renderHook(() => usePlatform(), { wrapper });
        const { storageSync } = (await import('../services/database')) as unknown as {
            storageSync: Record<string, Mock> & { adapter: { getClient: Mock } };
        };

        await act(async () => {
            await result.current.signInWithGoogle();
        });
        expect(storageSync.signInWithGoogle).toHaveBeenCalled();
        await act(async () => {
            await result.current.signInWithMicrosoftPersonal();
        });
        expect(storageSync.signInWithMicrosoftPersonal).toHaveBeenCalled();
        await act(async () => {
            await result.current.signInWithAzureAD();
        });
        expect(storageSync.signInWithAzureAD).toHaveBeenCalled();
    });

    it('signOutFromDatabase wipes local data when the pending queue is empty and shows the landing page', async () => {
        const { result } = renderHook(() => usePlatform(), { wrapper });
        const { storageSync } = (await import('../services/database')) as unknown as {
            storageSync: Record<string, Mock> & { adapter: { getClient: Mock } };
        };
        vi.mocked(storageSync.isConnected).mockReturnValue(true);

        await act(async () => {
            await result.current.signOutFromDatabase();
        });
        expect(storageSync.signOut).toHaveBeenCalled();
        expect(storage.clearLocalData).toHaveBeenCalled();
        expect(result.current.showLanding).toBe(true);
    });

    it('signOutFromDatabase keeps local data while a recording exists only on this device', async () => {
        const { result } = renderHook(() => usePlatform(), { wrapper });
        const { storageSync } = (await import('../services/database')) as unknown as {
            storageSync: Record<string, Mock> & { adapter: { getClient: Mock } };
        };
        vi.mocked(storageSync.isConnected).mockReturnValue(true);
        vi.mocked(storageSync.deviceOnlyRecordingIds).mockResolvedValueOnce(['rec-not-uploaded']);

        await act(async () => {
            await result.current.signOutFromDatabase();
        });
        expect(storageSync.signOut).toHaveBeenCalled();
        expect(storage.clearLocalData).not.toHaveBeenCalled();
        expect(mockShowToast).toHaveBeenCalledWith('toast.signout_pending_writes', 'warning');
    });

    it('signOutFromDatabase keeps local data when the recordings on this device could not be listed', async () => {
        const { result } = renderHook(() => usePlatform(), { wrapper });
        const { storageSync } = (await import('../services/database')) as unknown as {
            storageSync: Record<string, Mock> & { adapter: { getClient: Mock } };
        };
        vi.mocked(storageSync.isConnected).mockReturnValue(true);
        vi.mocked(storageSync.deviceOnlyRecordingIds).mockRejectedValueOnce(new Error('idb broken'));

        await act(async () => {
            await result.current.signOutFromDatabase();
        });
        expect(storageSync.signOut).toHaveBeenCalled();
        expect(storage.clearLocalData).not.toHaveBeenCalled();
        expect(mockShowToast).toHaveBeenCalledWith('toast.signout_pending_writes', 'warning');
    });

    it('signOutFromDatabase does not finish before the device copy of the account is wiped', async () => {
        const { result } = renderHook(() => usePlatform(), { wrapper });
        const { storageSync } = (await import('../services/database')) as unknown as {
            storageSync: Record<string, Mock> & { adapter: { getClient: Mock } };
        };
        vi.mocked(storageSync.isConnected).mockReturnValue(true);
        let finishWipe!: () => void;
        vi.mocked(storage.clearLocalData).mockReturnValueOnce(new Promise<void>((r) => (finishWipe = r)));

        let done = false;
        let signingOut!: Promise<void>;
        act(() => {
            signingOut = result.current.signOutFromDatabase().then(() => {
                done = true;
            });
        });
        await vi.waitFor(() => expect(storage.clearLocalData).toHaveBeenCalled());
        await new Promise((r) => setTimeout(r, 10));
        expect(done).toBe(false);

        await act(async () => {
            finishWipe();
            await signingOut;
        });
        expect(done).toBe(true);
    });

    it('signOutFromDatabase keeps local data when no cloud session is connected (#623)', async () => {
        const { result } = renderHook(() => usePlatform(), { wrapper });
        await act(async () => {
            await result.current.signOutFromDatabase();
        });
        expect(storage.clearLocalData).not.toHaveBeenCalled();
    });

    it('signOutFromDatabase keeps local data that was never uploaded (#636)', async () => {
        const { result } = renderHook(() => usePlatform(), { wrapper });
        const { storageSync } = (await import('../services/database')) as unknown as {
            storageSync: Record<string, Mock> & { adapter: { getClient: Mock } };
        };
        vi.mocked(storageSync.isConnected).mockReturnValue(true);
        vi.mocked(storage.loadPendingQueue).mockReturnValue([]);
        vi.mocked(storage.isMigrationPending).mockReturnValue(true);

        await act(async () => {
            await result.current.signOutFromDatabase();
        });
        expect(storage.clearLocalData).not.toHaveBeenCalled();
        expect(mockShowToast).toHaveBeenCalledWith(expect.stringContaining('signout_unmigrated_local'), 'warning');
        vi.mocked(storage.isMigrationPending).mockReturnValue(false);
    });

    it('signOutFromDatabase waits for a failed write still being queued before deciding to wipe', async () => {
        const { result } = renderHook(() => usePlatform(), { wrapper });
        const { storageSync } = (await import('../services/database')) as unknown as {
            storageSync: Record<string, Mock> & { adapter: { getClient: Mock } };
        };
        vi.mocked(storageSync.isConnected).mockReturnValue(true);
        vi.mocked(storage.loadPendingQueue).mockReturnValue([]);
        const bytes = await import('../services/pendingQueueBytes');
        const settle = vi.spyOn(bytes, 'settlePendingQueueSlimming').mockImplementation(async () => {
            vi.mocked(storage.loadPendingQueue).mockReturnValue([
                { id: 'q', entity: 'attachment', action: 'upsert', payload: {}, queuedAt: '2024-01-01' },
            ]);
        });

        await act(async () => {
            await result.current.signOutFromDatabase();
        });

        expect(settle).toHaveBeenCalled();
        expect(storage.clearLocalData).not.toHaveBeenCalled();
        settle.mockRestore();
        vi.mocked(storage.loadPendingQueue).mockReturnValue([]);
    });

    it('signOutFromDatabase keeps local data when a failed write could not be queued at all', async () => {
        const { result } = renderHook(() => usePlatform(), { wrapper });
        const { storageSync } = (await import('../services/database')) as unknown as {
            storageSync: Record<string, Mock> & { adapter: { getClient: Mock } };
        };
        vi.mocked(storageSync.isConnected).mockReturnValue(true);
        vi.mocked(storage.loadPendingQueue).mockReturnValue([]);
        const bytes = await import('../services/pendingQueueBytes');
        const unqueued = vi.spyOn(bytes, 'hasUnqueuedWrites').mockReturnValue(true);

        await act(async () => {
            await result.current.signOutFromDatabase();
        });

        expect(storage.clearLocalData).not.toHaveBeenCalled();
        expect(mockShowToast).toHaveBeenCalledWith(expect.any(String), 'warning');
        unqueued.mockRestore();
    });

    it('signOutFromDatabase warns when the pending queue is not empty', async () => {
        const { result } = renderHook(() => usePlatform(), { wrapper });
        const { storageSync } = (await import('../services/database')) as unknown as {
            storageSync: Record<string, Mock> & { adapter: { getClient: Mock } };
        };
        vi.mocked(storageSync.isConnected).mockReturnValue(true);
        vi.mocked(storage.loadPendingQueue).mockReturnValue([
            { id: '1', entity: 'rubric', action: 'upsert', payload: {}, queuedAt: '2024-01-01' },
        ]);

        await act(async () => {
            await result.current.signOutFromDatabase();
        });
        expect(mockShowToast).toHaveBeenCalledWith(expect.any(String), 'warning');
        expect(storage.clearLocalData).not.toHaveBeenCalled();
    });

    it('importBackup restores state and pushes to the cloud when connected', async () => {
        const { result } = renderHook(() => usePlatform(), { wrapper });
        const { storageSync } = (await import('../services/database')) as unknown as {
            storageSync: Record<string, Mock> & { adapter: { getClient: Mock } };
        };

        // Not connected: local restore only.
        let ok = false;
        await act(async () => {
            ok = await result.current.importBackup('{"rubrics":[]}');
        });
        expect(ok).toBe(true);
        expect(storage.importFullBackup).toHaveBeenCalledWith('{"rubrics":[]}', expect.any(Object));
        expect(storageSync.pushAll).not.toHaveBeenCalled();

        // Connected: local restore + cloud push.
        vi.mocked(storageSync.isConnected).mockReturnValue(true);
        await act(async () => {
            await result.current.importBackup('{"rubrics":[]}');
        });
        expect(storageSync.pushAll).toHaveBeenCalled();

        // Failed import: false.
        vi.mocked(storage.importFullBackup).mockReturnValue(false);
        await act(async () => {
            ok = await result.current.importBackup('garbage');
        });
        expect(ok).toBe(false);
    });

    it('importBackup loads what landed but reports failure when a collection was dropped for quota', async () => {
        const { result } = renderHook(() => usePlatform(), { wrapper });
        let failures = 0;
        vi.mocked(storage.storageWriteFailureCount).mockImplementation(() => failures);
        vi.mocked(storage.importFullBackup).mockImplementation(() => {
            failures++;
            return true;
        });
        vi.mocked(storage.loadStore).mockClear();

        let ok = true;
        await act(async () => {
            ok = await result.current.importBackup('{"attachments":[]}');
        });
        expect(ok).toBe(false);
        expect(storage.loadStore).toHaveBeenCalled();
        vi.mocked(storage.storageWriteFailureCount).mockImplementation(() => 0);
        vi.mocked(storage.importFullBackup).mockImplementation(() => true);
    });

    it('importBackup warns when the connected cloud push fails', async () => {
        const { result } = renderHook(() => usePlatform(), { wrapper });
        const { storageSync } = (await import('../services/database')) as unknown as {
            storageSync: Record<string, Mock> & { adapter: { getClient: Mock } };
        };
        vi.mocked(storageSync.isConnected).mockReturnValue(true);
        vi.mocked(storageSync.pushAll).mockResolvedValue({ success: false, error: 'cloud down' });
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

        await act(async () => {
            await result.current.importBackup('{"rubrics":[]}');
        });
        expect(warnSpy).toHaveBeenCalled();
        warnSpy.mockRestore();
    });

    it('school methods delegate to the adapter', async () => {
        const { result } = renderHook(() => usePlatform(), { wrapper });
        const { storageSync } = (await import('../services/database')) as unknown as {
            storageSync: Record<string, Mock> & { adapter: { getClient: Mock } };
        };

        await act(async () => {
            await result.current.fetchSchools();
        });
        expect(storageSync.fetchSchools).toHaveBeenCalled();

        await act(async () => {
            await result.current.createSchool('School', 2);
        });
        expect(storageSync.createSchool).toHaveBeenCalledWith('School', 2);

        await act(async () => {
            await result.current.joinSchool('sch1');
        });
        expect(storageSync.joinSchool).toHaveBeenCalledWith('sch1');

        await act(async () => {
            await result.current.updateSchool('sch1', { name: 'Renamed' });
        });
        expect(storageSync.updateSchool).toHaveBeenCalledWith('sch1', { name: 'Renamed' });

        await act(async () => {
            await result.current.deleteSchool('sch1');
        });
        expect(storageSync.deleteSchool).toHaveBeenCalledWith('sch1');

        await act(async () => {
            await result.current.fetchSchoolMembers('sch1');
        });
        expect(storageSync.fetchSchoolMembers).toHaveBeenCalledWith('sch1');

        await act(async () => {
            await result.current.removeSchoolMember('sch1', 'p1');
        });
        expect(storageSync.removeSchoolMember).toHaveBeenCalledWith('sch1', 'p1');
    });

    it('getCurrentDatabaseUserId returns the current user id or null', () => {
        const { result } = renderHook(() => usePlatform(), { wrapper });
        expect(result.current.getCurrentDatabaseUserId()).toBeNull();
    });
});
