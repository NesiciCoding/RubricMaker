import type { CSSProperties, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { partVerdict } from './partVerdict';

interface Props {
    credit: number;
    /** What clicking does, read after the verdict: "Click to change the credit for this gap". */
    hint: string;
    style?: CSSProperties;
    onClick: () => void;
    children: ReactNode;
}

/**
 * One part of a queued answer that the teacher decides by clicking: each click moves it to the next
 * credit, and its verdict is named in the tooltip and in `data-gap-verdict`, not only by its colour.
 */
export default function PartCreditButton({ credit, hint, style, onClick, children }: Props) {
    const { t } = useTranslation();
    const verdict = partVerdict(credit);
    return (
        <button
            type="button"
            style={{ ...style, font: 'inherit', fontWeight: 600, cursor: 'pointer' }}
            data-gap-verdict={verdict}
            title={`${t(`tests.queue.gap_${verdict}`)} — ${hint}`}
            onClick={onClick}
        >
            {children}
        </button>
    );
}
