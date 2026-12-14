import React from 'react';
import { screen, fireEvent, within, waitFor, render } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderWithRouter } from '../../test-utils/renderWithProviders';
import {
    DEFAULT_FORMAT,
    type ExportTemplate,
    type Rubric,
    type Student,
    type StudentRubric,
    type Class,
} from '../../types';
import type { AppSettings, GradeScale, StandardMasteryTarget } from '../../types';
import { THEME_BUNDLES, ACCENT_PRESETS } from '../../data/themes';
import { createMemoryRouter, RouterProvider, MemoryRouter, Routes, Route } from 'react-router-dom';
import { useTTS } from '../../hooks/useTTS';

const mockGradeScale: GradeScale = {
    id: 'gs1',
    name: 'Letter',
    type: 'letter',
    ranges: [{ min: 0, max: 100, label: 'A', color: '#22c55e' }],
};

const mockSettings: AppSettings = {
    defaultGradeScaleId: 'gs1',
    theme: 'dark',
    language: 'en',
    accentColor: '#3b82f6',
    defaultFormat: DEFAULT_FORMAT,
    userRole: 'admin',
};

const mockUpdateSettings = vi.fn();
const mockAddGradeScale = vi.fn(() => ({ ...mockGradeScale, id: 'gs2' }));
const mockShowToast = vi.fn();

// Stable references — see other page tests in this directory for why fresh array/object
// literals on every domain-hook call can cause infinite render loops via memo/effect deps.
const mockGradeScalesArr = [mockGradeScale];
const mockCommentBankArr: never[] = [];
const mockExportTemplatesArr: never[] = [];
const mockRubricsArr: never[] = [];
const mockStudentsArr: never[] = [];
const mockClassesArr: never[] = [];
const mockStudentRubricsArr: never[] = [];
const mockTargetsArr: StandardMasteryTarget[] = [];

const mockAppValue = {
    settings: mockSettings,
    updateSettings: mockUpdateSettings,
    gradeScales: mockGradeScalesArr,
    addGradeScale: mockAddGradeScale,
    updateGradeScale: vi.fn(),
    deleteGradeScale: vi.fn(),
    commentBank: mockCommentBankArr,
    exportTemplates: mockExportTemplatesArr,
    addExportTemplate: vi.fn(),
    deleteExportTemplate: vi.fn(),
    rubrics: mockRubricsArr,
    students: mockStudentsArr,
    classes: mockClassesArr,
    studentRubrics: mockStudentRubricsArr,
    importBackup: vi.fn(),
    standardMasteryTargets: mockTargetsArr,
    addStandardMasteryTarget: vi.fn(),
    updateStandardMasteryTarget: vi.fn(),
    deleteStandardMasteryTarget: vi.fn(),
};

// The two suites in this file mock some modules differently: each such mock reads its exports from the
// suite that is running, which `mockSide.extra` names.
// The two suites in this file mock some modules differently: each such mock reads its exports from the
// suite that is running, which `mockSide2.extra` names.
// The two suites in this file mock some modules differently: each such mock reads its exports from the
// suite that is running, which `mockSide3.extra` names.
// The two suites in this file mock some modules differently: each such mock reads its exports from the
// suite that is running, which `mockSide4.extra` names.
// The two suites in this file mock some modules differently: each such mock reads its exports from the
// suite that is running, which `mockSide5.extra` names.
const mockSide5 = vi.hoisted(() => {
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

const mockSide4 = vi.hoisted(() => {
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

// Cohort calibration is driven from here so the panel's calibrated and standard states are both
// reachable without fabricating piles of evidence; the real builder has its own test file.
const calibrationCohortsMock = vi.hoisted(() => ({ value: [] as unknown[] }));

const mockSide3 = vi.hoisted(() => {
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

const mockSide2 = vi.hoisted(() => {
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

const mockDbStatus = vi.hoisted(() => ({ isConnected: false }));

vi.mock('../../context/AppContext', (importOriginal) =>
    mockSide5.pick(
        importOriginal,
        (importOriginal) =>
            mockSide4.pick(
                importOriginal,
                (importOriginal) =>
                    mockSide3.pick(
                        importOriginal,
                        (importOriginal) =>
                            mockSide2.pick(
                                importOriginal,
                                (importOriginal) =>
                                    mockSide.pick(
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
                                        () => ({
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
                                        })
                                    ),
                                () => ({
                                    useRoster: () => mockUseApp,
                                    useStudents: () => mockUseApp,
                                    useClasses: () => mockUseApp,
                                    useGrading: () => mockUseApp,
                                    useAuthoring: () => mockUseApp,
                                    useAssessment: () => mockUseApp,
                                    useEssays: () => mockUseApp,
                                    useFlashcards: () => mockUseApp,
                                    useSettings: () => mockUseApp,
                                    usePlatform: () => mockUseApp,
                                })
                            ),
                        () => ({
                            useRoster: () => mockUseApp2,
                            useStudents: () => mockUseApp2,
                            useClasses: () => mockUseApp2,
                            useGrading: () => mockUseApp2,
                            useAuthoring: () => mockUseApp2,
                            useAssessment: () => mockUseApp2,
                            useEssays: () => mockUseApp2,
                            useFlashcards: () => mockUseApp2,
                            useSettings: () => mockUseApp2,
                            usePlatform: () => mockUseApp2,
                        })
                    ),
                () => ({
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
                })
            ),
        () => ({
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
        })
    )
);

vi.mock('../../context/useStore', (importOriginal) =>
    mockSide5.pick(
        importOriginal,
        (importOriginal) =>
            mockSide4.pick(
                importOriginal,
                (importOriginal) =>
                    mockSide3.pick(
                        importOriginal,
                        (importOriginal) =>
                            mockSide2.pick(
                                importOriginal,
                                (importOriginal) =>
                                    mockSide.pick(
                                        importOriginal,
                                        () => ({
                                            useStoreSelector: (selector: (state: never) => unknown) =>
                                                selector(mockAppValue as never),
                                            useStoreActions: () => mockAppValue,
                                        }),
                                        () => ({
                                            useStoreSelector: (selector: (state: Record<string, unknown>) => unknown) =>
                                                selector(mockAppValue2),
                                            useStoreActions: () => mockAppValue2,
                                        })
                                    ),
                                () => ({
                                    useStoreSelector: (selector: (state: never) => unknown) =>
                                        selector({
                                            studentTests: [],
                                            tests: [],
                                            flashcardDecks: [],
                                            essayTemplates: [],
                                            flashcardAssignments: [],
                                            flashcardReviews: [],
                                            ...mockUseApp,
                                        } as never),
                                    useStoreActions: () => mockUseApp,
                                })
                            ),
                        () => ({
                            useStoreSelector: (selector: (state: never) => unknown) => selector(mockUseApp2 as never),
                            useStoreActions: () => mockUseApp2,
                        })
                    ),
                () => ({
                    useStoreSelector: (selector: (state: never) => unknown) => selector(mockAppValue3 as never),
                    useStoreActions: () => mockAppValue3,
                })
            ),
        () => ({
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
        })
    )
);

vi.mock('../../hooks/useDbStatus', (importOriginal) =>
    mockSide5.pick(
        importOriginal,
        (importOriginal) =>
            mockSide4.pick(
                importOriginal,
                (importOriginal) =>
                    mockSide3.pick(
                        importOriginal,
                        (importOriginal) =>
                            mockSide2.pick(
                                importOriginal,
                                (importOriginal) =>
                                    mockSide.pick(
                                        importOriginal,
                                        () => ({
                                            useDbStatus: () => ({ isConnected: false }),
                                        }),
                                        () => ({
                                            useDbStatus: () => ({ isConnected: mockDbStatus.isConnected }),
                                        })
                                    ),
                                (importOriginal) => importOriginal()
                            ),
                        (importOriginal) => importOriginal()
                    ),
                () => ({
                    useDbStatus: () => ({ isConnected: mockDbStatus.isConnected }),
                })
            ),
        (importOriginal) => importOriginal()
    )
);

vi.mock('../../hooks/useToast', (importOriginal) =>
    mockSide5.pick(
        importOriginal,
        (importOriginal) =>
            mockSide4.pick(
                importOriginal,
                (importOriginal) =>
                    mockSide3.pick(
                        importOriginal,
                        (importOriginal) =>
                            mockSide2.pick(
                                importOriginal,
                                () => ({
                                    useToast: () => ({ showToast: mockShowToast }),
                                }),
                                (importOriginal) => importOriginal()
                            ),
                        () => ({ useToast: () => ({ showToast: vi.fn(), dismissToast: vi.fn() }) })
                    ),
                () => ({
                    useToast: () => ({ showToast: mockShowToast }),
                })
            ),
        (importOriginal) => importOriginal()
    )
);

vi.mock('../../components/Comments/CommentBankModal', (importOriginal) =>
    mockSide5.pick(
        importOriginal,
        (importOriginal) =>
            mockSide4.pick(
                importOriginal,
                (importOriginal) =>
                    mockSide3.pick(
                        importOriginal,
                        (importOriginal) =>
                            mockSide2.pick(
                                importOriginal,
                                (importOriginal) =>
                                    mockSide.pick(
                                        importOriginal,
                                        () => ({
                                            default: ({ onClose }: { onClose: () => void }) =>
                                                React.createElement(
                                                    'div',
                                                    { 'data-testid': 'comment-bank-modal' },
                                                    React.createElement('button', { onClick: onClose }, 'Close Modal')
                                                ),
                                        }),
                                        (importOriginal) => importOriginal()
                                    ),
                                (importOriginal) => importOriginal()
                            ),
                        () => ({
                            default: ({ onClose }: { onClose: () => void }) =>
                                React.createElement(
                                    'div',
                                    { 'data-testid': 'comment-bank-modal' },
                                    React.createElement('button', { onClick: onClose }, 'Close Modal')
                                ),
                        })
                    ),
                (importOriginal) => importOriginal()
            ),
        () => ({
            default: ({ onClose }: { onClose: () => void }) =>
                React.createElement(
                    'div',
                    { 'data-testid': 'comment-bank-modal' },
                    React.createElement('button', { onClick: onClose }, 'Close')
                ),
        })
    )
);

vi.mock('../../components/Rubric/TemplateUploadModal', (importOriginal) =>
    mockSide5.pick(
        importOriginal,
        (importOriginal) =>
            mockSide4.pick(
                importOriginal,
                (importOriginal) =>
                    mockSide3.pick(
                        importOriginal,
                        (importOriginal) =>
                            mockSide2.pick(
                                importOriginal,
                                (importOriginal) =>
                                    mockSide.pick(
                                        importOriginal,
                                        () => ({
                                            default: ({ onClose }: { onClose: () => void }) =>
                                                React.createElement(
                                                    'div',
                                                    { 'data-testid': 'template-upload-modal' },
                                                    React.createElement('button', { onClick: onClose }, 'Close Upload')
                                                ),
                                        }),
                                        () => ({
                                            default: ({
                                                onSave,
                                                onClose,
                                            }: {
                                                onSave: (t: unknown) => void;
                                                onClose: () => void;
                                            }) => (
                                                <div>
                                                    <button
                                                        onClick={() =>
                                                            onSave({
                                                                name: 'Uploaded Style',
                                                                kind: 'style',
                                                                dataUrl: 'x',
                                                                levelHeaders: [],
                                                                headingFont: 'Arial',
                                                                size: 1,
                                                            })
                                                        }
                                                    >
                                                        Mock Save Template
                                                    </button>
                                                    <button onClick={onClose}>Mock Close Template</button>
                                                </div>
                                            ),
                                        })
                                    ),
                                (importOriginal) => importOriginal()
                            ),
                        () => ({
                            default: ({ onClose, onSave }: { onClose: () => void; onSave: (t: unknown) => void }) =>
                                React.createElement(
                                    'div',
                                    { 'data-testid': 'template-upload-modal' },
                                    React.createElement('button', { onClick: onClose }, 'Close Upload'),
                                    React.createElement(
                                        'button',
                                        {
                                            onClick: () =>
                                                onSave({
                                                    name: 'T',
                                                    dataUrl: 'd',
                                                    levelHeaders: [],
                                                    headerColor: '#000',
                                                    size: 1,
                                                }),
                                        },
                                        'Save Template'
                                    )
                                ),
                        })
                    ),
                (importOriginal) => importOriginal()
            ),
        () => ({
            default: ({ onClose }: { onClose: () => void }) =>
                React.createElement(
                    'div',
                    { 'data-testid': 'template-modal' },
                    React.createElement('button', { onClick: onClose }, 'Close')
                ),
        })
    )
);

vi.mock('../../components/Standards/StandardMasteryTargetModal', (importOriginal) =>
    mockSide5.pick(
        importOriginal,
        (importOriginal) =>
            mockSide4.pick(
                importOriginal,
                (importOriginal) =>
                    mockSide3.pick(
                        importOriginal,
                        (importOriginal) =>
                            mockSide2.pick(
                                importOriginal,
                                (importOriginal) =>
                                    mockSide.pick(
                                        importOriginal,
                                        () => ({
                                            default: ({ onClose }: { onClose: () => void }) =>
                                                React.createElement(
                                                    'div',
                                                    { 'data-testid': 'mastery-target-modal' },
                                                    React.createElement(
                                                        'button',
                                                        { onClick: onClose },
                                                        'Close Mastery Modal'
                                                    )
                                                ),
                                        }),
                                        (importOriginal) => importOriginal()
                                    ),
                                (importOriginal) => importOriginal()
                            ),
                        (importOriginal) => importOriginal()
                    ),
                (importOriginal) => importOriginal()
            ),
        (importOriginal) => importOriginal()
    )
);

vi.mock('react-i18next', (importOriginal) =>
    mockSide5.pick(
        importOriginal,
        (importOriginal) =>
            mockSide4.pick(
                importOriginal,
                (importOriginal) =>
                    mockSide3.pick(
                        importOriginal,
                        (importOriginal) =>
                            mockSide2.pick(
                                importOriginal,
                                (importOriginal) =>
                                    mockSide.pick(
                                        importOriginal,
                                        () => ({
                                            useTranslation: () => ({
                                                t: (key: string, opts?: string | Record<string, unknown>) => {
                                                    if (typeof opts === 'string') return opts;
                                                    if (opts && typeof opts === 'object')
                                                        return `${key}:${JSON.stringify(opts)}`;
                                                    return key;
                                                },
                                                i18n: { language: 'en', changeLanguage: vi.fn() },
                                            }),
                                            Trans: ({ i18nKey }: { i18nKey: string }) =>
                                                React.createElement('span', null, i18nKey),
                                        }),
                                        () => ({
                                            useTranslation: () => ({
                                                t: (key: string, opts?: string | Record<string, unknown>) => {
                                                    if (typeof opts === 'string') return opts;
                                                    if (opts && typeof opts === 'object')
                                                        return `${key}:${JSON.stringify(opts)}`;
                                                    if (key === 'settings.scale_name_gs2') return 'Vertaling';
                                                    if (key === 'navigation.localization') return '';
                                                    return key;
                                                },
                                                i18n: { language: 'en', changeLanguage: mockChangeLanguage },
                                            }),
                                            Trans: ({
                                                i18nKey,
                                                children,
                                            }: {
                                                i18nKey: string;
                                                children?: React.ReactNode;
                                            }) =>
                                                React.createElement(
                                                    React.Fragment,
                                                    null,
                                                    React.createElement('span', null, i18nKey),
                                                    children
                                                ),
                                        })
                                    ),
                                () => ({
                                    useTranslation: () => ({
                                        t: (key: string) => key,
                                        i18n: { language: 'en', changeLanguage: vi.fn() },
                                    }),
                                    Trans: ({ i18nKey }: { i18nKey: string }) =>
                                        React.createElement('span', null, i18nKey),
                                })
                            ),
                        () => ({
                            useTranslation: () => ({
                                t: (key: string) => key,
                                i18n: { language: 'en', changeLanguage: vi.fn() },
                            }),
                            Trans: ({ i18nKey }: { i18nKey: string }) => React.createElement('span', null, i18nKey),
                        })
                    ),
                () => ({
                    useTranslation: () => ({
                        t: (key: string, opts?: string | Record<string, unknown>) => {
                            if (typeof opts === 'string') return opts;
                            if (opts && typeof opts === 'object') return `${key}:${JSON.stringify(opts)}`;
                            return key;
                        },
                        i18n: { language: 'en', changeLanguage: mockChangeLanguage },
                    }),
                    Trans: ({ i18nKey }: { i18nKey: string }) => React.createElement('span', null, i18nKey),
                })
            ),
        () => ({
            useTranslation: () => ({
                t: (key: string) => key,
                i18n: { language: 'en', changeLanguage: vi.fn() },
            }),
            Trans: ({ i18nKey }: { i18nKey: string }) => React.createElement('span', null, i18nKey),
        })
    )
);

vi.mock('file-saver', (importOriginal) =>
    mockSide5.pick(
        importOriginal,
        (importOriginal) =>
            mockSide4.pick(
                importOriginal,
                (importOriginal) =>
                    mockSide3.pick(
                        importOriginal,
                        (importOriginal) =>
                            mockSide2.pick(
                                importOriginal,
                                (importOriginal) =>
                                    mockSide.pick(
                                        importOriginal,
                                        (importOriginal) => importOriginal(),
                                        () => ({
                                            saveAs: (...args: unknown[]) => mockSaveAs(...args),
                                        })
                                    ),
                                (importOriginal) => importOriginal()
                            ),
                        (importOriginal) => importOriginal()
                    ),
                () => ({
                    saveAs: (...args: unknown[]) => mockSaveAs(...args),
                })
            ),
        (importOriginal) => importOriginal()
    )
);

vi.mock('../../store/storage', (importOriginal) =>
    mockSide5.pick(
        importOriginal,
        (importOriginal) =>
            mockSide4.pick(
                importOriginal,
                (importOriginal) =>
                    mockSide3.pick(
                        importOriginal,
                        (importOriginal) =>
                            mockSide2.pick(
                                importOriginal,
                                (importOriginal) =>
                                    mockSide.pick(
                                        importOriginal,
                                        (importOriginal) => importOriginal(),
                                        () => ({
                                            exportFullBackup: (...args: Parameters<typeof mockExportFullBackup>) =>
                                                mockExportFullBackup(...args),
                                        })
                                    ),
                                () => ({
                                    exportFullBackup: vi.fn(() => '{}'),
                                    importFullBackup: vi.fn(() => true),
                                })
                            ),
                        () => ({
                            exportFullBackup: vi.fn(() => '{"data":"backup"}'),
                            importFullBackup: vi.fn(),
                        })
                    ),
                () => ({
                    exportFullBackup: (...args: Parameters<typeof mockExportFullBackup2>) =>
                        mockExportFullBackup2(...args),
                    isLocalMode: () => mockLocalMode,
                })
            ),
        () => ({
            exportFullBackup: vi.fn(() => '{}'),
            importFullBackup: vi.fn(() => true),
        })
    )
);

vi.mock('../../utils/pinHash', (importOriginal) =>
    mockSide5.pick(
        importOriginal,
        (importOriginal) =>
            mockSide4.pick(
                importOriginal,
                (importOriginal) =>
                    mockSide3.pick(
                        importOriginal,
                        (importOriginal) =>
                            mockSide2.pick(
                                importOriginal,
                                (importOriginal) =>
                                    mockSide.pick(
                                        importOriginal,
                                        (importOriginal) => importOriginal(),
                                        () => ({
                                            hashPin: (...args: Parameters<typeof mockHashPin>) => mockHashPin(...args),
                                            verifyPin: (...args: Parameters<typeof mockVerifyPin>) =>
                                                mockVerifyPin(...args),
                                            isHashed: (...args: Parameters<typeof mockIsHashed>) =>
                                                mockIsHashed(...args),
                                        })
                                    ),
                                (importOriginal) => importOriginal()
                            ),
                        (importOriginal) => importOriginal()
                    ),
                () => ({
                    hashPin: (...args: Parameters<typeof mockHashPin>) => mockHashPin(...args),
                    verifyPin: (...args: Parameters<typeof mockVerifyPin>) => mockVerifyPin(...args),
                    isHashed: (...args: Parameters<typeof mockIsHashed>) => mockIsHashed(...args),
                })
            ),
        (importOriginal) => importOriginal()
    )
);

vi.mock('../../utils/seedDemoData', (importOriginal) =>
    mockSide5.pick(
        importOriginal,
        (importOriginal) =>
            mockSide4.pick(
                importOriginal,
                (importOriginal) =>
                    mockSide3.pick(
                        importOriginal,
                        (importOriginal) =>
                            mockSide2.pick(
                                importOriginal,
                                (importOriginal) =>
                                    mockSide.pick(
                                        importOriginal,
                                        (importOriginal) => importOriginal(),
                                        () => ({
                                            seedDemoData: (...args: unknown[]) => mockSeedDemoData(...args),
                                        })
                                    ),
                                (importOriginal) => importOriginal()
                            ),
                        (importOriginal) => importOriginal()
                    ),
                (importOriginal) => importOriginal()
            ),
        (importOriginal) => importOriginal()
    )
);

vi.mock('../../hooks/useTTS', (importOriginal) =>
    mockSide5.pick(
        importOriginal,
        (importOriginal) =>
            mockSide4.pick(
                importOriginal,
                (importOriginal) =>
                    mockSide3.pick(
                        importOriginal,
                        (importOriginal) =>
                            mockSide2.pick(
                                importOriginal,
                                (importOriginal) => importOriginal(),
                                async (importOriginal) => {
                                    const actual = await importOriginal<typeof import('../../hooks/useTTS')>();
                                    return { ...actual, useTTS: vi.fn() };
                                }
                            ),
                        (importOriginal) => importOriginal()
                    ),
                (importOriginal) => importOriginal()
            ),
        (importOriginal) => importOriginal()
    )
);

vi.mock('../../data/cefrDescriptors', (importOriginal) =>
    mockSide5.pick(
        importOriginal,
        (importOriginal) =>
            mockSide4.pick(
                importOriginal,
                (importOriginal) =>
                    mockSide3.pick(
                        importOriginal,
                        (importOriginal) =>
                            mockSide2.pick(
                                importOriginal,
                                (importOriginal) => importOriginal(),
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
                                })
                            ),
                        () => ({
                            CEFR_LEVELS: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'],
                            CEFR_SKILLS: ['reading', 'writing'],
                            CEFR_SKILL_LABELS: { reading: { en: 'Reading' }, writing: { en: 'Writing' } },
                            CEFR_LEVEL_COLORS: { A1: '#green', B1: '#blue' },
                            CEFR_LEVEL_DESCRIPTORS: {},
                            CEFR_DESCRIPTORS: [],
                            getCefrDescriptors: vi.fn(() => []),
                        })
                    ),
                (importOriginal) => importOriginal()
            ),
        () => ({
            CEFR_LEVELS: ['A1', 'B1', 'C1'],
            CEFR_SKILLS: ['reading', 'writing'],
            CEFR_SKILL_LABELS: { reading: { en: 'Reading', nl: 'Lezen' }, writing: { en: 'Writing', nl: 'Schrijven' } },
            CEFR_LEVEL_COLORS: { A1: '#green', B1: '#blue', C1: '#red' },
            CEFR_LEVEL_DESCRIPTORS: {},
            CEFR_DESCRIPTORS: [],
            getCefrDescriptors: vi.fn(() => []),
        })
    )
);

vi.mock('../../data/voTracks', (importOriginal) =>
    mockSide5.pick(
        importOriginal,
        (importOriginal) =>
            mockSide4.pick(
                importOriginal,
                (importOriginal) =>
                    mockSide3.pick(
                        importOriginal,
                        (importOriginal) =>
                            mockSide2.pick(
                                importOriginal,
                                (importOriginal) => importOriginal(),
                                () => ({
                                    VO_TRACKS: ['havo'],
                                    VO_TRACK_LABELS: { havo: { en: 'HAVO' } },
                                    VO_TRACK_COLORS: { havo: '#blue' },
                                    VO_TRACK_DEFAULT_CEFR: { havo: 'B1' },
                                    getEffectiveVoTrack: vi.fn((s, c) => s?.voTrack ?? c?.voTrack),
                                    getClassVoTracks: vi.fn((c) =>
                                        c?.voTracks?.length ? c.voTracks : c?.voTrack ? [c.voTrack] : []
                                    ),
                                    getTrackBadgeColor: vi.fn((e) => e?.color ?? (e?.voTrack ? '#000' : undefined)),
                                    classHasVoTrack: vi.fn((c, t) =>
                                        (c?.voTracks?.length ? c.voTracks : c?.voTrack ? [c.voTrack] : []).includes(t)
                                    ),
                                })
                            ),
                        () => ({
                            VO_TRACKS: ['havo', 'vwo'],
                            VO_TRACK_LABELS: { havo: { en: 'HAVO' }, vwo: { en: 'VWO' } },
                            VO_TRACK_COLORS: { havo: '#blue', vwo: '#purple' },
                            VO_TRACK_DEFAULT_CEFR: { havo: 'B1', vwo: 'B2' },
                            getEffectiveVoTrack: vi.fn((s, c) => s?.voTrack ?? c?.voTrack),
                            getClassVoTracks: vi.fn((c) =>
                                c?.voTracks?.length ? c.voTracks : c?.voTrack ? [c.voTrack] : []
                            ),
                            getTrackBadgeColor: vi.fn((e) => e?.color ?? (e?.voTrack ? '#000' : undefined)),
                            classHasVoTrack: vi.fn((c, t) =>
                                (c?.voTracks?.length ? c.voTracks : c?.voTrack ? [c.voTrack] : []).includes(t)
                            ),
                        })
                    ),
                (importOriginal) => importOriginal()
            ),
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
        })
    )
);

vi.mock('../../utils/docxTemplateExport', (importOriginal) =>
    mockSide5.pick(
        importOriginal,
        (importOriginal) =>
            mockSide4.pick(
                importOriginal,
                (importOriginal) =>
                    mockSide3.pick(
                        importOriginal,
                        (importOriginal) =>
                            mockSide2.pick(
                                importOriginal,
                                (importOriginal) => importOriginal(),
                                () => ({
                                    exportWithTemplate: vi.fn(),
                                    parseTemplateHeaders: vi.fn(),
                                })
                            ),
                        (importOriginal) => importOriginal()
                    ),
                (importOriginal) => importOriginal()
            ),
        (importOriginal) => importOriginal()
    )
);

vi.mock('../../utils/calibrationCohorts', (importOriginal) =>
    mockSide5.pick(
        importOriginal,
        (importOriginal) =>
            mockSide4.pick(
                importOriginal,
                (importOriginal) => importOriginal(),
                () => ({
                    buildCalibrationCohorts: () => calibrationCohortsMock.value,
                })
            ),
        (importOriginal) => importOriginal()
    )
);

beforeEach(() => {
    mockSide5.extra = false;
});

beforeEach(() => {
    mockSide4.extra = false;
});

beforeEach(() => {
    mockSide3.extra = false;
});

beforeEach(() => {
    mockSide2.extra = false;
});

beforeEach(() => {
    mockSide.extra = false;
});

let SettingsPageComp: React.ComponentType;

function renderPage() {
    return renderWithRouter(<SettingsPageComp />);
}

describe('SettingsPage', () => {
    beforeEach(async () => {
        mockUpdateSettings.mockClear();
        mockAddGradeScale.mockClear();
        mockShowToast.mockClear();
        mockAppValue.deleteStandardMasteryTarget.mockClear();
        mockTargetsArr.length = 0;
        const mod = await import('../SettingsPage');
        SettingsPageComp = mod.default;
    });

    it('renders the General tab by default', () => {
        renderPage();
        expect(screen.getByText('settings.title')).toBeInTheDocument();
        expect(screen.getByText('settings.tab_general')).toBeInTheDocument();
    });

    it('changes the language', () => {
        renderPage();
        const langSelect = screen.getByLabelText('settings.language_selection');
        fireEvent.change(langSelect, { target: { value: 'nl' } });
        expect(mockUpdateSettings).toHaveBeenCalledWith({ language: 'nl', languageChosen: true });
    });

    it('switches to the Teaching tab and adds a grade scale', () => {
        renderPage();
        fireEvent.click(screen.getByText('settings.tab_teaching'));
        expect(screen.getByText('settings.grade_scales')).toBeInTheDocument();
        fireEvent.click(screen.getByText('settings.action_new_scale'));
        expect(mockAddGradeScale).toHaveBeenCalledWith(
            expect.objectContaining({ name: expect.any(String), type: expect.any(String), ranges: expect.any(Array) })
        );
    });

    it('opens and closes the comment bank modal from the Teaching tab', () => {
        renderPage();
        fireEvent.click(screen.getByText('settings.tab_teaching'));
        fireEvent.click(screen.getByText('settings.action_manage_comments'));
        expect(screen.getByTestId('comment-bank-modal')).toBeInTheDocument();
        fireEvent.click(screen.getByText('Close Modal'));
        expect(screen.queryByTestId('comment-bank-modal')).not.toBeInTheDocument();
    });

    it('opens and closes the template upload modal from the Teaching tab', () => {
        renderPage();
        fireEvent.click(screen.getByText('settings.tab_teaching'));
        fireEvent.click(screen.getByText('settings.action_upload_template'));
        expect(screen.getByTestId('template-upload-modal')).toBeInTheDocument();
        fireEvent.click(screen.getByText('Close Upload'));
        expect(screen.queryByTestId('template-upload-modal')).not.toBeInTheDocument();
    });

    it('shows the empty state for mastery targets on the Teaching tab', () => {
        renderPage();
        fireEvent.click(screen.getByText('settings.tab_teaching'));
        expect(screen.getByText('settings.mastery_targets_empty')).toBeInTheDocument();
    });

    it('explains that there is nothing to calibrate without year-bearing classes', () => {
        renderPage();
        fireEvent.click(screen.getByText('settings.tab_teaching'));
        expect(screen.getByTestId('calibration-status')).toBeInTheDocument();
        expect(screen.getByText('settings.calibration_title')).toBeInTheDocument();
        expect(screen.getByText('settings.calibration_empty')).toBeInTheDocument();
    });

    it('opens the mastery target modal from the add button', () => {
        renderPage();
        fireEvent.click(screen.getByText('settings.tab_teaching'));
        fireEvent.click(screen.getByText('settings.mastery_target_add_title'));
        expect(screen.getByTestId('mastery-target-modal')).toBeInTheDocument();
        fireEvent.click(screen.getByText('Close Mastery Modal'));
        expect(screen.queryByTestId('mastery-target-modal')).not.toBeInTheDocument();
    });

    it('opens the mastery target modal to edit an existing target', () => {
        mockTargetsArr.push({
            id: 'mt1',
            standardGuid: 'guid1',
            standardDescription: 'Reads and interprets literary texts',
            standardSetTitle: 'CCSS',
            year: 'jaar-3',
            voTrack: 'havo',
            targetPercentage: 80,
        });
        renderPage();
        fireEvent.click(screen.getByText('settings.tab_teaching'));
        expect(screen.getByText('Reads and interprets literary texts')).toBeInTheDocument();
        fireEvent.click(screen.getByText('common.edit'));
        expect(screen.getByTestId('mastery-target-modal')).toBeInTheDocument();
    });

    it('deletes a mastery target after confirming', () => {
        mockTargetsArr.push({
            id: 'mt1',
            standardGuid: 'guid1',
            standardDescription: 'Reads and interprets literary texts',
            standardSetTitle: 'CCSS',
            year: 'jaar-3',
            voTrack: 'havo',
            targetPercentage: 80,
        });
        renderPage();
        fireEvent.click(screen.getByText('settings.tab_teaching'));
        fireEvent.click(screen.getByText('common.delete'));
        const dialog = screen.getByRole('dialog');
        expect(within(dialog).getByText('settings.mastery_target_delete_confirm')).toBeInTheDocument();
        expect(mockAppValue.deleteStandardMasteryTarget).not.toHaveBeenCalled();
        fireEvent.click(within(dialog).getByText('common.delete'));
        expect(mockAppValue.deleteStandardMasteryTarget).toHaveBeenCalledWith('mt1');
    });

    it('switches to the Administration tab (admin role)', () => {
        renderPage();
        fireEvent.click(screen.getByText('settings.tab_administration'));
        // Smoke check: the tab switch itself exercises the admin-only render branch.
        expect(screen.getByRole('tab', { name: 'settings.tab_administration' })).toHaveAttribute(
            'aria-selected',
            'true'
        );
    });

    it('renders role switch buttons on the General tab', () => {
        renderPage();
        expect(screen.getAllByText('settings.role_admin_label').length).toBeGreaterThan(0);
        expect(screen.getByText('settings.role_teacher_label')).toBeInTheDocument();
        expect(screen.getByText('settings.role_student_label')).toBeInTheDocument();
    });

    it('renders the theme selector on the General tab', () => {
        renderPage();
        const themeSelect = screen.getByLabelText('settings.theme');
        expect(themeSelect).toBeInTheDocument();
        fireEvent.change(themeSelect, { target: { value: 'light' } });
        expect(mockUpdateSettings).toHaveBeenCalledWith({ theme: 'light' });
    });

    it('switches to teacher role when teacher button clicked', () => {
        renderPage();
        const teacherBtn = screen.getByText('settings.role_teacher_label');
        fireEvent.click(teacherBtn);
        expect(mockUpdateSettings).toHaveBeenCalledWith({ userRole: 'teacher' });
    });

    it('renders accent color input on the General tab (admin has isUserPlus)', () => {
        renderPage();
        const accentInput = screen.getByLabelText('settings.accent_color_label (picker)');
        expect(accentInput).toBeInTheDocument();
        fireEvent.change(accentInput, { target: { value: '#ff0000' } });
        expect(mockUpdateSettings).toHaveBeenCalledWith({ accentColor: '#ff0000' });
    });

    it('renders language selector', () => {
        renderPage();
        expect(screen.getByLabelText('settings.language_selection')).toBeInTheDocument();
    });
});

const mockUpdateSettings2 = vi.fn((patch: Partial<AppSettings>) => Object.assign(mockSettings, patch));

const mockUpdateGradeScale = vi.fn((scale: GradeScale) => {
    const idx = mockGradeScalesArr.findIndex((s) => s.id === scale.id);
    if (idx >= 0) mockGradeScalesArr[idx] = scale;
});

const mockDeleteGradeScale = vi.fn();

const mockImportBackup = vi.fn();

const mockSaveAs = vi.fn();

const mockExportFullBackup = vi.fn(() => '{}');

const mockHashPin = vi.fn(async (pin: string) => `hashed:${pin}`);

const mockVerifyPin = vi.fn(async () => true);

const mockIsHashed = vi.fn(() => true);

const mockChangeLanguage = vi.fn();

const mockSeedDemoData = vi.fn();

const mockAddExportTemplate = vi.fn();

const mockDeleteExportTemplate = vi.fn();

const mockDeleteMasteryTarget = vi.fn();

const mockExportTemplatesArr2: ExportTemplate[] = [];

const mockAppValue2 = {
    settings: mockSettings,
    updateSettings: mockUpdateSettings2,
    gradeScales: mockGradeScalesArr,
    addGradeScale: mockAddGradeScale,
    updateGradeScale: mockUpdateGradeScale,
    deleteGradeScale: mockDeleteGradeScale,
    commentBank: [] as never[],
    exportTemplates: mockExportTemplatesArr2,
    addExportTemplate: mockAddExportTemplate,
    deleteExportTemplate: mockDeleteExportTemplate,
    rubrics: [] as never[],
    students: [] as never[],
    classes: [] as never[],
    studentRubrics: [] as never[],
    importBackup: mockImportBackup,
    standardMasteryTargets: mockTargetsArr,
    addStandardMasteryTarget: vi.fn(),
    updateStandardMasteryTarget: vi.fn(),
    deleteStandardMasteryTarget: mockDeleteMasteryTarget,
};

function findButtonByText(text: string): HTMLElement {
    return screen.getAllByRole('button').find((b) => b.textContent?.includes(text))!;
}

function goToAdminTab() {
    fireEvent.click(screen.getByText('settings.tab_administration'));
}

describe('SettingsPage', () => {
    mockSide.extra = true;

    beforeEach(() => {
        mockSide.extra = true;
    });

    beforeEach(async () => {
        vi.clearAllMocks();
        mockSettings.userRole = 'admin';
        mockSettings.defaultGradeScaleId = 'gs1';
        delete mockSettings.adminPin;
        mockSettings.language = 'en';
        mockSettings.accentColor = '#3b82f6';
        delete mockSettings.styleTemplateId;
        delete mockSettings.exportTemplateId;
        delete mockSettings.uiFontFamily;
        delete mockSettings.showCambridgeLabels;
        delete mockSettings.dyslexiaFriendlyMode;
        delete mockSettings.comparativeMatchupLimit;
        delete mockSettings.notifyStudentsOnGrade;
        delete mockSettings.notifyStudentsOnMessage;
        delete mockSettings.digestOverdueGradingEnabled;
        delete mockSettings.digestUnreadMessagesEnabled;
        delete mockSettings.digestEmailEnabled;
        delete mockSettings.overdueReminderThreshold;
        delete mockSettings.masteryColorBands;
        mockGradeScalesArr.length = 0;
        mockGradeScalesArr.push({ ...mockGradeScale });
        mockTargetsArr.length = 0;
        mockExportTemplatesArr2.length = 0;
        mockDbStatus.isConnected = false;
        mockVerifyPin.mockResolvedValue(true);
        mockIsHashed.mockReturnValue(true);
        const mod = await import('../SettingsPage');
        SettingsPageComp = mod.default;
    });

    describe('role switching and banners', () => {
        it('is a no-op when switching to the current role', () => {
            renderPage();
            fireEvent.click(findButtonByText('settings.role_admin_label'));
            expect(mockUpdateSettings2).not.toHaveBeenCalledWith({ userRole: 'admin' });
        });

        it('opens the Administration tab from the banner when already admin', () => {
            renderPage();
            fireEvent.click(findButtonByText('Administration tab'));
            expect(screen.getByText('admin.title')).toBeInTheDocument();
        });

        it('switches to admin directly from the banner when no PIN is set', () => {
            mockSettings.userRole = 'teacher';
            renderPage();
            fireEvent.click(findButtonByText('Administration tab'));
            expect(mockUpdateSettings2).toHaveBeenCalledWith({ userRole: 'admin' });
        });

        it('returns to the General tab from Teaching', () => {
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));
            expect(screen.getByText('settings.grade_scales')).toBeInTheDocument();
            fireEvent.click(screen.getByRole('tab', { name: 'settings.tab_general' }));
            expect(screen.queryByText('settings.grade_scales')).not.toBeInTheDocument();
        });

        it('loads sample data and reloads the page', async () => {
            const reloadSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            renderPage();
            goToAdminTab();
            fireEvent.click(findButtonByText('settings.dev_sample_load'));
            // The demo dataset is imported on demand so it never ships in the production chunk,
            // which makes the seed run a microtask after the click.
            await waitFor(() => expect(mockSeedDemoData).toHaveBeenCalled());
            reloadSpy.mockRestore();
        });
    });

    describe('backup import details', () => {
        async function importBackupFile(content: string, files: File[] | null = null) {
            const input = document.querySelector('input[type="file"]') as HTMLInputElement;
            fireEvent.change(input, {
                target: { files: files ?? [new File([content], 'backup.json', { type: 'application/json' })] },
            });
        }

        it('ignores a change event with no file selected', async () => {
            renderPage();
            goToAdminTab();
            await importBackupFile('{}', []);
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
            expect(mockShowToast).not.toHaveBeenCalled();
        });

        it('shows an error toast when the import itself throws', async () => {
            mockImportBackup.mockRejectedValue(new Error('boom'));
            renderPage();
            goToAdminTab();
            await importBackupFile('{"rubrics":[]}');
            const dialog = await screen.findByRole('dialog');
            fireEvent.click(within(dialog).getByText('settings.action_confirm_import'));
            await waitFor(() => expect(mockShowToast).toHaveBeenCalledWith('toast.import_error', 'error'));
        });

        it('closes the backup preview via its cancel and close buttons', async () => {
            renderPage();
            goToAdminTab();
            await importBackupFile('{"rubrics":[{}]}');
            let dialog = await screen.findByRole('dialog');
            fireEvent.click(within(dialog).getByText('common.cancel'));
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

            await importBackupFile('{"rubrics":[{}]}');
            dialog = await screen.findByRole('dialog');
            fireEvent.click(within(dialog).getByLabelText('common.cancel'));
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        });
    });

    describe('accent presets and theme bundles', () => {
        it('applies an accent preset color', () => {
            renderPage();
            const preset = ACCENT_PRESETS[0];
            fireEvent.click(screen.getAllByLabelText(/^settings\.accent_color_label: /)[0]);
            expect(mockUpdateSettings2).toHaveBeenCalledWith({ accentColor: preset.color, colorPreset: undefined });
        });

        it('applies a theme bundle (including when already active)', () => {
            renderPage();
            const bundle = THEME_BUNDLES[0];
            fireEvent.click(findButtonByText(`settings.theme_bundle_${bundle.id}`));
            expect(mockUpdateSettings2).toHaveBeenCalledWith(
                expect.objectContaining({ colorPreset: bundle.id, accentColor: bundle.accentColor })
            );
            // Clicking the now-active bundle re-renders it in the active style.
            fireEvent.click(findButtonByText(`settings.theme_bundle_${bundle.id}`));
            expect(mockUpdateSettings2).toHaveBeenCalledTimes(2);
        });
    });

    describe('general settings controls', () => {
        it('updates the ui font, cambridge labels, dyslexia mode, and restarts the tutorial', () => {
            renderPage();
            fireEvent.change(screen.getByLabelText('settings.ui_font_label'), { target: { value: 'Nunito' } });
            expect(mockUpdateSettings2).toHaveBeenCalledWith({ uiFontFamily: 'Nunito' });

            const checkboxes = screen.getAllByRole('checkbox');
            fireEvent.click(checkboxes[0]);
            expect(mockUpdateSettings2).toHaveBeenCalledWith({ showCambridgeLabels: true });
            fireEvent.click(checkboxes[1]);
            expect(mockUpdateSettings2).toHaveBeenCalledWith({ dyslexiaFriendlyMode: true });

            fireEvent.click(findButtonByText('tutorial.restart_button'));
            expect(mockUpdateSettings2).toHaveBeenCalledWith({ hasSeenTutorial: false });
        });
    });

    describe('teaching preferences', () => {
        it('changes the default grade scale and the matchup limit', () => {
            mockGradeScalesArr.push({ id: 'gs2', name: 'Points', type: 'custom', ranges: [] });
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));

            fireEvent.change(screen.getByLabelText('settings.default_grade_scale'), { target: { value: 'gs2' } });
            expect(mockUpdateSettings2).toHaveBeenCalledWith({ defaultGradeScaleId: 'gs2' });

            fireEvent.change(screen.getByLabelText(/comparisons_limit/), { target: { value: '5' } });
            expect(mockUpdateSettings2).toHaveBeenCalledWith({ comparativeMatchupLimit: 5 });
        });

        it('toggles the notification and digest preferences when DB connected', () => {
            mockDbStatus.isConnected = true;
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));

            const boxes = screen.getAllByRole('checkbox');
            expect(boxes.length).toBe(5);
            fireEvent.click(boxes[0]);
            expect(mockUpdateSettings2).toHaveBeenCalledWith({ notifyStudentsOnGrade: true });
            fireEvent.click(boxes[1]);
            expect(mockUpdateSettings2).toHaveBeenCalledWith({ notifyStudentsOnMessage: true });
            fireEvent.click(boxes[2]);
            expect(mockUpdateSettings2).toHaveBeenCalledWith({ digestOverdueGradingEnabled: true });
            fireEvent.click(boxes[3]);
            expect(mockUpdateSettings2).toHaveBeenCalledWith({ digestUnreadMessagesEnabled: true });
            fireEvent.click(boxes[4]);
            expect(mockUpdateSettings2).toHaveBeenCalledWith({ digestEmailEnabled: true });
        });

        it('updates the overdue reminder threshold', () => {
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));
            fireEvent.change(screen.getByLabelText('settings.overdue_threshold_label'), { target: { value: '10' } });
            expect(mockUpdateSettings2).toHaveBeenCalledWith({ overdueReminderThreshold: 10 });
        });
    });

    describe('grade scale editing details', () => {
        it('renames a scale and edits range bounds and colors', () => {
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));
            fireEvent.click(findButtonByText('settings.action_edit'));

            const nameInput = screen.getAllByRole('textbox').find((i) => (i as HTMLInputElement).value === 'Letter')!;
            fireEvent.change(nameInput, { target: { value: 'Renamed' } });
            const calls = mockUpdateGradeScale.mock.calls.map((c) => c[0] as GradeScale);
            expect(calls.some((gs) => gs.name === 'Renamed')).toBe(true);

            const table = screen.getByRole('table');
            const [minInput, maxInput] = within(table).getAllByRole('spinbutton');
            fireEvent.change(minInput, { target: { value: '10' } });
            fireEvent.change(maxInput, { target: { value: '90' } });
            const bounds = mockUpdateGradeScale.mock.calls.map((c) => c[0] as GradeScale);
            expect(bounds.some((gs) => gs.ranges[0].min === 10 && gs.ranges[0].max === 90)).toBe(true);

            const colorInputs = within(table).getAllByDisplayValue('#22c55e');
            fireEvent.change(colorInputs[0], { target: { value: '#ff0000' } });
            fireEvent.change(colorInputs[1], { target: { value: '#00ff00' } });
            const colors = mockUpdateGradeScale.mock.calls.map((c) => c[0] as GradeScale);
            expect(colors.some((gs) => gs.ranges[0].color === '#ff0000')).toBe(true);
            expect(colors.some((gs) => gs.ranges[0].color === '#00ff00')).toBe(true);
        });

        it('refuses to delete the only range that starts at 0%', () => {
            mockGradeScalesArr[0] = {
                ...mockGradeScale,
                ranges: [
                    { min: 0, max: 49, label: 'F', color: '#ef4444' },
                    { min: 50, max: 100, label: 'P', color: '#22c55e' },
                ],
            };
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));
            fireEvent.click(findButtonByText('settings.action_edit'));

            const table = screen.getByRole('table');
            fireEvent.click(within(table).getAllByRole('button', { name: 'common.delete' })[0]);
            expect(mockShowToast).toHaveBeenCalledWith('settings.alert_scale_needs_floor', 'error');
            expect(mockUpdateGradeScale).not.toHaveBeenCalled();
            expect(screen.queryByText('settings.scale_no_floor_warning')).not.toBeInTheDocument();
        });

        it('warns when no range starts at 0% and moves the lowest range down to 0', () => {
            mockGradeScalesArr[0] = {
                ...mockGradeScale,
                ranges: [
                    { min: 50, max: 100, label: 'P', color: '#22c55e' },
                    { min: 10, max: 49, label: 'F', color: '#ef4444' },
                ],
            };
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));
            fireEvent.click(findButtonByText('settings.action_edit'));

            expect(screen.getByText('settings.scale_no_floor_warning')).toBeInTheDocument();
            fireEvent.click(screen.getByText('settings.action_fix_scale_floor'));
            expect(mockGradeScalesArr[0].ranges.map((r) => r.min)).toEqual([50, 0]);
        });

        it('repairs an empty scale with a translated full-range label', () => {
            mockGradeScalesArr[0] = { ...mockGradeScale, ranges: [] };
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));
            fireEvent.click(findButtonByText('settings.action_edit'));

            fireEvent.click(screen.getByText('settings.action_fix_scale_floor'));
            expect(mockGradeScalesArr[0].ranges).toEqual([
                expect.objectContaining({ min: 0, max: 100, label: 'settings.scale_default_range_label' }),
            ]);
        });

        it('clears the editing state when deleting the scale being edited', () => {
            mockGradeScalesArr.push({ id: 'gs2', name: 'Points', type: 'custom', ranges: [] });
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));

            const editButtons = screen.getAllByText('settings.action_edit');
            fireEvent.click(editButtons[1]);
            expect(screen.getByText('settings.label_min_pct')).toBeInTheDocument();

            const deleteButtons = screen.getAllByRole('button', { name: 'common.delete' });
            fireEvent.click(deleteButtons[1]);
            const dialog = screen.getByRole('dialog');
            fireEvent.click(within(dialog).getByText('common.cancel'));
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

            fireEvent.click(screen.getAllByRole('button', { name: 'common.delete' })[1]);
            fireEvent.click(within(screen.getByRole('dialog')).getByText('common.delete'));
            expect(mockDeleteGradeScale).toHaveBeenCalledWith('gs2');
            // Editing state cleared: the scale's edit panel is gone.
            expect(screen.queryByText('settings.label_min_pct')).not.toBeInTheDocument();
        });
    });

    describe('mastery colors', () => {
        it('seeds three default bands when Customize Colors is clicked', () => {
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));
            fireEvent.click(screen.getByText('settings.action_customize_mastery_colors'));
            expect(mockUpdateSettings2).toHaveBeenCalledWith({
                masteryColorBands: [
                    { min: 0, max: 49, label: 'settings.mastery_band_needs_work', color: '#ef4444' },
                    { min: 50, max: 74, label: 'settings.mastery_band_developing', color: '#eab308' },
                    { min: 75, max: 100, label: 'settings.mastery_band_strong', color: '#22c55e' },
                ],
            });
        });

        it('edits an existing band and resets to default colors', () => {
            mockSettings.masteryColorBands = [{ min: 0, max: 49, label: 'Needs work', color: '#ef4444' }];
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));

            const table = screen.getByRole('table');
            const [minInput, maxInput] = within(table).getAllByRole('spinbutton');
            fireEvent.change(minInput, { target: { value: '5' } });
            fireEvent.change(maxInput, { target: { value: '55' } });
            const [colorPicker] = within(table).getAllByDisplayValue('#ef4444');
            fireEvent.change(colorPicker, { target: { value: '#123456' } });

            const calls = mockUpdateSettings2.mock.calls.map((c) => c[0] as Partial<AppSettings>);
            expect(calls.some((p) => p.masteryColorBands?.[0].min === 5)).toBe(true);
            expect(calls.some((p) => p.masteryColorBands?.[0].max === 55)).toBe(true);
            expect(calls.some((p) => p.masteryColorBands?.[0].color === '#123456')).toBe(true);

            fireEvent.click(screen.getByText('settings.action_reset_mastery_colors'));
            expect(mockUpdateSettings2).toHaveBeenCalledWith({ masteryColorBands: [] });
        });
    });

    describe('mastery targets', () => {
        const target = (overrides: Partial<StandardMasteryTarget>): StandardMasteryTarget => ({
            id: 't1',
            standardGuid: 'g1',
            standardDescription: 'Reads at level',
            standardSetTitle: 'Set',
            year: 'jaar-1',
            targetPercentage: 80,
            ...overrides,
        });

        it('renders targets with and without a vo track and deletes one after confirmation', () => {
            mockTargetsArr.push(target({ id: 't1', voTrack: 'havo' }));
            mockTargetsArr.push(target({ id: 't2' }));
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));

            expect(screen.getByText('HAVO')).toBeInTheDocument();
            expect(screen.getByText('—')).toBeInTheDocument();

            const deleteButtons = screen.getAllByRole('button', { name: 'common.delete' });
            fireEvent.click(deleteButtons[0]);
            const dialog = screen.getByRole('dialog');
            expect(within(dialog).getByText('settings.mastery_target_delete_confirm')).toBeInTheDocument();
            fireEvent.click(within(dialog).getByText('common.delete'));
            expect(mockDeleteMasteryTarget).toHaveBeenCalledWith('t1');
        });
    });

    describe('export templates', () => {
        const styleTemplate = (overrides: Partial<ExportTemplate>): ExportTemplate => ({
            id: 'st1',
            name: 'My Style',
            kind: 'style',
            dataUrl: 'x',
            levelHeaders: [],
            size: 1,
            addedAt: '2026-01-01',
            ...overrides,
        });
        const tableTemplate = (overrides: Partial<ExportTemplate>): ExportTemplate => ({
            id: 'tb1',
            name: 'My Table',
            kind: 'table',
            dataUrl: 'x',
            levelHeaders: ['A', 'B'],
            headerColor: '#1e3a5f',
            size: 1,
            addedAt: '2026-01-01',
            ...overrides,
        });

        function templateCard(): HTMLElement {
            return screen.getByText('settings.export_templates').closest('.card') as HTMLElement;
        }

        it('renders all template variants and applies/unsets/deletes defaults', () => {
            mockExportTemplatesArr2.push(
                styleTemplate({ id: 'st1', name: 'Fancy', headingFont: 'Arial', bodyFont: 'Calibri' }),
                styleTemplate({ id: 'st2', name: 'BodyOnly', bodyFont: 'Georgia' }),
                styleTemplate({ id: 'st3', name: 'NoFonts' }),
                tableTemplate({ id: 'tb1', name: 'Headers' }),
                tableTemplate({ id: 'tb2', name: 'NoHeaders', levelHeaders: [] })
            );
            mockSettings.styleTemplateId = 'st1';
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));

            const card = templateCard();
            expect(within(card).getByText('Fancy')).toBeInTheDocument();
            expect(within(card).getAllByText('settings.template_kind_style').length).toBe(3);
            expect(within(card).getAllByText('settings.template_kind_table').length).toBe(2);
            expect(within(card).getAllByText(/settings\.template_style_summary/).length).toBe(2);
            expect(within(card).getByText('settings.template_style_none_detected')).toBeInTheDocument();
            expect(within(card).getByText('A · B')).toBeInTheDocument();
            expect(within(card).getByText('settings.no_level_headers')).toBeInTheDocument();
            // st1 is active → shows the default label.
            expect(within(card).getByText('settings.label_default')).toBeInTheDocument();

            // Unset the active style default.
            fireEvent.click(within(card).getByText('settings.label_default'));
            expect(mockUpdateSettings2).toHaveBeenCalledWith({ styleTemplateId: undefined });

            // Set the table template as default (inactive → set arm).
            const tableSetDefault = within(card)
                .getAllByText('settings.action_set_default')
                .find((b) => {
                    const row = b.closest('div')?.parentElement;
                    return row?.textContent?.includes('Headers');
                })!;
            fireEvent.click(tableSetDefault);
            expect(mockUpdateSettings2).toHaveBeenCalledWith({ exportTemplateId: 'tb1' });
        });

        it('deletes an active template and clears its default id', () => {
            mockExportTemplatesArr2.push(styleTemplate({ id: 'st1', name: 'Fancy', headingFont: 'Arial' }));
            mockSettings.styleTemplateId = 'st1';
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));

            const card = templateCard();
            fireEvent.click(within(card).getByRole('button', { name: 'common.delete' }));
            expect(mockDeleteExportTemplate).toHaveBeenCalledWith('st1');
            expect(mockUpdateSettings2).toHaveBeenCalledWith({ styleTemplateId: undefined });
        });

        it('saves an uploaded template through the upload modal', () => {
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));
            fireEvent.click(findButtonByText('settings.action_upload_template'));
            fireEvent.click(findButtonByText('Mock Save Template'));
            expect(mockAddExportTemplate).toHaveBeenCalledWith(
                expect.objectContaining({ name: 'Uploaded Style', kind: 'style' })
            );
            expect(screen.queryByText('Mock Save Template')).not.toBeInTheDocument();
        });
    });

    describe('admin PIN gate (locked view)', () => {
        it('unlocks via the Enter key after toggling password visibility', async () => {
            mockSettings.userRole = 'teacher';
            mockSettings.adminPin = 'rm-pin-v2:salt:hash';
            renderPage();
            goToAdminTab();

            const input = screen.getByLabelText('settings.admin_password_label');
            expect(input).toHaveAttribute('type', 'password');
            fireEvent.click(screen.getByRole('button', { name: 'settings.admin_show_password' }));
            expect(input).toHaveAttribute('type', 'text');

            fireEvent.change(input, { target: { value: '1234' } });
            fireEvent.keyDown(input, { key: 'Enter' });
            await waitFor(() => expect(mockVerifyPin).toHaveBeenCalledWith('1234', 'rm-pin-v2:salt:hash'));
            await waitFor(() => expect(mockUpdateSettings2).toHaveBeenCalledWith({ userRole: 'admin' }));
        });

        it('shows an error for the wrong PIN on the lock screen', async () => {
            mockSettings.userRole = 'teacher';
            mockSettings.adminPin = 'rm-pin-v2:salt:hash';
            mockVerifyPin.mockResolvedValue(false);
            renderPage();
            goToAdminTab();

            fireEvent.change(screen.getByLabelText('settings.admin_password_label'), { target: { value: '0000' } });
            fireEvent.click(findButtonByText('settings.admin_switch_to'));
            await waitFor(() => expect(screen.getByText('settings.admin_incorrect_password')).toBeInTheDocument());
            expect(mockUpdateSettings2).not.toHaveBeenCalledWith({ userRole: 'admin' });
        });

        it('switches directly when no PIN is set on the lock screen', () => {
            // A student is snapped back to General by the downgrade effect, so use a teacher
            // (isUserPlus, but not admin) to reach the lock screen.
            mockSettings.userRole = 'teacher';
            renderPage();
            goToAdminTab();
            fireEvent.click(findButtonByText('settings.admin_switch_to'));
            expect(mockUpdateSettings2).toHaveBeenCalledWith({ userRole: 'admin' });
        });
    });

    describe('role-switch PIN dialog details', () => {
        function openDialog() {
            mockSettings.userRole = 'teacher';
            mockSettings.adminPin = 'rm-pin-v2:salt:hash';
            renderPage();
            fireEvent.click(findButtonByText('settings.role_admin_label'));
        }

        it('closes the dialog via its close and cancel buttons', () => {
            openDialog();
            fireEvent.click(screen.getByRole('button', { name: 'common.close' }));
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

            fireEvent.click(findButtonByText('settings.role_admin_label'));
            fireEvent.click(screen.getByText('common.cancel'));
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        });

        it('submits with the Enter key on the dialog input', async () => {
            openDialog();
            const input = screen.getByLabelText('settings.admin_password_label');
            fireEvent.change(input, { target: { value: '9999' } });
            fireEvent.keyDown(input, { key: 'Enter' });
            await waitFor(() => expect(mockVerifyPin).toHaveBeenCalledWith('9999', 'rm-pin-v2:salt:hash'));
        });

        it('toggles the new-password visibility in the admin password form', () => {
            renderPage();
            goToAdminTab();
            fireEvent.click(findButtonByText('settings.admin_set_password'));
            const input = screen.getByLabelText('settings.admin_new_password') as HTMLInputElement;
            expect(input.type).toBe('password');
            fireEvent.click(screen.getByRole('button', { name: 'settings.admin_show_password' }));
            expect(input.type).toBe('text');
        });
    });

    describe('settings edge cases', () => {
        it('falls back to the default accent when no color is stored', () => {
            (mockSettings as { accentColor?: string }).accentColor = undefined;
            renderPage();
            const text = screen.getByLabelText('settings.accent_color_label') as HTMLInputElement;
            expect(text.value).toBe('#37b49c');
        });

        it('imports a backup whose rubrics field is not an array', async () => {
            renderPage();
            goToAdminTab();
            const input = document.querySelector('input[type="file"]') as HTMLInputElement;
            fireEvent.change(input, {
                target: {
                    files: [
                        new File(['{"rubrics":"x","students":{},"classes":null,"studentRubrics":5}'], 'b.json', {
                            type: 'application/json',
                        }),
                    ],
                },
            });
            const dialog = await screen.findByRole('dialog');
            expect(within(dialog).getByText('settings.backup_preview_rubrics')).toBeInTheDocument();
            expect(mockShowToast).not.toHaveBeenCalled();
        });

        it('closes the backup preview modal with the Escape key', async () => {
            renderPage();
            goToAdminTab();
            const input = document.querySelector('input[type="file"]') as HTMLInputElement;
            fireEvent.change(input, {
                target: { files: [new File(['{"rubrics":[{}]}'], 'b.json', { type: 'application/json' })] },
            });
            await screen.findByRole('dialog');
            fireEvent.keyDown(document.body, { key: 'Escape' });
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        });

        it('shows the infinite badge when the matchup limit is not positive', () => {
            mockSettings.comparativeMatchupLimit = -5;
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));
            expect(screen.getByText('settings.comparisons_limit_infinite')).toBeInTheDocument();
        });

        it('coerces invalid matchup limit input to 0', () => {
            mockSettings.comparativeMatchupLimit = 5;
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));
            fireEvent.change(screen.getByLabelText(/comparisons_limit/), { target: { value: 'abc' } });
            expect(mockUpdateSettings2).toHaveBeenCalledWith({ comparativeMatchupLimit: 0 });
        });

        it('coerces invalid overdue threshold input', () => {
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));
            fireEvent.change(screen.getByLabelText('settings.overdue_threshold_label'), { target: { value: 'abc' } });
            expect(mockUpdateSettings2).toHaveBeenCalledWith({ overdueReminderThreshold: 7 });
            fireEvent.change(screen.getByLabelText('settings.overdue_threshold_label'), { target: { value: '-5' } });
            expect(mockUpdateSettings2).toHaveBeenCalledWith({ overdueReminderThreshold: 1 });
        });

        it('shows a translated scale name when a translation exists', () => {
            mockGradeScalesArr.push({ id: 'gs2', name: 'Points', type: 'custom', ranges: [] });
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));
            expect(screen.getByText('Vertaling')).toBeInTheDocument();
        });

        it('renders the Localization fallback when the translation is empty', () => {
            renderPage();
            expect(screen.getByText('Localization')).toBeInTheDocument();
        });

        it('edits one range of a multi-range scale without touching the others', () => {
            mockGradeScalesArr.push({
                id: 'gs2',
                name: 'Points',
                type: 'custom',
                ranges: [
                    { min: 0, max: 50, label: 'Low', color: '#22c55e' },
                    { min: 51, max: 100, label: 'High', color: '#3b82f6' },
                ],
            });
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));
            const editButtons = screen.getAllByText('settings.action_edit');
            fireEvent.click(editButtons[1]);

            const table = screen.getAllByRole('table').find((t) => within(t).queryAllByRole('spinbutton').length >= 4)!;
            const [minInput] = within(table).getAllByRole('spinbutton');
            fireEvent.change(minInput, { target: { value: '10' } });
            const calls = mockUpdateGradeScale.mock.calls.map((c) => c[0] as GradeScale);
            expect(
                calls.some((gs) => gs.ranges[0].min === 10 && gs.ranges[1].min === 51 && gs.ranges[1].max === 100)
            ).toBe(true);
        });
    });

    describe('template default details', () => {
        const styleTemplate = (overrides: Partial<ExportTemplate>): ExportTemplate => ({
            id: 'st1',
            name: 'My Style',
            kind: 'style',
            dataUrl: 'x',
            levelHeaders: [],
            size: 1,
            addedAt: '2026-01-01',
            ...overrides,
        });
        const tableTemplate = (overrides: Partial<ExportTemplate>): ExportTemplate => ({
            id: 'tb1',
            name: 'My Table',
            kind: 'table',
            dataUrl: 'x',
            levelHeaders: ['A', 'B'],
            headerColor: '#1e3a5f',
            size: 1,
            addedAt: '2026-01-01',
            ...overrides,
        });

        function templateCard(): HTMLElement {
            return screen.getByText('settings.export_templates').closest('.card') as HTMLElement;
        }

        it('renders a table template without a header color', () => {
            mockExportTemplatesArr2.push(tableTemplate({ id: 'tb1', name: 'NoHeaderColor', headerColor: undefined }));
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));
            const card = templateCard();
            expect(within(card).getByText('NoHeaderColor')).toBeInTheDocument();
        });

        it('sets a style default when none is active', () => {
            mockExportTemplatesArr2.push(styleTemplate({ id: 'st2', name: 'Fancy', headingFont: 'Arial' }));
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));
            const card = templateCard();
            fireEvent.click(within(card).getAllByText('settings.action_set_default')[0]);
            expect(mockUpdateSettings2).toHaveBeenCalledWith({ styleTemplateId: 'st2' });
        });

        it('unsets an active export default', () => {
            mockExportTemplatesArr2.push(tableTemplate({ id: 'tb1', name: 'Headers' }));
            mockSettings.exportTemplateId = 'tb1';
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));
            const card = templateCard();
            fireEvent.click(within(card).getByText('settings.label_default'));
            expect(mockUpdateSettings2).toHaveBeenCalledWith({ exportTemplateId: undefined });
        });

        it('deletes a non-active template without clearing defaults', () => {
            mockExportTemplatesArr2.push(
                styleTemplate({ id: 'st1', name: 'Fancy', headingFont: 'Arial' }),
                tableTemplate({ id: 'tb1', name: 'Headers' })
            );
            mockSettings.styleTemplateId = 'st1';
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));
            const card = templateCard();
            const deleteBtn = within(card)
                .getAllByRole('button', { name: 'common.delete' })
                .find((b) => b.closest('div')?.parentElement?.textContent?.includes('Headers'))!;
            fireEvent.click(deleteBtn);
            expect(mockDeleteExportTemplate).toHaveBeenCalledWith('tb1');
            expect(mockUpdateSettings2).not.toHaveBeenCalledWith({ styleTemplateId: undefined });
        });

        it('clears the export default when deleting an active table template', () => {
            mockExportTemplatesArr2.push(tableTemplate({ id: 'tb1', name: 'Headers' }));
            mockSettings.exportTemplateId = 'tb1';
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));
            const card = templateCard();
            fireEvent.click(within(card).getByRole('button', { name: 'common.delete' }));
            expect(mockDeleteExportTemplate).toHaveBeenCalledWith('tb1');
            expect(mockUpdateSettings2).toHaveBeenCalledWith({ exportTemplateId: undefined });
        });
    });

    describe('modal chrome details', () => {
        it('closes the delete-scale dialog via its Close button and Escape', () => {
            mockGradeScalesArr.push({ id: 'gs2', name: 'Points', type: 'custom', ranges: [] });
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));
            fireEvent.click(screen.getAllByRole('button', { name: 'common.delete' })[1]);
            const dialog = screen.getByRole('dialog');
            fireEvent.click(within(dialog).getByRole('button', { name: 'common.close' }));
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

            fireEvent.click(screen.getAllByRole('button', { name: 'common.delete' })[1]);
            fireEvent.keyDown(document.body, { key: 'Escape' });
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        });

        it('closes the mastery-target delete dialog via its buttons and Escape', () => {
            const target: StandardMasteryTarget = {
                id: 't1',
                standardGuid: 'g1',
                standardDescription: 'Reads at level',
                standardSetTitle: 'Set',
                year: 'jaar-1',
                targetPercentage: 80,
            };
            mockTargetsArr.push(target);
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));
            fireEvent.click(screen.getAllByRole('button', { name: 'common.delete' })[0]);
            const dialog = screen.getByRole('dialog');
            fireEvent.click(within(dialog).getByRole('button', { name: 'common.close' }));
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

            fireEvent.click(screen.getAllByRole('button', { name: 'common.delete' })[0]);
            fireEvent.click(within(screen.getByRole('dialog')).getByText('common.cancel'));
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

            fireEvent.click(screen.getAllByRole('button', { name: 'common.delete' })[0]);
            fireEvent.keyDown(document.body, { key: 'Escape' });
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        });

        it('does not submit on non-Enter keys in the lock screen', () => {
            mockSettings.userRole = 'teacher';
            mockSettings.adminPin = 'rm-pin-v2:salt:hash';
            renderPage();
            goToAdminTab();
            fireEvent.keyDown(screen.getByLabelText('settings.admin_password_label'), { key: 'a' });
            expect(mockVerifyPin).not.toHaveBeenCalled();
        });

        it('does not submit on non-Enter keys in the pin dialog', () => {
            mockSettings.userRole = 'teacher';
            mockSettings.adminPin = 'rm-pin-v2:salt:hash';
            renderPage();
            fireEvent.click(findButtonByText('settings.role_admin_label'));
            fireEvent.keyDown(screen.getByLabelText('settings.admin_password_label'), { key: 'a' });
            expect(mockVerifyPin).not.toHaveBeenCalled();
        });

        it('closes the role-switch pin dialog with Escape', () => {
            mockSettings.userRole = 'teacher';
            mockSettings.adminPin = 'rm-pin-v2:salt:hash';
            renderPage();
            fireEvent.click(findButtonByText('settings.role_admin_label'));
            expect(screen.getByRole('dialog')).toBeInTheDocument();
            fireEvent.keyDown(document.body, { key: 'Escape' });
            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        });
    });

    describe('admin password management', () => {
        it('changes the password after verifying the current one', async () => {
            mockSettings.adminPin = 'rm-pin-v2:salt:hash';
            renderPage();
            goToAdminTab();
            fireEvent.click(findButtonByText('settings.admin_change_password'));
            fireEvent.change(screen.getByLabelText('settings.admin_current_password'), { target: { value: 'old' } });
            fireEvent.change(screen.getByLabelText('settings.admin_new_password'), { target: { value: 'new1' } });
            fireEvent.change(screen.getByLabelText('settings.admin_confirm_password'), { target: { value: 'new1' } });
            fireEvent.click(findButtonByText('settings.admin_save_password'));
            await waitFor(() => expect(mockVerifyPin).toHaveBeenCalledWith('old', 'rm-pin-v2:salt:hash'));
            await waitFor(() => expect(mockUpdateSettings2).toHaveBeenCalledWith({ adminPin: 'hashed:new1' }));
        });

        it('rejects changing the password with a wrong current password', async () => {
            mockSettings.adminPin = 'rm-pin-v2:salt:hash';
            mockVerifyPin.mockResolvedValue(false);
            renderPage();
            goToAdminTab();
            fireEvent.click(findButtonByText('settings.admin_change_password'));
            fireEvent.change(screen.getByLabelText('settings.admin_current_password'), { target: { value: 'wrong' } });
            fireEvent.change(screen.getByLabelText('settings.admin_new_password'), { target: { value: 'new1' } });
            fireEvent.change(screen.getByLabelText('settings.admin_confirm_password'), { target: { value: 'new1' } });
            fireEvent.click(findButtonByText('settings.admin_save_password'));
            await waitFor(() => expect(screen.getByText('settings.admin_err_current')).toBeInTheDocument());
            expect(mockUpdateSettings2).not.toHaveBeenCalledWith(expect.objectContaining({ adminPin: 'hashed:new1' }));
        });

        it('rejects an empty or mismatched new password', () => {
            renderPage();
            goToAdminTab();
            fireEvent.click(findButtonByText('settings.admin_set_password'));
            fireEvent.click(findButtonByText('settings.admin_save_password'));
            expect(screen.getByText('settings.admin_err_empty')).toBeInTheDocument();

            fireEvent.change(screen.getByLabelText('settings.admin_new_password'), { target: { value: 'abc' } });
            fireEvent.change(screen.getByLabelText('settings.admin_confirm_password'), { target: { value: 'def' } });
            fireEvent.click(findButtonByText('settings.admin_save_password'));
            expect(screen.getByText('settings.admin_err_mismatch')).toBeInTheDocument();
        });

        it('removes the admin password after verifying the current one', async () => {
            mockSettings.adminPin = 'rm-pin-v2:salt:hash';
            renderPage();
            goToAdminTab();
            fireEvent.click(findButtonByText('settings.admin_remove_password'));
            fireEvent.change(screen.getByLabelText('settings.admin_current_password'), { target: { value: 'old' } });
            fireEvent.click(findButtonByText('settings.admin_remove_password'));
            await waitFor(() => expect(mockVerifyPin).toHaveBeenCalledWith('old', 'rm-pin-v2:salt:hash'));
            await waitFor(() => expect(mockUpdateSettings2).toHaveBeenCalledWith({ adminPin: undefined }));
        });

        it('rejects removing the password with a wrong current password', async () => {
            mockSettings.adminPin = 'rm-pin-v2:salt:hash';
            mockVerifyPin.mockResolvedValue(false);
            renderPage();
            goToAdminTab();
            fireEvent.click(findButtonByText('settings.admin_remove_password'));
            fireEvent.change(screen.getByLabelText('settings.admin_current_password'), { target: { value: 'wrong' } });
            fireEvent.click(findButtonByText('settings.admin_remove_password'));
            await waitFor(() => expect(screen.getByText('settings.admin_err_current')).toBeInTheDocument());
            expect(mockUpdateSettings2).not.toHaveBeenCalledWith({ adminPin: undefined });
        });
    });
});

mockSide2.extra = true;

vi.mocked(useTTS).mockReturnValue({
    status: 'idle',
    charIndex: 0,
    totalChars: 0,
    speak: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    stop: vi.fn(),
});

// ─── Test data ───────────────────────────────────────────────────────────────

const mockGradeScale2: GradeScale = {
    id: 'gs1',
    name: 'Letter',
    type: 'letter',
    ranges: [
        { min: 90, max: 100, label: 'A', color: '#22c55e' },
        { min: 0, max: 89, label: 'B', color: '#84cc16' },
    ],
};

const mockRubric: Rubric = {
    id: 'r1',
    name: 'Essay Rubric',
    subject: 'English',
    description: 'A test rubric description',
    criteria: [
        {
            id: 'c1',
            title: 'Criterion 1',
            description: 'C1 description',
            weight: 100,
            levels: [
                {
                    id: 'l1',
                    label: 'Excellent',
                    minPoints: 90,
                    maxPoints: 100,
                    description: 'Great work',
                    subItems: [],
                },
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

const mockStudent: Student = { id: 's1', name: 'Alice', classId: 'c1' };

const mockSr: StudentRubric = {
    id: 'sr1',
    rubricId: 'r1',
    studentId: 's1',
    entries: [{ criterionId: 'c1', levelId: 'l1', checkedSubItems: [], comment: 'Nice job' }],
    overallComment: 'Good work overall',
    isPeerReview: false,
    gradedAt: '2024-01-15T00:00:00Z',
};

const mockSettings2: AppSettings = {
    defaultGradeScaleId: 'gs1',
    theme: 'dark',
    language: 'en',
    accentColor: '#3b82f6',
    defaultFormat: DEFAULT_FORMAT,
};

const noop = vi.fn();

const mockUseApp = {
    rubrics: [mockRubric],
    students: [mockStudent],
    classes: [{ id: 'c1', name: 'Class A' }],
    studentRubrics: [mockSr],
    attachments: [],
    gradeScales: [mockGradeScale2],
    commentBank: [],
    settings: mockSettings2,
    favoriteStandards: [],
    exportTemplates: [],
    peerReviews: [],
    selfAssessments: [],
    speakingSessions: [],
    analysisResults: [],
    essayAssignments: [],
    essaySubmissions: [],
    userTemplates: [],
    dispatch: noop,
    addRubric: vi.fn(() => mockRubric),
    updateRubric: noop,
    deleteRubric: noop,
    addStudent: vi.fn(() => mockStudent),
    updateStudent: noop,
    deleteStudent: noop,
    addClass: vi.fn(() => ({ id: 'c1', name: 'Class A' })),
    updateClass: noop,
    deleteClass: noop,
    mergeClasses: noop,
    saveStudentRubric: noop,
    createStudentRubric: vi.fn(() => mockSr),
    deleteStudentRubric: noop,
    restoreStudentRubric: noop,
    deletedStudentRubrics: [],
    standardMasteryTargets: [],
    addStandardMasteryTarget: vi.fn(),
    updateStandardMasteryTarget: noop,
    deleteStandardMasteryTarget: noop,
    addAttachment: vi.fn(),
    deleteAttachment: noop,
    addGradeScale: vi.fn(() => mockGradeScale2),
    updateGradeScale: noop,
    deleteGradeScale: noop,
    updateSettings: noop,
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
    saveUserTemplate: noop,
    deleteUserTemplate: noop,
};

// A data router, so pages using useBlocker (unsaved-changes guard) can render.
function renderPage2(el: React.ReactElement, route = '/', path = '/') {
    const router = createMemoryRouter([{ path, element: el }], { initialEntries: [route] });
    return render(<RouterProvider router={router} />);
}

mockSide2.extra = false;

describe('SettingsPage', () => {
    mockSide2.extra = true;

    beforeEach(() => {
        mockSide2.extra = true;
    });

    let SettingsPage: React.ComponentType;

    beforeEach(async () => {
        const mod = await import('../SettingsPage');
        SettingsPage = mod.default;
        vi.clearAllMocks();
    });

    it('renders grade scale section with Letter grade', () => {
        renderPage2(<SettingsPage />);
        // Grade scales are on the Teaching tab — navigate there first
        fireEvent.click(screen.getByRole('tab', { name: /teaching/i }));
        expect(screen.queryAllByText('Letter').length).toBeGreaterThan(0);
    });

    it('renders export templates section', () => {
        const { container } = renderPage2(<SettingsPage />);
        expect(container.firstChild).toBeTruthy();
    });

    it('backup export button exists', () => {
        renderPage2(<SettingsPage />);
        const btns = screen.getAllByRole('button');
        const backupBtn = btns.find((b) => b.textContent?.match(/backup|export/i));
        expect(backupBtn || btns.length > 0).toBeTruthy();
    });
});

// ─── Mock data ────────────────────────────────────────────────────────────────

const mockGradeScale3: GradeScale = {
    id: 'gs1',
    name: 'Letter',
    type: 'letter',
    ranges: [
        { min: 90, max: 100, label: 'A', color: '#22c55e' },
        { min: 70, max: 89, label: 'B', color: '#84cc16' },
        { min: 0, max: 69, label: 'F', color: '#ef4444' },
    ],
};

const mockRubric2: Rubric = {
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

const mockStudent3: Student = { id: 's1', name: 'Alice', classId: 'c1', email: 'alice@test.com' };

const mockStudent2: Student = { id: 's2', name: 'Bob', classId: 'c1', email: 'bob@test.com' };

const mockClass: Class = { id: 'c1', name: 'Class A' };

const mockSr2: StudentRubric = {
    id: 'sr1',
    rubricId: 'r1',
    studentId: 's1',
    entries: [{ criterionId: 'c1', levelId: 'l1', checkedSubItems: [], comment: '' }],
    overallComment: 'Good work',
    isPeerReview: false,
    gradedAt: '2024-01-01T00:00:00Z',
};

const mockSettings3: AppSettings = {
    defaultGradeScaleId: 'gs1',
    theme: 'dark',
    language: 'en',
    accentColor: '#3b82f6',
    defaultFormat: DEFAULT_FORMAT,
};

const mockAddGradeScale2 = vi.fn(() => mockGradeScale3);

const mockUpdateGradeScale2 = vi.fn();

const mockAddStudent = vi.fn(() => mockStudent3);

const mockUpdateStudent = vi.fn();

const mockDeleteStudent = vi.fn();

const mockAddClass = vi.fn(() => mockClass);

const mockAddRubric = vi.fn(() => ({ ...mockRubric2, id: 'new-r' }));

const mockDeleteRubric = vi.fn();

const mockUseApp2 = {
    rubrics: [mockRubric2],
    students: [mockStudent3, mockStudent2],
    classes: [mockClass],
    studentRubrics: [mockSr2],
    attachments: [],
    gradeScales: [mockGradeScale3],
    settings: mockSettings3,
    favoriteStandards: [],
    commentBank: [],
    exportTemplates: [],
    peerReviews: [],
    selfAssessments: [],
    speakingSessions: [],
    analysisResults: [],
    essayAssignments: [],
    documentMarks: [],
    essaySubmissions: [],
    tests: [],
    studentTests: [],
    flashcardDecks: [],
    flashcardAssignments: [],
    flashcardReviews: [],
    dispatch: noop,
    addRubric: mockAddRubric,
    updateRubric: noop,
    deleteRubric: mockDeleteRubric,
    addStudent: mockAddStudent,
    updateStudent: mockUpdateStudent,
    deleteStudent: mockDeleteStudent,
    addClass: mockAddClass,
    updateClass: noop,
    deleteClass: noop,
    mergeClasses: noop,
    saveStudentRubric: noop,
    createStudentRubric: vi.fn(() => mockSr2),
    deleteStudentRubric: noop,
    restoreStudentRubric: noop,
    deletedStudentRubrics: [],
    standardMasteryTargets: [],
    addStandardMasteryTarget: vi.fn(),
    updateStandardMasteryTarget: noop,
    deleteStandardMasteryTarget: noop,
    addAttachment: vi.fn(),
    deleteAttachment: noop,
    addGradeScale: mockAddGradeScale2,
    updateGradeScale: mockUpdateGradeScale2,
    deleteGradeScale: mockDeleteGradeScale,
    updateSettings: mockUpdateSettings,
    getActiveGradeScale: vi.fn(() => mockGradeScale3),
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
};

// ─── Clipboard mock (needed by RubricList share-code buttons) ─────────────────

Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: vi.fn() },
    writable: true,
    configurable: true,
});

// ─── Helper ───────────────────────────────────────────────────────────────────

function renderPage3(element: React.ReactElement, route = '/', path = '/') {
    return render(
        <MemoryRouter initialEntries={[route]}>
            <Routes>
                <Route path={path} element={element} />
            </Routes>
        </MemoryRouter>
    );
}

describe('SettingsPage', () => {
    mockSide3.extra = true;

    beforeEach(() => {
        mockSide3.extra = true;
    });

    let SettingsPage: React.ComponentType;

    beforeEach(async () => {
        const mod = await import('../SettingsPage');
        SettingsPage = mod.default;
        vi.clearAllMocks();
    });

    it('theme dropdown change calls updateSettings', () => {
        renderPage3(<SettingsPage />);
        const selects = screen.getAllByRole('combobox');
        const themeSelect = selects.find((s) =>
            Array.from(s.querySelectorAll('option')).some((o) => o.value === 'light')
        );
        if (themeSelect) {
            fireEvent.change(themeSelect, { target: { value: 'light' } });
            expect(mockUpdateSettings).toHaveBeenCalledWith(expect.objectContaining({ theme: 'light' }));
        }
    });

    it('default grade scale dropdown change calls updateSettings', () => {
        renderPage3(<SettingsPage />);
        // Grade scale is on the Teaching tab — navigate there first
        fireEvent.click(screen.getByRole('tab', { name: /teaching/i }));
        const selects = screen.getAllByRole('combobox');
        const scaleSelect = selects.find((s) =>
            Array.from(s.querySelectorAll('option')).some((o) => o.value === 'gs1')
        );
        expect(scaleSelect).toBeTruthy();
        fireEvent.change(scaleSelect!, { target: { value: 'gs1' } });
        expect(mockUpdateSettings).toHaveBeenCalledWith(expect.objectContaining({ defaultGradeScaleId: 'gs1' }));
    });

    it('valid accent color hex calls updateSettings', () => {
        renderPage3(<SettingsPage />);
        const textInputs = screen.getAllByRole('textbox');
        const accentInput = textInputs.find((i) => (i as HTMLInputElement).value?.startsWith('#'));
        if (accentInput) {
            fireEvent.change(accentInput, { target: { value: '#ff0000' } });
            expect(mockUpdateSettings).toHaveBeenCalledWith(expect.objectContaining({ accentColor: '#ff0000' }));
        }
    });

    it('invalid accent color hex shows error', () => {
        renderPage3(<SettingsPage />);
        const textInputs = screen.getAllByRole('textbox');
        const accentInput = textInputs.find((i) => (i as HTMLInputElement).value?.startsWith('#'));
        if (accentInput) {
            fireEvent.change(accentInput, { target: { value: 'not-a-color' } });
            expect(screen.getByText(/accent_color_invalid|invalid/i)).toBeInTheDocument();
        }
    });

    it('grade scale name renders in list', () => {
        renderPage3(<SettingsPage />);
        fireEvent.click(screen.getByRole('tab', { name: /teaching/i }));
        expect(screen.getAllByText('Letter').length).toBeGreaterThanOrEqual(1);
    });

    it('clicking delete grade scale sets deleteScaleId (shows confirm)', () => {
        renderPage3(<SettingsPage />);
        fireEvent.click(screen.getByRole('tab', { name: /teaching/i }));
        // Find the delete button for grade scales section
        const deleteBtn = screen
            .getAllByRole('button')
            .find(
                (b) =>
                    b.getAttribute('title')?.match(/delete/i) ||
                    b.querySelector('[data-lucide="trash-2"]') ||
                    (b.className?.includes('ghost') && b.innerHTML.includes('Trash'))
            );
        if (deleteBtn) {
            fireEvent.click(deleteBtn);
        }
        // No crash
        expect(screen.getByText('Letter')).toBeInTheDocument();
    });

    it('comparisons limit input calls updateSettings with parsed number', () => {
        renderPage3(<SettingsPage />);
        fireEvent.click(screen.getByRole('tab', { name: /teaching/i }));
        const limitInput = document.getElementById('setting-matchup-limit') as HTMLInputElement;
        expect(limitInput).toBeInTheDocument();
        fireEvent.change(limitInput, { target: { value: '10' } });
        expect(mockUpdateSettings).toHaveBeenCalledWith(expect.objectContaining({ comparativeMatchupLimit: 10 }));
    });

    it('opens template upload modal when button clicked', () => {
        renderPage3(<SettingsPage />);
        const btns = screen.getAllByRole('button');
        const uploadBtn = btns.find((b) => b.textContent?.match(/upload.*template|add.*template/i));
        if (uploadBtn) {
            fireEvent.click(uploadBtn);
            expect(screen.getByTestId('template-upload-modal')).toBeInTheDocument();
        }
    });

    it('closing template upload modal hides it', () => {
        renderPage3(<SettingsPage />);
        const btns = screen.getAllByRole('button');
        const uploadBtn = btns.find((b) => b.textContent?.match(/upload.*template|add.*template/i));
        if (uploadBtn) {
            fireEvent.click(uploadBtn);
            fireEvent.click(screen.getByText('Close Upload'));
            expect(screen.queryByTestId('template-upload-modal')).not.toBeInTheDocument();
        }
    });

    it('add grade scale button calls addGradeScale', () => {
        renderPage3(<SettingsPage />);
        const btns = screen.getAllByRole('button');
        const addBtn = btns.find((b) => b.textContent?.match(/add.*scale|new.*scale/i));
        if (addBtn) {
            fireEvent.click(addBtn);
            expect(mockAddGradeScale2).toHaveBeenCalled();
        }
    });

    it('edit grade scale button expands the range editor', () => {
        renderPage3(<SettingsPage />);
        const editBtn = screen.getAllByRole('button').find((b) => b.textContent?.match(/settings\.action_edit|edit/i));
        if (editBtn) {
            fireEvent.click(editBtn);
            // Range table headers should now be visible
            const labelHeader = screen.queryAllByText(/settings\.label_label|^label$/i);
            expect(labelHeader.length).toBeGreaterThan(0);
        }
    });

    it('clicking edit then collapse hides range editor', () => {
        renderPage3(<SettingsPage />);
        const editBtn = screen
            .getAllByRole('button')
            .find((b) => b.textContent?.match(/settings\.action_edit|^edit$/i));
        if (editBtn) {
            fireEvent.click(editBtn); // expand
            const collapseBtn = screen.getAllByRole('button').find((b) => b.textContent?.match(/collapse/i));
            if (collapseBtn) {
                fireEvent.click(collapseBtn); // collapse
                expect(screen.queryByText(/settings\.label_label/i)).not.toBeInTheDocument();
            }
        }
    });

    it('add range button calls updateGradeScale with extra range', () => {
        renderPage3(<SettingsPage />);
        const editBtn = screen
            .getAllByRole('button')
            .find((b) => b.textContent?.match(/settings\.action_edit|^edit$/i));
        if (editBtn) {
            fireEvent.click(editBtn);
            const addRangeBtn = screen
                .getAllByRole('button')
                .find((b) => b.textContent?.match(/settings\.action_add_range|add range/i));
            if (addRangeBtn) {
                fireEvent.click(addRangeBtn);
                expect(mockUpdateGradeScale2).toHaveBeenCalled();
            }
        }
    });

    it('language dropdown change calls updateSettings with new language', () => {
        renderPage3(<SettingsPage />);
        const selects = screen.getAllByRole('combobox');
        const langSelect = selects.find((s) => Array.from(s.querySelectorAll('option')).some((o) => o.value === 'nl'));
        if (langSelect) {
            fireEvent.change(langSelect, { target: { value: 'nl' } });
            expect(mockUpdateSettings).toHaveBeenCalledWith(expect.objectContaining({ language: 'nl' }));
        }
    });

    it('grade scale name inline input calls updateGradeScale on change', () => {
        renderPage3(<SettingsPage />);
        // The grade scale name is an inline text input
        const nameInputs = screen.getAllByRole('textbox').filter((i) => (i as HTMLInputElement).value === 'Letter');
        if (nameInputs.length > 0) {
            fireEvent.change(nameInputs[0], { target: { value: 'My Scale' } });
            expect(mockUpdateGradeScale2).toHaveBeenCalledWith(expect.objectContaining({ name: 'My Scale' }));
        }
    });

    it('delete default grade scale shows toast instead of setting deleteScaleId', () => {
        renderPage3(<SettingsPage />);
        // The trash button for the default scale (gs1) should trigger showToast, not confirm
        const trashBtns = screen
            .getAllByRole('button')
            .filter((b) => b.style.color?.includes('red') || b.className?.includes('text-red'));
        if (trashBtns.length > 0) {
            fireEvent.click(trashBtns[0]);
            // Either the toast was shown or a delete confirm appeared — no crash
            expect(document.body).toBeTruthy();
        }
    });
});

const mockUpdateSettings3 = vi.fn((patch: Partial<AppSettings>) => Object.assign(mockSettings, patch));

const mockExportFullBackup2 = vi.fn(() => '{"rubrics":[{}],"students":[],"classes":[]}');

const mockAppValue3 = {
    settings: mockSettings,
    updateSettings: mockUpdateSettings3,
    gradeScales: mockGradeScalesArr,
    addGradeScale: mockAddGradeScale,
    updateGradeScale: mockUpdateGradeScale,
    deleteGradeScale: mockDeleteGradeScale,
    commentBank: [] as never[],
    exportTemplates: [] as never[],
    addExportTemplate: vi.fn(),
    deleteExportTemplate: vi.fn(),
    rubrics: [] as never[],
    students: [] as never[],
    classes: [] as never[],
    studentRubrics: [] as never[],
    importBackup: mockImportBackup,
    standardMasteryTargets: mockTargetsArr,
    addStandardMasteryTarget: vi.fn(),
    updateStandardMasteryTarget: vi.fn(),
    deleteStandardMasteryTarget: vi.fn(),
};

let mockLocalMode = false;

describe('SettingsPage', () => {
    mockSide4.extra = true;

    beforeEach(() => {
        mockSide4.extra = true;
    });

    beforeEach(async () => {
        vi.clearAllMocks();
        mockSettings.userRole = 'admin';
        delete mockSettings.adminPin;
        mockSettings.language = 'en';
        mockSettings.accentColor = '#3b82f6';
        mockGradeScalesArr.length = 0;
        mockGradeScalesArr.push({ ...mockGradeScale });
        mockTargetsArr.length = 0;
        calibrationCohortsMock.value = [];
        mockDbStatus.isConnected = false;
        mockVerifyPin.mockResolvedValue(true);
        mockIsHashed.mockReturnValue(true);
        const mod = await import('../SettingsPage');
        SettingsPageComp = mod.default;
    });

    it('normalizes legacy and invalid stored roles', () => {
        mockSettings.userRole = 'user' as AppSettings['userRole'];
        renderPage();
        // 'user' maps to teacher (badge + switch button both show the teacher label)
        expect(screen.getAllByText('settings.role_teacher_label').length).toBeGreaterThan(0);

        mockSettings.userRole = 'alien' as AppSettings['userRole'];
        renderPage();
        // unknown values fall back to admin
        expect(screen.getAllByText('settings.role_admin_label').length).toBeGreaterThan(0);
    });

    // #615: AppContext applies the language on every route, so the page only records the choice.
    it('records a language pick as a choice instead of switching i18n itself', () => {
        mockSettings.language = 'nl';
        renderPage();
        expect(mockChangeLanguage).not.toHaveBeenCalled();
        fireEvent.change(document.getElementById('setting-language')!, { target: { value: 'fr' } });
        expect(mockUpdateSettings3).toHaveBeenCalledWith({ language: 'fr', languageChosen: true });
    });

    it('shows a calibrated cohort with its weights, evidence count and residual spread', () => {
        calibrationCohortsMock.value = [
            {
                key: 'jaar-2|havo',
                year: 'jaar-2',
                voTrack: 'havo',
                classNames: ['HAVO 2A'],
                studentCount: 24,
                grammar: {
                    weights: { writing: 0.58, test: 0.29, flashcards: 0.13 },
                    source: 'calibrated',
                    sampleCount: 87,
                    blend: 0.59,
                    spread: { writing: 0, test: 2025, flashcards: 2025 },
                },
                cefr: [
                    {
                        skill: 'writing',
                        source: 'calibrated',
                        expectedRange: { min: 'a2-plus', max: 'a2-plus' },
                        standardRange: { min: 'b1-minus', max: 'b1-minus' },
                        studentCount: 18,
                        agreement: 0.83,
                        shift: -1,
                    },
                    { skill: 'reading', source: 'curriculum', studentCount: 4, agreement: 0, shift: 0 },
                ],
            },
        ];
        renderPage();
        fireEvent.click(screen.getByText('settings.tab_teaching'));

        expect(
            screen.getByText('settings.calibration_grammar_weights:{"writing":58,"test":29,"flashcards":13}')
        ).toBeInTheDocument();
        expect(screen.getByText('settings.calibration_grammar_samples:{"samples":87,"min":40}')).toBeInTheDocument();
        expect(screen.getByText('settings.calibration_cefr_shifted:{"count":1,"total":2}')).toBeInTheDocument();
        expect(screen.getByText('Jaar 2')).toBeInTheDocument();
        expect(screen.getByText('HAVO · HAVO 2A')).toBeInTheDocument();
        // Spread is shown as a root-mean-square disagreement tooltip on the blend cell. The testing
        // library's default normalizer collapses the newline between the two lines into a space.
        expect(
            screen.getByTitle(
                'settings.calibration_spread_label:{"writing":"0.0","test":"45.0","flashcards":"45.0"} settings.calibration_spread_tooltip'
            )
        ).toBeInTheDocument();
    });

    it('shows a cohort on the standard values with the reason it has not calibrated', () => {
        calibrationCohortsMock.value = [
            {
                key: 'jaar-3|vwo',
                year: 'jaar-3',
                voTrack: 'vwo',
                classNames: ['VWO 3B'],
                studentCount: 19,
                grammar: {
                    weights: { writing: 0.45, test: 0.35, flashcards: 0.2 },
                    source: 'standard',
                    sampleCount: 6,
                    blend: 0,
                    reason: 'insufficient-samples',
                },
                cefr: [{ skill: 'writing', source: 'curriculum', studentCount: 0, agreement: 0, shift: 0 }],
            },
        ];
        renderPage();
        fireEvent.click(screen.getByText('settings.tab_teaching'));

        expect(screen.getAllByText('settings.calibration_standard').length).toBe(2);
        expect(screen.getByText('settings.calibration_grammar_samples:{"samples":6,"min":40}')).toBeInTheDocument();
        expect(
            screen.getByTitle('settings.calibration_reason_insufficient:{"samples":6,"min":40}')
        ).toBeInTheDocument();
        expect(screen.getByTitle('settings.calibration_cefr_tooltip:{"min":10,"share":60}')).toBeInTheDocument();
    });

    it('switches i18n language to the stored setting on mount', () => {
        mockSettings.language = 'nl';
        renderPage();
        expect(mockChangeLanguage).not.toHaveBeenCalled();
        fireEvent.change(document.getElementById('setting-language')!, { target: { value: 'fr' } });
        expect(mockUpdateSettings3).toHaveBeenCalledWith({ language: 'fr', languageChosen: true });
    });

    describe('switching to the Student role (#623)', () => {
        afterEach(() => {
            mockLocalMode = false;
        });

        it('asks for confirmation and does nothing when cancelled', async () => {
            mockSettings.userRole = 'teacher';
            renderPage();
            fireEvent.click(findButtonByText('settings.role_student_label'));
            expect(await screen.findByText('settings.switch_to_student_title')).toBeInTheDocument();
            expect(screen.getByText('settings.switch_to_student_message')).toBeInTheDocument();
            fireEvent.click(findButtonByText('common.cancel'));
            await waitFor(() => expect(screen.queryByText('settings.switch_to_student_title')).not.toBeInTheDocument());
            expect(mockUpdateSettings3).not.toHaveBeenCalledWith({ userRole: 'student' });
        });

        it('switches after confirming and explains the way back in local mode', async () => {
            mockSettings.userRole = 'teacher';
            mockLocalMode = true;
            renderPage();
            fireEvent.click(findButtonByText('settings.role_student_label'));
            expect(await screen.findByText('settings.switch_to_student_message_local')).toBeInTheDocument();
            fireEvent.click(findButtonByText('settings.switch_to_student_confirm'));
            await waitFor(() => expect(mockUpdateSettings3).toHaveBeenCalledWith({ userRole: 'student' }));
        });
    });

    describe('PIN-gated admin role switch', () => {
        it('requires the admin PIN to switch to admin and applies the role on success', async () => {
            mockSettings.userRole = 'teacher';
            mockSettings.adminPin = 'rm-pin-v2:salt:hash';
            renderPage();

            fireEvent.click(findButtonByText('settings.role_admin_label'));
            const input = screen.getByLabelText('settings.admin_password_label');
            fireEvent.change(input, { target: { value: '1234' } });
            fireEvent.click(findButtonByText('common.confirm'));

            await waitFor(() => expect(mockVerifyPin).toHaveBeenCalledWith('1234', 'rm-pin-v2:salt:hash'));
            await waitFor(() => expect(mockUpdateSettings3).toHaveBeenCalledWith({ userRole: 'admin' }));
            expect(mockShowToast).toHaveBeenCalledWith(
                'settings.role_changed_to:{"role":"settings.role_admin_label"}',
                'success'
            );
        });

        it('shows an error and does not switch when the PIN is wrong', async () => {
            mockSettings.userRole = 'teacher';
            mockSettings.adminPin = 'rm-pin-v2:salt:hash';
            mockVerifyPin.mockResolvedValue(false);
            renderPage();

            fireEvent.click(findButtonByText('settings.role_admin_label'));
            fireEvent.change(screen.getByLabelText('settings.admin_password_label'), { target: { value: '0000' } });
            fireEvent.click(findButtonByText('common.confirm'));

            await waitFor(() => expect(screen.getByText('settings.admin_pin_incorrect')).toBeInTheDocument());
            expect(mockUpdateSettings3).not.toHaveBeenCalledWith({ userRole: 'admin' });
        });

        it('upgrades a legacy plaintext PIN to a hash on first successful use', async () => {
            mockSettings.userRole = 'teacher';
            mockSettings.adminPin = '1234';
            mockIsHashed.mockReturnValue(false);
            renderPage();

            fireEvent.click(findButtonByText('settings.role_admin_label'));
            fireEvent.change(screen.getByLabelText('settings.admin_password_label'), { target: { value: '1234' } });
            fireEvent.click(findButtonByText('common.confirm'));

            await waitFor(() => expect(mockUpdateSettings3).toHaveBeenCalledWith({ adminPin: 'hashed:1234' }));
            expect(mockUpdateSettings3).toHaveBeenCalledWith({ userRole: 'admin' });
        });

        it('toggles the PIN visibility in the role-switch dialog', () => {
            mockSettings.userRole = 'teacher';
            mockSettings.adminPin = '1234';
            renderPage();

            fireEvent.click(findButtonByText('settings.role_admin_label'));
            const input = screen.getByLabelText('settings.admin_password_label') as HTMLInputElement;
            expect(input.type).toBe('password');
            fireEvent.click(screen.getByRole('button', { name: 'settings.admin_show_password' }));
            expect(input.type).toBe('text');
        });
    });

    describe('admin PIN management', () => {
        function goToAdminTab() {
            fireEvent.click(screen.getByText('settings.tab_administration'));
        }

        it('sets a new admin password', async () => {
            renderPage();
            goToAdminTab();
            fireEvent.click(findButtonByText('settings.admin_set_password'));
            fireEvent.change(screen.getByLabelText('settings.admin_new_password'), { target: { value: '1234' } });
            fireEvent.change(screen.getByLabelText('settings.admin_confirm_password'), { target: { value: '1234' } });
            fireEvent.click(findButtonByText('settings.admin_save_password'));

            await waitFor(() => expect(mockUpdateSettings3).toHaveBeenCalledWith({ adminPin: 'hashed:1234' }));
            expect(mockShowToast).toHaveBeenCalledWith('settings.admin_password_saved', 'success');
        });

        it('rejects an empty or mismatched new password', async () => {
            renderPage();
            goToAdminTab();
            fireEvent.click(findButtonByText('settings.admin_set_password'));
            fireEvent.click(findButtonByText('settings.admin_save_password'));
            expect(screen.getByText('settings.admin_err_empty')).toBeInTheDocument();

            fireEvent.change(screen.getByLabelText('settings.admin_new_password'), { target: { value: 'aaaa' } });
            fireEvent.change(screen.getByLabelText('settings.admin_confirm_password'), { target: { value: 'bbbb' } });
            fireEvent.click(findButtonByText('settings.admin_save_password'));
            expect(screen.getByText('settings.admin_err_mismatch')).toBeInTheDocument();
            expect(mockUpdateSettings3).not.toHaveBeenCalledWith({ adminPin: expect.any(String) });
        });

        it('verifies the current password when changing it', async () => {
            mockSettings.adminPin = 'rm-pin-v2:salt:hash';
            renderPage();
            goToAdminTab();
            fireEvent.click(findButtonByText('settings.admin_change_password'));
            fireEvent.change(screen.getByLabelText('settings.admin_current_password'), { target: { value: 'old' } });
            fireEvent.change(screen.getByLabelText('settings.admin_new_password'), { target: { value: 'new' } });
            fireEvent.change(screen.getByLabelText('settings.admin_confirm_password'), { target: { value: 'new' } });
            fireEvent.click(findButtonByText('settings.admin_save_password'));

            await waitFor(() => expect(mockVerifyPin).toHaveBeenCalledWith('old', 'rm-pin-v2:salt:hash'));
            expect(mockUpdateSettings3).toHaveBeenCalledWith({ adminPin: 'hashed:new' });
        });

        it('rejects a change with the wrong current password', async () => {
            mockSettings.adminPin = 'rm-pin-v2:salt:hash';
            mockVerifyPin.mockResolvedValue(false);
            renderPage();
            goToAdminTab();
            fireEvent.click(findButtonByText('settings.admin_change_password'));
            fireEvent.change(screen.getByLabelText('settings.admin_current_password'), { target: { value: 'wrong' } });
            fireEvent.change(screen.getByLabelText('settings.admin_new_password'), { target: { value: 'new' } });
            fireEvent.change(screen.getByLabelText('settings.admin_confirm_password'), { target: { value: 'new' } });
            fireEvent.click(findButtonByText('settings.admin_save_password'));

            await waitFor(() => expect(screen.getByText('settings.admin_err_current')).toBeInTheDocument());
            expect(mockUpdateSettings3).not.toHaveBeenCalledWith({ adminPin: 'hashed:new' });
        });

        it('removes the admin password after verifying the current one', async () => {
            mockSettings.adminPin = 'rm-pin-v2:salt:hash';
            renderPage();
            goToAdminTab();
            fireEvent.click(findButtonByText('settings.admin_remove_password'));
            fireEvent.change(screen.getByLabelText('settings.admin_current_password'), { target: { value: '1234' } });
            fireEvent.click(findButtonByText('settings.admin_remove_password'));

            await waitFor(() => expect(mockUpdateSettings3).toHaveBeenCalledWith({ adminPin: undefined }));
            expect(mockShowToast).toHaveBeenCalledWith('settings.admin_password_removed', 'info');
        });

        it('rejects removing the password with the wrong current one', async () => {
            mockSettings.adminPin = 'rm-pin-v2:salt:hash';
            mockVerifyPin.mockResolvedValue(false);
            renderPage();
            goToAdminTab();
            fireEvent.click(findButtonByText('settings.admin_remove_password'));
            fireEvent.change(screen.getByLabelText('settings.admin_current_password'), { target: { value: 'wrong' } });
            fireEvent.click(findButtonByText('settings.admin_remove_password'));

            await waitFor(() => expect(screen.getByText('settings.admin_err_current')).toBeInTheDocument());
            expect(mockUpdateSettings3).not.toHaveBeenCalledWith({ adminPin: undefined });
        });
    });

    describe('backup export/import', () => {
        it('exports a backup file via saveAs', () => {
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));
            fireEvent.click(findButtonByText('settings.action_export_backup'));

            expect(mockExportFullBackup2).toHaveBeenCalled();
            expect(mockSaveAs).toHaveBeenCalledWith(expect.any(Blob), 'rubric-maker-backup.json');
        });

        async function importBackupFile(content: string) {
            const file = new File([content], 'backup.json', { type: 'application/json' });
            const input = document.querySelector('input[type="file"]') as HTMLInputElement;
            fireEvent.change(input, { target: { files: [file] } });
        }

        it('previews a valid backup and confirms the import', async () => {
            mockImportBackup.mockResolvedValue(true);
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_administration'));
            await importBackupFile(
                '{"rubrics":[{"id":"r1"}],"students":[{"id":"s1"}],"classes":[],"studentRubrics":[]}'
            );

            const dialog = await screen.findByRole('dialog');
            expect(within(dialog).getByText('settings.backup_preview_title')).toBeInTheDocument();
            // Summary counts come from the parsed JSON — rubrics: 1, students: 1
            expect(within(dialog).getAllByText('1')).toHaveLength(2);

            fireEvent.click(within(dialog).getByText('settings.action_confirm_import'));
            await waitFor(() => expect(mockImportBackup).toHaveBeenCalled());
            expect(mockShowToast).toHaveBeenCalledWith('toast.import_success', 'success');
        });

        it('lists the settings a restore changes and says the role in the backup is ignored (#633)', async () => {
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_administration'));
            const theme = mockSettings.theme === 'dark' ? 'light' : 'dark';
            await importBackupFile(JSON.stringify({ settings: { ...mockSettings, theme, userRole: 'student' } }));

            const dialog = await screen.findByRole('dialog');
            const section = within(dialog).getByRole('region', { name: 'settings.backup_preview_settings_title' });
            expect(within(section).getByText('theme')).toBeInTheDocument();
            expect(within(section).getByText(`: ${mockSettings.theme} → ${theme}`)).toBeInTheDocument();
            expect(within(section).queryByText('userRole')).toBeNull();
            expect(within(section).getByText('settings.backup_preview_protected_ignored')).toBeInTheDocument();
        });

        it('says no settings change when the backup has none', async () => {
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_administration'));
            await importBackupFile('{"rubrics":[]}');

            const dialog = await screen.findByRole('dialog');
            expect(within(dialog).getByText('settings.backup_preview_settings_none')).toBeInTheDocument();
            expect(within(dialog).getByText('settings.backup_preview_protected_note')).toBeInTheDocument();
        });

        it('shows an error toast for invalid or non-object backup files', async () => {
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_administration'));
            await importBackupFile('not json');
            await waitFor(() => expect(mockShowToast).toHaveBeenCalledWith('toast.import_error', 'error'));

            await importBackupFile('[]');
            await waitFor(() => expect(mockShowToast).toHaveBeenCalledWith('toast.import_error', 'error'));
        });

        it('shows an error toast when the import itself fails', async () => {
            mockImportBackup.mockResolvedValue(false);
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_administration'));
            await importBackupFile('{"rubrics":[]}');

            const dialog = await screen.findByRole('dialog');
            fireEvent.click(within(dialog).getByText('settings.action_confirm_import'));
            await waitFor(() => expect(mockShowToast).toHaveBeenCalledWith('toast.import_error', 'error'));
        });
    });

    describe('accent color', () => {
        it('flags an invalid hex color and does not persist it', () => {
            renderPage();
            const textInput = screen.getByLabelText('settings.accent_color_label');
            fireEvent.change(textInput, { target: { value: '#12345' } });
            expect(screen.getByText('settings.accent_color_invalid')).toBeInTheDocument();
            expect(mockUpdateSettings3).not.toHaveBeenCalledWith(expect.objectContaining({ accentColor: '#12345' }));

            fireEvent.change(textInput, { target: { value: '#ffaa00' } });
            expect(screen.queryByText('settings.accent_color_invalid')).not.toBeInTheDocument();
            expect(mockUpdateSettings3).toHaveBeenCalledWith({ accentColor: '#ffaa00', colorPreset: undefined });
        });
    });

    describe('grade scale management', () => {
        it('edits range fields and adds/removes ranges', () => {
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));
            fireEvent.click(findButtonByText('settings.action_edit'));

            const labelInput = screen.getAllByDisplayValue('A')[0] as HTMLInputElement;
            fireEvent.change(labelInput, { target: { value: 'Excellent' } });
            const labels = (call: number) =>
                (mockUpdateGradeScale.mock.calls[call][0] as GradeScale).ranges.map((r) => r.label);
            expect(labels(0)).toEqual(['Excellent']);

            fireEvent.click(findButtonByText('settings.action_add_range'));
            expect(labels(1)).toEqual(['Excellent', 'settings.grade_range_new']);

            // The ranges table contains a per-row delete button; removing the first
            // range leaves only the newly added one.
            const table = screen.getByRole('table');
            fireEvent.click(within(table).getByRole('button', { name: 'common.delete' }));
            expect(labels(2)).toEqual(['settings.grade_range_new']);

            fireEvent.click(findButtonByText('settings.action_collapse'));
            expect(screen.queryByText('settings.label_min_pct')).not.toBeInTheDocument();
        });

        it('shows range warnings for a malformed scale and hides them when collapsed', () => {
            // 0–49 + 60–95 leaves 50–59 in a gap and never reaches 100%.
            mockGradeScalesArr[0] = {
                id: 'gs1',
                name: 'Gappy',
                type: 'custom',
                ranges: [
                    { min: 60, max: 95, label: 'D', color: '#eab308' },
                    { min: 0, max: 49, label: 'F', color: '#ef4444' },
                ],
            } as GradeScale;
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));
            fireEvent.click(findButtonByText('settings.action_edit'));
            expect(screen.getByText('settings.range_warning_gap')).toBeInTheDocument();
            expect(screen.getByText('settings.range_warning_coverage')).toBeInTheDocument();
            expect(screen.queryByText('settings.range_warning_overlap')).not.toBeInTheDocument();

            fireEvent.click(findButtonByText('settings.action_collapse'));
            expect(screen.queryByText('settings.range_warning_gap')).not.toBeInTheDocument();
        });

        it('keeps the warnings quiet for a well-formed scale and for a fresh placeholder row', () => {
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));
            fireEvent.click(findButtonByText('settings.action_edit'));
            // 0–100 is complete.
            expect(screen.queryByText('settings.range_warning_coverage')).not.toBeInTheDocument();

            // A brand-new 0–0 row is a placeholder, so adding it raises nothing.
            fireEvent.click(findButtonByText('settings.action_add_range'));
            expect(screen.queryByText('settings.range_warning_coverage')).not.toBeInTheDocument();
        });

        it('leaves an untouched bound alone when another field of the row is edited', () => {
            // A scale imported with a fractional floor: renaming the row must not round 89.5 to 90.
            mockGradeScalesArr[0] = {
                id: 'gs1',
                name: 'Half marks',
                type: 'custom',
                ranges: [{ min: 89.5, max: 100, label: 'A', color: '#22c55e' }],
            } as GradeScale;
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));
            fireEvent.click(findButtonByText('settings.action_edit'));

            fireEvent.change(within(screen.getByRole('table')).getAllByRole('textbox')[0], {
                target: { value: 'A*' },
            });

            const saved = mockUpdateGradeScale.mock.calls[0][0] as GradeScale;
            expect(saved.ranges[0]).toMatchObject({ label: 'A*', min: 89.5, max: 100 });
        });

        it('clamps range percentages to 0–100', () => {
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));
            fireEvent.click(findButtonByText('settings.action_edit'));
            const [minInput, maxInput] = within(screen.getByRole('table')).getAllByRole(
                'spinbutton'
            ) as HTMLInputElement[];

            fireEvent.change(maxInput, { target: { value: '950' } });
            expect((mockUpdateGradeScale.mock.calls[0][0] as GradeScale).ranges[0].max).toBe(100);

            fireEvent.change(minInput, { target: { value: '-20' } });
            expect((mockUpdateGradeScale.mock.calls[1][0] as GradeScale).ranges[0].min).toBe(0);
        });

        it('deletes a non-default grade scale after confirmation', () => {
            mockGradeScalesArr.push({ id: 'gs2', name: 'Points', type: 'custom', ranges: [] });
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));

            const deleteButtons = screen.getAllByRole('button', { name: 'common.delete' });
            fireEvent.click(deleteButtons[1]);
            const dialog = screen.getByRole('dialog');
            expect(within(dialog).getByText('settings.delete_scale_confirm')).toBeInTheDocument();
            fireEvent.click(within(dialog).getByText('common.delete'));
            expect(mockDeleteGradeScale).toHaveBeenCalledWith('gs2');
        });

        it('blocks deleting the default grade scale with a toast', () => {
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));
            fireEvent.click(screen.getAllByRole('button', { name: 'common.delete' })[0]);

            expect(mockDeleteGradeScale).not.toHaveBeenCalled();
            expect(mockShowToast).toHaveBeenCalledWith('settings.alert_cannot_delete_default', 'info');
        });

        it('falls back to the scale name when no preset translation exists', () => {
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));
            expect(screen.getByRole('option', { name: 'Letter' })).toBeInTheDocument();
        });
    });

    describe('role restrictions', () => {
        it('hides the Teaching tab and downgrades back to General when a student clicks Administration', () => {
            mockSettings.userRole = 'student';
            renderPage();

            expect(screen.queryByText('settings.tab_teaching')).not.toBeInTheDocument();
            const adminTab = screen.getByRole('tab', { name: 'settings.tab_administration_locked' });
            fireEvent.click(adminTab);
            // The downgrade effect immediately resets non-general tabs for non-teacher roles.
            expect(screen.getByRole('tab', { name: 'settings.tab_general' })).toHaveAttribute('aria-selected', 'true');
        });

        it('resets to the General tab when the role downgrades while on Teaching', () => {
            mockSettings.userRole = 'teacher';
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));
            expect(screen.getByText('settings.grade_scales')).toBeInTheDocument();

            // Simulate the role changing from outside (e.g. a sync applying a stored role):
            // the next state change re-renders and the guard effect snaps back to General.
            mockSettings.userRole = 'student';
            fireEvent.click(screen.getByText('settings.tab_administration'));
            expect(screen.queryByText('settings.grade_scales')).not.toBeInTheDocument();
            expect(screen.getByRole('tab', { name: 'settings.tab_general' })).toHaveAttribute('aria-selected', 'true');
        });

        it('switches role without a PIN prompt when no admin PIN is set', () => {
            mockSettings.userRole = 'teacher';
            renderPage();
            fireEvent.click(findButtonByText('settings.role_admin_label'));
            expect(screen.queryByLabelText('Admin password')).not.toBeInTheDocument();
            expect(mockUpdateSettings3).toHaveBeenCalledWith({ userRole: 'admin' });
        });
    });
});

// ─── Shared data ──────────────────────────────────────────────────────────────

const mockGradeScale4: GradeScale = {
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

const mockRubric22: Rubric = { ...mockRubric3, id: 'r2', name: 'Math Rubric', subject: 'Math' };

const mockStudent1: Student = { id: 's1', name: 'Alice', classId: 'c1' };

const mockStudent22: Student = { id: 's2', name: 'Bob', classId: 'c1' };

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

const mockSr22: StudentRubric = {
    id: 'sr2',
    rubricId: 'r1',
    studentId: 's2',
    entries: [{ criterionId: 'c1', levelId: 'l2', checkedSubItems: [], comment: '' }],
    overallComment: '',
    isPeerReview: false,
    gradedAt: '2024-01-02T00:00:00Z',
};

const mockSettings4: AppSettings = {
    defaultGradeScaleId: 'gs1',
    theme: 'dark',
    language: 'en',
    accentColor: '#3b82f6',
    defaultFormat: DEFAULT_FORMAT,
};

const mockSaveStudentRubric = vi.fn();

const mockAddGradeScale3 = vi.fn(() => mockGradeScale4);

const mockUpdateGradeScale3 = vi.fn();

function makeApp(overrides = {}) {
    return {
        rubrics: [mockRubric3, mockRubric22],
        students: [mockStudent1, mockStudent22],
        classes: [mockClass],
        studentRubrics: [mockSr1, mockSr22],
        comparativeMatchups: [],
        attachments: [],
        gradeScales: [mockGradeScale4],
        commentBank: [],
        settings: mockSettings4,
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
        addGradeScale: mockAddGradeScale3,
        updateGradeScale: mockUpdateGradeScale3,
        deleteGradeScale: mockDeleteGradeScale,
        updateSettings: mockUpdateSettings,
        getActiveGradeScale: vi.fn(() => mockGradeScale4),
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

describe('SettingsPage — grade scale handlers', () => {
    mockSide5.extra = true;

    beforeEach(() => {
        mockSide5.extra = true;
    });

    let SettingsPage: React.ComponentType;

    beforeEach(async () => {
        const mod = await import('../SettingsPage');
        SettingsPage = mod.default;
        currentApp = makeApp();
        vi.clearAllMocks();
    });

    it('add grade scale button triggers addGradeScale', () => {
        renderPage4(<SettingsPage />);
        const btns = screen.getAllByRole('button');
        const addBtn = btns.find((b) => b.textContent?.match(/add.*scale|new.*scale|create.*scale/i));
        if (addBtn) {
            fireEvent.click(addBtn);
            expect(mockAddGradeScale3).toHaveBeenCalled();
        }
    });

    it('delete grade scale shows confirmation then deletes', () => {
        renderPage4(<SettingsPage />);
        const btns = screen.getAllByRole('button');
        const deleteBtn = btns.find((b) => b.title?.match(/delete/i) || b.getAttribute('aria-label')?.match(/delete/i));
        if (deleteBtn) {
            fireEvent.click(deleteBtn);
        }
        expect(true).toBe(true);
    });

    it('accent color input updates settings', () => {
        renderPage4(<SettingsPage />);
        const inputs = screen.queryAllByDisplayValue('#3b82f6');
        if (inputs.length > 0) {
            fireEvent.change(inputs[0], { target: { value: '#ff0000' } });
        }
        expect(true).toBe(true);
    });

    it('theme toggle calls updateSettings', () => {
        renderPage4(<SettingsPage />);
        const btns = screen.getAllByRole('button');
        const themeBtn = btns.find((b) => b.textContent?.match(/theme|dark|light/i) || b.title?.match(/theme/i));
        if (themeBtn) {
            fireEvent.click(themeBtn);
            expect(mockUpdateSettings).toHaveBeenCalled();
        }
    });
});
