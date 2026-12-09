// Generated from src/context/AppContext.tsx by the domain-split refactor.
import React, { createContext, useMemo, ReactNode } from 'react';
import { AppContextValue, StoreActionsCtx, useContextOrThrow } from '../storeCore';
import type {
    DocumentAnalysisResult,
    DocumentComment,
    DocumentMark,
    GradingTask,
    SelfAssessment,
    SpeakingSession,
    StudentRubric,
    StudentTest,
    Test,
    TestAssignment,
} from '../../types';
import { StoreData } from '../../store/storage';
import { nanoid } from '../../utils/nanoid';
import { loadDb } from '../../services/database/lazyDb';
import { unrecoveredSessions, buildRecoveredStudentTest } from '../../utils/placementRecovery';
import type { CommentAnchorPatch, MarkAnchorPatch } from '../../utils/documentAnchorMapping';

export type AssessmentValue = Pick<
    AppContextValue,
    | 'tests'
    | 'archivedTests'
    | 'archiveTest'
    | 'restoreTest'
    | 'studentTests'
    | 'peerReviews'
    | 'selfAssessments'
    | 'speakingSessions'
    | 'analysisResults'
    | 'documentComments'
    | 'documentMarks'
    | 'gradingTasks'
    | 'savePeerReview'
    | 'deletePeerReview'
    | 'saveSelfAssessment'
    | 'deleteSelfAssessment'
    | 'saveSpeakingSession'
    | 'deleteSpeakingSession'
    | 'saveAnalysisResult'
    | 'deleteAnalysisResult'
    | 'addTest'
    | 'updateTest'
    | 'deleteTest'
    | 'archiveTest'
    | 'restoreTest'
    | 'saveStudentTest'
    | 'deleteStudentTest'
    | 'addDocumentComment'
    | 'resolveDocumentComment'
    | 'deleteDocumentComment'
    | 'addDocumentMark'
    | 'updateDocumentMark'
    | 'deleteDocumentMark'
    | 'restoreDocumentMark'
    | 'setDocumentMarkStatus'
    | 'remapDocumentAnchors'
    | 'addGradingTasks'
    | 'deleteGradingTask'
    | 'saveTestAssignment'
    | 'deleteTestAssignments'
    | 'fetchMyTestAssignments'
    | 'fetchAssignedTestContent'
    | 'fetchMyReadAloudAccommodation'
    | 'fetchMyTimeAccommodation'
    | 'fetchTestAssignmentTeacherKeys'
    | 'fetchTestAssignmentWindows'
    | 'fetchMyUpcomingAssignments'
    | 'setPlacementOverride'
    | 'recoverPlacementResults'
>;

const AssessmentContext = createContext<AssessmentValue | null>(null);

export type AssessmentActions = Pick<
    AssessmentValue,
    | 'addDocumentComment'
    | 'resolveDocumentComment'
    | 'deleteDocumentComment'
    | 'addDocumentMark'
    | 'updateDocumentMark'
    | 'deleteDocumentMark'
    | 'restoreDocumentMark'
    | 'setDocumentMarkStatus'
    | 'remapDocumentAnchors'
    | 'savePeerReview'
    | 'deletePeerReview'
    | 'saveSelfAssessment'
    | 'deleteSelfAssessment'
    | 'saveSpeakingSession'
    | 'deleteSpeakingSession'
    | 'saveAnalysisResult'
    | 'deleteAnalysisResult'
    | 'addTest'
    | 'updateTest'
    | 'deleteTest'
    | 'archiveTest'
    | 'restoreTest'
    | 'saveStudentTest'
    | 'deleteStudentTest'
    | 'addGradingTasks'
    | 'deleteGradingTask'
    | 'saveTestAssignment'
    | 'deleteTestAssignments'
    | 'fetchMyTestAssignments'
    | 'fetchAssignedTestContent'
    | 'fetchMyReadAloudAccommodation'
    | 'fetchMyTimeAccommodation'
    | 'fetchTestAssignmentTeacherKeys'
    | 'fetchTestAssignmentWindows'
    | 'fetchMyUpcomingAssignments'
    | 'setPlacementOverride'
    | 'recoverPlacementResults'
>;

export function createAssessmentActions(ctx: StoreActionsCtx): AssessmentActions {
    const { dispatch, getState } = ctx;
    const addDocumentComment = (c: Omit<DocumentComment, 'id' | 'createdAt' | 'resolved'>): DocumentComment => {
        const comment: DocumentComment = {
            ...c,
            id: nanoid(),
            createdAt: new Date().toISOString(),
            resolved: false,
        };
        dispatch({ type: 'ADD_DOCUMENT_COMMENT', payload: comment });
        return comment;
    };
    const resolveDocumentComment = (id: string, resolved: boolean) =>
        dispatch({ type: 'RESOLVE_DOCUMENT_COMMENT', id, resolved });
    const deleteDocumentComment = (id: string) => dispatch({ type: 'DELETE_DOCUMENT_COMMENT', id });
    const addDocumentMark = (m: Omit<DocumentMark, 'id' | 'createdAt'>): DocumentMark => {
        const mark: DocumentMark = {
            ...m,
            id: nanoid(),
            createdAt: new Date().toISOString(),
        };
        dispatch({ type: 'ADD_DOCUMENT_MARK', payload: mark });
        return mark;
    };
    const updateDocumentMark = (id: string, patch: Partial<Omit<DocumentMark, 'id' | 'createdAt' | 'updatedAt'>>) =>
        dispatch({ type: 'UPDATE_DOCUMENT_MARK', id, patch });
    const deleteDocumentMark = (id: string) => dispatch({ type: 'DELETE_DOCUMENT_MARK', id });
    // Undo restores the record it deleted, id included, so nothing that referred to the mark breaks.
    const restoreDocumentMark = (mark: DocumentMark) => dispatch({ type: 'ADD_DOCUMENT_MARK', payload: mark });
    const setDocumentMarkStatus = (id: string, status: DocumentMark['status']) =>
        dispatch({ type: 'SET_DOCUMENT_MARK_STATUS', id, status });
    const remapDocumentAnchors = (attachmentId: string, marks: MarkAnchorPatch[], comments: CommentAnchorPatch[]) => {
        if (marks.length === 0 && comments.length === 0) return;
        dispatch({ type: 'REMAP_DOCUMENT_ANCHORS', attachmentId, marks, comments });
    };
    const savePeerReview = (sr: StudentRubric) => {
        dispatch({ type: 'SAVE_PEER_REVIEW', payload: sr });
    };
    const deletePeerReview = (id: string) => dispatch({ type: 'DELETE_PEER_REVIEW', id });
    const saveSelfAssessment = (sa: SelfAssessment) => {
        dispatch({ type: 'SAVE_SELF_ASSESSMENT', payload: sa });
    };
    const deleteSelfAssessment = (id: string) => dispatch({ type: 'DELETE_SELF_ASSESSMENT', id });
    const saveSpeakingSession = (session: SpeakingSession) => {
        dispatch({ type: 'SAVE_SPEAKING_SESSION', payload: session });
    };
    const deleteSpeakingSession = (id: string) => dispatch({ type: 'DELETE_SPEAKING_SESSION', id });
    const saveAnalysisResult = (result: DocumentAnalysisResult) => {
        dispatch({ type: 'SAVE_ANALYSIS_RESULT', payload: result });
    };
    const deleteAnalysisResult = (id: string) => {
        dispatch({ type: 'DELETE_ANALYSIS_RESULT', id });
    };
    const addTest = (t: Omit<Test, 'id' | 'createdAt' | 'updatedAt'>): Test => {
        const now = new Date().toISOString();
        const test: Test = { ...t, id: nanoid(), createdAt: now, updatedAt: now };
        dispatch({ type: 'ADD_TEST', payload: test });
        return test;
    };
    const updateTest = (t: Test) => {
        dispatch({ type: 'UPDATE_TEST', payload: t });
    };
    const deleteTest = (id: string) => dispatch({ type: 'DELETE_TEST', id });
    const archiveTest = (id: string) => dispatch({ type: 'ARCHIVE_TEST', id });
    const restoreTest = (id: string) => dispatch({ type: 'RESTORE_TEST', id });
    const saveStudentTest = (st: StudentTest) => {
        dispatch({ type: 'SAVE_STUDENT_TEST', payload: st });
    };
    const deleteStudentTest = (id: string) => dispatch({ type: 'DELETE_STUDENT_TEST', id });
    const addGradingTasks = (tasks: GradingTask[]) => {
        dispatch({ type: 'ADD_GRADING_TASKS', payload: tasks });
        void loadDb()
            .then(({ storageSync }) =>
                Promise.all(tasks.map((task) => storageSync.pushOne('gradingTask', 'upsert', task)))
            )
            .catch((e) => console.error('[sync] failed to push gradingTasks', e));
    };
    const deleteGradingTask = (id: string) => {
        dispatch({ type: 'DELETE_GRADING_TASK', id });
        void loadDb()
            .then(({ storageSync }) => storageSync.pushOne('gradingTask', 'delete', null, id))
            .catch((e) => console.error('[sync] failed to push gradingTask deletion', e));
    };
    const saveTestAssignment = async (a: TestAssignment) => (await loadDb()).storageSync.saveTestAssignment(a);
    const deleteTestAssignments = async (testId: string, studentIds: string[]) =>
        (await loadDb()).storageSync.deleteTestAssignments(testId, studentIds);
    const fetchMyTestAssignments = async () => (await loadDb()).storageSync.fetchMyTestAssignments();
    const fetchAssignedTestContent = async (testId: string) =>
        (await loadDb()).storageSync.fetchAssignedTestContent(testId);
    const fetchMyReadAloudAccommodation = async (studentId: string) =>
        (await loadDb()).storageSync.fetchMyReadAloudAccommodation(studentId);
    const fetchMyTimeAccommodation = async (studentId: string) =>
        (await loadDb()).storageSync.fetchMyTimeAccommodation(studentId);
    const fetchTestAssignmentTeacherKeys = async (testId: string) =>
        (await loadDb()).storageSync.fetchTestAssignmentTeacherKeys(testId);
    const fetchTestAssignmentWindows = async (testId: string) =>
        (await loadDb()).storageSync.fetchTestAssignmentWindows(testId);
    const fetchMyUpcomingAssignments = async () => (await loadDb()).storageSync.fetchMyUpcomingAssignments();
    const setPlacementOverride = async (assignmentId: string, direction: 'up' | 'down') =>
        (await loadDb()).storageSync.setPlacementOverride(assignmentId, direction);
    const recoverPlacementResults = async (): Promise<number> => {
        const { storageSync } = await loadDb();
        const sessions = await storageSync.fetchConvergedPlacementSessions();
        const rows = unrecoveredSessions(sessions, getState().studentTests).map(buildRecoveredStudentTest);
        rows.forEach((st) => dispatch({ type: 'SAVE_STUDENT_TEST', payload: st }));
        return rows.length;
    };
    return {
        addDocumentComment,
        resolveDocumentComment,
        deleteDocumentComment,
        addDocumentMark,
        updateDocumentMark,
        deleteDocumentMark,
        restoreDocumentMark,
        setDocumentMarkStatus,
        remapDocumentAnchors,
        savePeerReview,
        deletePeerReview,
        saveSelfAssessment,
        deleteSelfAssessment,
        saveSpeakingSession,
        deleteSpeakingSession,
        saveAnalysisResult,
        deleteAnalysisResult,
        addTest,
        updateTest,
        deleteTest,
        archiveTest,
        restoreTest,
        saveStudentTest,
        deleteStudentTest,
        addGradingTasks,
        deleteGradingTask,
        saveTestAssignment,
        deleteTestAssignments,
        fetchMyTestAssignments,
        fetchAssignedTestContent,
        fetchMyReadAloudAccommodation,
        fetchMyTimeAccommodation,
        fetchTestAssignmentTeacherKeys,
        fetchTestAssignmentWindows,
        fetchMyUpcomingAssignments,
        setPlacementOverride,
        recoverPlacementResults,
    };
}

export function useAssessmentValue(state: StoreData, actions: AssessmentActions): AssessmentValue {
    return useMemo(
        () => ({
            tests: state.tests,
            archivedTests: (state.tests ?? []).filter((t) => !!t.archivedAt),
            studentTests: state.studentTests,
            peerReviews: state.peerReviews,
            selfAssessments: state.selfAssessments,
            speakingSessions: state.speakingSessions,
            analysisResults: state.analysisResults,
            documentComments: state.documentComments,
            documentMarks: state.documentMarks,
            gradingTasks: state.gradingTasks,
            ...actions,
        }),
        [
            actions,
            state.tests,
            state.studentTests,
            state.peerReviews,
            state.selfAssessments,
            state.speakingSessions,
            state.analysisResults,
            state.documentComments,
            state.documentMarks,
            state.gradingTasks,
        ]
    );
}

export function AssessmentProvider({
    ctx,
    state,
    children,
}: {
    ctx: StoreActionsCtx;
    state: StoreData;
    children: ReactNode;
}) {
    const actions = useMemo(() => createAssessmentActions(ctx), [ctx]);
    const value = useAssessmentValue(state, actions);
    return <AssessmentContext.Provider value={value}>{children}</AssessmentContext.Provider>;
}

export function useAssessment(): AssessmentValue {
    return useContextOrThrow(AssessmentContext, 'useAssessment');
}
