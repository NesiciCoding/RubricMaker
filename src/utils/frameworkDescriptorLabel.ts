import type { LinkedFrameworkDescriptor } from '../types';

/**
 * Grammar item and vocabulary theme labels are written to sit under their category in the picker
 * ("Affirmative (am, verb +ing)", "Fruit"), so on their own — in an export or summary — they don't say
 * which tense or topic they belong to. Prefix the category;
 * other frameworks already carry self-contained descriptions.
 */
export function frameworkDescriptorLabel(
    descriptor: Pick<LinkedFrameworkDescriptor, 'framework' | 'categoryLabelEn' | 'descriptionEn'>
): string {
    if (descriptor.framework !== 'grammar' && descriptor.framework !== 'vocab') return descriptor.descriptionEn;
    const category = descriptor.categoryLabelEn.trim();
    if (!category || descriptor.descriptionEn.toLowerCase().startsWith(category.toLowerCase())) {
        return descriptor.descriptionEn;
    }
    return `${category}: ${descriptor.descriptionEn}`;
}
