import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, Trash2 } from 'lucide-react';
import { nanoid } from '../../utils/nanoid';
import { safeImgSrc } from '../../utils/safeMediaSrc';
import { capturePointer } from '../../utils/pointerCapture';
import {
    centredZone,
    clampRect,
    moveRect,
    pointInPercent,
    rectFromDrag,
    resizeRect,
} from '../../utils/imageLabelZones';
import ChipListEditor from './ChipListEditor';
import HelpPopover from './HelpPopover';
import { ZoneNumber } from './ImageLabelOverlay';
import type { ImageLabelRect, ImageLabelZone, TestQuestion } from '../../types';

interface Props {
    question: TestQuestion;
    update: (patch: Partial<TestQuestion>) => void;
}

type Drag =
    | { kind: 'draw'; from: { x: number; y: number }; to: { x: number; y: number } }
    | {
          kind: 'move' | 'resize';
          zoneId: string;
          from: { x: number; y: number };
          start: ImageLabelRect;
          rect: ImageLabelRect;
      };

const RECT_FIELDS: (keyof ImageLabelRect)[] = ['x', 'y', 'w', 'h'];

/**
 * Editor for an image-labelling item: the picture, the mode, and the zones. Zones are drawn, moved and
 * resized with the pointer; every zone also has number fields, so the whole editor works by keyboard.
 */
export default function ImageLabelFields({ question, update }: Props) {
    const { t } = useTranslation();
    const id = question.id;
    const zones = question.imageLabelZones ?? [];
    const hotspot = question.imageLabelMode === 'hotspot';
    const src = safeImgSrc(question.imageUrl);
    const surface = useRef<HTMLDivElement>(null);
    const [drag, setDrag] = useState<Drag | null>(null);
    const [selected, setSelected] = useState<string | null>(null);

    const setZones = (next: ImageLabelZone[]) => update({ imageLabelZones: next });
    const patchZone = (zoneId: string, patch: Partial<ImageLabelZone>) =>
        setZones(zones.map((zone) => (zone.id === zoneId ? { ...zone, ...patch } : zone)));
    const addZone = (rect?: ImageLabelRect) => {
        const zone = { ...centredZone(nanoid()), ...(rect ? { rect } : {}) };
        setZones([...zones, zone]);
        setSelected(zone.id);
    };

    const point = (e: React.PointerEvent) => {
        const box = surface.current?.getBoundingClientRect();
        return box ? pointInPercent(e.clientX, e.clientY, box) : { x: 0, y: 0 };
    };

    const onPointerDown = (e: React.PointerEvent, zone?: ImageLabelZone, kind: 'move' | 'resize' = 'move') => {
        if (e.button > 0) return;
        e.preventDefault();
        e.stopPropagation();
        capturePointer(surface.current, e.pointerId);
        const from = point(e);
        if (zone) {
            setSelected(zone.id);
            setDrag({ kind, zoneId: zone.id, from, start: zone.rect, rect: zone.rect });
        } else {
            setDrag({ kind: 'draw', from, to: from });
        }
    };

    const onPointerMove = (e: React.PointerEvent) => {
        if (!drag) return;
        const at = point(e);
        if (drag.kind === 'draw') {
            setDrag({ ...drag, to: at });
            return;
        }
        const dx = at.x - drag.from.x;
        const dy = at.y - drag.from.y;
        setDrag({
            ...drag,
            rect: drag.kind === 'move' ? moveRect(drag.start, dx, dy) : resizeRect(drag.start, dx, dy),
        });
    };

    const onPointerUp = () => {
        if (!drag) return;
        if (drag.kind === 'draw') {
            const rect = rectFromDrag(drag.from, drag.to);
            if (rect) addZone(rect);
        } else if (drag.rect !== drag.start) {
            patchZone(drag.zoneId, { rect: drag.rect });
        }
        setDrag(null);
    };

    const shownRect = (zone: ImageLabelZone) =>
        drag && drag.kind !== 'draw' && drag.zoneId === zone.id ? drag.rect : zone.rect;
    const drawing = drag?.kind === 'draw' ? rectFromDrag(drag.from, drag.to) : null;

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div>
                <label htmlFor={`image-label-image-${id}`}>
                    {t('tests.image_label_image_label')}{' '}
                    <HelpPopover title={t('tests.help.image_label_teacher_title')}>
                        {t('tests.help.image_label_teacher_body')}
                    </HelpPopover>
                </label>
                <input
                    id={`image-label-image-${id}`}
                    type="url"
                    value={question.imageUrl ?? ''}
                    onChange={(e) => update({ imageUrl: e.target.value || undefined })}
                    placeholder={t('tests.question_image_placeholder')}
                />
            </div>

            <fieldset style={{ border: 'none', padding: 0, margin: 0, display: 'flex', gap: 14, flexWrap: 'wrap' }}>
                <legend style={{ fontWeight: 600, marginBottom: 4 }}>{t('tests.image_label_mode_label')}</legend>
                {(['labels', 'hotspot'] as const).map((mode) => (
                    <label key={mode} style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 400 }}>
                        <input
                            type="radio"
                            name={`image-label-mode-${id}`}
                            checked={(question.imageLabelMode ?? 'labels') === mode}
                            onChange={() => update({ imageLabelMode: mode })}
                        />
                        {t(`tests.image_label_mode_${mode}`)}
                    </label>
                ))}
            </fieldset>

            {src ? (
                <div>
                    <p className="text-muted text-xs" style={{ margin: '0 0 4px' }}>
                        {t('tests.image_label_draw_help')}
                    </p>
                    <div
                        ref={surface}
                        data-image-label-editor
                        onPointerDown={(e) => onPointerDown(e)}
                        onPointerMove={onPointerMove}
                        onPointerUp={onPointerUp}
                        onPointerCancel={() => setDrag(null)}
                        style={{
                            position: 'relative',
                            display: 'inline-block',
                            maxWidth: '100%',
                            lineHeight: 0,
                            touchAction: 'none',
                            cursor: 'crosshair',
                            userSelect: 'none',
                            border: '1px solid var(--border)',
                        }}
                    >
                        <img
                            src={src}
                            alt={t('tests.question_image_preview_alt')}
                            draggable={false}
                            style={{ display: 'block', maxWidth: '100%', maxHeight: 420, height: 'auto' }}
                        />
                        {zones.map((zone, index) => {
                            const rect = shownRect(zone);
                            return (
                                <div
                                    key={zone.id}
                                    aria-hidden="true"
                                    onPointerDown={(e) => onPointerDown(e, zone)}
                                    style={{
                                        position: 'absolute',
                                        left: `${rect.x}%`,
                                        top: `${rect.y}%`,
                                        width: `${rect.w}%`,
                                        height: `${rect.h}%`,
                                        border: `2px ${selected === zone.id ? 'solid' : 'dashed'} var(--accent)`,
                                        background: 'color-mix(in srgb, var(--accent) 12%, transparent)',
                                        boxSizing: 'border-box',
                                        cursor: 'move',
                                        lineHeight: 1.2,
                                        padding: 2,
                                    }}
                                >
                                    <ZoneNumber number={index + 1} />
                                    <span
                                        onPointerDown={(e) => onPointerDown(e, zone, 'resize')}
                                        style={{
                                            position: 'absolute',
                                            right: -2,
                                            bottom: -2,
                                            width: 14,
                                            height: 14,
                                            background: 'var(--accent)',
                                            cursor: 'nwse-resize',
                                        }}
                                    />
                                </div>
                            );
                        })}
                        {drawing && (
                            <div
                                style={{
                                    position: 'absolute',
                                    left: `${drawing.x}%`,
                                    top: `${drawing.y}%`,
                                    width: `${drawing.w}%`,
                                    height: `${drawing.h}%`,
                                    border: '2px dotted var(--accent)',
                                    boxSizing: 'border-box',
                                    pointerEvents: 'none',
                                }}
                            />
                        )}
                    </div>
                </div>
            ) : (
                <p className="text-muted text-sm" style={{ margin: 0 }}>
                    {t('tests.image_label_no_image')}
                </p>
            )}

            <ol style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: 8 }}>
                {zones.map((zone, index) => {
                    const rowId = `image-label-zone-${id}-${zone.id}`;
                    return (
                        <li
                            key={zone.id}
                            data-zone-row={index + 1}
                            onFocus={() => setSelected(zone.id)}
                            style={{
                                display: 'flex',
                                flexWrap: 'wrap',
                                alignItems: 'flex-end',
                                gap: 8,
                                padding: 8,
                                borderRadius: 8,
                                border: `1px solid ${selected === zone.id ? 'var(--accent)' : 'var(--border)'}`,
                            }}
                        >
                            <ZoneNumber number={index + 1} />
                            <div style={{ flex: '2 1 180px' }}>
                                <label htmlFor={`${rowId}-alt`} className="text-xs">
                                    {t('tests.image_label_zone_alt', { number: index + 1 })}
                                </label>
                                <input
                                    id={`${rowId}-alt`}
                                    value={zone.altText ?? ''}
                                    required
                                    aria-invalid={!zone.altText?.trim()}
                                    onChange={(e) => patchZone(zone.id, { altText: e.target.value })}
                                />
                            </div>
                            {hotspot ? (
                                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 400 }}>
                                    <input
                                        type="checkbox"
                                        checked={!!zone.isTarget}
                                        onChange={(e) => patchZone(zone.id, { isTarget: e.target.checked })}
                                    />
                                    {t('tests.image_label_zone_target', { number: index + 1 })}
                                </label>
                            ) : (
                                <div style={{ flex: '1 1 140px' }}>
                                    <label htmlFor={`${rowId}-label`} className="text-xs">
                                        {t('tests.image_label_zone_label', { number: index + 1 })}
                                    </label>
                                    <input
                                        id={`${rowId}-label`}
                                        value={zone.correctLabel ?? ''}
                                        onChange={(e) => patchZone(zone.id, { correctLabel: e.target.value })}
                                    />
                                </div>
                            )}
                            {RECT_FIELDS.map((field) => (
                                <div key={field} style={{ width: 70 }}>
                                    <label htmlFor={`${rowId}-${field}`} className="text-xs">
                                        {t(`tests.image_label_rect_${field}`)}
                                    </label>
                                    <input
                                        id={`${rowId}-${field}`}
                                        type="number"
                                        min={0}
                                        max={100}
                                        step={1}
                                        value={zone.rect[field]}
                                        onChange={(e) =>
                                            patchZone(zone.id, {
                                                rect: clampRect({ ...zone.rect, [field]: Number(e.target.value) || 0 }),
                                            })
                                        }
                                    />
                                </div>
                            ))}
                            <button
                                type="button"
                                className="btn btn-ghost btn-icon btn-sm"
                                aria-label={t('tests.image_label_zone_remove', { number: index + 1 })}
                                onClick={() => setZones(zones.filter((z) => z.id !== zone.id))}
                            >
                                <Trash2 size={14} />
                            </button>
                        </li>
                    );
                })}
            </ol>
            <div>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => addZone()}>
                    <Plus size={14} /> {t('tests.image_label_add_zone')}
                </button>
            </div>

            {!hotspot && (
                <div>
                    <label htmlFor={`image-label-distractors-${id}`}>{t('tests.image_label_distractors_label')}</label>
                    <ChipListEditor
                        id={`image-label-distractors-${id}`}
                        values={question.imageLabelDistractors ?? []}
                        onChange={(values) => update({ imageLabelDistractors: values })}
                        ariaLabel={t('tests.image_label_distractors_label')}
                        removeLabel={(value) => t('tests.image_label_distractor_remove', { value })}
                    />
                    <p className="text-muted text-xs" style={{ margin: '4px 0 0' }}>
                        {t('tests.image_label_distractors_help')}
                    </p>
                </div>
            )}
        </div>
    );
}
