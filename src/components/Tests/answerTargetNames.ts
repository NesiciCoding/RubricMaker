import type { TFunction } from 'i18next';
import type { ImageLabelZone, TestQuestion } from '../../types';

/** How a zone is named where the picture is not seen: its number and its description. */
export function zoneName(t: TFunction, zone: ImageLabelZone, index: number): string {
    const alt = zone.altText?.trim();
    return alt
        ? t('tests.taking.image_label_zone_named', { number: index + 1, name: alt })
        : t('tests.taking.image_label_zone_number', { number: index + 1 });
}

/** The marker's name: its label, or its number when there is only a line to place it on. */
export function numberLineTargetName(t: TFunction, question: TestQuestion, index: number): string {
    const label = question.numberLineTargets?.[index]?.label?.trim();
    return label || t('tests.taking.number_line_marker', { number: index + 1 });
}
