import React from 'react';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import DocumentAnalysisPanel from '../DocumentAnalysisPanel';
import type {
    Attachment,
    CefrLevel,
    VocabularyItem,
    DetectedItem,
    DocumentAnalysisResult,
    RubricCriterion,
    GrammarError,
    LinkedFrameworkDescriptor,
} from '../../../types';
import { extractText, UnsupportedFormatError as UnsupportedFormatError2 } from '../../../utils/textExtraction';
import { analyseVocabulary } from '../../../utils/vocabularyAnalyser';
import { checkGrammar, profileGrammar } from '../../../utils/grammarChecker';
import { profileText } from '../../../utils/cefrVocabularyProfiler';
import { computeTargetVerdict } from '../../../utils/textLevelVerdict';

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

const { UnsupportedFormatError } = vi.hoisted(() => ({
    UnsupportedFormatError: class UnsupportedFormatError extends Error {},
}));

const mocks = vi.hoisted(() => ({
    extractText: vi.fn(),
    analyseVocabulary: vi.fn(),
    checkGrammar: vi.fn(),
    profileText: vi.fn(),
    buildPersistedVocabProfile: vi.fn(() => ({
        levelCounts: { A1: 0, A2: 0, B1: 0, B2: 0, C1: 0, C2: 0 },
        contentTokenCount: 0,
        offListCount: 0,
        awlCount: 0,
        nawlCount: 0,
        highlightWords: [],
        academicWords: [],
    })),
    estimateLevelFromCounts: vi.fn(() => 'A1'),
    profileGrammar: vi.fn(),
    evaluateGrammar: vi.fn(),
    buildGrammarComment: vi.fn(),
}));

const langState = vi.hoisted(() => ({ lang: 'en' }));

vi.mock('../../../hooks/useUdGrammarProfile', () => ({ useUdGrammarProfile: () => ({ status: 'unavailable' }) }));
vi.mock('../../../utils/textExtraction', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        () => ({
            UnsupportedFormatError,
            extractText: mocks.extractText,
        }),
        () => ({
            extractText: vi.fn(async () => 'sample text'),
            UnsupportedFormatError: class UnsupportedFormatError2 extends Error {},
        })
    )
);
vi.mock('../../../utils/vocabularyAnalyser', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        () => ({ analyseVocabulary: mocks.analyseVocabulary }),
        () => ({
            analyseVocabulary: vi.fn(() => [
                { vocabularyItemId: 'vi1', found: true, occurrences: 2, contexts: ['good morning everyone'] },
                { vocabularyItemId: 'vi2', found: false, occurrences: 0, contexts: [] },
            ]),
        })
    )
);
vi.mock('../../../utils/grammarChecker', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        () => ({
            checkGrammar: mocks.checkGrammar,
            profileGrammar: mocks.profileGrammar,
            LT_ATTRIBUTION_URL: 'https://languagetool.org',
        }),
        () => ({
            checkGrammar: vi.fn(async () => ({ errors: [], source: 'compromise' as const, textWasTruncated: false })),
            profileGrammar: vi.fn(() => ({ detectedStructures: [], estimatedLevel: 'A1' as const })),
            LT_ATTRIBUTION_URL: 'https://languagetool.org',
        })
    )
);
vi.mock('../../../utils/cefrVocabularyProfiler', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        () => ({
            profileText: mocks.profileText,
            buildPersistedVocabProfile: mocks.buildPersistedVocabProfile,
            estimateLevelFromCounts: mocks.estimateLevelFromCounts,
        }),
        () => ({
            profileText: vi.fn(() => ({
                levelCounts: { A1: 5, A2: 0, B1: 0, B2: 0, C1: 0, C2: 0 },
                highlightWords: [],
                estimatedLevel: 'A1' as const,
                offListPercent: 0,
                academic: { awlPercent: 0, nawlPercent: 0, academicWords: [] },
            })),
            buildPersistedVocabProfile: vi.fn(() => ({
                levelCounts: { A1: 5, A2: 0, B1: 0, B2: 0, C1: 0, C2: 0 },
                contentTokenCount: 5,
                offListCount: 0,
                awlCount: 0,
                nawlCount: 0,
                highlightWords: [],
                academicWords: [],
            })),
            estimateLevelFromCounts: vi.fn(() => 'A1' as const),
        })
    )
);
vi.mock('../../../utils/textLevelVerdict', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        () => ({
            computeTargetVerdict: vi.fn(() => ({
                targetLevel: 'B1',
                coveragePercent: 100,
                aboveTargetWords: [],
                verdict: 'suitable',
            })),
        }),
        () => ({
            computeTargetVerdict: vi.fn(() => ({
                targetLevel: 'B1' as const,
                coveragePercent: 100,
                aboveTargetWords: [],
                verdict: 'suitable' as const,
            })),
        })
    )
);
vi.mock('../../../utils/grammarQualification', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        () => ({
            evaluateGrammar: mocks.evaluateGrammar,
            buildGrammarComment: mocks.buildGrammarComment,
            mechanicsSummary: (item: { occurrences: number; mistakes?: number }) =>
                item.mistakes === undefined ? undefined : `${item.occurrences} used, ${item.mistakes} mistakes`,
        }),
        (importOriginal) => importOriginal()
    )
);

vi.mock('react-i18next', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        () => ({
            useTranslation: () => ({
                t: (key: string, opts?: string | Record<string, unknown>) => {
                    if (typeof opts === 'string') return opts;
                    if (opts && typeof opts === 'object') return `${key}:${JSON.stringify(opts)}`;
                    return key;
                },
                i18n: { language: langState.lang },
            }),
        }),
        () => ({
            useTranslation: () => ({ t: (k: string, fb?: string) => fb ?? k }),
        })
    )
);

vi.mock('../EssayStatsPanel', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        (importOriginal) => importOriginal(),
        () => ({ default: () => null })
    )
);

vi.mock('../UdGrammarPanel', (importOriginal) =>
    mockSide.pick(
        importOriginal,
        (importOriginal) => importOriginal(),
        () => ({ default: () => null })
    )
);

beforeEach(() => {
    mockSide.extra = false;
});

const attachmentDoc: Attachment = {
    id: 'a1',
    name: 'essay.docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    dataUrl: 'data:application/octet-stream;base64,AA==',
    studentId: 's1',
    size: 100,
    addedAt: '2025-01-01T00:00:00Z',
};

const attachmentAudio: Attachment = {
    id: 'a2',
    name: 'recording.mp3',
    mimeType: 'audio/mpeg',
    dataUrl: 'data:audio/mpeg;base64,AA==',
    studentId: 's1',
    size: 200,
    addedAt: '2025-01-01T00:00:00Z',
};

const vocabItems: VocabularyItem[] = [
    {
        id: 'v1',
        phrase: 'essay',
        category: 'vocabulary',
        linkedCriterionId: 'c1',
        linkedSubItemId: 'si1',
    },
    {
        id: 'v2',
        phrase: 'however',
        // unknown category (older data) exercises the CATEGORY_COLORS fallback
        category: 'custom' as VocabularyItem['category'],
        linkedCriterionId: 'c2',
        linkedSubItemId: 'si2',
    },
    { id: 'v3', phrase: 'absent', category: 'discourse' },
    { id: 'v4', phrase: 'rarely', category: 'other' },
];

const detected: DetectedItem[] = [
    { vocabularyItemId: 'v1', found: true, occurrences: 3, contexts: ['ctx one', 'ctx two', 'ctx three', 'ctx four'] },
    { vocabularyItemId: 'v2', found: true, occurrences: 1, contexts: [] },
    { vocabularyItemId: 'v3', found: false, occurrences: 0, contexts: [] },
    // no matching vocabulary item — exercises the null render arm
    { vocabularyItemId: 'v9', found: true, occurrences: 1, contexts: [] },
];

const grammarDescriptor = (id: string, en: string, nl: string): LinkedFrameworkDescriptor => ({
    descriptorId: id,
    framework: 'grammar',
    categoryId: 'g',
    categoryLabelEn: 'Grammar',
    categoryLabelNl: 'Grammatica',
    categoryColor: '#fff',
    descriptionEn: en,
    descriptionNl: nl,
});

const criteria: RubricCriterion[] = [
    {
        id: 'c1',
        title: 'Task completion',
        description: '',
        weight: 50,
        levels: [],
        frameworkDescriptors: [grammarDescriptor('g1', 'Uses past tense', 'Gebruikt verleden tijd')],
    },
    // no grammar descriptors — exercises the grammarQual null filter arm
    { id: 'c2', title: 'Vocabulary range', description: '', weight: 50, levels: [] },
];

const errors: GrammarError[] = [
    { message: 'Missing comma', offset: 0, length: 1, suggestions: ['Add comma'] },
    { message: 'Long sentence', offset: 5, length: 3, suggestions: [] },
];

const baseResult: DocumentAnalysisResult = {
    id: 'dr1',
    studentId: 's1',
    rubricId: 'r1',
    attachmentId: 'a1',
    extractedText: 'Original extracted text.',
    analyzedAt: '2025-01-02T00:00:00Z',
    detectedItems: detected,
    grammarErrors: errors,
    grammarCheckerUsed: 'languagetool',
    grammarTextTruncated: true,
};

const zeroCounts = { A1: 0, A2: 0, B1: 0, B2: 0, C1: 0, C2: 0 } as Record<CefrLevel, number>;

function renderPanel(props: Partial<React.ComponentProps<typeof DocumentAnalysisPanel>> = {}) {
    const defaults = {
        studentId: 's1',
        rubricId: 'r1',
        rubricName: 'My Rubric',
        vocabularyItems: vocabItems,
        criteria,
        studentAttachments: [attachmentDoc],
        onClose: vi.fn(),
        onSaveResult: vi.fn(),
        onApplyToEntry: vi.fn(),
    };
    return render(<DocumentAnalysisPanel {...defaults} {...props} />);
}

function setDefaultMocks() {
    mocks.analyseVocabulary.mockReturnValue(detected);
    mocks.checkGrammar.mockResolvedValue({ errors, source: 'languagetool', textWasTruncated: true });
    mocks.profileText.mockReturnValue({
        estimatedLevel: 'B1',
        levelCounts: { A1: 5, A2: 3, B1: 4, B2: 0, C1: 0, C2: 0 },
        highlightWords: [{ word: 'essay', level: 'B1' }],
        offListPercent: 0,
        academic: { awlPercent: 0, nawlPercent: 0, academicWords: [] },
    });
    mocks.profileGrammar.mockReturnValue({
        estimatedLevel: 'B2',
        detectedStructures: [
            { shorthand: 'cond', label: 'Conditional', level: 'B2', count: 2 },
            { shorthand: 'past', label: 'Past simple', level: 'A2', count: 1 },
        ],
    });
    mocks.evaluateGrammar.mockReturnValue({
        items: [
            {
                descriptorId: 'g1',
                descriptionEn: 'Uses past tense',
                descriptionNl: 'Gebruikt verleden tijd',
                categoryLabelEn: 'Grammar',
                categoryLabelNl: 'Grammatica',
                autoDetectable: true,
                found: true,
                occurrences: 3,
            },
            {
                descriptorId: 'g2',
                descriptionEn: 'Uses passive',
                descriptionNl: 'Gebruikt passief',
                categoryLabelEn: 'Grammar',
                categoryLabelNl: 'Grammatica',
                autoDetectable: false,
                found: false,
                occurrences: 0,
            },
            {
                descriptorId: 'g3',
                descriptionEn: 'Uses conditionals',
                descriptionNl: 'Gebruikt conditionals',
                categoryLabelEn: 'Grammar',
                categoryLabelNl: 'Grammatica',
                autoDetectable: true,
                found: false,
                occurrences: 0,
            },
            {
                descriptorId: 'g4',
                descriptionEn: 'Capital I',
                descriptionNl: 'Hoofdletter I',
                categoryLabelEn: 'Punctuation & capital letters',
                categoryLabelNl: 'Leestekens & hoofdletters',
                autoDetectable: true,
                found: false,
                occurrences: 4,
                mistakes: 2,
                detectedBy: 'mechanics',
            },
        ],
        autoDetectableCount: 3,
        foundCount: 1,
        passed: false,
    });
    mocks.buildGrammarComment.mockReturnValue('<p>grammar comment</p>');
}

beforeEach(() => {
    setDefaultMocks();
    langState.lang = 'en';
});

afterEach(() => {
    vi.clearAllMocks();
});

describe('DocumentAnalysisPanel — analysing a submission', () => {
    it('runs a full attachment analysis and renders every result section', async () => {
        const onSaveResult = vi.fn();
        renderPanel({ onSaveResult });

        // select phase
        expect(screen.getByText('Document Analysis')).toBeInTheDocument();
        expect(screen.getByText('My Rubric')).toBeInTheDocument();
        expect(screen.getByText('Source document')).toBeInTheDocument();
        expect(screen.getByText('Privacy notice')).toBeInTheDocument();
        expect(screen.getByDisplayValue('essay.docx')).toBeInTheDocument();
        const runBtn = screen.getByRole('button', { name: /Extract & Analyse/ });
        expect((runBtn as HTMLButtonElement).disabled).toBe(false);

        mocks.extractText.mockResolvedValue('The essay text.');
        fireEvent.click(runBtn);

        expect(mocks.extractText).toHaveBeenCalledWith(attachmentDoc, expect.any(Function));
        // summary bar
        expect(await screen.findByText('however')).toBeInTheDocument();
        expect(screen.getAllByText('essay').length).toBeGreaterThan(0); // phrase + notable-words chip
        expect(screen.getByText('/ 4 items found')).toBeInTheDocument();
        expect(screen.getByText(/2 grammar issues/)).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'LanguageTool' })).toHaveAttribute('href', 'https://languagetool.org');
        expect(screen.getByTitle(/only the first 20 KB/)).toBeInTheDocument();
        expect(screen.getByText('Apply all found')).toBeInTheDocument();

        // detected items
        expect(screen.getByText('however')).toBeInTheDocument();
        expect(screen.getByText('absent')).toBeInTheDocument();
        expect(screen.getByText('×3')).toBeInTheDocument();
        expect(screen.getByText('"ctx one"')).toBeInTheDocument();
        expect(screen.queryByText('"ctx four"')).not.toBeInTheDocument(); // contexts sliced to 3
        expect(screen.getByText('→ Task completion')).toBeInTheDocument();

        // CEFR profile panel
        expect(screen.getByText('CEFR Text Profile')).toBeInTheDocument();
        expect(screen.getByText('Vocabulary level distribution')).toBeInTheDocument();
        expect(screen.getByText('Notable words:')).toBeInTheDocument();
        expect(screen.getByText('Grammar structures')).toBeInTheDocument();
        expect(screen.getByText('Conditional')).toBeInTheDocument();
        expect(screen.getByText(/Vocabulary levels based on CEFR-J/)).toBeInTheDocument();
        expect(screen.getByText(/Academic vocabulary from the AWL/)).toBeInTheDocument();

        // grammar qualification
        expect(screen.getByText('Task completion')).toBeInTheDocument();
        expect(screen.getByText('1/3')).toBeInTheDocument();
        expect(screen.getByText(/✔ Uses past tense \(3×\)/)).toBeInTheDocument();
        expect(screen.getByText(/⊘ Uses passive/)).toBeInTheDocument();
        expect(screen.getByText(/✘ Uses conditionals/)).toBeInTheDocument();
        expect(screen.getByText('✘ Capital I (4 used, 2 mistakes)')).toBeInTheDocument();

        // grammar errors
        expect(screen.getByText('Missing comma')).toBeInTheDocument();
        expect(screen.getByText('Suggestion: Add comma')).toBeInTheDocument();
        expect(screen.getByText('Long sentence')).toBeInTheDocument();

        // extracted text toggle
        expect(screen.queryByText('The essay text.')).not.toBeInTheDocument();
        fireEvent.click(screen.getByText('Extracted text'));
        expect(screen.getByText('The essay text.')).toBeInTheDocument();

        // re-analyse returns to the select phase
        fireEvent.click(screen.getByText('Re-analyse'));
        expect(screen.getByRole('button', { name: /Extract & Analyse/ })).toBeInTheDocument();
        expect(screen.getByText('Privacy notice')).toBeInTheDocument();
        expect(screen.queryByText('Apply all found')).not.toBeInTheDocument();

        const saved = onSaveResult.mock.calls[0][0] as DocumentAnalysisResult;
        expect(saved.attachmentId).toBe('a1');
        expect(saved.extractedText).toBe('The essay text.');
        expect(saved.grammarCheckerUsed).toBe('languagetool');
        expect(saved.grammarTextTruncated).toBe(true);
        expect(saved.detectedItems).toEqual(detected);
        expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    it('applies sub-items, adds to bank, applies comments, and re-analyses from an existing result', async () => {
        const onApplyToEntry = vi.fn();
        const onAddToCommentBank = vi.fn();
        const onApplyComment = vi.fn();
        renderPanel({
            existingResult: baseResult,
            onApplyToEntry,
            onAddToCommentBank,
            onApplyComment,
        });

        // done phase without analysis — no selector / privacy / retry
        expect(screen.queryByRole('button', { name: /Extract & Analyse/ })).not.toBeInTheDocument();
        expect(screen.queryByText('Privacy notice')).not.toBeInTheDocument();
        expect(screen.getByText('Apply all found')).toBeInTheDocument();

        // apply a single linked sub-item
        fireEvent.click(screen.getAllByText('Apply')[0]);
        expect(onApplyToEntry).toHaveBeenCalledWith('c1', 'si1');
        expect(screen.getByText('Applied')).toBeInTheDocument();
        const appliedBtn = screen.getByText('Applied').closest('button');
        expect((appliedBtn as HTMLButtonElement).disabled).toBe(true);

        // apply all — v1 already applied, v2 gets applied, v9/v3 skipped
        fireEvent.click(screen.getByText('Apply all found'));
        expect(onApplyToEntry).toHaveBeenCalledWith('c2', 'si2');
        expect(onApplyToEntry).toHaveBeenCalledTimes(2);

        // add to comment bank
        fireEvent.click(screen.getAllByText('Add to bank')[0]);
        expect(onAddToCommentBank).toHaveBeenCalledWith('essay');
        expect(screen.getByText('Added')).toBeInTheDocument();
        expect((screen.getByText('Added').closest('button') as HTMLButtonElement).disabled).toBe(true);

        // apply grammar comment
        fireEvent.click(screen.getByText('analysis.apply_comment'));
        expect(onApplyComment).toHaveBeenCalledWith('c1', '<p>grammar comment</p>');
        expect(screen.getByText('analysis.comment_applied')).toBeInTheDocument();
        expect((screen.getByText('analysis.comment_applied').closest('button') as HTMLButtonElement).disabled).toBe(
            true
        );

        // extracted text pre
        fireEvent.click(screen.getByText('Extracted text'));
        expect(screen.getByText('Original extracted text.')).toBeInTheDocument();

        // re-analyse keeps the existing attachment selected
        fireEvent.click(screen.getByText('Re-analyse'));
        const select = screen.getByRole('combobox') as HTMLSelectElement;
        expect(select.value).toBe('a1');
    });

    it('supports transcript mode and reports extraction/grammar failures', async () => {
        const onSaveResult = vi.fn();
        const onClose = vi.fn();

        // no attachments — placeholder option and disabled analyse
        const r1 = renderPanel({ studentAttachments: [], onSaveResult, onClose });
        expect(screen.getByText('No attachments for this student')).toBeInTheDocument();
        expect((screen.getByRole('button', { name: /Extract & Analyse/ }) as HTMLButtonElement).disabled).toBe(true);
        r1.unmount();

        // transcript mode
        const r2 = renderPanel({ studentAttachments: [], onSaveResult, onClose });
        fireEvent.click(screen.getByTitle(/Paste a transcript instead/));
        const textarea = screen.getByPlaceholderText(/Paste the student's transcript here/);
        expect((screen.getByRole('button', { name: /Extract & Analyse/ }) as HTMLButtonElement).disabled).toBe(true);
        fireEvent.change(textarea, { target: { value: '   Spoken words here.   ' } });
        fireEvent.click(screen.getByRole('button', { name: /Extract & Analyse/ }));

        expect(await screen.findByText('however')).toBeInTheDocument();
        expect(mocks.extractText).not.toHaveBeenCalled();
        expect(mocks.checkGrammar).toHaveBeenCalledTimes(1);
        const saved = onSaveResult.mock.calls[0][0] as DocumentAnalysisResult;
        expect(saved.attachmentId).toBe('transcript');
        expect(saved.extractedText).toBe('Spoken words here.');
        r2.unmount();

        // unsupported format error
        const r3 = renderPanel({ onSaveResult, onClose });
        mocks.extractText.mockRejectedValueOnce(new UnsupportedFormatError('Unsupported format'));
        fireEvent.click(screen.getByRole('button', { name: /Extract & Analyse/ }));
        expect(await screen.findByText('Unsupported format')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Retry Analysis/ })).toBeInTheDocument();
        // generic Error on retry
        mocks.checkGrammar.mockRejectedValueOnce(new Error('LT down'));
        fireEvent.click(screen.getByRole('button', { name: /Retry Analysis/ }));
        expect(await screen.findByText('LT down')).toBeInTheDocument();
        r3.unmount();

        // non-Error rejection
        const r4 = renderPanel({ onSaveResult, onClose });
        mocks.extractText.mockRejectedValueOnce('boom');
        fireEvent.click(screen.getByRole('button', { name: /Extract & Analyse/ }));
        expect(await screen.findByText('An unexpected error occurred.')).toBeInTheDocument();
        r4.unmount();
    });

    it('checks grammar in the detected language, using the teacher’s English variant for English', async () => {
        setDefaultMocks();
        const english =
            'I think that the trip was great and the teachers were kind to us. It is a shame that it rained.';
        const dutch =
            'Ik vind dat de reis heel leuk was en de leraren waren ook aardig. Het is jammer dat het niet zonnig was.';

        const r1 = renderPanel({ grammarEnglishVariant: 'en-GB' });
        fireEvent.click(screen.getByTitle(/Paste a transcript instead/));
        fireEvent.change(screen.getByPlaceholderText(/Paste the student's transcript here/), {
            target: { value: english },
        });
        fireEvent.click(screen.getByRole('button', { name: /Extract & Analyse/ }));
        await waitFor(() => expect(mocks.checkGrammar).toHaveBeenCalledWith(english, 'en-GB'));
        r1.unmount();

        mocks.checkGrammar.mockClear();
        renderPanel({ grammarEnglishVariant: 'en-GB' });
        fireEvent.click(screen.getByTitle(/Paste a transcript instead/));
        fireEvent.change(screen.getByPlaceholderText(/Paste the student's transcript here/), {
            target: { value: dutch },
        });
        fireEvent.click(screen.getByRole('button', { name: /Extract & Analyse/ }));
        await waitFor(() => expect(mocks.checkGrammar).toHaveBeenCalledWith(dutch, 'nl'));
    });

    it('warns for audio/video attachments and when the rubric has no vocabulary items', () => {
        // audio/video note + disabled analyse
        const r1 = renderPanel({ studentAttachments: [attachmentDoc, attachmentAudio] });
        expect((screen.getByRole('button', { name: /Extract & Analyse/ }) as HTMLButtonElement).disabled).toBe(false);
        fireEvent.change(screen.getByRole('combobox'), { target: { value: 'a2' } });
        expect(screen.getByText(/Audio and video files cannot be automatically transcribed/)).toBeInTheDocument();
        expect((screen.getByRole('button', { name: /Extract & Analyse/ }) as HTMLButtonElement).disabled).toBe(true);
        r1.unmount();

        // no vocabulary items note
        const r2 = renderPanel({ vocabularyItems: [] });
        expect(screen.getByText(/This rubric has no vocabulary items yet/)).toBeInTheDocument();
        r2.unmount();
    });

    it('shows the analysing progress state while extraction is pending', async () => {
        let resolveExtract: (v: string) => void = () => undefined;
        mocks.extractText.mockReturnValueOnce(
            new Promise<string>((res) => {
                resolveExtract = res;
            })
        );
        renderPanel({});

        fireEvent.click(screen.getByRole('button', { name: /Extract & Analyse/ }));
        expect(screen.getByText('Analysing…')).toBeInTheDocument();
        expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
        expect(screen.queryByText('Source document')).not.toBeInTheDocument();
        expect(screen.queryByText('Privacy notice')).not.toBeInTheDocument();

        await act(async () => resolveExtract('Text.'));
        expect(await screen.findByText('however')).toBeInTheDocument();
    });

    it('renders the done state with zero found items, compromise source, and many grammar errors', async () => {
        const manyErrors: GrammarError[] = Array.from({ length: 21 }, (_, i) => ({
            message: `Error ${i}`,
            offset: i,
            length: 1,
            suggestions: i === 0 ? ['Fix it', 'Or this'] : [],
        }));
        const zeroResult: DocumentAnalysisResult = {
            ...baseResult,
            extractedText: '',
            detectedItems: [{ vocabularyItemId: 'v3', found: false, occurrences: 0, contexts: [] }],
            grammarErrors: manyErrors,
            grammarCheckerUsed: 'compromise',
            grammarTextTruncated: false,
        };
        renderPanel({ existingResult: zeroResult, vocabularyItems: [vocabItems[2]] });

        // summary — zero found, compromise source, no truncation badge, no apply-all
        expect(screen.getByText('/ 1 items found')).toBeInTheDocument();
        expect(screen.getByText(/21 grammar issues/)).toBeInTheDocument();
        expect(screen.getByText('compromise.js')).toBeInTheDocument();
        expect(screen.queryByText('LanguageTool')).not.toBeInTheDocument();
        expect(screen.queryByTitle(/only the first 20 KB/)).not.toBeInTheDocument();
        expect(screen.queryByText('Apply all found')).not.toBeInTheDocument();

        // no CEFR profile (empty text), no grammar qualification (no grammar descriptors)
        expect(screen.queryByText('CEFR Text Profile')).not.toBeInTheDocument();
        expect(screen.queryByText('analysis.grammar_qualification')).not.toBeInTheDocument();

        // no apply / bank buttons for unlinked, not-found items
        expect(screen.queryByText('Apply')).not.toBeInTheDocument();
        expect(screen.queryByText('Add to bank')).not.toBeInTheDocument();

        // grammar errors — suggestions join and the +N overflow line
        expect(screen.getByText('Suggestion: Fix it, Or this')).toBeInTheDocument();
        expect(screen.getByText('+1 more issues not shown')).toBeInTheDocument();
        expect(screen.getByText('Error 19')).toBeInTheDocument();
        expect(screen.queryByText('Error 20')).not.toBeInTheDocument();

        // extracted text fallback
        fireEvent.click(screen.getByText('Extracted text'));
        expect(screen.getByText('(no text extracted)')).toBeInTheDocument();
    });

    it('renders Dutch grammar qualification and the empty CEFR profile, and collapses the panel', async () => {
        langState.lang = 'nl';
        mocks.evaluateGrammar.mockImplementation((linked: { descriptorId: string }[]) => {
            if (linked.some((d) => d.descriptorId === 'g1')) {
                return {
                    items: [
                        {
                            descriptorId: 'g1',
                            descriptionEn: 'Uses past tense',
                            descriptionNl: 'Gebruikt verleden tijd',
                            categoryLabelEn: 'Grammar',
                            categoryLabelNl: 'Grammatica',
                            autoDetectable: true,
                            found: true,
                            occurrences: 2,
                        },
                    ],
                    autoDetectableCount: 1,
                    foundCount: 1,
                    passed: true,
                };
            }
            // second grammar criterion: mixed items exercise the Dutch ⊘/✘ arms
            return {
                items: [
                    {
                        descriptorId: 'g2',
                        descriptionEn: 'Uses passive',
                        descriptionNl: 'Gebruikt passief',
                        categoryLabelEn: 'Grammar',
                        categoryLabelNl: 'Grammatica',
                        autoDetectable: false,
                        found: false,
                        occurrences: 0,
                    },
                    {
                        descriptorId: 'g3',
                        descriptionEn: 'Uses conditionals',
                        descriptionNl: 'Gebruikt conditionals',
                        categoryLabelEn: 'Grammar',
                        categoryLabelNl: 'Grammatica',
                        autoDetectable: true,
                        found: false,
                        occurrences: 0,
                    },
                ],
                autoDetectableCount: 1,
                foundCount: 0,
                passed: false,
            };
        });
        mocks.profileText.mockReturnValue({
            estimatedLevel: 'A1',
            levelCounts: zeroCounts,
            highlightWords: [],
            offListPercent: 0,
            academic: { awlPercent: 0, nawlPercent: 0, academicWords: [] },
        });
        mocks.profileGrammar.mockReturnValue({ estimatedLevel: 'A1', detectedStructures: [] });
        renderPanel({
            existingResult: { ...baseResult, extractedText: 'Hallo wereld.' },
            onApplyComment: undefined,
            criteria: [
                ...criteria,
                {
                    id: 'c3',
                    title: 'Grammar accuracy',
                    description: '',
                    weight: 50,
                    levels: [],
                    frameworkDescriptors: [
                        grammarDescriptor('g2', 'Uses passive', 'Gebruikt passief'),
                        grammarDescriptor('g3', 'Uses conditionals', 'Gebruikt conditionals'),
                    ],
                },
            ],
        });

        // Dutch item descriptions (passed = green arm)
        expect(screen.getByText(/✔ Gebruikt verleden tijd \(2×\)/)).toBeInTheDocument();
        expect(screen.getByText('1/1')).toBeInTheDocument();
        // mixed second criterion — Dutch ⊘/✘ arms
        expect(screen.getByText(/⊘ Gebruikt passief/)).toBeInTheDocument();
        expect(screen.getByText(/✘ Gebruikt conditionals/)).toBeInTheDocument();
        expect(screen.getByText('0/1')).toBeInTheDocument();

        // empty CEFR profile arms
        expect(screen.getByText('No vocabulary matched the CEFR-J wordlist.')).toBeInTheDocument();
        expect(screen.getByText('No advanced grammar structures detected.')).toBeInTheDocument();
        expect(screen.queryByText('Notable words:')).not.toBeInTheDocument();

        // collapse the CEFR panel
        fireEvent.click(screen.getByText('CEFR Text Profile'));
        expect(screen.queryByText('Vocabulary level distribution')).not.toBeInTheDocument();
    });

    it('closes on Escape but not on inner clicks, and via the close button', () => {
        const onClose = vi.fn();
        renderPanel({ onClose });

        // inner click does not close the shared Modal
        fireEvent.click(screen.getByText('Document Analysis'));
        expect(onClose).not.toHaveBeenCalled();

        // Escape closes it (delegated to the shared Modal primitive)
        fireEvent.keyDown(document.body, { key: 'Escape' });
        expect(onClose).toHaveBeenCalledTimes(1);

        // the X close button
        fireEvent.click(screen.getByRole('button', { name: 'Close' }));
        expect(onClose).toHaveBeenCalledTimes(2);
    });
});

mockSide.extra = true;

const mockExtractText = vi.mocked(extractText);

const mockAnalyseVocabulary = vi.mocked(analyseVocabulary);

const mockCheckGrammar = vi.mocked(checkGrammar);

const mockProfileGrammar = vi.mocked(profileGrammar);

const mockProfileText = vi.mocked(profileText);

const mockVerdict = vi.mocked(computeTargetVerdict);

const mockAttachment: Attachment = {
    id: 'att1',
    name: 'essay.docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    dataUrl: 'data:application/docx;base64,abc',
    size: 1024,
    addedAt: '2024-01-01',
};

const mockCriterion: RubricCriterion = {
    id: 'c1',
    title: 'Vocabulary',
    description: '',
    weight: 100,
    levels: [
        {
            id: 'l1',
            label: 'Excellent',
            minPoints: 90,
            maxPoints: 100,
            description: '',
            subItems: [{ id: 'sub1', label: 'Uses varied phrases' }],
        },
    ],
};

const mockVocabItem: VocabularyItem = {
    id: 'vi1',
    phrase: 'good morning',
    category: 'vocabulary',
    linkedCriterionId: 'c1',
    linkedSubItemId: 'sub1',
};

const mockVocabItem2: VocabularyItem = {
    id: 'vi2',
    phrase: 'see you later',
    category: 'discourse',
};

const baseProps = {
    studentId: 's1',
    rubricId: 'r1',
    rubricName: 'Essay Rubric',
    vocabularyItems: [mockVocabItem, mockVocabItem2],
    criteria: [mockCriterion],
    studentAttachments: [mockAttachment],
    existingResult: undefined,
    onClose: vi.fn(),
    onSaveResult: vi.fn(),
    onApplyToEntry: vi.fn(),
};

const existingResult: DocumentAnalysisResult = {
    id: 'ar1',
    studentId: 's1',
    rubricId: 'r1',
    attachmentId: 'att1',
    extractedText: 'good morning everyone, see you later',
    analyzedAt: '2024-01-01T00:00:00Z',
    detectedItems: [
        { vocabularyItemId: 'vi1', found: true, occurrences: 2, contexts: ['good morning everyone'] },
        { vocabularyItemId: 'vi2', found: false, occurrences: 0, contexts: [] },
    ],
    grammarErrors: [],
    grammarCheckerUsed: 'none',
};

async function runAnalysis() {
    render(<DocumentAnalysisPanel {...baseProps} />);
    fireEvent.click(screen.getByRole('button', { name: /extract & analyse/i }));
    await waitFor(() => expect(screen.getByText(/items found/i)).toBeInTheDocument());
}

mockSide.extra = false;

describe('DocumentAnalysisPanel', () => {
    mockSide.extra = true;

    beforeEach(() => {
        mockSide.extra = true;
    });

    beforeEach(() => {
        vi.clearAllMocks();
        mockExtractText.mockResolvedValue('sample text');
        mockAnalyseVocabulary.mockReturnValue([
            { vocabularyItemId: 'vi1', found: true, occurrences: 2, contexts: ['good morning everyone'] },
            { vocabularyItemId: 'vi2', found: false, occurrences: 0, contexts: [] },
        ]);
        mockCheckGrammar.mockResolvedValue({ errors: [], source: 'compromise', textWasTruncated: false });
        mockProfileGrammar.mockReturnValue({ detectedStructures: [], estimatedLevel: 'A1' });
        mockProfileText.mockReturnValue({
            levelCounts: { A1: 5, A2: 0, B1: 0, B2: 0, C1: 0, C2: 0 },
            highlightWords: [],
            estimatedLevel: 'A1',
            offListPercent: 0,
            academic: { awlPercent: 0, nawlPercent: 0, academicWords: [] },
        });
    });

    it('renders the source selector with the attachment listed', () => {
        render(<DocumentAnalysisPanel {...baseProps} />);
        expect(screen.getByText('Essay Rubric')).toBeInTheDocument();
        expect(screen.getByRole('option', { name: 'essay.docx' })).toBeInTheDocument();
    });

    it('calls onClose when the close button is clicked', () => {
        const onClose = vi.fn();
        render(<DocumentAnalysisPanel {...baseProps} onClose={onClose} />);
        fireEvent.click(screen.getByRole('button', { name: 'Close' }));
        expect(onClose).toHaveBeenCalled();
    });

    it('calls onClose on Escape (delegated to the shared Modal primitive)', () => {
        const onClose = vi.fn();
        render(<DocumentAnalysisPanel {...baseProps} onClose={onClose} />);
        expect(screen.getByRole('dialog')).toBeInTheDocument();
        fireEvent.keyDown(document.body, { key: 'Escape' });
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('shows a "no attachments" message when the student has none', () => {
        render(<DocumentAnalysisPanel {...baseProps} studentAttachments={[]} />);
        expect(screen.getByRole('option', { name: /no attachments for this student/i })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /extract & analyse/i })).toBeDisabled();
    });

    it('shows a note and disables analysis for audio/video attachments', () => {
        const avAttachment: Attachment = {
            ...mockAttachment,
            id: 'att2',
            name: 'recording.mp3',
            mimeType: 'audio/mpeg',
        };
        render(<DocumentAnalysisPanel {...baseProps} studentAttachments={[avAttachment]} />);
        expect(screen.getByText(/Audio and video files cannot be automatically transcribed/i)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /extract & analyse/i })).toBeDisabled();
    });

    it('shows a notice when the rubric has no vocabulary items', () => {
        render(<DocumentAnalysisPanel {...baseProps} vocabularyItems={[]} />);
        expect(screen.getByText(/This rubric has no vocabulary items yet/i)).toBeInTheDocument();
    });

    it('switches to transcript mode and requires non-empty text before analysing', () => {
        render(<DocumentAnalysisPanel {...baseProps} />);
        fireEvent.click(screen.getByRole('button', { name: /paste transcript/i }));

        const textarea = screen.getByPlaceholderText(/Paste the student's transcript here/i);
        const analyseBtn = screen.getByRole('button', { name: /extract & analyse/i });
        expect(analyseBtn).toBeDisabled();

        fireEvent.change(textarea, { target: { value: '   ' } });
        expect(analyseBtn).toBeDisabled();

        fireEvent.change(textarea, { target: { value: 'A pasted transcript.' } });
        expect(analyseBtn).not.toBeDisabled();
    });

    it('runs the analysis pipeline for an attachment and shows results', async () => {
        await runAnalysis();

        expect(mockExtractText).toHaveBeenCalledWith(mockAttachment, expect.any(Function));
        expect(mockAnalyseVocabulary).toHaveBeenCalledWith('sample text', baseProps.vocabularyItems);
        expect(mockCheckGrammar).toHaveBeenCalledWith('sample text', 'en-US');
        expect(baseProps.onSaveResult).toHaveBeenCalledWith(
            expect.objectContaining({
                studentId: 's1',
                rubricId: 'r1',
                attachmentId: 'att1',
                extractedText: 'sample text',
            })
        );
        expect(screen.getByText('1')).toBeInTheDocument();
        expect(screen.getByText(/\/ 2 items found/i)).toBeInTheDocument();
        expect(screen.getByText('good morning')).toBeInTheDocument();
        expect(screen.getByText('see you later')).toBeInTheDocument();
    });

    it('analyses pasted transcript text and tags the result as "transcript"', async () => {
        render(<DocumentAnalysisPanel {...baseProps} />);
        fireEvent.click(screen.getByRole('button', { name: /paste transcript/i }));
        fireEvent.change(screen.getByPlaceholderText(/Paste the student's transcript here/i), {
            target: { value: 'My spoken transcript content' },
        });
        fireEvent.click(screen.getByRole('button', { name: /extract & analyse/i }));

        await waitFor(() => expect(screen.getByText(/items found/i)).toBeInTheDocument());
        expect(mockExtractText).not.toHaveBeenCalled();
        expect(mockAnalyseVocabulary).toHaveBeenCalledWith('My spoken transcript content', baseProps.vocabularyItems);
        expect(baseProps.onSaveResult).toHaveBeenCalledWith(expect.objectContaining({ attachmentId: 'transcript' }));
    });

    it('shows an error phase when extraction throws an UnsupportedFormatError', async () => {
        mockExtractText.mockRejectedValueOnce(new UnsupportedFormatError2('Unsupported file type.'));
        render(<DocumentAnalysisPanel {...baseProps} />);
        fireEvent.click(screen.getByRole('button', { name: /extract & analyse/i }));

        expect(await screen.findByText('Unsupported file type.')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /retry analysis/i })).toBeInTheDocument();
        expect(baseProps.onSaveResult).not.toHaveBeenCalled();
    });

    it('shows the message of a plain Error thrown during analysis', async () => {
        mockExtractText.mockRejectedValueOnce(new Error('Disk read failed.'));
        render(<DocumentAnalysisPanel {...baseProps} />);
        fireEvent.click(screen.getByRole('button', { name: /extract & analyse/i }));
        expect(await screen.findByText('Disk read failed.')).toBeInTheDocument();
    });

    it('shows a generic error message for non-Error rejections', async () => {
        mockExtractText.mockRejectedValueOnce('boom');
        render(<DocumentAnalysisPanel {...baseProps} />);
        fireEvent.click(screen.getByRole('button', { name: /extract & analyse/i }));
        expect(await screen.findByText('An unexpected error occurred.')).toBeInTheDocument();
    });

    it('shows an error when transcript mode is used with only whitespace', async () => {
        render(<DocumentAnalysisPanel {...baseProps} />);
        fireEvent.click(screen.getByRole('button', { name: /paste transcript/i }));
        const textarea = screen.getByPlaceholderText(/Paste the student's transcript here/i);
        fireEvent.change(textarea, { target: { value: 'real text' } });
        fireEvent.change(textarea, { target: { value: '   ' } });
        // Button is disabled when blank, so trigger via filled then emptied state isn't reachable through UI;
        // instead assert the disabled guard prevents the action entirely.
        expect(screen.getByRole('button', { name: /extract & analyse/i })).toBeDisabled();
    });

    it('returns to the select phase when Re-analyse is clicked', async () => {
        await runAnalysis();
        fireEvent.click(screen.getByRole('button', { name: /re-analyse/i }));
        expect(screen.getByRole('button', { name: /extract & analyse/i })).toBeInTheDocument();
        expect(screen.queryByText(/items found/i)).not.toBeInTheDocument();
    });

    it('applies a found item with a linked sub-item and marks it as applied', async () => {
        const onApplyToEntry = vi.fn();
        render(
            <DocumentAnalysisPanel {...baseProps} onApplyToEntry={onApplyToEntry} existingResult={existingResult} />
        );

        const applyBtn = screen.getByRole('button', { name: /^apply$/i });
        fireEvent.click(applyBtn);

        expect(onApplyToEntry).toHaveBeenCalledWith('c1', 'sub1');
        expect(screen.getByRole('button', { name: /applied/i })).toBeDisabled();
    });

    it('applies all eligible found items via the "Apply all found" button', () => {
        const onApplyToEntry = vi.fn();
        render(
            <DocumentAnalysisPanel {...baseProps} onApplyToEntry={onApplyToEntry} existingResult={existingResult} />
        );

        fireEvent.click(screen.getByRole('button', { name: /apply all found/i }));
        expect(onApplyToEntry).toHaveBeenCalledWith('c1', 'sub1');
        expect(onApplyToEntry).toHaveBeenCalledTimes(1);
    });

    it('adds a found phrase to the comment bank', () => {
        const onAddToCommentBank = vi.fn();
        render(
            <DocumentAnalysisPanel
                {...baseProps}
                existingResult={existingResult}
                onAddToCommentBank={onAddToCommentBank}
            />
        );
        const addBtn = screen.getByRole('button', { name: /add to bank/i });
        fireEvent.click(addBtn);
        expect(onAddToCommentBank).toHaveBeenCalledWith('good morning');
        expect(screen.getByRole('button', { name: /^added$/i })).toBeDisabled();
    });

    it('does not show comment-bank buttons when onAddToCommentBank is not provided', () => {
        render(<DocumentAnalysisPanel {...baseProps} existingResult={existingResult} />);
        expect(screen.queryByRole('button', { name: /add to bank/i })).not.toBeInTheDocument();
    });

    it('toggles the extracted text panel', () => {
        render(<DocumentAnalysisPanel {...baseProps} existingResult={existingResult} />);
        expect(screen.queryByText(existingResult.extractedText)).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: /extracted text/i }));
        expect(screen.getByText(existingResult.extractedText)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: /extracted text/i }));
        expect(screen.queryByText(existingResult.extractedText)).not.toBeInTheDocument();
    });

    it('shows a placeholder when extracted text is empty', () => {
        render(<DocumentAnalysisPanel {...baseProps} existingResult={{ ...existingResult, extractedText: '' }} />);
        fireEvent.click(screen.getByRole('button', { name: /extracted text/i }));
        expect(screen.getByText('(no text extracted)')).toBeInTheDocument();
    });

    it('shows grammar issues with suggestions and a "more issues" indicator beyond 20', () => {
        const manyErrors = Array.from({ length: 22 }, (_, i) => ({
            message: `Error number ${i}`,
            offset: i,
            length: 1,
            suggestions: i === 0 ? ['fix it'] : [],
            ruleId: `RULE_${i}`,
        }));
        render(
            <DocumentAnalysisPanel
                {...baseProps}
                existingResult={{ ...existingResult, grammarErrors: manyErrors, grammarCheckerUsed: 'languagetool' }}
            />
        );
        expect(screen.getByText('Error number 0')).toBeInTheDocument();
        expect(screen.getByText(/Suggestion:.*fix it/)).toBeInTheDocument();
        expect(screen.queryByText('Error number 21')).not.toBeInTheDocument();
        expect(screen.getByText(/\+2 more issues not shown/i)).toBeInTheDocument();
        expect(screen.getByText('LanguageTool')).toBeInTheDocument();
    });

    it('shows a truncation indicator when the grammar text was truncated', () => {
        render(
            <DocumentAnalysisPanel
                {...baseProps}
                existingResult={{ ...existingResult, grammarErrors: [], grammarTextTruncated: true }}
            />
        );
        expect(screen.getByText(/partial/i)).toBeInTheDocument();
    });

    it('shows the compromise.js attribution when languagetool was not used', () => {
        render(<DocumentAnalysisPanel {...baseProps} existingResult={existingResult} />);
        expect(screen.getByText('compromise.js')).toBeInTheDocument();
    });

    it('renders the CEFR profile panel and toggles its open state', () => {
        render(<DocumentAnalysisPanel {...baseProps} existingResult={existingResult} />);
        expect(screen.getByText('CEFR Text Profile')).toBeInTheDocument();
        expect(screen.getByText(/Vocabulary level distribution/i)).toBeInTheDocument();

        const toggle = screen.getByRole('button', { name: /CEFR Text Profile/i });
        expect(toggle).toHaveAttribute('aria-expanded', 'true');
        fireEvent.click(toggle);
        expect(toggle).toHaveAttribute('aria-expanded', 'false');
        expect(screen.queryByText(/Vocabulary level distribution/i)).not.toBeInTheDocument();
    });

    it('shows a "no vocabulary matched" message when level counts are all zero', () => {
        mockProfileText.mockReturnValue({
            levelCounts: { A1: 0, A2: 0, B1: 0, B2: 0, C1: 0, C2: 0 },
            highlightWords: [],
            estimatedLevel: 'A1',
            offListPercent: 0,
            academic: { awlPercent: 0, nawlPercent: 0, academicWords: [] },
        });
        render(<DocumentAnalysisPanel {...baseProps} existingResult={existingResult} />);
        expect(screen.getByText(/No vocabulary matched the CEFR-J wordlist\./i)).toBeInTheDocument();
    });

    it('shows highlight words and detected grammar structures sorted by level', () => {
        mockProfileText.mockReturnValue({
            levelCounts: { A1: 2, A2: 3, B1: 0, B2: 0, C1: 0, C2: 0 },
            highlightWords: [{ word: 'eloquent', level: 'B2' }],
            estimatedLevel: 'A2',
            offListPercent: 0,
            academic: { awlPercent: 0, nawlPercent: 0, academicWords: [] },
        });
        mockProfileGrammar.mockReturnValue({
            detectedStructures: [
                { label: 'Past perfect', level: 'B1', count: 2, shorthand: 'past-perfect' },
                { label: 'Conditional', level: 'B2', count: 1, shorthand: 'conditional' },
            ],
            estimatedLevel: 'B2',
        });
        render(<DocumentAnalysisPanel {...baseProps} existingResult={existingResult} />);

        expect(screen.getByText('Notable words:')).toBeInTheDocument();
        expect(screen.getByText('eloquent')).toBeInTheDocument();

        const structureLabels = screen.getAllByText(/Past perfect|Conditional/).map((el) => el.textContent);
        expect(structureLabels[0]).toBe('Conditional');
        expect(structureLabels[1]).toBe('Past perfect');
    });

    it('shows academic vocabulary, off-list share, and the above-target verdict', () => {
        mockProfileText.mockReturnValue({
            levelCounts: { A1: 2, A2: 1, B1: 1, B2: 0, C1: 1, C2: 0 },
            highlightWords: [{ word: 'paradigm', level: 'C1' }],
            estimatedLevel: 'B1',
            offListPercent: 20,
            academic: { awlPercent: 30, nawlPercent: 10, academicWords: ['analysis', 'research'] },
        });
        mockVerdict.mockReturnValue({
            targetLevel: 'B1',
            coveragePercent: 40,
            aboveTargetWords: [{ word: 'paradigm', level: 'C1' }],
            verdict: 'too_hard',
        });
        render(<DocumentAnalysisPanel {...baseProps} existingResult={existingResult} />);

        expect(screen.getByText('Off-list')).toBeInTheDocument();
        expect(screen.getByText('Academic vocabulary')).toBeInTheDocument();
        expect(screen.getByText('analysis')).toBeInTheDocument();
        expect(screen.getByText('research')).toBeInTheDocument();
        expect(screen.getByText('Above level — pre-teach:')).toBeInTheDocument();
        expect(screen.getByText('analysis.verdict_too_hard')).toBeInTheDocument();

        mockVerdict.mockClear();
        fireEvent.change(screen.getByLabelText('Class CEFR level'), { target: { value: 'A1' } });
        expect(mockVerdict).toHaveBeenCalledWith(existingResult.extractedText, 'A1');
    });

    it('shows a "no grammar detected" message when no structures were found', () => {
        render(<DocumentAnalysisPanel {...baseProps} existingResult={existingResult} />);
        expect(screen.getByText(/No advanced grammar structures detected\./i)).toBeInTheDocument();
    });

    it('renders the found-count in muted color when nothing was found', () => {
        render(
            <DocumentAnalysisPanel
                {...baseProps}
                existingResult={{
                    ...existingResult,
                    detectedItems: [{ vocabularyItemId: 'vi1', found: false, occurrences: 0, contexts: [] }],
                }}
            />
        );
        const count = screen.getByText('0');
        // jsdom 31 resolves var() in computed style; assert the declared inline style instead.
        expect(count.style.color).toBe('var(--text-muted)');
        expect(screen.queryByRole('button', { name: /apply all found/i })).not.toBeInTheDocument();
    });

    it('skips detected items that no longer reference a known vocabulary item', () => {
        render(
            <DocumentAnalysisPanel
                {...baseProps}
                existingResult={{
                    ...existingResult,
                    detectedItems: [
                        { vocabularyItemId: 'unknown-id', found: true, occurrences: 1, contexts: ['x'] },
                        { vocabularyItemId: 'vi1', found: true, occurrences: 2, contexts: ['good morning everyone'] },
                    ],
                }}
            />
        );
        expect(screen.queryByText('unknown-id')).not.toBeInTheDocument();
        expect(screen.getByText('good morning')).toBeInTheDocument();
    });

    it('updates the selected attachment when changed via the selector', () => {
        const att2: Attachment = { ...mockAttachment, id: 'att2', name: 'photo.png', mimeType: 'image/png' };
        render(<DocumentAnalysisPanel {...baseProps} studentAttachments={[mockAttachment, att2]} />);
        const select = screen.getByRole('combobox');
        fireEvent.change(select, { target: { value: 'att2' } });
        expect((select as HTMLSelectElement).value).toBe('att2');
    });
});
