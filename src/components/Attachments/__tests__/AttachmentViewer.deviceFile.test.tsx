import { render, screen, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Attachment } from '../../../types';

const mocks = vi.hoisted(() => ({
    loadAttachmentBlob: vi.fn(async (): Promise<Blob | null> => null),
    convertDocxToHtml: vi.fn(async (_source: string | Blob) => '<p>converted</p>'),
}));

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock('../../../services/attachmentStore', () => ({
    hasInlineBytes: (a: Attachment) => a.dataUrl.startsWith('data:'),
    loadAttachmentBlob: mocks.loadAttachmentBlob,
    downloadAttachmentFile: vi.fn(),
}));
vi.mock('../../../utils/textExtraction', () => ({ convertDocxToHtml: mocks.convertDocxToHtml }));
vi.mock('../../Editor/EssayEditor', () => ({
    default: ({ content }: { content: string }) => <div data-testid="editor">{content}</div>,
}));
vi.mock('../../Editor/CommentableDocumentView', () => ({ default: () => null }));
vi.mock('../../../context/AppContext', () => ({
    useAssessment: () => ({ addDocumentMark: vi.fn() }),
    useRoster: () => ({ updateAttachmentCorrection: vi.fn() }),
}));

import AttachmentViewer from '../AttachmentViewer';

const stored = (mimeType: string, name: string): Attachment => ({
    id: name,
    name,
    mimeType,
    dataUrl: '',
    size: 3,
    addedAt: '2024-01-01T00:00:00Z',
    storagePath: `u/${name}`,
});

const { createObjectURL, revokeObjectURL } = URL;
const revoke = vi.fn();
beforeEach(() => {
    revoke.mockClear();
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:device-file'), revokeObjectURL: revoke });
});
afterEach(() => {
    Object.assign(URL, { createObjectURL, revokeObjectURL });
});

describe('AttachmentViewer with a file kept on the device', () => {
    it('frames a PDF through an object URL and revokes it when closed', async () => {
        mocks.loadAttachmentBlob.mockResolvedValue(new Blob(['%PDF'], { type: 'application/pdf' }));
        const { container, unmount } = render(<AttachmentViewer attachment={stored('application/pdf', 'essay.pdf')} />);

        await waitFor(() => expect(container.querySelector('iframe')).toHaveAttribute('src', 'blob:device-file'));

        unmount();
        expect(revoke).toHaveBeenCalledWith('blob:device-file');
    });

    it('reads an HTML essay from the file itself', async () => {
        mocks.loadAttachmentBlob.mockResolvedValue(new Blob(['<p>Mijn essay</p>'], { type: 'text/html' }));
        render(<AttachmentViewer attachment={stored('text/html', 'essay.html')} />);

        expect(await screen.findByTestId('editor')).toHaveTextContent('Mijn essay');
        expect(screen.queryByText(/Preview not available/)).toBeNull();
    });

    it('converts a Word document from its bytes, not from a data URL', async () => {
        const docx = new Blob(['docx'], { type: 'application/octet-stream' });
        mocks.loadAttachmentBlob.mockResolvedValue(docx);
        render(
            <AttachmentViewer
                attachment={stored(
                    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                    'essay.docx'
                )}
            />
        );

        expect(await screen.findByTestId('editor')).toHaveTextContent('converted');
        expect(await (mocks.convertDocxToHtml.mock.lastCall![0] as Blob).text()).toBe('docx');
    });
});
