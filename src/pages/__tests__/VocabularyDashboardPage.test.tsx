import { screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderWithRouter } from '../../test-utils/renderWithProviders';
import { DEFAULT_FORMAT, type CefrLevel } from '../../types';
import type { AppSettings, Class, DocumentAnalysisResult, Rubric, Student } from '../../types';
import type { getClassVocabProfile } from '../../utils/vocabProfileAggregator';

const mockSettings: AppSettings = {
    defaultGradeScaleId: 'gs1',
    theme: 'dark',
    language: 'en',
    accentColor: '#3b82f6',
    defaultFormat: DEFAULT_FORMAT,
};

const mockStudents: Student[] = [
    { id: 's1', name: 'Alice', classId: 'c1' },
    { id: 's2', name: 'Bob', classId: 'c1' },
];

const mockClasses: Class[] = [{ id: 'c1', name: 'Class A' }];

const mockRubric: Rubric = {
    id: 'r1',
    name: 'Essay Rubric',
    subject: 'English',
    description: '',
    criteria: [],
    gradeScaleId: 'gs1',
    format: DEFAULT_FORMAT,
    attachmentIds: [],
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
    totalMaxPoints: 100,
    scoringMode: 'weighted-percentage',
    vocabularyItems: [
        { id: 'v1', phrase: 'phenomenon', category: 'vocabulary', cefrLevel: 'C1', definition: 'an event' },
    ],
};

const ADVANCED_TEXT =
    'The phenomenon of globalisation has fundamentally transformed contemporary economic structures. ' +
    'Significant disparities in wealth distribution persist despite unprecedented technological advancement.';

const mockAnalysisResults: DocumentAnalysisResult[] = [
    {
        id: 'a1',
        studentId: 's1',
        rubricId: 'r1',
        attachmentId: 'att1',
        extractedText: ADVANCED_TEXT,
        analyzedAt: '2024-01-01T00:00:00Z',
        detectedItems: [],
        grammarErrors: [],
        grammarCheckerUsed: 'none',
    },
];

const makeAppContextMock = () => ({
    rubrics: [mockRubric],
    students: mockStudents,
    classes: mockClasses,
    studentRubrics: [],
    settings: mockSettings,
    analysisResults: mockAnalysisResults,
    updateSettings: vi.fn(),
});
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

const mocks = vi.hoisted(() => ({
    getAllClassVocabProfiles: vi.fn(),
    collectVocabExportRows: vi.fn(),
    saveAs: vi.fn(),
    addFlashcardDeck: vi.fn((d: { name: string }) => ({ ...d, id: 'deck1', createdAt: '2024-01-01T00:00:00Z' })),
}));

vi.mock('../../context/AppContext', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        () => ({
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
        }),
        () => {
            const makeAppContextMock = () => ({
                rubrics: [mockRubric2],
                students: mockStudents,
                classes: mockClasses,
                studentRubrics: [],
                settings: mockSettings,
                analysisResults: mockAnalysisResults2,
                updateSettings: vi.fn(),
                addFlashcardDeck: mocks.addFlashcardDeck,
            });
            return {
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
            };
        }
    )
);

// The page reads its data through the selector store; serve it from the same mocked domain values.
vi.mock('../../context/useStore', async () => {
    const app = await import('../../context/AppContext');
    const state = () => ({
        ...app.useRoster(),
        ...app.useAuthoring(),
        ...app.useAssessment(),
        ...app.useFlashcards(),
        ...app.useSettings(),
    });
    return {
        useStoreSelector: <T,>(selector: (s: never) => T) => selector(state() as never),
        useStoreActions: () => state(),
    };
});

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string) => key,
        i18n: { language: 'en' },
    }),
}));

vi.mock('../../utils/vocabProfileAggregator', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        (importOriginal) => importOriginal(),
        () => ({
            getAllClassVocabProfiles: mocks.getAllClassVocabProfiles,
            collectVocabExportRows: mocks.collectVocabExportRows,
            poolLevelCounts: (profiles: { levelCounts: Record<CefrLevel, number> }[]) => {
                const acc: Record<CefrLevel, number> = { A1: 0, A2: 0, B1: 0, B2: 0, C1: 0, C2: 0 };
                for (const p of profiles)
                    for (const lvl of Object.keys(acc) as CefrLevel[]) acc[lvl] += p.levelCounts[lvl];
                return acc;
            },
        })
    )
);

vi.mock('file-saver', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        (importOriginal) => importOriginal(),
        () => ({ saveAs: mocks.saveAs })
    )
);

beforeEach(() => {
    mockSide.extra = false;
});

describe('VocabularyDashboardPage', () => {
    it('renders without crashing showing class distribution', async () => {
        const { default: VocabularyDashboardPage } = await import('../VocabularyDashboardPage');
        renderWithRouter(<VocabularyDashboardPage />);
        expect(screen.getByText('vocabProfile.page_title')).toBeInTheDocument();
        expect(screen.getByText('vocabProfile.class_distribution_title')).toBeInTheDocument();
    });

    it('shows the student drill-down when a class is selected', async () => {
        const { default: VocabularyDashboardPage } = await import('../VocabularyDashboardPage');
        renderWithRouter(<VocabularyDashboardPage />);
        const { fireEvent } = await import('@testing-library/react');
        fireEvent.click(screen.getByRole('button', { name: 'Class A' }));
        expect(screen.getByText('vocabProfile.student_drilldown_title')).toBeInTheDocument();
        expect(screen.getAllByText('Alice').length).toBeGreaterThan(0);
        expect(screen.getAllByText('Bob').length).toBeGreaterThan(0);
    });

    it('renders export button', async () => {
        const { default: VocabularyDashboardPage } = await import('../VocabularyDashboardPage');
        renderWithRouter(<VocabularyDashboardPage />);
        expect(screen.getByText('vocabProfile.export_csv')).toBeInTheDocument();
    });
});

mockSide.extra = true;

type ClassVocabProfile = ReturnType<typeof getClassVocabProfile>;

const mockRubric2: Rubric = {
    id: 'r1',
    name: 'Essay Rubric',
    subject: 'English',
    description: '',
    criteria: [],
    gradeScaleId: 'gs1',
    format: DEFAULT_FORMAT,
    attachmentIds: [],
    createdAt: '2024-01-01T00:00:00Z',
    updatedAt: '2024-01-01T00:00:00Z',
    totalMaxPoints: 100,
    scoringMode: 'weighted-percentage',
    vocabularyItems: [{ id: 'v1', phrase: 'phenomenon', category: 'vocabulary', cefrLevel: 'C1' }],
};

const mockAnalysisResults2: DocumentAnalysisResult[] = [
    {
        id: 'a1',
        studentId: 's1',
        rubricId: 'r1',
        attachmentId: 'att1',
        extractedText: 'The phenomenon of globalisation has transformed structures.',
        analyzedAt: '2024-01-01T00:00:00Z',
        detectedItems: [],
        grammarErrors: [],
        grammarCheckerUsed: 'none',
    },
];

const zeroCounts = { A1: 0, A2: 0, B1: 0, B2: 0, C1: 0, C2: 0 } as Record<CefrLevel, number>;

const classProfiles: ClassVocabProfile[] = [
    {
        classId: 'c1',
        className: 'Class A',
        levelCounts: zeroCounts,
        levelStats: [],
        totalWords: 10,
        estimatedLevel: 'B1',
        offListPercent: 0,
        awlPercent: 0,
        nawlPercent: 0,
        studentProfiles: [
            {
                studentId: 's1',
                studentName: 'Alice',
                levelCounts: zeroCounts,
                levelStats: [],
                totalWords: 5,
                estimatedLevel: 'B1',
                analysisCount: 2,
                offListPercent: 0,
                awlPercent: 0,
                nawlPercent: 0,
            },
            {
                studentId: 's2',
                studentName: 'Bob',
                levelCounts: zeroCounts,
                levelStats: [],
                totalWords: 5,
                estimatedLevel: 'A2',
                analysisCount: 1,
                offListPercent: 0,
                awlPercent: 0,
                nawlPercent: 0,
            },
        ],
    },
];

mockSide.extra = false;

describe('VocabularyDashboardPage', () => {
    mockSide.extra = true;

    beforeEach(() => {
        mockSide.extra = true;
    });

    beforeEach(() => {
        mocks.getAllClassVocabProfiles.mockReturnValue(classProfiles);
        mocks.collectVocabExportRows.mockReturnValue([
            { word: 'phenomenon', level: 'C1', definition: 'an event', source: 'analysis' },
        ]);
    });

    afterEach(() => {
        vi.clearAllMocks();
    });

    it('renders the class and student drill-down with links', async () => {
        const { default: VocabularyDashboardPage } = await import('../VocabularyDashboardPage');
        renderWithRouter(<VocabularyDashboardPage />);

        expect(screen.getByText('vocabProfile.class_distribution_title')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Class A' }));

        // single-class titles + drill-down table
        expect(screen.getByText('vocabProfile.class_distribution_title_single')).toBeInTheDocument();
        expect(screen.getByText('vocabProfile.student_drilldown_title')).toBeInTheDocument();
        expect(screen.getAllByText('Alice').length).toBeGreaterThan(0);
        expect(screen.getAllByText('Bob').length).toBeGreaterThan(0);
        expect(screen.getAllByText('5')).toHaveLength(2); // totalWords cells
        expect(screen.getAllByText('2').length).toBeGreaterThan(0); // analysisCount cell
        expect(screen.getAllByText('B1').length).toBeGreaterThan(0); // CefrBadge
        expect(screen.getAllByText('A2').length).toBeGreaterThan(0);

        // both drill-down links point at the right routes
        const links = screen.getAllByRole('link');
        expect(links.some((l) => l.getAttribute('href') === '/students/s1?tab=cefr')).toBe(true);
        expect(links.some((l) => l.getAttribute('href') === '/students/s1?tab=path')).toBe(true);
    });

    it('exports CSV for all bands with the fallback suffix', async () => {
        const { default: VocabularyDashboardPage } = await import('../VocabularyDashboardPage');
        renderWithRouter(<VocabularyDashboardPage />);

        fireEvent.click(screen.getByText('vocabProfile.export_csv'));
        expect(mocks.collectVocabExportRows).toHaveBeenCalledWith([mockRubric2], mockAnalysisResults2, undefined);
        expect(mocks.saveAs).toHaveBeenCalledTimes(1);
        const [blob, filename] = mocks.saveAs.mock.calls[0];
        expect(blob).toBeInstanceOf(Blob);
        expect(filename).toBe('vocabProfile.csv_filename_vocabProfile.csv_band_all.csv');
    });

    it('exports CSV for a specific CEFR band', async () => {
        const { default: VocabularyDashboardPage } = await import('../VocabularyDashboardPage');
        renderWithRouter(<VocabularyDashboardPage />);

        fireEvent.change(screen.getByLabelText('vocabProfile.label_export_band'), { target: { value: 'B1' } });
        fireEvent.click(screen.getByText('vocabProfile.export_csv'));
        expect(mocks.collectVocabExportRows).toHaveBeenCalledWith([mockRubric2], mockAnalysisResults2, 'B1');
        const [blob, filename] = mocks.saveAs.mock.calls[0];
        expect(blob).toBeInstanceOf(Blob);
        expect(filename).toBe('vocabProfile.csv_filename_B1.csv');
    });

    it('seeds a flashcard deck from the export word list', async () => {
        const { default: VocabularyDashboardPage } = await import('../VocabularyDashboardPage');
        renderWithRouter(<VocabularyDashboardPage />);

        fireEvent.change(screen.getByLabelText('vocabProfile.label_export_band'), { target: { value: 'B1' } });
        fireEvent.click(screen.getByRole('button', { name: /seed_deck/ }));
        expect(mocks.collectVocabExportRows).toHaveBeenLastCalledWith([mockRubric2], mockAnalysisResults2, 'B1');
        expect(mocks.addFlashcardDeck).toHaveBeenCalledTimes(1);
        const deck = mocks.addFlashcardDeck.mock.calls[0][0] as unknown as {
            deckKind: string;
            cards: { front: string }[];
        };
        expect(deck.deckKind).toBe('vocabulary');
        expect(deck.cards.map((c) => c.front)).toEqual(['phenomenon']);
    });

    it('does not seed a deck when there are no words for the band', async () => {
        mocks.collectVocabExportRows.mockReturnValue([]);
        const { default: VocabularyDashboardPage } = await import('../VocabularyDashboardPage');
        renderWithRouter(<VocabularyDashboardPage />);

        fireEvent.click(screen.getByRole('button', { name: /seed_deck/ }));
        expect(mocks.addFlashcardDeck).not.toHaveBeenCalled();
    });

    it('shows the target-level reading verdict and re-grades when the level changes', async () => {
        mocks.getAllClassVocabProfiles.mockReturnValue([
            {
                ...classProfiles[0],
                levelCounts: { A1: 6, A2: 0, B1: 3, B2: 0, C1: 1, C2: 0 },
                totalWords: 10,
            },
        ]);
        const { default: VocabularyDashboardPage } = await import('../VocabularyDashboardPage');
        renderWithRouter(<VocabularyDashboardPage />);

        expect(screen.getByText('vocabProfile.target_level_label')).toBeInTheDocument();
        // 9 of 10 recognised words are at/below B1 → 90% → suitable
        expect(screen.getByText('analysis.verdict_suitable')).toBeInTheDocument();

        // A2 target: only 6 of 10 known → 60% → too hard
        fireEvent.change(screen.getByLabelText('vocabProfile.target_level_label'), { target: { value: 'A2' } });
        expect(screen.getByText('analysis.verdict_too_hard')).toBeInTheDocument();
    });

    it('reports a slightly-above verdict at ~80% coverage', async () => {
        // 4 of 5 recognised words at/below B1 → 80% → slightly above
        mocks.getAllClassVocabProfiles.mockReturnValue([
            { ...classProfiles[0], levelCounts: { A1: 4, A2: 0, B1: 0, B2: 0, C1: 1, C2: 0 }, totalWords: 5 },
        ]);
        const { default: VocabularyDashboardPage } = await import('../VocabularyDashboardPage');
        renderWithRouter(<VocabularyDashboardPage />);

        expect(screen.getByText('analysis.verdict_slightly_above')).toBeInTheDocument();
    });
});
