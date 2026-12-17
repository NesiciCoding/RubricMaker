export interface IcsEvent {
    uid: string;
    title: string;
    /** ISO-8601 datetime of the event (deadline or opening time). */
    dueDate: string;
}

export type IcsAssignmentKind = 'essay' | 'test';

export interface IcsAssignmentWindow {
    kind: IcsAssignmentKind;
    /** Stable group id: essay teacherKey or test id. */
    key: string;
    title: string;
    opensAt?: string | null;
    expiresAt?: string | null;
}

export interface IcsAssignmentEventLabels {
    opens: (title: string) => string;
}

function toCompactIcsDate(iso: string): string {
    return new Date(iso).toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
}

function isValidDate(iso: string | null | undefined): iso is string {
    return typeof iso === 'string' && iso.length > 0 && !Number.isNaN(new Date(iso).getTime());
}

/** Drops duplicate VEVENTs that share a UID, keeping the first occurrence. */
export function dedupeIcsEvents(events: IcsEvent[]): IcsEvent[] {
    const seen = new Set<string>();
    return events.filter((event) => {
        if (seen.has(event.uid)) return false;
        seen.add(event.uid);
        return true;
    });
}

/**
 * Turns assignment windows into calendar events: one at the deadline and, when set, one at the
 * opening time. Rows for different students that share the same group and timestamp collapse to a
 * single event.
 */
export function collectAssignmentIcsEvents(
    assignments: IcsAssignmentWindow[],
    labels: IcsAssignmentEventLabels
): IcsEvent[] {
    const events = new Map<string, IcsEvent>();
    const add = (uid: string, title: string, dueDate: string) => {
        if (!events.has(uid)) events.set(uid, { uid, title, dueDate });
    };
    for (const assignment of assignments) {
        const base = `${assignment.kind}-${assignment.key}`;
        if (isValidDate(assignment.expiresAt)) {
            add(
                `${base}-due-${toCompactIcsDate(assignment.expiresAt)}@rubricmaker`,
                assignment.title,
                assignment.expiresAt
            );
        }
        if (isValidDate(assignment.opensAt)) {
            add(
                `${base}-open-${toCompactIcsDate(assignment.opensAt)}@rubricmaker`,
                labels.opens(assignment.title),
                assignment.opensAt
            );
        }
    }
    return Array.from(events.values());
}
