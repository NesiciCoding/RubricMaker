import React from 'react';
import { screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderWithRouter } from '../../test-utils/renderWithProviders';
import type {
    Class,
    EssayAssignment,
    FlashcardDeck,
    LiveWritingSession,
    NewsFlash,
    NewsFlashRead,
    Rubric,
    Student,
    Test,
} from '../../types';
import { fromLocalDatetimeInput, toLocalDatetimeInput } from '../../utils/dateInput';

const mockFlash: NewsFlash = {
    id: 'f1',
    title: 'Grammar Deep Dive',
    summary: 'A summary',
    content: '<p>Full article</p>',
    url: 'https://example.com',
    kind: 'article',
    tags: ['grammar', 'exam'],
    cefrLevel: 'B1',
    linkedResourceType: 'flashcardDeck',
    linkedResourceId: 'd1',
    createdAt: '2024-01-02T00:00:00Z',
};

const mockFlash2: NewsFlash = {
    id: 'f2',
    title: 'Reading Club',
    summary: '',
    kind: 'book',
    tags: [],
    createdAt: '2024-01-01T00:00:00Z',
};

const mockRead: NewsFlashRead = { id: 'f1:s1', flashId: 'f1', studentId: 's1', readAt: '2024-01-03T00:00:00Z' };
const mockStudent1: Student = { id: 's1', name: 'Alice', classId: 'c1' };
const mockStudent2: Student = { id: 's2', name: 'Bob', classId: 'c2' };
const mockDeck: FlashcardDeck = { id: 'd1', name: 'Vocab Deck' } as FlashcardDeck;
const mockTest: Test = { id: 't1', name: 'Grammar Test' } as Test;
const mockRubric: Rubric = { id: 'r1', name: 'Essay Rubric' } as Rubric;
const mockClass: Class = { id: 'c1', name: 'Class A' };
const mockEssay: EssayAssignment = {
    rubricId: 'r1',
    studentId: 's1',
    teacherKey: 'e1',
    title: 'Opinion Essay',
    readOnlyAfterSubmit: false,
    createdAt: '2024-01-01T00:00:00Z',
};
const mockLiveSession = { id: 'lw1', title: 'Picture Prompt' } as LiveWritingSession;
const mockListSessions = vi.fn().mockResolvedValue([mockLiveSession]);

vi.mock('../../services/database/LiveWritingAdapter', () => ({
    LiveWritingAdapter: { forTeacher: () => ({ listSessions: mockListSessions }) },
}));

const mockAddNewsFlash = vi.fn();
const mockUpdateNewsFlash = vi.fn();
const mockDeleteNewsFlash = vi.fn();

const mockAppValue: Record<string, unknown> = {
    newsFlashes: [mockFlash, mockFlash2],
    newsFlashReads: [mockRead],
    students: [mockStudent1, mockStudent2],
    studentRubrics: [],
    flashcardDecks: [mockDeck],
    tests: [mockTest],
    rubrics: [mockRubric],
    classes: [mockClass],
    essayAssignments: [mockEssay],
    settings: { activeClassId: 'c1' },
    updateSettings: vi.fn(),
    addNewsFlash: mockAddNewsFlash,
    updateNewsFlash: mockUpdateNewsFlash,
    deleteNewsFlash: mockDeleteNewsFlash,
};

vi.mock('../../context/AppContext', () => ({
    useApp: () => mockAppValue,
    useRoster: () => mockAppValue,
    useStudents: () => mockAppValue,
    useClasses: () => mockAppValue,
    useGrading: () => mockAppValue,
    useAuthoring: () => mockAppValue,
    useAssessment: () => mockAppValue,
    useEssays: () => mockAppValue,
    useFlashcards: () => mockAppValue,
    useSettings: () => mockAppValue,
    usePlatform: () => mockAppValue,
}));

vi.mock('../../context/useStore', () => ({
    useStoreSelector: (selector: (state: never) => unknown) => selector(mockAppValue as never),
    useStoreActions: () => mockAppValue,
}));

vi.mock('../../components/Editor/TiptapEditor', () => ({
    default: ({ onChange }: { onChange: (html: string) => void }) =>
        React.createElement(
            'div',
            { 'data-testid': 'tiptap-mock' },
            React.createElement('button', { onClick: () => onChange('<p>Hello world</p>') }, 'set-content')
        ),
}));

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: string | Record<string, unknown>) => {
            if (typeof opts === 'string') return opts;
            if (opts && typeof opts === 'object') return `${key}:${JSON.stringify(opts)}`;
            return key;
        },
        i18n: { language: 'en' },
    }),
}));

let NewsFlashesPageComp: React.ComponentType;

function renderPage() {
    return renderWithRouter(<NewsFlashesPageComp />);
}

describe('NewsFlashesPage', () => {
    beforeEach(async () => {
        vi.clearAllMocks();
        mockAppValue.newsFlashes = [mockFlash, mockFlash2];
        const mod = await import('../NewsFlashesPage');
        NewsFlashesPageComp = mod.default;
    });

    it('shows the empty state and opens the create modal', () => {
        mockAppValue.newsFlashes = [];
        renderPage();
        expect(screen.getByText('newsFlashes.no_flashes')).toBeInTheDocument();
        fireEvent.click(screen.getAllByText('newsFlashes.new_flash')[0]);
        expect(screen.getByRole('dialog')).toBeInTheDocument();
        expect(screen.getByLabelText('newsFlashes.field_title')).toBeInTheDocument();
    });

    it('creates a flash with full details and a linked deck', () => {
        renderPage();
        fireEvent.click(screen.getAllByText('newsFlashes.new_flash')[0]);

        fireEvent.change(screen.getByLabelText('newsFlashes.field_title'), { target: { value: 'My Flash' } });
        fireEvent.change(screen.getByLabelText('newsFlashes.field_summary'), { target: { value: 'Teaser' } });
        fireEvent.change(screen.getByLabelText('newsFlashes.field_url'), { target: { value: 'https://x.nl' } });
        fireEvent.change(screen.getByLabelText('newsFlashes.field_kind'), { target: { value: 'video' } });
        fireEvent.change(screen.getByLabelText('cefr.target_level_label'), { target: { value: 'B1' } });
        fireEvent.change(screen.getByLabelText('newsFlashes.field_tags'), { target: { value: 'grammar, exam' } });
        fireEvent.change(screen.getByLabelText('newsFlashes.field_linked_resource'), {
            target: { value: 'flashcardDeck' },
        });
        fireEvent.change(screen.getByLabelText('newsFlashes.field_linked_item'), { target: { value: 'd1' } });

        fireEvent.click(screen.getByText('common.save'));

        expect(mockAddNewsFlash).toHaveBeenCalledWith(
            expect.objectContaining({
                title: 'My Flash',
                summary: 'Teaser',
                url: 'https://x.nl',
                kind: 'video',
                tags: ['grammar', 'exam'],
                cefrLevel: 'B1',
                linkedResourceType: 'flashcardDeck',
                linkedResourceId: 'd1',
                content: undefined,
            })
        );
    });

    it('schedules, expires and targets a flash to a class', () => {
        renderPage();
        fireEvent.click(screen.getAllByText('newsFlashes.new_flash')[0]);
        fireEvent.change(screen.getByLabelText('newsFlashes.field_title'), { target: { value: 'Scheduled' } });
        fireEvent.change(screen.getByLabelText('newsFlashes.field_publish_at'), {
            target: { value: '2026-12-20T09:00' },
        });
        fireEvent.change(screen.getByLabelText('newsFlashes.field_expires_at'), {
            target: { value: '2026-12-27T09:00' },
        });
        fireEvent.click(screen.getByRole('checkbox', { name: 'Class A' }));
        fireEvent.click(screen.getByText('common.save'));

        expect(mockAddNewsFlash).toHaveBeenCalledWith(
            expect.objectContaining({
                title: 'Scheduled',
                publishAt: fromLocalDatetimeInput('2026-12-20T09:00'),
                expiresAt: fromLocalDatetimeInput('2026-12-27T09:00'),
                classIds: ['c1'],
            })
        );
    });

    it('loads and clears scheduling and class targeting when editing', () => {
        const publishAt = '2026-12-20T09:00:00.000Z';
        const expiresAt = '2026-12-27T09:00:00.000Z';
        mockAppValue.newsFlashes = [{ ...mockFlash, publishAt, expiresAt, classIds: ['c1'] }];
        renderPage();
        fireEvent.click(screen.getAllByLabelText('newsFlashes.action_edit')[0]);
        expect(screen.getByLabelText('newsFlashes.field_publish_at')).toHaveValue(toLocalDatetimeInput(publishAt));
        expect(screen.getByLabelText('newsFlashes.field_expires_at')).toHaveValue(toLocalDatetimeInput(expiresAt));
        expect(screen.getByRole('checkbox', { name: 'Class A' })).toBeChecked();

        fireEvent.click(screen.getByRole('checkbox', { name: 'Class A' }));
        fireEvent.click(screen.getByText('common.save'));
        expect(mockUpdateNewsFlash).toHaveBeenCalledWith(
            expect.objectContaining({ publishAt, expiresAt, classIds: undefined })
        );
    });

    it('adds https:// to a link typed without a scheme', () => {
        renderPage();
        fireEvent.click(screen.getAllByText('newsFlashes.new_flash')[0]);
        fireEvent.change(screen.getByLabelText('newsFlashes.field_title'), { target: { value: 'BBC' } });
        const urlInput = screen.getByLabelText('newsFlashes.field_url');
        fireEvent.change(urlInput, { target: { value: 'www.bbc.com/news' } });
        fireEvent.blur(urlInput);
        expect(urlInput).toHaveValue('https://www.bbc.com/news');
        fireEvent.click(screen.getByText('common.save'));
        expect(mockAddNewsFlash).toHaveBeenCalledWith(expect.objectContaining({ url: 'https://www.bbc.com/news' }));
    });

    it('blocks an invalid link with an inline error until it is edited', () => {
        renderPage();
        fireEvent.click(screen.getAllByText('newsFlashes.new_flash')[0]);
        fireEvent.change(screen.getByLabelText('newsFlashes.field_title'), { target: { value: 'Bad link' } });
        const urlInput = screen.getByLabelText('newsFlashes.field_url');
        fireEvent.change(urlInput, { target: { value: 'javascript:alert(1)' } });
        fireEvent.click(screen.getByText('common.save'));
        expect(mockAddNewsFlash).not.toHaveBeenCalled();
        expect(screen.getByRole('alert')).toHaveTextContent('newsFlashes.error_invalid_url');
        expect(urlInput).toHaveAttribute('aria-invalid', 'true');
        fireEvent.change(urlInput, { target: { value: 'example.com' } });
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('keeps rich-text content when the editor emits HTML', () => {
        renderPage();
        fireEvent.click(screen.getAllByText('newsFlashes.new_flash')[0]);
        fireEvent.change(screen.getByLabelText('newsFlashes.field_title'), { target: { value: 'With body' } });
        fireEvent.click(screen.getByText('set-content'));
        fireEvent.click(screen.getByText('common.save'));
        expect(mockAddNewsFlash).toHaveBeenCalledWith(
            expect.objectContaining({ title: 'With body', content: '<p>Hello world</p>' })
        );
    });

    it('lists tests, rubrics, essays and live-writing sessions as linked resources', async () => {
        renderPage();
        fireEvent.click(screen.getAllByText('newsFlashes.new_flash')[0]);
        const linkedType = screen.getByLabelText('newsFlashes.field_linked_resource');

        fireEvent.change(linkedType, { target: { value: 'test' } });
        expect(screen.getByRole('option', { name: 'Grammar Test' })).toBeInTheDocument();

        fireEvent.change(linkedType, { target: { value: 'rubric' } });
        expect(screen.getByRole('option', { name: 'Essay Rubric' })).toBeInTheDocument();

        fireEvent.change(linkedType, { target: { value: 'essay' } });
        expect(screen.getByRole('option', { name: 'Opinion Essay' })).toBeInTheDocument();

        fireEvent.change(linkedType, { target: { value: 'liveWriting' } });
        expect(await screen.findByRole('option', { name: 'Picture Prompt' })).toBeInTheDocument();
    });

    it('does not save when the title is empty', () => {
        renderPage();
        fireEvent.click(screen.getAllByText('newsFlashes.new_flash')[0]);
        const saveBtn = screen.getByText('common.save').closest('button');
        expect(saveBtn).toBeDisabled();
        fireEvent.change(screen.getByLabelText('newsFlashes.field_title'), { target: { value: '   ' } });
        expect(saveBtn).toBeDisabled();
        fireEvent.click(saveBtn as HTMLButtonElement);
        expect(mockAddNewsFlash).not.toHaveBeenCalled();
    });

    it('edits an existing flash', () => {
        renderPage();
        fireEvent.click(screen.getAllByLabelText('newsFlashes.action_edit')[0]);
        expect(screen.getByText('newsFlashes.edit_title')).toBeInTheDocument();
        expect(screen.getByLabelText('newsFlashes.field_title')).toHaveValue('Grammar Deep Dive');

        fireEvent.change(screen.getByLabelText('newsFlashes.field_title'), { target: { value: 'Edited title' } });
        fireEvent.click(screen.getByText('common.save'));

        expect(mockUpdateNewsFlash).toHaveBeenCalledWith(
            expect.objectContaining({ id: 'f1', title: 'Edited title', content: '<p>Full article</p>' })
        );
        expect(mockAddNewsFlash).not.toHaveBeenCalled();
    });

    it('opens the flash named by ?edit= (a search result)', () => {
        renderWithRouter(<NewsFlashesPageComp />, { initialRoute: '/news-flashes?edit=f2' });
        expect(screen.getByText('newsFlashes.edit_title')).toBeInTheDocument();
        expect(screen.getByLabelText('newsFlashes.field_title')).toHaveValue('Reading Club');
    });

    it('opens an empty create form for ?new=1 (the dashboard quick action)', () => {
        renderWithRouter(<NewsFlashesPageComp />, { initialRoute: '/news-flashes?new=1' });
        expect(screen.getByRole('dialog')).toBeInTheDocument();
        expect(screen.getByLabelText('newsFlashes.field_title')).toHaveValue('');
    });

    it('ignores ?edit= for a flash that does not exist', () => {
        renderWithRouter(<NewsFlashesPageComp />, { initialRoute: '/news-flashes?edit=missing' });
        expect(screen.queryByText('newsFlashes.edit_title')).not.toBeInTheDocument();
    });

    it('deletes after confirming and keeps the flash when cancelled', async () => {
        renderPage();
        fireEvent.click(screen.getAllByLabelText('newsFlashes.action_delete')[0]);
        expect(screen.getByText('newsFlashes.delete_title')).toBeInTheDocument();

        fireEvent.click(screen.getByText('common.cancel'));
        expect(mockDeleteNewsFlash).not.toHaveBeenCalled();

        fireEvent.click(screen.getAllByLabelText('newsFlashes.action_delete')[0]);
        fireEvent.click(screen.getByText('common.delete'));
        await waitFor(() => expect(mockDeleteNewsFlash).toHaveBeenCalledWith('f1'));
    });

    it('shows linked badges and expands read receipts to student names', () => {
        renderPage();
        expect(screen.getByText('B1')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'newsFlashes.linked_flashcardDeck: Vocab Deck' })).toHaveAttribute(
            'href',
            '/flashcards/d1'
        );
        expect(screen.getByText('newsFlashes.has_full_article')).toBeInTheDocument();
        expect(screen.getAllByText('grammar')).toHaveLength(1);

        fireEvent.click(screen.getByText('newsFlashes.read_receipt_count:{"read":1,"total":2}'));
        expect(screen.getByText('Alice')).toBeInTheDocument();

        // f2 has no readers — expanding shows the none message
        fireEvent.click(screen.getByText('newsFlashes.read_receipt_count:{"read":0,"total":2}'));
        expect(screen.getByText('newsFlashes.read_receipt_none')).toBeInTheDocument();
    });

    it('shows the external link for flashes with a url', () => {
        renderPage();
        expect(screen.getByText('newsFlashes.open_link')).toBeInTheDocument();
        expect(screen.getByText('newsFlashes.open_link').closest('a')).toHaveAttribute('href', 'https://example.com');
    });

    it('edits a minimal flash and saves it with every optional field cleared', () => {
        renderPage();
        fireEvent.click(screen.getAllByLabelText('newsFlashes.action_edit')[1]); // f2 has no content/url/cefr/link
        expect(screen.getByText('newsFlashes.edit_title')).toBeInTheDocument();
        fireEvent.change(screen.getByLabelText('newsFlashes.field_title'), { target: { value: 'Edited bare' } });
        fireEvent.click(screen.getByText('common.save'));
        expect(mockUpdateNewsFlash).toHaveBeenCalledWith(
            expect.objectContaining({
                id: 'f2',
                title: 'Edited bare',
                content: undefined,
                url: undefined,
                cefrLevel: undefined,
                publishAt: undefined,
                expiresAt: undefined,
                classIds: undefined,
                linkedResourceType: undefined,
                linkedResourceId: undefined,
            })
        );
    });

    it('skips the update when the edited flash disappears from the list', () => {
        renderPage();
        fireEvent.click(screen.getAllByLabelText('newsFlashes.action_edit')[0]);
        (mockAppValue.newsFlashes as NewsFlash[]).splice(0, 1); // f1 removed while the modal is open
        fireEvent.click(screen.getByText('common.save'));
        expect(mockUpdateNewsFlash).not.toHaveBeenCalled();
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('links the test and rubric badges on listed flashes to the linked resource', () => {
        (mockAppValue.newsFlashes as NewsFlash[]).push(
            { ...mockFlash2, id: 'f3', linkedResourceType: 'test', linkedResourceId: 't1' },
            { ...mockFlash2, id: 'f4', linkedResourceType: 'rubric', linkedResourceId: 'r1' }
        );
        renderPage();
        expect(screen.getByRole('link', { name: 'newsFlashes.linked_test: Grammar Test' })).toHaveAttribute(
            'href',
            '/tests/t1'
        );
        expect(screen.getByRole('link', { name: 'newsFlashes.linked_rubric: Essay Rubric' })).toHaveAttribute(
            'href',
            '/rubrics/r1'
        );
    });

    it('links essay and live-writing badges on listed flashes', async () => {
        (mockAppValue.newsFlashes as NewsFlash[]).push(
            { ...mockFlash2, id: 'f6', linkedResourceType: 'essay', linkedResourceId: 'e1' },
            { ...mockFlash2, id: 'f7', linkedResourceType: 'liveWriting', linkedResourceId: 'lw1' }
        );
        renderPage();
        expect(screen.getByRole('link', { name: 'newsFlashes.linked_essay: Opinion Essay' })).toHaveAttribute(
            'href',
            '/essays/e1'
        );
        expect(
            await screen.findByRole('link', { name: 'newsFlashes.linked_liveWriting: Picture Prompt' })
        ).toHaveAttribute('href', '/live/lw1');
    });

    it('shows a plain badge when the linked resource no longer exists', () => {
        (mockAppValue.newsFlashes as NewsFlash[]).push({
            ...mockFlash2,
            id: 'f5',
            linkedResourceType: 'test',
            linkedResourceId: 'gone',
        });
        renderPage();
        const badge = screen.getByText('newsFlashes.linked_test');
        expect(badge.closest('a')).toBeNull();
    });

    it('collapses read receipts on a second click and falls back to the student id', () => {
        (mockAppValue.newsFlashReads as NewsFlashRead[]).push({
            id: 'f1:ghost',
            flashId: 'f1',
            studentId: 'ghost',
            readAt: '2024-01-04T00:00:00Z',
        });
        renderPage();
        const receipt = screen.getByText('newsFlashes.read_receipt_count:{"read":2,"total":2}');
        fireEvent.click(receipt);
        expect(screen.getByText('Alice')).toBeInTheDocument();
        expect(screen.getByText('ghost')).toBeInTheDocument();
        fireEvent.click(receipt);
        expect(screen.queryByText('Alice')).not.toBeInTheDocument();
    });

    it('saves a linked type without a linked id as undefined', () => {
        renderPage();
        fireEvent.click(screen.getAllByText('newsFlashes.new_flash')[0]);
        fireEvent.change(screen.getByLabelText('newsFlashes.field_title'), { target: { value: 'No item picked' } });
        fireEvent.change(screen.getByLabelText('newsFlashes.field_linked_resource'), { target: { value: 'rubric' } });
        fireEvent.click(screen.getByText('common.save'));
        expect(mockAddNewsFlash).toHaveBeenCalledWith(
            expect.objectContaining({ linkedResourceType: 'rubric', linkedResourceId: undefined })
        );
    });

    it('closes the editor modal via Escape and the cancel button', () => {
        renderPage();
        fireEvent.click(screen.getAllByText('newsFlashes.new_flash')[0]);
        screen.getByRole('dialog');
        fireEvent.keyDown(document.body, { key: 'Escape' });
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

        fireEvent.click(screen.getAllByText('newsFlashes.new_flash')[0]);
        fireEvent.click(within(screen.getByRole('dialog')).getByText('common.cancel'));
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
});
