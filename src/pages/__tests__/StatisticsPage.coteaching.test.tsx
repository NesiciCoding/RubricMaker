import React from 'react';
import { screen, act, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderWithRouter } from '../../test-utils/renderWithProviders';
import { DEFAULT_FORMAT } from '../../types';
import type { Class, GradeScale, Rubric, Student, StudentRubric, AppSettings } from '../../types';

// A co-teacher's statistics page must name/group grades given with the class owner's rubric too
// (#1062's "Done when": "Statistics ... list and filter by colleague rubrics used in co-taught
// classes") — the teacher owns no rubrics at all here; `colleagueRubric` only ever arrives via
// useSharedMaterials (shared, or used in a co-taught class, migrations 095/096).
const colleagueRubric: Rubric = {
    id: 'colleague-r',
    name: "Ann's Rubric",
    subject: 'English',
    description: '',
    criteria: [
        {
            id: 'c1',
            title: 'Criterion 1',
            description: '',
            weight: 100,
            levels: [{ id: 'l1', label: 'Excellent', minPoints: 90, maxPoints: 100, description: '', subItems: [] }],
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

const mockGradeScale: GradeScale = {
    id: 'gs1',
    name: 'Letter',
    type: 'letter',
    ranges: [{ min: 0, max: 100, label: 'A', color: '#22c55e' }],
};

const mockClassA: Class = { id: 'c1', name: 'Class A' };
const mockStudentA: Student = { id: 's1', name: 'Alice', classId: 'c1' };

const mockSrA: StudentRubric = {
    id: 'sr1',
    rubricId: 'colleague-r',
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

const emptyArr: never[] = [];
const mockAppValue = {
    rubrics: [] as Rubric[],
    students: [mockStudentA],
    classes: [mockClassA],
    studentRubrics: [mockSrA],
    gradeScales: [mockGradeScale],
    settings: mockSettings,
    updateSettings: vi.fn(),
    tests: emptyArr,
    studentTests: emptyArr,
};

vi.mock('../../context/useStore', () => ({
    useStoreSelector: (selector: (state: unknown) => unknown) =>
        selector({ standardMasteryTargets: [], essayAssignments: [], peerReviews: [], ...mockAppValue }),
}));

vi.mock('../../context/AppContext', () => ({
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
}));

const annEntry = { item: colleagueRubric, ownerId: 'ann', ownerName: 'Ann', access: 'view' };
let sharedRubricItems: { item: Rubric; ownerId: string; ownerName: string; access: string }[] = [annEntry];

vi.mock('../../hooks/useSharedMaterials', () => ({
    useSharedMaterials: (kind: 'rubric' | 'test') => ({
        status: 'ready',
        connected: true,
        items: kind === 'rubric' ? sharedRubricItems : [],
        folders: [],
        refresh: vi.fn(),
        save: vi.fn(),
    }),
}));

vi.mock('recharts', async (importOriginal) => {
    const mod = await importOriginal<typeof import('recharts')>();
    return {
        ...mod,
        ResponsiveContainer: ({ children }: { children: React.ReactElement<{ width?: number; height?: number }> }) =>
            React.cloneElement(children, { width: 600, height: 400 }),
    };
});

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: string | Record<string, unknown>) => {
            if (typeof opts === 'string') return opts;
            if (opts && typeof opts === 'object') return `${key}:${JSON.stringify(opts)}`;
            return key;
        },
        i18n: { language: 'en' },
    }),
}));

let StatisticsPageComp: React.ComponentType;

function renderPage(initialRoute = '/') {
    return renderWithRouter(<StatisticsPageComp />, { initialRoute });
}

/** Every school colleague's own copy of one rubric, none of which my classes use. */
const unusedCopies = ['bob', 'cleo'].map((owner) => ({
    item: { ...colleagueRubric, id: `${owner}-copy`, name: 'Unit 3 Rubric' },
    ownerId: owner,
    ownerName: owner,
    access: 'view',
}));

function rubricOptions() {
    return within(screen.getByLabelText('statistics.label_rubric'))
        .getAllByRole('option')
        .map((o) => [o.getAttribute('value'), o.textContent]);
}

async function waitForCharts() {
    await act(async () => {
        await new Promise((resolve) => requestAnimationFrame(resolve));
    });
}

describe('StatisticsPage — a colleague’s shared/co-taught rubric', () => {
    beforeEach(async () => {
        sharedRubricItems = [annEntry];
        const mod = await import('../StatisticsPage');
        StatisticsPageComp = mod.default;
    });

    it('names and shows grades given with the class owner’s rubric, not just my own', async () => {
        renderPage();
        await waitForCharts();
        expect(screen.getAllByText("Ann's Rubric — Ann").length).toBeGreaterThan(0);
    });

    it('leaves colleague rubrics my classes do not use out of the picker', async () => {
        sharedRubricItems = [annEntry, ...unusedCopies];
        renderPage();
        await waitForCharts();
        expect(rubricOptions()).toEqual([['colleague-r', "Ann's Rubric — Ann"]]);

        fireEvent.click(screen.getByText('statistics.view_compare'));
        expect(rubricOptions()).toEqual([['colleague-r', "Ann's Rubric — Ann"]]);
    });

    it('keeps a deep-linked colleague rubric selectable', async () => {
        sharedRubricItems = [annEntry, ...unusedCopies];
        renderPage('/?rubric=bob-copy');
        await waitForCharts();
        expect(rubricOptions().map(([id]) => id)).toEqual(['colleague-r', 'bob-copy']);
        expect(screen.getByLabelText('statistics.label_rubric')).toHaveValue('bob-copy');
    });
});
