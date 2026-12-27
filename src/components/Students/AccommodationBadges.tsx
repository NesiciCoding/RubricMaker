import type React from 'react';
import { useTranslation } from 'react-i18next';
import { Clock, Languages } from 'lucide-react';
import type { TimeAccommodation } from '../../types';
import { parseExtraTimePercent } from '../../utils/timeAccommodation';

const badgeStyle: React.CSSProperties = {
    marginLeft: 8,
    display: 'inline-flex',
    alignItems: 'center',
    gap: 4,
};

/** The student's accommodations as badges, shown consistently wherever their work is shown. */
export default function AccommodationBadges({
    readAloud,
    time,
    extraTimePercent,
    style,
}: {
    readAloud?: boolean;
    time?: TimeAccommodation;
    extraTimePercent?: number;
    style?: React.CSSProperties;
}) {
    const { t } = useTranslation();
    if (!readAloud && !time) return null;
    const percent = parseExtraTimePercent(extraTimePercent);
    return (
        <>
            {readAloud && (
                <span className="badge" title={t('accommodations.read_aloud_hint')} style={{ ...badgeStyle, ...style }}>
                    <Languages size={12} aria-hidden="true" /> {t('accommodations.read_aloud')}
                </span>
            )}
            {time && (
                <span
                    className="badge"
                    title={t(`accommodations.time_${time}_hint`, { percent })}
                    style={{ ...badgeStyle, ...style }}
                >
                    <Clock size={12} aria-hidden="true" />{' '}
                    {time === 'extra' ? t('accommodations.time_extra', { percent }) : t('accommodations.time_untimed')}
                </span>
            )}
        </>
    );
}
