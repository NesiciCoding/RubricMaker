import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
    X,
    Camera,
    Upload,
    ScanLine,
    RotateCcw,
    Check,
    AlertTriangle,
    Trash2,
    Users,
    ChevronUp,
    ChevronDown,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Modal from '../ui/Modal';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { useConfirm } from '../../hooks/useConfirm';
import { useCameraCapture } from '../../hooks/useCameraCapture';
import { importScanFiles, type ScanImage } from '../../utils/scanImport';
import { fileToDataUrl } from '../../utils/fileToDataUrl';
import { imageSourceToRgbaImage, rgbaImageToDataUrl } from '../../utils/rgbaImageCanvas';
import { orderCorners, cropQuadrilateral, type Point } from '../../utils/documentCrop';
import { preprocessScan } from '../../utils/preprocessScan';
import { ANSWER_SHEET_LAYOUT, EXAM_PAGE_MM, hotTextMirrorParts, optionLetter } from '../../utils/testExamContent';
import { versionLabels, versionedTest } from '../../utils/testVersions';
import { gridAnswerModel, isMultiSelectGrid, type GridAnswerModel } from '../../utils/examGridAnswers';
import { parseMatrixPicks } from '../../../supabase/functions/_shared/testScoring';
import ImageLabelAnswer from './ImageLabelAnswer';
import NumberLineValueFields from './NumberLineValueFields';
import MatrixAnswer from './MatrixAnswer';
import { ShortAnswerInput } from './TextAnswer';
import { writtenPartsModel, type WrittenPartsModel } from '../../utils/examWrittenAnswers';
import { TWO_PART_KEYS, twoPartSubQuestion, twoPartSubValue, withTwoPartSubValue } from '../../utils/twoPart';
import { deliveredQuestions, deliveredTest, deliveredVariantIds } from '../../utils/variantDelivery';
import {
    detectScannedAnswers,
    mergeScannedAnswers,
    UnsupportedAnswerSheetError,
    writtenTextToResponse,
    type ScannedAnswer,
} from '../../utils/examScanAnswers';
import { decodeAnswerSheetQr } from '../../utils/examScanQr';
import { cropAnswerSheetNameRegion, matchStudentByName } from '../../utils/examScanStudentMatch';
import { groupPagesByStudent, pageCountMismatches, unassignedPages } from '../../utils/examScanBatch';
import { OcrUnavailableError } from '../../utils/ocrErrors';
import { createOcrSession } from '../../utils/textExtraction';
import { calcStudentTestRawPoints } from '../../utils/testCalc';
import { nanoid } from '../../utils/nanoid';
import type { RgbaImage, Student, StudentTest, Test, TestAnswer, TestQuestion } from '../../types';

interface Props {
    test: Test;
    students: Student[];
    studentTests: StudentTest[];
    /** Tesseract language(s) for the name-reading fallback, e.g. `'eng'` or `'eng+nld'`. */
    defaultLang: string;
    onSave: (st: StudentTest) => void;
    onClose: () => void;
}

type Phase = 'intake' | 'processing' | 'review' | 'done';

interface CornerFraction {
    fx: number;
    fy: number;
}

interface BatchPage {
    id: string;
    blob: Blob;
    previewUrl: string;
    sourceName: string;
    /** 0-based page index inside the picked PDF, when the source was a PDF. */
    sourcePage?: number;
    /** Empty until the teacher assigns a student. */
    studentId: string;
    /** QR payload fields, when the sheet's optional identification QR was read. */
    qrTestId?: string;
    qrStudentId?: string;
    qrPageCount?: number;
    qrVariantIds?: string[];
    /** Answer-sheet layout version the page was printed with. */
    qrLayout?: number;
    /** Four page corners as fractions of the image; null = the image is already the page. */
    corners: CornerFraction[] | null;
    /** Detection failure for this page, if any. */
    error?: string;
}

const PX_PER_MM = 4;

function parseIdArray(response: string): string[] {
    try {
        const parsed: unknown = JSON.parse(response);
        return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
    } catch {
        return [];
    }
}

function parseIndexArray(response: string): number[] {
    try {
        const parsed: unknown = JSON.parse(response);
        return Array.isArray(parsed) ? parsed.filter((v): v is number => Number.isInteger(v)) : [];
    } catch {
        return [];
    }
}

function GridAnswerEditor({
    model,
    response,
    ambiguousParts,
    onChange,
}: {
    model: GridAnswerModel;
    response: string;
    ambiguousParts: number[];
    onChange: (response: string) => void;
}) {
    const { t } = useTranslation();
    const values = model.fromResponse(response);
    const ambiguous = new Set(ambiguousParts);
    const pick = (row: number, value: string) =>
        onChange(model.toResponse(values.map((v, i) => (i === row ? value || null : v))));
    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {ambiguousParts.length > 0 && (
                <p className="text-xs" role="note" style={{ margin: 0, color: 'var(--red-text)' }}>
                    {t('tests.scan.grid_ambiguous_note', { rows: ambiguousParts.join(', ') })}
                </p>
            )}
            {model.rows.map((row, i) => (
                <label
                    key={i}
                    style={{
                        display: 'grid',
                        gridTemplateColumns: '2em minmax(0, 1fr) minmax(0, 1.4fr)',
                        alignItems: 'center',
                        gap: 6,
                        fontSize: '0.85rem',
                    }}
                >
                    <span style={{ fontWeight: 700 }}>{i + 1}</span>
                    <span>{row.label}</span>
                    <select
                        className="input"
                        aria-invalid={ambiguous.has(i + 1) || undefined}
                        style={ambiguous.has(i + 1) ? { borderColor: 'var(--red-text)' } : undefined}
                        value={values[i] ?? ''}
                        onChange={(e) => pick(i, e.target.value)}
                    >
                        <option value="">{t('tests.scan.no_answer_option')}</option>
                        {row.choices.map((c) => (
                            <option key={c.letter} value={c.value}>
                                {c.letter} — {c.text}
                            </option>
                        ))}
                    </select>
                </label>
            ))}
        </div>
    );
}

function WrittenPartsEditor({
    model,
    response,
    onChange,
}: {
    model: WrittenPartsModel;
    response: string;
    onChange: (response: string) => void;
}) {
    const texts = model.fromResponse(response);
    const write = (part: number, text: string) =>
        onChange(model.toResponse(texts.map((t, i) => (i === part ? text : t))));
    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {model.parts.map((part, i) => (
                <label
                    key={part.number}
                    style={{
                        display: 'grid',
                        gridTemplateColumns:
                            part.text === undefined ? '2em minmax(0, 1fr)' : '2em minmax(0, 1fr) minmax(0, 1.4fr)',
                        alignItems: 'center',
                        gap: 6,
                        fontSize: '0.85rem',
                    }}
                >
                    <span style={{ fontWeight: 700 }}>{part.number}</span>
                    {part.text !== undefined && <span>{part.text}</span>}
                    <input className="input" value={texts[i] ?? ''} onChange={(e) => write(i, e.target.value)} />
                </label>
            ))}
        </div>
    );
}

/** Whether review can show an editor for this question's answer; an unconfigured multi-part question has nothing to enter. */
function hasAnswerEditor(question: TestQuestion): boolean {
    const grid = gridAnswerModel(question);
    if (grid) return grid.rows.length > 0;
    if (question.type === 'cloze' || question.type === 'error-correction') return writtenPartsModel(question) !== null;
    return true;
}

function AnswerEditor({
    question,
    response,
    ambiguousParts,
    onChange,
}: {
    question: TestQuestion;
    response: string;
    ambiguousParts?: number[];
    onChange: (response: string) => void;
}) {
    const { t } = useTranslation();

    if (question.type === 'audio-response') {
        return (
            <p className="text-xs text-muted" style={{ margin: 0 }}>
                {t('tests.scan.audio_graded_later')}
            </p>
        );
    }

    const written = writtenPartsModel(question);
    if (written) return <WrittenPartsEditor model={written} response={response} onChange={onChange} />;

    if (isMultiSelectGrid(question)) return <MatrixAnswer question={question} value={response} onChange={onChange} />;

    const grid = gridAnswerModel(question);
    if (grid) {
        return (
            <GridAnswerEditor
                model={grid}
                response={response}
                ambiguousParts={ambiguousParts ?? []}
                onChange={onChange}
            />
        );
    }

    if (question.type === 'multiple-choice') {
        return (
            <select
                className="input"
                aria-label={t('tests.scan.answer_for_label', { prompt: question.prompt })}
                value={response}
                onChange={(e) => onChange(e.target.value)}
            >
                <option value="">{t('tests.scan.no_answer_option')}</option>
                {(question.options ?? []).map((o, i) => (
                    <option key={o.id} value={o.id}>
                        {optionLetter(i)} — {o.text}
                    </option>
                ))}
            </select>
        );
    }

    if (question.type === 'true-false') {
        return (
            <select
                className="input"
                aria-label={t('tests.scan.answer_for_label', { prompt: question.prompt })}
                value={response}
                onChange={(e) => onChange(e.target.value)}
            >
                <option value="">{t('tests.scan.no_answer_option')}</option>
                <option value="true">A — {t('tests.true_false_true')}</option>
                <option value="false">B — {t('tests.true_false_false')}</option>
            </select>
        );
    }

    if (question.type === 'multiple-response') {
        const selected = new Set(parseIdArray(response));
        const toggle = (id: string) => {
            const next = new Set(selected);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            onChange(JSON.stringify([...next]));
        };
        return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {(question.options ?? []).map((o, i) => (
                    <label key={o.id} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.85rem' }}>
                        <input type="checkbox" checked={selected.has(o.id)} onChange={() => toggle(o.id)} />
                        {optionLetter(i)} — {o.text}
                    </label>
                ))}
            </div>
        );
    }

    if (question.type === 'image-label') {
        return <ImageLabelAnswer question={question} value={response} onChange={onChange} />;
    }

    if (question.type === 'number-line') {
        return <NumberLineValueFields question={question} value={response} onChange={onChange} />;
    }

    if (question.type === 'hot-text') {
        const selected = new Set(parseIndexArray(response));
        const toggle = (index: number) => {
            const next = new Set(selected);
            if (next.has(index)) next.delete(index);
            else next.add(index);
            onChange(JSON.stringify([...next].sort((a, b) => a - b)));
        };
        return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {hotTextMirrorParts(question).flatMap((part) =>
                    part.number === undefined
                        ? []
                        : [
                              <label
                                  key={part.number}
                                  style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.85rem' }}
                              >
                                  <input
                                      type="checkbox"
                                      checked={selected.has(part.number - 1)}
                                      onChange={() => toggle(part.number! - 1)}
                                  />
                                  {part.number} — {part.text}
                              </label>,
                          ]
                )}
            </div>
        );
    }

    if (question.type === 'two-part') {
        // A part with several picks prints as a line: review enters each part with its own editor.
        return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {TWO_PART_KEYS.map((part) => (
                    <div key={part} data-two-part={part}>
                        <div className="text-xs text-muted">{t(`tests.taking.two_part_${part}`)}</div>
                        <AnswerEditor
                            question={twoPartSubQuestion(question, part)}
                            response={twoPartSubValue(question, response, part)}
                            onChange={(next) => onChange(withTwoPartSubValue(question, response, part, next))}
                        />
                    </div>
                ))}
            </div>
        );
    }

    if (question.type === 'short-answer' && question.ipaInput) {
        return <ShortAnswerInput value={response} onChange={onChange} ipa />;
    }

    return (
        <textarea
            className="input"
            style={{ minHeight: 40, resize: 'vertical', fontFamily: 'inherit' }}
            rows={2}
            value={response}
            onChange={(e) => onChange(e.target.value)}
        />
    );
}

/**
 * Batch answer-sheet ingestion. The old flow scanned one student's one page per modal; this one
 * accepts every photo/PDF page at once, assigns pages (or whole page ranges) to students, and reads
 * each student's pages in order. A multi-page sheet is handled by detecting only the questions
 * printed on each page (see answerSheetPages()) and merging them per student.
 *
 * Pages are matched to students by, in order: the QR code printed in the scan-marker band (when the
 * export included markers), the teacher's manual assignment, or OCR of the printed candidate name.
 * Every automatic match is a suggestion the teacher can override before anything is saved, and the
 * page layout is identical with or without markers, so the teacher never states which was printed.
 */
export default function ExamScanBatchModal({ test, students, studentTests, defaultLang, onSave, onClose }: Props) {
    const { t } = useTranslation();
    const { videoRef, start, capture, stop } = useCameraCapture();
    const { confirm, dialogProps: confirmDialogProps } = useConfirm();
    const fileInputRef = useRef<HTMLInputElement>(null);
    const cancelledRef = useRef(false);

    const [phase, setPhase] = useState<Phase>('intake');
    const [pages, setPages] = useState<BatchPage[]>([]);
    const [selectedPageIds, setSelectedPageIds] = useState<string[]>([]);
    const [assignTarget, setAssignTarget] = useState('');
    const [busy, setBusy] = useState<{ label: string; done: number; total: number } | null>(null);
    const [errorMsg, setErrorMsg] = useState('');
    const [cameraOn, setCameraOn] = useState(false);
    const [responsesByStudent, setResponsesByStudent] = useState<Record<string, Record<string, string>>>({});
    const [detectedByStudent, setDetectedByStudent] = useState<Record<string, ScannedAnswer[]>>({});
    const [savedCount, setSavedCount] = useState(0);
    const [cornerEdit, setCornerEdit] = useState<{
        pageId: string;
        clicks: CornerFraction[];
        applyToAll: boolean;
    } | null>(null);

    // The paper version the stack was printed in. Choice letters on the sheet follow that
    // version's option order, so detection and merging must read the same versioned layout.
    const [version, setVersion] = useState('');
    const versions = versionLabels(test.versionCount);
    // A student's sheet was printed with the members of an easier-cloze family they were given, so
    // detection and merging read that student's own layout.
    const scannableTestFor = useCallback(
        (studentId: string, recorded?: string[]) => {
            const given = deliveredTest(test, studentId, recorded);
            return version ? versionedTest(given, version) : given;
        },
        [test, version]
    );

    const rosterOptions = useMemo(() => {
        const withResult = new Set(studentTests.filter((st) => st.testId === test.id).map((st) => st.studentId));
        return students
            .map((s) => ({ ...s, hasResult: withResult.has(s.id) }))
            .sort((a, b) => a.name.localeCompare(b.name));
    }, [students, studentTests, test.id]);

    const studentNames = useMemo(() => new Map(students.map((s) => [s.id, s.name])), [students]);

    const groups = useMemo(() => groupPagesByStudent(pages), [pages]);
    // An unnamed stack prints one paper per member, so the sheet's own QR — not the hash of whoever it
    // is later assigned to — says which question layout the student answered.
    const printedVariantsByStudent = useMemo(
        () =>
            new Map(
                groups.map((group) => [group.studentId, group.pages.find((p) => p.qrVariantIds)?.qrVariantIds] as const)
            ),
        [groups]
    );
    const unassigned = useMemo(() => unassignedPages(pages), [pages]);
    const oldLayoutPages = useMemo(
        () => pages.filter((p) => p.qrLayout !== undefined && p.qrLayout !== ANSWER_SHEET_LAYOUT).length,
        [pages]
    );
    const mismatches = useMemo(() => pageCountMismatches(groups), [groups]);

    const updatePage = useCallback((id: string, patch: Partial<BatchPage>) => {
        setPages((prev) => prev.map((page) => (page.id === id ? { ...page, ...patch } : page)));
    }, []);

    const identifyPage = useCallback(
        async (id: string, blob: Blob) => {
            try {
                const image = await imageSourceToRgbaImage(blob);
                const identity = await decodeAnswerSheetQr(image);
                if (!identity) return;
                const matchesTest = identity.testId === test.id;
                const studentId =
                    matchesTest && identity.studentId && students.some((s) => s.id === identity.studentId)
                        ? identity.studentId
                        : '';
                updatePage(id, {
                    qrTestId: identity.testId,
                    qrStudentId: identity.studentId,
                    qrPageCount: identity.pages,
                    qrVariantIds: identity.variantIds,
                    qrLayout: identity.layout,
                    studentId,
                });
            } catch {
                // QR identification is a convenience; an unreadable page stays assignable by hand.
            }
        },
        [students, test.id, updatePage]
    );

    const addImages = useCallback(
        async (images: ScanImage[]) => {
            const added = await Promise.all(
                images.map(async (image) => {
                    const page: BatchPage = {
                        id: nanoid(),
                        blob: image.blob,
                        previewUrl: await fileToDataUrl(image.blob),
                        sourceName: image.sourceName,
                        sourcePage: image.pageIndex,
                        studentId: '',
                        corners: null,
                    };
                    return page;
                })
            );
            if (cancelledRef.current) return;
            setPages((prev) => [...prev, ...added]);
            for (const page of added) void identifyPage(page.id, page.blob);
        },
        [identifyPage]
    );

    const onFilesPicked = useCallback(
        async (files: FileList | null) => {
            if (!files || files.length === 0) return;
            setErrorMsg('');
            setBusy({ label: t('tests.scan.batch_reading_files'), done: 0, total: files.length });
            try {
                const { images, skipped } = await importScanFiles(files);
                if (images.length === 0) {
                    setErrorMsg(t('scan.no_image'));
                    return;
                }
                await addImages(images);
                if (skipped.length > 0) {
                    setErrorMsg(
                        t('tests.scan.batch_files_skipped', { names: skipped.map((file) => file.name).join(', ') })
                    );
                }
            } catch (err) {
                setErrorMsg(err instanceof Error ? err.message : String(err));
            } finally {
                setBusy(null);
            }
        },
        [addImages, t]
    );

    const startCamera = useCallback(async () => {
        // The <video> only renders while cameraOn, and start() attaches the stream to it on resolve.
        setCameraOn(true);
        const ok = await start({ facingMode: 'environment' });
        if (!ok) {
            setCameraOn(false);
            setErrorMsg(t('scan.camera_error'));
        }
    }, [start, t]);

    const takePhoto = useCallback(async () => {
        const shot = await capture('image/png');
        stop();
        setCameraOn(false);
        if (shot)
            await addImages([
                { blob: shot.blob, mimeType: shot.mimeType, sourceName: t('tests.scan.batch_camera_source') },
            ]);
    }, [addImages, capture, stop, t]);

    const toggleSelected = useCallback((id: string) => {
        setSelectedPageIds((prev) => (prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]));
    }, []);

    const allSelected = pages.length > 0 && selectedPageIds.length === pages.length;
    const toggleSelectAll = useCallback(() => {
        setSelectedPageIds(allSelected ? [] : pages.map((p) => p.id));
    }, [allSelected, pages]);

    const assignSelected = useCallback(() => {
        if (!assignTarget || selectedPageIds.length === 0) return;
        setPages((prev) =>
            prev.map((page) =>
                selectedPageIds.includes(page.id) && page.qrTestId !== test.id
                    ? { ...page, studentId: assignTarget, error: undefined }
                    : page
            )
        );
        setSelectedPageIds([]);
    }, [assignTarget, selectedPageIds, test.id]);

    const removePage = useCallback((id: string) => {
        setPages((prev) => prev.filter((page) => page.id !== id));
        setSelectedPageIds((prev) => prev.filter((p) => p !== id));
    }, []);

    /** Page order is each student's printed page order, so reordering changes which answers merge where. */
    const movePage = useCallback((id: string, direction: -1 | 1) => {
        setPages((prev) => {
            const index = prev.findIndex((page) => page.id === id);
            const target = index + direction;
            if (index < 0 || target < 0 || target >= prev.length) return prev;
            const next = [...prev];
            [next[index], next[target]] = [next[target], next[index]];
            return next;
        });
    }, []);

    const pageImage = useCallback(async (page: BatchPage): Promise<RgbaImage> => {
        const image = await imageSourceToRgbaImage(page.blob);
        if (!page.corners || page.corners.length !== 4) return image;
        const points: Point[] = page.corners.map((c) => ({ x: c.fx * image.width, y: c.fy * image.height }));
        return cropQuadrilateral(image, orderCorners(points), {
            width: Math.round(EXAM_PAGE_MM.width * PX_PER_MM),
            height: Math.round(EXAM_PAGE_MM.height * PX_PER_MM),
        });
    }, []);

    const readNames = useCallback(async () => {
        const targets = pages.filter((page) => !page.studentId && !page.qrTestId);
        if (targets.length === 0) return;
        setErrorMsg('');
        setBusy({ label: t('tests.scan.batch_reading_names'), done: 0, total: targets.length });
        // One OCR session for the whole batch — reuses a single Tesseract worker across every
        // page instead of re-initializing the engine per page (perf audit #1112).
        let session: Awaited<ReturnType<typeof createOcrSession>> | null = null;
        try {
            session = await createOcrSession(defaultLang);
            let done = 0;
            for (const page of targets) {
                if (cancelledRef.current) return;
                try {
                    const corrected = await pageImage(page);
                    const header = cropAnswerSheetNameRegion(corrected);
                    const dataUrl = rgbaImageToDataUrl(header);
                    const ocr = await session.recognize(dataUrl, { captureHint: 'block' });
                    const studentId = matchStudentByName(ocr.text, students);
                    if (studentId) updatePage(page.id, { studentId });
                } catch (err) {
                    if (err instanceof OcrUnavailableError) throw err;
                    // A single unreadable header must not stop the rest of the batch.
                }
                done += 1;
                setBusy({ label: t('tests.scan.batch_reading_names'), done, total: targets.length });
            }
        } catch (err) {
            setErrorMsg(
                err instanceof OcrUnavailableError
                    ? t('scan.error_engine_unavailable')
                    : err instanceof Error
                      ? err.message
                      : String(err)
            );
        } finally {
            await session?.terminate();
            setBusy(null);
        }
    }, [defaultLang, pageImage, pages, students, t, updatePage]);

    const startCornerEdit = useCallback(
        (pageId: string) => {
            const page = pages.find((p) => p.id === pageId);
            if (!page) return;
            setCornerEdit({ pageId, clicks: page.corners ?? [], applyToAll: pages.length > 1 });
        },
        [pages]
    );

    const handleCornerClick = useCallback((e: React.MouseEvent<HTMLImageElement>) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const click = {
            fx: (e.clientX - rect.left) / rect.width,
            fy: (e.clientY - rect.top) / rect.height,
        };
        setCornerEdit((prev) => (prev && prev.clicks.length < 4 ? { ...prev, clicks: [...prev.clicks, click] } : prev));
    }, []);

    const saveCorners = useCallback(() => {
        if (!cornerEdit || cornerEdit.clicks.length !== 4) return;
        setPages((current) =>
            current.map((page) =>
                page.id === cornerEdit.pageId || cornerEdit.applyToAll
                    ? { ...page, corners: cornerEdit.clicks, error: undefined }
                    : page
            )
        );
        setCornerEdit(null);
    }, [cornerEdit]);

    const detectAll = useCallback(async () => {
        if (groups.length === 0) {
            setErrorMsg(t('tests.scan.batch_no_assigned'));
            return;
        }
        setErrorMsg('');
        setCornerEdit(null);
        setPhase('processing');
        const total = groups.reduce((sum, group) => sum + group.pages.length, 0);
        let done = 0;
        setBusy({ label: t('tests.scan.batch_detecting'), done, total });

        // One OCR session for the whole batch — every open-answer block of every page of every
        // student's sheet shares one Tesseract worker instead of re-initializing the engine per
        // block (perf audit #1112). Created lazily on the first recognize() call (not up front):
        // detectScannedAnswers only calls recognize() for short/numeric/long-answer blocks, so a
        // choice-only test must not depend on the OCR engine loading at all.
        const sessionRef: { promise: ReturnType<typeof createOcrSession> | null } = { promise: null };
        const recognize: Parameters<typeof detectScannedAnswers>[3] = async (dataUrl, opts) => {
            sessionRef.promise ??= createOcrSession(defaultLang);
            return (await sessionRef.promise).recognize(dataUrl, opts);
        };

        const results: Record<string, ScannedAnswer[]> = {};
        try {
            for (const group of groups) {
                const scannableTest = scannableTestFor(group.studentId, printedVariantsByStudent.get(group.studentId));
                const pageResults: ScannedAnswer[][] = [];
                for (let i = 0; i < group.pages.length; i += 1) {
                    const page = group.pages[i];
                    // Only a page whose own QR proves the current PDF layout has grid cells where the scanner looks.
                    const readGrids = page.qrLayout === ANSWER_SHEET_LAYOUT;
                    try {
                        const corrected = await pageImage(page);
                        const prepared = preprocessScan(corrected, { deskew: false });
                        pageResults.push(
                            await detectScannedAnswers(prepared, scannableTest, i + 1, recognize, { readGrids })
                        );
                        updatePage(page.id, { error: undefined });
                    } catch (err) {
                        const message =
                            err instanceof UnsupportedAnswerSheetError
                                ? t('tests.scan.batch_page_not_printed', { number: i + 1 })
                                : err instanceof OcrUnavailableError
                                  ? t('scan.error_engine_unavailable')
                                  : err instanceof Error
                                    ? err.message
                                    : String(err);
                        updatePage(page.id, { error: message });
                    }
                    done += 1;
                    setBusy({ label: t('tests.scan.batch_detecting'), done, total });
                    if (cancelledRef.current) return;
                }
                results[group.studentId] = mergeScannedAnswers(scannableTest, pageResults);
            }
        } finally {
            // Only terminate a session that was actually created — a failed creation (caught per
            // page above) must not be retried here, just swallowed.
            if (sessionRef.promise) {
                const session = await sessionRef.promise.catch(() => null);
                await session?.terminate();
            }
        }

        setDetectedByStudent(results);
        setResponsesByStudent(
            Object.fromEntries(
                Object.entries(results).map(([studentId, answers]) => [
                    studentId,
                    Object.fromEntries(answers.map((a) => [a.questionId, a.response])),
                ])
            )
        );
        setBusy(null);
        setPhase('review');
    }, [defaultLang, groups, pageImage, printedVariantsByStudent, scannableTestFor, t, updatePage]);

    const setResponse = useCallback((studentId: string, questionId: string, response: string) => {
        setResponsesByStudent((prev) => ({
            ...prev,
            [studentId]: { ...(prev[studentId] ?? {}), [questionId]: response },
        }));
    }, []);

    const saveAll = useCallback(async () => {
        const graded = studentTests.filter(
            (st) => st.testId === test.id && st.status === 'graded' && responsesByStudent[st.studentId]
        );
        if (graded.length > 0) {
            const proceed = await confirm({
                title: t('tests.scan.batch_overwrite_title'),
                message: t('tests.scan.batch_overwrite_message', { count: graded.length }),
                danger: true,
            });
            if (!proceed) return;
        }

        const now = new Date().toISOString();
        for (const group of groups) {
            const studentId = group.studentId;
            const answers: TestAnswer[] = deliveredQuestions(
                test,
                studentId,
                printedVariantsByStudent.get(studentId)
            ).map((q) => {
                const response = writtenTextToResponse(q, responsesByStudent[studentId]?.[q.id] ?? '');
                const read = detectedByStudent[studentId]?.find((d) => d.questionId === q.id);
                const grid = gridAnswerModel(q);
                const picked = grid ? grid.fromResponse(response) : [];
                const multi = isMultiSelectGrid(q);
                const ticks = multi ? parseMatrixPicks(response) : {};
                const unread = (read?.ambiguousParts ?? []).filter((part) =>
                    grid ? picked[part - 1] === null : multi && !ticks[q.matrixRows?.[part - 1]?.id ?? '']?.length
                );
                // An answer the scanner could not read and nobody entered is unknown, not blank: queue it.
                // A bubble grid without a single mark is queued too, so a missed faint mark never becomes a silent 0.
                const notTranscribed =
                    response.trim() === '' &&
                    (!read || read.source === 'unscanned' || ((grid !== null || multi) && read.source === 'bubble'));
                if (notTranscribed) return { questionId: q.id, response, notTranscribed: true as const };
                return { questionId: q.id, response, ...(unread.length > 0 ? { scanUnreadParts: unread } : {}) };
            });
            const existing = studentTests.find((st) => st.testId === test.id && st.studentId === studentId);
            const base: StudentTest = existing ?? {
                id: nanoid(),
                testId: test.id,
                studentId,
                answers: [],
                status: 'submitted',
                startedAt: now,
            };
            onSave({
                ...base,
                testId: test.id,
                studentId,
                answers,
                status: 'submitted',
                submittedAt: base.submittedAt ?? now,
                rawTotalPoints: calcStudentTestRawPoints(test, answers),
                testVersion: version || undefined,
                deliveredVariantIds: printedVariantsByStudent.get(studentId) ?? deliveredVariantIds(test, studentId),
                updatedAt: now,
                // A scan replaces every answer, so prior grading metadata no longer matches.
                gradedAt: undefined,
                adjustmentPoints: undefined,
                adjustment: undefined,
            });
        }
        setSavedCount(groups.length);
        setPhase('done');
    }, [
        confirm,
        detectedByStudent,
        groups,
        onSave,
        printedVariantsByStudent,
        responsesByStudent,
        studentTests,
        t,
        test,
        version,
    ]);

    const close = useCallback(() => {
        cancelledRef.current = true;
        stop();
        onClose();
    }, [stop, onClose]);

    const resetToIntake = useCallback(() => {
        setPhase('intake');
        setResponsesByStudent({});
        setDetectedByStudent({});
        setErrorMsg('');
    }, []);

    const orderedStudents = useMemo(
        () => groups.filter((group) => responsesByStudent[group.studentId]),
        [groups, responsesByStudent]
    );

    const cornerPage = cornerEdit ? pages.find((page) => page.id === cornerEdit.pageId) : undefined;

    return (
        <>
            <Modal
                titleId="exam-scan-batch-title"
                onClose={close}
                maxWidth={860}
                style={{ width: '96vw', maxHeight: '92vh', display: 'flex', flexDirection: 'column' }}
            >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '18px 20px 14px' }}>
                    <ScanLine size={20} style={{ color: 'var(--accent-text)' }} />
                    <h3 id="exam-scan-batch-title" style={{ margin: 0, flex: 1 }}>
                        {t('tests.scan.batch_title')}
                    </h3>
                    <button className="btn btn-ghost btn-icon" onClick={close} aria-label={t('common.close')}>
                        <X size={18} />
                    </button>
                </div>

                <div
                    style={{
                        overflowY: 'auto',
                        flex: 1,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 14,
                        padding: '0 20px 20px',
                    }}
                >
                    {errorMsg && (
                        <div
                            style={{
                                padding: '10px 14px',
                                background: 'rgba(239,68,68,0.08)',
                                borderRadius: 8,
                                border: '1px solid rgba(239,68,68,0.3)',
                                display: 'flex',
                                gap: 8,
                                alignItems: 'flex-start',
                            }}
                        >
                            <AlertTriangle
                                size={16}
                                style={{ color: 'var(--red-text)', flexShrink: 0, marginTop: 2 }}
                            />
                            <p style={{ margin: 0, color: 'var(--red-text)', fontSize: '0.9rem' }}>{errorMsg}</p>
                        </div>
                    )}

                    {phase === 'intake' && cornerPage && cornerEdit && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                            <p className="text-xs text-muted" style={{ margin: 0 }}>
                                {t('tests.scan.batch_edges_hint')}
                            </p>
                            <div style={{ position: 'relative', display: 'inline-block', maxWidth: '100%' }}>
                                <img
                                    src={cornerPage.previewUrl}
                                    alt={t('scan.preview_alt')}
                                    onClick={handleCornerClick}
                                    style={{
                                        maxWidth: '100%',
                                        maxHeight: '55vh',
                                        display: 'block',
                                        cursor: 'crosshair',
                                    }}
                                />
                                {cornerEdit.clicks.map((c, i) => (
                                    <div
                                        key={i}
                                        style={{
                                            position: 'absolute',
                                            left: `${c.fx * 100}%`,
                                            top: `${c.fy * 100}%`,
                                            width: 14,
                                            height: 14,
                                            marginLeft: -7,
                                            marginTop: -7,
                                            borderRadius: '50%',
                                            background: 'var(--accent)',
                                            border: '2px solid #fff',
                                            pointerEvents: 'none',
                                        }}
                                    />
                                ))}
                            </div>
                            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.85rem' }}>
                                <input
                                    type="checkbox"
                                    checked={cornerEdit.applyToAll}
                                    onChange={(e) =>
                                        setCornerEdit((prev) =>
                                            prev ? { ...prev, applyToAll: e.target.checked } : prev
                                        )
                                    }
                                />
                                {t('tests.scan.batch_edges_apply_all', { count: pages.length })}
                            </label>
                            <div style={{ display: 'flex', gap: 8 }}>
                                <button
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => setCornerEdit((prev) => (prev ? { ...prev, clicks: [] } : prev))}
                                >
                                    <RotateCcw size={14} /> {t('tests.scan.retry_corners')}
                                </button>
                                <button
                                    className="btn btn-primary btn-sm"
                                    disabled={cornerEdit.clicks.length !== 4}
                                    onClick={saveCorners}
                                >
                                    <Check size={14} /> {t('tests.scan.batch_edges_save')}
                                </button>
                                <button className="btn btn-ghost btn-sm" onClick={() => setCornerEdit(null)}>
                                    {t('common.cancel')}
                                </button>
                            </div>
                        </div>
                    )}

                    {phase === 'intake' && !cornerEdit && (
                        <>
                            {cameraOn ? (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                                    <video
                                        ref={videoRef}
                                        autoPlay
                                        playsInline
                                        muted
                                        style={{
                                            width: '100%',
                                            borderRadius: 8,
                                            background: '#000',
                                            maxHeight: '45vh',
                                        }}
                                    />
                                    <button className="btn btn-primary" onClick={takePhoto}>
                                        <Camera size={16} /> {t('scan.take_photo')}
                                    </button>
                                </div>
                            ) : (
                                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                                    <button className="btn btn-secondary" onClick={startCamera}>
                                        <Camera size={16} /> {t('scan.use_camera')}
                                    </button>
                                    <button className="btn btn-secondary" onClick={() => fileInputRef.current?.click()}>
                                        <Upload size={16} /> {t('tests.scan.batch_add_files')}
                                    </button>
                                    <input
                                        ref={fileInputRef}
                                        type="file"
                                        accept="image/*,application/pdf"
                                        multiple
                                        hidden
                                        onChange={(e) => {
                                            const files = e.target.files;
                                            void onFilesPicked(files);
                                            e.target.value = '';
                                        }}
                                    />
                                </div>
                            )}

                            <p className="text-xs text-muted" style={{ margin: 0 }}>
                                {t('tests.scan.batch_description')}
                            </p>

                            {pages.length === 0 ? (
                                <div className="card" style={{ padding: 20, textAlign: 'center' }}>
                                    <Users size={28} style={{ color: 'var(--text-muted)' }} />
                                    <p className="text-sm text-muted" style={{ margin: '8px 0 0' }}>
                                        {t('tests.scan.batch_empty')}
                                    </p>
                                </div>
                            ) : (
                                <>
                                    <div
                                        style={{
                                            display: 'flex',
                                            gap: 8,
                                            alignItems: 'center',
                                            flexWrap: 'wrap',
                                            padding: '10px 12px',
                                            border: '1px solid var(--border)',
                                            borderRadius: 8,
                                        }}
                                    >
                                        <label
                                            style={{
                                                display: 'flex',
                                                alignItems: 'center',
                                                gap: 6,
                                                fontSize: '0.82rem',
                                            }}
                                        >
                                            <input type="checkbox" checked={allSelected} onChange={toggleSelectAll} />
                                            {t('tests.scan.batch_select_all')}
                                        </label>
                                        <span className="text-xs text-muted">
                                            {t('tests.scan.batch_selected', { count: selectedPageIds.length })}
                                        </span>
                                        <select
                                            className="input"
                                            aria-label={t('tests.scan.batch_assign_label')}
                                            style={{ width: 'auto', minWidth: 160 }}
                                            value={assignTarget}
                                            onChange={(e) => setAssignTarget(e.target.value)}
                                        >
                                            <option value="">{t('tests.scan.batch_assign_placeholder')}</option>
                                            {rosterOptions.map((s) => (
                                                <option key={s.id} value={s.id}>
                                                    {s.hasResult
                                                        ? `${s.name} — ${t('tests.scan.student_has_result')}`
                                                        : s.name}
                                                </option>
                                            ))}
                                        </select>
                                        <button
                                            className="btn btn-primary btn-sm"
                                            disabled={!assignTarget || selectedPageIds.length === 0}
                                            onClick={assignSelected}
                                        >
                                            {t('tests.scan.batch_assign_button')}
                                        </button>
                                        <button
                                            className="btn btn-secondary btn-sm"
                                            disabled={busy !== null || pages.every((p) => p.studentId || p.qrTestId)}
                                            onClick={() => void readNames()}
                                        >
                                            {t('tests.scan.batch_read_names')}
                                        </button>
                                        {versions.length > 0 && (
                                            <label
                                                style={{
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    gap: 6,
                                                    fontSize: '0.82rem',
                                                }}
                                                title={t('tests.versioning_scan_help')}
                                            >
                                                {t('tests.versioning_scan_label')}
                                                <select
                                                    className="input"
                                                    style={{ width: 'auto' }}
                                                    value={version}
                                                    onChange={(e) => setVersion(e.target.value)}
                                                >
                                                    <option value="">{t('tests.versioning_off')}</option>
                                                    {versions.map((label) => (
                                                        <option key={label} value={label}>
                                                            {t('tests.versioning_badge', { version: label })}
                                                        </option>
                                                    ))}
                                                </select>
                                            </label>
                                        )}
                                    </div>

                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                        {pages.map((page, index) => {
                                            const wrongTest = !!page.qrTestId && page.qrTestId !== test.id;
                                            return (
                                                <div
                                                    key={page.id}
                                                    className="card"
                                                    style={{
                                                        padding: 10,
                                                        display: 'flex',
                                                        gap: 12,
                                                        alignItems: 'center',
                                                        border: wrongTest ? '1px solid var(--red)' : undefined,
                                                    }}
                                                >
                                                    <input
                                                        type="checkbox"
                                                        aria-label={t('tests.scan.batch_select_page', {
                                                            number: index + 1,
                                                        })}
                                                        checked={selectedPageIds.includes(page.id)}
                                                        onChange={() => toggleSelected(page.id)}
                                                    />
                                                    <img
                                                        src={page.previewUrl}
                                                        alt={t('scan.preview_alt')}
                                                        style={{
                                                            width: 54,
                                                            height: 72,
                                                            objectFit: 'cover',
                                                            borderRadius: 4,
                                                            border: '1px solid var(--border)',
                                                            background: 'var(--bg)',
                                                        }}
                                                    />
                                                    <div style={{ flex: 1, minWidth: 0 }}>
                                                        <div style={{ fontSize: '0.85rem', fontWeight: 700 }}>
                                                            {t('tests.scan.batch_page', { number: index + 1 })}
                                                        </div>
                                                        <div
                                                            className="text-xs text-muted"
                                                            style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}
                                                        >
                                                            {page.sourcePage !== undefined
                                                                ? t('tests.scan.batch_source_page', {
                                                                      name: page.sourceName,
                                                                      number: page.sourcePage + 1,
                                                                  })
                                                                : page.sourceName}
                                                        </div>
                                                        {wrongTest && (
                                                            <div
                                                                className="text-xs"
                                                                style={{ color: 'var(--red-text)' }}
                                                            >
                                                                {t('tests.scan.batch_wrong_test')}
                                                            </div>
                                                        )}
                                                        {page.error && (
                                                            <div
                                                                className="text-xs"
                                                                style={{ color: 'var(--red-text)' }}
                                                            >
                                                                {page.error}
                                                            </div>
                                                        )}
                                                    </div>
                                                    <select
                                                        className="input"
                                                        aria-label={t('tests.scan.batch_page_student', {
                                                            number: index + 1,
                                                        })}
                                                        style={{ width: 'auto', maxWidth: 210 }}
                                                        value={page.studentId}
                                                        disabled={wrongTest}
                                                        onChange={(e) =>
                                                            updatePage(page.id, {
                                                                studentId: e.target.value,
                                                                error: undefined,
                                                            })
                                                        }
                                                    >
                                                        <option value="">{t('tests.scan.batch_unassigned')}</option>
                                                        {rosterOptions.map((s) => (
                                                            <option key={s.id} value={s.id}>
                                                                {s.name}
                                                            </option>
                                                        ))}
                                                    </select>
                                                    <button
                                                        className="btn btn-ghost btn-icon btn-sm"
                                                        title={t('tests.scan.batch_move_up')}
                                                        aria-label={t('tests.scan.batch_move_up')}
                                                        disabled={index === 0}
                                                        onClick={() => movePage(page.id, -1)}
                                                    >
                                                        <ChevronUp size={15} />
                                                    </button>
                                                    <button
                                                        className="btn btn-ghost btn-icon btn-sm"
                                                        title={t('tests.scan.batch_move_down')}
                                                        aria-label={t('tests.scan.batch_move_down')}
                                                        disabled={index === pages.length - 1}
                                                        onClick={() => movePage(page.id, 1)}
                                                    >
                                                        <ChevronDown size={15} />
                                                    </button>
                                                    <button
                                                        className="btn btn-ghost btn-icon btn-sm"
                                                        title={t('tests.scan.batch_edges')}
                                                        aria-label={t('tests.scan.batch_edges')}
                                                        onClick={() => startCornerEdit(page.id)}
                                                    >
                                                        <ScanLine size={15} />
                                                    </button>
                                                    <button
                                                        className="btn btn-ghost btn-icon btn-sm"
                                                        title={t('tests.scan.batch_remove')}
                                                        aria-label={t('tests.scan.batch_remove')}
                                                        onClick={() => removePage(page.id)}
                                                    >
                                                        <Trash2 size={15} />
                                                    </button>
                                                </div>
                                            );
                                        })}
                                    </div>

                                    {oldLayoutPages > 0 && (
                                        <p className="text-xs" style={{ margin: 0, color: 'var(--yellow-text)' }}>
                                            {t('tests.scan.batch_old_layout_warning', { count: oldLayoutPages })}
                                        </p>
                                    )}
                                    {unassigned.length > 0 && (
                                        <p className="text-xs" style={{ margin: 0, color: 'var(--yellow-text)' }}>
                                            {t('tests.scan.batch_unassigned_warning', { count: unassigned.length })}
                                        </p>
                                    )}
                                    {mismatches.length > 0 && (
                                        <p className="text-xs" style={{ margin: 0, color: 'var(--yellow-text)' }}>
                                            {mismatches
                                                .map((m) =>
                                                    t('tests.scan.batch_page_mismatch', {
                                                        name: studentNames.get(m.studentId) ?? m.studentId,
                                                        expected: m.expected,
                                                        actual: m.actual,
                                                    })
                                                )
                                                .join(' ')}
                                        </p>
                                    )}
                                </>
                            )}
                        </>
                    )}

                    {phase === 'processing' && (
                        <div className="card" style={{ padding: 16, textAlign: 'center' }} aria-live="polite">
                            <p style={{ margin: '0 0 8px', fontWeight: 600 }}>
                                {busy ? busy.label : t('tests.scan.batch_detecting')}
                            </p>
                            {busy && (
                                <p className="text-xs text-muted" style={{ margin: 0 }}>
                                    {t('tests.scan.batch_progress', { done: busy.done, total: busy.total })}
                                </p>
                            )}
                        </div>
                    )}

                    {phase === 'review' && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                            <p className="text-xs text-muted" style={{ margin: 0 }}>
                                {t('tests.scan.batch_review_hint')}
                            </p>
                            {orderedStudents.length === 0 && (
                                <p className="text-sm text-muted" style={{ margin: 0 }}>
                                    {t('tests.scan.batch_no_answers')}
                                </p>
                            )}
                            {orderedStudents.map((group) => {
                                const name = studentNames.get(group.studentId) ?? group.studentId;
                                const detected = detectedByStudent[group.studentId] ?? [];
                                // The questions as this student's sheet printed them, so option letters match the bubbles.
                                const printedQuestions = new Map(
                                    scannableTestFor(
                                        group.studentId,
                                        printedVariantsByStudent.get(group.studentId)
                                    ).questions.map((q) => [q.id, q])
                                );
                                const mismatch = mismatches.find((m) => m.studentId === group.studentId);
                                return (
                                    <div key={group.studentId} className="card" style={{ padding: 12 }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                                            <strong style={{ flex: 1 }}>{name}</strong>
                                            <span className="text-xs text-muted">
                                                {t('tests.scan.batch_pages_count', { count: group.pages.length })}
                                            </span>
                                        </div>{' '}
                                        {mismatch && (
                                            <p
                                                className="text-xs"
                                                style={{ margin: '0 0 8px', color: 'var(--yellow-text)' }}
                                            >
                                                {t('tests.scan.batch_page_mismatch', {
                                                    name,
                                                    expected: mismatch.expected,
                                                    actual: mismatch.actual,
                                                })}
                                            </p>
                                        )}
                                        {group.pages.map((page, pageIndex) =>
                                            page.error ? (
                                                <p
                                                    key={page.id}
                                                    className="text-xs"
                                                    style={{ margin: '0 0 6px', color: 'var(--red-text)' }}
                                                >
                                                    {t('tests.scan.batch_page_error', {
                                                        number: pageIndex + 1,
                                                        message: page.error,
                                                    })}
                                                </p>
                                            ) : null
                                        )}
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                            {detected.map((d) => {
                                                const question = printedQuestions.get(d.questionId);
                                                if (!question) return null;
                                                return (
                                                    <div
                                                        key={d.questionId}
                                                        style={{ display: 'flex', flexDirection: 'column', gap: 4 }}
                                                    >
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                                            <strong style={{ fontSize: '0.82rem' }}>#{d.number}</strong>
                                                            <span
                                                                style={{
                                                                    fontSize: '0.7rem',
                                                                    fontWeight: 700,
                                                                    padding: '1px 7px',
                                                                    borderRadius: 4,
                                                                    color:
                                                                        d.source === 'unscanned'
                                                                            ? 'var(--text-muted)'
                                                                            : 'var(--accent)',
                                                                    background: 'var(--bg)',
                                                                    border: '1px solid var(--border)',
                                                                }}
                                                            >
                                                                {t(`tests.scan.source_${d.source}`)}
                                                            </span>
                                                            {d.source === 'ocr' && d.confidence !== undefined && (
                                                                <span className="text-xs text-muted">
                                                                    {Math.round(d.confidence * 100)}%
                                                                </span>
                                                            )}
                                                        </div>
                                                        {[d.imageDataUrl, ...(d.moreImageDataUrls ?? [])]
                                                            .filter((src): src is string => !!src)
                                                            .map((src, part) => (
                                                                <img
                                                                    key={part}
                                                                    src={src}
                                                                    alt={t('tests.scan.answer_crop_alt', {
                                                                        number: d.number,
                                                                    })}
                                                                    style={{
                                                                        maxWidth: '100%',
                                                                        border: '1px solid var(--border)',
                                                                        borderRadius: 4,
                                                                    }}
                                                                />
                                                            ))}
                                                        {d.source === 'unscanned' && !hasAnswerEditor(question) ? (
                                                            <p className="text-xs text-muted" style={{ margin: 0 }}>
                                                                {t('tests.scan.unscanned_note')}
                                                            </p>
                                                        ) : (
                                                            <AnswerEditor
                                                                question={question}
                                                                ambiguousParts={d.ambiguousParts}
                                                                response={
                                                                    responsesByStudent[group.studentId]?.[
                                                                        d.questionId
                                                                    ] ?? ''
                                                                }
                                                                onChange={(response) =>
                                                                    setResponse(group.studentId, d.questionId, response)
                                                                }
                                                            />
                                                        )}
                                                        {d.source === 'unscanned' &&
                                                            question.type !== 'audio-response' &&
                                                            hasAnswerEditor(question) && (
                                                                <p className="text-xs text-muted" style={{ margin: 0 }}>
                                                                    {t('tests.scan.not_transcribed_hint')}
                                                                </p>
                                                            )}
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}

                    {phase === 'done' && (
                        <div
                            className="card"
                            style={{
                                padding: 20,
                                textAlign: 'center',
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                gap: 8,
                            }}
                        >
                            <Check size={32} style={{ color: 'var(--green-text)' }} />
                            <p style={{ margin: 0, fontWeight: 600 }}>
                                {t('tests.scan.batch_saved', { count: savedCount })}
                            </p>
                        </div>
                    )}
                </div>

                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', padding: '0 20px 20px' }}>
                    {phase === 'intake' && (
                        <button
                            className="btn btn-primary"
                            disabled={groups.length === 0 || busy !== null}
                            onClick={() => void detectAll()}
                        >
                            {t('tests.scan.batch_detect_button', { count: groups.length })}
                        </button>
                    )}
                    {phase === 'review' && (
                        <>
                            <button className="btn btn-ghost" onClick={resetToIntake}>
                                {t('tests.scan.batch_back')}
                            </button>
                            <button className="btn btn-primary" onClick={() => void saveAll()}>
                                <Check size={16} /> {t('tests.scan.batch_save_all', { count: orderedStudents.length })}
                            </button>
                        </>
                    )}
                    {phase === 'done' && (
                        <button className="btn btn-primary" onClick={close}>
                            {t('common.close')}
                        </button>
                    )}
                </div>
            </Modal>
            <ConfirmDialog {...confirmDialogProps} />
        </>
    );
}
