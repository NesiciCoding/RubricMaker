import type { TFunction } from 'i18next';
import { formatShortDate } from './dateInput';

function dayKey(iso: string): string {
    return new Date(iso).toDateString();
}

export function dateGroupLabel(iso: string, t: TFunction, locale?: string): string {
    const key = dayKey(iso);
    if (key === new Date().toDateString()) return t('dashboard.date_today', 'Today');
    if (key === new Date(Date.now() - 86_400_000).toDateString()) return t('dashboard.date_yesterday', 'Yesterday');
    return formatShortDate(iso, locale);
}
