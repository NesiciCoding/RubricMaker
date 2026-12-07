import { grammarItemToFrameworkDescriptor, resolveGrammarItemId } from '../data/grammarStandards';
import type { CefrLevel, Test, TestQuestion } from '../types';
import { getQuestionGrammarIds } from './grammarLinks';
import { questionCefrLevel } from './responseGridOrder';
import { CEFR_LEVELS } from '../data/cefrDescriptors';

/** What a results matrix can group or filter its question columns by. */
export type QuestionFacetKind = 'section' | 'grammar' | 'standard' | 'descriptor' | 'cefr';

export const QUESTION_FACET_KINDS: QuestionFacetKind[] = ['section', 'grammar', 'standard', 'descriptor', 'cefr'];

export type FacetLang = 'en' | 'nl';

export interface QuestionFacetValue {
    kind: QuestionFacetKind;
    key: string;
    label: string;
}

export interface FacetOption extends QuestionFacetValue {
    /** How many questions carry this value. */
    count: number;
}

export interface ColumnFilter {
    kind: QuestionFacetKind;
    key: string;
}

export interface ColumnGroup<T> {
    /** Null for the trailing group of columns that carry no value of the grouped facet. */
    key: string | null;
    label: string | null;
    columns: T[];
}

function grammarLabel(question: TestQuestion, id: string, lang: FacetLang): string {
    // An item's own label ("Simple (have/has + past participle)") only reads with its topic in front.
    const chip =
        grammarItemToFrameworkDescriptor(id) ??
        question.frameworkDescriptors?.find((d) => d.framework === 'grammar' && d.descriptorId === id);
    if (!chip) return id;
    return lang === 'nl'
        ? `${chip.categoryLabelNl} · ${chip.descriptionNl}`
        : `${chip.categoryLabelEn} · ${chip.descriptionEn}`;
}

/** The values a question carries for one facet, most significant first, each key once (imports can repeat a link). */
export function questionFacetValues(
    test: Test,
    question: TestQuestion,
    kind: QuestionFacetKind,
    lang: FacetLang = 'en'
): QuestionFacetValue[] {
    const seen = new Set<string>();
    return rawFacetValues(test, question, kind, lang).filter((v) => !seen.has(v.key) && !!seen.add(v.key));
}

function rawFacetValues(
    test: Test,
    question: TestQuestion,
    kind: QuestionFacetKind,
    lang: FacetLang
): QuestionFacetValue[] {
    switch (kind) {
        case 'section': {
            const index = test.sections?.findIndex((s) => s.id === question.sectionId) ?? -1;
            if (index < 0) return [];
            const section = test.sections![index];
            return [{ kind, key: section.id, label: section.title.trim() || `${index + 1}` }];
        }
        case 'grammar': {
            const ids = getQuestionGrammarIds(question).map(resolveGrammarItemId);
            return ids.map((id) => ({ kind, key: id, label: grammarLabel(question, id, lang) }));
        }
        case 'standard':
            return (question.linkedStandards ?? []).map((s) => ({
                kind,
                key: s.guid,
                label: s.statementNotation?.trim() || s.description,
            }));
        case 'descriptor': {
            const cefr = (question.linkedCefrDescriptors ?? []).map((d) => ({
                kind,
                key: `cefr:${d.descriptorId}`,
                label: `${d.level} · ${lang === 'nl' ? d.descriptionNl : d.descriptionEn}`,
            }));
            const framework = (question.frameworkDescriptors ?? [])
                .filter((d) => d.framework !== 'grammar')
                .map((d) => ({
                    kind,
                    key: `${d.framework}:${d.descriptorId}`,
                    label: `${lang === 'nl' ? d.categoryLabelNl : d.categoryLabelEn} · ${
                        lang === 'nl' ? d.descriptionNl : d.descriptionEn
                    }`,
                }));
            return [...cefr, ...framework];
        }
        case 'cefr': {
            const level = questionCefrLevel(test, question);
            return level ? [{ kind, key: level, label: level }] : [];
        }
    }
}

/** Every value of a facet used in the test, in a stable order: sections and CEFR levels in their natural order, everything else by first appearance. */
export function facetOptions(test: Test, kind: QuestionFacetKind, lang: FacetLang = 'en'): FacetOption[] {
    const byKey = new Map<string, FacetOption>();
    for (const question of test.questions) {
        for (const value of questionFacetValues(test, question, kind, lang)) {
            const existing = byKey.get(value.key);
            if (existing) existing.count++;
            else byKey.set(value.key, { ...value, count: 1 });
        }
    }
    const options = [...byKey.values()];
    if (kind === 'section') {
        const order = new Map((test.sections ?? []).map((s, i) => [s.id, i]));
        options.sort((a, b) => (order.get(a.key) ?? 0) - (order.get(b.key) ?? 0));
    } else if (kind === 'cefr') {
        options.sort((a, b) => CEFR_LEVELS.indexOf(a.key as CefrLevel) - CEFR_LEVELS.indexOf(b.key as CefrLevel));
    }
    return options;
}

/** The facets this test has at least one value for, so empty choices are never offered. */
export function availableFacetKinds(test: Test): QuestionFacetKind[] {
    return QUESTION_FACET_KINDS.filter((kind) =>
        test.questions.some((q) => questionFacetValues(test, q, kind).length > 0)
    );
}

export function questionMatchesFilter(test: Test, question: TestQuestion, filter: ColumnFilter | null): boolean {
    if (!filter) return true;
    return questionFacetValues(test, question, filter.kind).some((v) => v.key === filter.key);
}

/**
 * Splits columns into contiguous groups by a facet, in the facet's option order, keeping the
 * incoming column order inside each group. A question with several values (two grammar points)
 * goes under its first; `preferKey` puts it under that value instead when it carries it, so a
 * filtered value is never split away from its own group.
 */
export function groupQuestionColumns<T>(
    test: Test,
    columns: T[],
    questionOf: (column: T) => TestQuestion,
    kind: QuestionFacetKind | null,
    lang: FacetLang = 'en',
    preferKey?: string
): ColumnGroup<T>[] {
    if (!kind) return [{ key: null, label: null, columns }];
    const options = facetOptions(test, kind, lang);
    const groups = new Map<string, ColumnGroup<T>>(
        options.map((o) => [o.key, { key: o.key, label: o.label, columns: [] as T[] }])
    );
    const rest: T[] = [];
    for (const column of columns) {
        const values = questionFacetValues(test, questionOf(column), kind, lang);
        const primary = values.find((v) => v.key === preferKey) ?? values[0];
        if (primary) groups.get(primary.key)?.columns.push(column);
        else rest.push(column);
    }
    const out = [...groups.values()].filter((g) => g.columns.length > 0);
    if (rest.length > 0) out.push({ key: null, label: null, columns: rest });
    return out;
}

const FILTER_SEPARATOR = '::';

export function encodeColumnFilter(filter: ColumnFilter | null): string {
    return filter ? `${filter.kind}${FILTER_SEPARATOR}${filter.key}` : '';
}

export function decodeColumnFilter(value: string): ColumnFilter | null {
    const at = value.indexOf(FILTER_SEPARATOR);
    if (at < 0) return null;
    const kind = value.slice(0, at) as QuestionFacetKind;
    if (!QUESTION_FACET_KINDS.includes(kind)) return null;
    return { kind, key: value.slice(at + FILTER_SEPARATOR.length) };
}
