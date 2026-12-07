import type { ReactNode } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { safeImgSrc } from '../../utils/safeMediaSrc';
import type { ImageLabelZone } from '../../types';

/** WCAG 2.2 AA target size (2.5.8): every marker is at least this many CSS pixels square. */
export const IMAGE_LABEL_MIN_TARGET_PX = 24;

interface Props {
    imageUrl?: string;
    zones: ImageLabelZone[];
    /** What sits inside each zone: its numbered marker, a chosen label, a verdict. */
    renderZone: (zone: ImageLabelZone, index: number) => ReactNode;
    /** Styles a zone's outline, e.g. to show it picked or right. */
    zoneStyle?: (zone: ImageLabelZone, index: number) => React.CSSProperties;
    maxHeight?: number;
}

/**
 * The question image with its zones laid over it. Zones are placed in percent of the image, so the
 * overlay follows the image at every width. Without a usable image it renders nothing; the numbered
 * list beside it still answers the question.
 */
export default function ImageLabelOverlay({ imageUrl, zones, renderZone, zoneStyle, maxHeight = 480 }: Props) {
    const { t } = useTranslation();
    const src = safeImgSrc(imageUrl);
    if (!src) return null;
    return (
        <div
            style={{
                position: 'relative',
                display: 'inline-block',
                maxWidth: '100%',
                lineHeight: 0,
                border: '1px solid var(--border)',
                borderRadius: 8,
                overflow: 'hidden',
            }}
            data-image-label-overlay
        >
            <img
                src={src}
                alt={t('tests.taking.question_image_alt')}
                style={{ display: 'block', maxWidth: '100%', maxHeight, height: 'auto' }}
            />
            {zones.map((zone, index) => (
                <div
                    key={zone.id}
                    data-zone={index + 1}
                    style={{
                        position: 'absolute',
                        left: `${zone.rect.x}%`,
                        top: `${zone.rect.y}%`,
                        width: `${zone.rect.w}%`,
                        height: `${zone.rect.h}%`,
                        border: '2px dashed var(--accent)',
                        borderRadius: 4,
                        lineHeight: 1.2,
                        boxSizing: 'border-box',
                        ...zoneStyle?.(zone, index),
                    }}
                >
                    {renderZone(zone, index)}
                </div>
            ))}
        </div>
    );
}

/** The zone's number badge; at least the minimum target size so a click or tap on it is easy. */
export function ZoneNumber({ number, tone = 'accent' }: { number: number; tone?: 'accent' | 'good' | 'bad' }) {
    const verdict = tone === 'good' ? 'var(--green-text)' : tone === 'bad' ? 'var(--red-text)' : null;
    return (
        <span
            aria-hidden="true"
            style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minWidth: IMAGE_LABEL_MIN_TARGET_PX,
                height: IMAGE_LABEL_MIN_TARGET_PX,
                padding: '0 6px',
                borderRadius: 12,
                background: verdict ? 'var(--bg-elevated)' : 'var(--accent)',
                color: verdict ?? 'var(--accent-fg)',
                border: verdict ? `2px solid ${verdict}` : 'none',
                fontWeight: 700,
                fontSize: '0.8rem',
                boxSizing: 'border-box',
            }}
        >
            {number}
        </span>
    );
}

/** How a zone is named where the picture is not seen: its number and its description. */
export function zoneName(t: TFunction, zone: ImageLabelZone, index: number): string {
    const alt = zone.altText?.trim();
    return alt
        ? t('tests.taking.image_label_zone_named', { number: index + 1, name: alt })
        : t('tests.taking.image_label_zone_number', { number: index + 1 });
}
