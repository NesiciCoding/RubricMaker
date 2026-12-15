import { FROM_QUEUE_PARAM, returnPathFromParam } from './gradingQueue';

/** A task page opened from the portal's Assignments tab, carrying the way back (#1526). */
export function portalTaskPath(taskPath: string, studentId: string): string {
    const back = `/portal/${encodeURIComponent(studentId)}?tab=assignments`;
    return `${taskPath}?${FROM_QUEUE_PARAM}=${encodeURIComponent(back)}`;
}

/** The portal page a task page should return to, or undefined unless `from` names one. */
export function portalReturnPath(params: URLSearchParams): string | undefined {
    const path = returnPathFromParam(params.get(FROM_QUEUE_PARAM));
    return path?.startsWith('/portal/') ? path : undefined;
}
