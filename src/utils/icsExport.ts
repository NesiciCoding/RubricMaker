import { dedupeIcsEvents, type IcsEvent } from './icsEvents';

export type { IcsEvent } from './icsEvents';
export { collectAssignmentIcsEvents, dedupeIcsEvents } from './icsEvents';

function toIcsDate(iso: string): string {
    return new Date(iso).toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
}

function escapeIcsText(value: string): string {
    return value
        .replace(/\\/g, '\\\\')
        .replace(/;/g, '\\;')
        .replace(/,/g, '\\,')
        .replace(/[\r\n]+/g, ' ');
}

export function buildIcs(events: IcsEvent[]): string {
    const dtstamp = toIcsDate(new Date().toISOString());
    const lines = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//RubricMaker//Assessment Dates//EN',
        ...dedupeIcsEvents(events).flatMap((e) => [
            'BEGIN:VEVENT',
            `UID:${e.uid}`,
            `DTSTAMP:${dtstamp}`,
            `DTSTART:${toIcsDate(e.dueDate)}`,
            `SUMMARY:${escapeIcsText(e.title)}`,
            'END:VEVENT',
        ]),
        'END:VCALENDAR',
    ];
    return lines.join('\r\n');
}
