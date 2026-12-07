import type { LinkedFrameworkDescriptor } from '../types';
import { grammarItemToFrameworkDescriptor, resolveGrammarItemId } from '../data/grammarStandards';

/** The grammar-tag fields a test question and a flashcard card share. */
export interface GrammarTagged {
    frameworkDescriptors?: LinkedFrameworkDescriptor[];
    linkedGrammarItemIds?: string[];
    linkedGrammarItemId?: string;
}

/** All grammar item ids linked to a question or card: prefers the explicit multi field, then framework chips, then the legacy single field. */
export function getLinkedGrammarIds(item: GrammarTagged): string[] {
    if (item.linkedGrammarItemIds && item.linkedGrammarItemIds.length > 0) return [...item.linkedGrammarItemIds];
    const fromChips = (item.frameworkDescriptors ?? [])
        .filter((d) => d.framework === 'grammar')
        .map((d) => d.descriptorId);
    if (fromChips.length > 0) return fromChips;
    if (item.linkedGrammarItemId) return [item.linkedGrammarItemId];
    return [];
}

export const getQuestionGrammarIds = getLinkedGrammarIds;

/** Keeps linkedGrammarItemIds / legacy linkedGrammarItemId derived from framework chips (single source of truth for the picker). */
export function withGrammarIds<T extends GrammarTagged>(item: T, frameworkDescriptors: LinkedFrameworkDescriptor[]): T {
    const ids = frameworkDescriptors.filter((d) => d.framework === 'grammar').map((d) => d.descriptorId);
    return {
        ...item,
        frameworkDescriptors,
        linkedGrammarItemIds: ids.length > 0 ? ids : undefined,
        // Legacy single field stays populated with the first id so older aggregations/exports keep working.
        linkedGrammarItemId: ids[0],
    };
}

/**
 * The framework chips to show for an item, with grammar ids that were set without a chip — by the
 * retired grammar dropdowns or an import — restored as grammar chips. Returns the stored array itself
 * when nothing is missing, so callers can tell a no-op apart.
 */
export function withLegacyGrammarChips(item: GrammarTagged): LinkedFrameworkDescriptor[] {
    const frameworkDescriptors = item.frameworkDescriptors ?? [];
    const legacyIds = getLinkedGrammarIds({ ...item, frameworkDescriptors: undefined });
    if (legacyIds.length === 0) return frameworkDescriptors;
    const existing = new Set(frameworkDescriptors.filter((d) => d.framework === 'grammar').map((d) => d.descriptorId));
    const restored = legacyIds
        .filter((id) => !existing.has(id) && !existing.has(resolveGrammarItemId(id)))
        .flatMap((id) => {
            const descriptor = grammarItemToFrameworkDescriptor(id);
            return descriptor && !existing.has(descriptor.descriptorId) ? [descriptor] : [];
        });
    return restored.length === 0 ? frameworkDescriptors : [...frameworkDescriptors, ...restored];
}

/**
 * Parses user-pasted or imported grammar id lists. Accepts arrays, or strings split on
 * commas, semicolons, pipes, or newlines — with surrounding punctuation/whitespace trimmed
 * and legacy ids resolved, so `gr-mech-end-punctuation, gr-mech-question-mark;` just works.
 */
export function parseGrammarIdList(input: unknown): string[] {
    const raw: string[] = Array.isArray(input)
        ? input.filter((v): v is string => typeof v === 'string')
        : typeof input === 'string'
          ? input.split(/[,;|\n]+/)
          : [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (let token of raw) {
        // Trim whitespace plus common wrapping punctuation: quotes, brackets, trailing periods.
        token = token
            .trim()
            .replace(/^['"([{<]+|['")\]}>.:]+$/g, '')
            .trim();
        if (!token) continue;
        const resolved = resolveGrammarItemId(token);
        if (seen.has(resolved)) continue;
        seen.add(resolved);
        out.push(resolved);
    }
    return out;
}

/** One imported part tag (a paradigm column, a marking point): a grammar id, or nothing. */
export function importGrammarTag(raw: unknown): string | undefined {
    return typeof raw === 'string' ? parseGrammarIdList(raw)[0] : undefined;
}

/** Imported per-chunk tags, kept by position ('' for an untagged chunk); nothing when none is set. */
export function importGrammarTagList(raw: unknown): string[] | undefined {
    if (!Array.isArray(raw)) return undefined;
    const tags = raw.map((v) => importGrammarTag(v) ?? '');
    return tags.some(Boolean) ? tags : undefined;
}
