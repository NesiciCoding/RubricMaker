import React from 'react';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import TemplateUploadModal from '../TemplateUploadModal';

const { mockFileToDataUrl, mockParseTemplateHeaders, mockParseStyleTemplate } = vi.hoisted(() => ({
    mockFileToDataUrl: vi.fn(),
    mockParseTemplateHeaders: vi.fn(),
    mockParseStyleTemplate: vi.fn(),
}));

vi.mock('../../../utils/fileToDataUrl', () => ({ fileToDataUrl: mockFileToDataUrl }));
vi.mock('../../../utils/docxTemplateExport', () => ({ parseTemplateHeaders: mockParseTemplateHeaders }));
vi.mock('../../../utils/docxStyleTemplate', () => ({ parseStyleTemplate: mockParseStyleTemplate }));

import enJson from '../../../locales/en.json';
const trGet = (path: string): string | undefined =>
    path.split('.').reduce<unknown>((o, k) => (o == null ? undefined : (o as Record<string, unknown>)[k]), enJson) as
        string | undefined;
vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: Record<string, unknown>) => {
            let k = key;
            if (opts && typeof opts.count === 'number') {
                const p = opts.count === 1 ? `${key}_one` : `${key}_other`;
                if (trGet(p) != null) k = p;
            }
            let out = trGet(k);
            if (out == null) return key;
            if (opts) for (const [kk, vv] of Object.entries(opts)) out = out.replaceAll(`{{${kk}}}`, String(vv));
            return out;
        },
        i18n: { language: 'en', changeLanguage: vi.fn() },
    }),
    Trans: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock('../../../utils/rubricImport', () => ({
    parseJsonToRubric: (...args: unknown[]) => mockParseJson(...args),
    parseDocxToRubric: (...args: unknown[]) => mockParseDocx(...args),
    parsePdfToRubric: (...args: unknown[]) => mockParsePdf(...args),
}));

const tableFile = new File(['docx-bytes'], 'template.docx', {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
});

// The real Radix Modal renders through a portal, so query the whole document.
function fileInput() {
    return document.querySelector('input[type="file"]') as HTMLInputElement;
}

function dropZone() {
    return screen.getByText('Drop .docx template here or click to browse');
}

describe('TemplateUploadModal', () => {
    const mockOnClose = vi.fn();
    const mockOnSave = vi.fn();

    beforeEach(() => {
        mockOnClose.mockClear();
        mockOnSave.mockClear();
        mockFileToDataUrl.mockReset();
        mockParseTemplateHeaders.mockReset();
        mockParseStyleTemplate.mockReset();
        mockFileToDataUrl.mockResolvedValue('data:application/octet-stream;base64,AA==');
    });

    it('switches between table and style kinds', () => {
        render(<TemplateUploadModal onClose={mockOnClose} onSave={mockOnSave} />);
        // Table kind is default → the Trans intro shows its children.
        expect(screen.getByText(/Upload a blank/)).toBeInTheDocument();
        fireEvent.click(screen.getByText('Essay / report style'));
        expect(
            screen.getByText(
                'Upload a blank .docx document \u2014 the app will read its heading and body font, then use those when exporting essays and period reports to Word.'
            )
        ).toBeInTheDocument();
        fireEvent.click(screen.getByText('Rubric table'));
        expect(screen.getByText(/Upload a blank/)).toBeInTheDocument();
    });

    it('rejects non-docx files', () => {
        render(<TemplateUploadModal onClose={mockOnClose} onSave={mockOnSave} />);
        fireEvent.change(fileInput(), {
            target: { files: [new File(['x'], 'notes.pdf', { type: 'application/pdf' })] },
        });
        expect(screen.getByText('Please upload a .docx (Word) file.')).toBeInTheDocument();
        expect(mockFileToDataUrl).not.toHaveBeenCalled();
    });

    it('parses a table template, autofills the name, and saves it', async () => {
        mockParseTemplateHeaders.mockResolvedValue({ levelHeaders: ['Excellent', 'Good'], headerColor: '#3b82f6' });
        render(<TemplateUploadModal onClose={mockOnClose} onSave={mockOnSave} />);
        fireEvent.change(fileInput(), { target: { files: [tableFile] } });

        expect(await screen.findByText(/2 levels detected/)).toBeInTheDocument();
        expect(screen.getByText('Excellent')).toBeInTheDocument();
        expect(screen.getByText('Good')).toBeInTheDocument();
        // Name auto-filled from the file name without the extension.
        expect(screen.getByDisplayValue('template')).toBeInTheDocument();

        fireEvent.click(screen.getByText('Save Template'));
        expect(mockOnSave).toHaveBeenCalledWith(
            expect.objectContaining({
                kind: 'table',
                name: 'template',
                levelHeaders: ['Excellent', 'Good'],
                headerColor: '#3b82f6',
            })
        );
    });

    it('saves with a user-provided name', async () => {
        mockParseTemplateHeaders.mockResolvedValue({ levelHeaders: ['A'], headerColor: '#000000' });
        render(<TemplateUploadModal onClose={mockOnClose} onSave={mockOnSave} />);
        fireEvent.change(fileInput(), { target: { files: [tableFile] } });
        fireEvent.change(await screen.findByDisplayValue('template'), { target: { value: 'School Rubric' } });
        fireEvent.click(screen.getByText('Save Template'));
        expect(mockOnSave).toHaveBeenCalledWith(expect.objectContaining({ name: 'School Rubric' }));
    });

    it('warns when no level headers are detected', async () => {
        mockParseTemplateHeaders.mockResolvedValue({ levelHeaders: [], headerColor: '#3b82f6' });
        render(<TemplateUploadModal onClose={mockOnClose} onSave={mockOnSave} />);
        fireEvent.change(fileInput(), { target: { files: [tableFile] } });
        expect(await screen.findByText(/0 levels detected/)).toBeInTheDocument();
        expect(screen.getByText(/No level headers detected/)).toBeInTheDocument();
    });

    it('switches files back to the drop zone after parsing', async () => {
        mockParseTemplateHeaders.mockResolvedValue({ levelHeaders: ['A'], headerColor: '#000000' });
        render(<TemplateUploadModal onClose={mockOnClose} onSave={mockOnSave} />);
        fireEvent.change(fileInput(), { target: { files: [tableFile] } });
        fireEvent.click(await screen.findByText('← Use a different file'));
        // Drop zone + kind toggle are back, and the drop zone click opens the file input.
        expect(dropZone()).toBeInTheDocument();
        fireEvent.click(dropZone());
        expect(screen.getByText('Rubric table')).toBeInTheDocument();
    });

    it('parses a style template with fonts and saves it', async () => {
        mockParseStyleTemplate.mockResolvedValue({ headingFont: 'Arial', bodyFont: 'Georgia' });
        render(<TemplateUploadModal onClose={mockOnClose} onSave={mockOnSave} />);
        fireEvent.click(screen.getByText('Essay / report style'));
        fireEvent.change(fileInput(), { target: { files: [tableFile] } });

        expect(await screen.findByText('Style parsed')).toBeInTheDocument();
        expect(screen.getByText(/Heading.*Arial.*Body.*Georgia/)).toBeInTheDocument();
        expect(screen.getByDisplayValue('template')).toBeInTheDocument();

        fireEvent.click(screen.getByText('Save Template'));
        expect(mockOnSave).toHaveBeenCalledWith(
            expect.objectContaining({
                kind: 'style',
                name: 'template',
                levelHeaders: [],
                headingFont: 'Arial',
                bodyFont: 'Georgia',
            })
        );
    });

    it('reports when a style template has no detected fonts', async () => {
        mockParseStyleTemplate.mockResolvedValue({});
        render(<TemplateUploadModal onClose={mockOnClose} onSave={mockOnSave} />);
        fireEvent.click(screen.getByText('Essay / report style'));
        fireEvent.change(fileInput(), { target: { files: [tableFile] } });
        const parsed = await screen.findByText('Style parsed');
        expect(parsed.parentElement!.textContent).toContain('No custom font detected \u2014 defaults will be used.');
    });

    it('falls back to the file name and default fonts in style summaries', async () => {
        // bodyFont set, headingFont unset → the summary shows the default heading font.
        mockParseStyleTemplate.mockResolvedValue({ bodyFont: 'Georgia' });
        render(<TemplateUploadModal onClose={mockOnClose} onSave={mockOnSave} />);
        fireEvent.click(screen.getByText('Essay / report style'));
        fireEvent.change(fileInput(), { target: { files: [tableFile] } });
        await screen.findByText('Style parsed');

        // The style name input is editable; clearing it makes the save fall back to the file name.
        const styleName = document.getElementById('style-template-name') as HTMLInputElement;
        fireEvent.change(styleName, { target: { value: '' } });
        fireEvent.click(screen.getByText('Save Template'));
        expect(mockOnSave).toHaveBeenCalledWith(
            expect.objectContaining({ kind: 'style', name: 'template', headingFont: undefined, bodyFont: 'Georgia' })
        );
    });

    it('switches files back after a style parse', async () => {
        mockParseStyleTemplate.mockResolvedValue({ headingFont: 'Arial' });
        render(<TemplateUploadModal onClose={mockOnClose} onSave={mockOnSave} />);
        fireEvent.click(screen.getByText('Essay / report style'));
        fireEvent.change(fileInput(), { target: { files: [tableFile] } });
        fireEvent.click(await screen.findByText('\u2190 Use a different file'));
        expect(dropZone()).toBeInTheDocument();
    });

    it('shows the loading state while parsing', async () => {
        let resolveData: (v: string) => void = () => undefined;
        mockFileToDataUrl.mockReturnValue(new Promise<string>((res) => (resolveData = res)));
        mockParseTemplateHeaders.mockResolvedValue({ levelHeaders: [], headerColor: '#3b82f6' });
        render(<TemplateUploadModal onClose={mockOnClose} onSave={mockOnSave} />);
        fireEvent.change(fileInput(), { target: { files: [tableFile] } });
        expect(screen.getByText('Extracting template headers…')).toBeInTheDocument();
        await act(async () => resolveData('data:application/octet-stream;base64,AA=='));
        expect(await screen.findByText(/0 levels detected/)).toBeInTheDocument();
    });

    it('shows the style loading state', async () => {
        let resolveData: (v: string) => void = () => undefined;
        mockFileToDataUrl.mockReturnValue(new Promise<string>((res) => (resolveData = res)));
        mockParseStyleTemplate.mockResolvedValue({ headingFont: 'Arial' });
        render(<TemplateUploadModal onClose={mockOnClose} onSave={mockOnSave} />);
        fireEvent.click(screen.getByText('Essay / report style'));
        fireEvent.change(fileInput(), { target: { files: [tableFile] } });
        expect(screen.getByText('Extracting template style\u2026')).toBeInTheDocument();
        await act(async () => resolveData('data:application/octet-stream;base64,AA=='));
        expect(await screen.findByText('Style parsed')).toBeInTheDocument();
    });

    it('surfaces parse errors, including non-Error rejections', async () => {
        mockParseTemplateHeaders.mockRejectedValue(new Error('boom'));
        const { unmount } = render(<TemplateUploadModal onClose={mockOnClose} onSave={mockOnSave} />);
        fireEvent.change(fileInput(), { target: { files: [tableFile] } });
        expect(await screen.findByText('Failed to parse template: boom')).toBeInTheDocument();
        unmount();

        mockParseStyleTemplate.mockRejectedValue('raw failure');
        render(<TemplateUploadModal onClose={mockOnClose} onSave={mockOnSave} />);
        fireEvent.click(screen.getByText('Essay / report style'));
        fireEvent.change(fileInput(), { target: { files: [tableFile] } });
        expect(await screen.findByText('Failed to parse template: Unknown error')).toBeInTheDocument();
    });

    it('drops a file onto the zone and ignores empty drops', async () => {
        mockParseTemplateHeaders.mockResolvedValue({ levelHeaders: ['A'], headerColor: '#000000' });
        render(<TemplateUploadModal onClose={mockOnClose} onSave={mockOnSave} />);

        fireEvent.dragOver(dropZone());
        fireEvent.dragLeave(dropZone());
        // Empty drop → nothing happens.
        fireEvent.drop(dropZone(), { dataTransfer: { files: [] } });
        expect(mockParseTemplateHeaders).not.toHaveBeenCalled();

        fireEvent.drop(dropZone(), { dataTransfer: { files: [tableFile] } });
        expect(await screen.findByText(/1 level detected/)).toBeInTheDocument();
    });

    it('ignores empty file selections on the input', () => {
        render(<TemplateUploadModal onClose={mockOnClose} onSave={mockOnSave} />);
        fireEvent.change(fileInput(), { target: { files: [] } });
        expect(mockFileToDataUrl).not.toHaveBeenCalled();
    });

    it('closes via the modal header button and the cancel button', () => {
        render(<TemplateUploadModal onClose={mockOnClose} onSave={mockOnSave} />);
        fireEvent.click(screen.getByLabelText('Close'));
        expect(mockOnClose).toHaveBeenCalledTimes(1);
        fireEvent.click(screen.getByText('Cancel'));
        expect(mockOnClose).toHaveBeenCalledTimes(2);
    });
});

// ─── Shared mocks ─────────────────────────────────────────────────────────────

const mockParseJson = vi.fn();

const mockParseDocx = vi.fn();

const mockParsePdf = vi.fn();

// FileReader mock used by TemplateUploadModal (reads file as data URL)
class MockFileReader {
    onload: ((e: { target: { result: string } }) => void) | null = null;
    onerror: ((e: unknown) => void) | null = null;
    readAsDataURL(_file: File) {
        setTimeout(() => {
            this.onload?.({ target: { result: 'data:application/octet-stream;base64,dGVzdA==' } });
        }, 0);
    }
}

// @ts-expect-error -- override global with mock in test environment
global.FileReader = MockFileReader;

function makeFile(name: string, type = 'application/octet-stream'): File {
    return new File(['content'], name, { type });
}

function simulateFileInput(input: HTMLInputElement, file: File) {
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    fireEvent.change(input);
}

// ─── TemplateUploadModal ──────────────────────────────────────────────────────

const parsedTemplate = {
    levelHeaders: ['Excellent', 'Good', 'Adequate'],
    headerColor: '#1e40af',
};

describe('TemplateUploadModal', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('renders upload drop zone initially', () => {
        render(<TemplateUploadModal onClose={vi.fn()} onSave={vi.fn()} />);
        expect(screen.getByText(/Drop .docx template here/i)).toBeInTheDocument();
    });

    it('shows error for non-.docx file', async () => {
        render(<TemplateUploadModal onClose={vi.fn()} onSave={vi.fn()} />);
        const input = document.querySelector('input[type="file"]') as HTMLInputElement;
        simulateFileInput(input, makeFile('template.pdf', 'application/pdf'));
        await waitFor(() => {
            expect(screen.getByText(/Please upload a .docx \(Word\) file/i)).toBeInTheDocument();
        });
    });

    it('parses .docx and shows success state', async () => {
        mockParseTemplateHeaders.mockResolvedValue(parsedTemplate);
        render(<TemplateUploadModal onClose={vi.fn()} onSave={vi.fn()} />);
        const input = document.querySelector('input[type="file"]') as HTMLInputElement;
        simulateFileInput(input, makeFile('template.docx'));
        await waitFor(() => {
            expect(screen.getByText(/Template parsed/i)).toBeInTheDocument();
        });
    });

    it('renders detected level headers as chips', async () => {
        mockParseTemplateHeaders.mockResolvedValue(parsedTemplate);
        render(<TemplateUploadModal onClose={vi.fn()} onSave={vi.fn()} />);
        const input = document.querySelector('input[type="file"]') as HTMLInputElement;
        simulateFileInput(input, makeFile('template.docx'));
        await waitFor(() => {
            expect(screen.getByText('Excellent')).toBeInTheDocument();
            expect(screen.getByText('Good')).toBeInTheDocument();
            expect(screen.getByText('Adequate')).toBeInTheDocument();
        });
    });

    it('shows warning when zero level headers detected', async () => {
        mockParseTemplateHeaders.mockResolvedValue({ levelHeaders: [], headerColor: '#000' });
        render(<TemplateUploadModal onClose={vi.fn()} onSave={vi.fn()} />);
        const input = document.querySelector('input[type="file"]') as HTMLInputElement;
        simulateFileInput(input, makeFile('template.docx'));
        await waitFor(() => {
            expect(screen.getByText(/No level headers detected/i)).toBeInTheDocument();
        });
    });

    it('pre-fills template name from file name', async () => {
        mockParseTemplateHeaders.mockResolvedValue(parsedTemplate);
        render(<TemplateUploadModal onClose={vi.fn()} onSave={vi.fn()} />);
        const input = document.querySelector('input[type="file"]') as HTMLInputElement;
        simulateFileInput(input, makeFile('school-rubric.docx'));
        await waitFor(() => {
            const nameInput = screen.getByPlaceholderText(/School Rubric Template/i) as HTMLInputElement;
            expect(nameInput.value).toBe('school-rubric');
        });
    });

    it('template name input is editable', async () => {
        mockParseTemplateHeaders.mockResolvedValue(parsedTemplate);
        render(<TemplateUploadModal onClose={vi.fn()} onSave={vi.fn()} />);
        const input = document.querySelector('input[type="file"]') as HTMLInputElement;
        simulateFileInput(input, makeFile('template.docx'));
        await waitFor(() => screen.getByText(/Template parsed/i));
        const nameInput = screen.getByPlaceholderText(/School Rubric Template/i) as HTMLInputElement;
        fireEvent.change(nameInput, { target: { value: 'My Custom Template' } });
        expect(nameInput.value).toBe('My Custom Template');
    });

    it('"Use a different file" resets to upload state', async () => {
        mockParseTemplateHeaders.mockResolvedValue(parsedTemplate);
        render(<TemplateUploadModal onClose={vi.fn()} onSave={vi.fn()} />);
        const input = document.querySelector('input[type="file"]') as HTMLInputElement;
        simulateFileInput(input, makeFile('template.docx'));
        await waitFor(() => screen.getByText(/Template parsed/i));
        fireEvent.click(screen.getByRole('button', { name: /Use a different file/i }));
        expect(screen.getByText(/Drop .docx template here/i)).toBeInTheDocument();
    });

    it('"Save Template" calls onSave with correct data', async () => {
        const onSave = vi.fn();
        mockParseTemplateHeaders.mockResolvedValue(parsedTemplate);
        render(<TemplateUploadModal onClose={vi.fn()} onSave={onSave} />);
        const input = document.querySelector('input[type="file"]') as HTMLInputElement;
        simulateFileInput(input, makeFile('template.docx'));
        await waitFor(() => screen.getByText(/Template parsed/i));
        fireEvent.click(screen.getByRole('button', { name: /Save Template/i }));
        expect(onSave).toHaveBeenCalledWith(
            expect.objectContaining({
                levelHeaders: parsedTemplate.levelHeaders,
                headerColor: parsedTemplate.headerColor,
            })
        );
    });

    it('shows parse error when parseTemplateHeaders throws', async () => {
        mockParseTemplateHeaders.mockRejectedValue(new Error('corrupt file'));
        render(<TemplateUploadModal onClose={vi.fn()} onSave={vi.fn()} />);
        const input = document.querySelector('input[type="file"]') as HTMLInputElement;
        simulateFileInput(input, makeFile('template.docx'));
        await waitFor(() => {
            expect(screen.getByText(/Failed to parse template: corrupt file/i)).toBeInTheDocument();
        });
    });

    it('cancel button calls onClose', () => {
        const onClose = vi.fn();
        render(<TemplateUploadModal onClose={onClose} onSave={vi.fn()} />);
        fireEvent.click(screen.getByRole('button', { name: /cancel/i }));
        expect(onClose).toHaveBeenCalled();
    });

    it('drag-over/drag-leave do not crash', () => {
        render(<TemplateUploadModal onClose={vi.fn()} onSave={vi.fn()} />);
        const dropZone = screen.getByText(/Drop .docx template here/i).closest('div[style]') as HTMLElement;
        fireEvent.dragOver(dropZone, { preventDefault: () => {} });
        fireEvent.dragLeave(dropZone);
        expect(screen.getByText(/Drop .docx template here/i)).toBeInTheDocument();
    });
});
