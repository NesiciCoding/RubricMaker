import type { CSSProperties, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { partVerdict } from './partVerdict';

interface Props {
    credit: number;
    /** What clicking does, read after the verdict: "Click to change the credit for this gap". */
    hint: string;
    style?: CSSProperties;
    onClick: () => void;
    /** Leaves the page's text selection alone when pressed, for a click that reads what the teacher selected. */
    keepSelection?: boolean;
    children: ReactNode;
}

/**
 * One part of a queued answer that the teacher decides by clicking: each click moves it to the next
 * credit, and its verdict is named in the tooltip and in `data-gap-verdict`, not only by its colour.
 */
export default function PartCreditButton({ credit, hint, style, onClick, keepSelection, children }: Props) {
    const { t } = useTranslation();
    const verdict = partVerdict(credit);
    return (
        <button
            type="button"
            style={{ ...style, font: 'inherit', fontWeight: 600, cursor: 'pointer' }}
            data-gap-verdict={verdict}
            title={`${t(`tests.queue.gap_${verdict}`)} — ${hint}`}
            onClick={onClick}
            onMouseDown={keepSelection ? (e) => e.preventDefault() : undefined}
        >
            {children}
        </button>
    );
}
