import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import i18n from 'i18next';
import { initTestI18n } from '../test-utils/initI18n';
import nl from '../locales/nl.json';
import { formatDate, formatDateTime, formatTime } from './dateFormat';

const DATE = new Date(2026, 2, 5, 14, 5, 9);

describe('date formatting helpers', () => {
    beforeAll(async () => {
        await initTestI18n();
        if (!i18n.hasResourceBundle('nl', 'translation')) {
            i18n.addResourceBundle('nl', 'translation', nl);
        }
    });

    afterAll(async () => {
        await i18n.changeLanguage('en');
    });

    it('formats dates differently for different app languages', () => {
        expect(formatDate(DATE, 'en')).toBe(DATE.toLocaleDateString('en'));
        expect(formatDate(DATE, 'nl')).toBe(DATE.toLocaleDateString('nl'));
        expect(formatDate(DATE, 'nl')).not.toBe(formatDate(DATE, 'en'));
        expect(formatDate(DATE, 'de', { dateStyle: 'medium' })).toBe(
            DATE.toLocaleDateString('de', { dateStyle: 'medium' })
        );
    });

    it('uses the active i18next language when no locale is passed', async () => {
        await i18n.changeLanguage('nl');
        expect(formatDate(DATE)).toBe(DATE.toLocaleDateString('nl'));
        expect(formatDateTime(DATE)).toBe(DATE.toLocaleString('nl'));
        expect(formatTime(DATE)).toBe(DATE.toLocaleTimeString('nl', { hour: '2-digit', minute: '2-digit' }));

        await i18n.changeLanguage('en');
        expect(formatDate(DATE)).toBe(DATE.toLocaleDateString('en'));
    });

    it('passes through date/time options and returns empty text for invalid dates', () => {
        expect(formatDate(DATE, 'en', { year: 'numeric', month: 'long' })).toBe(
            DATE.toLocaleDateString('en', { year: 'numeric', month: 'long' })
        );
        expect(formatTime(DATE, 'en', { hour: '2-digit', minute: '2-digit', second: '2-digit' })).toBe(
            DATE.toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
        );
        expect(formatDateTime(DATE, 'en', { dateStyle: 'medium', timeStyle: 'short' })).toBe(
            DATE.toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' })
        );
        expect(formatDate('not-a-date')).toBe('');
        expect(formatDateTime('not-a-date')).toBe('');
        expect(formatTime('not-a-date')).toBe('');
    });
});
