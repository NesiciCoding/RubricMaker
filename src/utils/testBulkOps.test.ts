import { describe, expect, it } from 'vitest';
import {
    bulkCopyMeta,
    bulkDuplicate,
    bulkMoveToSection,
    bulkRemove,
    bulkSetLanguage,
    bulkSetPoints,
    describeSelection,
    pruneSelection,
    rangeBetween,
} from './testBulkOps';
import type { TestQuestion } from '../types';

const q = (id: string, extra: Partial<TestQuestion> = {}): TestQuestion =>
    ({ id, prompt: id, type: 'short-answer', points: 1, ...extra }) as TestQuestion;

const list = [q('a'), q('b', { sectionId: 's1' }), q('c', { sectionId: 's1' }), q('d')];
const pick = (...ids: string[]) => new Set(ids);

describe('rangeBetween', () => {
    const order = ['a', 'b', 'c', 'd'];
    it('selects inclusively in either direction', () => {
        expect(rangeBetween(order, 'b', 'd')).toEqual(['b', 'c', 'd']);
        expect(rangeBetween(order, 'd', 'b')).toEqual(['b', 'c', 'd']);
    });
    it('selects just the target without an anchor, or with one that is not shown', () => {
        expect(rangeBetween(order, null, 'c')).toEqual(['c']);
        expect(rangeBetween(order, 'zzz', 'c')).toEqual(['c']);
    });
    it('selects nothing for a target that is not shown', () => {
        expect(rangeBetween(order, 'a', 'zzz')).toEqual([]);
    });
});

describe('pruneSelection', () => {
    it('drops ids of deleted questions and keeps the same set when nothing changed', () => {
        const same = pick('a', 'b');
        expect(pruneSelection(same, list)).toBe(same);
        expect([...pruneSelection(pick('a', 'gone'), list)]).toEqual(['a']);
    });
});

describe('describeSelection', () => {
    it('reports hidden questions and questions with issues instead of skipping them', () => {
        const issues = new Map([['c', ['no answer']]]);
        expect(describeSelection(pick('a', 'c', 'd'), new Set(['a', 'b']), issues)).toEqual({
            total: 3,
            hidden: 2,
            withIssues: 1,
        });
    });
});

describe('bulk edits touch only the selection', () => {
    it('sets points and language', () => {
        const pts = bulkSetPoints(list, pick('b', 'c'), 3);
        expect(pts.map((x) => x.points)).toEqual([1, 3, 3, 1]);
        expect(bulkSetLanguage(list, pick('a'), 'nl')[0].contentLanguage).toBe('nl');
        expect(bulkSetLanguage(list, pick('a'), undefined)[0].contentLanguage).toBeUndefined();
    });
    it('moves to a section or out of every section', () => {
        expect(bulkMoveToSection(list, pick('a', 'd'), 's2').map((x) => x.sectionId)).toEqual(['s2', 's1', 's1', 's2']);
        expect(bulkMoveToSection(list, pick('b'), undefined)[1].sectionId).toBeUndefined();
    });
    it('removes the selection and keeps the rest in order', () => {
        expect(bulkRemove(list, pick('a', 'c')).map((x) => x.id)).toEqual(['b', 'd']);
    });
});

describe('bulkDuplicate', () => {
    it('inserts a fresh-id copy after each selected question, in its own section', () => {
        const { questions, copyIds } = bulkDuplicate(list, pick('b', 'd'));
        expect(questions).toHaveLength(6);
        expect(questions[0].id).toBe('a');
        expect(questions[1].id).toBe('b');
        expect(questions[2].id).toBe(copyIds[0]);
        expect(questions[2].sectionId).toBe('s1');
        expect(new Set(questions.map((x) => x.id)).size).toBe(6);
        expect(copyIds).toHaveLength(2);
    });
});

describe('bulkCopyMeta', () => {
    const G1 = 'gr-be-present-affirmative';
    const G2 = 'gr-be-present-negative';
    const source = q('src', {
        linkedStandards: [{ id: 'std', name: 'S' } as never],
        linkedGrammarItemIds: [G1, G2],
        linkedGrammarItemId: G1,
        contentLanguage: 'fr',
    });
    const all = [source, q('x', { contentLanguage: 'en' }), q('y')];

    it('copies only the chosen fields and leaves the source and unselected questions alone', () => {
        const out = bulkCopyMeta(all, pick('src', 'x'), source, ['grammar', 'language']);
        expect(out[0]).toBe(source);
        expect(out[1].linkedGrammarItemIds).toEqual([G1, G2]);
        expect(out[1].linkedGrammarItemId).toBe(G1);
        expect(out[1].contentLanguage).toBe('fr');
        expect(out[1].linkedStandards).toBeUndefined();
        expect(out[2]).toBe(all[2]);
    });
    it('copies standards without sharing the array', () => {
        const out = bulkCopyMeta(all, pick('x'), source, ['standards']);
        expect(out[1].linkedStandards).toEqual(source.linkedStandards);
        expect(out[1].linkedStandards).not.toBe(source.linkedStandards);
    });
    it('clears a field the source does not have', () => {
        const bare = q('bare');
        const out = bulkCopyMeta([bare, source], pick('src'), bare, ['language', 'cefr']);
        expect(out[1].contentLanguage).toBeUndefined();
    });

    describe('grammar lives in the framework chips', () => {
        const ib = { descriptorId: 'ib-1', framework: 'ib' } as never;
        const stale = { descriptorId: G2, framework: 'grammar' } as never;

        it('replaces the target grammar chips as a set and keeps its other framework links', () => {
            const target = q('t', {
                frameworkDescriptors: [ib, stale],
                linkedGrammarItemIds: [G2],
                linkedGrammarItemId: G2,
            });
            const only = q('src2', { linkedGrammarItemId: G1 });
            const out = bulkCopyMeta([only, target], pick('t'), only, ['grammar']);
            const result = out[1];
            expect(result.frameworkDescriptors?.map((d) => d.descriptorId)).toEqual(['ib-1', G1]);
            expect(result.linkedGrammarItemIds).toEqual([G1]);
            expect(result.linkedGrammarItemId).toBe(G1);
        });

        it('copies grammar the source holds only as chips', () => {
            const chipSource = q('c', { frameworkDescriptors: [{ ...(stale as object), descriptorId: G1 } as never] });
            const out = bulkCopyMeta([chipSource, q('t')], pick('t'), chipSource, ['grammar']);
            expect(out[1].linkedGrammarItemIds).toEqual([G1]);
        });

        it('copies what the readers see when the source ids and chips disagree: the ids win', () => {
            const conflicted = q('c', {
                linkedGrammarItemIds: [G1],
                linkedGrammarItemId: G1,
                frameworkDescriptors: [{ ...(stale as object), descriptorId: G2 } as never],
            });
            const out = bulkCopyMeta([conflicted, q('t')], pick('t'), conflicted, ['grammar']);
            expect(out[1].frameworkDescriptors?.map((d) => d.descriptorId)).toEqual([G1]);
            expect(out[1].linkedGrammarItemIds).toEqual([G1]);
        });

        it('clears the target grammar when the source has none, so the reader no longer returns it', () => {
            const target = q('t', {
                frameworkDescriptors: [ib, stale],
                linkedGrammarItemIds: [G2],
                linkedGrammarItemId: G2,
            });
            const bare = q('bare');
            const out = bulkCopyMeta([bare, target], pick('t'), bare, ['grammar']);
            expect(out[1].frameworkDescriptors?.map((d) => d.descriptorId)).toEqual(['ib-1']);
            expect(out[1].linkedGrammarItemIds).toBeUndefined();
            expect(out[1].linkedGrammarItemId).toBeUndefined();
        });
    });
});
