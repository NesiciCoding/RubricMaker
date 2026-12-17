import i18n from 'i18next';

export type DateInput = Date | string | number;

function toValidDate(value: DateInput): Date | null {
    const date = value instanceof Date ? value : new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
}

function activeLocale(locale?: string): string {
    return locale || i18n.language || 'en';
}

/** Formats a date with the active app language unless an explicit locale is supplied. */
export function formatDate(value: DateInput, locale?: string, options?: Intl.DateTimeFormatOptions): string {
    const date = toValidDate(value);
    return date ? date.toLocaleDateString(activeLocale(locale), options) : '';
}

/** Formats a date and time with the active app language unless an explicit locale is supplied. */
export function formatDateTime(value: DateInput, locale?: string, options?: Intl.DateTimeFormatOptions): string {
    const date = toValidDate(value);
    return date ? date.toLocaleString(activeLocale(locale), options) : '';
}

/** Formats a clock time (2-digit hour and minute by default) in the active app language. */
export function formatTime(
    value: DateInput,
    locale?: string,
    options: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' }
): string {
    const date = toValidDate(value);
    return date ? date.toLocaleTimeString(activeLocale(locale), options) : '';
}
