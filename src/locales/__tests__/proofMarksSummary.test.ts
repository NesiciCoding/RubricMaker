import { describe, it, expect } from 'vitest';
import i18next from 'i18next';
import en from '../en.json';
import nl from '../nl.json';
import fr from '../fr.json';
import de from '../de.json';
import es from '../es.json';

const locales = { en, nl, fr, de, es };

/**
 * `proofMarks.rail.summary` reports two independent counts (marks, lines) in one sentence.
 * Driving both plural forms off a single `count` option reads "2 marks across 1 lines" whenever
 * they differ — each half must be translated (and so pluralized) against its own count before
 * being spliced into the sentence.
 */
describe('proofMarks.rail.summary pluralizes marks and lines independently', () => {
    for (const [lang, translation] of Object.entries(locales)) {
        it(`${lang} does not pluralize the singular count of either part`, async () => {
            const i18n = i18next.createInstance();
            await i18n.init({ lng: lang, resources: { [lang]: { translation } } });

            const marksOne = i18n.t('proofMarks.rail.summaryMarks', { count: 1 });
            const marksMany = i18n.t('proofMarks.rail.summaryMarks', { count: 2 });
            const linesOne = i18n.t('proofMarks.rail.summaryLines', { count: 1 });
            const linesMany = i18n.t('proofMarks.rail.summaryLines', { count: 2 });
            expect(marksOne).not.toBe(marksMany);
            expect(linesOne).not.toBe(linesMany);

            // The real-world bug case: several marks sharing one row/line.
            const summary = i18n.t('proofMarks.rail.summary', { marks: marksMany, lines: linesOne });
            expect(summary).toContain(linesOne);
            expect(summary).not.toContain(linesMany);
            expect(summary).toContain(marksMany);
            expect(summary).not.toContain('{{');
        });
    }
});
