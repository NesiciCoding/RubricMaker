// Generated from src/context/AppContext.tsx by the domain-split refactor.
import { createContext, useMemo, ReactNode } from 'react';
import { AppContextValue, StoreActionsCtx, isOffline, recordAutoVersion, useContextOrThrow } from '../storeCore';
import type {
    CefrLevel,
    CommentBankItem,
    ExportTemplate,
    Folder,
    FolderKind,
    GradeScale,
    LinkedStandard,
    QuestionBankItem,
    QuestionBankSkill,
    Rubric,
    RubricVersion,
    TestQuestion,
    UserTemplate,
    VocabularyItem,
} from '../../types';
import {
    StoreData,
    addToPendingQueue,
    loadRubricVersions,
    localDataGeneration,
    upsertRubricVersion,
} from '../../store/storage';
import { nanoid } from '../../utils/nanoid';
import { dataUrlToBlob } from '../../utils/fileToDataUrl';
import { hasInlineBytes } from '../../services/attachmentStore';
import { deleteExportTemplateBlobs, putExportTemplateBlob } from '../../services/exportTemplateStore';
import { askToKeepDeviceData } from '../../services/persistentStorage';
import { getDb } from '../../services/database/lazyDb';
import { logAuditEvent } from '../../services/database/AuditLogger';

export type AuthoringValue = Pick<
    AppContextValue,
    | 'rubrics'
    | 'archivedRubrics'
    | 'archiveRubric'
    | 'restoreRubric'
    | 'folders'
    | 'gradeScales'
    | 'favoriteStandards'
    | 'commentBank'
    | 'exportTemplates'
    | 'userTemplates'
    | 'questionBank'
    | 'addRubric'
    | 'updateRubric'
    | 'deleteRubric'
    | 'archiveRubric'
    | 'restoreRubric'
    | 'addFolder'
    | 'updateFolder'
    | 'deleteFolder'
    | 'addGradeScale'
    | 'updateGradeScale'
    | 'deleteGradeScale'
    | 'addFavoriteStandard'
    | 'removeFavoriteStandard'
    | 'isFavoriteStandard'
    | 'addCommentBankItem'
    | 'updateCommentBankItem'
    | 'deleteCommentBankItem'
    | 'restoreCommentBankItem'
    | 'recordCommentBankUsage'
    | 'addQuestionBankItem'
    | 'addSectionBankItem'
    | 'addQuestionBankItems'
    | 'updateQuestionBankItem'
    | 'deleteQuestionBankItem'
    | 'deleteQuestionBankItems'
    | 'bulkUpdateQuestionBankItems'
    | 'addExportTemplate'
    | 'updateExportTemplate'
    | 'deleteExportTemplate'
    | 'saveUserTemplate'
    | 'deleteUserTemplate'
    | 'syncRubricSnapshot'
    | 'fetchRubricVersions'
    | 'saveRubricVersion'
    | 'restoreRubricVersion'
    | 'addVocabularyItem'
    | 'updateVocabularyItem'
    | 'deleteVocabularyItem'
    | 'deleteVocabularyItems'
>;

const AuthoringContext = createContext<AuthoringValue | null>(null);

export type AuthoringActions = Pick<
    AuthoringValue,
    | 'addRubric'
    | 'updateRubric'
    | 'deleteRubric'
    | 'archiveRubric'
    | 'restoreRubric'
    | 'addFolder'
    | 'updateFolder'
    | 'deleteFolder'
    | 'addGradeScale'
    | 'updateGradeScale'
    | 'deleteGradeScale'
    | 'addFavoriteStandard'
    | 'removeFavoriteStandard'
    | 'isFavoriteStandard'
    | 'addCommentBankItem'
    | 'updateCommentBankItem'
    | 'deleteCommentBankItem'
    | 'restoreCommentBankItem'
    | 'recordCommentBankUsage'
    | 'addQuestionBankItem'
    | 'addSectionBankItem'
    | 'addQuestionBankItems'
    | 'updateQuestionBankItem'
    | 'deleteQuestionBankItem'
    | 'deleteQuestionBankItems'
    | 'bulkUpdateQuestionBankItems'
    | 'addExportTemplate'
    | 'updateExportTemplate'
    | 'deleteExportTemplate'
    | 'syncRubricSnapshot'
    | 'fetchRubricVersions'
    | 'saveRubricVersion'
    | 'restoreRubricVersion'
    | 'addVocabularyItem'
    | 'updateVocabularyItem'
    | 'deleteVocabularyItem'
    | 'deleteVocabularyItems'
    | 'saveUserTemplate'
    | 'deleteUserTemplate'
>;

export function createAuthoringActions(ctx: StoreActionsCtx): AuthoringActions {
    const { getState, dispatch } = ctx;
    const addRubric = (r: Omit<Rubric, 'id' | 'createdAt' | 'updatedAt'>): Rubric => {
        const now = new Date().toISOString();
        const rubric: Rubric = { ...r, id: nanoid(), createdAt: now, updatedAt: now };
        dispatch({ type: 'ADD_RUBRIC', payload: rubric });
        return rubric;
    };
    const updateRubric = (r: Rubric) => {
        const existing = getState().rubrics.find((x) => x.id === r.id);
        if (existing) recordAutoVersion(existing);
        dispatch({ type: 'UPDATE_RUBRIC', payload: { ...r, updatedAt: new Date().toISOString() } });
        logAuditEvent('grade', 'rubric_edit', 'rubric', r.id);
    };
    const deleteRubric = (id: string) => dispatch({ type: 'DELETE_RUBRIC', id });
    const archiveRubric = (id: string) => dispatch({ type: 'ARCHIVE_RUBRIC', id });
    const restoreRubric = (id: string) => dispatch({ type: 'RESTORE_RUBRIC', id });
    const addFolder = (f: Omit<Folder, 'id' | 'createdAt' | 'updatedAt'>): Folder => {
        const now = new Date().toISOString();
        const folder: Folder = { ...f, id: nanoid(), createdAt: now, updatedAt: now };
        dispatch({ type: 'ADD_FOLDER', payload: folder });
        return folder;
    };
    const updateFolder = (f: Folder) =>
        dispatch({ type: 'UPDATE_FOLDER', payload: { ...f, updatedAt: new Date().toISOString() } });
    /**
     * Offline, the reducer only writes localStorage: the delta-sync effect that pushes mutations
     * short-circuits without a connection, so nothing would tell the cloud that the folder went.
     * Reconnect hydration then restores the folder from the remote copy and re-files its items
     * from theirs. Queue the delete and an upsert per unfiled row, which both replays the change
     * (flushPendingQueue) and protects it from the merge that follows.
     */
    const queueOfflineFolderDelete = (id: string, kind: FolderKind) => {
        const state = getState();
        const unfile = <T extends { folderId?: string }>(items: T[], entity: string, getId: (item: T) => string) => {
            for (const item of items) {
                if (item.folderId !== id) continue;
                // Mirrors the reducer: the key is dropped rather than set to null, which is what
                // "not in a folder" means to every reader of these records.
                addToPendingQueue({
                    entity,
                    action: 'upsert',
                    payload: { ...item, folderId: undefined },
                    entityId: getId(item),
                });
            }
        };
        switch (kind) {
            case 'test':
                unfile(state.tests, 'test', (t) => t.id);
                break;
            case 'essay':
                unfile(state.essayAssignments, 'essayBatchAssignment', (a) => `${a.teacherKey}:${a.studentId}`);
                break;
            case 'flashcard':
                unfile(state.flashcardDecks, 'flashcardDeck', (d) => d.id);
                break;
            case 'rubric':
                unfile(state.rubrics, 'rubric', (r) => r.id);
                break;
        }
        addToPendingQueue({ entity: 'folder', action: 'delete', payload: null, entityId: id });
    };
    const deleteFolder = (id: string, kind: FolderKind) => {
        if (isOffline()) queueOfflineFolderDelete(id, kind);
        dispatch({ type: 'DELETE_FOLDER', id, kind });
    };
    const addGradeScale = (gs: Omit<GradeScale, 'id'>): GradeScale => {
        const scale: GradeScale = { ...gs, id: nanoid() };
        dispatch({ type: 'ADD_GRADE_SCALE', payload: scale });
        return scale;
    };
    const updateGradeScale = (gs: GradeScale) => dispatch({ type: 'UPDATE_GRADE_SCALE', payload: gs });
    const deleteGradeScale = (id: string) => dispatch({ type: 'DELETE_GRADE_SCALE', id });
    const addFavoriteStandard = (s: LinkedStandard) => dispatch({ type: 'ADD_FAVORITE_STANDARD', payload: s });
    const removeFavoriteStandard = (guid: string) => dispatch({ type: 'REMOVE_FAVORITE_STANDARD', guid });
    const isFavoriteStandard = (guid: string) => getState().favoriteStandards.some((s) => s.guid === guid);
    const addCommentBankItem = (text: string, tags: string[]): CommentBankItem => {
        const item: CommentBankItem = { id: nanoid(), text, tags, createdAt: new Date().toISOString() };
        dispatch({ type: 'ADD_COMMENT_BANK_ITEM', payload: item });
        return item;
    };
    const updateCommentBankItem = (item: CommentBankItem) =>
        dispatch({ type: 'UPDATE_COMMENT_BANK_ITEM', payload: item });
    const deleteCommentBankItem = (id: string) => dispatch({ type: 'DELETE_COMMENT_BANK_ITEM', id });
    const restoreCommentBankItem = (item: CommentBankItem) => {
        if (getState().commentBank.some((i) => i.id === item.id)) return;
        dispatch({ type: 'ADD_COMMENT_BANK_ITEM', payload: item });
    };
    const recordCommentBankUsage = (id: string) => dispatch({ type: 'RECORD_COMMENT_BANK_USAGE', id });
    const addQuestionBankItem = (
        question: Omit<TestQuestion, 'sectionId'>,
        tags: string[],
        cefrLevel?: CefrLevel
    ): QuestionBankItem => {
        const item: QuestionBankItem = {
            id: nanoid(),
            question,
            cefrLevel,
            tags,
            createdAt: new Date().toISOString(),
        };
        dispatch({ type: 'ADD_QUESTION_BANK_ITEM', payload: item });
        return item;
    };
    const addSectionBankItem = (
        section: Pick<
            NonNullable<QuestionBankItem['section']>,
            'title' | 'content' | 'audioUrl' | 'maxPlays' | 'spokenText' | 'transcript'
        >,
        questions: Omit<TestQuestion, 'sectionId'>[],
        tags: string[],
        cefrLevel?: CefrLevel
    ): QuestionBankItem => {
        const item: QuestionBankItem = {
            id: nanoid(),
            kind: 'section',
            cefrLevel,
            section: { ...section, questions },
            tags,
            createdAt: new Date().toISOString(),
        };
        dispatch({ type: 'ADD_QUESTION_BANK_ITEM', payload: item });
        return item;
    };
    const addQuestionBankItems = (
        items: Array<Omit<QuestionBankItem, 'id' | 'createdAt' | 'updatedAt'>>
    ): QuestionBankItem[] => {
        const createdAt = new Date().toISOString();
        const created = items.map((i) => ({ ...i, id: nanoid(), createdAt }));
        dispatch({ type: 'ADD_QUESTION_BANK_ITEMS', payload: created });
        return created;
    };
    const updateQuestionBankItem = (item: QuestionBankItem) =>
        dispatch({ type: 'UPDATE_QUESTION_BANK_ITEM', payload: item });
    const deleteQuestionBankItem = (id: string) => dispatch({ type: 'DELETE_QUESTION_BANK_ITEM', id });
    const deleteQuestionBankItems = (ids: string[]) => dispatch({ type: 'DELETE_QUESTION_BANK_ITEMS', ids });
    const bulkUpdateQuestionBankItems = (
        ids: string[],
        patch: {
            addTags?: string[];
            removeTags?: string[];
            cefrLevel?: CefrLevel | null;
            cefrSkill?: QuestionBankSkill | null;
        }
    ) => dispatch({ type: 'BULK_UPDATE_QUESTION_BANK_ITEMS', ids, patch });
    const addExportTemplate = (t: Omit<ExportTemplate, 'id' | 'addedAt'>): ExportTemplate => {
        const template: ExportTemplate = { ...t, id: nanoid(), addedAt: new Date().toISOString() };
        const parsed = hasInlineBytes(template) ? dataUrlToBlob(template.dataUrl) : null;
        if (!parsed) {
            dispatch({ type: 'ADD_EXPORT_TEMPLATE', payload: template });
            return template;
        }
        // As for attachments: the .docx reaches the device blob store before the record reaches
        // state, so neither state nor the localStorage cache holds it; a store that can't take it
        // leaves it inline. An add that outlives a wipe or an account switch belonged to the data
        // that was there when it started.
        const generation = localDataGeneration();
        const owner = getDb()?.storageSync.getCurrentUserId() ?? null;
        void putExportTemplateBlob(template.id, parsed.blob).then((stored) => {
            const ownerNow = getDb()?.storageSync.getCurrentUserId() ?? null;
            if (generation !== localDataGeneration() || (owner && ownerNow && owner !== ownerNow)) {
                void deleteExportTemplateBlobs([template.id]);
                return;
            }
            dispatch({ type: 'ADD_EXPORT_TEMPLATE', payload: stored ? { ...template, dataUrl: '' } : template });
        });
        if (isOffline()) void askToKeepDeviceData();
        return template;
    };
    const updateExportTemplate = (t: ExportTemplate) => dispatch({ type: 'UPDATE_EXPORT_TEMPLATE', payload: t });
    const deleteExportTemplate = (id: string) => {
        dispatch({ type: 'DELETE_EXPORT_TEMPLATE', id });
        void deleteExportTemplateBlobs([id]);
    };
    const syncRubricSnapshot = (rubricId: string, updatedRubric: Rubric) => {
        dispatch({ type: 'SYNC_RUBRIC_SNAPSHOT', rubricId, updatedRubric });
    };
    const fetchRubricVersions = async (rubricId: string): Promise<RubricVersion[]> => {
        if (!isOffline()) {
            try {
                const remote = await getDb()?.storageSync.fetchRubricVersions(rubricId);
                if (remote) return remote;
            } catch (e) {
                console.error('[sync] failed to fetch remote rubric versions', e);
            }
        }
        return loadRubricVersions(rubricId);
    };
    const saveRubricVersion = async (rubricId: string, label?: string) => {
        const rubric = getState().rubrics.find((r) => r.id === rubricId);
        if (!rubric) return;
        const version: RubricVersion = { id: nanoid(), savedAt: new Date().toISOString(), label, snapshot: rubric };
        const { evictedIds } = upsertRubricVersion(rubricId, version);
        const db = getDb();
        if (db?.storageSync.isConnected()) {
            await db.storageSync.pushOne('rubricVersion', 'upsert', { ...version, rubricId }, version.id);
            for (const evictedId of evictedIds) {
                db.storageSync
                    .pushOne('rubricVersion', 'delete', null, evictedId)
                    .catch((e) => console.error('[sync] failed to push rubricVersion eviction', e));
            }
        }
    };
    const restoreRubricVersion = (rubricId: string, snapshot: Rubric) => {
        const existing = getState().rubrics.find((r) => r.id === rubricId);
        if (existing) recordAutoVersion(existing);
        dispatch({ type: 'RESTORE_RUBRIC_VERSION', rubricId, snapshot });
    };
    const addVocabularyItem = (rubricId: string, item: Omit<VocabularyItem, 'id'>): VocabularyItem => {
        const v: VocabularyItem = { ...item, id: nanoid() };
        dispatch({ type: 'ADD_VOCABULARY_ITEM', rubricId, payload: v });
        return v;
    };
    const updateVocabularyItem = (rubricId: string, item: VocabularyItem) => {
        dispatch({ type: 'UPDATE_VOCABULARY_ITEM', rubricId, payload: item });
    };
    const deleteVocabularyItem = (rubricId: string, itemId: string) => {
        dispatch({ type: 'DELETE_VOCABULARY_ITEM', rubricId, itemId });
    };
    const deleteVocabularyItems = (rubricId: string, itemIds: string[]) => {
        dispatch({ type: 'DELETE_VOCABULARY_ITEMS_BATCH', rubricId, itemIds });
    };
    const saveUserTemplate = (t: UserTemplate) => {
        dispatch({ type: 'SAVE_USER_TEMPLATE', payload: t });
    };
    const deleteUserTemplate = (id: string) => {
        dispatch({ type: 'DELETE_USER_TEMPLATE', id });
    };
    return {
        addRubric,
        updateRubric,
        deleteRubric,
        archiveRubric,
        restoreRubric,
        addFolder,
        updateFolder,
        deleteFolder,
        addGradeScale,
        updateGradeScale,
        deleteGradeScale,
        addFavoriteStandard,
        removeFavoriteStandard,
        isFavoriteStandard,
        addCommentBankItem,
        updateCommentBankItem,
        deleteCommentBankItem,
        restoreCommentBankItem,
        recordCommentBankUsage,
        addQuestionBankItem,
        addSectionBankItem,
        addQuestionBankItems,
        updateQuestionBankItem,
        deleteQuestionBankItem,
        deleteQuestionBankItems,
        bulkUpdateQuestionBankItems,
        addExportTemplate,
        updateExportTemplate,
        deleteExportTemplate,
        syncRubricSnapshot,
        fetchRubricVersions,
        saveRubricVersion,
        restoreRubricVersion,
        addVocabularyItem,
        updateVocabularyItem,
        deleteVocabularyItem,
        deleteVocabularyItems,
        saveUserTemplate,
        deleteUserTemplate,
    };
}

function useAuthoringValue(state: StoreData, actions: AuthoringActions): AuthoringValue {
    return useMemo(
        () => ({
            rubrics: state.rubrics,
            archivedRubrics: (state.rubrics ?? []).filter((r) => !!r.archivedAt),
            folders: state.folders,
            gradeScales: state.gradeScales,
            favoriteStandards: state.favoriteStandards,
            commentBank: state.commentBank,
            exportTemplates: state.exportTemplates,
            userTemplates: state.userTemplates,
            questionBank: state.questionBank,
            ...actions,
        }),
        [
            actions,
            state.rubrics,
            state.folders,
            state.gradeScales,
            state.favoriteStandards,
            state.commentBank,
            state.exportTemplates,
            state.userTemplates,
            state.questionBank,
        ]
    );
}

export function AuthoringProvider({
    ctx,
    state,
    children,
}: {
    ctx: StoreActionsCtx;
    state: StoreData;
    children: ReactNode;
}) {
    const actions = useMemo(() => createAuthoringActions(ctx), [ctx]);
    const value = useAuthoringValue(state, actions);
    return <AuthoringContext.Provider value={value}>{children}</AuthoringContext.Provider>;
}

export function useAuthoring(): AuthoringValue {
    return useContextOrThrow(AuthoringContext, 'useAuthoring');
}
