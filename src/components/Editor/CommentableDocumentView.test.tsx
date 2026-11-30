import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import CommentableDocumentView from './CommentableDocumentView';
import type { DocumentComment, DocumentMark } from '../../types';

const fakeEditor = vi.hoisted(() => ({
    state: {
        selection: { from: 3, to: 8, empty: false },
        doc: { textBetween: () => 'Hello' },
    },
    commands: {
        setDocumentComments: vi.fn(),
        setActiveDocumentComment: vi.fn(),
        setDocumentMarks: vi.fn(),
        setActiveDocumentMarks: vi.fn(),
    },
    // useProofRail listens for the doc-changed signal directly on the editor instance.
    on: vi.fn(),
    off: vi.fn(),
}));

const mockCommentHighlightConfig = vi.hoisted(() => ({
    config: null as { onCommentClick?: (id: string) => void } | null,
}));

const mockAddDocumentComment = vi.fn();
const mockResolveDocumentComment = vi.fn();
const mockDeleteDocumentComment = vi.fn();
const mockGetCurrentDatabaseUserId = vi.fn(() => 'user-1');

const mockDocumentComments: DocumentComment[] = [];
const mockDocumentMarks: DocumentMark[] = [];

const makeAppValue = () => ({
    documentComments: mockDocumentComments,
    documentMarks: mockDocumentMarks,
    addDocumentComment: mockAddDocumentComment,
    resolveDocumentComment: mockResolveDocumentComment,
    deleteDocumentComment: mockDeleteDocumentComment,
    getCurrentDatabaseUserId: mockGetCurrentDatabaseUserId,
});

vi.mock('../../context/AppContext', () => ({
    useApp: () => makeAppValue(),
    useRoster: () => makeAppValue(),
    useAuthoring: () => makeAppValue(),
    useAssessment: () => makeAppValue(),
    useEssays: () => makeAppValue(),
    useFlashcards: () => makeAppValue(),
    useSettings: () => makeAppValue(),
    usePlatform: () => makeAppValue(),
}));

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('./EssayEditor', () => {
    const MockEssayEditor = ({
        onEditorReady,
        onChange,
        allowPageMode,
        defaultPageMode,
    }: {
        onEditorReady?: (editor: typeof fakeEditor | null) => void;
        onChange?: (html: string) => void;
        allowPageMode?: boolean;
        defaultPageMode?: boolean;
    }) => {
        React.useEffect(() => {
            onEditorReady?.(fakeEditor);
            // Simulate TipTap emitting an edit so the read-only onChange (noop) runs.
            onChange?.('<p>edited</p>');
            return () => onEditorReady?.(null);
        }, [onEditorReady, onChange]);
        return (
            <div
                data-testid="mock-essay-editor"
                data-allow-page-mode={allowPageMode ? 'true' : 'false'}
                data-page-mode={defaultPageMode ? 'true' : 'false'}
            />
        );
    };
    return { default: MockEssayEditor };
});

const bubbleShouldShowFns = vi.hoisted(() => [] as Array<(p: { state: { selection: { empty: boolean } } }) => boolean>);

vi.mock('@tiptap/react/menus', () => ({
    BubbleMenu: ({
        shouldShow,
        children,
    }: {
        shouldShow: (p: { state: { selection: { empty: boolean } } }) => boolean;
        children: React.ReactNode;
    }) => {
        bubbleShouldShowFns.push(shouldShow);
        return <div>{children}</div>;
    },
}));

vi.mock('./commentDecorations', async (importOriginal) => {
    const actual = await importOriginal<typeof import('./commentDecorations')>();
    return {
        ...actual,
        CommentHighlight: {
            configure: vi.fn((config: { onCommentClick?: (id: string) => void }) => {
                mockCommentHighlightConfig.config = config;
                return { name: 'commentHighlightMock' };
            }),
        },
    };
});

function makeMark(overrides: Partial<DocumentMark> = {}): DocumentMark {
    return {
        id: 'm1',
        attachmentId: 'att-1',
        authorId: 'user-1',
        symbolId: 'sp',
        anchor: { from: 0, to: 5 },
        status: 'noted',
        createdAt: '2024-01-01T00:00:00Z',
        ...overrides,
    };
}

function makeComment(overrides: Partial<DocumentComment> = {}): DocumentComment {
    return {
        id: 'c1',
        attachmentId: 'att-1',
        authorId: 'user-1',
        text: 'Nice work',
        anchor: { from: 0, to: 5 },
        createdAt: '2024-01-01T00:00:00Z',
        resolved: false,
        ...overrides,
    };
}

describe('CommentableDocumentView', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockDocumentComments.length = 0;
        mockDocumentMarks.length = 0;
        mockGetCurrentDatabaseUserId.mockReturnValue('user-1');
        fakeEditor.commands.setDocumentComments.mockClear();
        fakeEditor.commands.setActiveDocumentComment.mockClear();
        fakeEditor.commands.setDocumentMarks.mockClear();
        fakeEditor.commands.setActiveDocumentMarks.mockClear();
    });

    it('renders the document and pushes only matching comments to the editor', async () => {
        mockDocumentComments.push(
            makeComment({ id: 'c1' }),
            makeComment({ id: 'c2', attachmentId: 'att-other', text: 'Other doc' })
        );
        render(<CommentableDocumentView content="<p>Hello</p>" attachmentId="att-1" />);

        await waitFor(() => {
            expect(fakeEditor.commands.setDocumentComments).toHaveBeenCalledWith([
                expect.objectContaining({ id: 'c1' }),
            ]);
        });
        expect(screen.getByTestId('mock-essay-editor')).toBeInTheDocument();
        expect(screen.getByText('Nice work')).toBeInTheDocument();
        expect(screen.queryByText('Other doc')).not.toBeInTheDocument();
    });

    it('pushes only the marks for this attachment to the editor', async () => {
        render(
            <CommentableDocumentView
                content="<p>Hello</p>"
                attachmentId="att-1"
                marks={[makeMark({ id: 'm1' }), makeMark({ id: 'm2', attachmentId: 'att-other' })]}
            />
        );

        await waitFor(() => {
            expect(fakeEditor.commands.setDocumentMarks).toHaveBeenCalledWith([expect.objectContaining({ id: 'm1' })]);
        });
        expect(fakeEditor.commands.setActiveDocumentMarks).toHaveBeenCalledWith([]);
    });

    it('draws the stored marks for this document when no marks prop is passed', async () => {
        mockDocumentMarks.push(makeMark({ id: 'stored-1' }), makeMark({ id: 'stored-2', attachmentId: 'att-other' }));
        render(<CommentableDocumentView content="<p>Hello</p>" attachmentId="att-1" />);

        await waitFor(() => {
            expect(fakeEditor.commands.setDocumentMarks).toHaveBeenCalledWith([
                expect.objectContaining({ id: 'stored-1' }),
            ]);
        });
    });

    it('sends no marks when the document has none', async () => {
        render(<CommentableDocumentView content="<p>Hello</p>" attachmentId="att-1" />);

        await waitFor(() => expect(fakeEditor.commands.setDocumentMarks).toHaveBeenCalledWith([]));
    });

    it('switches the editor to page mode when marks arrive for this document', () => {
        const { rerender } = render(<CommentableDocumentView content="<p>Hello</p>" attachmentId="att-1" />);
        const editor = () => screen.getByTestId('mock-essay-editor');

        // The document mounts before its marks load, so it starts compact.
        expect(editor()).toHaveAttribute('data-allow-page-mode', 'false');
        expect(editor()).toHaveAttribute('data-page-mode', 'false');

        // Marks for another attachment do not give this document a margin rail.
        rerender(
            <CommentableDocumentView
                content="<p>Hello</p>"
                attachmentId="att-1"
                marks={[makeMark({ attachmentId: 'att-other' })]}
            />
        );
        expect(editor()).toHaveAttribute('data-page-mode', 'false');

        rerender(<CommentableDocumentView content="<p>Hello</p>" attachmentId="att-1" marks={[makeMark()]} />);
        expect(editor()).toHaveAttribute('data-allow-page-mode', 'true');
        expect(editor()).toHaveAttribute('data-page-mode', 'true');
    });

    it('shows the empty state when there are no comments for the attachment', async () => {
        render(<CommentableDocumentView content="<p>Hello</p>" attachmentId="att-1" />);
        await waitFor(() => expect(screen.getByText('attachments.comments_empty')).toBeInTheDocument());
    });

    it('resolves and deletes comments through the app callbacks', async () => {
        mockDocumentComments.push(makeComment({ id: 'c1' }));
        render(<CommentableDocumentView content="<p>Hello</p>" attachmentId="att-1" />);

        fireEvent.click(await screen.findByText('attachments.comment_resolve'));
        expect(mockResolveDocumentComment).toHaveBeenCalledWith('c1', true);

        fireEvent.click(screen.getByText('attachments.comment_delete'));
        expect(mockDeleteDocumentComment).toHaveBeenCalledWith('c1');
    });

    it('selecting a sidebar comment activates it in the editor', async () => {
        mockDocumentComments.push(makeComment({ id: 'c1' }));
        render(<CommentableDocumentView content="<p>Hello</p>" attachmentId="att-1" />);

        fireEvent.click(await screen.findByText('Nice work'));
        await waitFor(() => {
            expect(fakeEditor.commands.setActiveDocumentComment).toHaveBeenCalledWith('c1');
        });
    });

    it('adds a comment anchored at the current selection after a prompt', async () => {
        const promptSpy = vi.spyOn(window, 'prompt').mockReturnValue('  A new comment  ');
        mockDocumentComments.push(makeComment({ id: 'c1' }));
        render(<CommentableDocumentView content="<p>Hello</p>" attachmentId="att-1" />);

        fireEvent.click(await screen.findByText('attachments.comment_add'));
        expect(mockAddDocumentComment).toHaveBeenCalledWith({
            attachmentId: 'att-1',
            authorId: 'user-1',
            text: 'A new comment',
            anchor: { from: 3, to: 8 },
        });
        promptSpy.mockRestore();
    });

    it('prefills the prompt with the chosen proofreading code', async () => {
        const promptSpy = vi.spyOn(window, 'prompt').mockReturnValue('sp recieve → receive');
        mockDocumentComments.push(makeComment({ id: 'c1' }));
        render(<CommentableDocumentView content="<p>Hello</p>" attachmentId="att-1" />);

        fireEvent.click(await screen.findByText('sp'));
        expect(promptSpy).toHaveBeenCalledWith('attachments.comment_prompt', 'sp ');
        expect(mockAddDocumentComment).toHaveBeenCalledWith({
            attachmentId: 'att-1',
            authorId: 'user-1',
            text: 'sp recieve → receive',
            anchor: { from: 3, to: 8 },
        });
        promptSpy.mockRestore();
    });

    it('adds the chosen code when the teacher deletes the prefilled one', async () => {
        const promptSpy = vi.spyOn(window, 'prompt').mockReturnValue('recieve → receive');
        mockDocumentComments.push(makeComment({ id: 'c1' }));
        render(<CommentableDocumentView content="<p>Hello</p>" attachmentId="att-1" />);

        fireEvent.click(await screen.findByText('del'));
        expect(mockAddDocumentComment).toHaveBeenCalledWith(expect.objectContaining({ text: 'del recieve → receive' }));
        promptSpy.mockRestore();
    });

    it('does not add a comment when the prompt is dismissed or empty', async () => {
        const promptSpy = vi.spyOn(window, 'prompt').mockReturnValue(null);
        mockDocumentComments.push(makeComment({ id: 'c1' }));
        render(<CommentableDocumentView content="<p>Hello</p>" attachmentId="att-1" />);

        fireEvent.click(await screen.findByText('attachments.comment_add'));
        expect(mockAddDocumentComment).not.toHaveBeenCalled();
        promptSpy.mockRestore();
    });

    it('activates a comment when its highlight is clicked in the document', async () => {
        mockDocumentComments.push(makeComment({ id: 'c1' }));
        render(<CommentableDocumentView content="<p>Hello</p>" attachmentId="att-1" />);
        await waitFor(() => expect(mockCommentHighlightConfig.config).not.toBeNull());

        mockCommentHighlightConfig.config!.onCommentClick?.('c1');
        await waitFor(() => {
            expect(fakeEditor.commands.setActiveDocumentComment).toHaveBeenCalledWith('c1');
        });
    });

    it('attributes comments to the local user when no database user is set', async () => {
        mockGetCurrentDatabaseUserId.mockReturnValue(null as unknown as string);
        const promptSpy = vi.spyOn(window, 'prompt').mockReturnValue('local note');
        mockDocumentComments.push(makeComment({ id: 'c1' }));
        render(<CommentableDocumentView content="<p>Hello</p>" attachmentId="att-1" />);

        fireEvent.click(await screen.findByText('attachments.comment_add'));
        expect(mockAddDocumentComment).toHaveBeenCalledWith(expect.objectContaining({ authorId: 'local' }));
        promptSpy.mockRestore();
    });

    it('offers no mark palette while the surface has nowhere to store a mark', async () => {
        render(<CommentableDocumentView content="<p>Hello</p>" attachmentId="att-1" />);

        await waitFor(() => expect(screen.getByTestId('mock-essay-editor')).toBeInTheDocument());
        expect(screen.queryByRole('group', { name: 'proofMarks.palette.label' })).not.toBeInTheDocument();
    });

    it('creates a mark from the palette against the current selection', async () => {
        const onCreateMark = vi.fn();
        render(<CommentableDocumentView content="<p>Hello</p>" attachmentId="att-1" onCreateMark={onCreateMark} />);

        fireEvent.click(await screen.findByRole('button', { name: 'proofMarks.ital.label' }));

        expect(onCreateMark).toHaveBeenCalledWith({
            attachmentId: 'att-1',
            authorId: 'user-1',
            symbolId: 'ital',
            anchor: { from: 3, to: 8 },
            snippetHash: expect.any(String),
            status: 'noted',
        });
    });

    it('writes no mark when the selection is empty', async () => {
        const onCreateMark = vi.fn();
        fakeEditor.state.selection = { from: 4, to: 4, empty: true };
        render(<CommentableDocumentView content="<p>Hello</p>" attachmentId="att-1" onCreateMark={onCreateMark} />);

        fireEvent.click(await screen.findByRole('button', { name: 'proofMarks.ital.label' }));

        expect(onCreateMark).not.toHaveBeenCalled();
        fakeEditor.state.selection = { from: 3, to: 8, empty: false };
    });
});

describe('BubbleMenu visibility predicate', () => {
    it('runs the shouldShow predicate for both selection states', () => {
        render(<CommentableDocumentView content="<p>hi</p>" attachmentId="att-1" />);
        expect(bubbleShouldShowFns.length).toBeGreaterThan(0);
        for (const fn of bubbleShouldShowFns) {
            expect(fn({ state: { selection: { empty: false } } })).toBe(true);
            expect(fn({ state: { selection: { empty: true } } })).toBe(false);
        }
    });
});
