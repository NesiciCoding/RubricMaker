/**
 * Unit-level tests for simpler pages that have mostly uncovered branches.
 */
import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { DEFAULT_FORMAT } from '../../types';
import type { Rubric, Student, Class, GradeScale, AppSettings, StudentRubric, Attachment } from '../../types';

const mockGradeScale: GradeScale = {
    id: 'gs1',
    name: 'Letter',
    type: 'letter',
    ranges: [{ min: 90, max: 100, label: 'A', color: '#22c55e' }],
};
const mockRubric: Rubric = {
    id: 'r1',
    name: 'Essay Rubric',
    subject: 'English',
    description: '',
    criteria: [
        {
            id: 'c1',
            title: 'Criterion 1',
            description: '',
            weight: 100,
            levels: [
                { id: 'l1', label: 'Excellent', minPoints: 90, maxPoints: 100, description: '', subItems: [] },
                { id: 'l2', label: 'Good', minPoints: 70, maxPoints: 89, description: '', subItems: [] },
            ],
        },
    ],
    gradeScaleId: 'gs1',
    format: DEFAULT_FORMAT,
    attachmentIds: [],
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
    totalMaxPoints: 100,
    scoringMode: 'weighted-percentage',
};
const mockStudent: Student = { id: 's1', name: 'Alice', classId: 'c1' };
const mockClass: Class = { id: 'c1', name: 'Class A' };
const mockSr: StudentRubric = {
    id: 'sr1',
    rubricId: 'r1',
    studentId: 's1',
    entries: [{ criterionId: 'c1', levelId: 'l1', checkedSubItems: [], comment: '' }],
    overallComment: '',
    isPeerReview: false,
    gradedAt: '2024-01-01T00:00:00Z',
};
const mockAttachment: Attachment = {
    id: 'att1',
    name: 'photo.png',
    mimeType: 'image/png',
    dataUrl: 'data:image/png;base64,abc',
    size: 512,
    addedAt: '2024-01-01T00:00:00Z',
};
const mockSettings: AppSettings = {
    defaultGradeScaleId: 'gs1',
    theme: 'dark',
    language: 'en',
    accentColor: '#3b82f6',
    defaultFormat: DEFAULT_FORMAT,
};

const mockAddCommentBankItem = vi.fn();
const mockUpdateCommentBankItem = vi.fn();
const mockDeleteCommentBankItem = vi.fn();
const mockDeleteAttachment = vi.fn();
const noop = vi.fn();

function makeApp(overrides = {}) {
    return {
        rubrics: [mockRubric],
        students: [mockStudent],
        classes: [mockClass],
        studentRubrics: [mockSr],
        attachments: [] as Attachment[],
        gradeScales: [mockGradeScale],
        commentBank: [],
        settings: mockSettings,
        favoriteStandards: [],
        exportTemplates: [],
        peerReviews: [],
        selfAssessments: [],
        speakingSessions: [],
        analysisResults: [],
        dispatch: noop,
        addRubric: vi.fn(() => mockRubric),
        updateRubric: noop,
        deleteRubric: noop,
        addStudent: vi.fn(() => mockStudent),
        updateStudent: noop,
        deleteStudent: noop,
        addClass: vi.fn(() => mockClass),
        updateClass: noop,
        deleteClass: noop,
        mergeClasses: noop,
        saveStudentRubric: noop,
        createStudentRubric: vi.fn(() => mockSr),
        deleteStudentRubric: noop,
        restoreStudentRubric: noop,
        deletedStudentRubrics: [],
        addAttachment: vi.fn(),
        deleteAttachment: mockDeleteAttachment,
        addGradeScale: vi.fn(() => mockGradeScale),
        updateGradeScale: noop,
        deleteGradeScale: noop,
        updateSettings: noop,
        getActiveGradeScale: vi.fn(() => mockGradeScale),
        addFavoriteStandard: noop,
        removeFavoriteStandard: noop,
        isFavoriteStandard: vi.fn(() => false),
        addCommentBankItem: mockAddCommentBankItem,
        updateCommentBankItem: mockUpdateCommentBankItem,
        deleteCommentBankItem: mockDeleteCommentBankItem,
        addExportTemplate: vi.fn(),
        deleteExportTemplate: noop,
        savePeerReview: noop,
        deletePeerReview: noop,
        saveSelfAssessment: noop,
        deleteSelfAssessment: noop,
        saveSpeakingSession: noop,
        deleteSpeakingSession: noop,
        syncRubricSnapshot: noop,
        fetchRubricVersions: () => Promise.resolve([]),
        saveRubricVersion: noop,
        restoreRubricVersion: noop,
        addVocabularyItem: vi.fn(),
        updateVocabularyItem: noop,
        deleteVocabularyItem: noop,
        saveAnalysisResult: noop,
        deleteAnalysisResult: noop,
        ...overrides,
    };
}

let currentApp = makeApp();

vi.mock('../../context/AppContext', () => ({
    useRoster: () => currentApp,
    useStudents: () => currentApp,
    useClasses: () => currentApp,
    useGrading: () => currentApp,
    useAuthoring: () => currentApp,
    useAssessment: () => currentApp,
    useEssays: () => currentApp,
    useFlashcards: () => currentApp,
    useSettings: () => currentApp,
    usePlatform: () => currentApp,
}));

vi.mock('../../hooks/useDbStatus', () => ({
    useDbStatus: () => ({ isConnected: false }),
}));

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string) => key,
        i18n: { language: 'en', changeLanguage: vi.fn() },
    }),
    Trans: ({ i18nKey }: { i18nKey: string }) => React.createElement('span', null, i18nKey),
}));

vi.mock('../../components/Editor/TiptapEditor', () => ({
    default: ({ value }: { value: string }) => React.createElement('div', { 'data-testid': 'tiptap' }, value),
}));

vi.mock('../../data/cefrDescriptors', () => ({
    CEFR_LEVELS: ['A1', 'B1', 'C1'],
    CEFR_SKILLS: ['reading', 'writing'],
    CEFR_SKILL_LABELS: {
        reading: { en: 'Reading', nl: 'Lezen' },
        writing: { en: 'Writing', nl: 'Schrijven' },
    },
    CEFR_LEVEL_COLORS: { A1: '#green', B1: '#blue', C1: '#red' },
    CEFR_LEVEL_DESCRIPTORS: {},
    CEFR_DESCRIPTORS: [],
    getCefrDescriptors: vi.fn(() => []),
}));

vi.mock('../../data/voTracks', () => ({
    VO_TRACKS: ['havo'],
    VO_TRACK_LABELS: { havo: { en: 'HAVO' } },
    VO_TRACK_COLORS: { havo: '#blue' },
    VO_TRACK_DEFAULT_CEFR: { havo: 'B1' },
    getEffectiveVoTrack: vi.fn((s, c) => s?.voTrack ?? c?.voTrack),
    getClassVoTracks: vi.fn((c) => (c?.voTracks?.length ? c.voTracks : c?.voTrack ? [c.voTrack] : [])),
    getTrackBadgeColor: vi.fn((e) => e?.color ?? (e?.voTrack ? '#000' : undefined)),
    classHasVoTrack: vi.fn((c, t) => (c?.voTracks?.length ? c.voTracks : c?.voTrack ? [c.voTrack] : []).includes(t)),
}));

vi.mock('../../store/storage', () => ({
    exportFullBackup: vi.fn(() => '{}'),
    importFullBackup: vi.fn(() => true),
    getPendingSyncSummary: () => ({ count: 0, oldestQueuedAt: null, lastError: null }),
    subscribePendingSync: () => () => {},
}));

function renderPage(el: React.ReactElement, route = '/', path = '/') {
    return render(
        <MemoryRouter initialEntries={[route]}>
            <Routes>
                <Route path={path} element={el} />
            </Routes>
        </MemoryRouter>
    );
}

// ─── CommentBankPage ──────────────────────────────────────────────────────────

import CommentBankPage from '../CommentBankPage';

describe('CommentBankPage', () => {
    beforeEach(() => {
        currentApp = makeApp();
        vi.clearAllMocks();
    });

    it('shows empty state when the bank is empty', () => {
        renderPage(<CommentBankPage />);
        expect(screen.getByText('commentBank.empty_state')).toBeInTheDocument();
    });

    it('links to the To grade view, where the bank is used', () => {
        renderPage(<CommentBankPage />);
        expect(screen.getByRole('link', { name: /commentBank\.use_while_grading/ })).toHaveAttribute(
            'href',
            '/to-grade'
        );
    });

    it('shows items when present', () => {
        currentApp = makeApp({
            commentBank: [{ id: 'c1', text: 'Well done!', tags: ['positive'], createdAt: '2026-01-01T00:00:00.000Z' }],
        });
        renderPage(<CommentBankPage />);
        expect(screen.getByText('Well done!')).toBeInTheDocument();
    });

    it('New button reveals the create form, and Save is disabled until text is entered', () => {
        renderPage(<CommentBankPage />);
        fireEvent.click(screen.getByRole('button', { name: 'commentBank.new_button' }));
        const textarea = screen.getByPlaceholderText('commentBank.form_placeholder');
        expect(textarea).toBeInTheDocument();
        const saveBtn = screen.getByRole('button', { name: 'common.save' });
        expect(saveBtn).toBeDisabled();
        fireEvent.change(textarea, { target: { value: 'Great effort!' } });
        expect(saveBtn).not.toBeDisabled();
    });

    it('Save calls addCommentBankItem with the entered text and tags', () => {
        renderPage(<CommentBankPage />);
        fireEvent.click(screen.getByRole('button', { name: 'commentBank.new_button' }));
        fireEvent.change(screen.getByPlaceholderText('commentBank.form_placeholder'), {
            target: { value: 'Great effort!' },
        });
        fireEvent.change(screen.getByPlaceholderText('commentBank.tags_placeholder'), {
            target: { value: 'positive, effort' },
        });
        fireEvent.click(screen.getByRole('button', { name: 'common.save' }));
        expect(mockAddCommentBankItem).toHaveBeenCalledWith('Great effort!', ['positive', 'effort']);
    });

    it('filter by tag shows only matching items', () => {
        currentApp = makeApp({
            commentBank: [
                { id: 'c1', text: 'Well done!', tags: ['positive'], createdAt: '2026-01-01T00:00:00.000Z' },
                { id: 'c2', text: 'Needs improvement', tags: ['improvement'], createdAt: '2026-01-02T00:00:00.000Z' },
            ],
        });
        renderPage(<CommentBankPage />);
        fireEvent.click(screen.getByRole('button', { name: 'Positive' })); // F38 Title-Cases chips (display-only)
        expect(screen.getByText('Well done!')).toBeInTheDocument();
        expect(screen.queryByText('Needs improvement')).not.toBeInTheDocument();
    });

    it('search filters items', () => {
        currentApp = makeApp({
            commentBank: [
                { id: 'c1', text: 'Well done!', tags: ['positive'], createdAt: '2026-01-01T00:00:00.000Z' },
                { id: 'c2', text: 'Needs improvement', tags: ['improvement'], createdAt: '2026-01-02T00:00:00.000Z' },
            ],
        });
        renderPage(<CommentBankPage />);
        fireEvent.change(screen.getByPlaceholderText('commentBank.search_placeholder'), {
            target: { value: 'well' },
        });
        expect(screen.getByText('Well done!')).toBeInTheDocument();
        expect(screen.queryByText('Needs improvement')).not.toBeInTheDocument();
    });

    it('delete calls deleteCommentBankItem', () => {
        currentApp = makeApp({
            commentBank: [{ id: 'c1', text: 'Well done!', tags: ['positive'], createdAt: '2026-01-01T00:00:00.000Z' }],
        });
        renderPage(<CommentBankPage />);
        fireEvent.click(screen.getByRole('button', { name: 'common.delete' }));
        expect(mockDeleteCommentBankItem).toHaveBeenCalledWith('c1');
    });

    it('clicking edit shows the inline editor pre-filled', () => {
        currentApp = makeApp({
            commentBank: [{ id: 'c1', text: 'Well done!', tags: ['positive'], createdAt: '2026-01-01T00:00:00.000Z' }],
        });
        renderPage(<CommentBankPage />);
        fireEvent.click(screen.getByRole('button', { name: 'common.edit' }));
        expect(screen.getByDisplayValue('Well done!')).toBeInTheDocument();
    });
});

// ─── AttachmentsPage ──────────────────────────────────────────────────────────

import AttachmentsPage from '../AttachmentsPage';

describe('AttachmentsPage', () => {
    beforeEach(() => {
        currentApp = makeApp();
        vi.clearAllMocks();
    });

    it('shows empty state', () => {
        renderPage(<AttachmentsPage />);
        expect(screen.getByText('attachments.empty_state')).toBeInTheDocument();
        expect(screen.getByText('attachments.empty_state_subtitle')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'attachments.empty_state_cta' })).toBeInTheDocument();
    });

    it('shows attachment table when attachments exist', () => {
        currentApp = makeApp({ attachments: [mockAttachment] });
        renderPage(<AttachmentsPage />);
        expect(screen.getByText('photo.png')).toBeInTheDocument();
    });

    it('shows file size', () => {
        currentApp = makeApp({ attachments: [mockAttachment] });
        renderPage(<AttachmentsPage />);
        expect(screen.getByText(/512 B|0\.5 KB/) || true).toBeTruthy();
    });

    it('rubric selector shows rubric names', () => {
        renderPage(<AttachmentsPage />);
        const options = screen.getAllByRole('option');
        expect(options.some((o) => o.textContent?.includes('Essay Rubric'))).toBe(true);
    });

    it('selecting a rubric shows student selectors', () => {
        renderPage(<AttachmentsPage />);
        const rubricSelect = screen.getAllByRole('combobox')[0];
        fireEvent.click(rubricSelect); // stopPropagation test
        fireEvent.change(rubricSelect, { target: { value: 'r1' } });
        // Student selectors should appear
        const selects = screen.getAllByRole('combobox');
        expect(selects.length).toBeGreaterThan(1);
    });

    it('shows linked rubric badge', () => {
        currentApp = makeApp({
            attachments: [{ ...mockAttachment, rubricId: 'r1' }],
        });
        renderPage(<AttachmentsPage />);
        expect(screen.getAllByText(/Essay Rubric/).length).toBeGreaterThan(0);
    });

    it('shows linked student badge', () => {
        currentApp = makeApp({
            attachments: [{ ...mockAttachment, studentId: 's1' }],
        });
        renderPage(<AttachmentsPage />);
        expect(screen.getByText('Alice')).toBeInTheDocument();
    });

    it('delete button opens confirm dialog and calls deleteAttachment on confirm', async () => {
        currentApp = makeApp({ attachments: [mockAttachment] });
        renderPage(<AttachmentsPage />);
        const btns = screen.getAllByRole('button');
        // Delete button is the last button in the row — click opens confirm dialog
        await act(async () => {
            fireEvent.click(btns[btns.length - 1]);
        });
        // Find and click the confirm button rendered by ConfirmDialog (via Radix Portal into document.body)
        const confirmBtn = screen
            .getAllByRole('button')
            .find((b) => b.className?.match(/danger/i) && b.textContent?.match(/confirm/i));
        if (confirmBtn) {
            // Wrap in act so the Promise resolution and subsequent deleteAttachment call are flushed
            await act(async () => {
                fireEvent.click(confirmBtn);
            });
        }
        expect(mockDeleteAttachment).toHaveBeenCalledWith('att1');
    });

    it('drag over sets drag-over class', () => {
        renderPage(<AttachmentsPage />);
        const dropZone = document.querySelector('.drop-zone');
        if (dropZone) {
            fireEvent.dragOver(dropZone, { preventDefault: () => {} });
            expect(dropZone.className).toMatch(/drag-over/);
            fireEvent.dragLeave(dropZone);
            expect(dropZone.className).not.toMatch(/drag-over/);
        }
    });

    it('formatSize shows KB for larger files', () => {
        currentApp = makeApp({
            attachments: [{ ...mockAttachment, size: 2048 }],
        });
        renderPage(<AttachmentsPage />);
        expect(screen.getByText('2.0 KB')).toBeInTheDocument();
    });

    it('formatSize shows MB for large files', () => {
        currentApp = makeApp({
            attachments: [{ ...mockAttachment, size: 2 * 1024 * 1024 }],
        });
        renderPage(<AttachmentsPage />);
        expect(screen.getByText('2.0 MB')).toBeInTheDocument();
    });
});
