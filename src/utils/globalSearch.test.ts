import { describe, expect, it } from 'vitest';
import { searchAll, type SearchableData } from './globalSearch';
import type { Class, EssayAssignment, FlashcardDeck, NewsFlash, Rubric, Student, Test } from '../types';

function makeData(overrides: Partial<SearchableData> = {}): SearchableData {
    return {
        rubrics: [],
        tests: [],
        students: [],
        classes: [],
        essayAssignments: [],
        flashcardDecks: [],
        newsFlashes: [],
        ...overrides,
    };
}

const rubric: Rubric = {
    id: 'r1',
    name: 'Persuasive Essay',
    subject: 'English',
    description: '',
    criteria: [],
    gradeScaleId: 'gs1',
    format: {} as Rubric['format'],
    attachmentIds: [],
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    totalMaxPoints: 100,
    scoringMode: 'weighted-percentage',
};

const cls: Class = { id: 'c1', name: '5A' };

const student: Student = { id: 's1', name: 'José García', classId: 'c1' };

const test: Test = {
    id: 't1',
    name: 'Grammar Quiz',
    questions: [],
    requireSEB: false,
    shuffleQuestions: false,
    createdAt: '2026-01-01',
};

const essay: EssayAssignment = {
    rubricId: 'r1',
    studentId: 's1',
    teacherKey: 'tk1',
    title: 'My Summer',
    readOnlyAfterSubmit: false,
    createdAt: '2026-01-01',
};

const newsFlash: NewsFlash = {
    id: 'nf1',
    title: 'Grammar tips for irregular verbs',
    summary: 'A short article on common irregular verb mistakes.',
    kind: 'article',
    tags: ['grammar'],
    createdAt: '2026-01-01',
};

describe('searchAll', () => {
    it('returns no results for an empty query', () => {
        expect(searchAll('', makeData({ rubrics: [rubric] }))).toEqual([]);
    });

    it('matches by substring across entity types', () => {
        const results = searchAll('persuas', makeData({ rubrics: [rubric] }));
        expect(results).toEqual([
            { type: 'rubric', id: 'r1', label: 'Persuasive Essay', sublabel: 'English', route: '/rubrics/r1' },
        ]);
    });

    it('is diacritic-insensitive', () => {
        const results = searchAll('jose', makeData({ students: [student], classes: [cls] }));
        expect(results.map((r) => r.id)).toEqual(['s1']);
    });

    it('filters by type: token', () => {
        const data = makeData({ rubrics: [rubric], tests: [test] });
        const results = searchAll('type:test', data);
        expect(results.map((r) => r.type)).toEqual(['test']);
    });

    it('filters by class: token, scoped to that class only', () => {
        const otherClass: Class = { id: 'c2', name: '5B' };
        const otherStudent: Student = { id: 's2', name: 'José García', classId: 'c2' };
        const results = searchAll(
            'class:5A jose',
            makeData({ students: [student, otherStudent], classes: [cls, otherClass] })
        );
        expect(results.map((r) => r.id)).toEqual(['s1']);
    });

    it('supports a quoted class: value for multi-word class names, with free text still applied', () => {
        const multiWordClass: Class = { id: 'c3', name: 'English 1' };
        const otherClass: Class = { id: 'c4', name: 'Math 1' };
        const inClass: Student = { id: 's3', name: 'Alice', classId: 'c3' };
        const inOtherClass: Student = { id: 's4', name: 'Alice', classId: 'c4' };
        const results = searchAll(
            'class:"English 1" alice',
            makeData({ students: [inClass, inOtherClass], classes: [multiWordClass, otherClass] })
        );
        expect(results.map((r) => r.id)).toEqual(['s3']);
    });

    it('groups essay assignments by teacherKey and routes to the group', () => {
        const dup: EssayAssignment = { ...essay, studentId: 's2' };
        const results = searchAll('summer', makeData({ essayAssignments: [essay, dup] }));
        expect(results).toEqual([{ type: 'essay', id: 'tk1', label: 'My Summer', route: '/essays/tk1' }]);
    });

    it('matches a news flash by title, summary, or tag', () => {
        expect(searchAll('irregular verbs', makeData({ newsFlashes: [newsFlash] })).map((r) => r.id)).toEqual(['nf1']);
        expect(searchAll('common irregular', makeData({ newsFlashes: [newsFlash] })).map((r) => r.id)).toEqual(['nf1']);
        expect(searchAll('grammar', makeData({ newsFlashes: [newsFlash] })).map((r) => r.id)).toEqual(['nf1']);
    });

    it('matches a news flash by its full article content, stripped of HTML tags', () => {
        const withContent: NewsFlash = {
            ...newsFlash,
            content: '<p>This week we also cover <strong>phrasal verbs</strong> and common idioms.</p>',
        };
        expect(searchAll('phrasal verbs', makeData({ newsFlashes: [withContent] })).map((r) => r.id)).toEqual(['nf1']);
    });

    it('filters to news flashes only under type:newsflash', () => {
        const results = searchAll('type:newsflash grammar', makeData({ rubrics: [rubric], newsFlashes: [newsFlash] }));
        expect(results).toEqual([
            {
                type: 'newsFlash',
                id: 'nf1',
                label: 'Grammar tips for irregular verbs',
                sublabel: 'A short article on common irregular verb mistakes.',
                route: '/news-flashes?edit=nf1',
            },
        ]);
    });

    describe('compound student+rubric grade shortcut', () => {
        it('promotes a combined grade result to the top when both names co-occur, without suppressing the originals', () => {
            const results = searchAll(
                'José García Persuasive Essay',
                makeData({ students: [student], rubrics: [rubric], classes: [cls] })
            );
            expect(results[0]).toEqual({
                type: 'grade',
                id: 's1:r1',
                label: 'José García — Persuasive Essay',
                sublabel: '5A',
                route: '/rubrics/r1/grade/s1',
            });
            expect(results.some((r) => r.type === 'student' && r.id === 's1')).toBe(true);
            expect(results.some((r) => r.type === 'rubric' && r.id === 'r1')).toBe(true);
        });

        it('does not synthesize a grade result when only one name is present', () => {
            const results = searchAll('José García', makeData({ students: [student], rubrics: [rubric] }));
            expect(results.some((r) => r.type === 'grade')).toBe(false);
        });

        it('ignores names shorter than 3 characters to avoid initials-based noise', () => {
            const shortNameStudent: Student = { id: 's5', name: 'Jo', classId: 'c1' };
            const results = searchAll(
                'Jo Persuasive Essay',
                makeData({ students: [shortNameStudent], rubrics: [rubric] })
            );
            expect(results.some((r) => r.type === 'grade')).toBe(false);
        });

        it('suppresses the grade shortcut under an unrelated type: filter', () => {
            const results = searchAll(
                'type:essay José García Persuasive Essay',
                makeData({ students: [student], rubrics: [rubric] })
            );
            expect(results.some((r) => r.type === 'grade')).toBe(false);
        });

        it('keeps the grade shortcut under type:student and type:rubric filters', () => {
            const asStudent = searchAll(
                'type:student José García Persuasive Essay',
                makeData({ students: [student], rubrics: [rubric] })
            );
            const asRubric = searchAll(
                'type:rubric José García Persuasive Essay',
                makeData({ students: [student], rubrics: [rubric] })
            );
            expect(asStudent.some((r) => r.type === 'grade')).toBe(true);
            expect(asRubric.some((r) => r.type === 'grade')).toBe(true);
        });
    });

    describe('year:/track: filter tokens and metadata free text', () => {
        const havoClass: Class = { id: 'ch', name: 'HAVO 4A', year: 'jaar-4', voTrack: 'havo' };
        const vwoClass: Class = { id: 'cv', name: 'VWO 3B', voTrack: 'vwo' };
        const havoStudent: Student = { id: 'sh', name: 'Emma', classId: 'ch' };
        const vwoStudent: Student = { id: 'sv', name: 'Liam', classId: 'cv' };

        it('filters students by track:', () => {
            const results = searchAll(
                'type:student track:havo',
                makeData({ students: [havoStudent, vwoStudent], classes: [havoClass, vwoClass] })
            );
            expect(results.map((r) => r.id)).toEqual(['sh']);
        });

        it('filters students by year:', () => {
            const results = searchAll(
                'type:student year:jaar-4',
                makeData({ students: [havoStudent, vwoStudent], classes: [havoClass, vwoClass] })
            );
            expect(results.map((r) => r.id)).toEqual(['sh']);
        });

        it('matches a class by its track label as free text, without a track: prefix', () => {
            const results = searchAll('havo', makeData({ classes: [havoClass, vwoClass] }));
            expect(results.map((r) => r.id)).toEqual(['ch']);
        });

        it("a student's own voTrack override wins over the class default for track: filtering", () => {
            const overriddenStudent: Student = { ...havoStudent, id: 'so', voTrack: 'vwo' };
            const results = searchAll('track:vwo', makeData({ students: [overriddenStudent], classes: [havoClass] }));
            expect(results.map((r) => r.id)).toEqual(['so']);
        });

        it('matches a rubric by cefrTargetLevel as free text', () => {
            const b1Rubric: Rubric = { ...rubric, id: 'r2', cefrTargetLevel: 'B1' };
            const results = searchAll('b1', makeData({ rubrics: [rubric, b1Rubric] }));
            expect(results.map((r) => r.id)).toEqual(['r2']);
        });
    });

    describe('flashcard decks and area: filter', () => {
        const grammarDeck: FlashcardDeck = {
            id: 'd1',
            name: 'Past Simple Drills',
            cards: [],
            createdAt: '2026-01-01',
            deckKind: 'grammar',
        };

        it('matches a flashcard deck by name', () => {
            const results = searchAll('past simple', makeData({ flashcardDecks: [grammarDeck] }));
            expect(results).toEqual([
                {
                    type: 'flashcardDeck',
                    id: 'd1',
                    label: 'Past Simple Drills',
                    sublabel: undefined,
                    route: '/flashcards/d1',
                },
            ]);
        });

        it('type:deck resolves to the flashcardDeck alias', () => {
            const results = searchAll('type:deck past', makeData({ flashcardDecks: [grammarDeck], rubrics: [rubric] }));
            expect(results.map((r) => r.id)).toEqual(['d1']);
        });

        it('area:grammar narrows to tests with a matching contentArea, excluding other types', () => {
            const grammarTest: Test = { ...test, id: 't2', mode: 'practice', contentArea: 'grammar' };
            const listeningTest: Test = { ...test, id: 't3', mode: 'practice', contentArea: 'listening' };
            const results = searchAll(
                'area:grammar',
                makeData({ tests: [grammarTest, listeningTest], rubrics: [rubric], flashcardDecks: [grammarDeck] })
            );
            expect(results.map((r) => r.id)).toEqual(['t2']);
        });
    });

    describe('mode:/area: filter edge cases', () => {
        const practice: Test = { ...test, id: 't-practice', mode: 'practice' };
        const assessment: Test = { ...test, id: 't-assessment' };

        it('narrows tests by mode: to practice runs only', () => {
            const results = searchAll('mode:practice', makeData({ tests: [practice, assessment] }));
            expect(results.map((r) => r.id)).toEqual(['t-practice']);
        });

        it('narrows tests by mode: to assessment runs only', () => {
            const results = searchAll('mode:assessment', makeData({ tests: [practice, assessment] }));
            expect(results.map((r) => r.id)).toEqual(['t-assessment']);
        });

        it('skips tests whose mode does not match the filter', () => {
            const results = searchAll('mode:assessment', makeData({ tests: [practice] }));
            expect(results).toEqual([]);
        });

        it('leaves an unrecognized mode: value in the free text instead of filtering', () => {
            const results = searchAll('mode:fun quiz', makeData({ tests: [assessment] }));
            expect(results).toEqual([]);
        });

        it('leaves an unrecognized area: value in the free text instead of filtering', () => {
            const results = searchAll('area:writing', makeData({ tests: [assessment] }));
            expect(results).toEqual([]);
        });

        it('leaves an unrecognized type: alias in the free text instead of filtering', () => {
            const results = searchAll('type:assignment persuasive', makeData({ rubrics: [rubric] }));
            expect(results).toEqual([]);
        });
    });

    describe('anonymized students and dedupe', () => {
        it('skips anonymized students entirely, including the compound grade shortcut', () => {
            const anonymized: Student = { ...student, id: 's-anon', anonymizedAt: '2026-01-01' };
            const results = searchAll(
                'José García Persuasive Essay',
                makeData({ students: [anonymized], rubrics: [rubric], classes: [cls] })
            );
            expect(results).toEqual([]);
        });

        it('dedupes results when an entity matches both the compound shortcut and its own block', () => {
            const sameNameRubric: Rubric = { ...rubric, id: 'r-same', name: 'José García' };
            const results = searchAll('José García', makeData({ students: [student], rubrics: [sameNameRubric] }));
            const keys = results.map((r) => `${r.type}-${r.id}`);
            expect(new Set(keys).size).toBe(keys.length);
            expect(keys).toEqual(['grade-s1:r-same', 'student-s1', 'rubric-r-same']);
        });
    });

    describe('filter fallbacks and cache', () => {
        const deck: FlashcardDeck = { id: 'd-cache', name: 'Phrasal Verbs', cards: [], createdAt: '2026-01-01' };

        it('caches the plain-text conversion of a news flash across searches on the same object', () => {
            const withContent: NewsFlash = { ...newsFlash, content: '<p>phrasal verbs</p>' };
            const data = makeData({ newsFlashes: [withContent] });
            expect(searchAll('phrasal verbs', data).map((r) => r.id)).toEqual(['nf1']);
            expect(searchAll('phrasal verbs', data).map((r) => r.id)).toEqual(['nf1']);
        });

        it('handles a classless student under class:/year:/track: filters', () => {
            const noClass: Student = { id: 's-nc', name: 'Solo', classId: '' };
            const results = searchAll(
                'class:5A year:jaar-3 track:havo solo',
                makeData({ students: [noClass], classes: [cls] })
            );
            expect(results).toEqual([]);
        });

        it('handles a classless student under a year: filter', () => {
            const noClass: Student = { id: 's-nc', name: 'Solo', classId: '' };
            expect(searchAll('year:jaar-3 solo', makeData({ students: [noClass] }))).toEqual([]);
        });

        it('handles a classless student under a track: filter', () => {
            const noClass: Student = { id: 's-nc', name: 'Solo', classId: '' };
            expect(searchAll('track:havo solo', makeData({ students: [noClass] }))).toEqual([]);
        });

        it('excludes essays, decks, and news flashes that do not match the query', () => {
            const results = searchAll(
                'zzz-no-match',
                makeData({ essayAssignments: [essay], flashcardDecks: [deck], newsFlashes: [newsFlash] })
            );
            expect(results).toEqual([]);
        });
    });
});
