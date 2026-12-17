import type { NewsFlash, Student } from '../types';

function parseTimestamp(value: string | undefined): number | null {
    if (!value) return null;
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
}

/**
 * True when a student may see the flash at `now`: published, unexpired and targeted to their
 * class (or to every class when no class is targeted). Malformed schedule timestamps are
 * ignored, matching the server-side `get_my_news_flash_ids()` check (migration 126).
 */
export function isNewsFlashVisibleToStudent(
    flash: NewsFlash,
    student: Pick<Student, 'classId'>,
    now: number = Date.now()
): boolean {
    const publishAt = parseTimestamp(flash.publishAt);
    if (publishAt !== null && publishAt > now) return false;
    const expiresAt = parseTimestamp(flash.expiresAt);
    if (expiresAt !== null && expiresAt <= now) return false;
    if (flash.classIds && flash.classIds.length > 0) {
        if (!student.classId || !flash.classIds.includes(student.classId)) return false;
    }
    return true;
}
