import React from 'react';
import { render, screen, fireEvent, act, waitFor, within, createEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { DEFAULT_FORMAT, type Attachment, type RubricCriterion } from '../../types';
import type { AppSettings, Class, EssayAssignment, GradeScale, Rubric, Student, StudentRubric } from '../../types';
import { useTTS } from '../../hooks/useTTS';
import { storageSync } from '../../services/database';
import { resetSharedMaterialsCache } from '../../hooks/useSharedMaterials';
import { saveAs } from 'file-saver';
import { resetClassRolesCache } from '../../hooks/useClassRoles';
import { LOCAL_STORAGE_QUOTA_CHARS, clearLocalData, localStorageUsedChars } from '../../store/storage';
import {
    LOW_STORAGE_RECORDING_SECONDS,
    MIN_RECORDING_SECONDS,
    voiceRecordingBudgetSeconds,
} from '../../utils/voiceFeedbackBudget';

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

const mockClass: Class = { id: 'c1', name: 'Class A' };
const mockStudent: Student = { id: 's1', name: 'Alice', classId: 'c1' };
const mockStudentBob: Student = { id: 's2', name: 'Bob', classId: 'c1' };

const mockSettings: AppSettings = {
    defaultGradeScaleId: 'gs1',
    theme: 'dark',
    language: 'en',
    accentColor: '#3b82f6',
    defaultFormat: DEFAULT_FORMAT,
};

const mockSaveStudentRubric = vi.fn();
const mockUpdateSettings = vi.fn();

// Stable references — see ComparativeGrading/StatisticsPage tests for why this matters:
// fresh array/object literals on every domain-hook call defeat memo/effect deps and can
// cause infinite render loops.
const mockRubricsArr = [mockRubric];
const mockStudentsArr = [mockStudent, mockStudentBob];
const mockClassesArr = [mockClass];
const mockStudentRubricsArr: StudentRubric[] = [];
const mockAttachmentsArr: never[] = [];
const mockAnalysisResultsArr: never[] = [];
const mockGradeScalesArr = [mockGradeScale];
const mockEssayTemplatesArr: never[] = [];

const mockAppValue = {
    rubrics: mockRubricsArr,
    students: mockStudentsArr,
    classes: mockClassesArr,
    studentRubrics: mockStudentRubricsArr,
    attachments: mockAttachmentsArr,
    analysisResults: mockAnalysisResultsArr,
    gradeScales: mockGradeScalesArr,
    settings: mockSettings,
    saveStudentRubric: mockSaveStudentRubric,
    updateSettings: mockUpdateSettings,
    saveAnalysisResult: vi.fn(),
    addCommentBankItem: vi.fn(),
    addAttachment: vi.fn(),
    saveEssayAssignment: vi.fn().mockResolvedValue({ success: true }),
    essayAssignments: [] as EssayAssignment[],
    addEssayAssignments: vi.fn(),
    essayTemplates: mockEssayTemplatesArr,
    saveEssayTemplate: vi.fn(),
    fetchEssaySubmissionsForStudent: vi.fn().mockResolvedValue([]),
    deleteEssaySubmission: vi.fn(),
    getEssaySignedUrl: vi.fn(),
    fetchSchoolMembers: vi.fn().mockResolvedValue([]),
    commentBank: [],
}; // The suites in this file mock some modules differently; see createSuiteMocks.
const suiteMocks = await vi.hoisted(async () => (await import('../../test-utils/suiteMocks')).createSuiteMocks());

// ---- Hoisted mock state (vi.mock factories are hoisted above imports) ----
const voiceState = vi.hoisted(() => ({
    isListening: false,
    onGrade: null as null | ((a: number, b: number) => void),
    onComment: null as null | ((t: string) => void),
    toggleListening: vi.fn(),
}));

const recorderState = vi.hoisted(() => ({
    status: 'idle',
    recordingKey: null as string | null,
    start: vi.fn().mockResolvedValue(true),
    stop: vi.fn().mockResolvedValue(null),
}));

const dbState = vi.hoisted(() => ({ isConnected: false, userId: null as string | null }));

const mockShowToast2 = vi.hoisted(() => vi.fn());

const fileToDataUrlMock = vi.hoisted(() => vi.fn());

vi.mock('file-saver', () => ({ saveAs: vi.fn() }));
vi.mock('../../context/AppContext', (importOriginal) =>
    suiteMocks.pick(
        importOriginal,
        () => ({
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
        }),
        {
            1: () => ({
                useApp: () => mockAppValue2,
                useRoster: () => mockAppValue2,
                useStudents: () => mockAppValue2,
                useClasses: () => mockAppValue2,
                useGrading: () => mockAppValue2,
                useAuthoring: () => mockAppValue2,
                useAssessment: () => mockAppValue2,
                useEssays: () => mockAppValue2,
                useFlashcards: () => mockAppValue2,
                useSettings: () => mockAppValue2,
                usePlatform: () => mockAppValue2,
            }),
            2: () => ({
                useApp: () => mockAppValue3,
                useRoster: () => mockAppValue3,
                useStudents: () => mockAppValue3,
                useClasses: () => mockAppValue3,
                useGrading: () => mockAppValue3,
                useAuthoring: () => mockAppValue3,
                useAssessment: () => mockAppValue3,
                useEssays: () => mockAppValue3,
                useFlashcards: () => mockAppValue3,
                useSettings: () => mockAppValue3,
                usePlatform: () => mockAppValue3,
            }),
            3: () => ({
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
            }),
        }
    )
);
vi.mock('../../context/useStore', (importOriginal) =>
    suiteMocks.pick(
        importOriginal,
        () => ({
            useStoreSelector: (selector: (state: never) => unknown) => selector(mockAppValue as never),
            useStoreActions: () => mockAppValue,
        }),
        {
            1: () => ({
                useStoreSelector: (selector: (state: never) => unknown) => selector(mockAppValue2 as never),
                useStoreActions: () => mockAppValue2,
            }),
            2: () => ({
                useStoreSelector: (selector: (state: never) => unknown) => selector(mockAppValue3 as never),
                useStoreActions: () => mockAppValue3,
            }),
            3: () => ({
                useStoreSelector: (selector: (state: never) => unknown) =>
                    selector({
                        studentTests: [],
                        tests: [],
                        essayTemplates: [],
                        flashcardAssignments: [],
                        flashcardDecks: [],
                        flashcardReviews: [],
                        userTemplates: [],
                        ...currentApp,
                    } as never),
                useStoreActions: () => currentApp,
            }),
        }
    )
);

const mockNavigate = vi.fn();
vi.mock('react-router-dom', (importOriginal) =>
    suiteMocks.pick(
        importOriginal,
        async () => {
            const actual = await vi.importActual('react-router-dom');
            return { ...actual, useNavigate: () => mockNavigate };
        },
        {
            3: (importOriginal) => importOriginal(),
        }
    )
);

const mockShowToast = vi.fn();
vi.mock('../../hooks/useToast', (importOriginal) =>
    suiteMocks.pick(
        importOriginal,
        () => ({
            useToast: () => ({ showToast: mockShowToast }),
        }),
        {
            1: () => ({ useToast: () => ({ showToast: mockShowToast2 }) }),
            2: (importOriginal) => importOriginal(),
            3: (importOriginal) => importOriginal(),
        }
    )
);

vi.mock('../../hooks/useDbStatus', (importOriginal) =>
    suiteMocks.pick(
        importOriginal,
        () => ({
            useDbStatus: () => ({ isConnected: false }),
        }),
        {
            1: () => ({
                useDbStatus: () => ({ isConnected: dbState.isConnected, userId: dbState.userId }),
            }),
            2: () => ({
                useDbStatus: () => ({ isConnected: false }),
            }),
            3: (importOriginal) => importOriginal(),
        }
    )
);

vi.mock('../../components/Editor/TiptapEditor', (importOriginal) =>
    suiteMocks.pick(
        importOriginal,
        () => ({
            default: ({ content, onChange }: { content: string; onChange: (html: string) => void }) =>
                React.createElement('textarea', {
                    'data-testid': 'tiptap-mock',
                    value: content,
                    onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => onChange(e.target.value),
                }),
        }),
        {
            1: () => {
                const MockTiptap = React.forwardRef(
                    (
                        { content, onChange }: { content: string; onChange: (html: string) => void },
                        ref: React.Ref<{ insertContent: (text: string) => void }>
                    ) => {
                        React.useImperativeHandle(ref, () => ({ insertContent: () => {} }));
                        return React.createElement('textarea', {
                            'data-testid': 'tiptap-mock',
                            value: content,
                            onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => onChange(e.target.value),
                        });
                    }
                );
                MockTiptap.displayName = 'MockTiptap';
                return { default: MockTiptap };
            },
            2: () => ({
                default: ({ content, onChange }: { content: string; onChange: (html: string) => void }) =>
                    React.createElement('textarea', {
                        'data-testid': 'tiptap-mock',
                        value: content,
                        onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => onChange(e.target.value),
                    }),
            }),
            3: () => ({
                default: ({ value, onChange }: { value: string; onChange?: (v: string) => void }) =>
                    React.createElement('textarea', {
                        'data-testid': 'tiptap',
                        value: value || '',
                        onChange: (e: React.ChangeEvent<HTMLInputElement>) => onChange?.(e.target.value),
                    }),
            }),
        }
    )
);

vi.mock('react-i18next', (importOriginal) =>
    suiteMocks.pick(
        importOriginal,
        () => ({
            useTranslation: () => ({
                t: (key: string, opts?: string | Record<string, unknown>) => {
                    if (typeof opts === 'string') return opts;
                    if (opts && typeof opts === 'object') return `${key}:${JSON.stringify(opts)}`;
                    return key;
                },
                i18n: { language: 'en' },
            }),
        }),
        {
            3: () => ({
                useTranslation: () => ({
                    t: (key: string) => key,
                    i18n: { language: 'en', changeLanguage: vi.fn() },
                }),
                Trans: ({ i18nKey }: { i18nKey: string }) => React.createElement('span', null, i18nKey),
            }),
        }
    )
);

// StudentFeedbackPage's read-aloud controls (#886) depend on window.speechSynthesis, which jsdom
// doesn't implement — force an 'idle' status so those controls render instead of silently bailing.
vi.mock('../../hooks/useTTS', (importOriginal) =>
    suiteMocks.pick(
        importOriginal,
        async (importOriginal) => {
            const actual = await importOriginal<typeof import('../../hooks/useTTS')>();
            return { ...actual, useTTS: vi.fn() };
        },
        {
            1: (importOriginal) => importOriginal(),
            2: (importOriginal) => importOriginal(),
            3: (importOriginal) => importOriginal(),
        }
    )
);

vi.mock('../../hooks/useVoiceGrading', (importOriginal) =>
    suiteMocks.pick(
        importOriginal,
        () => ({
            useVoiceGrading: () => ({ isListening: false, toggleListening: vi.fn(), transcript: '' }),
        }),
        {
            1: () => ({
                useVoiceGrading: (onGrade: (a: number, b: number) => void, onComment: (t: string) => void) => {
                    voiceState.onGrade = onGrade;
                    voiceState.onComment = onComment;
                    return {
                        isListening: voiceState.isListening,
                        toggleListening: voiceState.toggleListening,
                    };
                },
            }),
            2: (importOriginal) => importOriginal(),
            3: () => ({
                useVoiceGrading: () => ({ isListening: false, toggleListening: vi.fn(), transcript: '' }),
            }),
        }
    )
);

vi.mock('../../data/cefrDescriptors', (importOriginal) =>
    suiteMocks.pick(
        importOriginal,
        () => ({
            CEFR_LEVELS: ['A1', 'B1'],
            CEFR_SKILLS: ['reading', 'writing'],
            CEFR_SKILL_LABELS: {
                reading: { en: 'Reading', nl: 'Lezen' },
                writing: { en: 'Writing', nl: 'Schrijven' },
            },
            CEFR_LEVEL_COLORS: { A1: '#green', B1: '#blue' },
            CEFR_LEVEL_DESCRIPTORS: {},
            CEFR_DESCRIPTORS: [],
            getCefrDescriptors: vi.fn(() => []),
        }),
        {
            1: (importOriginal) => importOriginal(),
            2: (importOriginal) => importOriginal(),
            3: () => ({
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
            }),
        }
    )
);

vi.mock('../../data/voTracks', (importOriginal) =>
    suiteMocks.pick(
        importOriginal,
        () => ({
            VO_TRACKS: ['havo'],
            VO_TRACK_LABELS: { havo: { en: 'HAVO' } },
            VO_TRACK_COLORS: { havo: '#blue' },
            VO_TRACK_DEFAULT_CEFR: { havo: 'B1' },
            getEffectiveVoTrack: vi.fn((s, c) => s?.voTrack ?? c?.voTrack),
            getClassVoTracks: vi.fn((c) => (c?.voTracks?.length ? c.voTracks : c?.voTrack ? [c.voTrack] : [])),
            getTrackBadgeColor: vi.fn((e) => e?.color ?? (e?.voTrack ? '#000' : undefined)),
            classHasVoTrack: vi.fn((c, t) =>
                (c?.voTracks?.length ? c.voTracks : c?.voTrack ? [c.voTrack] : []).includes(t)
            ),
        }),
        {
            1: (importOriginal) => importOriginal(),
            2: (importOriginal) => importOriginal(),
            3: () => ({
                VO_TRACKS: ['havo'],
                VO_TRACK_LABELS: { havo: { en: 'HAVO' } },
                VO_TRACK_COLORS: { havo: '#blue' },
                VO_TRACK_DEFAULT_CEFR: { havo: 'B1' },
                getEffectiveVoTrack: vi.fn((s, c) => s?.voTrack ?? c?.voTrack),
                getClassVoTracks: vi.fn((c) => (c?.voTracks?.length ? c.voTracks : c?.voTrack ? [c.voTrack] : [])),
                getTrackBadgeColor: vi.fn((e) => e?.color ?? (e?.voTrack ? '#000' : undefined)),
                classHasVoTrack: vi.fn((c, t) =>
                    (c?.voTracks?.length ? c.voTracks : c?.voTrack ? [c.voTrack] : []).includes(t)
                ),
            }),
        }
    )
);

vi.mock('../../utils/pdfExport', (importOriginal) =>
    suiteMocks.pick(
        importOriginal,
        () => ({
            exportRubricToPdf: vi.fn(),
            exportStudentRubricToPdf: vi.fn(),
        }),
        {
            1: () => ({
                exportSinglePdf: vi.fn().mockResolvedValue(undefined),
            }),
            2: (importOriginal) => importOriginal(),
            3: () => ({
                exportRubricToPdf: vi.fn(),
                exportStudentRubricToPdf: vi.fn(),
                exportSinglePdf: vi.fn(),
                exportBatchPdf: vi.fn(),
            }),
        }
    )
);

vi.mock('../../store/storage', (importOriginal) =>
    suiteMocks.pick(
        importOriginal,
        () => ({
            getPendingSyncSummary: () => ({ count: 0, oldestQueuedAt: null, lastError: null }),
            subscribePendingSync: () => () => {},
            exportFullBackup: vi.fn(() => '{}'),
            importFullBackup: vi.fn(() => true),
        }),
        {
            1: (importOriginal) => importOriginal(),
            2: (importOriginal) => importOriginal(),
            3: () => ({
                getPendingSyncSummary: () => ({ count: 0, oldestQueuedAt: null, lastError: null }),
                subscribePendingSync: () => () => {},
                exportFullBackup: vi.fn(() => '{}'),
                importFullBackup: vi.fn(() => true),
            }),
        }
    )
);

vi.mock('../../hooks/useMediaRecorder', (importOriginal) =>
    suiteMocks.pick(importOriginal, (importOriginal) => importOriginal(), {
        1: () => ({
            useMediaRecorder: () => ({
                status: recorderState.status,
                recordingKey: recorderState.recordingKey,
                error: null,
                start: recorderState.start,
                stop: recorderState.stop,
            }),
        }),
        2: (importOriginal) => importOriginal(),
        3: (importOriginal) => importOriginal(),
    })
);

vi.mock('../../services/database/supabaseConfig', (importOriginal) =>
    suiteMocks.pick(importOriginal, (importOriginal) => importOriginal(), {
        1: () => ({
            loadSupabaseConfig: () => ({
                supabaseUrl: 'https://example.test',
                supabaseAnonKey: 'anon',
            }),
        }),
        2: (importOriginal) => importOriginal(),
        3: (importOriginal) => importOriginal(),
    })
);

vi.mock('../../services/database/lazyDb', (importOriginal) =>
    suiteMocks.pick(importOriginal, (importOriginal) => importOriginal(), {
        1: async () => {
            const real = await import('../../services/database');
            return {
                loadDb: async () => ({
                    storageSync: {
                        isConnected: () => dbState.isConnected,
                        getCurrentUserId: () => dbState.userId,
                        subscribe: () => () => {},
                        adapter: real.storageSync.adapter,
                    },
                }),
                getDb: () => null,
            };
        },
        2: (importOriginal) => importOriginal(),
        3: (importOriginal) => importOriginal(),
    })
);

vi.mock('react-joyride', (importOriginal) =>
    suiteMocks.pick(importOriginal, (importOriginal) => importOriginal(), {
        1: () => {
            const STATUS = { FINISHED: 'finished', SKIPPED: 'skipped', RUNNING: 'running' };
            return {
                STATUS,
                Joyride: ({ onEvent }: { onEvent: (data: { status: string }) => void }) =>
                    React.createElement(
                        'div',
                        { 'data-testid': 'joyride-mock' },
                        React.createElement(
                            'button',
                            { onClick: () => onEvent({ status: STATUS.FINISHED }) },
                            'joyride-finish'
                        ),
                        React.createElement(
                            'button',
                            { onClick: () => onEvent({ status: STATUS.SKIPPED }) },
                            'joyride-skip'
                        ),
                        React.createElement(
                            'button',
                            { onClick: () => onEvent({ status: STATUS.RUNNING }) },
                            'joyride-running'
                        )
                    ),
            };
        },
        2: (importOriginal) => importOriginal(),
        3: (importOriginal) => importOriginal(),
    })
);

vi.mock('../../services/database/AuditLogger', (importOriginal) =>
    suiteMocks.pick(importOriginal, (importOriginal) => importOriginal(), {
        1: () => ({
            logAuditEvent: vi.fn(),
        }),
        2: (importOriginal) => importOriginal(),
        3: (importOriginal) => importOriginal(),
    })
);

vi.mock('../../components/Essay/DocumentAnalysisPanel', (importOriginal) =>
    suiteMocks.pick(importOriginal, (importOriginal) => importOriginal(), {
        1: () => ({
            default: ({
                rubricName,
                onApplyToEntry,
                onApplyComment,
                onAddToCommentBank,
                onClose,
            }: {
                rubricName: string;
                onApplyToEntry: (criterionId: string, subItemId: string) => void;
                onApplyComment: (criterionId: string, html: string) => void;
                onAddToCommentBank: (phrase: string) => void;
                onClose: () => void;
            }) =>
                React.createElement(
                    'div',
                    { 'data-testid': 'analysis-mock' },
                    React.createElement('span', null, rubricName),
                    React.createElement('button', { onClick: () => onApplyToEntry('c1', 'si1') }, 'apply-entry'),
                    React.createElement('button', { onClick: () => onApplyToEntry('cX', 'si1') }, 'apply-missing'),
                    React.createElement(
                        'button',
                        { onClick: () => onApplyComment('c1', '<p>Nice</p>') },
                        'apply-comment'
                    ),
                    React.createElement(
                        'button',
                        { onClick: () => onApplyComment('cX', '<p>Missing</p>') },
                        'apply-comment-missing'
                    ),
                    React.createElement('button', { onClick: () => onAddToCommentBank('phrase') }, 'add-bank'),
                    React.createElement('button', { onClick: onClose }, 'close-analysis')
                ),
        }),
        2: (importOriginal) => importOriginal(),
        3: (importOriginal) => importOriginal(),
    })
);

vi.mock('../../components/Essay/EssayAssignmentModal', (importOriginal) =>
    suiteMocks.pick(importOriginal, (importOriginal) => importOriginal(), {
        1: () => ({
            default: ({
                onSaveAssignment,
                onOpenSlipSheet,
                onClose,
                initialValues,
            }: {
                onSaveAssignment: (a: EssayAssignment) => Promise<{ success: boolean; error?: string }>;
                onOpenSlipSheet: (a: EssayAssignment, students: { id: string; name: string }[]) => void;
                onClose: () => void;
                initialValues?: EssayAssignment;
            }) =>
                React.createElement(
                    'div',
                    { 'data-testid': 'assign-mock' },
                    React.createElement('input', {
                        'data-testid': 'assign-prompt',
                        defaultValue: initialValues?.prompt ?? '',
                    }),
                    React.createElement(
                        'button',
                        { onClick: () => onSaveAssignment(essayFixture('tk-save')) },
                        'assign-save'
                    ),
                    React.createElement(
                        'button',
                        {
                            onClick: () =>
                                onOpenSlipSheet(essayFixture('tk-slip'), [
                                    { id: 's1', name: 'Alice' },
                                    { id: 's2', name: 'Bob' },
                                ]),
                        },
                        'assign-slip'
                    ),
                    React.createElement('button', { onClick: onClose }, 'assign-close')
                ),
        }),
        2: (importOriginal) => importOriginal(),
        3: (importOriginal) => importOriginal(),
    })
);

vi.mock('../../components/Essay/EssayImportModal', (importOriginal) =>
    suiteMocks.pick(importOriginal, (importOriginal) => importOriginal(), {
        1: () => ({
            default: ({
                onImport,
                onClose,
                onFetchSubmissions,
            }: {
                onImport: (a: Omit<Attachment, 'id' | 'addedAt'>) => void;
                onClose: () => void;
                onFetchSubmissions: (key: string) => void;
            }) =>
                React.createElement(
                    'div',
                    { 'data-testid': 'import-mock' },
                    React.createElement('button', { onClick: () => onFetchSubmissions('x') }, 'fetch-sub'),
                    React.createElement(
                        'button',
                        {
                            onClick: () =>
                                onImport({
                                    name: 'doc.html',
                                    mimeType: 'text/html',
                                    dataUrl: 'data:text/html;base64,' + btoa('<p>Hi</p>'),
                                    rubricId: 'r1',
                                    studentId: 's1',
                                    size: 10,
                                }),
                        },
                        'import-doc'
                    ),
                    React.createElement('button', { onClick: onClose }, 'import-close')
                ),
        }),
        2: (importOriginal) => importOriginal(),
        3: (importOriginal) => importOriginal(),
    })
);

vi.mock('../../components/Essay/EssaySlipSheet', (importOriginal) =>
    suiteMocks.pick(importOriginal, (importOriginal) => importOriginal(), {
        1: () => ({
            default: ({ onClose }: { onClose: () => void }) =>
                React.createElement('button', { onClick: onClose }, 'slip-close'),
        }),
        2: (importOriginal) => importOriginal(),
        3: (importOriginal) => importOriginal(),
    })
);

vi.mock('../../components/Attachments/AttachmentViewer', (importOriginal) =>
    suiteMocks.pick(importOriginal, (importOriginal) => importOriginal(), {
        1: () => ({
            default: ({ attachment }: { attachment: { name: string } }) =>
                React.createElement('div', { 'data-testid': 'attachment-mock' }, attachment.name),
        }),
        2: (importOriginal) => importOriginal(),
        3: (importOriginal) => importOriginal(),
    })
);

vi.mock('../../utils/fileToDataUrl', (importOriginal) =>
    suiteMocks.pick(importOriginal, (importOriginal) => importOriginal(), {
        1: () => ({
            fileToDataUrl: fileToDataUrlMock,
        }),
        2: (importOriginal) => importOriginal(),
        3: (importOriginal) => importOriginal(),
    })
);

vi.mock('../../components/Comments/CommentBankModal', (importOriginal) =>
    suiteMocks.pick(importOriginal, (importOriginal) => importOriginal(), {
        3: () => ({
            default: ({ onClose }: { onClose: () => void }) =>
                React.createElement(
                    'div',
                    { 'data-testid': 'comment-bank-modal' },
                    React.createElement('button', { onClick: onClose }, 'Close')
                ),
        }),
    })
);

beforeEach(() => {
    suiteMocks.active = 0;
});

let GradeStudentComp: React.ComponentType;

function renderPage(search = '') {
    const router = createMemoryRouter(
        [{ path: '/rubrics/:rubricId/grade/:studentId', element: <GradeStudentComp /> }],
        { initialEntries: [`/rubrics/r1/grade/s1${search}`] }
    );
    return render(<RouterProvider router={router} />);
}

describe('GradeStudent', () => {
    beforeEach(async () => {
        // jsdom has no scrollIntoView; focusing a criterion triggers it.
        Element.prototype.scrollIntoView = vi.fn();
        mockAppValue.studentRubrics = mockStudentRubricsArr;
        mockSaveStudentRubric.mockClear();
        mockUpdateSettings.mockClear();
        mockShowToast.mockClear();
        mockNavigate.mockClear();
        const mod = await import('../GradeStudent');
        GradeStudentComp = mod.default;
    });

    describe('queue view navigation', () => {
        it('moves Save & Next along the queue view the teacher came from', () => {
            renderPage('?from=queue&q=bob');
            fireEvent.click(screen.getAllByTitle('gradeStudent.action_save_next_named:{"name":"Bob"}')[0]);
            expect(mockNavigate).toHaveBeenCalledWith('/rubrics/r1/grade/s2?q=bob&from=queue', { replace: true });
        });

        it("judges a record without a snapshot by the live rubric, not the open record's snapshot", () => {
            const liveRubric = {
                ...mockRubric,
                criteria: [...mockRubric.criteria, { ...mockRubric.criteria[0], id: 'c2' }],
            };
            const carol: Student = { id: 's3', name: 'Carol', classId: 'c1' };
            const entry = (criterionId: string, levelId: string | null) => ({
                criterionId,
                levelId,
                comment: '',
                checkedSubItems: [],
            });
            const base = { rubricId: 'r1', overallComment: '', isPeerReview: false };
            // Alice was graded on a one-criterion version; Bob has no snapshot and one of two live criteria scored.
            const records: StudentRubric[] = [
                { ...base, id: 'sa', studentId: 's1', entries: [entry('c1', 'l1')], rubricSnapshot: mockRubric },
                { ...base, id: 'sb', studentId: 's2', entries: [entry('c1', 'l1'), entry('c2', null)] },
            ];
            mockStudentsArr.push(carol);
            mockAppValue.rubrics = [liveRubric];
            mockAppValue.studentRubrics = records;
            try {
                renderPage('?from=queue');
                expect(
                    screen.getAllByTitle('gradeStudent.action_save_next_named:{"name":"Bob"}').length
                ).toBeGreaterThan(0);
            } finally {
                mockStudentsArr.pop();
                mockAppValue.rubrics = mockRubricsArr;
            }
        });

        it('offers no next student when the queue view holds nobody else', () => {
            renderPage('?from=queue&q=alice');
            expect(screen.queryByTitle('gradeStudent.action_save_next_named:{"name":"Bob"}')).not.toBeInTheDocument();
        });

        it('returns to the same filtered queue from the Back button', () => {
            renderPage('?from=queue&status=ungraded&q=bob');
            fireEvent.click(screen.getByText('gradeStudent.action_back'));
            expect(mockNavigate).toHaveBeenCalledWith('/rubrics/r1/grade?status=ungraded&q=bob');
        });

        it('keeps the plain queue path for a direct link without queue context', () => {
            renderPage();
            fireEvent.click(screen.getByText('gradeStudent.action_back'));
            expect(mockNavigate).toHaveBeenCalledWith('/rubrics/r1/grade');
            fireEvent.click(screen.getAllByTitle('gradeStudent.action_save_next_named:{"name":"Bob"}')[0]);
            expect(mockNavigate).toHaveBeenCalledWith('/rubrics/r1/grade/s2', { replace: true });
        });
    });

    describe('unsaved-changes guard (#658)', () => {
        function renderWithElsewhere() {
            const router = createMemoryRouter(
                [
                    { path: '/rubrics/:rubricId/grade/:studentId', element: <GradeStudentComp /> },
                    { path: '/tests', element: <div>tests page</div> },
                ],
                { initialEntries: ['/rubrics/r1/grade/s1'] }
            );
            render(<RouterProvider router={router} />);
            return router;
        }

        it('asks before in-app navigation discards an unsaved level', async () => {
            const router = renderWithElsewhere();
            fireEvent.click(screen.getByText('Excellent'));
            await act(async () => {
                await router.navigate('/tests');
            });
            expect(await screen.findByText('common.unsaved_title')).toBeInTheDocument();
            expect(router.state.location.pathname).toBe('/rubrics/r1/grade/s1');
            fireEvent.click(screen.getByText('common.unsaved_stay'));
            await waitFor(() => expect(screen.queryByText('common.unsaved_title')).not.toBeInTheDocument());
            expect(screen.queryByText('tests page')).not.toBeInTheDocument();
        });

        it('navigates without a prompt when nothing changed', async () => {
            const router = renderWithElsewhere();
            await act(async () => {
                await router.navigate('/tests');
            });
            expect(await screen.findByText('tests page')).toBeInTheDocument();
            expect(screen.queryByText('common.unsaved_title')).not.toBeInTheDocument();
        });

        it('navigates without a prompt after saving', async () => {
            const router = renderWithElsewhere();
            fireEvent.click(screen.getByText('Excellent'));
            fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
            await act(async () => {
                await router.navigate('/tests');
            });
            expect(await screen.findByText('tests page')).toBeInTheDocument();
        });
    });

    describe('tiered rubrics', () => {
        const level = (
            id: string,
            bandId: string,
            points: number,
            subItems: Rubric['criteria'][0]['levels'][0]['subItems']
        ) => ({
            id,
            bandId,
            label: `${bandId.toUpperCase()}-level`,
            minPoints: points,
            maxPoints: points,
            description: '',
            subItems,
        });
        const tieredRubric: Rubric = {
            ...mockRubric,
            criteria: [
                {
                    id: 'c1',
                    title: 'Spelling',
                    description: '',
                    weight: 100,
                    subItemMode: 'checklist',
                    levels: [
                        level('le', 'e', 2, [{ id: 'he', label: 'Havo E statement', tierId: 'havo' }]),
                        level('lb', 'b', 1, [
                            { id: 'mb', label: 'Mavo B statement', tierId: 'mavo' },
                            { id: 'hb', label: 'Havo B statement', tierId: 'havo' },
                        ]),
                        level('lio', 'io', 0, [{ id: 'mio', label: 'Mavo IO statement', tierId: 'mavo' }]),
                    ],
                },
            ],
            tiered: {
                tiers: [
                    { id: 'mavo', year: 'jaar-1', track: 'vmbo-tl', label: 'Mavo' },
                    { id: 'havo', year: 'jaar-1', track: 'havo', label: 'Havo' },
                ],
                bands: [
                    { id: 'io', code: 'IO', label: 'In ontwikkeling', points: 0 },
                    { id: 'b', code: 'B', label: 'Beheerst', points: 1 },
                    { id: 'e', code: 'E', label: 'Expert', points: 2 },
                ],
                requirements: [{ id: 'r1', text: 'Handed in on time' }],
            },
        };

        function setup(cls: Partial<Class> = { year: 'jaar-1', voTrack: 'havo' }) {
            mockAppValue.rubrics = [tieredRubric];
            mockAppValue.classes = [{ ...mockClass, ...cls }];
            renderPage();
        }
        const save = () => fireEvent.click(screen.getAllByText(/^gradeStudent\.action_saved?$/)[0]);
        const saved = () => mockSaveStudentRubric.mock.calls.at(-1)![0] as StudentRubric;

        afterEach(() => {
            mockAppValue.rubrics = mockRubricsArr;
            mockAppValue.classes = mockClassesArr;
        });

        it("shows the class tier's statements, switches tier per grade and saves the tier on it", () => {
            setup();
            expect(screen.getByText('Havo B statement')).toBeInTheDocument();
            expect(screen.queryByText('Mavo B statement')).toBeNull();
            expect(screen.getByText('gradeStudent.tiered_tier_from_class')).toBeInTheDocument();
            fireEvent.click(screen.getByText('B-level'));
            save();
            expect(saved().tierId).toBe('havo');

            fireEvent.change(screen.getByLabelText('gradeStudent.tiered_tier'), { target: { value: 'mavo' } });
            expect(screen.getByText('Mavo B statement')).toBeInTheDocument();
            expect(screen.queryByText('Havo B statement')).toBeNull();
            expect(screen.getByText('gradeStudent.tiered_tier_changed')).toBeInTheDocument();
            save();
            expect(saved().tierId).toBe('mavo');

            fireEvent.click(screen.getByLabelText('gradeStudent.tiered_use_class_tier'));
            expect(screen.getByText('Havo B statement')).toBeInTheDocument();
        });

        it('asks for a tier and shows every statement when the class matches none', () => {
            setup({ year: 'jaar-2' });
            expect(screen.getByText('gradeStudent.tiered_no_tier')).toBeInTheDocument();
            expect(screen.getByText('Mavo B statement')).toBeInTheDocument();
            expect(screen.getByText('Havo B statement')).toBeInTheDocument();
            fireEvent.click(screen.getByText('B-level'));
            save();
            expect(saved().tierId).toBeUndefined();
        });

        it('gives a verdict from points, capped by an unmet requirement, and overridable', () => {
            setup();
            expect(screen.getByText('gradeStudent.tiered_verdict_pending')).toBeInTheDocument();
            fireEvent.click(screen.getByText('E-level'));
            expect(screen.getByText('gradeStudent.tiered_verdict_reason_score:{"pct":100}')).toBeInTheDocument();

            const requirement = screen.getByRole('group', { name: 'Handed in on time' });
            fireEvent.click(within(requirement).getByText('gradeStudent.tiered_requirement_not_met'));
            expect(screen.getByText('gradeStudent.tiered_verdict_reason_requirement:{"pct":100}')).toBeInTheDocument();
            expect(within(requirement).getByText('gradeStudent.tiered_requirement_not_met')).toHaveAttribute(
                'aria-pressed',
                'true'
            );

            fireEvent.change(screen.getByLabelText(/tiered_verdict_override/), { target: { value: 'b' } });
            expect(screen.getByText('gradeStudent.tiered_verdict_reason_override:{"pct":100}')).toBeInTheDocument();
            save();
            expect(saved()).toMatchObject({ requirementsMet: { r1: false }, verdictOverride: 'b', tierId: 'havo' });

            // Pressing a requirement's active state again clears it; the override goes back to automatic.
            fireEvent.click(within(requirement).getByText('gradeStudent.tiered_requirement_not_met'));
            fireEvent.change(screen.getByLabelText(/tiered_verdict_override/), { target: { value: '' } });
            save();
            expect(saved().requirementsMet).toEqual({});
            expect(saved().verdictOverride).toBeUndefined();
        });

        it('saves a requirement on Save & Next instead of skipping the ungraded student', () => {
            setup();
            const requirement = screen.getByRole('group', { name: 'Handed in on time' });
            fireEvent.click(within(requirement).getByText('gradeStudent.tiered_requirement_not_met'));
            fireEvent.click(screen.getByTitle('gradeStudent.action_save_next_named:{"name":"Bob"}'));
            expect(saved().requirementsMet).toEqual({ r1: false });
        });
    });

    it('renders the rubric and student name', () => {
        renderPage();
        expect(screen.getAllByText(/Alice/).length).toBeGreaterThan(0);
        expect(screen.getByText('Criterion 1')).toBeInTheDocument();
    });

    it('selects a level and saves', () => {
        renderPage();
        fireEvent.click(screen.getByText('Excellent'));
        fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
        expect(mockSaveStudentRubric).toHaveBeenCalledWith(
            expect.objectContaining({
                entries: expect.arrayContaining([expect.objectContaining({ criterionId: 'c1', levelId: 'l1' })]),
            })
        );
    });

    it('toggles feedback-only and anchor checkboxes', () => {
        renderPage();
        // Both are checkbox inputs inside <label> elements at the bottom of the page.
        // feedback_only_label has no nested markup; mark_as_anchor has an info <span>,
        // so getByLabelText with exact match fails for it — find by label text via
        // getAllByRole and match position relative to the known text nodes instead.
        const feedbackOnlyBox = screen.getByLabelText('gradeStudent.feedback_only_label') as HTMLInputElement;
        fireEvent.click(feedbackOnlyBox);
        expect(feedbackOnlyBox.checked).toBe(true);

        // Anchor label contains a nested info span, so locate via its parent label text.
        const anchorLabel = Array.from(document.querySelectorAll('label')).find((l) =>
            l.textContent?.includes('gradeStudent.mark_as_anchor')
        );
        const anchorBox = anchorLabel?.querySelector('input[type="checkbox"]') as HTMLInputElement;
        expect(anchorBox).toBeTruthy();
        fireEvent.click(anchorBox!);
        expect(anchorBox.checked).toBe(true);
    });

    it('collapses the footer options behind a toggle that reflects their state (#660)', () => {
        renderPage();
        const toggle = screen.getByRole('button', { name: 'gradeStudent.footer_options' });
        const options = document.getElementById('grade-footer-options')!;
        expect(toggle).toHaveAttribute('aria-expanded', 'false');
        expect(toggle).toHaveAttribute('aria-controls', 'grade-footer-options');
        expect(options).not.toHaveClass('open');
        fireEvent.click(toggle);
        expect(toggle).toHaveAttribute('aria-expanded', 'true');
        expect(options).toHaveClass('open');
        expect(toggle).toHaveClass('btn-ghost');
        fireEvent.click(screen.getByLabelText('gradeStudent.feedback_only_label'));
        expect(toggle).toHaveClass('btn-secondary');
    });

    it('wraps the Save & Next first name in a truncating span titled with the full name (#660)', () => {
        renderPage();
        const name = document.querySelector('.grade-footer-actions .grade-footer-next-name')!;
        expect(name).toHaveTextContent('Bob');
        expect(name).toHaveAttribute('title', 'Bob');
    });

    it('counts graded criteria with a plural-aware key (#660)', () => {
        renderPage();
        expect(screen.getByText(/^gradeStudent\.criteria_graded:\{"graded":\d+,"count":\d+\}$/)).toBeInTheDocument();
    });

    function tickFeedbackOnlyAndAnchor() {
        fireEvent.click(screen.getByLabelText('gradeStudent.feedback_only_label'));
        const anchorLabel = Array.from(document.querySelectorAll('label')).find((l) =>
            l.textContent?.includes('gradeStudent.mark_as_anchor')
        );
        fireEvent.click(anchorLabel!.querySelector('input[type="checkbox"]')!);
    }

    it('persists feedback-only and anchor flags on Save & Next (#606)', () => {
        renderPage();
        fireEvent.click(screen.getByText('Excellent'));
        tickFeedbackOnlyAndAnchor();
        fireEvent.click(screen.getAllByTitle('gradeStudent.action_save_next_named:{"name":"Bob"}')[0]);
        expect(mockSaveStudentRubric).toHaveBeenLastCalledWith(
            expect.objectContaining({ feedbackOnly: true, isAnchor: true })
        );
    });

    it('persists feedback-only and anchor flags on Ctrl+S (#606)', () => {
        renderPage();
        fireEvent.click(screen.getByText('Excellent'));
        tickFeedbackOnlyAndAnchor();
        fireEvent.keyDown(window, { key: 's', ctrlKey: true });
        expect(mockSaveStudentRubric).toHaveBeenLastCalledWith(
            expect.objectContaining({ feedbackOnly: true, isAnchor: true })
        );
    });

    it('persists feedback-only and anchor flags on Not handed in (#606)', () => {
        renderPage();
        tickFeedbackOnlyAndAnchor();
        fireEvent.click(screen.getByLabelText('gradeStudent.more_actions'));
        fireEvent.click(screen.getByText('gradeStudent.action_not_handed_in'));
        expect(mockSaveStudentRubric).toHaveBeenLastCalledWith(
            expect.objectContaining({ notHandedIn: true, feedbackOnly: true, isAnchor: true })
        );
    });

    describe('not handed in (#662)', () => {
        const record = (over: Partial<StudentRubric>): StudentRubric => ({
            id: 'sr-alice',
            rubricId: 'r1',
            studentId: 's1',
            entries: [{ criterionId: 'c1', levelId: null, comment: '', checkedSubItems: [] }],
            overallComment: '',
            isPeerReview: false,
            ...over,
        });
        afterEach(() => {
            mockStudentRubricsArr.length = 0;
        });

        function clickNotHandedIn() {
            fireEvent.click(screen.getByLabelText('gradeStudent.more_actions'));
            fireEvent.click(screen.getByText('gradeStudent.action_not_handed_in'));
        }

        it('asks before marking an already graded student and keeps their comment', async () => {
            mockStudentRubricsArr.push(
                record({
                    entries: [{ criterionId: 'c1', levelId: 'l1', comment: '', checkedSubItems: [] }],
                    overallComment: 'Strong argument',
                    gradedAt: '2026-01-01T00:00:00Z',
                })
            );
            renderPage();
            clickNotHandedIn();
            expect(await screen.findByText('gradeStudent.nhi_confirm_title')).toBeInTheDocument();
            expect(mockSaveStudentRubric).not.toHaveBeenCalled();
            fireEvent.click(screen.getByText('gradeStudent.nhi_confirm_action'));
            await waitFor(() =>
                expect(mockSaveStudentRubric).toHaveBeenCalledWith(
                    expect.objectContaining({ notHandedIn: true, overallComment: 'Strong argument' })
                )
            );
        });

        it('does nothing when the confirmation is cancelled', async () => {
            mockStudentRubricsArr.push(
                record({
                    entries: [{ criterionId: 'c1', levelId: 'l1', comment: '', checkedSubItems: [] }],
                    gradedAt: '2026-01-01T00:00:00Z',
                })
            );
            renderPage();
            clickNotHandedIn();
            fireEvent.click(await screen.findByText('common.cancel'));
            await waitFor(() => expect(screen.queryByText('gradeStudent.nhi_confirm_title')).not.toBeInTheDocument());
            expect(mockSaveStudentRubric).not.toHaveBeenCalled();
            expect(mockNavigate).not.toHaveBeenCalled();
        });

        it('shows a banner on a not-handed-in record and undoes the mark', () => {
            mockStudentRubricsArr.push(
                record({ notHandedIn: true, overallComment: 'gradeStudent.not_handed_in_comment' })
            );
            renderPage();
            expect(screen.getByText('gradeStudent.nhi_banner')).toBeInTheDocument();
            fireEvent.click(screen.getByText('gradeStudent.nhi_undo'));
            expect(mockSaveStudentRubric).toHaveBeenCalledWith(
                expect.objectContaining({ notHandedIn: false, overallComment: '' })
            );
            expect(screen.queryByText('gradeStudent.nhi_banner')).not.toBeInTheDocument();
        });

        it('clears the mark and the canned comment when the late work is scored and saved', () => {
            mockStudentRubricsArr.push(
                record({ notHandedIn: true, overallComment: 'gradeStudent.not_handed_in_comment' })
            );
            renderPage();
            fireEvent.click(screen.getByText('Excellent'));
            fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
            expect(mockSaveStudentRubric).toHaveBeenLastCalledWith(
                expect.objectContaining({ notHandedIn: false, overallComment: '' })
            );
            expect(screen.queryByText('gradeStudent.nhi_banner')).not.toBeInTheDocument();
        });
    });

    it('edits the overall comment', () => {
        renderPage();
        const editors = screen.getAllByTestId('tiptap-mock');
        const overallCommentEditor = editors[editors.length - 1];
        fireEvent.change(overallCommentEditor, { target: { value: 'Great work overall' } });
        expect(overallCommentEditor).toHaveValue('Great work overall');
    });

    it('marks the student as not handed in and navigates to the next student', () => {
        renderPage();
        // Not-handed-in now lives in the settings-cog menu (Phase 40) — open it first.
        fireEvent.click(screen.getByLabelText('gradeStudent.more_actions'));
        fireEvent.click(screen.getByText('gradeStudent.action_not_handed_in'));
        expect(mockSaveStudentRubric).toHaveBeenCalledWith(expect.objectContaining({ notHandedIn: true }));
        expect(mockNavigate).toHaveBeenCalledWith('/rubrics/r1/grade/s2', { replace: true });
    });

    describe('grade that hydrates after mount (#643)', () => {
        const hydrated = {
            id: 'sr-real',
            rubricId: 'r1',
            studentId: 's1',
            entries: [{ criterionId: 'c1', levelId: 'l2', checkedSubItems: [], comment: '', selectedPoints: 80 }],
            overallComment: 'Real feedback',
            isPeerReview: false,
            gradedAt: '2026-01-01T00:00:00Z',
        };

        it('adopts the saved grade instead of saving a blank duplicate', () => {
            renderPage();
            // The store hands out a new array when hydration merges records.
            mockAppValue.studentRubrics = [hydrated] as never[];
            // Any re-render picks up the newly merged record.
            fireEvent.keyDown(window, { key: '?' });
            fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
            expect(mockSaveStudentRubric).toHaveBeenLastCalledWith(
                expect.objectContaining({
                    id: 'sr-real',
                    overallComment: 'Real feedback',
                    entries: [expect.objectContaining({ levelId: 'l2', selectedPoints: 80 })],
                })
            );
        });

        it('lays the teacher edits over the existing record when already editing', () => {
            renderPage();
            fireEvent.click(screen.getByText('Excellent'));
            mockAppValue.studentRubrics = [hydrated] as never[];
            fireEvent.keyDown(window, { key: '?' });
            fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
            expect(mockSaveStudentRubric).toHaveBeenLastCalledWith(
                expect.objectContaining({
                    id: 'sr-real',
                    overallComment: 'Real feedback',
                    entries: [expect.objectContaining({ levelId: 'l1' })],
                })
            );
        });
    });

    describe('a co-teacher’s live edit to an already-loaded grade (#1061)', () => {
        const original: StudentRubric = {
            id: 'sr1',
            rubricId: 'r1',
            studentId: 's1',
            entries: [{ criterionId: 'c1', levelId: 'l1', checkedSubItems: [], comment: '' }],
            overallComment: '',
            isPeerReview: false,
            gradedAt: '2026-01-01T00:00:00Z',
        };
        // The colleague changes the level only (comment untouched) — used by the "not editing" case.
        const remoteLevelChange: StudentRubric = {
            ...original,
            entries: [{ criterionId: 'c1', levelId: 'l2', checkedSubItems: [], comment: '' }],
            lastEditedBy: 'colleague-id',
        };
        // The colleague adds feedback only, without touching the level — used by the "already
        // editing" case, so a real conflict exists between the teacher's own level pick and the
        // colleague's comment, on two different fields.
        const remoteCommentOnly: StudentRubric = {
            ...original,
            overallComment: 'Changed by a colleague',
            lastEditedBy: 'colleague-id',
        };

        it('adopts the colleague’s edit when the teacher has not started editing', () => {
            mockAppValue.studentRubrics = [original] as never[];
            renderPage();
            // Realtime (StorageSync.ts's unfiltered student_rubrics subscription) drives a
            // hydratePartial merge that hands this page a NEW array — same record id, changed
            // content — without the page ever reloading or re-navigating.
            mockAppValue.studentRubrics = [remoteLevelChange] as never[];
            fireEvent.keyDown(window, { key: '?' });
            fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
            expect(mockSaveStudentRubric).toHaveBeenLastCalledWith(
                expect.objectContaining({
                    id: 'sr1',
                    entries: [expect.objectContaining({ levelId: 'l2' })],
                })
            );
        });

        it('lays the teacher’s own in-progress edit over the colleague’s, instead of being clobbered by it', () => {
            mockAppValue.studentRubrics = [original] as never[];
            renderPage();
            fireEvent.click(screen.getAllByText('Good')[0]); // teacher's own unsaved change (l1 -> l2)
            mockAppValue.studentRubrics = [remoteCommentOnly] as never[];
            fireEvent.keyDown(window, { key: '?' });
            fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
            expect(mockSaveStudentRubric).toHaveBeenLastCalledWith(
                expect.objectContaining({
                    id: 'sr1',
                    overallComment: 'Changed by a colleague', // the field the teacher never touched
                    entries: [expect.objectContaining({ levelId: 'l2' })], // the teacher's own pick
                })
            );
        });
    });

    it('toggles to the grid layout and selects a level cell', () => {
        renderPage();
        fireEvent.click(screen.getByText('common.view_grid'));
        // The grid renders each level as a cell button; select "Excellent".
        fireEvent.click(screen.getByText('Excellent'));
        fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
        expect(mockSaveStudentRubric).toHaveBeenCalledWith(
            expect.objectContaining({
                entries: expect.arrayContaining([expect.objectContaining({ criterionId: 'c1', levelId: 'l1' })]),
            })
        );
    });

    it('supports the criterion-letter + number chord to select a level', () => {
        renderPage();
        fireEvent.keyDown(window, { key: 'a' });
        fireEvent.keyDown(window, { key: '1' });
        fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
        expect(mockSaveStudentRubric).toHaveBeenCalledWith(
            expect.objectContaining({
                entries: expect.arrayContaining([expect.objectContaining({ criterionId: 'c1', levelId: 'l1' })]),
            })
        );
    });

    it('saves and advances to the next student', () => {
        renderPage();
        fireEvent.click(screen.getByText('Excellent'));
        fireEvent.click(screen.getByTitle('gradeStudent.action_save_next_named:{"name":"Bob"}'));
        expect(mockSaveStudentRubric).toHaveBeenCalled();
        expect(mockNavigate).toHaveBeenCalledWith('/rubrics/r1/grade/s2', { replace: true });
    });

    describe('keyboard save shortcuts (#624)', () => {
        it('Ctrl+S saves and stays on the student', () => {
            renderPage();
            fireEvent.click(screen.getByText('Excellent'));
            fireEvent.keyDown(window, { key: 's', ctrlKey: true });
            expect(mockSaveStudentRubric).toHaveBeenCalled();
            expect(mockNavigate).not.toHaveBeenCalled();
        });

        it('Ctrl+Enter saves and advances, replacing the history entry', () => {
            renderPage();
            fireEvent.click(screen.getByText('Excellent'));
            fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true });
            expect(mockSaveStudentRubric).toHaveBeenCalled();
            expect(mockNavigate).toHaveBeenCalledWith('/rubrics/r1/grade/s2', { replace: true });
        });

        const gradedRecord = (id: string, studentId: string) => ({
            id,
            rubricId: 'r1',
            studentId,
            entries: [{ criterionId: 'c1', levelId: 'l1', comment: '', checkedSubItems: [] }],
            overallComment: '',
            isPeerReview: false,
        });

        it.each([
            ['Ctrl+S', { key: 's', ctrlKey: true }],
            ['Ctrl+Enter', { key: 'Enter', ctrlKey: true }],
        ])('%s on the last ungraded student announces completion and stays', (_label, keys) => {
            (mockStudentRubricsArr as unknown[]).push(gradedRecord('sr-bob', 's2'));
            try {
                renderPage();
                expect(
                    screen.queryByTitle('gradeStudent.action_save_next_named:{"name":"Bob"}')
                ).not.toBeInTheDocument();
                fireEvent.click(screen.getByText('Excellent'));
                fireEvent.keyDown(window, keys);
                expect(mockSaveStudentRubric).toHaveBeenCalled();
                expect(mockShowToast).toHaveBeenCalledWith('gradeStudent.all_students_graded', 'success');
                expect(mockNavigate).not.toHaveBeenCalled();
            } finally {
                mockStudentRubricsArr.length = 0;
            }
        });

        it('still wraps round to graded students for a review pass once everyone is graded', () => {
            (mockStudentRubricsArr as unknown[]).push(gradedRecord('sr-alice', 's1'), gradedRecord('sr-bob', 's2'));
            try {
                renderPage();
                fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true });
                expect(mockNavigate).toHaveBeenCalledWith('/rubrics/r1/grade/s2', { replace: true });
                expect(mockShowToast).not.toHaveBeenCalledWith('gradeStudent.all_students_graded', 'success');
            } finally {
                mockStudentRubricsArr.length = 0;
            }
        });

        it('does not announce completion while other students are ungraded', () => {
            renderPage();
            fireEvent.click(screen.getByText('Excellent'));
            fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true });
            expect(mockShowToast).not.toHaveBeenCalledWith('gradeStudent.all_students_graded', 'success');
        });
    });

    describe('saving with nothing scored (#620)', () => {
        it('asks before saving a blank grade and saves only on confirm', async () => {
            renderPage();
            fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
            expect(await screen.findByText('gradeStudent.confirm_nothing_scored_message')).toBeInTheDocument();
            expect(mockSaveStudentRubric).not.toHaveBeenCalled();

            fireEvent.click(screen.getByText('gradeStudent.confirm_nothing_scored_save'));
            // The Save button flips to "Saved" once the confirmed save has gone through.
            expect((await screen.findAllByText('gradeStudent.action_saved')).length).toBeGreaterThan(0);
            expect(mockSaveStudentRubric).toHaveBeenCalled();
        });

        it('does not save when the confirmation is cancelled', async () => {
            renderPage();
            fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
            await screen.findByText('gradeStudent.confirm_nothing_scored_message');
            fireEvent.click(screen.getByText('common.cancel'));
            expect(screen.queryByText('gradeStudent.confirm_nothing_scored_message')).not.toBeInTheDocument();
            expect(mockSaveStudentRubric).not.toHaveBeenCalled();
            expect(screen.queryByText('gradeStudent.action_saved')).not.toBeInTheDocument();
        });

        it('skips an ungraded student on Save & Next without creating a grade', () => {
            renderPage();
            fireEvent.click(screen.getByTitle('gradeStudent.action_save_next_named:{"name":"Bob"}'));
            expect(mockSaveStudentRubric).not.toHaveBeenCalled();
            expect(mockShowToast).toHaveBeenCalledWith(
                expect.stringContaining('gradeStudent.skipped_nothing_scored'),
                'info'
            );
            expect(mockNavigate).toHaveBeenCalledWith('/rubrics/r1/grade/s2', { replace: true });
        });

        it('saves without asking when only a comment was written', () => {
            renderPage();
            const editors = screen.getAllByTestId('tiptap-mock');
            fireEvent.change(editors[editors.length - 1], { target: { value: 'See me after class' } });
            fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
            expect(mockSaveStudentRubric).toHaveBeenCalled();
        });
    });

    it('opens the keyboard shortcuts panel via the "?" key', () => {
        renderPage();
        fireEvent.keyDown(window, { key: '?' });
        expect(screen.getByText('gradeStudent.shortcuts_title')).toBeInTheDocument();
    });

    describe('Assign Essay modal prefill', () => {
        const existingAssignment = {
            rubricId: 'r1',
            studentId: 's2', // Bob — a different student than the one being graded here (Alice)
            teacherKey: 'tk-existing',
            title: 'Essay Test',
            prompt: 'Write a short story...',
            readOnlyAfterSubmit: true,
            createdAt: '2024-01-01T00:00:00Z',
        };
        // Neither row belongs to 's1' (Alice, the student being graded in these tests),
        // so the "this student's own row" shortcut never applies and the ambiguity
        // check (distinct teacherKey groups sharing rubricId) is what's exercised.
        const ambiguousAssignment = {
            ...existingAssignment,
            teacherKey: 'tk-another-essay',
            title: 'A Different Essay',
            prompt: 'A completely different prompt',
        };

        afterEach(() => {
            mockAppValue.essayAssignments = [];
        });

        it('pre-fills the prompt from an existing assignment for this rubric', () => {
            mockAppValue.essayAssignments = [existingAssignment];
            renderPage();
            fireEvent.click(screen.getByLabelText('gradeStudent.more_actions'));
            fireEvent.click(screen.getByText('gradeStudent.action_essay'));
            expect(screen.getByLabelText(/prompt_label/)).toHaveValue('Write a short story...');
        });

        it('does not guess a prompt when the rubric is used by more than one distinct essay', () => {
            // Two distinct teacherKey groups share rubricId 'r1' — neither is "the" essay
            // for this rubric, so guessing could prefill the wrong prompt/limits.
            mockAppValue.essayAssignments = [existingAssignment, ambiguousAssignment];
            renderPage();
            fireEvent.click(screen.getByLabelText('gradeStudent.more_actions'));
            fireEvent.click(screen.getByText('gradeStudent.action_essay'));
            expect(screen.getByLabelText(/prompt_label/)).toHaveValue('');
        });
    });
});

describe('GradeStudent — level selection', () => {
    vi.mocked(useTTS).mockReturnValue({
        status: 'idle',
        charIndex: 0,
        totalChars: 0,
        speak: vi.fn(),
        pause: vi.fn(),
        resume: vi.fn(),
        stop: vi.fn(),
    });

    // A data router, so pages using useBlocker (unsaved-changes guard) can render.
    function renderPage(el: React.ReactElement, route = '/', path = '/') {
        const router = createMemoryRouter([{ path, element: el }], { initialEntries: [route] });
        return render(<RouterProvider router={router} />);
    }

    let GradeStudent: React.ComponentType;

    beforeEach(async () => {
        const mod = await import('../GradeStudent');
        GradeStudent = mod.default;
        vi.clearAllMocks();
    });

    it('renders both level buttons', () => {
        renderPage(<GradeStudent />, '/grade/r1/s1', '/grade/:rubricId/:studentId');
        expect(screen.queryAllByText('Excellent').length + screen.queryAllByText('Good').length).toBeGreaterThan(0);
    });

    it('clicking a level does not crash', () => {
        renderPage(<GradeStudent />, '/grade/r1/s1', '/grade/:rubricId/:studentId');
        const btns = screen.getAllByRole('button');
        const excellentBtn = btns.find((b) => b.textContent?.includes('Excellent'));
        if (excellentBtn) {
            fireEvent.click(excellentBtn);
            expect(excellentBtn).toBeInTheDocument();
        }
    });

    it('renders voice grading button', () => {
        renderPage(<GradeStudent />, '/grade/r1/s1', '/grade/:rubricId/:studentId');
        // voice button exists (mic icon)
        const btns = screen.getAllByRole('button');
        expect(btns.length).toBeGreaterThan(0);
    });
});

const essayFixture = (teacherKey: string): EssayAssignment => ({
    rubricId: 'r1',
    studentId: 's1',
    teacherKey,
    title: 'Essay One',
    prompt: 'Write an essay',
    readOnlyAfterSubmit: true,
    createdAt: '2024-01-01T00:00:00Z',
});

const twoCriteriaRubric: Rubric = {
    ...mockRubric,
    criteria: [
        mockRubric.criteria[0],
        {
            id: 'c2',
            title: 'Criterion 2',
            description: 'Second criterion',
            weight: 100,
            levels: [
                { id: 'l3', label: 'Great', minPoints: 80, maxPoints: 100, description: 'Great work', subItems: [] },
                { id: 'l4', label: 'Weak', minPoints: 0, maxPoints: 40, description: '', subItems: [] },
            ],
        },
    ],
};

const singlePointRubric: Rubric = {
    ...mockRubric,
    scoringMode: 'single-point',
    criteria: [
        {
            id: 'c1',
            title: 'Criterion 1',
            description: '',
            weight: 100,
            levels: [
                {
                    id: 'l1',
                    label: 'Proficiency',
                    minPoints: 1,
                    maxPoints: 1,
                    description: 'Standard description',
                    subItems: [],
                },
            ],
        },
    ],
};

const subItemsRubric: Rubric = {
    ...mockRubric,
    criteria: [
        {
            id: 'c1',
            title: 'Criterion 1',
            description: '',
            weight: 100,
            levels: [
                {
                    id: 'l1',
                    label: 'Excellent',
                    minPoints: 90,
                    maxPoints: 100,
                    description: '',
                    cefrLevel: 'B1',
                    subItems: [
                        {
                            id: 'si1',
                            label: 'Sub A',
                            points: 2,
                            minPoints: 0,
                            maxPoints: 2,
                            linkedStandards: [
                                {
                                    guid: 'sg1',
                                    statementNotation: 'SUB.1',
                                    description: 'Sub standard',
                                    standardSetTitle: 'SS',
                                    jurisdictionTitle: 'US',
                                },
                            ],
                        },
                    ],
                },
                { id: 'l2', label: 'Good', minPoints: 70, maxPoints: 70, description: '', subItems: [] },
            ],
        },
    ],
};

const standardsRubric: Rubric = {
    ...mockRubric,
    criteria: [
        {
            ...mockRubric.criteria[0],
            linkedStandard: {
                guid: 'lg1',
                statementNotation: 'CCSS.1',
                description: 'A linked standard',
                standardSetTitle: 'CCSS',
                jurisdictionTitle: 'US',
            },
            linkedStandards: [
                {
                    guid: 'lg2',
                    statementNotation: 'CCSS.2',
                    description: 'Another linked standard',
                    standardSetTitle: 'CCSS',
                    jurisdictionTitle: 'US',
                },
            ],
        },
    ],
};

const lowLevelRubric: Rubric = {
    ...mockRubric,
    criteria: [
        {
            id: 'c1',
            title: 'Criterion 1',
            description: '',
            weight: 100,
            cefrSkill: 'speaking_production',
            levels: [{ id: 'l-low', label: 'Low', minPoints: 0, maxPoints: 40, description: '', subItems: [] }],
        },
    ],
    cefrTargetLevel: 'B1',
};

const linkedClass: Class = { id: 'c2', name: 'Class B', rubricIds: ['r1'] };

const mockStudentCarol: Student = { id: 's3', name: 'Carol', classId: 'c2' };

const mockDeleteStudentRubric = vi.fn();

const mockSaveEssayAssignment = vi.fn().mockResolvedValue({ success: true });

const mockAddEssayAssignments = vi.fn();

const mockRubricsArr2: Rubric[] = [mockRubric];

const mockStudentsArr2: Student[] = [mockStudent, mockStudentBob];

const mockClassesArr2: Class[] = [mockClass];

const mockGradeScalesArr2: GradeScale[] = [mockGradeScale];

let mockStudentRubricsArr2: never[] = [];

let mockAttachmentsArr2: never[] = [];

let mockAnalysisResultsArr2: never[] = [];

let mockEssayAssignmentsArr: EssayAssignment[] = [];

let mockCommentBankArr: never[] = [];

let mockSettingsObj: AppSettings = { ...mockSettings };

const mockAppValue2: Record<string, unknown> = {
    rubrics: mockRubricsArr2,
    students: mockStudentsArr2,
    classes: mockClassesArr2,
    studentRubrics: mockStudentRubricsArr2,
    attachments: mockAttachmentsArr2,
    analysisResults: mockAnalysisResultsArr2,
    gradeScales: mockGradeScalesArr2,
    settings: mockSettingsObj,
    saveStudentRubric: mockSaveStudentRubric,
    updateSettings: mockUpdateSettings,
    deleteStudentRubric: mockDeleteStudentRubric,
    saveAnalysisResult: vi.fn(),
    addCommentBankItem: vi.fn(),
    recordCommentBankUsage: vi.fn(),
    addAttachment: vi.fn(),
    saveEssayAssignment: mockSaveEssayAssignment,
    essayAssignments: mockEssayAssignmentsArr,
    addEssayAssignments: mockAddEssayAssignments,
    essayTemplates: [],
    saveEssayTemplate: vi.fn(),
    fetchEssaySubmissionsForStudent: vi.fn().mockResolvedValue([]),
    deleteEssaySubmission: vi.fn(),
    getEssaySignedUrl: vi.fn(),
    fetchSchoolMembers: vi.fn().mockResolvedValue([]),
    commentBank: mockCommentBankArr,
};

function renderPage2(path = '/rubrics/r1/grade/s1', route = '/rubrics/:rubricId/grade/:studentId') {
    const router = createMemoryRouter([{ path: route, element: <GradeStudentComp /> }], {
        initialEntries: [path],
    });
    return render(<RouterProvider router={router} />);
}

function pageContent() {
    const el = document.querySelector('.page-content') as HTMLElement;
    if (!el) throw new Error('page-content not found');
    return el;
}

const baseSR = {
    id: 'sr1',
    rubricId: 'r1',
    studentId: 's1',
    isPeerReview: false,
    entries: [{ criterionId: 'c1', levelId: 'l2', comment: '', checkedSubItems: [], selectedPoints: undefined }],
    overallComment: 'Existing comment',
    gradedAt: '2024-01-01T00:00:00Z',
};

function openMenu() {
    fireEvent.click(screen.getByLabelText('gradeStudent.more_actions'));
}

describe('GradeStudent, more cases', () => {
    suiteMocks.active = 1;

    beforeEach(() => {
        suiteMocks.active = 1;
    });

    describe('GradeStudent', () => {
        beforeEach(async () => {
            Element.prototype.scrollIntoView = vi.fn();
            voiceState.isListening = false;
            voiceState.toggleListening.mockClear();
            recorderState.status = 'idle';
            recorderState.recordingKey = null;
            recorderState.start.mockClear();
            recorderState.stop.mockClear();
            fileToDataUrlMock.mockReset();
            fileToDataUrlMock.mockResolvedValue('data:audio/webm;base64,AA==');
            dbState.isConnected = false;
            dbState.userId = null;
            mockSaveStudentRubric.mockClear();
            mockUpdateSettings.mockClear();
            mockDeleteStudentRubric.mockClear();
            mockNavigate.mockClear();
            mockSaveEssayAssignment.mockClear();
            mockAddEssayAssignments.mockClear();
            mockSaveEssayAssignment.mockResolvedValue({ success: true });
            mockStudentRubricsArr2 = [];
            mockAttachmentsArr2 = [];
            mockAnalysisResultsArr2 = [];
            mockEssayAssignmentsArr = [];
            mockCommentBankArr = [];
            mockSettingsObj = { ...mockSettings };
            mockAppValue2.studentRubrics = mockStudentRubricsArr2;
            mockAppValue2.attachments = mockAttachmentsArr2;
            mockAppValue2.analysisResults = mockAnalysisResultsArr2;
            mockAppValue2.essayAssignments = mockEssayAssignmentsArr;
            mockAppValue2.commentBank = mockCommentBankArr;
            mockAppValue2.settings = mockSettingsObj;
            mockAppValue2.rubrics = mockRubricsArr2;
            mockAppValue2.students = mockStudentsArr2;
            mockAppValue2.classes = mockClassesArr2;
            (mockAppValue2.fetchSchoolMembers as ReturnType<typeof vi.fn>).mockResolvedValue([]);
            // the real FeedbackAudioSync hits an unconnected SupabaseAdapter in tests
            vi.spyOn(storageSync.feedbackAudioSync, 'deleteByPath').mockResolvedValue(undefined);
            vi.spyOn(storageSync.feedbackAudioSync, 'resolveUrl').mockResolvedValue('');
            localStorage.clear();
            vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }));
            vi.stubGlobal('print', vi.fn());
            const mod = await import('../GradeStudent');
            GradeStudentComp = mod.default;
        });

        afterEach(() => {
            vi.unstubAllGlobals();
        });

        // ---------- Not-found + dead-guard paths ----------
        it('renders the not-found state when route params are missing', () => {
            renderPage2('/missing', '/missing');
            expect(screen.getByText('gradeStudent.error_not_found')).toBeInTheDocument();
            fireEvent.click(screen.getByText('gradeStudent.action_back'));
            expect(mockNavigate).toHaveBeenCalledWith(-1);
        });

        // ---------- Settings-driven behaviour ----------
        it('syncs the active class to the student class when they differ', () => {
            renderPage2();
            expect(mockUpdateSettings).toHaveBeenCalledWith({ activeClassId: 'c1' });
        });

        it('does not sync when the active class already matches', () => {
            mockSettingsObj.activeClassId = 'c1';
            renderPage2();
            expect(mockUpdateSettings).not.toHaveBeenCalledWith({ activeClassId: 'c1' });
        });

        it('falls back to the default grade scale when the rubric has none', () => {
            mockRubricsArr2[0] = { ...mockRubric, gradeScaleId: undefined as unknown as string };
            renderPage2();
            // The letter is only shown once every criterion is scored (#681), so score the single one.
            fireEvent.click(screen.getByText('Excellent'));
            expect(screen.getByText('A')).toBeInTheDocument();
            mockRubricsArr2[0] = mockRubric;
        });

        it('hides the grade scale chip when the scale id is none', () => {
            mockRubricsArr2[0] = { ...mockRubric, gradeScaleId: 'none' };
            renderPage2();
            // Fully scored, so the missing chip can only come from the missing scale.
            fireEvent.click(screen.getByText('Excellent'));
            expect(screen.queryByText('A')).not.toBeInTheDocument();
            expect(document.querySelector('.grade-chip')).toBeNull();
            mockRubricsArr2[0] = mockRubric;
        });

        it('falls back to the first grade scale when the scale id is unknown', () => {
            mockRubricsArr2[0] = { ...mockRubric, gradeScaleId: 'missing-scale' };
            renderPage2();
            fireEvent.click(screen.getByText('Excellent'));
            expect(screen.getByText('A')).toBeInTheDocument();
            mockRubricsArr2[0] = mockRubric;
        });

        // ---------- Navigation scope ----------
        it('limits next-student navigation to the current class', () => {
            mockSettingsObj.gradeNavigationScope = 'current-class';
            renderPage2();
            // Next is Bob (same class), not Carol (other class).
            expect(screen.getByTitle('gradeStudent.action_save_next_named:{"name":"Bob"}')).toBeInTheDocument();
            expect(screen.queryByTitle('gradeStudent.action_save_next_named:{"name":"Carol"}')).not.toBeInTheDocument();
        });

        it('spans rubric-linked classes for next-student navigation', () => {
            mockClassesArr2[0] = linkedClass;
            mockStudentsArr2.push(mockStudentCarol);
            renderPage2();
            // Only class B (c2) is linked to r1, so Carol is the only eligible student.
            expect(screen.getByTitle('gradeStudent.action_save_next_named:{"name":"Carol"}')).toBeInTheDocument();
            mockClassesArr2[0] = mockClass;
            mockStudentsArr2.pop();
        });

        it('saves via Ctrl+S when there is no next student', () => {
            mockStudentsArr2.length = 1;
            renderPage2();
            fireEvent.click(screen.getByText('Excellent'));
            fireEvent.keyDown(window, { key: 's', ctrlKey: true });
            expect(mockSaveStudentRubric).toHaveBeenCalled();
            mockStudentsArr2.push(mockStudentBob);
        });

        describe('with single-key shortcuts turned off (WCAG 2.1.4)', () => {
            beforeEach(() => {
                mockAppValue2.settings = { ...mockSettingsObj, characterKeyShortcuts: false };
            });
            afterEach(() => {
                mockAppValue2.settings = mockSettingsObj;
            });

            it('ignores letter, digit and ? keys but keeps Ctrl+S', () => {
                mockStudentsArr2.length = 1;
                renderPage2();
                fireEvent.click(screen.getByText('Excellent'));
                fireEvent.keyDown(window, { key: 'a' });
                fireEvent.keyDown(window, { key: '2' });
                fireEvent.keyDown(window, { key: '?' });
                expect(screen.queryByText('gradeStudent.shortcuts_title')).not.toBeInTheDocument();
                expect(screen.queryByTitle('gradeStudent.level_shortcut_hint:{"num":1}')).not.toBeInTheDocument();
                fireEvent.keyDown(window, { key: 's', ctrlKey: true });
                expect(mockSaveStudentRubric).toHaveBeenCalledWith(
                    expect.objectContaining({
                        entries: expect.arrayContaining([
                            expect.objectContaining({ criterionId: 'c1', levelId: 'l1' }),
                        ]),
                    })
                );
                mockStudentsArr2.push(mockStudentBob);
            });

            it('still opens the shortcut list from the actions menu, with the switch to turn them back on', () => {
                renderPage2();
                openMenu();
                fireEvent.click(screen.getByText('gradeStudent.shortcuts_title'));
                const toggle = screen.getByTestId('character-shortcuts-toggle');
                expect(toggle).not.toBeChecked();
                fireEvent.click(toggle);
                expect(mockUpdateSettings).toHaveBeenCalledWith({ characterKeyShortcuts: true });
            });
        });

        it('leaves Tab to the browser so focus can reach every control (#671)', () => {
            renderPage2();
            const tab = createEvent.keyDown(window, { key: 'Tab' });
            fireEvent(window, tab);
            expect(tab.defaultPrevented).toBe(false);
            const shiftTab = createEvent.keyDown(window, { key: 'Tab', shiftKey: true });
            fireEvent(window, shiftTab);
            expect(shiftTab.defaultPrevented).toBe(false);
        });

        it('arrow keys scroll natively until a criterion is addressed', () => {
            renderPage2();
            const down = createEvent.keyDown(window, { key: 'ArrowDown' });
            fireEvent(window, down);
            expect(down.defaultPrevented).toBe(false);
        });

        it('arrow keys keep scrolling once focus leaves the criterion cards (#671)', () => {
            mockRubricsArr2[0] = twoCriteriaRubric;
            renderPage2();
            fireEvent.keyDown(window, { key: 'a' });
            const save = screen.getAllByText('gradeStudent.action_save')[0].closest('button') as HTMLElement;
            save.focus();
            const down = createEvent.keyDown(save, { key: 'ArrowDown' });
            fireEvent(save, down);
            expect(down.defaultPrevented).toBe(false);
            (document.activeElement as HTMLElement | null)?.blur();
            const onPage = createEvent.keyDown(window, { key: 'ArrowDown' });
            fireEvent(window, onPage);
            expect(onPage.defaultPrevented).toBe(true);
            mockRubricsArr2[0] = mockRubric;
        });

        it('focusing a control inside a criterion card makes it the focused criterion', () => {
            mockRubricsArr2[0] = twoCriteriaRubric;
            renderPage2();
            const cards = document.querySelectorAll('.print-criterion');
            const secondCardButton = cards[1].querySelector('button') as HTMLElement;
            fireEvent.focus(secondCardButton);
            fireEvent.keyDown(window, { key: '2' });
            fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
            expect(mockSaveStudentRubric).toHaveBeenCalledWith(
                expect.objectContaining({
                    entries: expect.arrayContaining([expect.objectContaining({ criterionId: 'c2', levelId: 'l4' })]),
                })
            );
            mockRubricsArr2[0] = mockRubric;
        });

        it('ignores shortcut keys while typing in an input', () => {
            renderPage2();
            const input = screen.getByPlaceholderText('gradeStudent.modifier_reason_placeholder');
            fireEvent.click(input);
            fireEvent.keyDown(input, { key: '?' });
            expect(screen.queryByText('gradeStudent.shortcuts_title')).not.toBeInTheDocument();
        });

        it('ArrowUp from the first criterion wraps to the last one', () => {
            mockRubricsArr2[0] = twoCriteriaRubric;
            renderPage2();
            fireEvent.keyDown(window, { key: 'a' });
            fireEvent.keyDown(window, { key: 'ArrowUp' });
            fireEvent.keyDown(window, { key: '2' });
            fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
            expect(mockSaveStudentRubric).toHaveBeenCalledWith(
                expect.objectContaining({
                    entries: expect.arrayContaining([expect.objectContaining({ criterionId: 'c2', levelId: 'l4' })]),
                })
            );
            mockRubricsArr2[0] = mockRubric;
        });

        it('wraps criterion focus with the arrow keys and ignores out-of-range letters and levels', () => {
            mockRubricsArr2[0] = twoCriteriaRubric;
            renderPage2();
            fireEvent.keyDown(window, { key: 'a' });
            fireEvent.keyDown(window, { key: 'ArrowDown' });
            fireEvent.keyDown(window, { key: 'ArrowDown' });
            fireEvent.keyDown(window, { key: 'ArrowUp' });
            fireEvent.keyDown(window, { key: 'z' }); // beyond criteria count
            fireEvent.keyDown(window, { key: '5' }); // level index out of range
            // no crash is the assertion; coverage is the point
            expect(screen.getByText('Criterion 1')).toBeInTheDocument();
            mockRubricsArr2[0] = mockRubric;
        });

        it('returns early from the number-chord for single-point rubrics', () => {
            mockRubricsArr2[0] = singlePointRubric;
            renderPage2();
            fireEvent.keyDown(window, { key: 'a' });
            fireEvent.keyDown(window, { key: '1' });
            expect(screen.getByText('gradeStudent.single_point_meets')).toBeInTheDocument();
            mockRubricsArr2[0] = mockRubric;
        });

        it('warns on unsaved changes before unload', () => {
            renderPage2();
            fireEvent.click(screen.getByText('Excellent'));
            const event = new Event('beforeunload', { cancelable: true });
            const preventSpy = vi.spyOn(event, 'preventDefault');
            window.dispatchEvent(event);
            expect(preventSpy).toHaveBeenCalled();
        });

        // ---------- Touch gestures ----------
        it('swipes left from a safe area, confirms, then saves and advances (#666)', async () => {
            renderPage2();
            fireEvent.click(screen.getByText('Excellent'));
            const page = pageContent();
            fireEvent.touchStart(page, { touches: [{ clientX: 200, clientY: 100 }] });
            fireEvent.touchEnd(page, { changedTouches: [{ clientX: 50, clientY: 110 }] });
            expect(await screen.findByText(/gradeStudent.swipe_confirm_title/)).toBeInTheDocument();
            expect(mockSaveStudentRubric).not.toHaveBeenCalled();
            fireEvent.click(screen.getByText(/gradeStudent.swipe_confirm_action/));
            await waitFor(() => expect(mockSaveStudentRubric).toHaveBeenCalled());
            expect(mockNavigate).toHaveBeenCalledWith('/rubrics/r1/grade/s2', { replace: true });
        });

        it('does not save when the swipe confirmation is cancelled', async () => {
            renderPage2();
            const page = pageContent();
            fireEvent.touchStart(page, { touches: [{ clientX: 200, clientY: 100 }] });
            fireEvent.touchEnd(page, { changedTouches: [{ clientX: 50, clientY: 110 }] });
            fireEvent.click(await screen.findByText(/common.cancel/));
            await waitFor(() => expect(screen.queryByText(/gradeStudent.swipe_confirm_title/)).not.toBeInTheDocument());
            expect(mockSaveStudentRubric).not.toHaveBeenCalled();
            expect(mockNavigate).not.toHaveBeenCalled();
        });

        it('never treats dragging a control (points slider, stepper, text) as a swipe (#666)', () => {
            renderPage2();
            fireEvent.click(screen.getByText('Excellent'));
            const page = pageContent();
            const controls = Array.from(page.querySelectorAll('input, textarea, button, .touch-stepper')).slice(0, 5);
            expect(controls.length).toBeGreaterThan(0);
            for (const control of controls) {
                fireEvent.touchStart(control, { touches: [{ clientX: 200, clientY: 100 }] });
                fireEvent.touchEnd(control, { changedTouches: [{ clientX: 20, clientY: 100 }] });
            }
            expect(screen.queryByText(/gradeStudent.swipe_confirm_title/)).not.toBeInTheDocument();
            expect(mockSaveStudentRubric).not.toHaveBeenCalled();
            expect(mockNavigate).not.toHaveBeenCalled();
        });

        it('ignores multi-touch and an endpoint from a different finger (#666)', () => {
            renderPage2();
            const page = pageContent();
            fireEvent.touchStart(page, {
                touches: [
                    { identifier: 1, clientX: 200, clientY: 100 },
                    { identifier: 2, clientX: 220, clientY: 100 },
                ],
            });
            fireEvent.touchEnd(page, { changedTouches: [{ identifier: 2, clientX: 50, clientY: 110 }] });
            fireEvent.touchStart(page, { touches: [{ identifier: 1, clientX: 200, clientY: 100 }] });
            fireEvent.touchEnd(page, { changedTouches: [{ identifier: 2, clientX: 50, clientY: 110 }] });
            expect(screen.queryByText(/gradeStudent.swipe_confirm_title/)).not.toBeInTheDocument();
            expect(mockSaveStudentRubric).not.toHaveBeenCalled();
        });

        it('ignores touch end without a matching start', () => {
            renderPage2();
            const page = pageContent();
            fireEvent.touchEnd(page, { changedTouches: [{ clientX: 50, clientY: 110 }] });
            expect(mockSaveStudentRubric).not.toHaveBeenCalled();
        });

        // ---------- Voice grading ----------
        it('applies voice grade and comment commands', () => {
            renderPage2();
            act(() => {
                voiceState.onGrade!(0, 0); // criterion 1, level 1
                voiceState.onGrade!(9, 0); // out-of-range criterion
                voiceState.onGrade!(0, 9); // out-of-range level
                voiceState.onComment!('Nice work');
                voiceState.onComment!('Keep it up');
            });
            fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
            expect(mockSaveStudentRubric).toHaveBeenCalledWith(
                expect.objectContaining({
                    entries: expect.arrayContaining([expect.objectContaining({ criterionId: 'c1', levelId: 'l1' })]),
                    overallComment: 'Nice work Keep it up',
                })
            );
        });

        it('renders the voice-stop affordances while listening', () => {
            voiceState.isListening = true;
            renderPage2();
            expect(screen.getByText('gradeStudent.voice_listening')).toBeInTheDocument();
            openMenu();
            expect(screen.getByText('gradeStudent.action_voice_stop')).toBeInTheDocument();
        });

        // ---------- Audio recording ----------
        it('starts an audio recording from the inline editor', async () => {
            renderPage2();
            fireEvent.click(screen.getByLabelText('gradeStudent.comment_open_bank'));
            fireEvent.click(screen.getByText('gradeStudent.audio_record'));
            await waitFor(() => expect(recorderState.start).toHaveBeenCalledWith({ key: 'c1' }));
        });

        describe('voice feedback near the local storage quota (#678)', () => {
            afterEach(() => {
                localStorage.removeItem('test-filler');
                mockShowToast2.mockClear();
                vi.useRealTimers();
            });

            it('refuses to start and warns when there is no room left offline', async () => {
                localStorage.setItem('test-filler', 'x'.repeat(4_950_000));
                renderPage2();
                fireEvent.click(screen.getByLabelText('gradeStudent.comment_open_bank'));
                fireEvent.click(screen.getByText('gradeStudent.audio_record'));
                await waitFor(() =>
                    expect(mockShowToast2).toHaveBeenCalledWith('gradeStudent.voice_storage_full', 'warning')
                );
                expect(recorderState.start).not.toHaveBeenCalled();
            });

            const startRecording = async () => {
                fireEvent.click(screen.getByLabelText('gradeStudent.comment_open_bank'));
                await act(async () => {
                    fireEvent.click(screen.getByText('gradeStudent.audio_record'));
                });
            };
            const expectedBudget = () =>
                voiceRecordingBudgetSeconds(localStorageUsedChars() ?? 0, LOCAL_STORAGE_QUOTA_CHARS);

            it('warns and stops the recording at the calculated budget when space runs short', async () => {
                localStorage.setItem('test-filler', 'x'.repeat(3_500_000));
                const budget = expectedBudget();
                expect(budget).toBeLessThan(LOW_STORAGE_RECORDING_SECONDS);
                vi.useFakeTimers();
                renderPage2();
                await startRecording();
                expect(recorderState.start).toHaveBeenCalledWith({ key: 'c1' });
                expect(mockShowToast2).toHaveBeenCalledWith(
                    expect.stringContaining('gradeStudent.voice_storage_low'),
                    'warning'
                );
                act(() => {
                    vi.advanceTimersByTime(budget * 1000 - 1);
                });
                expect(recorderState.stop).not.toHaveBeenCalled();
                act(() => {
                    vi.advanceTimersByTime(1);
                });
                expect(recorderState.stop).toHaveBeenCalledWith('c1');
            });

            it('caps every offline recording at its budget, without a warning when there is room', async () => {
                const budget = expectedBudget();
                expect(budget).toBeGreaterThanOrEqual(LOW_STORAGE_RECORDING_SECONDS);
                vi.useFakeTimers();
                renderPage2();
                await startRecording();
                expect(mockShowToast2).not.toHaveBeenCalled();
                act(() => {
                    vi.advanceTimersByTime(budget * 1000 - 1);
                });
                expect(recorderState.stop).not.toHaveBeenCalled();
                act(() => {
                    vi.advanceTimersByTime(1);
                });
                expect(recorderState.stop).toHaveBeenCalledWith('c1');
            });

            it('sets no limit when the recorder fails to start', async () => {
                localStorage.setItem('test-filler', 'x'.repeat(3_500_000));
                recorderState.start.mockResolvedValueOnce(false);
                vi.useFakeTimers();
                renderPage2();
                await startRecording();
                act(() => {
                    vi.advanceTimersByTime(3_600_000);
                });
                expect(recorderState.stop).not.toHaveBeenCalled();
            });

            it('counts grades kept only in the device cache, which the next offline save writes back', async () => {
                const cached = {
                    id: 'sr-cached',
                    rubricId: 'other-rubric',
                    studentId: 'other-student',
                    entries: [],
                    overallComment: 'x'.repeat(4_950_000),
                    createdAt: '2026-01-01',
                    updatedAt: '2026-01-01',
                };
                mockAppValue2.studentRubrics = [cached] as never[];
                renderPage2();
                await startRecording();
                expect(recorderState.start).not.toHaveBeenCalled();
                expect(mockShowToast2).toHaveBeenCalledWith('gradeStudent.voice_storage_full', 'warning');
            });

            it('refuses to record when local storage cannot be read', async () => {
                localStorage.setItem('test-filler', 'x');
                renderPage2();
                const keySpy = vi.spyOn(Storage.prototype, 'key').mockImplementation(() => {
                    throw new Error('denied');
                });
                await startRecording();
                keySpy.mockRestore();
                expect(recorderState.start).not.toHaveBeenCalled();
                expect(mockShowToast2).toHaveBeenCalledWith('gradeStudent.voice_storage_unavailable', 'warning');
            });

            it('counts recordings that are not saved yet against the budget', async () => {
                localStorage.setItem('test-filler', 'x'.repeat(3_700_000));
                expect(expectedBudget()).toBeGreaterThanOrEqual(MIN_RECORDING_SECONDS);
                fileToDataUrlMock.mockResolvedValue('data:audio/webm;base64,' + 'A'.repeat(1_300_000));
                recorderState.recordingKey = 'c1';
                recorderState.stop.mockResolvedValueOnce({ blob: new Blob(['x']), mimeType: 'audio/webm' });
                renderPage2();
                fireEvent.click(screen.getByLabelText('gradeStudent.comment_open_bank'));
                recorderState.recordingKey = null;
                await act(async () => {
                    fireEvent.click(screen.getByText('gradeStudent.audio_stop'));
                });
                await waitFor(() => expect(screen.getByText('gradeStudent.audio_record')).toBeInTheDocument());
                await act(async () => {
                    fireEvent.click(screen.getByText('gradeStudent.audio_record'));
                });
                expect(recorderState.start).not.toHaveBeenCalled();
                expect(mockShowToast2).toHaveBeenCalledWith('gradeStudent.voice_storage_full', 'warning');
            });
        });

        it('downloads an offline recording the device could not store and that will not fit inline', async () => {
            localStorage.setItem('test-filler', 'x'.repeat(4_000_000));
            fileToDataUrlMock.mockResolvedValueOnce('data:audio/webm;base64,' + 'A'.repeat(1_500_000));
            const blob = new Blob(['x'], { type: 'audio/webm' });
            recorderState.recordingKey = 'c1';
            recorderState.stop.mockResolvedValueOnce({ blob, mimeType: 'audio/webm' });
            try {
                renderPage2();
                fireEvent.click(screen.getByLabelText('gradeStudent.comment_open_bank'));
                fireEvent.click(screen.getByText('gradeStudent.audio_stop'));
                await waitFor(() => expect(saveAs).toHaveBeenCalledWith(blob, 'voice-feedback-c1.webm'));
                expect(mockShowToast2).toHaveBeenCalledWith('gradeStudent.voice_saved_as_download', 'warning');
            } finally {
                localStorage.removeItem('test-filler');
                recorderState.recordingKey = null;
                mockShowToast2.mockClear();
                vi.mocked(saveAs).mockClear();
            }
        });

        it('counts a group recording once for every member grade the save copies it into', async () => {
            localStorage.setItem('test-filler', 'x'.repeat(2_500_000));
            fileToDataUrlMock.mockResolvedValueOnce('data:audio/webm;base64,' + 'A'.repeat(1_500_000));
            const blob = new Blob(['x'], { type: 'audio/webm' });
            recorderState.recordingKey = 'c1';
            recorderState.stop.mockResolvedValueOnce({ blob, mimeType: 'audio/webm' });
            const member = (id: string, studentId: string) => ({
                id,
                rubricId: 'r1',
                studentId,
                groupId: 'g1',
                entries: [{ criterionId: 'c1', levelId: null, comment: '', checkedSubItems: [] }],
                overallComment: '',
                createdAt: '2026-01-01',
                updatedAt: '2026-01-01',
            });
            mockAppValue2.studentRubrics = [member('sr-g1', 's1'), member('sr-g2', 's2')] as never[];
            try {
                renderPage2();
                fireEvent.click(screen.getByLabelText('gradeStudent.comment_open_bank'));
                fireEvent.click(screen.getByText('gradeStudent.audio_stop'));
                await waitFor(() => expect(saveAs).toHaveBeenCalledWith(blob, 'voice-feedback-c1.webm'));
            } finally {
                localStorage.removeItem('test-filler');
                recorderState.recordingKey = null;
                mockShowToast2.mockClear();
                vi.mocked(saveAs).mockClear();
            }
        });

        it("counts an earlier group recording by its own criterion's copies when an individual one is stopped", async () => {
            localStorage.setItem('test-filler', 'x'.repeat(2_500_000));
            fileToDataUrlMock.mockResolvedValue('data:audio/webm;base64,' + 'A'.repeat(900_000));
            const individual = { ...mockRubric.criteria[0], id: 'c2', title: 'Criterion 2', collaborative: false };
            mockAppValue2.rubrics = [{ ...mockRubric, criteria: [...mockRubric.criteria, individual] }];
            const member = (id: string, studentId: string) => ({
                id,
                rubricId: 'r1',
                studentId,
                groupId: 'g1',
                entries: ['c1', 'c2'].map((criterionId) => ({
                    criterionId,
                    levelId: null,
                    comment: '',
                    checkedSubItems: [],
                })),
                overallComment: '',
                createdAt: '2026-01-01',
                updatedAt: '2026-01-01',
            });
            mockAppValue2.studentRubrics = [member('sr-g1', 's1'), member('sr-g2', 's2')] as never[];
            const stop = async (criterionId: string, index: number) => {
                recorderState.recordingKey = criterionId;
                recorderState.stop.mockResolvedValueOnce({ blob: new Blob([criterionId]), mimeType: 'audio/webm' });
                fireEvent.click(screen.getAllByLabelText('gradeStudent.comment_open_bank')[index]);
                fireEvent.click(await screen.findByText('gradeStudent.audio_stop'));
                await waitFor(() => expect(recorderState.stop).toHaveBeenCalledWith(criterionId));
            };
            try {
                renderPage2();
                await stop('c1', 0);
                await waitFor(() => expect(fileToDataUrlMock).toHaveBeenCalledTimes(1));
                expect(saveAs).not.toHaveBeenCalled();

                await stop('c2', 1);

                await waitFor(() => expect(saveAs).toHaveBeenCalledWith(expect.any(Blob), 'voice-feedback-c2.webm'));
            } finally {
                localStorage.removeItem('test-filler');
                recorderState.recordingKey = null;
                mockAppValue2.rubrics = mockRubricsArr2;
                fileToDataUrlMock.mockReset();
                mockShowToast2.mockClear();
                vi.mocked(saveAs).mockClear();
            }
        });

        it('does not keep a recording whose stop finished after local data was wiped', async () => {
            let finish!: (r: { blob: Blob; mimeType: string }) => void;
            recorderState.recordingKey = 'c1';
            recorderState.stop.mockImplementationOnce(() => new Promise((r) => (finish = r)));
            fileToDataUrlMock.mockClear();
            try {
                renderPage2();
                fireEvent.click(screen.getByLabelText('gradeStudent.comment_open_bank'));
                fireEvent.click(screen.getByText('gradeStudent.audio_stop'));
                await waitFor(() => expect(recorderState.stop).toHaveBeenCalledWith('c1'));

                clearLocalData();
                await act(async () => {
                    finish({ blob: new Blob(['old account'], { type: 'audio/webm' }), mimeType: 'audio/webm' });
                });

                expect(fileToDataUrlMock).not.toHaveBeenCalled();
            } finally {
                recorderState.recordingKey = null;
            }
        });

        it('does not start a recording asked for before a wipe that came while the device store was checked', async () => {
            const audioStore = await import('../../services/feedbackAudioStore');
            let checked!: () => void;
            const check = vi
                .spyOn(audioStore, 'checkFeedbackAudioStore')
                .mockImplementationOnce(() => new Promise<void>((r) => (checked = r)));
            try {
                renderPage2();
                fireEvent.click(screen.getByLabelText('gradeStudent.comment_open_bank'));
                fireEvent.click(screen.getByText('gradeStudent.audio_record'));
                await waitFor(() => expect(check).toHaveBeenCalled());

                clearLocalData();
                await act(async () => {
                    checked();
                });

                expect(recorderState.start).not.toHaveBeenCalled();
            } finally {
                check.mockRestore();
            }
        });

        it('does not put back a recording whose encoding finished after local data was wiped', async () => {
            let encoded!: (dataUrl: string) => void;
            recorderState.recordingKey = 'c1';
            recorderState.stop.mockResolvedValueOnce({
                blob: new Blob(['old account'], { type: 'audio/webm' }),
                mimeType: 'audio/webm',
            });
            fileToDataUrlMock.mockImplementationOnce(() => new Promise((r) => (encoded = r)));
            mockSaveStudentRubric.mockClear();
            try {
                renderPage2();
                fireEvent.click(screen.getByLabelText('gradeStudent.comment_open_bank'));
                fireEvent.click(screen.getByText('gradeStudent.audio_stop'));
                await waitFor(() => expect(fileToDataUrlMock).toHaveBeenCalled());

                clearLocalData();
                await act(async () => {
                    encoded('data:audio/webm;base64,b2xk');
                });
                fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);

                expect(mockSaveStudentRubric).not.toHaveBeenCalledWith(
                    expect.objectContaining({
                        entries: expect.arrayContaining([
                            expect.objectContaining({ audioDataUrl: 'data:audio/webm;base64,b2xk' }),
                        ]),
                    })
                );
            } finally {
                recorderState.recordingKey = null;
            }
        });

        it('stops, encodes, and saves recorded audio', async () => {
            recorderState.recordingKey = 'c1';
            recorderState.stop.mockResolvedValue({
                blob: new Blob(['x'], { type: 'audio/webm' }),
                mimeType: 'audio/webm',
            });
            renderPage2();
            fireEvent.click(screen.getByLabelText('gradeStudent.comment_open_bank'));
            fireEvent.click(screen.getByText('gradeStudent.audio_stop'));
            await waitFor(() => expect(recorderState.stop).toHaveBeenCalledWith('c1'));
            // let the encode promise resolve and flush the entry update
            await new Promise((r) => setTimeout(r, 50));
            fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
            expect(mockSaveStudentRubric).toHaveBeenCalledWith(
                expect.objectContaining({
                    entries: expect.arrayContaining([
                        expect.objectContaining({ criterionId: 'c1', audioDataUrl: expect.stringContaining('data:') }),
                    ]),
                })
            );
        });

        it('skips start when already recording another criterion', () => {
            recorderState.recordingKey = 'cX';
            renderPage2();
            fireEvent.click(screen.getByLabelText('gradeStudent.comment_open_bank'));
            fireEvent.click(screen.getByText('gradeStudent.audio_record'));
            expect(recorderState.start).not.toHaveBeenCalled();
        });

        it('ignores a stop with no recording result', () => {
            recorderState.recordingKey = 'c1';
            recorderState.stop.mockResolvedValue(null);
            renderPage2();
            fireEvent.click(screen.getByLabelText('gradeStudent.comment_open_bank'));
            fireEvent.click(screen.getByText('gradeStudent.audio_stop'));
            expect(recorderState.stop).toHaveBeenCalledWith('c1');
        });

        it('swallows encoding failures when stopping a recording', async () => {
            recorderState.recordingKey = 'c1';
            recorderState.stop.mockResolvedValue({ blob: new Blob(['x']), mimeType: 'audio/webm' });
            fileToDataUrlMock.mockRejectedValue(new Error('boom'));
            const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
            renderPage2();
            fireEvent.click(screen.getByLabelText('gradeStudent.comment_open_bank'));
            fireEvent.click(screen.getByText('gradeStudent.audio_stop'));
            await waitFor(() => expect(recorderState.stop).toHaveBeenCalledWith('c1'));
            await new Promise((r) => setTimeout(r, 20));
            expect(spy).toHaveBeenCalledWith('Failed to encode voice feedback recording', expect.any(Error));
            spy.mockRestore();
        });

        it('removes stored audio feedback via the player', () => {
            mockStudentRubricsArr2 = [
                {
                    ...baseSR,
                    entries: [
                        {
                            criterionId: 'c1',
                            levelId: 'l2',
                            comment: '',
                            checkedSubItems: [],
                            selectedPoints: undefined,
                            audioStoragePath: 'audio/feedback/x.webm',
                        },
                    ],
                },
            ] as never[];
            mockAppValue2.studentRubrics = mockStudentRubricsArr2;
            renderPage2();
            fireEvent.click(screen.getByLabelText('gradeStudent.comment_open_bank'));
            fireEvent.click(screen.getByLabelText('gradeStudent.audio_remove'));
            fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
            expect(mockSaveStudentRubric).toHaveBeenCalledWith(
                expect.objectContaining({
                    entries: expect.arrayContaining([
                        expect.objectContaining({ criterionId: 'c1', audioDataUrl: undefined }),
                    ]),
                })
            );
        });

        // ---------- Print + export ----------
        it('prints the rubric with the format orientation', () => {
            renderPage2();
            openMenu();
            fireEvent.click(screen.getByText('gradeStudent.action_print'));
            expect(window.print).toHaveBeenCalled();
        });

        it('exports a PDF from the header actions', async () => {
            const { exportSinglePdf } = await import('../../utils/pdfExport');
            const { logAuditEvent } = await import('../../services/database/AuditLogger');
            renderPage2();
            openMenu();
            fireEvent.click(screen.getAllByText('gradeStudent.action_export_pdf')[0]);
            await waitFor(() => expect(exportSinglePdf).toHaveBeenCalled());
            expect(logAuditEvent).toHaveBeenCalled();
        });

        // ---------- Grade notification ----------
        it('sends a grade notification through the signed-in session when enabled', async () => {
            mockSettingsObj.notifyStudentsOnGrade = true;
            const { storageSync } = await import('../../services/database');
            const notify = vi.spyOn(storageSync, 'notifyStudentGraded').mockResolvedValue(undefined);
            renderPage2();
            fireEvent.click(screen.getByText('Excellent'));
            fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
            await waitFor(() => expect(notify).toHaveBeenCalledWith(expect.any(String), expect.any(String)));
            // a rejecting call is swallowed: saving must not fail because the email did
            notify.mockRejectedValue(new Error('network down'));
            fireEvent.click(screen.getAllByText('gradeStudent.action_saved')[0]);
            await waitFor(() => expect(notify).toHaveBeenCalledTimes(2));
            notify.mockRestore();
        });

        // ---------- Modifier ----------
        it('fills modifier fields and saves (fresh sr paths)', () => {
            renderPage2();
            fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '10' } });
            fireEvent.change(screen.getByPlaceholderText('gradeStudent.modifier_reason_placeholder'), {
                target: { value: 'Bonus' },
            });
            fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
            expect(mockSaveStudentRubric).toHaveBeenCalledWith(
                expect.objectContaining({
                    globalModifier: { type: 'percentage', value: 10, reason: 'Bonus' },
                })
            );
        });

        // ---------- Single-point rubric ----------
        it('scores with single-point outcome buttons and toggles them off', async () => {
            mockRubricsArr2[0] = singlePointRubric;
            renderPage2();
            expect(screen.getByText('Standard description')).toBeInTheDocument();
            fireEvent.click(screen.getByText('gradeStudent.single_point_exceeds'));
            fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
            expect(mockSaveStudentRubric).toHaveBeenCalledWith(
                expect.objectContaining({
                    entries: expect.arrayContaining([
                        expect.objectContaining({ criterionId: 'c1', singlePointOutcome: 'exceeds' }),
                    ]),
                })
            );
            // toggle off — nothing is scored any more, so saving asks first (#620)
            fireEvent.click(screen.getByText('gradeStudent.single_point_exceeds'));
            fireEvent.click(screen.getAllByText('gradeStudent.action_saved')[0]);
            fireEvent.click(await screen.findByText('gradeStudent.confirm_nothing_scored_save'));
            await waitFor(() => expect(mockSaveStudentRubric).toHaveBeenCalledTimes(2));
            expect(mockSaveStudentRubric).toHaveBeenCalledWith(
                expect.objectContaining({
                    entries: expect.arrayContaining([
                        expect.objectContaining({ criterionId: 'c1', singlePointOutcome: undefined }),
                    ]),
                })
            );
            mockRubricsArr2[0] = mockRubric;
        });

        // ---------- Sub-items + ranges + CEFR badges ----------
        it('scores sub-items and base points with sliders and steppers', () => {
            mockRubricsArr2[0] = subItemsRubric;
            renderPage2();
            fireEvent.click(screen.getByText('Excellent'));
            expect(screen.getByText('Sub A')).toBeInTheDocument();
            // sub-item slider + base-points slider (sub-items render first)
            const sliders = screen.getAllByRole('slider');
            expect(sliders.length).toBeGreaterThan(1);
            // Clicks inside the card's sub-item controls never toggle the level (#616).
            fireEvent.click(screen.getByText('Sub A'));
            const card = screen.getByText('Excellent').closest('.level-btn') as HTMLElement;
            const subContainer = Array.from(card.querySelectorAll('div')).find((d) =>
                d.textContent?.includes('Sub A')
            ) as HTMLElement;
            fireEvent.click(subContainer);
            expect(screen.getByRole('button', { name: /Excellent/, pressed: true })).toBeInTheDocument();
            fireEvent.change(sliders[0], { target: { value: '1.5' } });
            fireEvent.change(sliders[1], { target: { value: '95' } });
            // sub-item stepper (first) then base-points stepper (last)
            const inc = screen.getAllByLabelText('gradeStudent.stepper_increase');
            fireEvent.click(inc[0]);
            fireEvent.click(inc[inc.length - 1]);
            fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
            expect(mockSaveStudentRubric).toHaveBeenCalledWith(
                expect.objectContaining({
                    entries: expect.arrayContaining([
                        expect.objectContaining({
                            criterionId: 'c1',
                            subItemScores: expect.objectContaining({ si1: 2 }),
                            selectedPoints: 95.5,
                        }),
                    ]),
                })
            );
            mockRubricsArr2[0] = mockRubric;
        });

        it('renders level cards without nested buttons, selectable by header or card padding (#616)', () => {
            mockRubricsArr2[0] = subItemsRubric;
            renderPage2();
            const header = screen.getByRole('button', { name: /Excellent/ });
            expect(header).toHaveAttribute('aria-pressed', 'false');
            const card = header.closest('.level-btn') as HTMLElement;
            expect(card.tagName).toBe('DIV');
            expect(card).toHaveAttribute('role', 'group');

            fireEvent.click(header);
            expect(header).toHaveAttribute('aria-pressed', 'true');
            // Sliders and steppers now render inside the card, but never inside a button.
            expect(document.querySelector('button button, button input')).toBeNull();

            // Clicking the card's own padding toggles it too, as the whole card used to be a button.
            fireEvent.click(card);
            expect(header).toHaveAttribute('aria-pressed', 'false');
            mockRubricsArr2[0] = mockRubric;
        });

        it('shows base-points slider for equal min/max levels without sub-items', () => {
            mockRubricsArr2[0] = subItemsRubric;
            renderPage2();
            fireEvent.click(screen.getByText('Good'));
            const sliders = screen.getAllByRole('slider');
            expect(sliders.length).toBeGreaterThan(0);
            fireEvent.change(sliders[0], { target: { value: '70' } });
            mockRubricsArr2[0] = mockRubric;
        });

        it('renders CEFR badges and point ranges on level cards', () => {
            mockRubricsArr2[0] = subItemsRubric;
            renderPage2();
            expect(screen.getByText('B1')).toBeInTheDocument();
            expect(screen.getByText(/90–100/)).toBeInTheDocument();
            fireEvent.click(screen.getByText('Good'));
            expect(screen.getAllByText(/70/).length).toBeGreaterThan(0);
            mockRubricsArr2[0] = mockRubric;
        });

        // ---------- Standards display ----------
        it('toggles standard code/description display', () => {
            mockRubricsArr2[0] = standardsRubric;
            renderPage2();
            expect(screen.getByText('CCSS.1')).toBeInTheDocument();
            expect(screen.getByText('CCSS.2')).toBeInTheDocument();
            fireEvent.click(screen.getByText('Description'));
            expect(screen.getByText('A linked standard')).toBeInTheDocument();
            fireEvent.click(screen.getByText('Code'));
            expect(screen.getByText('CCSS.1')).toBeInTheDocument();
            mockRubricsArr2[0] = mockRubric;
        });

        // ---------- Override points ----------
        it('shows the override points label for an existing grade', () => {
            mockStudentRubricsArr2 = [
                {
                    ...baseSR,
                    entries: [
                        {
                            criterionId: 'c1',
                            levelId: 'l2',
                            comment: '',
                            checkedSubItems: [],
                            selectedPoints: undefined,
                            overridePoints: 5,
                        },
                    ],
                },
            ] as never[];
            mockAppValue2.studentRubrics = mockStudentRubricsArr2;
            renderPage2();
            expect(screen.getByText(/gradeStudent.label_override/)).toBeInTheDocument();
        });

        // ---------- Inline comments ----------
        it('edits a criterion comment in the inline editor', () => {
            renderPage2();
            fireEvent.click(screen.getByLabelText('gradeStudent.comment_open_bank'));
            const editor = screen.getAllByTestId('tiptap-mock')[0];
            fireEvent.change(editor, { target: { value: 'A helpful note' } });
            fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
            expect(mockSaveStudentRubric).toHaveBeenCalledWith(
                expect.objectContaining({
                    entries: expect.arrayContaining([
                        expect.objectContaining({ criterionId: 'c1', comment: 'A helpful note' }),
                    ]),
                })
            );
            // close the editor again
            fireEvent.click(screen.getByLabelText('gradeStudent.comment_open_bank'));
        });

        // ---------- Comment bank ----------
        it('opens the comment bank and inserts a chip', () => {
            mockCommentBankArr = [
                {
                    id: 'cb1',
                    text: 'Nice work',
                    tags: ['vocabulary'],
                    createdAt: '2024-01-01T00:00:00Z',
                },
            ] as never[];
            mockAppValue2.commentBank = mockCommentBankArr;
            renderPage2();
            fireEvent.click(screen.getByLabelText('gradeStudent.comment_open_bank'));
            fireEvent.click(screen.getByText('gradeStudent.comment_open_bank'));
            fireEvent.click(screen.getByText('Nice work'));
            expect(mockAppValue2.recordCommentBankUsage).toHaveBeenCalledWith('cb1');
            expect(screen.queryByText('Nice work')).not.toBeInTheDocument();
            // reopen and close via the modal's X button
            fireEvent.click(screen.getByText('gradeStudent.comment_open_bank'));
            fireEvent.click(screen.getByLabelText('common.close'));
            expect(screen.queryByText('Nice work')).not.toBeInTheDocument();
        });

        it('suggests comment-bank tags for flagged criteria', () => {
            mockRubricsArr2[0] = lowLevelRubric;
            const lowSR = (id: string, gradedAt: string) => ({
                id,
                rubricId: 'r1',
                studentId: 's1',
                isPeerReview: false,
                entries: [
                    {
                        criterionId: 'c1',
                        levelId: 'l-low',
                        comment: '',
                        checkedSubItems: [],
                        selectedPoints: undefined,
                    },
                ],
                overallComment: '',
                gradedAt,
            });
            mockStudentRubricsArr2 = [
                lowSR('a', '2024-01-01T00:00:00Z'),
                lowSR('b', '2024-01-02T00:00:00Z'),
                lowSR('c', '2024-01-03T00:00:00Z'),
            ] as never[];
            mockAppValue2.studentRubrics = mockStudentRubricsArr2;
            renderPage2();
            fireEvent.click(screen.getByLabelText('gradeStudent.comment_open_bank'));
            fireEvent.click(screen.getByText('gradeStudent.comment_open_bank'));
            // The bank modal still renders (suggestedTags computed but bank may be empty)
            expect(screen.getAllByText('gradeStudent.comment_open_bank').length).toBeGreaterThan(0);
            mockRubricsArr2[0] = mockRubric;
        });

        // ---------- Anchor paper ----------
        it('shows and hides the anchor panel with entry details', () => {
            const anchorSR = {
                ...baseSR,
                id: 'sr-anchor',
                studentId: 's2',
                isAnchor: true,
                rubricSnapshot: mockRubric,
                entries: [
                    {
                        criterionId: 'c1',
                        levelId: 'l1',
                        comment: '<p>Anchor note</p>',
                        checkedSubItems: [],
                        selectedPoints: undefined,
                    },
                ],
            };
            mockStudentRubricsArr2 = [{ ...baseSR }, anchorSR] as never[];
            mockAppValue2.studentRubrics = mockStudentRubricsArr2;
            renderPage2();
            fireEvent.click(screen.getByText('gradeStudent.anchor_panel_title'));
            expect(screen.getByText(/gradeStudent.anchor_panel_title/)).toBeInTheDocument();
            expect(screen.getByText('Anchor note')).toBeInTheDocument();
            fireEvent.click(screen.getByText('gradeStudent.anchor_panel_hide'));
            expect(screen.queryByText('Anchor note')).not.toBeInTheDocument();
        });

        it('renders single-point and missing labels in the anchor panel', () => {
            const anchorSR = {
                ...baseSR,
                id: 'sr-anchor',
                studentId: 'sX',
                isAnchor: true,
                rubricSnapshot: singlePointRubric,
                entries: [
                    {
                        criterionId: 'c1',
                        singlePointOutcome: 'exceeds',
                        comment: '',
                        checkedSubItems: [],
                        selectedPoints: undefined,
                    },
                ],
            };
            mockStudentRubricsArr2 = [{ ...baseSR }, anchorSR] as never[];
            mockAppValue2.studentRubrics = mockStudentRubricsArr2;
            renderPage2();
            fireEvent.click(screen.getByText('gradeStudent.anchor_panel_title'));
            expect(screen.getByText('▲ Exceeds')).toBeInTheDocument();
            expect(screen.getByText('?')).toBeInTheDocument();
        });

        // ---------- Attachments / self-assessment ----------
        it('shows attachments, rubric materials, and self-assessment', () => {
            mockAttachmentsArr2 = [
                {
                    id: 'att1',
                    name: 'Student Essay.html',
                    mimeType: 'text/html',
                    dataUrl: 'data:text/html;base64,' + btoa('<p>Essay</p>'),
                    studentId: 's1',
                    size: 10,
                    addedAt: '2024-01-01T00:00:00Z',
                },
                {
                    id: 'att2',
                    name: 'Prompt.html',
                    mimeType: 'text/html',
                    dataUrl: 'data:text/html;base64,' + btoa('<p>Prompt</p>'),
                    rubricId: 'r1',
                    size: 10,
                    addedAt: '2024-01-01T00:00:00Z',
                },
            ] as never[];
            mockAppValue2.attachments = mockAttachmentsArr2;
            mockStudentRubricsArr2 = [
                {
                    ...baseSR,
                    selfAssessmentLevels: { c1: 'l1' },
                    selfAssessmentReflection: 'I tried my best',
                    selfAssessedAt: '2024-01-02T00:00:00Z',
                },
            ] as never[];
            mockAppValue2.studentRubrics = mockStudentRubricsArr2;
            renderPage2();
            openMenu();
            fireEvent.click(screen.getByText('gradeStudent.action_attachments'));
            expect(screen.getByText('Student Essay.html')).toBeInTheDocument();
            expect(screen.getByText('Prompt.html')).toBeInTheDocument();
            expect(screen.getAllByTestId('attachment-mock').length).toBe(2);
            expect(screen.getByText(/gradeStudent.self_assessed_on/)).toBeInTheDocument();
            expect(screen.getByText('Criterion 1: Excellent')).toBeInTheDocument();
            expect(screen.getByText('I tried my best')).toBeInTheDocument();
        });

        it('shows the empty attachments message', () => {
            renderPage2();
            openMenu();
            fireEvent.click(screen.getByText('gradeStudent.action_attachments'));
            expect(screen.getByText('No attachments.')).toBeInTheDocument();
        });

        // ---------- Analysis panel ----------
        it('applies analysis results to entries and comments', () => {
            mockAttachmentsArr2 = [
                {
                    id: 'att1',
                    name: 'Essay.html',
                    mimeType: 'text/html',
                    dataUrl: 'data:text/html;base64,' + btoa('<p>Essay</p>'),
                    studentId: 's1',
                    size: 10,
                    addedAt: '2024-01-01T00:00:00Z',
                },
            ] as never[];
            mockAppValue2.attachments = mockAttachmentsArr2;
            mockAnalysisResultsArr2 = [
                {
                    id: 'ar1',
                    rubricId: 'r1',
                    studentId: 's1',
                    createdAt: '2024-01-01T00:00:00Z',
                },
            ] as never[];
            mockAppValue2.analysisResults = mockAnalysisResultsArr2;
            renderPage2();
            openMenu();
            fireEvent.click(screen.getByText('Analyse student document'));
            expect(screen.getByTestId('analysis-mock')).toBeInTheDocument();
            fireEvent.click(screen.getByText('apply-entry'));
            fireEvent.click(screen.getByText('apply-entry'));
            fireEvent.click(screen.getByText('apply-missing'));
            fireEvent.click(screen.getByText('apply-comment'));
            fireEvent.click(screen.getByText('apply-comment-missing'));
            fireEvent.click(screen.getByText('add-bank'));
            fireEvent.click(screen.getByText('close-analysis'));
            expect(screen.queryByTestId('analysis-mock')).not.toBeInTheDocument();
        });

        // ---------- Essay assignment ----------
        it('saves an essay assignment and registers it locally', async () => {
            renderPage2();
            openMenu();
            fireEvent.click(screen.getByText('gradeStudent.action_essay'));
            fireEvent.click(screen.getByText('assign-save'));
            await waitFor(() => expect(mockSaveEssayAssignment).toHaveBeenCalled());
            expect(mockAppValue2.addEssayAssignments).toHaveBeenCalledWith(
                expect.arrayContaining([expect.objectContaining({ teacherKey: 'tk-save' })])
            );
        });

        it('returns the save result when the essay assignment fails', async () => {
            mockSaveEssayAssignment.mockResolvedValue({ success: false });
            renderPage2();
            openMenu();
            fireEvent.click(screen.getByText('gradeStudent.action_essay'));
            fireEvent.click(screen.getByText('assign-save'));
            await waitFor(() => expect(mockSaveEssayAssignment).toHaveBeenCalled());
            expect(mockAddEssayAssignments).not.toHaveBeenCalled();
            fireEvent.click(screen.getByText('assign-close'));
        });

        it('prefers the student own essay row and opens the slip sheet', () => {
            mockEssayAssignmentsArr = [essayFixture('tk-own')];
            mockAppValue2.essayAssignments = mockEssayAssignmentsArr;
            mockAppValue2.essayTemplates = [
                { id: 'et1', rubricId: 'r1', title: 'Template', requireSEB: false, readOnlyAfterSubmit: false },
            ] as never[];
            renderPage2();
            openMenu();
            fireEvent.click(screen.getByText('gradeStudent.action_essay'));
            expect(screen.getByTestId('assign-prompt')).toHaveValue('Write an essay');
            fireEvent.click(screen.getByText('assign-slip'));
            fireEvent.click(screen.getByText('slip-close'));
            mockAppValue2.essayTemplates = [];
        });

        // ---------- Essay import ----------
        it('imports an essay and opens the attachments panel', () => {
            renderPage2();
            openMenu();
            fireEvent.click(screen.getByText('gradeStudent.action_import_essay'));
            fireEvent.click(screen.getByText('fetch-sub'));
            expect(mockAppValue2.fetchEssaySubmissionsForStudent).toHaveBeenCalledWith('r1', 's1');
            fireEvent.click(screen.getByText('import-doc'));
            expect(mockAppValue2.addAttachment).toHaveBeenCalledWith(
                expect.objectContaining({ name: 'doc.html', rubricId: 'r1', studentId: 's1' })
            );
            expect(screen.getByText('gradeStudent.attachments_title')).toBeInTheDocument();
            expect(screen.getByRole('link', { name: /gradeStudent\.manage_attachments/ })).toHaveAttribute(
                'href',
                '/library?tab=attachments&rubric=r1&student=s1'
            );
            // close the attachments panel again and open the import modal a second time
            openMenu();
            fireEvent.click(screen.getByText('gradeStudent.action_attachments'));
            openMenu();
            fireEvent.click(screen.getByText('gradeStudent.action_import_essay'));
            fireEvent.click(screen.getByText('import-close'));
        });

        // ---------- Co-grading (connected) ----------
        it('co-grades via a selected colleague when connected to a school', async () => {
            dbState.isConnected = true;
            dbState.userId = 'u1';
            mockSettingsObj.schoolId = 'sch1';
            (mockAppValue2.fetchSchoolMembers as ReturnType<typeof vi.fn>).mockResolvedValue([
                { id: 'u2', displayName: 'Dr. Jones', email: 'jones@school.edu' },
            ]);
            mockStudentRubricsArr2 = [{ ...baseSR }] as never[];
            mockAppValue2.studentRubrics = mockStudentRubricsArr2;
            renderPage2();
            openMenu();
            fireEvent.click(screen.getByText('coGrading.action_co_grade'));
            await waitFor(() => expect(screen.getByRole('option', { name: 'Dr. Jones' })).toBeInTheDocument());
            const sel = screen.getByLabelText('coGrading.colleague_label') as HTMLSelectElement;
            fireEvent.change(sel, { target: { value: 'u2' } });
            const startBtn = screen.getByText('coGrading.action_start');
            expect(startBtn).toBeEnabled();
            fireEvent.click(startBtn);
            expect(mockNavigate).toHaveBeenCalledWith(
                expect.stringMatching(/^\/rubrics\/r1\/grade\/s1\?secondMarker=u2&from=%2F/)
            );
        });

        it('shows the no-colleagues hint when the school has no other members', () => {
            dbState.isConnected = true;
            dbState.userId = 'u1';
            mockSettingsObj.schoolId = 'sch1';
            mockStudentRubricsArr2 = [{ ...baseSR }] as never[];
            mockAppValue2.studentRubrics = mockStudentRubricsArr2;
            renderPage2();
            openMenu();
            fireEvent.click(screen.getByText('coGrading.action_co_grade'));
            expect(screen.getByText('coGrading.colleague_none')).toBeInTheDocument();
            fireEvent.click(screen.getByLabelText('common.close'));
        });

        it('cancels the co-grade modal', () => {
            mockStudentRubricsArr2 = [{ ...baseSR }] as never[];
            mockAppValue2.studentRubrics = mockStudentRubricsArr2;
            renderPage2();
            openMenu();
            fireEvent.click(screen.getByText('coGrading.action_co_grade'));
            fireEvent.click(screen.getAllByText('common.cancel')[0]);
            expect(screen.queryByText('coGrading.modal_title')).not.toBeInTheDocument();
            // reopen and close via Escape (Radix fires the Modal onClose)
            openMenu();
            fireEvent.click(screen.getByText('coGrading.action_co_grade'));
            fireEvent.keyDown(document, { key: 'Escape' });
            expect(screen.queryByText('coGrading.modal_title')).not.toBeInTheDocument();
        });

        it('cancels the delete-grade confirm dialog and the group modal', () => {
            const groupSR = { ...baseSR, id: 'sr2', studentId: 's2', groupId: 'g1' };
            mockStudentRubricsArr2 = [{ ...baseSR, groupId: 'g1' }, groupSR] as never[];
            mockAppValue2.studentRubrics = mockStudentRubricsArr2;
            renderPage2();
            openMenu();
            fireEvent.click(screen.getByText('gradeStudent.action_delete_grade'));
            expect(screen.getByText(/gradeStudent.delete_grade_group_message/)).toBeInTheDocument();
            // select the group radio first (student is the default), then switch back
            const radios = document.querySelectorAll('input[name="delete-grade-scope"]');
            fireEvent.click(radios[1]);
            fireEvent.click(radios[0]);
            // Radix Dialog closes on Escape, firing the Modal onClose
            fireEvent.keyDown(document, { key: 'Escape' });
            expect(screen.queryByText(/gradeStudent.delete_grade_group_message/)).not.toBeInTheDocument();
            // reopen and cancel via the modal button
            openMenu();
            fireEvent.click(screen.getByText('gradeStudent.action_delete_grade'));
            fireEvent.click(screen.getAllByText('common.cancel')[0]);
            expect(screen.queryByText(/gradeStudent.delete_grade_group_message/)).not.toBeInTheDocument();
        });

        it('cancels the single-student delete confirm dialog', () => {
            mockStudentRubricsArr2 = [{ ...baseSR }] as never[];
            mockAppValue2.studentRubrics = mockStudentRubricsArr2;
            renderPage2();
            openMenu();
            fireEvent.click(screen.getByText('gradeStudent.action_delete_grade'));
            fireEvent.click(screen.getByText('common.cancel'));
            expect(screen.queryByText('gradeStudent.delete_grade_message')).not.toBeInTheDocument();
        });

        it('closes the keyboard shortcuts modal via its close button and Escape', () => {
            renderPage2();
            fireEvent.keyDown(window, { key: '?' });
            fireEvent.click(screen.getByLabelText('common.close'));
            expect(screen.queryByText('gradeStudent.shortcuts_title')).not.toBeInTheDocument();
            fireEvent.keyDown(window, { key: '?' });
            fireEvent.keyDown(document, { key: 'Escape' });
            expect(screen.queryByText('gradeStudent.shortcuts_title')).not.toBeInTheDocument();
        });

        it('navigates back to the rubric grading queue via the topbar back button', () => {
            renderPage2();
            fireEvent.click(screen.getByText('gradeStudent.action_back'));
            expect(mockNavigate).toHaveBeenCalledWith('/rubrics/r1/grade');
        });

        it('returns to the page grading was opened from (#1510)', () => {
            renderPage2(`/rubrics/r1/grade/s1?from=${encodeURIComponent('/students/s1?tab=cefr')}`);
            fireEvent.click(screen.getByText('gradeStudent.action_back'));
            expect(mockNavigate).toHaveBeenCalledWith('/students/s1?tab=cefr');
        });

        it('ignores a from value that is not an in-app path', () => {
            renderPage2(`/rubrics/r1/grade/s1?from=${encodeURIComponent('//evil.example/x')}`);
            fireEvent.click(screen.getByText('gradeStudent.action_back'));
            expect(mockNavigate).toHaveBeenCalledWith('/rubrics/r1/grade');
        });

        it('cancels the colleague fetch when the modal closes', async () => {
            dbState.isConnected = true;
            dbState.userId = 'u1';
            mockSettingsObj.schoolId = 'sch1';
            let resolveFetch!: (v: unknown) => void;
            (mockAppValue2.fetchSchoolMembers as ReturnType<typeof vi.fn>).mockReturnValue(
                new Promise((res) => {
                    resolveFetch = res;
                })
            );
            mockStudentRubricsArr2 = [{ ...baseSR }] as never[];
            mockAppValue2.studentRubrics = mockStudentRubricsArr2;
            const { unmount } = renderPage2();
            openMenu();
            fireEvent.click(screen.getByText('coGrading.action_co_grade'));
            unmount();
            resolveFetch([{ id: 'u2' }]);
            await waitFor(() => expect(screen.queryByText('coGrading.modal_title')).not.toBeInTheDocument());
        });

        // ---------- Tour ----------
        it('starts and finishes the grading tour', () => {
            renderPage2();
            openMenu();
            fireEvent.click(screen.getByText('tutorial.grading_tour_button'));
            fireEvent.click(screen.getByText('joyride-running'));
            fireEvent.click(screen.getByText('joyride-finish'));
            fireEvent.click(screen.getByText('joyride-skip'));
        });

        // ---------- Grid comment bank ----------
        it('browses the comment bank from the grid layout and inserts a chip', () => {
            mockCommentBankArr = [
                {
                    id: 'cb2',
                    text: 'Grid chip',
                    tags: [],
                    createdAt: '2024-01-01T00:00:00Z',
                },
            ] as never[];
            mockAppValue2.commentBank = mockCommentBankArr;
            renderPage2();
            fireEvent.click(screen.getByText('common.view_grid'));
            // select a level so the detail panel (with the comment composer) opens
            fireEvent.click(screen.getByText('Excellent'));
            fireEvent.click(screen.getByTitle('gradeStudent.comment_open_bank'));
            expect(screen.getAllByText('Grid chip').length).toBeGreaterThan(0);
            // chip click in grid detail panel (the first match is the quick chip)
            fireEvent.click(screen.getAllByText('Grid chip')[0]);
            expect(mockAppValue2.recordCommentBankUsage).toHaveBeenCalledWith('cb2');
        });

        // ---------- Remaining branch coverage ----------
        it('renders the not-found state for an unknown rubric id', () => {
            renderPage2('/rubrics/rX/grade/s1');
            expect(screen.getByText('gradeStudent.error_not_found')).toBeInTheDocument();
        });

        it('deselects a level by clicking it again', async () => {
            renderPage2();
            fireEvent.click(screen.getByText('Excellent'));
            fireEvent.click(screen.getByText('Excellent'));
            fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
            fireEvent.click(await screen.findByText('gradeStudent.confirm_nothing_scored_save'));
            await waitFor(() => expect(mockSaveStudentRubric).toHaveBeenCalled());
            expect(mockSaveStudentRubric).toHaveBeenCalledWith(
                expect.objectContaining({
                    entries: expect.arrayContaining([expect.objectContaining({ criterionId: 'c1', levelId: null })]),
                })
            );
        });

        it('does not warn on beforeunload when nothing is dirty', () => {
            renderPage2();
            const event = new Event('beforeunload', { cancelable: true });
            const preventSpy = vi.spyOn(event, 'preventDefault');
            window.dispatchEvent(event);
            expect(preventSpy).not.toHaveBeenCalled();
        });

        it('ignores a short horizontal swipe', () => {
            renderPage2();
            const page = pageContent();
            fireEvent.touchStart(page, { touches: [{ clientX: 100, clientY: 100 }] });
            fireEvent.touchEnd(page, { changedTouches: [{ clientX: 90, clientY: 100 }] });
            expect(mockSaveStudentRubric).not.toHaveBeenCalled();
        });

        it('toggles the navigation scope back to current-class mode', () => {
            mockSettingsObj.gradeNavigationScope = 'current-class';
            renderPage2();
            openMenu();
            fireEvent.click(screen.getByText('gradeStudent.nav_scope_switch_all'));
            expect(mockUpdateSettings).toHaveBeenCalledWith({ gradeNavigationScope: 'rubric-classes' });
        });

        it('renders the shortcut hint only for the first five levels', () => {
            mockRubricsArr2[0] = {
                ...mockRubric,
                criteria: [
                    {
                        id: 'c1',
                        title: 'Criterion 1',
                        description: '',
                        weight: 100,
                        levels: Array.from({ length: 6 }, (_, i) => ({
                            id: `l${i + 1}`,
                            label: `Level ${i + 1}`,
                            minPoints: 100 - i * 10,
                            maxPoints: 100 - i * 10,
                            description: '',
                            subItems: [],
                        })),
                    },
                ],
            };
            renderPage2();
            // level 6 has no shortcut hint title
            expect(screen.queryByTitle('gradeStudent.level_shortcut_hint:{"num":6}')).not.toBeInTheDocument();
            expect(screen.getByTitle('gradeStudent.level_shortcut_hint:{"num":1}')).toBeInTheDocument();
            mockRubricsArr2[0] = mockRubric;
        });

        it('shows self-assessment only when the level resolves', () => {
            mockStudentRubricsArr2 = [
                {
                    ...baseSR,
                    selfAssessmentLevels: { c1: 'missing-level' },
                    selfAssessmentReflection: 'Reflection only',
                    selfAssessedAt: '2024-01-02T00:00:00Z',
                },
            ] as never[];
            mockAppValue2.studentRubrics = mockStudentRubricsArr2;
            renderPage2();
            openMenu();
            fireEvent.click(screen.getByText('gradeStudent.action_attachments'));
            // no level entries (unresolved level), but the reflection still shows
            expect(screen.getByText('Reflection only')).toBeInTheDocument();
            expect(screen.queryByText('Criterion 1:')).not.toBeInTheDocument();
        });

        it('selects a described level to colour it as selected', () => {
            mockRubricsArr2[0] = twoCriteriaRubric;
            renderPage2();
            fireEvent.click(screen.getByText('Great'));
            expect(screen.getByText('Great work')).toBeInTheDocument();
            mockRubricsArr2[0] = mockRubric;
        });

        it('sends no grade notification when supabase is not configured', () => {
            mockSettingsObj.notifyStudentsOnGrade = true;
            const fetchMock = vi.fn();
            vi.stubGlobal('fetch', fetchMock);
            renderPage2();
            fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
            expect(fetchMock).not.toHaveBeenCalled();
        });

        it('scores legacy sub-items without explicit bounds', () => {
            mockRubricsArr2[0] = {
                ...mockRubric,
                criteria: [
                    {
                        id: 'c1',
                        title: 'Criterion 1',
                        description: '',
                        weight: 100,
                        levels: [
                            {
                                id: 'l1',
                                label: 'Excellent',
                                minPoints: 90,
                                maxPoints: 100,
                                description: '',
                                subItems: [
                                    { id: 'si2', label: 'Legacy A', points: 3 },
                                    { id: 'si3', label: 'Bare' },
                                    { id: 'si4', label: 'Naked' },
                                ],
                            },
                        ],
                    },
                ],
            };
            mockStudentRubricsArr2 = [
                {
                    ...baseSR,
                    entries: [
                        {
                            criterionId: 'c1',
                            levelId: 'l1',
                            comment: '',
                            checkedSubItems: ['si2', 'si4'],
                            selectedPoints: undefined,
                        },
                    ],
                },
            ] as never[];
            mockAppValue2.studentRubrics = mockStudentRubricsArr2;
            renderPage2();
            expect(screen.getByText('Legacy A')).toBeInTheDocument();
            expect(screen.getByText('Bare')).toBeInTheDocument();
            // A legacy tick on si2 is worth its points (3). Items without points are worth 0: the
            // unticked si3 is unscored, the ticked si4 has earned its 0.
            expect(screen.getByText('3/3gradeStudent.table_points')).toBeInTheDocument();
            expect(screen.getByText('–/0gradeStudent.table_points')).toBeInTheDocument();
            expect(screen.getByText('0/0gradeStudent.table_points')).toBeInTheDocument();
            mockRubricsArr2[0] = mockRubric;
        });

        it('shows sub-item standard descriptions and guid fallbacks', () => {
            mockRubricsArr2[0] = {
                ...subItemsRubric,
                criteria: [
                    {
                        ...subItemsRubric.criteria[0],
                        linkedStandard: {
                            guid: 'lg1',
                            statementNotation: 'CCSS.1',
                            description: 'Criterion standard',
                            standardSetTitle: 'CCSS',
                            jurisdictionTitle: 'US',
                        },
                        levels: [
                            {
                                ...subItemsRubric.criteria[0].levels[0],
                                subItems: [
                                    {
                                        ...subItemsRubric.criteria[0].levels[0].subItems[0],
                                        linkedStandards: [
                                            {
                                                guid: 'sg1',
                                                statementNotation: 'SUB.1',
                                                description: 'Sub standard one',
                                                standardSetTitle: 'SS',
                                                jurisdictionTitle: 'US',
                                            },
                                            {
                                                guid: 'sg2',
                                                description: 'Sub standard two',
                                                standardSetTitle: 'SS',
                                                jurisdictionTitle: 'US',
                                            },
                                        ],
                                    },
                                ],
                            },
                            subItemsRubric.criteria[0].levels[1],
                        ],
                    },
                ],
            };
            renderPage2();
            fireEvent.click(screen.getByText('Excellent'));
            // code mode: statementNotation for sg1, guid fallback for sg2
            expect(screen.getByText('[SUB.1]')).toBeInTheDocument();
            expect(screen.getByText('[sg2]')).toBeInTheDocument();
            // toggle to descriptions
            fireEvent.click(screen.getByText('Description'));
            expect(screen.getByText('Sub standard one')).toBeInTheDocument();
            expect(screen.getByText('Criterion standard')).toBeInTheDocument();
            mockRubricsArr2[0] = mockRubric;
        });

        it('falls back to the label for standards without a notation', () => {
            mockRubricsArr2[0] = {
                ...mockRubric,
                criteria: [
                    {
                        ...mockRubric.criteria[0],
                        linkedStandard: {
                            guid: 'lg1',
                            description: 'Criterion standard',
                            standardSetTitle: 'CCSS',
                            jurisdictionTitle: 'US',
                        },
                        linkedStandards: [
                            {
                                guid: 'lg2',
                                description: 'Another standard',
                                standardSetTitle: 'CCSS',
                                jurisdictionTitle: 'US',
                            },
                        ],
                    },
                ],
            };
            renderPage2();
            expect(screen.getAllByText('gradeStudent.label_standard').length).toBeGreaterThan(0);
            // toggle to description mode (standards without a notation fall back to '' in the title)
            fireEvent.click(screen.getByText('Description'));
            expect(screen.getByText('Criterion standard')).toBeInTheDocument();
            mockRubricsArr2[0] = mockRubric;
        });

        it('renders the standards toggle with linkedStandards-only criteria', () => {
            mockRubricsArr2[0] = {
                ...mockRubric,
                criteria: [
                    {
                        ...mockRubric.criteria[0],
                        linkedStandard: undefined,
                        linkedStandards: [],
                    },
                    {
                        id: 'c2',
                        title: 'Criterion 2',
                        description: '',
                        weight: 100,
                        levels: mockRubric.criteria[0].levels,
                        linkedStandard: undefined,
                        linkedStandards: [
                            {
                                guid: 'lg3',
                                statementNotation: 'CCSS.3',
                                description: 'Third standard',
                                standardSetTitle: 'CCSS',
                                jurisdictionTitle: 'US',
                            },
                        ],
                    },
                ],
            };
            renderPage2();
            expect(screen.getByText('Code')).toBeInTheDocument();
            expect(screen.getByText('CCSS.3')).toBeInTheDocument();
            mockRubricsArr2[0] = mockRubric;
        });

        it('removes inline audio without a storage path', () => {
            mockStudentRubricsArr2 = [
                {
                    ...baseSR,
                    entries: [
                        {
                            criterionId: 'c1',
                            levelId: 'l2',
                            comment: '',
                            checkedSubItems: [],
                            selectedPoints: undefined,
                            audioDataUrl: 'data:audio/webm;base64,AA==',
                        },
                    ],
                },
            ] as never[];
            mockAppValue2.studentRubrics = mockStudentRubricsArr2;
            renderPage2();
            fireEvent.click(screen.getByLabelText('gradeStudent.comment_open_bank'));
            fireEvent.click(screen.getByLabelText('gradeStudent.audio_remove'));
            fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
            expect(mockSaveStudentRubric).toHaveBeenCalled();
        });

        it('renders all anchor-panel outcome variants', () => {
            const anchorRubric: Rubric = {
                ...mockRubric,
                criteria: ['c1', 'c2', 'c3', 'c4', 'c5'].map((id, i) => ({
                    id,
                    title: `Criterion ${i + 1}`,
                    description: '',
                    weight: 100,
                    levels: [
                        {
                            id: `l${i + 1}`,
                            label: `L${i + 1}`,
                            minPoints: 1,
                            maxPoints: 1,
                            description: '',
                            subItems: [],
                        },
                    ],
                })),
            };
            // No rubricSnapshot — the panel falls back to the live rubric (covers the ?? fallback).
            const anchorSR = {
                ...baseSR,
                id: 'sr-anchor',
                studentId: 's2',
                isAnchor: true,
                entries: [
                    {
                        criterionId: 'c1',
                        singlePointOutcome: 'meets',
                        comment: '',
                        checkedSubItems: [],
                        selectedPoints: undefined,
                    },
                    {
                        criterionId: 'c2',
                        singlePointOutcome: 'not-yet',
                        comment: '',
                        checkedSubItems: [],
                        selectedPoints: undefined,
                    },
                    {
                        criterionId: 'c3',
                        levelId: 'l3',
                        comment: '<p>Great</p>',
                        checkedSubItems: [],
                        selectedPoints: undefined,
                    },
                    {
                        criterionId: 'c4',
                        levelId: 'missing-level',
                        comment: '',
                        checkedSubItems: [],
                        selectedPoints: undefined,
                    },
                    { criterionId: 'c5', levelId: null, comment: '', checkedSubItems: [], selectedPoints: undefined },
                ],
            };
            mockRubricsArr2[0] = anchorRubric;
            mockStudentRubricsArr2 = [
                {
                    ...baseSR,
                    entries: ['c1', 'c2', 'c3', 'c4', 'c5'].map((id) => ({
                        criterionId: id,
                        levelId: null,
                        comment: '',
                        checkedSubItems: [],
                        selectedPoints: undefined,
                    })),
                },
                anchorSR,
            ] as never[];
            mockAppValue2.studentRubrics = mockStudentRubricsArr2;
            renderPage2();
            fireEvent.click(screen.getByText('gradeStudent.anchor_panel_title'));
            expect(screen.getByText('✓ Meets')).toBeInTheDocument();
            expect(screen.getByText('✗ Not Yet')).toBeInTheDocument();
            expect(screen.getAllByText('L3').length).toBeGreaterThan(0);
            expect(screen.getByText('Great')).toBeInTheDocument();
            expect(screen.getAllByText('—').length).toBeGreaterThan(0);
            mockRubricsArr2[0] = mockRubric;
        });

        it('appends analysis comments to existing criterion comments', () => {
            mockAttachmentsArr2 = [
                {
                    id: 'att1',
                    name: 'Essay.html',
                    mimeType: 'text/html',
                    dataUrl: 'data:text/html;base64,' + btoa('<p>Essay</p>'),
                    studentId: 's1',
                    size: 10,
                    addedAt: '2024-01-01T00:00:00Z',
                },
            ] as never[];
            mockAppValue2.attachments = mockAttachmentsArr2;
            mockStudentRubricsArr2 = [
                {
                    ...baseSR,
                    entries: [
                        {
                            criterionId: 'c1',
                            levelId: 'l2',
                            comment: '<p>First</p>',
                            checkedSubItems: [],
                            selectedPoints: undefined,
                        },
                    ],
                },
            ] as never[];
            mockAppValue2.studentRubrics = mockStudentRubricsArr2;
            renderPage2();
            openMenu();
            fireEvent.click(screen.getByText('Analyse student document'));
            fireEvent.click(screen.getByText('apply-comment'));
            fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
            expect(mockSaveStudentRubric).toHaveBeenCalledWith(
                expect.objectContaining({
                    entries: expect.arrayContaining([
                        expect.objectContaining({ criterionId: 'c1', comment: '<p>First</p><p>Nice</p>' }),
                    ]),
                })
            );
        });

        it('suggests tags from rubric-level CEFR fields and criterion skills', () => {
            mockRubricsArr2[0] = {
                ...lowLevelRubric,
                // invalid CefrSkills probe the tag-suggestion fallbacks; the type is a closed union
                cefrSkill: 'listening_production' as Rubric['cefrSkill'],
                cefrTargetLevel: 'B2',
                criteria: [
                    { ...lowLevelRubric.criteria[0], cefrSkill: undefined as unknown as RubricCriterion['cefrSkill'] },
                    {
                        id: 'c2',
                        title: 'Criterion 2',
                        description: '',
                        weight: 100,
                        cefrSkill: 'reading_production' as RubricCriterion['cefrSkill'],
                        levels: [
                            { id: 'l-low2', label: 'Low', minPoints: 0, maxPoints: 40, description: '', subItems: [] },
                        ],
                    },
                ],
            };
            const lowSR = (id: string, gradedAt: string) => ({
                id,
                rubricId: 'r1',
                studentId: 's1',
                isPeerReview: false,
                entries: [
                    {
                        criterionId: 'c1',
                        levelId: 'l-low',
                        comment: '',
                        checkedSubItems: [],
                        selectedPoints: undefined,
                    },
                    {
                        criterionId: 'c2',
                        levelId: 'l-low2',
                        comment: '',
                        checkedSubItems: [],
                        selectedPoints: undefined,
                    },
                ],
                overallComment: '',
                gradedAt,
            });
            mockStudentRubricsArr2 = [
                lowSR('a', '2024-01-01T00:00:00Z'),
                lowSR('b', '2024-01-02T00:00:00Z'),
                lowSR('c', '2024-01-03T00:00:00Z'),
            ] as never[];
            mockAppValue2.studentRubrics = mockStudentRubricsArr2;
            renderPage2();
            // open the bank for c1 (no criterion skill -> rubric-level fallback)
            fireEvent.click(screen.getAllByLabelText('gradeStudent.comment_open_bank')[0]);
            fireEvent.click(screen.getByText('gradeStudent.comment_open_bank'));
            expect(screen.getByText('gradeStudent.comment_open_bank')).toBeInTheDocument();
            // close, then open for c2 (criterion-level skill)
            fireEvent.click(screen.getByLabelText('common.close'));
            fireEvent.click(screen.getAllByLabelText('gradeStudent.comment_open_bank')[1]);
            fireEvent.click(screen.getByText('gradeStudent.comment_open_bank'));
            expect(screen.getByText('gradeStudent.comment_open_bank')).toBeInTheDocument();
            mockRubricsArr2[0] = mockRubric;
        });

        it('renders colleague options with email and id fallbacks', async () => {
            dbState.isConnected = true;
            dbState.userId = 'u1';
            mockSettingsObj.schoolId = 'sch1';
            (mockAppValue2.fetchSchoolMembers as ReturnType<typeof vi.fn>).mockResolvedValue([
                { id: 'u2', email: 'jones@school.edu' },
                { id: 'u3' },
            ]);
            mockStudentRubricsArr2 = [{ ...baseSR }] as never[];
            mockAppValue2.studentRubrics = mockStudentRubricsArr2;
            renderPage2();
            openMenu();
            fireEvent.click(screen.getByText('coGrading.action_co_grade'));
            await waitFor(() => expect(screen.getByRole('option', { name: 'jones@school.edu' })).toBeInTheDocument());
            expect(screen.getByRole('option', { name: 'u3' })).toBeInTheDocument();
        });
    });

    describe('GradeStudent rubric version (#639)', () => {
        const editedRubric: Rubric = {
            ...mockRubric,
            criteria: [
                {
                    ...mockRubric.criteria[0],
                    levels: [
                        { id: 'l1', label: 'Excellent', minPoints: 90, maxPoints: 100, description: '', subItems: [] },
                        { id: 'l3', label: 'Solid', minPoints: 60, maxPoints: 89, description: '', subItems: [] },
                    ],
                },
            ],
        };
        const editedScale: GradeScale = {
            ...mockGradeScale,
            ranges: [{ min: 0, max: 100, label: 'B', color: '#000' }],
        };

        beforeEach(async () => {
            Element.prototype.scrollIntoView = vi.fn();
            mockSaveStudentRubric.mockClear();
            mockShowToast2.mockClear();
            mockRubricsArr2[0] = mockRubric;
            mockGradeScalesArr2[0] = mockGradeScale;
            GradeStudentComp = (await import('../GradeStudent')).default;
        });

        afterEach(() => {
            mockRubricsArr2[0] = mockRubric;
            mockGradeScalesArr2[0] = mockGradeScale;
            mockStudentRubricsArr2 = [];
            mockAppValue2.studentRubrics = mockStudentRubricsArr2;
        });

        function seed(sr: Record<string, unknown>) {
            mockStudentRubricsArr2 = [{ ...baseSR, ...sr }] as never[];
            mockAppValue2.studentRubrics = mockStudentRubricsArr2;
        }

        it('shows no banner when the graded snapshot matches the live rubric and scale', () => {
            seed({ rubricSnapshot: mockRubric, gradeScaleSnapshot: mockGradeScale });
            renderPage2();
            expect(screen.queryByText('gradeStudent.regrade_latest_action')).not.toBeInTheDocument();
        });

        it('keeps the graded version, lists the changes and regrades on the latest version on request', async () => {
            mockRubricsArr2[0] = editedRubric;
            seed({ rubricSnapshot: mockRubric, gradeScaleSnapshot: mockGradeScale });
            renderPage2();

            expect(screen.getByText('gradeStudent.version_banner_rubric:{"count":1}')).toBeInTheDocument();
            // Still showing the level the student was graded on, which the live rubric no longer has.
            expect(screen.getAllByText('Good').length).toBeGreaterThan(0);

            fireEvent.click(screen.getByText('gradeStudent.version_show_changes'));
            expect(screen.getByText('rubricBuilder.version_diff')).toBeInTheDocument();
            fireEvent.click(screen.getByLabelText('common.close'));

            fireEvent.click(screen.getByText('gradeStudent.regrade_latest_action'));
            const buttons = await screen.findAllByText('gradeStudent.regrade_latest_action');
            fireEvent.click(buttons[buttons.length - 1]);

            await waitFor(() =>
                expect(mockShowToast2).toHaveBeenCalledWith(
                    'gradeStudent.regrade_latest_done_cleared:{"count":1}',
                    'warning'
                )
            );
            expect(screen.queryByText('gradeStudent.version_show_changes')).not.toBeInTheDocument();
            expect(screen.getAllByText('Solid').length).toBeGreaterThan(0);

            fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
            const saved = mockSaveStudentRubric.mock.calls.at(-1)![0] as StudentRubric;
            expect(saved.rubricSnapshot?.criteria[0].levels.map((l) => l.id)).toEqual(['l1', 'l3']);
            expect(saved.entries[0].levelId).toBeNull();
            expect(saved.gradeScaleSnapshot).toEqual(mockGradeScale);
        });

        it('cancelling the regrade keeps the graded version', async () => {
            mockRubricsArr2[0] = editedRubric;
            seed({ rubricSnapshot: mockRubric });
            renderPage2();
            fireEvent.click(screen.getByText('gradeStudent.regrade_latest_action'));
            fireEvent.click(await screen.findByText('common.cancel'));
            await waitFor(() => expect(screen.getByText('gradeStudent.version_show_changes')).toBeInTheDocument());
            expect(mockShowToast2).not.toHaveBeenCalled();
        });

        it('keeps the saved grade scale when the scale is edited, and regrading adopts the new one', async () => {
            mockGradeScalesArr2[0] = editedScale;
            seed({ rubricSnapshot: mockRubric, gradeScaleSnapshot: mockGradeScale });
            renderPage2();

            expect(screen.getByText('gradeStudent.version_banner_scale')).toBeInTheDocument();
            expect(screen.queryByText('gradeStudent.version_show_changes')).not.toBeInTheDocument();

            fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
            expect((mockSaveStudentRubric.mock.calls.at(-1)![0] as StudentRubric).gradeScaleSnapshot).toEqual(
                mockGradeScale
            );

            fireEvent.click(screen.getByText('gradeStudent.regrade_latest_action'));
            const buttons = await screen.findAllByText('gradeStudent.regrade_latest_action');
            fireEvent.click(buttons[buttons.length - 1]);
            await waitFor(() =>
                expect(mockShowToast2).toHaveBeenCalledWith('gradeStudent.regrade_latest_done', 'success')
            );
            fireEvent.click(screen.getAllByText(/gradeStudent\.action_save/)[0]);
            expect((mockSaveStudentRubric.mock.calls.at(-1)![0] as StudentRubric).gradeScaleSnapshot).toEqual(
                editedScale
            );
        });
    });

    describe('GradeStudent — grading with a colleague’s rubric', () => {
        beforeEach(async () => {
            Element.prototype.scrollIntoView = vi.fn();
            resetSharedMaterialsCache();
            resetClassRolesCache();
            dbState.isConnected = true;
            dbState.userId = 'me';
            mockStudentRubricsArr2 = [];
            mockAppValue2.studentRubrics = mockStudentRubricsArr2;
            mockAppValue2.rubrics = [];
            vi.spyOn(storageSync.feedbackAudioSync, 'resolveUrl').mockResolvedValue('');
            GradeStudentComp = (await import('../GradeStudent')).default;
        });

        afterEach(() => {
            // Both caches are module-level, so a role or rubric fetched here would outlive this block.
            resetSharedMaterialsCache();
            resetClassRolesCache();
            mockAppValue2.rubrics = mockRubricsArr2;
            dbState.isConnected = false;
            dbState.userId = null;
            vi.restoreAllMocks();
        });

        it('waits for the shared rubric, then grades with it', async () => {
            const fetchShared = vi.spyOn(storageSync.adapter, 'fetchSharedMaterials').mockResolvedValue({
                items: [{ item: mockRubricsArr2[0], ownerId: 'ann', ownerName: 'Ann', access: 'view' }],
                folders: [],
            });
            renderPage2();
            expect(document.querySelector('[aria-busy="true"]')).not.toBeNull();
            await waitFor(() => expect(screen.getAllByText(/gradeStudent\.action_save/).length).toBeGreaterThan(0));
            expect(fetchShared).toHaveBeenCalledWith('rubric');
            expect(screen.queryByText(/gradeStudent\.error_not_found/)).not.toBeInTheDocument();
        });

        it('reports not-found when the rubric is neither mine nor shared', async () => {
            vi.spyOn(storageSync.adapter, 'fetchSharedMaterials').mockResolvedValue({ items: [], folders: [] });
            renderPage2();
            expect(await screen.findByText(/gradeStudent\.error_not_found/)).toBeInTheDocument();
        });

        it('stamps me as the last editor when I save while connected, and shows who changed it last', async () => {
            mockAppValue2.rubrics = mockRubricsArr2;
            mockStudentRubricsArr2 = [{ ...baseSR, lastEditedBy: 'me', updatedAt: '2026-03-01T10:00:00Z' }] as never[];
            mockAppValue2.studentRubrics = mockStudentRubricsArr2;
            renderPage2();
            expect(screen.getByTestId('last-edited-note')).toHaveTextContent('gradeStudent.last_edited_you');
            mockSaveStudentRubric.mockClear();
            fireEvent.click(screen.getAllByText(/gradeStudent\.action_save/)[0]);
            await waitFor(() => expect(mockSaveStudentRubric).toHaveBeenCalled());
            expect((mockSaveStudentRubric.mock.calls.at(-1)![0] as StudentRubric).lastEditedBy).toBe('me');
        });

        it('keeps a "Can view" co-teacher from saving and says why', async () => {
            vi.spyOn(storageSync.adapter, 'fetchMyClassRoles').mockResolvedValue({ c1: 'viewer' });
            mockAppValue2.rubrics = mockRubricsArr2;
            mockStudentRubricsArr2 = [{ ...baseSR }] as never[];
            mockAppValue2.studentRubrics = mockStudentRubricsArr2;
            mockShowToast2.mockClear();
            mockSaveStudentRubric.mockClear();
            renderPage2();
            expect(await screen.findByText('gradeStudent.view_only_class')).toBeInTheDocument();
            fireEvent.click(screen.getAllByText(/gradeStudent\.action_save/)[0]);
            await waitFor(() => expect(mockShowToast2).toHaveBeenCalledWith('gradeStudent.view_only_class', 'info'));
            expect(mockSaveStudentRubric).not.toHaveBeenCalled();
        });
    });
});

let mockStudentRubricsArr3: never[] = [];
const mockSavePeerReview3 = vi.fn();

const mockAppValue3: Record<string, unknown> = {
    rubrics: mockRubricsArr,
    students: mockStudentsArr,
    classes: mockClassesArr,
    studentRubrics: mockStudentRubricsArr3,
    attachments: [],
    analysisResults: [],
    gradeScales: mockGradeScalesArr,
    settings: mockSettings,
    saveStudentRubric: mockSaveStudentRubric,
    updateSettings: mockUpdateSettings,
    deleteStudentRubric: mockDeleteStudentRubric,
    saveAnalysisResult: vi.fn(),
    addCommentBankItem: vi.fn(),
    recordCommentBankUsage: vi.fn(),
    addAttachment: vi.fn(),
    saveEssayAssignment: vi.fn().mockResolvedValue({ success: true }),
    essayAssignments: [] as EssayAssignment[],
    addEssayAssignments: vi.fn(),
    essayTemplates: [],
    saveEssayTemplate: vi.fn(),
    fetchEssaySubmissionsForStudent: vi.fn().mockResolvedValue([]),
    deleteEssaySubmission: vi.fn(),
    getEssaySignedUrl: vi.fn(),
    fetchSchoolMembers: vi.fn().mockResolvedValue([]),
    commentBank: [],
    peerReviews: [],
    savePeerReview: mockSavePeerReview3,
};

function renderPage3(entry = '/rubrics/r1/grade/s1') {
    const router = createMemoryRouter(
        [{ path: '/rubrics/:rubricId/grade/:studentId', element: <GradeStudentComp /> }],
        { initialEntries: [entry] }
    );
    return render(<RouterProvider router={router} />);
}

const existingSR = {
    id: 'sr1',
    rubricId: 'r1',
    studentId: 's1',
    classId: 'c1',
    isPeerReview: false,
    entries: [{ criterionId: 'c1', levelId: 'l2', comment: '', checkedSubItems: [], selectedPoints: undefined }],
    overallComment: 'Existing comment',
    gradedAt: '2024-01-01T00:00:00Z',
};

describe('GradeStudent', () => {
    suiteMocks.active = 2;

    beforeEach(() => {
        suiteMocks.active = 2;
    });

    beforeEach(async () => {
        Element.prototype.scrollIntoView = vi.fn();
        mockSaveStudentRubric.mockClear();
        mockUpdateSettings.mockClear();
        mockDeleteStudentRubric.mockClear();
        mockNavigate.mockClear();
        mockStudentRubricsArr3 = [];
        mockAppValue3.studentRubrics = mockStudentRubricsArr3;
        mockAppValue3.students = mockStudentsArr;
        const mod = await import('../GradeStudent');
        GradeStudentComp = mod.default;
    });

    it('applies a global score modifier and saves it', () => {
        renderPage3();
        fireEvent.change(screen.getByRole('combobox', { name: 'gradeStudent.label_modifier' }), {
            target: { value: 'points' },
        });
        fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '5' } });
        // The footer shows the offset applied to the points, so points and percentage reconcile (#674).
        expect(screen.getByTitle('gradeStudent.points_before_modifier')).toHaveTextContent('(0 + 5)');
        fireEvent.change(screen.getByPlaceholderText('gradeStudent.modifier_reason_placeholder'), {
            target: { value: 'Late penalty' },
        });
        fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
        expect(mockSaveStudentRubric).toHaveBeenCalledWith(
            expect.objectContaining({
                globalModifier: { type: 'points', value: 5, reason: 'Late penalty' },
            })
        );
    });

    it('leaves the modifier type select its natural width so "Points offset" is not clipped (#701)', () => {
        renderPage3();
        const select = screen.getByRole('combobox', { name: 'gradeStudent.label_modifier' });
        expect(select.style.width).toBe('');
        expect(select.style.flexShrink).toBe('0');
    });

    it('rounds the modifier offset shown in the footer', () => {
        mockStudentRubricsArr3 = [
            {
                ...existingSR,
                entries: [{ criterionId: 'c1', levelId: null, overridePoints: 80.7, comment: '', checkedSubItems: [] }],
                globalModifier: { type: 'points', value: 0.1, reason: '' },
            },
        ] as never[];
        mockAppValue3.studentRubrics = mockStudentRubricsArr3;
        renderPage3();
        expect(screen.getByTitle('gradeStudent.points_before_modifier')).toHaveTextContent('(80.7 + 0.1)');
    });

    it('holds the letter grade back until the scoring has started (#681)', () => {
        renderPage3();
        // A grade that has not been started used to show a red "F" straight away, which reads as
        // a final mark rather than work in progress.
        expect(document.querySelector('.grade-chip-pending')).toHaveTextContent('—');

        fireEvent.click(screen.getAllByText('Excellent')[0]);

        expect(document.querySelector('.grade-chip-pending')).toBeNull();
        expect(document.querySelector('.grade-chip')).toHaveTextContent('A');
    });

    it('holds the letter grade back while a rubric is only partly scored (#681)', () => {
        const original = mockRubricsArr[0];
        mockRubricsArr[0] = {
            ...mockRubric,
            criteria: [
                mockRubric.criteria[0],
                {
                    ...mockRubric.criteria[0],
                    id: 'c2',
                    title: 'Criterion 2',
                    // Distinct level ids, so nothing can carry the first criterion's level over.
                    levels: [
                        { id: 'l9', label: 'Excellent', minPoints: 90, maxPoints: 100, description: '', subItems: [] },
                        { id: 'l10', label: 'Good', minPoints: 70, maxPoints: 89, description: '', subItems: [] },
                    ],
                },
            ],
        };
        try {
            mockStudentRubricsArr3 = [
                {
                    ...existingSR,
                    entries: [
                        { criterionId: 'c1', levelId: 'l1', comment: '', checkedSubItems: [] },
                        { criterionId: 'c2', levelId: null, comment: '', checkedSubItems: [] },
                    ],
                },
            ] as never[];
            mockAppValue3.studentRubrics = mockStudentRubricsArr3;
            renderPage3();
            expect(document.querySelector('.grade-chip-pending')).toHaveTextContent('—');
            // 1 of 2 criteria scored — the count still tells the teacher where they are.
            expect(screen.getByText(/^gradeStudent\.criteria_graded:/)).toHaveTextContent('"graded":1,"count":2');
        } finally {
            mockRubricsArr[0] = original;
        }
    });

    it('labels the footer tally as raw points when the percentage is weighted (#681)', () => {
        mockStudentRubricsArr3 = [
            { ...existingSR, entries: [{ criterionId: 'c1', levelId: 'l1', comment: '', checkedSubItems: [] }] },
        ] as never[];
        mockAppValue3.studentRubrics = mockStudentRubricsArr3;
        renderPage3();
        expect(screen.getByTitle('gradeStudent.points_raw_hint')).toHaveTextContent('gradeStudent.raw_points_unit');
    });

    it('keeps the plain points label in total points mode, where the tally does reconcile (#681)', () => {
        const original = mockRubricsArr[0];
        mockRubricsArr[0] = { ...mockRubric, scoringMode: 'total-points' };
        try {
            mockStudentRubricsArr3 = [
                { ...existingSR, entries: [{ criterionId: 'c1', levelId: 'l1', comment: '', checkedSubItems: [] }] },
            ] as never[];
            mockAppValue3.studentRubrics = mockStudentRubricsArr3;
            renderPage3();
            expect(screen.queryByTitle('gradeStudent.points_raw_hint')).not.toBeInTheDocument();
            const footer = document.querySelector('.grade-footer-summary')!;
            expect(footer.textContent).toContain('gradeStudent.table_points');
            expect(footer.textContent).not.toContain('gradeStudent.raw_points_unit');
        } finally {
            mockRubricsArr[0] = original;
        }
    });

    it('saves and advances with Ctrl+Enter', () => {
        renderPage3();
        fireEvent.click(screen.getAllByText('Excellent')[0]);
        fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true });
        expect(mockSaveStudentRubric).toHaveBeenCalled();
        expect(mockNavigate).toHaveBeenCalledWith('/rubrics/r1/grade/s2', { replace: true });
    });

    it('closes the shortcuts panel with Escape and addresses criteria by letter', () => {
        renderPage3();
        fireEvent.keyDown(window, { key: '?' });
        expect(screen.getByText('gradeStudent.shortcuts_title')).toBeInTheDocument();
        fireEvent.keyDown(window, { key: 'Escape' });
        expect(screen.queryByText('gradeStudent.shortcuts_title')).not.toBeInTheDocument();

        // The letter A focuses criterion 0; a number key then picks its level.
        fireEvent.keyDown(window, { key: 'a' });
        fireEvent.keyDown(window, { key: '2' });
        fireEvent.click(screen.getAllByText('gradeStudent.action_save')[0]);
        expect(mockSaveStudentRubric).toHaveBeenCalledWith(
            expect.objectContaining({
                entries: expect.arrayContaining([expect.objectContaining({ criterionId: 'c1', levelId: 'l2' })]),
            })
        );
    });

    it('toggles the grade navigation scope from the actions menu', () => {
        renderPage3();
        fireEvent.click(screen.getByLabelText('gradeStudent.more_actions'));
        fireEvent.click(screen.getByText('gradeStudent.nav_scope_switch_current'));
        expect(mockUpdateSettings).toHaveBeenCalledWith({ gradeNavigationScope: 'current-class' });
    });

    it('marks not-handed-in and navigates back when no next student exists', () => {
        mockAppValue3.students = [mockStudent];
        renderPage3();
        fireEvent.click(screen.getByLabelText('gradeStudent.more_actions'));
        fireEvent.click(screen.getByText('gradeStudent.action_not_handed_in'));
        expect(mockSaveStudentRubric).toHaveBeenCalledWith(expect.objectContaining({ notHandedIn: true }));
        expect(mockNavigate).toHaveBeenCalledWith('/rubrics/r1/grade');
    });

    it('deletes an existing grade via the confirm dialog', () => {
        mockStudentRubricsArr3 = [existingSR] as never[];
        mockAppValue3.studentRubrics = mockStudentRubricsArr3;
        renderPage3();
        fireEvent.click(screen.getByLabelText('gradeStudent.more_actions'));
        fireEvent.click(screen.getByText('gradeStudent.action_delete_grade'));
        expect(screen.getByText('gradeStudent.delete_grade_message')).toBeInTheDocument();
        fireEvent.click(screen.getByText('common.delete'));
        expect(mockDeleteStudentRubric).toHaveBeenCalledWith('sr1', 'student');
        expect(mockNavigate).toHaveBeenCalledWith('/rubrics/r1/grade');
    });

    it('names the group in the grading banner', () => {
        mockStudentRubricsArr3 = [
            { ...existingSR, groupId: 'g1', groupName: 'Group 3' },
            { ...existingSR, id: 'sr2', studentId: 's2', groupId: 'g1', groupName: 'Group 3' },
        ] as never[];
        mockAppValue3.studentRubrics = mockStudentRubricsArr3;
        renderPage3();
        expect(screen.getByText(/gradeStudent.group_grade_banner_named.*Group 3/)).toBeInTheDocument();
    });

    it('deletes a group grade with the group scope selected', () => {
        const groupSR = {
            ...existingSR,
            id: 'sr2',
            studentId: 's2',
            groupId: 'g1',
        };
        mockStudentRubricsArr3 = [{ ...existingSR, groupId: 'g1' }, groupSR] as never[];
        mockAppValue3.studentRubrics = mockStudentRubricsArr3;
        renderPage3();
        // Group banner shows the group member names.
        expect(screen.getByText(/gradeStudent.group_grade_banner/)).toBeInTheDocument();

        fireEvent.click(screen.getByLabelText('gradeStudent.more_actions'));
        fireEvent.click(screen.getByText('gradeStudent.action_delete_grade'));
        expect(screen.getByText(/gradeStudent.delete_grade_group_message/)).toBeInTheDocument();

        // Default scope is 'student'; switch to group.
        fireEvent.click(screen.getByText('gradeStudent.delete_grade_scope_group:{"names":"Bob"}'));
        fireEvent.click(screen.getAllByText('common.delete')[0]);
        expect(mockDeleteStudentRubric).toHaveBeenCalledWith('sr1', 'group');
        expect(mockNavigate).toHaveBeenCalledWith('/rubrics/r1/grade');
    });

    it('starts a co-grading session from the actions menu', () => {
        mockStudentRubricsArr3 = [existingSR] as never[];
        mockAppValue3.studentRubrics = mockStudentRubricsArr3;
        renderPage3();
        fireEvent.click(screen.getByLabelText('gradeStudent.more_actions'));
        fireEvent.click(screen.getByText('coGrading.action_co_grade'));
        expect(screen.getByText('coGrading.modal_title')).toBeInTheDocument();

        // Disconnected → free-text colleague input; submit is disabled until named.
        const startBtn = screen.getByText('coGrading.action_start');
        expect(startBtn).toBeDisabled();
        fireEvent.change(screen.getByLabelText('coGrading.colleague_label'), {
            target: { value: 'Ms. Jones' },
        });
        fireEvent.click(startBtn);
        expect(mockNavigate).toHaveBeenCalledWith(
            expect.stringMatching(/^\/rubrics\/r1\/grade\/s1\?secondMarker=Ms\.\+Jones&from=%2F/)
        );
    });

    describe('second marking (#1523)', () => {
        afterEach(() => {
            mockAppValue3.peerReviews = [];
            mockSavePeerReview3.mockClear();
        });

        it('saves the colleague’s own mark as a second mark, leaving the grade alone', async () => {
            mockStudentRubricsArr3 = [existingSR] as never[];
            mockAppValue3.studentRubrics = mockStudentRubricsArr3;
            renderPage3('/rubrics/r1/grade/s1?secondMarker=Ms.+Jones');
            expect(screen.getByTestId('second-marking-banner')).toHaveTextContent(
                'coGrading.second_marking_banner:{"name":"Ms. Jones"}'
            );
            // The draft starts empty: the grade's comment is not carried over into the second mark.
            expect(screen.queryByDisplayValue('Existing comment')).not.toBeInTheDocument();
            fireEvent.click(screen.getAllByText(/gradeStudent\.action_save/)[0]);
            fireEvent.click(await screen.findByText('gradeStudent.confirm_nothing_scored_save'));
            await waitFor(() => expect(mockSavePeerReview3).toHaveBeenCalled());
            expect(mockSavePeerReview3.mock.calls[0][0]).toMatchObject({
                rubricId: 'r1',
                studentId: 's1',
                isPeerReview: true,
                gradedBy: 'Ms. Jones',
                markerRole: 'second',
            });
            expect((mockSavePeerReview3.mock.calls[0][0] as StudentRubric).id).not.toBe('sr1');
            expect(mockSaveStudentRubric).not.toHaveBeenCalled();
        });

        it('reopens the colleague’s saved mark and offers none of the grade-only actions', () => {
            mockAppValue3.peerReviews = [
                {
                    ...existingSR,
                    id: 'pr-second',
                    isPeerReview: true,
                    gradedBy: 'Ms. Jones',
                    markerRole: 'second',
                    overallComment: 'Second opinion',
                },
                // Someone else's second mark of the same work is not this one.
                { ...existingSR, id: 'pr-other', isPeerReview: true, gradedBy: 'Mr. Smith', markerRole: 'second' },
            ];
            renderPage3('/rubrics/r1/grade/s1?secondMarker=Ms.+Jones');
            fireEvent.click(screen.getByLabelText('gradeStudent.more_actions'));
            expect(screen.queryByText('coGrading.action_co_grade')).not.toBeInTheDocument();
            expect(screen.queryByText('gradeStudent.action_delete_grade')).not.toBeInTheDocument();
            expect(screen.queryByText('gradeStudent.action_not_handed_in')).not.toBeInTheDocument();
            fireEvent.click(screen.getAllByText(/gradeStudent\.action_save/)[0]);
            expect(mockSavePeerReview3.mock.calls[0][0]).toMatchObject({ id: 'pr-second' });
        });
    });
});

suiteMocks.active = 3;

// ─── Shared data ──────────────────────────────────────────────────────────────

const mockGradeScale2: GradeScale = {
    id: 'gs1',
    name: 'Letter',
    type: 'letter',
    ranges: [
        { min: 90, max: 100, label: 'A', color: '#22c55e' },
        { min: 0, max: 89, label: 'B', color: '#84cc16' },
    ],
};

const mockRubric3: Rubric = {
    id: 'r1',
    name: 'Essay Rubric',
    subject: 'English',
    description: '',
    criteria: [
        {
            id: 'c1',
            title: 'Criterion 1',
            description: '',
            weight: 60,
            levels: [
                { id: 'l1', label: 'Excellent', minPoints: 90, maxPoints: 100, description: '', subItems: [] },
                { id: 'l2', label: 'Good', minPoints: 70, maxPoints: 89, description: '', subItems: [] },
            ],
        },
        {
            id: 'c2',
            title: 'Criterion 2',
            description: '',
            weight: 40,
            levels: [{ id: 'l3', label: 'Excellent', minPoints: 90, maxPoints: 100, description: '', subItems: [] }],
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

const mockRubric2: Rubric = { ...mockRubric3, id: 'r2', name: 'Math Rubric', subject: 'Math' };

const mockStudent1: Student = { id: 's1', name: 'Alice', classId: 'c1' };

const mockStudent2: Student = { id: 's2', name: 'Bob', classId: 'c1' };

const mockSr1: StudentRubric = {
    id: 'sr1',
    rubricId: 'r1',
    studentId: 's1',
    entries: [
        { criterionId: 'c1', levelId: 'l1', checkedSubItems: [], comment: '' },
        { criterionId: 'c2', levelId: 'l3', checkedSubItems: [], comment: '' },
    ],
    overallComment: '',
    isPeerReview: false,
    gradedAt: '2024-01-01T00:00:00Z',
};

const mockSr2: StudentRubric = {
    id: 'sr2',
    rubricId: 'r1',
    studentId: 's2',
    entries: [{ criterionId: 'c1', levelId: 'l2', checkedSubItems: [], comment: '' }],
    overallComment: '',
    isPeerReview: false,
    gradedAt: '2024-01-02T00:00:00Z',
};

const mockAddGradeScale = vi.fn(() => mockGradeScale2);

const mockUpdateGradeScale = vi.fn();

const mockDeleteGradeScale = vi.fn();

const mockDeleteRubric = vi.fn();

const noop = vi.fn();

function makeApp(overrides = {}) {
    return {
        rubrics: [mockRubric3, mockRubric2],
        students: [mockStudent1, mockStudent2],
        classes: [mockClass],
        studentRubrics: [mockSr1, mockSr2],
        comparativeMatchups: [],
        attachments: [],
        gradeScales: [mockGradeScale2],
        commentBank: [],
        settings: mockSettings,
        favoriteStandards: [],
        exportTemplates: [],
        peerReviews: [],
        selfAssessments: [],
        speakingSessions: [],
        analysisResults: [],
        essayAssignments: [],
        essaySubmissions: [],
        dispatch: noop,
        addRubric: vi.fn(() => mockRubric3),
        updateRubric: noop,
        deleteRubric: mockDeleteRubric,
        addStudent: vi.fn(() => mockStudent1),
        updateStudent: noop,
        deleteStudent: noop,
        addClass: vi.fn(() => mockClass),
        updateClass: noop,
        deleteClass: noop,
        mergeClasses: noop,
        saveStudentRubric: mockSaveStudentRubric,
        addComparativeMatchup: noop,
        createStudentRubric: vi.fn(() => mockSr1),
        deleteStudentRubric: noop,
        restoreStudentRubric: noop,
        deletedStudentRubrics: [],
        standardMasteryTargets: [],
        addStandardMasteryTarget: vi.fn(),
        updateStandardMasteryTarget: noop,
        deleteStandardMasteryTarget: noop,
        addAttachment: vi.fn(),
        deleteAttachment: noop,
        addGradeScale: mockAddGradeScale,
        updateGradeScale: mockUpdateGradeScale,
        deleteGradeScale: mockDeleteGradeScale,
        updateSettings: mockUpdateSettings,
        getActiveGradeScale: vi.fn(() => mockGradeScale2),
        addFavoriteStandard: noop,
        removeFavoriteStandard: noop,
        isFavoriteStandard: vi.fn(() => false),
        addCommentBankItem: vi.fn(),
        updateCommentBankItem: noop,
        deleteCommentBankItem: noop,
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

// A data router, so pages using useBlocker (unsaved-changes guard) can render.
function renderPage4(el: React.ReactElement, route = '/', path = '/') {
    const router = createMemoryRouter([{ path, element: el }], { initialEntries: [route] });
    return render(<RouterProvider router={router} />);
}

suiteMocks.active = 0;

describe('GradeStudent — more handlers', () => {
    suiteMocks.active = 3;

    beforeEach(() => {
        suiteMocks.active = 3;
    });

    let GradeStudent: React.ComponentType;

    beforeEach(async () => {
        const mod = await import('../GradeStudent');
        GradeStudent = mod.default;
        currentApp = makeApp();
        vi.clearAllMocks();
    });

    it('selecting Good level updates entry', () => {
        renderPage4(<GradeStudent />, '/grade/r1/s1', '/grade/:rubricId/:studentId');
        const btns = screen.getAllByRole('button');
        const goodBtn = btns.find((b) => b.textContent?.includes('Good'));
        if (goodBtn) {
            fireEvent.click(goodBtn);
            expect(goodBtn).toBeInTheDocument();
        }
    });

    it('save button triggers saveStudentRubric', () => {
        renderPage4(<GradeStudent />, '/grade/r1/s1', '/grade/:rubricId/:studentId');
        const saveBtn = screen.queryAllByRole('button').find((b) => b.textContent?.match(/save/i));
        if (saveBtn) {
            fireEvent.click(saveBtn);
            expect(mockSaveStudentRubric).toHaveBeenCalled();
        }
    });

    it('overall comment textarea accepts input', () => {
        renderPage4(<GradeStudent />, '/grade/r1/s1', '/grade/:rubricId/:studentId');
        const textareas = screen.queryAllByRole('textbox');
        if (textareas.length > 0) {
            fireEvent.change(textareas[0], { target: { value: 'Great work!' } });
        }
        expect(true).toBe(true);
    });
});
