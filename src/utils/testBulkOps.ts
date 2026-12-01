import { grammarItemToFrameworkDescriptor } from '../data/grammarStandards';
import { getQuestionGrammarIds, withGrammarIds } from './grammarLinks';
import { duplicateQuestion } from './testQuestionClone';
import type { LinkedFrameworkDescriptor, TestQuestion } from '../types';

/** The metadata a bulk "apply from the open question" can copy; none of it changes how a question scores. */
export type BulkMetaField = 'standards' | 'cefr' | 'grammar' | 'language';

/**
 * The ids from `anchorId` to `targetId` inclusive, in the order shown. A missing anchor behaves like a
 * plain pick of the target, so the first shift-click on an empty selection selects just that row.
 */
export function rangeBetween(order: readonly string[], anchorId: string | null, targetId: string): string[] {
    const to = order.indexOf(targetId);
    if (to < 0) return [];
    const from = anchorId === null ? -1 : order.indexOf(anchorId);
    if (from < 0) return [targetId];
    const [start, end] = from <= to ? [from, to] : [to, from];
    return order.slice(start, end + 1);
}

/** Drops ids whose question no longer exists, so a deleted row cannot linger in the selection. */
export function pruneSelection(selected: ReadonlySet<string>, questions: readonly TestQuestion[]): Set<string> {
    const live = new Set(questions.map((q) => q.id));
    const next = new Set([...selected].filter((id) => live.has(id)));
    return next.size === selected.size ? (selected as Set<string>) : next;
}

/** How a selection relates to what the rail currently shows and to the test's own problems. */
export function describeSelection(
    selected: ReadonlySet<string>,
    visibleIds: ReadonlySet<string>,
    issuesByQuestion: ReadonlyMap<string, readonly string[]>
): { total: number; hidden: number; withIssues: number } {
    let hidden = 0;
    let withIssues = 0;
    for (const id of selected) {
        if (!visibleIds.has(id)) hidden += 1;
        if ((issuesByQuestion.get(id)?.length ?? 0) > 0) withIssues += 1;
    }
    return { total: selected.size, hidden, withIssues };
}

/**
 * The source's grammar as framework chips, for exactly the ids `getQuestionGrammarIds` reads from it: the
 * id fields take precedence over the chips, so a chip the ids no longer name is stale and is not copied,
 * and an id with no chip gets one built from the grammar data.
 */
function effectiveGrammarChips(source: TestQuestion): LinkedFrameworkDescriptor[] {
    const chips = new Map(
        (source.frameworkDescriptors ?? []).filter((d) => d.framework === 'grammar').map((d) => [d.descriptorId, d])
    );
    return getQuestionGrammarIds(source).flatMap((id) => {
        const chip = chips.get(id) ?? grammarItemToFrameworkDescriptor(id);
        return chip ? [chip] : [];
    });
}

const within = (selected: ReadonlySet<string>, q: TestQuestion) => selected.has(q.id);

export function bulkSetPoints(
    questions: readonly TestQuestion[],
    selected: ReadonlySet<string>,
    points: number
): TestQuestion[] {
    return questions.map((q) => (within(selected, q) ? { ...q, points } : q));
}

export function bulkSetLanguage(
    questions: readonly TestQuestion[],
    selected: ReadonlySet<string>,
    contentLanguage: string | undefined
): TestQuestion[] {
    return questions.map((q) => (within(selected, q) ? { ...q, contentLanguage } : q));
}

export function bulkMoveToSection(
    questions: readonly TestQuestion[],
    selected: ReadonlySet<string>,
    sectionId: string | undefined
): TestQuestion[] {
    return questions.map((q) => (within(selected, q) ? { ...q, sectionId } : q));
}

export function bulkRemove(questions: readonly TestQuestion[], selected: ReadonlySet<string>): TestQuestion[] {
    return questions.filter((q) => !within(selected, q));
}

/** Each selected question gets a fresh-id copy right after it; returns the new list and the copies' ids. */
export function bulkDuplicate(
    questions: readonly TestQuestion[],
    selected: ReadonlySet<string>
): { questions: TestQuestion[]; copyIds: string[] } {
    const copyIds: string[] = [];
    const next = questions.flatMap((q) => {
        if (!within(selected, q)) return [q];
        const copy = duplicateQuestion(q);
        copyIds.push(copy.id);
        return [q, copy];
    });
    return { questions: next, copyIds };
}

/**
 * Copies the chosen metadata from `source` onto every selected question except the source itself.
 * Grammar tags keep their two-field contract: `linkedGrammarItemId` mirrors the first of the list.
 */
export function bulkCopyMeta(
    questions: readonly TestQuestion[],
    selected: ReadonlySet<string>,
    source: TestQuestion,
    fields: readonly BulkMetaField[]
): TestQuestion[] {
    const patch: Partial<TestQuestion> = {};
    if (fields.includes('standards')) patch.linkedStandards = source.linkedStandards?.map((s) => ({ ...s }));
    if (fields.includes('cefr')) patch.linkedCefrDescriptors = source.linkedCefrDescriptors?.map((d) => ({ ...d }));
    if (fields.includes('language')) patch.contentLanguage = source.contentLanguage;
    const sourceGrammar = fields.includes('grammar') ? effectiveGrammarChips(source) : null;
    return questions.map((q) => {
        if (!within(selected, q) || q.id === source.id) return q;
        const patched = { ...q, ...patch };
        if (!sourceGrammar) return patched;
        // Grammar lives in the framework chips (the ids are derived from them), so the target's own grammar
        // chips are replaced as a set and its other framework links are kept.
        const kept = (patched.frameworkDescriptors ?? []).filter((d) => d.framework !== 'grammar');
        return withGrammarIds(patched, [...kept, ...sourceGrammar.map((d) => ({ ...d }))]);
    });
}
