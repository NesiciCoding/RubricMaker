import type { AcademicYear } from './roster';

/**
 * Metadata for a scanned image of student work (Phase 33). The image bytes live only
 * in IndexedDB (scanStore) while offline and, when connected, in the `scans` Storage
 * bucket referenced by `storagePath` — never inline on this record, matching
 * SessionRecording. The recognised text is kept here; the image is subject to the
 * discard-after-OCR default and the one-academic-year retention cap.
 */
/**
 * A raw RGBA image buffer — structurally compatible with the DOM `ImageData`, so a real
 * `ImageData` satisfies it. Shared by the scan preprocessing and document-crop utilities
 * (`src/utils/preprocessScan.ts`, `src/utils/documentCrop.ts`).
 */
export interface RgbaImage {
    data: Uint8ClampedArray;
    width: number;
    height: number;
}

export interface Scan {
    id: string;
    /** Grade record / student this scan belongs to, when captured during grading. */
    studentId?: string;
    /** Rubric or assignment the scan is filed under, when applicable. */
    rubricId?: string;
    /** Path in the `scans` bucket once uploaded; absent while local-only. */
    storagePath?: string;
    /** OCR transcription (teacher-editable before it's saved to a grade). */
    ocrText: string;
    /** Mean per-word OCR confidence in [0, 1], or undefined before recognition. */
    ocrConfidence?: number;
    /** Tesseract language(s) used, e.g. `'eng'` or `'eng+nld'`. */
    lang?: string;
    /** Academic year the scan was captured in; the retention sweep purges by this. */
    schoolYear: AcademicYear;
    createdAt: string; // ISO date string
    /** True once the blob + metadata are pushed to Supabase (connected mode). */
    synced?: boolean;
}

/**
 * Per-user settings for the scan-and-OCR feature (Phase 33). Read through
 * `resolveScanOcrSettings` (src/utils/scanSettings.ts) so every field has a safe
 * default when the slice is absent.
 */
export interface ScanOcrSettings {
    /**
     * Keep the scanned image after its text is confirmed, instead of discarding it.
     * Defaults to false (discard-after-OCR) — the privacy-preserving choice.
     */
    keepImage: boolean;
    /** Default Tesseract language for recognition, e.g. `'eng'`. */
    defaultLang: string;
    /**
     * Deferred (Phase 33.6): opt into server-side cloud handwriting OCR. Not wired in
     * Phase 33 — the field exists so the setting can be added later without a reshape.
     */
    serverSide?: boolean;
}
