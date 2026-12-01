import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import StudentMarkedWork, { StudentMarkedDocumentView } from '../StudentMarkedWork';
import type { DocumentMark } from '../../../types';
import type { StudentMarkedDocument } from '../../../utils/studentMarkedDocuments';
import { hashSnippet } from '../../../utils/proofRail';

const mocks = vi.hoisted(() => ({ download: vi.fn() }));

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, options?: { count?: number }) =>
            options?.count === undefined ? key : `${key}:${options.count}`,
        i18n: { language: 'en' },
    }),
}));

vi.mock('../../../services/database/lazyDb', () => ({
    loadDb: () => Promise.resolve({ storageSync: { downloadMarkedDocumentText: mocks.download } }),
}));

// "The cat sat on teh mat." — `teh` is positions 16–19 in a one-paragraph document.
const HTML = '<p>The cat sat on teh mat.</p>';

function mark(id: string, symbolId: string, from: number, to: number, extra: Partial<DocumentMark> = {}): DocumentMark {
    return {
        id,
        attachmentId: 'a1',
        authorId: '',
        symbolId,
        anchor: { from, to },
        status: 'noted',
        createdAt: '',
        ...extra,
    };
}

const spelling = mark('m1', 'sp', 16, 19, { note: 'Check this word', snippetHash: hashSnippet('teh') });

describe('StudentMarkedDocumentView', () => {
    it('shows the words, the plain-language label, the marked words and the teacher’s note', async () => {
        render(<StudentMarkedDocumentView html={HTML} marks={[spelling]} />);
        await waitFor(() => expect(screen.getByText('“teh”')).toBeInTheDocument());
        expect(screen.getByText('Check this word')).toBeInTheDocument();
        expect(screen.getAllByText('proofMarks.sp.label').length).toBeGreaterThanOrEqual(2);
        expect(screen.getByText('studentPortal.marked.list_title:1')).toBeInTheDocument();
    });

    it('draws the cue under the marked words in the text', async () => {
        const { container } = render(<StudentMarkedDocumentView html={HTML} marks={[spelling]} />);
        await waitFor(() => expect(container.querySelector('.proof-cue[data-mark-id="m1"]')).not.toBeNull());
        expect(container.querySelector('.proof-cue')?.textContent).toBe('teh');
    });

    it('is read-only: the text cannot be edited and no mark can be changed', async () => {
        const { container } = render(<StudentMarkedDocumentView html={HTML} marks={[spelling]} />);
        await waitFor(() => expect(container.querySelector('.ProseMirror')).not.toBeNull());
        expect(container.querySelector('.ProseMirror')?.getAttribute('contenteditable')).toBe('false');
        const labels = screen.getAllByRole('button').map((b) => b.textContent ?? '');
        expect(labels.join(' ')).not.toMatch(/accept|reject|delete|edit|apply/i);
        expect(container.querySelector('[contenteditable="true"]')).toBeNull();
    });

    it('lists each symbol once in the legend even when it is used twice', async () => {
        const second = mark('m2', 'sp', 1, 4, { snippetHash: hashSnippet('The') });
        render(<StudentMarkedDocumentView html={HTML} marks={[second, spelling]} />);
        await waitFor(() => expect(screen.getByText('“teh”')).toBeInTheDocument());
        const legend = screen.getByText('studentPortal.marked.legend_title').nextElementSibling as HTMLElement;
        expect(within(legend).getAllByRole('listitem')).toHaveLength(1);
    });

    it('says so, and draws nothing, when the words under a mark have changed', async () => {
        const stale = mark('m1', 'sp', 16, 19, { snippetHash: 'something-else' });
        const { container } = render(<StudentMarkedDocumentView html={HTML} marks={[stale]} />);
        await waitFor(() => expect(screen.getByText('studentPortal.marked.words_unplaced')).toBeInTheDocument());
        expect(container.querySelector('.proof-cue')).toBeNull();
    });

    it('toggles a mark’s highlight from the list', async () => {
        const { container } = render(<StudentMarkedDocumentView html={HTML} marks={[spelling]} />);
        const button = await screen.findByRole('button', { pressed: false });
        fireEvent.click(button);
        expect(button).toHaveAttribute('aria-pressed', 'true');
        await waitFor(() => expect(container.querySelector('.proof-cue-active')).not.toBeNull());
        fireEvent.click(button);
        expect(button).toHaveAttribute('aria-pressed', 'false');
    });

    it('strips scripts from the document before drawing it', async () => {
        const { container } = render(
            <StudentMarkedDocumentView
                html={`${HTML}<img src=x onerror="window.__pwned=1"><script>window.__pwned=1</script>`}
                marks={[spelling]}
            />
        );
        await waitFor(() => expect(container.querySelector('.ProseMirror')).not.toBeNull());
        expect(container.querySelector('script')).toBeNull();
        expect(container.innerHTML).not.toContain('onerror');
    });
});

const doc: StudentMarkedDocument = {
    attachmentId: 'a1',
    studentId: 's1',
    name: 'Essay.html',
    storagePath: 'u/a1',
    sharedAt: '2026-12-01T00:00:00Z',
    marks: [spelling],
};

describe('StudentMarkedWork', () => {
    beforeEach(() => {
        mocks.download.mockReset();
    });

    it('downloads a document only when it is opened', async () => {
        mocks.download.mockResolvedValue(HTML);
        render(<StudentMarkedWork documents={[doc]} />);
        expect(mocks.download).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: /studentPortal.marked.open/ }));
        await waitFor(() => expect(mocks.download).toHaveBeenCalledWith('u/a1'));
        expect(await screen.findByTestId('student-marked-document')).toBeInTheDocument();
    });

    it('reports a document that cannot be loaded instead of showing an empty page', async () => {
        mocks.download.mockResolvedValue(null);
        render(<StudentMarkedWork documents={[doc]} />);
        fireEvent.click(screen.getByRole('button', { name: /studentPortal.marked.open/ }));
        expect(await screen.findByRole('alert')).toHaveTextContent('studentPortal.marked.load_failed');
    });
});
