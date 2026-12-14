import React from 'react';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import ImportRubricModal from '../ImportRubricModal';
import type { ParsedRubric } from '../../../utils/rubricImport';

import enJson from '../../../locales/en.json';
const trGet = (path: string): string | undefined =>
    path.split('.').reduce<unknown>((o, k) => (o == null ? undefined : (o as Record<string, unknown>)[k]), enJson) as
        string | undefined;
// The two suites in this file mock some modules differently: each such mock reads its exports from the
// suite that is running, which `mockSide.extra` names.
const mockSide = vi.hoisted(() => {
    const side = {
        extra: false,
        async pick(
            importOriginal: <T = unknown>() => Promise<T>,
            base: (importOriginal: <T = unknown>() => Promise<T>) => unknown,
            extra: (importOriginal: <T = unknown>() => Promise<T>) => unknown
        ) {
            const modules = [await base(importOriginal), await extra(importOriginal)] as Record<string, unknown>[];
            const out: Record<string, unknown> = {};
            for (const key of new Set(modules.flatMap((m) => Object.keys(m))))
                Object.defineProperty(out, key, { enumerable: true, get: () => modules[side.extra ? 1 : 0][key] });
            return out;
        },
    };
    return side;
});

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

const mocks = vi.hoisted(() => ({
    parseDocxToRubric: vi.fn(),
    parsePdfToRubric: vi.fn(),
    parseJsonToRubric: vi.fn(),
}));

vi.mock('../../../utils/rubricImport', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        () => ({
            parseDocxToRubric: mocks.parseDocxToRubric,
            parsePdfToRubric: mocks.parsePdfToRubric,
            parseJsonToRubric: mocks.parseJsonToRubric,
        }),
        () => ({
            parseJsonToRubric: (...args: unknown[]) => mockParseJson(...args),
            parseDocxToRubric: (...args: unknown[]) => mockParseDocx(...args),
            parsePdfToRubric: (...args: unknown[]) => mockParsePdf(...args),
        })
    )
);

beforeEach(() => {
    mockSide.extra = false;
});

const level = (id: string, label: string, description: string) => ({
    id,
    label,
    minPoints: 0,
    maxPoints: 4,
    description,
    subItems: [],
});

const parsed: ParsedRubric = {
    name: 'My Rubric',
    subject: 'English',
    description: '',
    confidence: 'high',
    warnings: [{ key: 'importRubric.warn_one_level' }],
    criteria: [
        {
            id: 'c1',
            title: 'Task completion',
            description: '',
            weight: 50,
            levels: [level('l1', 'Excellent', 'Fully completes the task'), level('l2', 'Poor', '')],
        },
        {
            id: 'c2',
            title: 'Grammar',
            description: '',
            weight: 50,
            levels: [level('l1', 'Excellent', 'Accurate grammar'), level('l2', 'Poor', 'Many errors')],
        },
    ],
};

const empty: ParsedRubric = {
    name: '',
    subject: '',
    description: '',
    confidence: 'low',
    warnings: [],
    criteria: [],
};

const docxFile = new File(['x'], 'essay-rubric.docx', {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
});
const pdfFile = new File(['x'], 'rubric.pdf', { type: 'application/pdf' });
const jsonFile = new File(['{}'], 'rubric.json', { type: 'application/json' });

function dropZone() {
    return screen.getByText('Drop a file here or click to browse').closest('div') as HTMLElement;
}

function fileInput() {
    return document.querySelector('input[type="file"]') as HTMLInputElement;
}

beforeEach(() => {
    mocks.parseDocxToRubric.mockResolvedValue(parsed);
    mocks.parsePdfToRubric.mockResolvedValue(parsed);
    mocks.parseJsonToRubric.mockResolvedValue(parsed);
});

afterEach(() => {
    vi.clearAllMocks();
});

describe('ImportRubricModal', () => {
    it('parses a docx via drag-and-drop and imports it with edited metadata', async () => {
        const onImport = vi.fn();
        const { unmount } = render(<ImportRubricModal onClose={vi.fn()} onImport={onImport} />);

        fireEvent.dragOver(dropZone());
        expect(screen.getByText('Accepts .docx (Word), .pdf, and .json files')).toBeInTheDocument();
        // empty drop → no-op, drag leave clears the highlight
        fireEvent.drop(dropZone(), { dataTransfer: { files: [] } });
        fireEvent.dragLeave(dropZone());
        fireEvent.drop(dropZone(), { dataTransfer: { files: [docxFile] } });

        // preview stage
        expect(await screen.findByText('Detection quality: high')).toBeInTheDocument();
        expect(screen.getByText(/2 criteria,/)).toBeInTheDocument();
        expect(screen.getByText(/2 levels detected/)).toBeInTheDocument();
        // high confidence → no edit hint
        expect(screen.queryByText(' You can edit all fields after importing.')).not.toBeInTheDocument();
        expect(screen.getByText(/Only one level was detected/)).toBeInTheDocument();
        expect((screen.getByPlaceholderText('e.g. Essay Rubric') as HTMLInputElement).value).toBe('My Rubric');
        expect((screen.getByPlaceholderText('e.g. English') as HTMLInputElement).value).toBe('English');
        // table preview with description fallback
        expect(screen.getByText('Task completion')).toBeInTheDocument();
        expect(screen.getByText('Fully completes the task')).toBeInTheDocument();
        expect(screen.getByText('—')).toBeInTheDocument();
        expect(screen.getByText('Excellent')).toBeInTheDocument();
        expect(screen.getByText('Poor')).toBeInTheDocument();

        fireEvent.change(screen.getByPlaceholderText('e.g. Essay Rubric'), { target: { value: 'Renamed' } });
        fireEvent.click(screen.getByRole('button', { name: /Create Rubric/ }));
        expect(onImport).toHaveBeenCalledWith({ ...parsed, name: 'Renamed', subject: 'English' });
        unmount();
    });

    it('ignores empty drops and empty input changes', () => {
        const { unmount } = render(<ImportRubricModal onClose={vi.fn()} onImport={vi.fn()} />);
        // drop and change with no files exercise both `if (file)` false arms
        fireEvent.drop(dropZone(), { dataTransfer: { files: [] } });
        fireEvent.change(fileInput(), { target: { files: undefined } });
        expect(screen.getByText('Drop a file here or click to browse')).toBeInTheDocument();
        unmount();
    });

    it('parses pdf and json through the file input with name fallbacks', async () => {
        const onImport = vi.fn();
        const r1 = render(<ImportRubricModal onClose={vi.fn()} onImport={onImport} />);
        const clickSpy = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
        fireEvent.click(dropZone());
        expect(clickSpy).toHaveBeenCalled();

        mocks.parsePdfToRubric.mockResolvedValue(parsed);
        fireEvent.change(fileInput(), { target: { files: [pdfFile] } });
        expect(await screen.findByText('Detection quality: high')).toBeInTheDocument();
        // footer "try another file" returns to upload
        fireEvent.click(screen.getByText('← Try Another File'));
        expect(screen.getByText('Drop a file here or click to browse')).toBeInTheDocument();
        r1.unmount();

        // json with empty name/subject → file-name fallback + imported fallback name
        const r2 = render(<ImportRubricModal onClose={vi.fn()} onImport={onImport} />);
        mocks.parseJsonToRubric.mockResolvedValue({ ...empty, criteria: parsed.criteria });
        fireEvent.change(fileInput(), { target: { files: [jsonFile] } });
        expect(await screen.findByText('Detection quality: low')).toBeInTheDocument();
        // low confidence → edit hint + singular/plural arms
        expect(screen.getByText(/ You can edit all fields after importing./)).toBeInTheDocument();
        expect(screen.getByText(/2 criteria,/)).toBeInTheDocument();
        expect((screen.getByPlaceholderText('e.g. Essay Rubric') as HTMLInputElement).value).toBe('rubric');
        expect((screen.getByPlaceholderText('e.g. English') as HTMLInputElement).value).toBe('');

        fireEvent.change(screen.getByPlaceholderText('e.g. Essay Rubric'), { target: { value: '' } });
        fireEvent.change(screen.getByPlaceholderText('e.g. English'), { target: { value: 'Dutch' } });
        fireEvent.click(screen.getByRole('button', { name: /Create Rubric/ }));
        expect(onImport).toHaveBeenCalledWith({
            ...empty,
            criteria: parsed.criteria,
            // The empty name is passed through; RubricList supplies the translated fallback.
            name: '',
            subject: 'Dutch',
        });
        r2.unmount();
    });

    it('rejects invalid extensions and surfaces parse failures', async () => {
        const r1 = render(<ImportRubricModal onClose={vi.fn()} onImport={vi.fn()} />);
        fireEvent.change(fileInput(), {
            target: { files: [new File(['x'], 'notes.txt', { type: 'text/plain' })] },
        });
        expect(screen.getByText('Please upload a .docx, .pdf, or .json file.')).toBeInTheDocument();
        r1.unmount();

        const r2 = render(<ImportRubricModal onClose={vi.fn()} onImport={vi.fn()} />);
        mocks.parseDocxToRubric.mockRejectedValueOnce(new Error('corrupt file'));
        fireEvent.change(fileInput(), { target: { files: [docxFile] } });
        expect(await screen.findByText('Failed to parse file: corrupt file')).toBeInTheDocument();
        r2.unmount();

        const r3 = render(<ImportRubricModal onClose={vi.fn()} onImport={vi.fn()} />);
        mocks.parseJsonToRubric.mockRejectedValueOnce('boom');
        fireEvent.change(fileInput(), { target: { files: [jsonFile] } });
        expect(await screen.findByText('Failed to parse file: Unknown error')).toBeInTheDocument();
        r3.unmount();
    });

    it('shows the parsing stage and the empty-structure state', async () => {
        let resolveDocx: (v: ParsedRubric) => void = () => undefined;
        mocks.parseDocxToRubric.mockReturnValueOnce(
            new Promise<ParsedRubric>((res) => {
                resolveDocx = res;
            })
        );
        const { unmount } = render(<ImportRubricModal onClose={vi.fn()} onImport={vi.fn()} />);

        fireEvent.drop(dropZone(), { dataTransfer: { files: [docxFile] } });
        expect(screen.getByText('Parsing file…')).toBeInTheDocument();
        expect(screen.queryByText('Drop a file here or click to browse')).not.toBeInTheDocument();

        await act(async () => resolveDocx(empty));
        // empty criteria → banner with 0 levels + empty state
        expect(screen.getByText(/0 levels detected/)).toBeInTheDocument();
        expect(screen.getByText('No rubric structure detected. Try a different file.')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /Create Rubric/ })).not.toBeInTheDocument();

        fireEvent.click(screen.getByText('Try Another File'));
        expect(screen.getByText('Drop a file here or click to browse')).toBeInTheDocument();
        unmount();
    });

    it('closes via cancel and X, and handles singular criteria', async () => {
        const onClose = vi.fn();
        const r1 = render(<ImportRubricModal onClose={onClose} onImport={vi.fn()} />);
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(onClose).toHaveBeenCalledTimes(1);
        r1.unmount();

        const r2 = render(<ImportRubricModal onClose={onClose} onImport={vi.fn()} />);
        fireEvent.click(screen.getByRole('button', { name: 'Close' }));
        expect(onClose).toHaveBeenCalledTimes(2);
        r2.unmount();

        // medium confidence with a single criterion → singular label
        const r3 = render(<ImportRubricModal onClose={vi.fn()} onImport={vi.fn()} />);
        mocks.parsePdfToRubric.mockResolvedValue({
            ...parsed,
            name: '',
            confidence: 'medium',
            criteria: [parsed.criteria[0]],
        });
        fireEvent.change(fileInput(), { target: { files: [pdfFile] } });
        expect(await screen.findByText(/1 criterion,/)).toBeInTheDocument();
        expect(screen.getByText(/ You can edit all fields after importing./)).toBeInTheDocument();
        expect(screen.getByText('Detection quality: medium')).toBeInTheDocument();
        r3.unmount();
    });
});

describe('ImportRubricModal dropzone keyboard access (#703)', () => {
    it('is a focusable button that opens the file picker with Enter and Space', () => {
        render(<ImportRubricModal onClose={vi.fn()} onImport={vi.fn()} />);
        const dropzone = screen.getByRole('button', { name: new RegExp(trGet('importRubric.dropzone')!) });
        expect(dropzone).toHaveAttribute('tabindex', '0');
        const input = document.querySelector('input[type="file"]') as HTMLInputElement;
        const click = vi.spyOn(input, 'click').mockImplementation(() => {});
        fireEvent.keyDown(dropzone, { key: 'Enter' });
        fireEvent.keyDown(dropzone, { key: ' ' });
        fireEvent.keyDown(dropzone, { key: 'a' });
        expect(click).toHaveBeenCalledTimes(2);
    });
});

describe('ImportRubricModal — tiered sheet', () => {
    it('previews a recognised tiered sheet as its sheet, a column per tier', async () => {
        const { sheetRubric } = await import('../../../test-utils/tieredSheetRubric');
        const rubric = sheetRubric();
        const onImport = vi.fn();
        mocks.parseDocxToRubric.mockResolvedValue({
            name: rubric.name,
            subject: '',
            description: '',
            criteria: rubric.criteria,
            confidence: 'high',
            warnings: [],
            format: rubric.format,
            tiered: rubric.tiered,
        } satisfies ParsedRubric);
        render(<ImportRubricModal onClose={vi.fn()} onImport={onImport} />);
        fireEvent.drop(dropZone(), { dataTransfer: { files: [docxFile] } });

        expect(
            await screen.findByText(/Recognised as a tiered rubric: 3 tiers, 3 bands and 95 statements/)
        ).toBeInTheDocument();
        expect(screen.getAllByRole('heading', { name: 'Havo' })).toHaveLength(rubric.criteria.length);
        expect(screen.getByRole('heading', { name: rubric.criteria[0].title })).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: /Create Rubric/ }));
        expect(onImport).toHaveBeenCalledWith(expect.objectContaining({ tiered: rubric.tiered }));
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

// ─── ImportRubricModal ────────────────────────────────────────────────────────

const parsedRubric = {
    name: 'My Rubric',
    subject: 'English',
    confidence: 'high' as const,
    warnings: [],
    criteria: [
        {
            id: 'c1',
            title: 'Criterion 1',
            description: '',
            weight: 100,
            levels: [
                { id: 'l1', label: 'Excellent', minPoints: 90, maxPoints: 100, description: 'Great', subItems: [] },
            ],
        },
    ],
};

describe('ImportRubricModal', () => {
    mockSide.extra = true;

    beforeEach(() => {
        mockSide.extra = true;
    });

    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('renders upload stage with drop area initially', () => {
        render(<ImportRubricModal onClose={vi.fn()} onImport={vi.fn()} />);
        expect(screen.getByText(/Drop a file here/i)).toBeInTheDocument();
    });

    it('shows stage indicator labels', () => {
        render(<ImportRubricModal onClose={vi.fn()} onImport={vi.fn()} />);
        expect(screen.getByText('Upload')).toBeInTheDocument();
        expect(screen.getByText('Parsing')).toBeInTheDocument();
        expect(screen.getByText('Preview')).toBeInTheDocument();
    });

    it('shows error for unsupported file type', async () => {
        render(<ImportRubricModal onClose={vi.fn()} onImport={vi.fn()} />);
        const input = document.querySelector('input[type="file"]') as HTMLInputElement;
        simulateFileInput(input, makeFile('rubric.txt', 'text/plain'));
        await waitFor(() => {
            expect(screen.getByText(/Please upload a .docx, .pdf, or .json file/i)).toBeInTheDocument();
        });
    });

    it('parses JSON file and transitions to preview stage', async () => {
        mockParseJson.mockResolvedValue(parsedRubric);
        render(<ImportRubricModal onClose={vi.fn()} onImport={vi.fn()} />);
        const input = document.querySelector('input[type="file"]') as HTMLInputElement;
        simulateFileInput(input, makeFile('rubric.json', 'application/json'));
        await waitFor(() => {
            expect(screen.getByText(/Detection quality: high/i)).toBeInTheDocument();
        });
        expect(mockParseJson).toHaveBeenCalled();
    });

    it('parses DOCX file and transitions to preview stage', async () => {
        mockParseDocx.mockResolvedValue(parsedRubric);
        render(<ImportRubricModal onClose={vi.fn()} onImport={vi.fn()} />);
        const input = document.querySelector('input[type="file"]') as HTMLInputElement;
        simulateFileInput(input, makeFile('rubric.docx'));
        await waitFor(() => {
            expect(screen.getByText(/Detection quality: high/i)).toBeInTheDocument();
        });
    });

    it('parses PDF file and transitions to preview stage', async () => {
        mockParsePdf.mockResolvedValue(parsedRubric);
        render(<ImportRubricModal onClose={vi.fn()} onImport={vi.fn()} />);
        const input = document.querySelector('input[type="file"]') as HTMLInputElement;
        simulateFileInput(input, makeFile('rubric.pdf', 'application/pdf'));
        await waitFor(() => {
            expect(screen.getByText(/Detection quality: high/i)).toBeInTheDocument();
        });
    });

    it('shows parse error and returns to upload stage on failure', async () => {
        mockParseJson.mockRejectedValue(new Error('bad file'));
        render(<ImportRubricModal onClose={vi.fn()} onImport={vi.fn()} />);
        const input = document.querySelector('input[type="file"]') as HTMLInputElement;
        simulateFileInput(input, makeFile('rubric.json', 'application/json'));
        await waitFor(() => {
            expect(screen.getByText(/Failed to parse file: bad file/i)).toBeInTheDocument();
        });
        expect(screen.getByText(/Drop a file here/i)).toBeInTheDocument();
    });

    it('preview shows criteria count and level count', async () => {
        mockParseJson.mockResolvedValue(parsedRubric);
        render(<ImportRubricModal onClose={vi.fn()} onImport={vi.fn()} />);
        const input = document.querySelector('input[type="file"]') as HTMLInputElement;
        simulateFileInput(input, makeFile('rubric.json', 'application/json'));
        await waitFor(() => {
            expect(screen.getByText(/1 criterion/i)).toBeInTheDocument();
        });
    });

    it('preview pre-fills name from parsed rubric', async () => {
        mockParseJson.mockResolvedValue(parsedRubric);
        render(<ImportRubricModal onClose={vi.fn()} onImport={vi.fn()} />);
        const input = document.querySelector('input[type="file"]') as HTMLInputElement;
        simulateFileInput(input, makeFile('rubric.json', 'application/json'));
        await waitFor(() => {
            const nameInput = screen.getByPlaceholderText(/Essay Rubric/i) as HTMLInputElement;
            expect(nameInput.value).toBe('My Rubric');
        });
    });

    it('editing name field updates the value', async () => {
        mockParseJson.mockResolvedValue(parsedRubric);
        render(<ImportRubricModal onClose={vi.fn()} onImport={vi.fn()} />);
        const input = document.querySelector('input[type="file"]') as HTMLInputElement;
        simulateFileInput(input, makeFile('rubric.json', 'application/json'));
        await waitFor(() => screen.getByText(/Detection quality/i));
        const nameInput = screen.getByPlaceholderText(/Essay Rubric/i) as HTMLInputElement;
        fireEvent.change(nameInput, { target: { value: 'Updated Name' } });
        expect(nameInput.value).toBe('Updated Name');
    });

    it('"Try Another File" resets to upload stage', async () => {
        mockParseJson.mockResolvedValue(parsedRubric);
        render(<ImportRubricModal onClose={vi.fn()} onImport={vi.fn()} />);
        const input = document.querySelector('input[type="file"]') as HTMLInputElement;
        simulateFileInput(input, makeFile('rubric.json', 'application/json'));
        await waitFor(() => screen.getByText(/Detection quality/i));
        fireEvent.click(screen.getByRole('button', { name: /Try Another File/i }));
        expect(screen.getByText(/Drop a file here/i)).toBeInTheDocument();
    });

    it('"Create Rubric" calls onImport with parsed data', async () => {
        const onImport = vi.fn();
        mockParseJson.mockResolvedValue(parsedRubric);
        render(<ImportRubricModal onClose={vi.fn()} onImport={onImport} />);
        const input = document.querySelector('input[type="file"]') as HTMLInputElement;
        simulateFileInput(input, makeFile('rubric.json', 'application/json'));
        await waitFor(() => screen.getByText(/Detection quality/i));
        fireEvent.click(screen.getByRole('button', { name: /Create Rubric/i }));
        expect(onImport).toHaveBeenCalledWith(
            expect.objectContaining({
                name: 'My Rubric',
                subject: 'English',
                criteria: parsedRubric.criteria,
            })
        );
    });

    it('shows warnings from parsed rubric', async () => {
        mockParseJson.mockResolvedValue({
            ...parsedRubric,
            confidence: 'medium',
            warnings: [{ key: 'importRubric.warn_one_level' }],
        });
        render(<ImportRubricModal onClose={vi.fn()} onImport={vi.fn()} />);
        const input = document.querySelector('input[type="file"]') as HTMLInputElement;
        simulateFileInput(input, makeFile('rubric.json', 'application/json'));
        await waitFor(() => {
            expect(screen.getByText(/Only one level was detected/)).toBeInTheDocument();
        });
    });

    it('shows empty-criteria fallback when no criteria detected', async () => {
        mockParseJson.mockResolvedValue({ ...parsedRubric, criteria: [] });
        render(<ImportRubricModal onClose={vi.fn()} onImport={vi.fn()} />);
        const input = document.querySelector('input[type="file"]') as HTMLInputElement;
        simulateFileInput(input, makeFile('rubric.json', 'application/json'));
        await waitFor(() => {
            expect(screen.getByText(/No rubric structure detected/i)).toBeInTheDocument();
        });
    });

    it('close button calls onClose', () => {
        const onClose = vi.fn();
        render(<ImportRubricModal onClose={onClose} onImport={vi.fn()} />);
        fireEvent.click(screen.getByRole('button', { name: /cancel/i }));
        expect(onClose).toHaveBeenCalled();
    });

    it('drag-over changes border color (dragging state)', () => {
        render(<ImportRubricModal onClose={vi.fn()} onImport={vi.fn()} />);
        const dropZone = screen.getByText(/Drop a file here/i).closest('div[style]') as HTMLElement;
        fireEvent.dragOver(dropZone, { preventDefault: () => {} });
        // dragging state set — no crash and drop zone still present
        expect(screen.getByText(/Drop a file here/i)).toBeInTheDocument();
        fireEvent.dragLeave(dropZone);
    });
});
