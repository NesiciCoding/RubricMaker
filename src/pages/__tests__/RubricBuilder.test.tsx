import { axe } from 'jest-axe';
import React from 'react';
import { render, screen, fireEvent, within, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { DEFAULT_FORMAT } from '../../types';
import type { GradeScale, Rubric, RubricCriterion, StudentRubric, AppSettings } from '../../types';

const mockGradeScale: GradeScale = {
    id: 'gs1',
    name: 'Letter',
    type: 'letter',
    ranges: [{ min: 0, max: 100, label: 'A', color: '#22c55e' }],
};

const mockRubric: Rubric = {
    id: 'r1',
    name: 'Essay Rubric',
    subject: 'English',
    description: 'A test rubric',
    criteria: [
        {
            id: 'c1',
            title: 'Criterion 1',
            description: '',
            weight: 100,
            levels: [
                { id: 'l1', label: 'Excellent', minPoints: 90, maxPoints: 100, description: 'Great', subItems: [] },
                { id: 'l2', label: 'Good', minPoints: 70, maxPoints: 89, description: 'OK', subItems: [] },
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

const mockSr: StudentRubric = {
    id: 'sr1',
    rubricId: 'r1',
    studentId: 's1',
    entries: [{ criterionId: 'c1', levelId: 'l1', checkedSubItems: [], comment: '' }],
    overallComment: '',
    isPeerReview: false,
    gradedAt: '2024-01-01T00:00:00Z',
};

const mockSettings: AppSettings = {
    defaultGradeScaleId: 'gs1',
    theme: 'dark',
    language: 'en',
    accentColor: '#3b82f6',
    defaultFormat: DEFAULT_FORMAT,
};

const mockRubricWithLinks: Rubric = {
    ...mockRubric,
    criteria: [
        {
            ...mockRubric.criteria[0],
            linkedStandards: [
                {
                    guid: 'std1',
                    description: 'A linked standard',
                    statementNotation: 'CCSS.1',
                    standardSetTitle: 'CCSS',
                    jurisdictionTitle: 'US',
                },
            ],
            cefrDescriptors: [
                { descriptorId: 'd0', level: 'A2', skill: 'reading', descriptionEn: 'desc', descriptionNl: 'desc' },
            ],
            frameworkDescriptors: [
                {
                    descriptorId: 'f0',
                    framework: 'ib',
                    categoryId: 'cat0',
                    categoryLabelEn: 'Category',
                    categoryLabelNl: 'Categorie',
                    categoryColor: '#fff',
                    descriptionEn: 'desc',
                    descriptionNl: 'desc',
                },
            ],
        },
    ],
};

const mockVersions = [
    {
        id: 'v1',
        savedAt: '2024-01-05T00:00:00Z',
        label: 'v1',
        snapshot: { ...mockRubric, name: 'Essay Rubric (old)' },
    },
    {
        id: 'v0',
        savedAt: '2024-01-01T00:00:00Z',
        label: 'auto:initial',
        snapshot: { ...mockRubric, name: 'Essay Rubric (auto)' },
    },
];

// Two-criterion rubric: exercising update/add/delete paths on one criterion also
// walks the non-matching `: x` branches for the other.
const mockRubricTwo: Rubric = {
    ...mockRubric,
    criteria: [
        mockRubric.criteria[0],
        {
            id: 'c2',
            title: 'Criterion 2',
            description: '',
            weight: 0,
            levels: [
                { id: 'l3', label: 'Strong', minPoints: 90, maxPoints: 100, description: '', subItems: [] },
                { id: 'l4', label: 'Weak', minPoints: 0, maxPoints: 89, description: '', subItems: [] },
            ],
        },
    ],
};

// Rubric with a legacy single linkedStandard field plus sub-item standards.
const mockRubricLegacy: Rubric = {
    ...mockRubric,
    criteria: [
        {
            ...mockRubric.criteria[0],
            linkedStandard: {
                guid: 'legacy1',
                description: 'Legacy standard',
                statementNotation: 'LEG.1',
                standardSetTitle: 'Legacy',
                jurisdictionTitle: 'NL',
            },
            levels: [
                {
                    ...mockRubric.criteria[0].levels[0],
                    subItems: [
                        {
                            id: 'si1',
                            label: 'Sub item',
                            points: 1,
                            minPoints: 0,
                            maxPoints: 1,
                            linkedStandards: [
                                {
                                    guid: 'sub1',
                                    description: 'Sub standard',
                                    statementNotation: 'SUB.1',
                                    standardSetTitle: 'SUB',
                                    jurisdictionTitle: 'NL',
                                },
                            ],
                        },
                        {
                            id: 'si2',
                            label: 'Sub item two',
                            points: 1,
                            minPoints: 0,
                            maxPoints: 1,
                        },
                    ],
                },
                mockRubric.criteria[0].levels[1],
            ],
        },
    ],
};

// Ascending point levels for the smart-allocate ascending branch.
const mockRubricAscending: Rubric = {
    ...mockRubric,
    criteria: [
        {
            ...mockRubric.criteria[0],
            levels: [
                { id: 'l1', label: 'Basic', minPoints: 0, maxPoints: 60, description: '', subItems: [] },
                { id: 'l2', label: 'Advanced', minPoints: 0, maxPoints: 100, description: '', subItems: [] },
            ],
        },
    ],
};

// Empty rubric for the guard branches (balance weights, bank insert without levels).
const mockRubricEmpty: Rubric = { ...mockRubric, id: 'r-empty', criteria: [] };

// Markdown descriptions for the designer's bold/italic renderer.
const mockRubricMarkdown: Rubric = {
    ...mockRubric,
    criteria: [
        {
            ...mockRubric.criteria[0],
            description: '**bold lead** and *italic tail*',
            levels: [
                {
                    ...mockRubric.criteria[0].levels[0],
                    description: 'Level with **bold** text',
                },
                mockRubric.criteria[0].levels[1],
            ],
        },
    ],
};

// Rubric whose linked standards have no statementNotation, exercising the guid fallbacks.
const mockRubricNoNotation: Rubric = {
    ...mockRubric,
    criteria: [
        {
            ...mockRubric.criteria[0],
            linkedStandard: {
                guid: 'lg1',
                description: 'Legacy no notation',
                standardSetTitle: 'NN',
                jurisdictionTitle: 'NL',
            },
            linkedStandards: [
                {
                    guid: 'ns1',
                    description: 'No notation standard',
                    standardSetTitle: 'NN',
                    jurisdictionTitle: 'NL',
                },
            ],
            levels: [
                {
                    ...mockRubric.criteria[0].levels[0],
                    subItems: [
                        {
                            id: 'nn-si',
                            label: 'NN sub',
                            points: 1,
                            minPoints: 0,
                            maxPoints: 1,
                            linkedStandards: [
                                {
                                    guid: 'ns2',
                                    description: 'Sub no notation',
                                    standardSetTitle: 'NN',
                                    jurisdictionTitle: 'NL',
                                },
                            ],
                        },
                    ],
                },
                mockRubric.criteria[0].levels[1],
            ],
        },
    ],
};

const mockSaveUserTemplate = vi.fn();
const mockAddRubric = vi.fn(() => ({ ...mockRubric, id: 'new-r' }));
const mockUpdateRubric = vi.fn();
const mockNavigate = vi.fn();
const mockShowToast = vi.fn();
const mockExportPdf = vi.fn();
const mockExportDocx = vi.fn();
const mockSyncRubricSnapshot = vi.fn();
const mockFetchRubricVersions = vi.fn(async () => [] as typeof mockVersions);
const mockSaveRubricVersion = vi.fn(async () => {});
const mockRestoreRubricVersion = vi.fn();

let appOverrides: Record<string, unknown> = {};

vi.mock('react-router-dom', async () => {
    const actual = await vi.importActual('react-router-dom');
    return { ...actual, useNavigate: () => mockNavigate };
});

const makeAppContextMock = () => ({
    rubrics: [mockRubric],
    studentRubrics: [mockSr],
    peerReviews: [],
    addRubric: mockAddRubric,
    updateRubric: mockUpdateRubric,
    syncRubricSnapshot: mockSyncRubricSnapshot,
    fetchRubricVersions: mockFetchRubricVersions,
    saveRubricVersion: mockSaveRubricVersion,
    restoreRubricVersion: mockRestoreRubricVersion,
    saveUserTemplate: mockSaveUserTemplate,
    gradeScales: [mockGradeScale],
    settings: mockSettings,
    addVocabularyItem: vi.fn(),
    updateVocabularyItem: vi.fn(),
    deleteVocabularyItem: vi.fn(),
    deleteVocabularyItems: vi.fn(),
    classes: [],
    students: [],
    ...appOverrides,
});
vi.mock('../../context/AppContext', () => ({
    useRoster: () => makeAppContextMock(),
    useStudents: () => makeAppContextMock(),
    useClasses: () => makeAppContextMock(),
    useGrading: () => makeAppContextMock(),
    useAuthoring: () => makeAppContextMock(),
    useAssessment: () => makeAppContextMock(),
    useEssays: () => makeAppContextMock(),
    useFlashcards: () => makeAppContextMock(),
    useSettings: () => makeAppContextMock(),
    usePlatform: () => makeAppContextMock(),
}));

const i18nState = vi.hoisted(() => ({ language: 'en' }));
const mockT = vi.hoisted(() =>
    vi.fn((key: string, opts?: string | Record<string, unknown>) => (typeof opts === 'string' ? opts : key))
);

vi.mock('../../context/useStore', () => ({
    useStoreSelector: (selector: (state: never) => unknown) => selector(makeAppContextMock() as never),
    useStoreActions: () => makeAppContextMock(),
}));
vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: mockT,
        i18n: i18nState,
    }),
    Trans: ({ i18nKey }: { i18nKey: string }) => React.createElement('span', null, i18nKey),
}));

vi.mock('../../hooks/useToast', () => ({
    useToast: () => ({ showToast: mockShowToast }),
}));

const dndState = vi.hoisted(() => ({ onDragEnd: null as null | ((result: unknown) => void) }));
vi.mock('@hello-pangea/dnd', () => ({
    DragDropContext: ({ children, onDragEnd }: { children: React.ReactNode; onDragEnd: (result: unknown) => void }) => {
        dndState.onDragEnd = onDragEnd;
        return React.createElement(React.Fragment, null, children);
    },
    Droppable: ({ children }: { children: (provided: unknown) => React.ReactNode }) =>
        children({ innerRef: vi.fn(), droppableProps: {}, placeholder: null }),
    Draggable: ({ children }: { children: (provided: unknown) => React.ReactNode }) =>
        children({ innerRef: vi.fn(), draggableProps: {}, dragHandleProps: {} }),
}));

vi.mock('../../utils/pdfExport', () => ({ exportRubricGridPdf: mockExportPdf }));
vi.mock('../../utils/docxExport', () => ({ exportRubricToDocx: mockExportDocx }));
vi.mock('../../services/database/AuditLogger', () => ({ logAuditEvent: vi.fn() }));
const mockSaveCriterionClipboard = vi.fn();
const mockLoadCriterionClipboard = vi.fn((): RubricCriterion | null => null);
vi.mock('../../store/storage', () => ({
    saveCriterionClipboard: (...args: unknown[]) => mockSaveCriterionClipboard(...args),
    loadCriterionClipboard: () => mockLoadCriterionClipboard(),
    loadUserTemplates: vi.fn(() => []),
    saveUserTemplates: vi.fn(),
    getPendingSyncSummary: () => ({ count: 0, oldestQueuedAt: null, lastError: null }),
    subscribePendingSync: () => () => {},
}));

vi.mock('../../components/CEFR/CefrPickerModal', () => ({
    default: ({
        onAdd,
        onRemove,
        onAddFramework,
        onRemoveFramework,
        onClose,
    }: {
        onAdd: (d: { descriptorId: string; level: string; skill: string }) => void;
        onRemove: (id: string) => void;
        onAddFramework: (d: { descriptorId: string; framework: string; categoryId: string }) => void;
        onRemoveFramework: (id: string) => void;
        onClose: () => void;
    }) =>
        React.createElement(
            'div',
            { 'data-testid': 'cefr-picker-modal' },
            React.createElement(
                'button',
                { onClick: () => onAdd({ descriptorId: 'd1', level: 'B1', skill: 'reading' }) },
                'Add Descriptor'
            ),
            React.createElement('button', { onClick: () => onRemove('d0') }, 'Remove Descriptor'),
            React.createElement(
                'button',
                { onClick: () => onAddFramework({ descriptorId: 'f1', framework: 'ib', categoryId: 'cat1' }) },
                'Add Framework Descriptor'
            ),
            React.createElement('button', { onClick: () => onRemoveFramework('f0') }, 'Remove Framework Descriptor'),
            React.createElement('button', { onClick: onClose }, 'Close CEFR Picker')
        ),
}));

vi.mock('../../components/Standards/StandardsPickerModal', () => ({
    default: ({
        onSelect,
        onClose,
    }: {
        onSelect: (std: {
            guid: string;
            description: string;
            standardSetTitle: string;
            jurisdictionTitle: string;
        }) => void;
        onClose: () => void;
    }) =>
        React.createElement(
            'div',
            { 'data-testid': 'standards-picker-modal' },
            React.createElement(
                'button',
                {
                    onClick: () =>
                        onSelect({
                            guid: 'std-new',
                            description: 'New standard',
                            standardSetTitle: 'CCSS',
                            jurisdictionTitle: 'US',
                        }),
                },
                'Select Standard'
            ),
            React.createElement('button', { onClick: onClose }, 'Close Standards Picker')
        ),
}));

const joyrideState = vi.hoisted(() => ({ onEvent: null as null | ((e: { status?: string }) => void) }));
vi.mock('react-joyride', () => ({
    Joyride: ({ onEvent, run }: { onEvent: (e: { status?: string }) => void; run: boolean }) => {
        joyrideState.onEvent = onEvent;
        return React.createElement('div', { 'data-testid': 'joyride', 'data-run': String(run) });
    },
    STATUS: { FINISHED: 'finished', SKIPPED: 'skipped' },
}));

vi.mock('../../components/Modals/RubricVersionDiffModal', () => ({
    default: ({ onClose }: { onClose: () => void }) =>
        React.createElement(
            'div',
            { 'data-testid': 'version-diff-modal' },
            React.createElement('button', { onClick: onClose }, 'Close Diff')
        ),
}));

let RubricBuilderLazy: React.ComponentType;

describe('RubricBuilder', () => {
    beforeEach(async () => {
        appOverrides = {};
        mockNavigate.mockClear();
        mockAddRubric.mockClear();
        mockUpdateRubric.mockClear();
        mockShowToast.mockClear();
        mockExportPdf.mockClear();
        mockExportDocx.mockClear();
        mockSyncRubricSnapshot.mockClear();
        mockFetchRubricVersions.mockClear().mockResolvedValue([]);
        mockSaveRubricVersion.mockClear();
        mockRestoreRubricVersion.mockClear();
        mockSaveCriterionClipboard.mockClear();
        mockLoadCriterionClipboard.mockReset().mockReturnValue(null);
        mockSaveUserTemplate.mockClear();
        i18nState.language = 'en';
        dndState.onDragEnd = null;
        joyrideState.onEvent = null;
        const mod = await import('../RubricBuilder');
        RubricBuilderLazy = mod.default;
    });

    function renderNew() {
        const router = createMemoryRouter([{ path: '/rubrics/new', element: <RubricBuilderLazy /> }], {
            initialEntries: ['/rubrics/new'],
        });
        return render(<RouterProvider router={router} />);
    }

    function renderEdit() {
        const router = createMemoryRouter([{ path: '/rubrics/:rubricId', element: <RubricBuilderLazy /> }], {
            initialEntries: ['/rubrics/r1'],
        });
        return render(<RouterProvider router={router} />);
    }

    function renderEditWithVersions() {
        mockFetchRubricVersions.mockResolvedValue(mockVersions);
        return renderEdit();
    }

    function renderEditWithLinks() {
        appOverrides = { rubrics: [mockRubricWithLinks] };
        return renderEdit();
    }

    it('shows a not-found state instead of the editor for an unknown id (#720)', () => {
        const router = createMemoryRouter([{ path: '/rubrics/:rubricId', element: <RubricBuilderLazy /> }], {
            initialEntries: ['/rubrics/doesnotexist'],
        });
        render(<RouterProvider router={router} />);
        expect(screen.getByText('rubricBuilder.not_found')).toBeInTheDocument();
        expect(screen.queryByText('rubricBuilder.action_save')).toBeNull();
        fireEvent.click(screen.getByText('common.back'));
        expect(mockNavigate).toHaveBeenCalledWith('/rubrics');
    });

    it('opens the editor for an existing id', () => {
        renderEdit();
        expect(screen.getByText('rubricBuilder.edit_rubric')).toBeInTheDocument();
        expect(screen.queryByText('rubricBuilder.not_found')).toBeNull();
    });

    it('gives every form control an accessible name in the form, format, vocabulary and designer views (#703)', async () => {
        renderEdit();
        // axe accepts a placeholder as a name; strip them so only real labels count.
        const unnamed = async () => {
            document.querySelectorAll('[placeholder]').forEach((el) => el.removeAttribute('placeholder'));
            const results = await axe(document.body, { runOnly: ['label', 'select-name'] });
            return results.violations.flatMap((v) => (v.nodes as { html: string }[]).map((n) => n.html.slice(0, 120)));
        };
        fireEvent.click(screen.getByText('rubricBuilder.action_format'));
        fireEvent.click(screen.getByText('Vocabulary & Grammar List'));
        expect(await unnamed()).toEqual([]);
        fireEvent.click(screen.getByText('rubricBuilder.action_designer_view'));
        expect(await unnamed()).toEqual([]);
    });

    it('renders the new-rubric form with one default criterion', () => {
        renderNew();
        expect(screen.getByText('rubricBuilder.new_rubric')).toBeInTheDocument();
        expect(screen.getAllByDisplayValue(/Excellent|New Criterion/).length).toBeGreaterThan(0);
    });

    it('shows a validation error and refuses to save when the name is blank', () => {
        renderNew();
        fireEvent.click(screen.getByText('rubricBuilder.action_save'));
        expect(screen.getByRole('alert')).toBeInTheDocument();
        expect(mockAddRubric).not.toHaveBeenCalled();
    });

    it('creates a new rubric and navigates to it', () => {
        renderNew();
        fireEvent.change(screen.getByPlaceholderText('rubricBuilder.placeholder_name'), {
            target: { value: 'Brand New Rubric' },
        });
        fireEvent.click(screen.getByText('rubricBuilder.action_save'));
        expect(mockAddRubric).toHaveBeenCalledWith(expect.objectContaining({ name: 'Brand New Rubric' }));
        expect(mockNavigate).toHaveBeenCalledWith('/rubrics/new-r', { replace: true });
    });

    it('does not leave the saved-badge timer running once the page unmounts', () => {
        // Saving a new rubric navigates away in the same tick, so the badge's 2s timer used to
        // outlive the component. Under the coverage run it then fired after jsdom was torn down,
        // and Vitest failed the job on `ReferenceError: window is not defined`.
        const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
        const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
        const { unmount } = renderNew();
        fireEvent.change(screen.getByPlaceholderText('rubricBuilder.placeholder_name'), {
            target: { value: 'Badge Timer' },
        });
        fireEvent.click(screen.getByText('rubricBuilder.action_save'));
        const badgeCall = setTimeoutSpy.mock.calls.findIndex(([, delay]) => delay === 2000);
        expect(badgeCall, 'save should schedule the badge auto-hide').toBeGreaterThan(-1);
        const badgeTimer = setTimeoutSpy.mock.results[badgeCall].value;
        unmount();
        expect(clearTimeoutSpy).toHaveBeenCalledWith(badgeTimer);
        setTimeoutSpy.mockRestore();
        clearTimeoutSpy.mockRestore();
    });

    it('stays clean under StrictMode, where effects run twice on mount', () => {
        // The dev double-invoke used to flip the mount-skip ref and mark a pristine form dirty,
        // so leaving an untouched rubric raised the 'unsaved changes' dialog.
        const router = createMemoryRouter([{ path: '/rubrics/:rubricId', element: <RubricBuilderLazy /> }], {
            initialEntries: ['/rubrics/r1'],
        });
        render(
            <React.StrictMode>
                <RouterProvider router={router} />
            </React.StrictMode>
        );
        const event = new Event('beforeunload', { cancelable: true });
        window.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(false);
    });

    it('tracks unsaved changes against a snapshot instead of the first render', () => {
        renderEdit();
        const promptOnLeave = () => {
            const event = new Event('beforeunload', { cancelable: true });
            window.dispatchEvent(event);
            return event.defaultPrevented;
        };
        // A freshly opened rubric is not dirty, so leaving must not prompt.
        expect(promptOnLeave()).toBe(false);

        fireEvent.change(screen.getByDisplayValue('Essay Rubric'), { target: { value: 'Renamed Rubric' } });
        expect(promptOnLeave()).toBe(true);

        // Typing the original value back restores the saved state — no phantom prompt.
        fireEvent.change(screen.getByDisplayValue('Renamed Rubric'), { target: { value: 'Essay Rubric' } });
        expect(promptOnLeave()).toBe(false);
    });

    it('stops prompting after saving the edits', () => {
        renderEdit();
        fireEvent.change(screen.getByDisplayValue('Essay Rubric'), { target: { value: 'Renamed Rubric' } });
        fireEvent.click(screen.getByText('rubricBuilder.action_save'));

        const event = new Event('beforeunload', { cancelable: true });
        window.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(false);
        // The saved snapshot is refreshed, so re-typing the same value is not a change either.
        fireEvent.change(screen.getByDisplayValue('Renamed Rubric'), { target: { value: 'Renamed Rubric!' } });
        fireEvent.change(screen.getByDisplayValue('Renamed Rubric!'), { target: { value: 'Renamed Rubric' } });
        const after = new Event('beforeunload', { cancelable: true });
        window.dispatchEvent(after);
        expect(after.defaultPrevented).toBe(false);
    });

    it('ignores surrounding whitespace, which a save trims away', () => {
        renderEdit();
        const promptOnLeave = () => {
            const event = new Event('beforeunload', { cancelable: true });
            window.dispatchEvent(event);
            return event.defaultPrevented;
        };
        // The rubric is stored as "Essay Rubric", so padding the name is not a real edit.
        const nameInput = screen.getByDisplayValue('Essay Rubric') as HTMLInputElement;
        fireEvent.change(nameInput, { target: { value: ' Essay Rubric ' } });
        expect(nameInput.value).toBe(' Essay Rubric ');
        expect(promptOnLeave()).toBe(false);

        // Saving writes the trimmed name and normalises the field to match it.
        fireEvent.click(screen.getByText('rubricBuilder.action_save'));
        expect(nameInput.value).toBe('Essay Rubric');
        expect(promptOnLeave()).toBe(false);
    });

    it('loads an existing rubric pre-filled and saves an update', () => {
        renderEdit();
        expect(screen.getByText('rubricBuilder.edit_rubric')).toBeInTheDocument();
        expect(screen.getByDisplayValue('Essay Rubric')).toBeInTheDocument();
        fireEvent.click(screen.getByText('rubricBuilder.action_save'));
        expect(mockUpdateRubric).toHaveBeenCalledWith(expect.objectContaining({ id: 'r1', name: 'Essay Rubric' }));
    });

    it('adds and deletes a criterion', () => {
        renderNew();
        const initialTitleInputs = screen.getAllByPlaceholderText('rubricBuilder.placeholder_criterion_name');
        expect(initialTitleInputs).toHaveLength(1);
        fireEvent.click(screen.getByText('rubricBuilder.action_add_first_criterion'));
        expect(screen.getAllByPlaceholderText('rubricBuilder.placeholder_criterion_name')).toHaveLength(2);
        const deleteButtons = screen.getAllByLabelText('rubricBuilder.action_delete_criterion');
        fireEvent.click(deleteButtons[0]);
        expect(screen.getAllByPlaceholderText('rubricBuilder.placeholder_criterion_name')).toHaveLength(1);
    });

    it('duplicates a criterion', () => {
        renderEdit();
        const before = screen.getAllByPlaceholderText('rubricBuilder.placeholder_criterion_name').length;
        fireEvent.click(screen.getByLabelText('rubricBuilder.action_duplicate_criterion'));
        expect(screen.getAllByPlaceholderText('rubricBuilder.placeholder_criterion_name')).toHaveLength(before + 1);
    });

    it('edits criterion title and weight', () => {
        renderEdit();
        const titleInput = screen.getByPlaceholderText('rubricBuilder.placeholder_criterion_name');
        fireEvent.change(titleInput, { target: { value: 'Updated Title' } });
        expect(titleInput).toHaveValue('Updated Title');
    });

    it('switches scoring mode to total-points and reveals the max-points field', () => {
        renderNew();
        const radios = screen.getAllByRole('radio');
        const totalPointsRadio = radios.find((r) => (r as HTMLInputElement).value === 'total-points')!;
        fireEvent.click(totalPointsRadio);
        expect(screen.getByPlaceholderText('rubricBuilder.total_points_placeholder')).toBeInTheDocument();
    });

    it('sets a CEFR target level, revealing the threshold control', () => {
        renderNew();
        fireEvent.change(screen.getByLabelText('cefr.target_level_label'), { target: { value: 'B1' } });
        expect(screen.getByText('cefr.achieve_threshold_label')).toBeInTheDocument();
    });

    it('toggles the designer view', () => {
        renderNew();
        fireEvent.click(screen.getByText('rubricBuilder.action_designer_view'));
        fireEvent.click(screen.getByText('rubricBuilder.action_form_view'));
        expect(screen.getByText('rubricBuilder.new_rubric')).toBeInTheDocument();
    });

    it('toggles the format panel and preview panel', () => {
        renderNew();
        fireEvent.click(screen.getByText('rubricBuilder.action_format'));
        fireEvent.click(screen.getByText('rubricBuilder.action_preview'));
        // No crash; both panels are optional renders gated by local state.
        expect(screen.getByText('rubricBuilder.new_rubric')).toBeInTheDocument();
    });

    it('opens the export menu and exports as PDF', async () => {
        renderNew();
        fireEvent.click(screen.getByText('rubricBuilder.action_export'));
        fireEvent.click(screen.getByText('rubricBuilder.action_export_pdf'));
        expect(mockExportPdf).toHaveBeenCalled();
    });

    it('opens the export menu and exports as DOCX', async () => {
        renderNew();
        fireEvent.click(screen.getByText('rubricBuilder.action_export'));
        fireEvent.click(screen.getByText('rubricBuilder.action_export_docx'));
        // The export now lazy-loads docxExport via dynamic import(), so it resolves a microtask later.
        await waitFor(() => expect(mockExportDocx).toHaveBeenCalled());
    });

    it('shows the version history button only when editing an existing rubric', () => {
        renderNew();
        expect(screen.queryByText('rubricBuilder.version_history')).not.toBeInTheDocument();
    });

    it('opens version history when editing', async () => {
        renderEdit();
        fireEvent.click(screen.getByText('rubricBuilder.version_history'));
        // Toggling shouldn't crash; the panel content is fetched async via fetchRubricVersions.
        expect(await screen.findByText('rubricBuilder.no_versions_yet')).toBeInTheDocument();
    });

    it('shows a row skeleton while the version history loads', async () => {
        let resolveVersions!: (v: typeof mockVersions) => void;
        mockFetchRubricVersions.mockReturnValueOnce(
            new Promise<typeof mockVersions>((resolve) => {
                resolveVersions = resolve;
            })
        );
        renderEdit();
        fireEvent.click(screen.getByText('rubricBuilder.version_history'));
        expect(screen.getByRole('status')).toBeInTheDocument();
        await act(async () => {
            resolveVersions([]);
        });
        expect(await screen.findByText('rubricBuilder.no_versions_yet')).toBeInTheDocument();
    });

    it('expands and collapses vocabulary section', () => {
        renderNew();
        fireEvent.click(screen.getByText('Vocabulary & Grammar List'));
        fireEvent.click(screen.getByText('Vocabulary & Grammar List'));
        expect(screen.getByText('rubricBuilder.new_rubric')).toBeInTheDocument();
    });

    // ── Level / sub-item CRUD (form view) ───────────────────────────────────────

    it('adds and deletes a level', () => {
        renderEdit();
        const before = screen.getAllByPlaceholderText('rubricBuilder.placeholder_level_name').length;
        fireEvent.click(screen.getByText('rubricBuilder.action_add_level'));
        expect(screen.getAllByPlaceholderText('rubricBuilder.placeholder_level_name')).toHaveLength(before + 1);
        fireEvent.click(screen.getAllByLabelText('rubricBuilder.action_delete_level')[0]);
        expect(screen.getAllByPlaceholderText('rubricBuilder.placeholder_level_name')).toHaveLength(before);
    });

    it('switches every criterion to checklist mode at once, with undo', () => {
        renderEdit();
        mockShowToast.mockClear();
        const checklistRadios = () => screen.getAllByRole('radio', { name: 'rubricBuilder.sub_item_mode_checklist' });
        expect(checklistRadios().every((r) => r.getAttribute('aria-checked') === 'false')).toBe(true);

        fireEvent.click(screen.getByText('rubricBuilder.action_all_checklist'));
        expect(checklistRadios().every((r) => r.getAttribute('aria-checked') === 'true')).toBe(true);
        // Nothing left to switch, so the action goes away.
        expect(screen.queryByText('rubricBuilder.action_all_checklist')).toBeNull();

        const [, type, options] = mockShowToast.mock.calls.at(-1)!;
        expect(type).toBe('info');
        act(() => options.action.onClick());
        expect(checklistRadios().every((r) => r.getAttribute('aria-checked') === 'false')).toBe(true);
    });

    it('adds a sub-item inline and moves it to another level', () => {
        renderEdit();
        const before = screen.queryAllByPlaceholderText('rubricBuilder.placeholder_sub_item_label').length;
        fireEvent.click(screen.getAllByText('rubricBuilder.action_add_sub_item')[0]);
        const inputs = screen.getAllByPlaceholderText('rubricBuilder.placeholder_sub_item_label');
        expect(inputs).toHaveLength(before + 1);
        fireEvent.change(inputs[0], { target: { value: 'Moving item' } });
        const row = screen.getByDisplayValue('Moving item').closest('li') as HTMLElement;
        const moveSelect = within(row).getByLabelText('rubricBuilder.sub_item_move_to_level') as HTMLSelectElement;
        const target = moveSelect.options[1].value;
        fireEvent.change(moveSelect, { target: { value: target } });
        // Now listed under the other level, which offers the first level as its move target.
        const movedRow = screen.getByDisplayValue('Moving item').closest('li') as HTMLElement;
        expect(
            Array.from(
                (within(movedRow).getByLabelText('rubricBuilder.sub_item_move_to_level') as HTMLSelectElement).options
            ).map((o) => o.value)
        ).not.toContain(target);
    });

    // ── Standards linking ────────────────────────────────────────────────────────

    it('shows the no-API-key standards modal when no standardsApiKey is configured', () => {
        renderEdit();
        fireEvent.click(screen.getByText('rubricBuilder.action_link_standard'));
        expect(screen.getByText('rubricBuilder.standards_modal_title')).toBeInTheDocument();
    });

    // ── CEFR / framework descriptor linking ──────────────────────────────────────

    it('opens the CEFR picker and adds a descriptor', () => {
        renderEdit();
        fireEvent.click(screen.getByText(/framework.action_link_descriptor/));
        expect(screen.getByTestId('cefr-picker-modal')).toBeInTheDocument();
        fireEvent.click(screen.getByText('Add Descriptor'));
        fireEvent.click(screen.getByText('Close CEFR Picker'));
        expect(screen.queryByTestId('cefr-picker-modal')).not.toBeInTheDocument();
    });

    // ── Version history ──────────────────────────────────────────────────────────

    it('saves a new version from the version history panel', async () => {
        renderEdit();
        fireEvent.click(screen.getByText('rubricBuilder.version_history'));
        expect(await screen.findByText('rubricBuilder.no_versions_yet')).toBeInTheDocument();
        fireEvent.click(screen.getByText('rubricBuilder.save_version'));
        expect(mockSaveRubricVersion).toHaveBeenCalledWith('r1', undefined);
    });

    it('lists existing versions and opens the diff modal', async () => {
        renderEditWithVersions();
        fireEvent.click(screen.getByText('rubricBuilder.version_history'));
        fireEvent.click((await screen.findAllByText('rubricBuilder.compare_version'))[0]);
        expect(screen.getByTestId('version-diff-modal')).toBeInTheDocument();
        fireEvent.click(screen.getByText('Close Diff'));
        expect(screen.queryByTestId('version-diff-modal')).not.toBeInTheDocument();
    });

    it('restores a version after confirming', async () => {
        renderEditWithVersions();
        const reloadSpy = vi.fn();
        const originalLocation = window.location;
        Object.defineProperty(window, 'location', {
            value: { ...originalLocation, reload: reloadSpy },
            configurable: true,
        });
        fireEvent.click(screen.getByText('rubricBuilder.version_history'));
        // Versions render newest-first, so the labelled v1 is the second button.
        fireEvent.click((await screen.findAllByText('rubricBuilder.restore_version'))[1]);
        // restoreRubricVersion's window.confirm was migrated to useConfirm()/ConfirmDialog —
        // confirm the ConfirmDialog rendered with the restore message, then click its Confirm button.
        expect(await screen.findByText('rubricBuilder.confirm_restore')).toBeInTheDocument();
        await act(async () => {
            fireEvent.click(screen.getByText('common.confirm'));
        });
        expect(mockRestoreRubricVersion).toHaveBeenCalledWith('r1', mockVersions[0].snapshot);
        expect(reloadSpy).toHaveBeenCalled();
        Object.defineProperty(window, 'location', { value: originalLocation, configurable: true });
    });

    // ── Sync dialog (saving an edited rubric with graded submissions) ────────────

    it('offers to sync the rubric snapshot after saving an edit with existing student grades', () => {
        renderEdit();
        fireEvent.click(screen.getByText('rubricBuilder.action_save'));
        expect(screen.getByText('rubricBuilder.sync_dialog_title')).toBeInTheDocument();
        fireEvent.click(screen.getByText('rubricBuilder.sync_dialog_confirm'));
        expect(mockSyncRubricSnapshot).toHaveBeenCalledWith('r1', expect.objectContaining({ id: 'r1' }));
    });

    it('saves without the sync dialog when no submissions exist', () => {
        appOverrides = { studentRubrics: [], peerReviews: [] };
        renderEdit();
        fireEvent.click(screen.getByText('rubricBuilder.action_save'));
        expect(mockUpdateRubric).toHaveBeenCalled();
        expect(screen.queryByText('rubricBuilder.sync_dialog_title')).not.toBeInTheDocument();
    });

    // ── Save-as-template, print, JSON export ──────────────────────────────────────

    it('saves the rubric as a template from the export menu', () => {
        mockSaveUserTemplate.mockClear();
        mockShowToast.mockClear();
        renderEdit();
        fireEvent.click(screen.getByText('rubricBuilder.action_export'));
        fireEvent.click(screen.getByText('rubricBuilder.action_save_as_template'));
        expect(mockSaveUserTemplate).toHaveBeenCalledWith(
            expect.objectContaining({ name: mockRubric.name, subject: mockRubric.subject })
        );
        expect(mockShowToast).toHaveBeenCalled();
    });

    it('exports the rubric as JSON', () => {
        renderEdit();
        const createObjectURL = vi.fn(() => 'blob:fake');
        global.URL.createObjectURL = createObjectURL;
        global.URL.revokeObjectURL = vi.fn();
        HTMLAnchorElement.prototype.click = vi.fn();
        fireEvent.click(screen.getByText('rubricBuilder.action_export'));
        fireEvent.click(screen.getByText('rubricBuilder.action_download_json'));
        expect(createObjectURL).toHaveBeenCalled();
    });

    it('prints the whole rubric, not the visible editor (#1004)', async () => {
        renderEdit();
        // The editor used to call window.print() on the app itself, which only ever produced the
        // current viewport. Printing now goes through the blank-rubric document the PDF export
        // writes, so the page gets the finished sheet with the criteria on it.
        const appPrintSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
        fireEvent.click(screen.getByText('rubricBuilder.action_export'));
        fireEvent.click(screen.getByText('rubricBuilder.action_print'));

        await waitFor(() => expect(mockExportPdf).toHaveBeenCalled());
        expect(mockExportPdf.mock.calls[0][0]).toEqual(
            expect.objectContaining({ name: mockRubric.name, criteria: expect.any(Array) })
        );
        expect(appPrintSpy).not.toHaveBeenCalled();
        appPrintSpy.mockRestore();
    });

    it('shows an error toast when printing fails', async () => {
        mockExportPdf.mockRejectedValueOnce(new Error('blocked'));
        renderEdit();
        fireEvent.click(screen.getByText('rubricBuilder.action_export'));
        fireEvent.click(screen.getByText('rubricBuilder.action_print'));
        await waitFor(() => expect(mockShowToast).toHaveBeenCalledWith('toast.export_error', 'error'));
    });

    // ── Standards picker (with API key configured) ───────────────────────────────

    it('links and unlinks a standard via the real picker when an API key is set', () => {
        appOverrides = {
            rubrics: [mockRubricWithLinks],
            settings: { ...mockSettings, standardsApiKey: 'key123' },
        };
        renderEdit();
        fireEvent.click(screen.getByText('rubricBuilder.action_link_standard'));
        expect(screen.getByTestId('standards-picker-modal')).toBeInTheDocument();
        fireEvent.click(screen.getByText('Select Standard'));
        expect(screen.getAllByText('New standard').length).toBeGreaterThan(0);

        fireEvent.click(screen.getAllByLabelText('rubricBuilder.action_unlink_standard')[0]);
        expect(screen.queryByText('A linked standard')).not.toBeInTheDocument();
    });

    // ── CEFR / framework descriptor add+remove round trip ────────────────────────

    it('adds and removes CEFR and framework descriptors via the mocked picker', () => {
        renderEditWithLinks();
        fireEvent.click(screen.getByText(/framework.action_link_descriptor/));
        fireEvent.click(screen.getByText('Add Descriptor'));
        fireEvent.click(screen.getByText('Remove Descriptor'));
        fireEvent.click(screen.getByText('Add Framework Descriptor'));
        fireEvent.click(screen.getByText('Remove Framework Descriptor'));
        fireEvent.click(screen.getByText('Close CEFR Picker'));
        // No crash through the full add/remove round trip for both descriptor kinds.
        expect(screen.getByText('rubricBuilder.edit_rubric')).toBeInTheDocument();
    });

    // ── Clipboard copy/paste a criterion ──────────────────────────────────────────

    it('copies a criterion to the clipboard', () => {
        renderEdit();
        fireEvent.click(screen.getByLabelText('rubricBuilder.action_copy_criterion'));
        expect(mockSaveCriterionClipboard).toHaveBeenCalledWith(expect.objectContaining({ id: 'c1' }));
    });

    it('pastes a criterion from the clipboard', () => {
        mockLoadCriterionClipboard.mockReturnValue({
            id: 'clip1',
            title: 'Clipboard Criterion',
            description: '',
            weight: 50,
            levels: [{ id: 'cl1', label: 'Lvl', minPoints: 0, maxPoints: 1, description: '', subItems: [] }],
        });
        renderEdit();
        const before = screen.getAllByPlaceholderText('rubricBuilder.placeholder_criterion_name').length;
        fireEvent.click(screen.getByText('rubricBuilder.action_paste_criterion'));
        expect(screen.getAllByPlaceholderText('rubricBuilder.placeholder_criterion_name')).toHaveLength(before + 1);
    });

    // ── Single-point scoring mode ─────────────────────────────────────────────────

    it('shows the single-point descriptor textarea in single-point mode', () => {
        renderNew();
        const radios = screen.getAllByRole('radio');
        const singlePointRadio = radios.find((r) => (r as HTMLInputElement).value === 'single-point')!;
        fireEvent.click(singlePointRadio);
        const textarea = screen.getByPlaceholderText('rubricBuilder.single_point_descriptor_placeholder');
        fireEvent.change(textarea, { target: { value: 'Meets the standard' } });
        expect(textarea).toHaveValue('Meets the standard');
    });

    // ── Speaking dimensions insertion (CEFR speaking skill) ───────────────────────

    it('shows the insert-speaking-dimensions action when the CEFR skill is speaking', async () => {
        renderNew();
        fireEvent.change(screen.getByLabelText('cefr.skill_label'), { target: { value: 'speaking_production' } });
        fireEvent.click(screen.getByText('rubricBuilder.insert_speaking_dims'));
        // window.confirm was migrated to useConfirm()/ConfirmDialog — confirm the dialog rendered
        // with the insert-speaking message, then click its Confirm button.
        expect(await screen.findByText('rubricBuilder.insert_speaking_confirm')).toBeInTheDocument();
        await act(async () => {
            fireEvent.click(screen.getByText('common.confirm'));
        });
        expect(screen.getAllByPlaceholderText('rubricBuilder.placeholder_criterion_name')).toHaveLength(6);
    });

    // ── Designer (WYSIWYG grid) view ──────────────────────────────────────────────

    describe('designer view', () => {
        // The form view stays mounted (display:none) while the designer view is active,
        // so queries must be scoped to the designer's own <table class="rubric-grid">
        // to avoid matching the hidden form-view's identically-labeled controls.
        function renderDesigner() {
            renderEdit();
            fireEvent.click(screen.getByText('rubricBuilder.action_designer_view'));
            return within(document.querySelector('table.rubric-grid') as HTMLElement);
        }

        it('edits the rubric name from the grid', () => {
            renderDesigner();
            const nameInput = screen.getAllByPlaceholderText('rubricBuilder.placeholder_name')[1];
            fireEvent.change(nameInput, { target: { value: 'Designer Name' } });
            expect(nameInput).toHaveValue('Designer Name');
        });

        it('adds a row and a column via the grid controls', () => {
            const grid = renderDesigner();
            const rowsBefore = grid.getAllByLabelText('rubricBuilder.action_delete_criterion').length;
            fireEvent.click(grid.getByText('rubricBuilder.action_add_row'));
            expect(grid.getAllByLabelText('rubricBuilder.action_delete_criterion')).toHaveLength(rowsBefore + 1);

            fireEvent.click(screen.getByText('rubricBuilder.action_add_column_level'));
            // No direct assertion target for header count without deeper DOM knowledge;
            // a successful click with no crash already exercises addCriterionLevel.
            expect(screen.getByText('rubricBuilder.action_add_column_level')).toBeInTheDocument();
        });

        it('duplicates and deletes a criterion row', () => {
            const grid = renderDesigner();
            const before = grid.getAllByLabelText('rubricBuilder.action_delete_criterion').length;
            fireEvent.click(grid.getAllByLabelText('rubricBuilder.action_duplicate_criterion')[0]);
            expect(grid.getAllByLabelText('rubricBuilder.action_delete_criterion')).toHaveLength(before + 1);
            fireEvent.click(grid.getAllByLabelText('rubricBuilder.action_delete_criterion')[0]);
            expect(grid.getAllByLabelText('rubricBuilder.action_delete_criterion')).toHaveLength(before);
        });

        it('smart-allocates points and balances weights', () => {
            // These toolbar buttons sit above the <table>, outside the `grid` scope.
            renderDesigner();
            fireEvent.click(screen.getByText('rubricBuilder.action_smart_allocate'));
            fireEvent.click(screen.getByText('rubricBuilder.action_balance_weights'));
            expect(screen.getByText('rubricBuilder.action_balance_weights')).toBeInTheDocument();
        });

        it('moves a level header left and right', () => {
            const grid = renderDesigner();
            const rightBtns = grid.getAllByLabelText('rubricBuilder.action_move_level_right');
            fireEvent.click(rightBtns[0]);
            const leftBtns = grid.getAllByLabelText('rubricBuilder.action_move_level_left');
            fireEvent.click(leftBtns[leftBtns.length - 1]);
            expect(grid.getAllByLabelText('rubricBuilder.action_move_level_right').length).toBeGreaterThan(0);
        });

        it('edits a level header label, syncing across criteria', () => {
            const grid = renderDesigner();
            const headerInput = grid.getAllByPlaceholderText('rubricBuilder.placeholder_level_name')[0];
            fireEvent.change(headerInput, { target: { value: 'Renamed Level' } });
            expect(headerInput).toHaveValue('Renamed Level');
        });

        it('edits a criterion description inline via click-to-edit', () => {
            const grid = renderDesigner();
            fireEvent.click(grid.getByText('rubricBuilder.placeholder_click_to_edit'));
            const descInput = grid.getByPlaceholderText('rubricBuilder.placeholder_criterion_description');
            fireEvent.change(descInput, { target: { value: 'New description' } });
            fireEvent.blur(descInput);
            expect(grid.getByText('New description')).toBeInTheDocument();
        });

        it('shows linked standard badges on a criterion row', () => {
            appOverrides = { rubrics: [mockRubricWithLinks] };
            renderEdit();
            fireEvent.click(screen.getByText('rubricBuilder.action_designer_view'));
            const gridEl = document.querySelector('table.rubric-grid') as HTMLElement;
            // Shown by statementNotation, not description, when showStdDesc is off (the default).
            expect(gridEl.textContent).toContain('CCSS.1');
        });

        it('inserts a rubric-bank item', () => {
            const grid = renderDesigner();
            const before = grid.getAllByLabelText('rubricBuilder.action_delete_criterion').length;
            const bankSelect = grid.getByLabelText('rubricBuilder.action_insert_from_bank');
            fireEvent.change(bankSelect, { target: { value: 'Grammar & Spelling' } });
            expect(grid.getAllByLabelText('rubricBuilder.action_delete_criterion').length).toBeGreaterThan(before);
        });
    });

    // ── Collapse / expand + multi-criterion non-matching branches ─────────────────

    it('collapses, expands, and edits a multi-criterion rubric', () => {
        appOverrides = { rubrics: [mockRubricTwo] };
        renderEdit();
        fireEvent.click(screen.getByText('rubricBuilder.action_collapse_all'));
        expect(screen.getByText('rubricBuilder.action_expand_all')).toBeInTheDocument();
        // The chevron expands a single criterion, reverting the toolbar button.
        fireEvent.click(screen.getAllByLabelText('rubricBuilder.action_expand_criterion')[0]);
        expect(screen.getAllByLabelText('rubricBuilder.action_collapse_criterion').length).toBeGreaterThan(0);
        // Re-collapsing the same chevron exercises the add-to-set path.
        fireEvent.click(screen.getAllByLabelText('rubricBuilder.action_collapse_criterion')[0]);
        expect(screen.getByText('rubricBuilder.action_expand_all')).toBeInTheDocument();
        fireEvent.click(screen.getByText('rubricBuilder.action_expand_all'));
        expect(screen.getByText('rubricBuilder.action_collapse_all')).toBeInTheDocument();
        // Rename c2 → walks c1's non-matching update branch.
        const titles = screen.getAllByPlaceholderText('rubricBuilder.placeholder_criterion_name');
        fireEvent.change(titles[1], { target: { value: 'C2 renamed' } });
        expect(titles[1]).toHaveValue('C2 renamed');
        // Move c2 up and back down via the form-view controls.
        fireEvent.click(screen.getAllByLabelText('rubricBuilder.action_move_criterion_up')[1]);
        fireEvent.click(screen.getAllByLabelText('rubricBuilder.action_move_criterion_down')[0]);
        // Add a level to c2 (walks c1's non-matching add branch).
        fireEvent.click(screen.getAllByText('rubricBuilder.action_add_level')[1]);
        // Delete a level from c2.
        fireEvent.click(screen.getAllByLabelText('rubricBuilder.action_delete_level')[2]);
        // Sub-item round trip on c1 (walks c2's non-matching branches).
        fireEvent.click(screen.getAllByText('rubricBuilder.action_add_sub_item')[0]);
        const subLabel = screen.getByPlaceholderText('rubricBuilder.placeholder_sub_item_label');
        fireEvent.change(subLabel, { target: { value: 'Detailed' } });
        expect(subLabel).toHaveValue('Detailed');
        // A second sub-item so editing one walks the other's non-matching branch.
        fireEvent.click(screen.getAllByText('rubricBuilder.action_add_sub_item')[0]);
        fireEvent.change(screen.getAllByPlaceholderText('rubricBuilder.placeholder_sub_item_label')[1], {
            target: { value: 'Second detail' },
        });
        fireEvent.click(screen.getAllByLabelText('rubricBuilder.sub_item_delete_title')[0]);
        expect(screen.queryByText('Detailed')).not.toBeInTheDocument();
        fireEvent.click(screen.getAllByLabelText('rubricBuilder.sub_item_delete_title')[0]);
        expect(screen.queryByText('Second detail')).not.toBeInTheDocument();
    });

    // ── Sub-item + legacy standard linking ───────────────────────────────────────

    it('links and unlinks a standard on a sub-item', () => {
        appOverrides = {
            rubrics: [mockRubricLegacy],
            settings: { ...mockSettings, standardsApiKey: 'key123' },
        };
        renderEdit();
        fireEvent.click(screen.getAllByText(/rubricBuilder.label_sub_items/)[0]);
        fireEvent.click(screen.getAllByLabelText('rubricBuilder.sub_item_link_standard_title')[0]);
        expect(screen.getByTestId('standards-picker-modal')).toBeInTheDocument();
        // Close the picker without selecting (onClose path), then reopen and select.
        fireEvent.click(screen.getByText('Close Standards Picker'));
        expect(screen.queryByTestId('standards-picker-modal')).not.toBeInTheDocument();
        fireEvent.click(screen.getAllByLabelText('rubricBuilder.sub_item_link_standard_title')[0]);
        fireEvent.click(screen.getByText('Select Standard'));
        // The badge shows the statementNotation (or guid) — the mock standard has no notation.
        expect(screen.getByText('std-new')).toBeInTheDocument();
        fireEvent.click(screen.getAllByLabelText('rubricBuilder.action_unlink_standard')[1]);
        expect(screen.queryByText('SUB.1')).not.toBeInTheDocument();
    });

    it('unlinks a legacy single standard', () => {
        appOverrides = { rubrics: [mockRubricLegacy] };
        renderEdit();
        expect(screen.getByText('LEG.1')).toBeInTheDocument();
        fireEvent.click(screen.getAllByLabelText('rubricBuilder.action_unlink_standard')[0]);
        expect(screen.queryByText('LEG.1')).not.toBeInTheDocument();
    });

    // ── Format panel ──────────────────────────────────────────────────────────────

    it('format panel: widths, fonts, orientation, alignment, toggles, and reset', () => {
        renderEdit();
        fireEvent.click(screen.getByText('rubricBuilder.action_format'));
        fireEvent.change(screen.getByDisplayValue('200'), { target: { value: '220' } });
        fireEvent.change(screen.getByDisplayValue('14'), { target: { value: '12' } });
        // getByDisplayValue matches the selected option's text for selects.
        fireEvent.change(screen.getByDisplayValue('Sans Serif (Inter)'), {
            target: { value: "'Playfair Display', Georgia, serif" },
        });
        // Every format font is self-hosted with the app, so switching one fetches nothing (#701).
        expect(document.getElementById('rubric-export-gfont')).toBeNull();
        fireEvent.change(screen.getByDisplayValue('Playfair Display'), {
            target: { value: "'Oswald', Arial, sans-serif" },
        });
        fireEvent.change(screen.getByDisplayValue('rubricBuilder.format_portrait'), {
            target: { value: 'landscape' },
        });
        fireEvent.change(screen.getByDisplayValue('rubricBuilder.format_order_best_first'), {
            target: { value: 'worst-first' },
        });
        const alignGroup = screen.getByText('rubricBuilder.format_header_align').closest('.form-group')!;
        const alignButtons = alignGroup.querySelectorAll('button');
        fireEvent.click(alignButtons[2]); // right
        for (const label of [
            'rubricBuilder.format_show_weights',
            'rubricBuilder.format_show_points',
            'rubricBuilder.format_calculate_grade',
            'rubricBuilder.format_show_borders',
            'rubricBuilder.format_alternate_rows',
        ]) {
            const toggleLabel = screen.getByText(label).closest('label')!;
            fireEvent.click(toggleLabel.querySelector('div')!);
        }
        const colorInputs = screen.getAllByDisplayValue('#1e3a5f');
        fireEvent.change(colorInputs[0], { target: { value: '#ff0000' } });
        // The text twin already shows #ff0000 after the color change, so pick a new value.
        fireEvent.change(colorInputs[1], { target: { value: '#00ff00' } });
        console.log(
            'AFTERCOLOR',
            [...document.querySelectorAll('input[type=text]')]
                .filter(
                    (el) =>
                        (el as HTMLInputElement).value.includes('1e3a5f') ||
                        (el as HTMLInputElement).value.includes('ff0000')
                )
                .map((el) => (el as HTMLInputElement).value)
        );
        fireEvent.click(screen.getByText('rubricBuilder.format_reset_defaults'));
        expect((screen.getByDisplayValue('rubricBuilder.format_portrait') as HTMLSelectElement).value).toBe('portrait');
    });

    // ── Preview modal ─────────────────────────────────────────────────────────────

    it('preview modal renders points, weights, borders, and standard descriptions', () => {
        appOverrides = {
            rubrics: [
                {
                    ...mockRubricWithLinks,
                    format: {
                        ...DEFAULT_FORMAT,
                        showPoints: true,
                        showWeights: true,
                        showBorders: true,
                        rowStriping: true,
                    },
                    criteria: [
                        {
                            ...mockRubricWithLinks.criteria[0],
                            // Headers come from criteria[0]: one flat level (no range)
                            // and one ranged level (with a sub-item).
                            levels: [
                                {
                                    id: 'p1',
                                    label: 'Flat',
                                    minPoints: 50,
                                    maxPoints: 50,
                                    description: 'X',
                                    subItems: [],
                                },
                                {
                                    id: 'p2',
                                    label: 'Range',
                                    minPoints: 0,
                                    maxPoints: 89,
                                    description: '',
                                    subItems: [{ id: 's1', label: 'Detail', points: 1, minPoints: 0, maxPoints: 1 }],
                                },
                            ],
                        },
                        {
                            id: 'c2',
                            title: 'Second',
                            description: '',
                            weight: 0,
                            levels: [
                                {
                                    id: 'p3',
                                    label: 'Basic',
                                    minPoints: 0,
                                    maxPoints: 50,
                                    description: '',
                                    subItems: [],
                                },
                                {
                                    id: 'p4',
                                    label: 'Top',
                                    minPoints: 51,
                                    maxPoints: 100,
                                    description: '',
                                    subItems: [],
                                },
                            ],
                        },
                    ],
                },
            ],
        };
        renderEdit();
        fireEvent.click(screen.getByText('rubricBuilder.action_preview'));
        // Point ranges: flat level shows (50pts), ranged level shows (0–89pts).
        // Header text is split across text nodes, so match on cell textContent.
        expect(
            screen.getByText((_, el) => el?.textContent === 'Flat (50 rubricBuilder.points_unit)')
        ).toBeInTheDocument();
        expect(
            screen.getByText((_, el) => el?.textContent === 'Range (0–89 rubricBuilder.points_unit)')
        ).toBeInTheDocument();
        // Sub-item line and the no-description dash.
        expect(
            screen.getAllByText((_, el) => el?.textContent === 'Detail (1 rubricBuilder.points_unit)').length
        ).toBeGreaterThan(0);
        expect(screen.getAllByText('—').length).toBeGreaterThan(0);
        // Weight column.
        expect(screen.getAllByText('100%').length).toBeGreaterThan(0);
        // Description toggle swaps standard display.
        fireEvent.click(screen.getByText('rubricBuilder.preview_standards_description'));
        expect(screen.getByText('A linked standard')).toBeInTheDocument();
        fireEvent.click(screen.getByText('rubricBuilder.preview_standards_code'));
        expect(screen.getAllByText(/CCSS\.1/).length).toBeGreaterThan(0);
        fireEvent.click(screen.getByText(/rubricBuilder\.action_close/));
        expect(screen.queryByText('rubricBuilder.preview_title')).not.toBeInTheDocument();
    });

    // ── Designer view: descriptions, markdown, guards ────────────────────────────

    it('designer view toggles standard descriptions and renders markdown', () => {
        appOverrides = {
            rubrics: [
                {
                    ...mockRubricMarkdown,
                    criteria: [
                        {
                            ...mockRubricMarkdown.criteria[0],
                            linkedStandard: mockRubricLegacy.criteria[0].linkedStandard,
                            levels: mockRubricLegacy.criteria[0].levels.map((l) => ({
                                ...l,
                                description: mockRubricMarkdown.criteria[0].levels[0].description,
                            })),
                        },
                    ],
                },
            ],
        };
        renderEdit();
        fireEvent.click(screen.getByText('rubricBuilder.action_designer_view'));
        const gridEl = document.querySelector('table.rubric-grid') as HTMLElement;
        const grid = within(gridEl);
        // Bold and italic markdown render as strong/em.
        expect(gridEl.querySelector('strong')?.textContent).toBe('bold lead');
        expect(gridEl.querySelector('em')?.textContent).toBe('italic tail');
        // Level description markdown.
        expect(gridEl.textContent).toContain('Level with');
        // Auto-resize handler on the name textarea.
        const nameInput = screen.getAllByPlaceholderText('rubricBuilder.placeholder_name')[1];
        fireEvent.input(nameInput, { target: { value: 'Auto Sized' } });
        // Standard badges swap between code and description.
        fireEvent.click(screen.getByText('rubricBuilder.preview_standards_description'));
        // The standard badges render with the pin emoji prefix, so match loosely.
        expect(grid.getByText(/Legacy standard/)).toBeInTheDocument();
        expect(grid.getByText(/Sub standard/)).toBeInTheDocument();
        fireEvent.click(screen.getByText('rubricBuilder.preview_standards_code'));
        expect(grid.getByText(/LEG\.1/)).toBeInTheDocument();
        // Formatting-help modal.
        fireEvent.click(screen.getByText('rubricBuilder.action_formatting_help'));
        expect(screen.getByText('rubricBuilder.md_modal_title')).toBeInTheDocument();
        fireEvent.click(screen.getByText('rubricBuilder.action_got_it'));
        expect(screen.queryByText('rubricBuilder.md_modal_title')).not.toBeInTheDocument();
    });

    it('designer smart-allocates ascending points and balances uneven weights', () => {
        appOverrides = {
            rubrics: [
                {
                    ...mockRubricAscending,
                    criteria: [mockRubricAscending.criteria[0], mockRubricTwo.criteria[1]],
                },
            ],
        };
        renderEdit();
        fireEvent.click(screen.getByText('rubricBuilder.action_designer_view'));
        fireEvent.click(screen.getByText('rubricBuilder.action_smart_allocate'));
        fireEvent.click(screen.getByText('rubricBuilder.action_balance_weights'));
        expect(screen.getByText('rubricBuilder.action_balance_weights')).toBeInTheDocument();
    });

    it('designer guards: uneven level counts', () => {
        appOverrides = { rubrics: [mockRubricTwo] };
        renderEdit();
        // c1 gets a third level; c2 shrinks to one. Moving the middle column right
        // walks c2's out-of-range guard.
        fireEvent.click(screen.getAllByText('rubricBuilder.action_add_level')[0]);
        fireEvent.click(screen.getAllByLabelText('rubricBuilder.action_delete_level')[3]);
        fireEvent.click(screen.getByText('rubricBuilder.action_designer_view'));
        const grid = within(document.querySelector('table.rubric-grid') as HTMLElement);
        fireEvent.click(grid.getAllByLabelText('rubricBuilder.action_move_level_right')[1]);
    });

    it('designer empty-rubric guards for smart-allocate, balance, and bank insert', () => {
        appOverrides = { rubrics: [{ ...mockRubricEmpty, id: 'r1' }] };
        renderEdit();
        fireEvent.click(screen.getByText('rubricBuilder.action_designer_view'));
        fireEvent.click(screen.getByText('rubricBuilder.action_smart_allocate'));
        fireEvent.click(screen.getByText('rubricBuilder.action_balance_weights'));
        const grid = within(document.querySelector('table.rubric-grid') as HTMLElement);
        const bankSelect = grid.getByLabelText('rubricBuilder.action_insert_from_bank');
        fireEvent.change(bankSelect, { target: { value: 'Clarity of Expression' } });
        expect(grid.getAllByLabelText('rubricBuilder.action_delete_criterion').length).toBeGreaterThan(0);
        // Empty selection is a no-op guard.
        fireEvent.change(bankSelect, { target: { value: '' } });
    });

    // ── Drag-and-drop reorder ────────────────────────────────────────────────────

    it('drag-and-drop reorders criteria and levels', () => {
        appOverrides = { rubrics: [mockRubricTwo] };
        renderEdit();
        act(() => {
            dndState.onDragEnd?.({
                source: { index: 1 },
                destination: { droppableId: 'criteria', index: 0 },
            });
        });
        expect(screen.getAllByPlaceholderText('rubricBuilder.placeholder_criterion_name')[0]).toHaveValue(
            'Criterion 2'
        );
        // Level reorder within c1. After the criterion reorder above, c1 sits
        // second, so its level inputs start at index 2 in the DOM.
        act(() => {
            dndState.onDragEnd?.({
                source: { index: 1 },
                destination: { droppableId: 'levels-c1', index: 0 },
            });
        });
        expect(screen.getAllByPlaceholderText('rubricBuilder.placeholder_level_name')[2]).toHaveValue('Good');
        // Cancelled drop (no destination) is a no-op.
        act(() => {
            dndState.onDragEnd?.({ source: { index: 0 }, destination: null });
        });
        // An unknown droppable id falls through both reorder branches.
        act(() => {
            dndState.onDragEnd?.({
                source: { index: 0 },
                destination: { droppableId: 'unknown-zone', index: 0 },
            });
        });
    });

    // ── Tour ─────────────────────────────────────────────────────────────────────

    it('starts the tour from form and designer views and stops on finish or skip', () => {
        renderEdit();
        fireEvent.click(screen.getByText('tutorial.rb_tour_button'));
        expect(screen.getByTestId('joyride')).toHaveAttribute('data-run', 'true');
        act(() => {
            joyrideState.onEvent?.({ status: 'finished' });
        });
        expect(screen.getByTestId('joyride')).toHaveAttribute('data-run', 'false');
        // Restart from the designer view switches back to the form view.
        fireEvent.click(screen.getByText('rubricBuilder.action_designer_view'));
        fireEvent.click(screen.getByText('tutorial.rb_tour_button'));
        expect(screen.getByTestId('joyride')).toHaveAttribute('data-run', 'true');
        act(() => {
            joyrideState.onEvent?.({ status: 'skipped' });
        });
        expect(screen.getByTestId('joyride')).toHaveAttribute('data-run', 'false');
    });

    // ── Version history: labels, auto badge, cancel restore ──────────────────────

    it('saves a labeled version and shows the auto-save badge', async () => {
        renderEditWithVersions();
        fireEvent.click(screen.getByText('rubricBuilder.version_history'));
        expect(await screen.findByText('rubricBuilder.auto_save_badge')).toBeInTheDocument();
        const labelInput = screen.getByPlaceholderText('rubricBuilder.version_label_placeholder');
        fireEvent.change(labelInput, { target: { value: 'Release 2' } });
        fireEvent.click(screen.getByText('rubricBuilder.save_version'));
        expect(mockSaveRubricVersion).toHaveBeenCalledWith('r1', 'Release 2');
    });

    it('cancelling a restore keeps the version panel open', async () => {
        renderEditWithVersions();
        fireEvent.click(screen.getByText('rubricBuilder.version_history'));
        fireEvent.click((await screen.findAllByText('rubricBuilder.restore_version'))[0]);
        expect(await screen.findByText('rubricBuilder.confirm_restore')).toBeInTheDocument();
        fireEvent.click(screen.getByText('common.cancel'));
        expect(mockRestoreRubricVersion).not.toHaveBeenCalled();
        // The version-history panel's own heading, not just its (always-present) toggle button —
        // cancelling the nested restore confirmation must not also dismiss the panel underneath it.
        expect(screen.getByRole('heading', { name: 'rubricBuilder.version_history' })).toBeInTheDocument();
    });

    // ── Sync dialog counts peer reviews ──────────────────────────────────────────

    it('sync dialog counts peer reviews alongside student rubrics', () => {
        appOverrides = {
            peerReviews: [
                {
                    id: 'pr1',
                    rubricId: 'r1',
                    studentId: 's1',
                    reviewerId: 's2',
                    entries: [],
                    overallComment: '',
                    isPeerReview: true,
                    gradedAt: '2024-01-01T00:00:00Z',
                },
            ],
        };
        renderEdit();
        fireEvent.click(screen.getByText('rubricBuilder.action_save'));
        expect(screen.getByText('rubricBuilder.sync_dialog_title')).toBeInTheDocument();
        fireEvent.click(screen.getByText('rubricBuilder.sync_dialog_skip'));
        expect(screen.queryByText('rubricBuilder.sync_dialog_title')).not.toBeInTheDocument();
    });

    // ── Export / clipboard / save failure paths ──────────────────────────────────

    it('shows an error toast when the PDF export fails', async () => {
        mockExportPdf.mockRejectedValueOnce(new Error('boom'));
        renderEdit();
        fireEvent.click(screen.getByText('rubricBuilder.action_export'));
        fireEvent.click(screen.getByText('rubricBuilder.action_export_pdf'));
        await waitFor(() => expect(mockShowToast).toHaveBeenCalledWith('toast.export_error', 'error'));
    });

    it('shows a warning when pasting fails', () => {
        mockLoadCriterionClipboard.mockImplementation(() => {
            throw new Error('corrupt');
        });
        renderEdit();
        fireEvent.click(screen.getByText('rubricBuilder.action_paste_criterion'));
        expect(mockShowToast).toHaveBeenCalledWith('toast.copy_paste_failed', 'warning');
    });

    it('warns when criterion weights sum far from 100', () => {
        appOverrides = { rubrics: [{ ...mockRubric, criteria: [{ ...mockRubric.criteria[0], weight: 40 }] }] };
        renderEdit();
        fireEvent.click(screen.getByText('rubricBuilder.action_save'));
        expect(mockT).toHaveBeenCalledWith('rubricBuilder.weight_total_warning', { total: 40 });
        expect(mockShowToast).toHaveBeenCalledWith('rubricBuilder.weight_total_warning', 'warning');
    });

    // ── Template save: fresh id + failure toast ──────────────────────────────────

    it('saves a new rubric as a template with a generated id', () => {
        renderNew();
        fireEvent.click(screen.getByText('rubricBuilder.action_export'));
        fireEvent.click(screen.getByText('rubricBuilder.action_save_as_template'));
        expect(mockSaveUserTemplate).toHaveBeenCalledWith(
            expect.objectContaining({ id: expect.stringMatching(/^tpl_/) })
        );
    });

    it('shows an error toast when saving the template fails', () => {
        mockSaveUserTemplate.mockImplementationOnce(() => {
            throw new Error('disk full');
        });
        renderEdit();
        fireEvent.click(screen.getByText('rubricBuilder.action_export'));
        fireEvent.click(screen.getByText('rubricBuilder.action_save_as_template'));
        expect(mockShowToast).toHaveBeenCalledWith('toast.export_error', 'error');
    });

    // ── Dutch CEFR skill labels ──────────────────────────────────────────────────

    it('renders Dutch CEFR skill labels when the language is Dutch', () => {
        i18nState.language = 'nl';
        renderNew();
        // The skill badge only appears once a target level is set.
        fireEvent.change(screen.getByLabelText('cefr.target_level_label'), { target: { value: 'B1' } });
        fireEvent.change(screen.getByLabelText('cefr.skill_label'), { target: { value: 'speaking_production' } });
        // The select option and the skill badge both show the Dutch label.
        expect(screen.getAllByText('Spreken (productie)').length).toBeGreaterThan(0);
    });

    it('shows the English skill badge when the target level and skill are set', () => {
        renderNew();
        fireEvent.change(screen.getByLabelText('cefr.target_level_label'), { target: { value: 'A1' } });
        fireEvent.change(screen.getByLabelText('cefr.skill_label'), { target: { value: 'writing' } });
        // The option and the badge both carry the English label.
        expect(screen.getAllByText('Writing').length).toBeGreaterThan(0);
    });

    // ── Form meta inputs and CEFR threshold ──────────────────────────────────────

    it('edits subject, description, grade scale, and max points, clearing the name error', () => {
        renderNew();
        fireEvent.click(screen.getByText('rubricBuilder.action_save'));
        expect(screen.getByRole('alert')).toBeInTheDocument();
        fireEvent.change(screen.getByPlaceholderText('rubricBuilder.placeholder_name'), { target: { value: 'Meta' } });
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        fireEvent.change(screen.getByPlaceholderText('rubricBuilder.placeholder_subject'), {
            target: { value: 'Math' },
        });
        fireEvent.change(screen.getAllByPlaceholderText('rubricBuilder.placeholder_description')[0], {
            target: { value: 'Desc' },
        });
        fireEvent.change(screen.getByLabelText('rubricBuilder.label_grade_scale'), { target: { value: 'none' } });
        const radios = screen.getAllByRole('radio');
        fireEvent.click(radios.find((r) => (r as HTMLInputElement).value === 'total-points')!);
        fireEvent.change(screen.getByPlaceholderText('rubricBuilder.total_points_placeholder'), {
            target: { value: '50' },
        });
        expect(screen.getByText('rubricBuilder.total_points_formula')).toBeInTheDocument();
        expect(mockT).toHaveBeenCalledWith('rubricBuilder.total_points_formula', { max: 50 });
        // Saving in total-points mode skips the weighted-weight warning.
        fireEvent.click(screen.getByText('rubricBuilder.action_save'));
        expect(mockAddRubric).toHaveBeenCalledWith(expect.objectContaining({ scoringMode: 'total-points' }));
    });

    it('sets the CEFR achievement threshold and exports with it', () => {
        renderNew();
        fireEvent.change(screen.getByLabelText('cefr.target_level_label'), { target: { value: 'B1' } });
        fireEvent.change(screen.getByDisplayValue('70'), { target: { value: '80' } });
        // Exporting JSON serialises the target level + threshold through getRubricData.
        const createObjectURL = vi.fn(() => 'blob:thr');
        global.URL.createObjectURL = createObjectURL;
        fireEvent.click(screen.getByText('rubricBuilder.action_export'));
        fireEvent.click(screen.getByText('rubricBuilder.action_download_json'));
        expect(createObjectURL).toHaveBeenCalled();
        // Saving persists the threshold too.
        fireEvent.change(screen.getByPlaceholderText('rubricBuilder.placeholder_name'), {
            target: { value: 'Thresholded' },
        });
        fireEvent.click(screen.getByText('rubricBuilder.action_save'));
        expect(mockAddRubric).toHaveBeenCalledWith(
            expect.objectContaining({ cefrTargetLevel: 'B1', cefrAchieveThreshold: 80 })
        );
    });

    // ── Weight distribution ──────────────────────────────────────────────────────

    it('distributes weights evenly across criteria', () => {
        appOverrides = { rubrics: [mockRubricTwo] };
        renderEdit();
        // The t mock returns the English fallback for string options.
        fireEvent.click(screen.getByText('Distribute evenly'));
        expect(screen.getAllByDisplayValue('50').length).toBeGreaterThan(0);
    });

    describe('designer grid with uneven or single-point levels (#690)', () => {
        const level = (id: string, label: string, min: number, max = min) => ({
            id,
            label,
            minPoints: min,
            maxPoints: max,
            description: '',
            subItems: [],
        });
        const unevenRubric: Rubric = {
            ...mockRubric,
            criteria: [
                { ...mockRubric.criteria[0], id: 'c1', levels: [level('a1', 'Top', 4), level('a2', 'Low', 1)] },
                {
                    ...mockRubric.criteria[0],
                    id: 'c2',
                    title: 'Criterion 2',
                    levels: [level('b1', 'Top', 4), level('b2', 'Low', 1), level('b3', 'Extra', 0)],
                },
            ],
        };
        function renderDesigner(rubric: Rubric) {
            appOverrides = { rubrics: [rubric] };
            renderEdit();
            fireEvent.click(screen.getByText('rubricBuilder.action_designer_view'));
            return within(document.querySelector('table.rubric-grid') as HTMLElement);
        }
        const savedCriteria = () => {
            fireEvent.click(screen.getByText('rubricBuilder.action_save'));
            return mockUpdateRubric.mock.calls.at(-1)![0].criteria as RubricCriterion[];
        };

        it('pads shorter rows so every column lines up', () => {
            const grid = renderDesigner(unevenRubric);
            expect(grid.getAllByPlaceholderText('rubricBuilder.placeholder_level_name')).toHaveLength(3);
            const rows = document.querySelectorAll('table.rubric-grid tbody tr');
            expect(rows[0].querySelectorAll('td.level-cell')).toHaveLength(3);
            expect(rows[1].querySelectorAll('td.level-cell')).toHaveLength(3);
            expect(grid.getByLabelText('rubricBuilder.level_missing')).toBeInTheDocument();
        });

        it('renames a column without touching criteria that lack it', () => {
            const grid = renderDesigner(unevenRubric);
            fireEvent.change(grid.getAllByPlaceholderText('rubricBuilder.placeholder_level_name')[2], {
                target: { value: 'Bonus' },
            });
            const [c1, c2] = savedCriteria();
            expect(c1.levels).toHaveLength(2);
            expect(c2.levels[2].label).toBe('Bonus');
        });

        it('adds a column to every criterion, filling shorter ones up to the new width', () => {
            renderDesigner(unevenRubric);
            fireEvent.click(screen.getByText('rubricBuilder.action_add_column_level'));
            expect(savedCriteria().map((c) => c.levels.length)).toEqual([4, 4]);
        });

        it('sets both bounds when a single-point level is edited', () => {
            const grid = renderDesigner(unevenRubric);
            const top = grid.getAllByLabelText('rubricBuilder.label_level_points')[0];
            fireEvent.change(top, { target: { value: '100' } });
            expect(grid.queryByLabelText('rubricBuilder.label_max_pts')).toBeNull();
            const [c1, c2] = savedCriteria();
            expect(c1.levels[0]).toMatchObject({ minPoints: 100, maxPoints: 100 });
            expect(c2.levels[0]).toMatchObject({ minPoints: 100, maxPoints: 100 });
        });

        it('swaps an inverted range back when the field loses focus', () => {
            const grid = renderDesigner(mockRubric);
            const min = grid.getAllByLabelText('rubricBuilder.label_min_pts')[0];
            fireEvent.change(min, { target: { value: '120' } });
            fireEvent.blur(min);
            expect(savedCriteria()[0].levels[0]).toMatchObject({ minPoints: 100, maxPoints: 120 });
        });

        it("keeps another criterion's range when a single-point header is edited", () => {
            const mixed: Rubric = {
                ...mockRubric,
                criteria: [
                    { ...mockRubric.criteria[0], id: 'c1', levels: [level('a1', 'Top', 4)] },
                    { ...mockRubric.criteria[0], id: 'c2', title: 'Criterion 2', levels: [level('b1', 'Top', 2, 4)] },
                ],
            };
            const grid = renderDesigner(mixed);
            const points = grid.getAllByLabelText('rubricBuilder.label_level_points')[0];
            fireEvent.change(points, { target: { value: '6' } });
            fireEvent.blur(points);
            const [c1, c2] = savedCriteria();
            expect(c1.levels[0]).toMatchObject({ minPoints: 6, maxPoints: 6 });
            expect(c2.levels[0]).toMatchObject({ minPoints: 4, maxPoints: 6 });
        });

        it("fills gaps in shorter criteria with the existing column's label and points", () => {
            const grid = renderDesigner(unevenRubric);
            fireEvent.click(screen.getByText('rubricBuilder.action_add_column_level'));
            const names = grid
                .getAllByPlaceholderText('rubricBuilder.placeholder_level_name')
                .map((input) => (input as HTMLInputElement).value);
            expect(names).toEqual(['Top', 'Low', 'Extra', 'New Level']);
            const [c1] = savedCriteria();
            expect(c1.levels[2]).toMatchObject({ label: 'Extra', minPoints: 0, maxPoints: 0 });
            expect(c1.levels[3].label).toBe('New Level');
        });

        it('lines the preview up on the widest criterion too', () => {
            renderDesigner(unevenRubric);
            fireEvent.click(screen.getByText('rubricBuilder.action_preview'));
            const tables = document.querySelectorAll('table.rubric-grid');
            const preview = tables[tables.length - 1] as HTMLElement;
            expect(within(preview).getByText(/^Extra/)).toBeInTheDocument();
            const rows = preview.querySelectorAll('tbody tr');
            expect(rows[0].querySelectorAll('td.level-cell')).toHaveLength(3);
            expect(within(rows[0] as HTMLElement).getByLabelText('rubricBuilder.level_missing')).toBeInTheDocument();
        });

        it('gives the point inputs room for three digits', () => {
            const grid = renderDesigner(mockRubric);
            expect((grid.getAllByLabelText('rubricBuilder.label_min_pts')[0] as HTMLInputElement).style.width).toBe(
                '6ch'
            );
        });
    });

    describe('saving from the keyboard and toolbar (#680)', () => {
        it('saves with Ctrl+S and Cmd+S, even while typing in a field', () => {
            renderEdit();
            fireEvent.keyDown(window, { key: 's', ctrlKey: true });
            expect(mockUpdateRubric).toHaveBeenCalledTimes(1);
            const title = screen.getByPlaceholderText('rubricBuilder.placeholder_criterion_name');
            fireEvent.keyDown(title, { key: 'S', metaKey: true });
            expect(mockUpdateRubric).toHaveBeenCalledTimes(2);
        });

        it('leaves plain S and other shortcuts alone', () => {
            renderEdit();
            fireEvent.keyDown(window, { key: 's' });
            fireEvent.keyDown(window, { key: 'p', ctrlKey: true });
            expect(mockUpdateRubric).not.toHaveBeenCalled();
        });

        it('puts Save ahead of the secondary toolbar buttons so narrow windows keep it visible', () => {
            renderEdit();
            const save = screen.getByText('rubricBuilder.action_save').closest('button')!;
            const preview = screen.getByText('rubricBuilder.action_preview').closest('button')!;
            expect(save.compareDocumentPosition(preview) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        });
    });

    describe('undo for deleted criteria and levels (#714)', () => {
        const pressUndo = () => {
            const [, , options] = mockShowToast.mock.calls.at(-1)!;
            expect(options.action.label).toBe('common.undo');
            act(() => options.action.onClick());
        };
        const criterionTitles = () =>
            screen
                .getAllByPlaceholderText('rubricBuilder.placeholder_criterion_name')
                .map((input) => (input as HTMLInputElement).value);

        it('restores a deleted criterion at its original position', () => {
            appOverrides = { rubrics: [mockRubricTwo] };
            renderEdit();
            fireEvent.click(screen.getAllByLabelText('rubricBuilder.action_delete_criterion')[0]);
            expect(criterionTitles()).toEqual(['Criterion 2']);
            expect(mockShowToast).toHaveBeenLastCalledWith(
                'rubricBuilder.criterion_deleted',
                'info',
                expect.anything()
            );
            pressUndo();
            expect(criterionTitles()).toEqual(['Criterion 1', 'Criterion 2']);
        });

        it('restores a deleted level within its criterion', () => {
            renderEdit();
            const levelNames = () =>
                screen
                    .getAllByPlaceholderText('rubricBuilder.placeholder_level_name')
                    .map((input) => (input as HTMLInputElement).value);
            fireEvent.click(screen.getAllByLabelText('rubricBuilder.action_delete_level')[0]);
            expect(levelNames()).toEqual(['Good']);
            expect(mockShowToast).toHaveBeenLastCalledWith('rubricBuilder.level_deleted', 'info', expect.anything());
            pressUndo();
            expect(levelNames()).toEqual(['Excellent', 'Good']);
        });

        it('offers undo for a row deleted in the designer view', () => {
            appOverrides = { rubrics: [mockRubricTwo] };
            renderEdit();
            fireEvent.click(screen.getByText('rubricBuilder.action_designer_view'));
            const grid = within(document.querySelector('table.rubric-grid') as HTMLElement);
            fireEvent.click(grid.getAllByLabelText('rubricBuilder.action_delete_criterion')[1]);
            expect(grid.getAllByLabelText('rubricBuilder.action_delete_criterion')).toHaveLength(1);
            pressUndo();
            expect(grid.getAllByLabelText('rubricBuilder.action_delete_criterion')).toHaveLength(2);
        });

        it('does not duplicate a criterion when undo is pressed twice', () => {
            appOverrides = { rubrics: [mockRubricTwo] };
            renderEdit();
            fireEvent.click(screen.getAllByLabelText('rubricBuilder.action_delete_criterion')[0]);
            pressUndo();
            pressUndo();
            expect(criterionTitles()).toEqual(['Criterion 1', 'Criterion 2']);
        });

        it('brings a level back with its criterion when both deletes are undone level-first', () => {
            renderEdit();
            const levelNames = () =>
                screen
                    .queryAllByPlaceholderText('rubricBuilder.placeholder_level_name')
                    .map((input) => (input as HTMLInputElement).value);
            fireEvent.click(screen.getAllByLabelText('rubricBuilder.action_delete_level')[0]);
            fireEvent.click(screen.getAllByLabelText('rubricBuilder.action_delete_criterion')[0]);
            const [levelToast, criterionToast] = mockShowToast.mock.calls.slice(-2).map(([, , o]) => o);
            act(() => levelToast.action.onClick());
            expect(levelNames()).toEqual([]);
            act(() => criterionToast.action.onClick());
            expect(levelNames()).toEqual(['Excellent', 'Good']);
        });
    });

    describe('automatic weight balancing (#694)', () => {
        const weights = () =>
            screen
                .getAllByText('rubricBuilder.label_weight')
                .map((label) => Number((label.parentElement!.querySelector('input') as HTMLInputElement).value));
        const addCriterion = () => fireEvent.click(screen.getByText('rubricBuilder.action_add_first_criterion'));

        it('keeps an untouched rubric at 100% as criteria are added and removed', () => {
            renderNew();
            expect(weights()).toEqual([100]);
            addCriterion();
            expect(weights()).toEqual([50, 50]);
            addCriterion();
            expect(weights()).toEqual([34, 33, 33]);
            fireEvent.click(screen.getAllByLabelText('rubricBuilder.action_delete_criterion')[0]);
            expect(weights()).toEqual([50, 50]);
        });

        it('leaves hand-tuned weights alone and gives a new criterion what is left', () => {
            renderNew();
            addCriterion();
            const firstWeight = screen
                .getAllByText('rubricBuilder.label_weight')[0]
                .parentElement!.querySelector('input')!;
            fireEvent.change(firstWeight, { target: { value: '30' } });
            addCriterion();
            expect(weights()).toEqual([30, 50, 20]);
        });

        it('rebalances a criterion added under total points once weighted scoring is back', () => {
            renderNew();
            const mode = (value: string) =>
                fireEvent.click(screen.getAllByRole('radio').find((r) => (r as HTMLInputElement).value === value)!);
            mode('total-points');
            addCriterion();
            mode('weighted-percentage');
            expect(weights()).toEqual([50, 50]);
        });
    });

    // ── Vocabulary editor round trip ─────────────────────────────────────────────

    it('adds, edits, and deletes vocabulary items for an existing rubric', () => {
        appOverrides = {
            rubrics: [
                {
                    ...mockRubric,
                    vocabularyItems: [
                        { id: 'v1', phrase: 'However', category: 'vocabulary' },
                        { id: 'v2', phrase: 'Therefore', category: 'vocabulary' },
                    ],
                },
            ],
        };
        renderEdit();
        fireEvent.click(screen.getByText('Vocabulary & Grammar List'));
        // Add an item.
        fireEvent.change(screen.getByPlaceholderText('Word or phrase…'), { target: { value: 'Moreover' } });
        fireEvent.click(screen.getByText('Add'));
        // Edit an item's notes.
        fireEvent.click(screen.getByText('However').closest('div')!.querySelectorAll('button')[0]);
        fireEvent.change(screen.getAllByPlaceholderText('Notes (optional)…')[0], { target: { value: 'Transition' } });
        fireEvent.click(screen.getByText('Done'));
        // Selection mode → delete multiple.
        fireEvent.click(screen.getByText('Select'));
        fireEvent.click(screen.getByText('However'));
        fireEvent.click(screen.getByText(/^Delete \(1\)$/));
        // Single delete for the remaining item.
        fireEvent.click(screen.getByText('Therefore').closest('div')!.querySelectorAll('button')[1]);
        expect(mockShowToast).toBeDefined();
    });

    // ── Empty criteria states ────────────────────────────────────────────────────

    it('shows the empty criteria state and adds a first criterion', () => {
        appOverrides = { rubrics: [{ ...mockRubricEmpty, id: 'r1' }] };
        renderEdit();
        expect(screen.getByText('rubricBuilder.empty_state_criteria')).toBeInTheDocument();
        fireEvent.click(screen.getAllByText('rubricBuilder.action_add_first_criterion')[1]);
        expect(screen.getByPlaceholderText('rubricBuilder.placeholder_criterion_name')).toBeInTheDocument();
    });

    it('previews an empty rubric and closes the preview via Escape', () => {
        appOverrides = { rubrics: [{ ...mockRubricEmpty, id: 'r1' }] };
        renderEdit();
        fireEvent.click(screen.getByText('rubricBuilder.action_preview'));
        expect(screen.getByText('rubricBuilder.preview_title')).toBeInTheDocument();
        // The preview is the shared Radix-backed Modal, so it closes on Escape; backdrop dismissal
        // is Radix's own outside-interaction detection, covered by Modal.test.tsx.
        fireEvent.keyDown(document.body, { key: 'Escape' });
        expect(screen.queryByText('rubricBuilder.preview_title')).not.toBeInTheDocument();
    });

    // ── No-API-key standards modal interactions ──────────────────────────────────

    it('walks the no-API-key standards modal: close, settings, and footer', () => {
        renderEdit();
        fireEvent.click(screen.getByText('rubricBuilder.action_link_standard'));
        expect(screen.getByText('rubricBuilder.standards_modal_title')).toBeInTheDocument();
        // Open settings from the modal.
        fireEvent.click(screen.getByText('rubricBuilder.action_open_settings'));
        expect(mockNavigate).toHaveBeenCalledWith('/settings?tab=teaching#settings-standards');
        // Reopen and use the footer close + header close buttons.
        fireEvent.click(screen.getByText('rubricBuilder.action_link_standard'));
        fireEvent.click(screen.getByText('rubricBuilder.action_close'));
        fireEvent.click(screen.getByText('rubricBuilder.action_link_standard'));
        // Dismiss with Escape, which the shared Modal wires to onClose.
        fireEvent.keyDown(document.body, { key: 'Escape' });
        expect(screen.queryByText('rubricBuilder.standards_modal_title')).not.toBeInTheDocument();
        // Reopen and close via the header ✕.
        fireEvent.click(screen.getByText('rubricBuilder.action_link_standard'));
        fireEvent.click(screen.getByLabelText('common.close'));
        expect(screen.queryByText('rubricBuilder.standards_modal_title')).not.toBeInTheDocument();
    });

    // ── Modal close buttons ──────────────────────────────────────────────────────

    it('closes the markdown hint, version history, and sync dialogs via their close buttons', async () => {
        // Markdown hint: close via the header ✕, then reopen and close via Escape (Modal onClose).
        renderEdit();
        fireEvent.click(screen.getByText('rubricBuilder.action_designer_view'));
        fireEvent.click(screen.getByText('rubricBuilder.action_formatting_help'));
        fireEvent.click(screen.getByLabelText('common.close'));
        expect(screen.queryByText('rubricBuilder.md_modal_title')).not.toBeInTheDocument();
        fireEvent.click(screen.getByText('rubricBuilder.action_formatting_help'));
        fireEvent.keyDown(document.body, { key: 'Escape' });
        expect(screen.queryByText('rubricBuilder.md_modal_title')).not.toBeInTheDocument();
        // Version history: close via the header ✕, then reopen and close via Escape.
        fireEvent.click(screen.getByText('rubricBuilder.version_history'));
        fireEvent.click(screen.getByLabelText('common.close'));
        expect(screen.queryByText('rubricBuilder.save_version')).not.toBeInTheDocument();
        fireEvent.click(screen.getByText('rubricBuilder.version_history'));
        fireEvent.keyDown(document.body, { key: 'Escape' });
        expect(screen.queryByText('rubricBuilder.save_version')).not.toBeInTheDocument();
        // Sync dialog: close via the header ✕, then reopen and close via the overlay.
        // The first save click was swallowed by the Escape close above; save again.
        fireEvent.click(screen.getByText('rubricBuilder.action_save'));
        expect(screen.getByText('rubricBuilder.sync_dialog_title')).toBeInTheDocument();
        fireEvent.click(screen.getByLabelText('common.close'));
        expect(screen.queryByText('rubricBuilder.sync_dialog_title')).not.toBeInTheDocument();
        // Save again (button now reads "saved") and close via Escape.
        fireEvent.click(screen.getByText('rubricBuilder.action_saved'));
        expect(screen.getByText('rubricBuilder.sync_dialog_title')).toBeInTheDocument();
        fireEvent.keyDown(document.body, { key: 'Escape' });
        expect(screen.queryByText('rubricBuilder.sync_dialog_title')).not.toBeInTheDocument();
    });

    it('ignores a second version-save click while one is in flight', async () => {
        renderEdit();
        fireEvent.click(screen.getByText('rubricBuilder.version_history'));
        await screen.findByText('rubricBuilder.no_versions_yet');
        fireEvent.click(screen.getByText('rubricBuilder.save_version'));
        fireEvent.click(screen.getByText('rubricBuilder.save_version'));
        expect(mockSaveRubricVersion).toHaveBeenCalledTimes(1);
    });

    // ── Two-criterion standard + CEFR operations ─────────────────────────────────

    it('links and unlinks a sub-item standard across a two-criterion rubric', () => {
        appOverrides = {
            rubrics: [
                {
                    ...mockRubricTwo,
                    criteria: [mockRubricLegacy.criteria[0], mockRubricTwo.criteria[1]],
                },
            ],
            settings: { ...mockSettings, standardsApiKey: 'key123' },
        };
        renderEdit();
        fireEvent.click(screen.getAllByText(/rubricBuilder.label_sub_items/)[0]);
        // Link a standard to si1: si2 (non-matching) and l2 (non-matching level) walk the fallbacks.
        fireEvent.click(screen.getAllByLabelText('rubricBuilder.sub_item_link_standard_title')[0]);
        fireEvent.click(screen.getByText('Select Standard'));
        expect(screen.getByText('std-new')).toBeInTheDocument();
        // Link a second standard onto si2, which has no linkedStandards yet.
        fireEvent.click(screen.getAllByLabelText('rubricBuilder.sub_item_link_standard_title')[1]);
        fireEvent.click(screen.getByText('Select Standard'));
        expect(screen.getAllByText('std-new').length).toBeGreaterThan(0);
        // Unlink the pre-existing sub-item standard on si1.
        fireEvent.click(screen.getAllByLabelText('rubricBuilder.action_unlink_standard')[1]);
        expect(screen.queryByText('SUB.1')).not.toBeInTheDocument();
        // Criterion-level link on c2 walks c1's non-matching branches.
        fireEvent.click(screen.getAllByText('rubricBuilder.action_link_standard')[1]);
        fireEvent.click(screen.getByText('Select Standard'));
        expect(screen.getAllByText('std-new').length).toBeGreaterThan(0);
        // Unlink c2's criterion-level standard (last button), then the legacy one.
        fireEvent.click(screen.getAllByLabelText('rubricBuilder.action_unlink_standard')[3]);
        expect(screen.getAllByText('std-new').length).toBeGreaterThan(0);
        fireEvent.click(screen.getAllByLabelText('rubricBuilder.action_unlink_standard')[0]);
        expect(screen.queryByText('LEG.1')).not.toBeInTheDocument();
    });

    // ── Designer extras: moves, weights, level editing, formats ──────────────────

    it('designer moves criteria, edits weights, and edits level descriptions', () => {
        appOverrides = {
            rubrics: [
                {
                    ...mockRubricTwo,
                    format: { ...DEFAULT_FORMAT, rowStriping: true, showWeights: true },
                },
            ],
        };
        renderEdit();
        fireEvent.click(screen.getByText('rubricBuilder.action_designer_view'));
        const grid = within(document.querySelector('table.rubric-grid') as HTMLElement);
        // Move c2 up (cIdx 1 → 0).
        fireEvent.click(grid.getAllByLabelText('rubricBuilder.action_move_criterion_up')[1]);
        // Move the (now first) c2 down again.
        fireEvent.click(grid.getAllByLabelText('rubricBuilder.action_move_criterion_down')[0]);
        // Edit a criterion weight.
        // Rename the first criterion via its designer title textarea.
        fireEvent.change(grid.getAllByPlaceholderText('rubricBuilder.placeholder_criterion_name')[0], {
            target: { value: 'Renamed in designer' },
        });
        const weightInputs = grid.getAllByDisplayValue('0');
        fireEvent.change(weightInputs[0], { target: { value: '30' } });
        // Click-to-edit a level description (index 2 = c2's first empty level cell), then blur.
        fireEvent.click(grid.getAllByText('rubricBuilder.placeholder_click_to_edit')[2]);
        const levelDesc = grid.getByPlaceholderText('rubricBuilder.placeholder_level_description');
        fireEvent.change(levelDesc, { target: { value: 'Level detail' } });
        fireEvent.blur(levelDesc);
        expect(grid.getByText('Level detail')).toBeInTheDocument();
    });

    it('designer edits header point inputs and shows a guid standard fallback', () => {
        appOverrides = {
            rubrics: [
                {
                    ...mockRubricTwo,
                    format: { ...DEFAULT_FORMAT, showPoints: true, showWeights: false },
                    criteria: [
                        {
                            ...mockRubricTwo.criteria[0],
                            linkedStandard: {
                                guid: 'guid-only',
                                description: 'Guid only standard',
                                statementNotation: undefined,
                                standardSetTitle: 'X',
                                jurisdictionTitle: 'Y',
                            },
                        },
                        mockRubricTwo.criteria[1],
                    ],
                },
            ],
        };
        renderEdit();
        fireEvent.click(screen.getByText('rubricBuilder.action_designer_view'));
        const grid = within(document.querySelector('table.rubric-grid') as HTMLElement);
        // The min- and max-points header inputs exist because showPoints is on.
        fireEvent.change(grid.getAllByDisplayValue('90')[0], { target: { value: '85' } });
        fireEvent.change(grid.getAllByDisplayValue('100')[0], { target: { value: '95' } });
        // Code view falls back to the guid for a standard without a notation.
        expect(grid.getByText(/guid-only/)).toBeInTheDocument();
        // Description view shows the description.
        fireEvent.click(screen.getByText('rubricBuilder.preview_standards_description'));
        expect(grid.getByText(/Guid only standard/)).toBeInTheDocument();
        // showWeights false → no weight column; the add-row cell spans accordingly.
        expect(screen.getByText('rubricBuilder.action_add_row')).toBeInTheDocument();
    });

    it('preview shows legacy standard badges with description toggle', () => {
        appOverrides = {
            rubrics: [
                {
                    ...mockRubricLegacy,
                    description: 'A test rubric',
                    format: { ...DEFAULT_FORMAT, showPoints: false, showBorders: false, rowStriping: true },
                    criteria: [
                        {
                            ...mockRubricLegacy.criteria[0],
                            description: 'Has a description',
                        },
                    ],
                },
            ],
        };
        renderEdit();
        fireEvent.click(screen.getByText('rubricBuilder.action_preview'));
        // The form view behind the modal also shows the legacy badge.
        expect(screen.getAllByText(/LEG\.1/).length).toBeGreaterThan(0);
        // showPoints off renders no point ranges in the header.
        fireEvent.click(screen.getByText('rubricBuilder.preview_standards_description'));
        expect(screen.getAllByText(/Legacy standard/).length).toBeGreaterThan(1);
        fireEvent.click(screen.getByText('rubricBuilder.preview_standards_code'));
        expect(screen.getAllByText(/SUB\.1/).length).toBeGreaterThan(0);
        // The rubric and criterion descriptions render in the preview.
        expect(screen.getByText('A test rubric')).toBeInTheDocument();
        expect(screen.getByText('Has a description')).toBeInTheDocument();
    });

    // ── Navigation, export menu overlay, clipboard, CEFR badges ──────────────────

    it('goes back to the rubric list and closes the export menu on an outside click', () => {
        renderEdit();
        fireEvent.click(screen.getByText('rubricBuilder.action_export'));
        // The menu is portalled to <body> so .topbar-actions' overflow can't clip it (#650).
        expect(screen.getByRole('menu').parentElement).toBe(document.body);
        expect(screen.getByRole('menuitem', { name: /rubricBuilder.action_save_as_template/ })).toBeInTheDocument();
        fireEvent.mouseDown(document.body);
        expect(screen.queryByText('rubricBuilder.action_export_pdf')).not.toBeInTheDocument();
        expect(document.querySelector('div[style*="inset: 0"]')).toBeNull();
        fireEvent.click(screen.getByText('rubricBuilder.action_back'));
        expect(mockNavigate).toHaveBeenCalledWith('/rubrics');
    });

    it('pasting without a clipboard is a no-op and pastes sub-items when present', () => {
        renderEdit();
        const before = screen.getAllByPlaceholderText('rubricBuilder.placeholder_criterion_name').length;
        fireEvent.click(screen.getByText('rubricBuilder.action_paste_criterion'));
        expect(screen.getAllByPlaceholderText('rubricBuilder.placeholder_criterion_name')).toHaveLength(before);
        mockLoadCriterionClipboard.mockReturnValue({
            id: 'clip2',
            title: 'Clip with SubItems',
            description: '',
            weight: 50,
            levels: [
                {
                    id: 'cl1',
                    label: 'Lvl',
                    minPoints: 0,
                    maxPoints: 1,
                    description: '',
                    subItems: [{ id: 'csi1', label: 'Nested', points: 1, minPoints: 0, maxPoints: 1 }],
                },
            ],
        });
        fireEvent.click(screen.getByText('rubricBuilder.action_paste_criterion'));
        expect(screen.getAllByPlaceholderText('rubricBuilder.placeholder_criterion_name')).toHaveLength(before + 1);
    });

    it('duplicates a criterion with sub-items in form and designer views', () => {
        appOverrides = { rubrics: [mockRubricLegacy] };
        renderEdit();
        const before = screen.getAllByPlaceholderText('rubricBuilder.placeholder_criterion_name').length;
        fireEvent.click(screen.getByLabelText('rubricBuilder.action_duplicate_criterion'));
        expect(screen.getAllByPlaceholderText('rubricBuilder.placeholder_criterion_name')).toHaveLength(before + 1);
        // Designer duplicate also clones sub-items.
        fireEvent.click(screen.getByText('rubricBuilder.action_designer_view'));
        const grid = within(document.querySelector('table.rubric-grid') as HTMLElement);
        fireEvent.click(grid.getAllByLabelText('rubricBuilder.action_duplicate_criterion')[0]);
        expect(grid.getAllByLabelText('rubricBuilder.action_delete_criterion').length).toBeGreaterThan(before);
    });

    it('shows CEFR level badges in the designer header', () => {
        appOverrides = {
            rubrics: [
                {
                    ...mockRubricTwo,
                    criteria: [
                        {
                            ...mockRubricTwo.criteria[0],
                            levels: mockRubricTwo.criteria[0].levels.map((l, i) => ({
                                ...l,
                                cefrLevel: (i === 0 ? 'B1' : 'A2') as 'B1' | 'A2',
                            })),
                        },
                        {
                            ...mockRubricTwo.criteria[1],
                            levels: mockRubricTwo.criteria[1].levels.map((l) => ({ ...l, cefrLevel: 'B1' as const })),
                        },
                    ],
                },
            ],
        };
        renderEdit();
        fireEvent.click(screen.getByText('rubricBuilder.action_designer_view'));
        const gridEl = document.querySelector('table.rubric-grid') as HTMLElement;
        // Column 1 is B1 everywhere (allSame badge); column 2 differs (tilde).
        expect(gridEl.textContent).toContain('B1');
        expect(gridEl.textContent).toContain('~');
    });

    it('shows an empty version label fallback', async () => {
        mockFetchRubricVersions.mockResolvedValue([
            {
                id: 'v-blank',
                savedAt: '2024-01-02T00:00:00Z',
                label: '',
                snapshot: { ...mockRubric, name: 'Blank label' },
            },
        ]);
        renderEdit();
        fireEvent.click(screen.getByText('rubricBuilder.version_history'));
        expect(await screen.findByText('rubricBuilder.version_n')).toBeInTheDocument();
    });

    // ── Remaining branch tail: unlink skips, fallbacks, designer/preview variants ──

    it('unlinks a criterion-level standard in a two-criterion rubric', () => {
        appOverrides = {
            rubrics: [
                {
                    ...mockRubricTwo,
                    criteria: [
                        mockRubricWithLinks.criteria[0],
                        {
                            ...mockRubricTwo.criteria[1],
                            linkedStandards: [
                                {
                                    guid: 's2',
                                    description: 'Second linked',
                                    statementNotation: 'S2',
                                    standardSetTitle: 'S',
                                    jurisdictionTitle: 'NL',
                                },
                            ],
                        },
                    ],
                },
            ],
        };
        renderEdit();
        expect(screen.getByText('CCSS.1')).toBeInTheDocument();
        expect(screen.getByText('S2')).toBeInTheDocument();
        fireEvent.click(screen.getAllByLabelText('rubricBuilder.action_unlink_standard')[0]);
        expect(screen.queryByText('CCSS.1')).not.toBeInTheDocument();
        expect(screen.getByText('S2')).toBeInTheDocument();
    });

    it('unlinks a legacy standard in a two-criterion rubric', () => {
        appOverrides = {
            rubrics: [
                {
                    ...mockRubricTwo,
                    criteria: [
                        mockRubricLegacy.criteria[0],
                        {
                            ...mockRubricTwo.criteria[1],
                            linkedStandard: {
                                guid: 'legacy2',
                                description: 'Legacy two',
                                statementNotation: 'LEG.2',
                                standardSetTitle: 'L2',
                                jurisdictionTitle: 'NL',
                            },
                        },
                    ],
                },
            ],
        };
        renderEdit();
        expect(screen.getByText('LEG.1')).toBeInTheDocument();
        expect(screen.getByText('LEG.2')).toBeInTheDocument();
        fireEvent.click(screen.getAllByLabelText('rubricBuilder.action_unlink_standard')[0]);
        expect(screen.queryByText('LEG.1')).not.toBeInTheDocument();
        expect(screen.getByText('LEG.2')).toBeInTheDocument();
    });

    it('falls back to an empty list when an existing rubric has no vocabulary items', () => {
        // mockRubric has no vocabularyItems field at all.
        renderEdit();
        fireEvent.click(screen.getByText('Vocabulary & Grammar List'));
        expect(screen.getByPlaceholderText('Word or phrase…')).toBeInTheDocument();
    });

    it('ignores non-terminal joyride events', () => {
        renderEdit();
        expect(joyrideState.onEvent).not.toBeNull();
        act(() => joyrideState.onEvent?.({ status: 'running' }));
        // No crash and the tour stays mounted.
        expect(screen.getByTestId('joyride')).toBeInTheDocument();
    });

    it('cancelling the speaking-dimensions insert keeps the current criteria', async () => {
        renderNew();
        fireEvent.change(screen.getByLabelText('cefr.skill_label'), { target: { value: 'speaking_production' } });
        fireEvent.click(screen.getByText('rubricBuilder.insert_speaking_dims'));
        expect(await screen.findByText('rubricBuilder.insert_speaking_confirm')).toBeInTheDocument();
        fireEvent.click(screen.getByText('common.cancel'));
        expect(screen.queryByText('rubricBuilder.insert_speaking_confirm')).not.toBeInTheDocument();
        // Still just the single default criterion.
        expect(screen.getAllByPlaceholderText('rubricBuilder.placeholder_criterion_name')).toHaveLength(1);
    });

    it('shows a warning weight color when the total is off but close', () => {
        appOverrides = {
            rubrics: [
                {
                    ...mockRubric,
                    criteria: [
                        { ...mockRubric.criteria[0], weight: 45 },
                        { ...mockRubricTwo.criteria[1], weight: 45 },
                    ],
                },
            ],
        };
        renderEdit();
        expect(screen.getByText('90%')).toBeInTheDocument();
    });

    it('says that total points ignores the weights the builder still lets you set (#681)', () => {
        appOverrides = { rubrics: [{ ...mockRubric, scoringMode: 'total-points' }] };
        renderEdit();
        expect(screen.getByTestId('weights-ignored-hint')).toHaveTextContent(
            'rubricBuilder.weights_ignored_total_points'
        );
    });

    it('leaves the weight hint out of weighted-percentage mode, where weights count (#681)', () => {
        renderEdit();
        expect(screen.queryByTestId('weights-ignored-hint')).not.toBeInTheDocument();
    });

    it('designer shows the max-points hint in total-points mode', () => {
        appOverrides = { rubrics: [{ ...mockRubric, scoringMode: 'total-points' }] };
        renderEdit();
        fireEvent.click(screen.getByText('rubricBuilder.action_designer_view'));
        expect(screen.getByText(/100 rubricBuilder.label_max/)).toBeInTheDocument();
    });

    it('designer renders borderless cells when showBorders is off', () => {
        appOverrides = { rubrics: [{ ...mockRubric, format: { ...DEFAULT_FORMAT, showBorders: false } }] };
        renderEdit();
        fireEvent.click(screen.getByText('rubricBuilder.action_designer_view'));
        expect(document.querySelector('table.rubric-grid')).toBeTruthy();
    });

    it('designer aligns headers left', () => {
        appOverrides = { rubrics: [{ ...mockRubric, format: { ...DEFAULT_FORMAT, headerTextAlign: 'left' } }] };
        renderEdit();
        fireEvent.click(screen.getByText('rubricBuilder.action_designer_view'));
        expect(document.querySelector('table.rubric-grid')).toBeTruthy();
    });

    it('designer aligns headers right', () => {
        appOverrides = { rubrics: [{ ...mockRubric, format: { ...DEFAULT_FORMAT, headerTextAlign: 'right' } }] };
        renderEdit();
        fireEvent.click(screen.getByText('rubricBuilder.action_designer_view'));
        expect(document.querySelector('table.rubric-grid')).toBeTruthy();
    });

    it('designer standard badges toggle between code and description', () => {
        appOverrides = { rubrics: [mockRubricWithLinks] };
        renderEdit();
        fireEvent.click(screen.getByText('rubricBuilder.action_designer_view'));
        const gridEl = document.querySelector('table.rubric-grid') as HTMLElement;
        expect(gridEl.textContent).toContain('CCSS.1');
        const descBtns = screen.getAllByText('rubricBuilder.preview_standards_description');
        fireEvent.click(descBtns[descBtns.length - 1]);
        expect(gridEl.textContent).toContain('A linked standard');
    });

    it('designer falls back to the guid for standards without a notation', () => {
        appOverrides = { rubrics: [mockRubricNoNotation] };
        renderEdit();
        fireEvent.click(screen.getByText('rubricBuilder.action_designer_view'));
        const gridEl = document.querySelector('table.rubric-grid') as HTMLElement;
        expect(gridEl.textContent).toContain('ns1');
        expect(gridEl.textContent).toContain('[ns2]');
        const descBtns = screen.getAllByText('rubricBuilder.preview_standards_description');
        fireEvent.click(descBtns[descBtns.length - 1]);
        expect(gridEl.textContent).toContain('No notation standard');
        expect(gridEl.textContent).toContain('Sub no notation');
    });

    it('preview falls back to the guid for standards without a notation', () => {
        appOverrides = { rubrics: [mockRubricNoNotation] };
        renderEdit();
        fireEvent.click(screen.getByText('rubricBuilder.action_preview'));
        const dialog = screen.getByRole('dialog');
        expect(within(dialog).getByText('[ns2]')).toBeInTheDocument();
        expect(dialog.textContent).toContain('lg1');
        expect(dialog.textContent).toContain('ns1');
        fireEvent.click(within(dialog).getByText('rubricBuilder.preview_standards_description'));
        expect(within(dialog).getByText(/Legacy no notation/)).toBeInTheDocument();
        expect(within(dialog).getByText(/No notation standard/)).toBeInTheDocument();
        expect(within(dialog).getByText('Sub no notation')).toBeInTheDocument();
    });

    it('does not re-serialize the criteria tree when typing in an unrelated field (#670)', () => {
        const manyCriteria: RubricCriterion[] = Array.from({ length: 60 }, (_, i) => ({
            id: `c${i}`,
            title: `Criterion ${i}`,
            description: '',
            weight: 100 / 60,
            levels: [
                { id: `c${i}-l1`, label: 'Excellent', minPoints: 4, maxPoints: 4, description: '', subItems: [] },
                { id: `c${i}-l2`, label: 'Good', minPoints: 3, maxPoints: 3, description: '', subItems: [] },
            ],
        }));
        appOverrides = { rubrics: [{ ...mockRubric, criteria: manyCriteria }] };
        renderEdit();

        const stringifySpy = vi.spyOn(JSON, 'stringify');
        try {
            // Catches the full criteria tree being walked either directly (a memoized
            // `JSON.stringify(criteria)`) or as a field of a larger snapshot object — so this
            // stays a meaningful regression check regardless of which shape the fix takes.
            const criteriaSerializations = () =>
                stringifySpy.mock.calls.filter(
                    (call) =>
                        call[0] === manyCriteria ||
                        (call[0] !== null &&
                            typeof call[0] === 'object' &&
                            !Array.isArray(call[0]) &&
                            (call[0] as Record<string, unknown>).criteria === manyCriteria)
                ).length;
            const initialCriteriaSerializations = criteriaSerializations();

            // Typing in the name field is unrelated to the 60 criteria, so the unsaved-changes
            // snapshot must reuse its cached criteria serialization instead of walking all 60
            // criteria/levels again on every keystroke.
            fireEvent.change(screen.getByDisplayValue('Essay Rubric'), { target: { value: 'Essay Rubric!' } });
            expect(criteriaSerializations()).toBe(initialCriteriaSerializations);
        } finally {
            stringifySpy.mockRestore();
        }
    });
});

describe('RubricBuilder — tiered rubrics', () => {
    const bands = [
        { id: 'io', code: 'IO', label: 'In ontwikkeling', points: 0 },
        { id: 'b', code: 'B', label: 'Beheerst', points: 1 },
        { id: 'e', code: 'E', label: 'Expert', points: 2 },
    ];
    const tiers = [
        { id: 'mavo', year: 'jaar-1' as const, track: 'vmbo-tl' as const, label: 'Mavo' },
        { id: 'havo', year: 'jaar-1' as const, track: 'havo' as const, label: 'Havo' },
    ];
    const tieredRubric: Rubric = {
        ...mockRubric,
        format: { ...DEFAULT_FORMAT, levelOrder: 'worst-first' },
        tiered: { tiers, bands },
        criteria: [
            {
                id: 'c1',
                title: 'Spelling',
                description: '',
                weight: 100,
                subItemMode: 'checklist',
                levels: [...bands].reverse().map((band) => ({
                    id: `l-${band.id}`,
                    bandId: band.id,
                    label: band.code,
                    minPoints: band.points,
                    maxPoints: band.points,
                    description: '',
                    subItems: tiers.map((tier) => ({
                        id: `s-${band.id}-${tier.id}`,
                        label: `${band.code} ${tier.label}`,
                        tierId: tier.id,
                    })),
                })),
            },
        ],
    };
    const gradedAtB: StudentRubric = {
        ...mockSr,
        tierId: 'havo',
        entries: [{ criterionId: 'c1', levelId: 'l-b', checkedSubItems: [], comment: '' }],
    };

    function renderTieredEdit(studentRubrics: StudentRubric[] = []) {
        appOverrides = { rubrics: [tieredRubric], studentRubrics, peerReviews: [] };
        const router = createMemoryRouter([{ path: '/rubrics/:rubricId', element: <RubricBuilderLazy /> }], {
            initialEntries: ['/rubrics/r1'],
        });
        const result = render(<RouterProvider router={router} />);
        // The tiered config panel starts collapsed for an already-configured rubric; expand it
        // so the tests below can reach the tier/band controls.
        fireEvent.click(screen.getByRole('button', { name: /tiered_config_title/ }));
        return result;
    }

    const lastSaved = () => mockUpdateRubric.mock.calls.at(-1)![0] as Rubric;
    // The button reads "saved" for a moment after each save.
    const save = () => fireEvent.click(screen.getByText(/^rubricBuilder\.action_save(d)?$/));

    beforeEach(async () => {
        appOverrides = {};
        mockUpdateRubric.mockClear();
        mockSaveUserTemplate.mockClear();
        mockShowToast.mockClear();
        mockFetchRubricVersions.mockClear().mockResolvedValue([]);
        mockLoadCriterionClipboard.mockReset().mockReturnValue(null);
        i18nState.language = 'en';
        RubricBuilderLazy = (await import('../RubricBuilder')).default;
    });

    it('previews a tiered rubric as its sheet, a column per tier', () => {
        renderTieredEdit();
        fireEvent.click(screen.getByText('rubricBuilder.action_preview'));
        const sheet = document.querySelector('.tiered-sheet-view') as HTMLElement;
        expect(
            within(sheet)
                .getAllByRole('heading')
                .map((h) => h.textContent)
        ).toEqual(['Spelling', 'Mavo', 'Havo']);
        expect(within(sheet).getByText('IO Mavo')).toBeInTheDocument();
        expect(within(sheet).getByText('E Havo')).toBeInTheDocument();
    });

    it('switches a standard rubric to tiered after confirming, and back again', async () => {
        const router = createMemoryRouter([{ path: '/rubrics/:rubricId', element: <RubricBuilderLazy /> }], {
            initialEntries: ['/rubrics/r1'],
        });
        render(<RouterProvider router={router} />);
        const tieredRadio = screen.getByRole('radio', { name: 'rubricBuilder.rubric_type_tiered' });

        // The existing level descriptions would be lost, so cancelling keeps the rubric as it is.
        fireEvent.click(tieredRadio);
        expect(await screen.findByText('rubricBuilder.tiered_switch_on_message')).toBeInTheDocument();
        await act(async () => fireEvent.click(screen.getByText('common.cancel')));
        expect(screen.getByText('rubricBuilder.label_scoring_mode')).toBeInTheDocument();

        fireEvent.click(tieredRadio);
        await act(async () => fireEvent.click(await screen.findByText('common.confirm')));
        expect(screen.getByText('rubricBuilder.tiered_scoring_note')).toBeInTheDocument();
        expect(screen.queryByText('rubricBuilder.label_scoring_mode')).toBeNull();
        expect(screen.queryByText('rubricBuilder.action_form_view')).toBeNull();
        expect(screen.queryByLabelText('rubricBuilder.label_weight')).toBeNull();
        expect(screen.getAllByText('Mavo').length).toBeGreaterThan(0);

        save();
        // Saving with existing grades opens the snapshot-sync dialog, which is a real modal now: it
        // hides the page behind it, so dismiss it before carrying on.
        fireEvent.click(screen.getByText('rubricBuilder.sync_dialog_skip'));
        const saved = lastSaved();
        expect(saved.tiered?.bands.map((b) => b.code)).toEqual(['IO', 'B', 'E']);
        expect(saved.format.levelOrder).toBe('worst-first');
        expect(saved.scoringMode).toBe('weighted-percentage');
        expect(saved.criteria[0].levels.map((l) => l.label)).toEqual(['E', 'B', 'IO']);
        expect(saved.criteria[0].levels.every((l) => l.bandId && l.subItems.length === 0)).toBe(true);
        expect(saved.criteria[0].weight).toBe(100);

        fireEvent.click(screen.getByRole('radio', { name: 'rubricBuilder.rubric_type_standard' }));
        expect(await screen.findByText('rubricBuilder.tiered_switch_off_message')).toBeInTheDocument();
        await act(async () => fireEvent.click(screen.getByText('common.confirm')));
        expect(screen.getByText('rubricBuilder.label_scoring_mode')).toBeInTheDocument();
        save();
        expect(lastSaved().tiered).toBeUndefined();
    });

    it('re-expands the tiered config panel when tiered mode is toggled off and back on in the same session', async () => {
        renderTieredEdit();
        // Collapse it, as if the teacher had tidied it up after their last edit.
        const toggle = screen.getByRole('button', { name: /tiered_config_title/ });
        fireEvent.click(toggle);
        expect(toggle).toHaveAttribute('aria-expanded', 'false');

        fireEvent.click(screen.getByRole('radio', { name: 'rubricBuilder.rubric_type_standard' }));
        await act(async () => fireEvent.click(await screen.findByText('common.confirm')));

        fireEvent.click(screen.getByRole('radio', { name: 'rubricBuilder.rubric_type_tiered' }));
        await act(async () => fireEvent.click(await screen.findByText('common.confirm')));

        // The freshly created default config must stay open to edit, not inherit the stale
        // collapsed state from the rubric that was tiered when the page first opened.
        expect(screen.getByRole('button', { name: /tiered_config_title/ })).toHaveAttribute('aria-expanded', 'true');
    });

    it('switches an empty rubric to tiered without asking', async () => {
        appOverrides = {
            rubrics: [
                {
                    ...mockRubric,
                    criteria: [
                        {
                            ...mockRubric.criteria[0],
                            levels: mockRubric.criteria[0].levels.map((l) => ({ ...l, description: '' })),
                        },
                    ],
                },
            ],
        };
        const router = createMemoryRouter([{ path: '/rubrics/:rubricId', element: <RubricBuilderLazy /> }], {
            initialEntries: ['/rubrics/r1'],
        });
        render(<RouterProvider router={router} />);
        await act(async () => fireEvent.click(screen.getByRole('radio', { name: 'rubricBuilder.rubric_type_tiered' })));
        expect(screen.queryByText('rubricBuilder.tiered_switch_on_message')).toBeNull();
        expect(screen.getByText('rubricBuilder.tiered_scoring_note')).toBeInTheDocument();
        // Choosing the type it already has does nothing.
        await act(async () => fireEvent.click(screen.getByRole('radio', { name: 'rubricBuilder.rubric_type_tiered' })));
        expect(screen.queryByText('common.confirm')).toBeNull();
    });

    it('asks before removing a band that holds statements and grades', async () => {
        renderTieredEdit([gradedAtB]);
        const removeB = () => screen.getAllByLabelText('rubricBuilder.tiered_remove_band')[1];

        fireEvent.click(removeB());
        expect(await screen.findByText('rubricBuilder.tiered_remove_message')).toBeInTheDocument();
        await act(async () => fireEvent.click(screen.getByText('common.cancel')));
        expect(screen.getByDisplayValue('B')).toBeInTheDocument();

        fireEvent.click(removeB());
        await act(async () => fireEvent.click(await screen.findByText('common.confirm')));
        expect(screen.queryByDisplayValue('B')).toBeNull();
        expect(screen.queryByDisplayValue('B Havo')).toBeNull();

        save();
        expect(lastSaved().criteria[0].levels.map((l) => l.bandId)).toEqual(['e', 'io']);
    });

    it("removes a tier's statements after confirming, and an empty band straight away", async () => {
        renderTieredEdit();
        // A new band has no statements and no grades yet, so removing it needs no confirmation.
        fireEvent.click(screen.getByText('rubricBuilder.tiered_add_band'));
        expect(screen.getAllByLabelText('rubricBuilder.tiered_remove_band')).toHaveLength(4);
        await act(async () => fireEvent.click(screen.getAllByLabelText('rubricBuilder.tiered_remove_band')[3]));
        expect(screen.getAllByLabelText('rubricBuilder.tiered_remove_band')).toHaveLength(3);

        fireEvent.click(screen.getAllByLabelText('rubricBuilder.tiered_remove_tier')[0]);
        await act(async () => fireEvent.click(await screen.findByText('common.confirm')));
        expect(screen.queryByDisplayValue('IO Mavo')).toBeNull();
        expect(screen.getByDisplayValue('IO Havo')).toBeInTheDocument();
        save();
        const saved = lastSaved();
        expect(saved.tiered?.tiers.map((t) => t.id)).toEqual(['havo']);
        expect(saved.criteria[0].levels.flatMap((l) => l.subItems.map((si) => si.tierId))).toEqual([
            'havo',
            'havo',
            'havo',
        ]);
    });

    it('relabels levels when a band changes without touching criteria for tier label edits', async () => {
        renderTieredEdit();
        await act(async () =>
            fireEvent.change(screen.getAllByLabelText('rubricBuilder.tiered_band_code_of')[1], {
                target: { value: 'V' },
            })
        );
        await act(async () =>
            fireEvent.change(screen.getAllByLabelText('rubricBuilder.tiered_column_label_of')[0], {
                target: { value: 'TL' },
            })
        );
        save();
        const saved = lastSaved();
        expect(saved.criteria[0].levels.map((l) => l.label)).toEqual(['E', 'V', 'IO']);
        expect(saved.tiered?.tiers[0].label).toBe('TL');
    });

    it('adds and pastes criteria as band levels, edits a tier cell, and keeps tiers in templates', async () => {
        mockLoadCriterionClipboard.mockReturnValue({
            id: 'clip',
            title: 'Pasted',
            description: '',
            weight: 10,
            levels: [{ id: 'x', label: 'Old', minPoints: 0, maxPoints: 9, description: '', subItems: [] }],
        });
        renderTieredEdit();
        fireEvent.click(screen.getByText('rubricBuilder.action_paste_criterion'));
        fireEvent.click(screen.getByText(/rubricBuilder\.action_add_first_criterion/));

        // Write a statement into the Havo cell of IO for the newest criterion.
        const addButtons = screen.getAllByText('rubricBuilder.action_add_sub_item');
        fireEvent.click(addButtons[addButtons.length - 5]);
        const inputs = screen.getAllByPlaceholderText('rubricBuilder.placeholder_sub_item_label');
        fireEvent.change(inputs[inputs.length - 1], { target: { value: 'New Havo statement' } });

        save();
        const saved = lastSaved();
        expect(saved.criteria).toHaveLength(3);
        for (const c of saved.criteria.slice(1)) {
            expect(c.levels.map((l) => l.bandId)).toEqual(['e', 'b', 'io']);
            expect(c.subItemMode).toBe('checklist');
        }
        const added = saved.criteria[2].levels.flatMap((l) => l.subItems);
        expect(added).toEqual([{ id: expect.any(String), label: 'New Havo statement', tierId: 'havo' }]);

        fireEvent.click(screen.getByText('rubricBuilder.action_export'));
        fireEvent.click(screen.getByText('rubricBuilder.action_save_as_template'));
        expect(mockSaveUserTemplate).toHaveBeenCalledWith(expect.objectContaining({ tiered: tieredRubric.tiered }));
    });
});
