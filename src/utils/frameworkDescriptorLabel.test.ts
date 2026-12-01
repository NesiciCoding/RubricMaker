import { describe, it, expect } from 'vitest';
import { frameworkDescriptorLabel } from './frameworkDescriptorLabel';
import { grammarItemToFrameworkDescriptor } from '../data/grammarStandards';

describe('frameworkDescriptorLabel', () => {
    it('prefixes the grammar category so the tense is visible', () => {
        const d = grammarItemToFrameworkDescriptor('gr-present-continuous-affirmative')!;
        expect(frameworkDescriptorLabel(d)).toBe('Present Continuous: Affirmative (am/is/are + -ing)');
    });

    it('does not repeat a category the description already starts with', () => {
        expect(
            frameworkDescriptorLabel({
                framework: 'grammar',
                categoryLabelEn: 'Passive Voice',
                descriptionEn: 'Passive Voice basics',
            })
        ).toBe('Passive Voice basics');
    });

    it('leaves other frameworks untouched', () => {
        expect(
            frameworkDescriptorLabel({
                framework: 'blooms',
                categoryLabelEn: 'Apply',
                descriptionEn: 'Can apply a rule',
            })
        ).toBe('Can apply a rule');
    });
});
