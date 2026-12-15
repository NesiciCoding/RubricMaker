import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import SegmentedToggle from './SegmentedToggle';
import { useTabParam } from '../../hooks/useTabParam';

// Each tab of a merged page is its own page component, so switching unmounts the toggle that had focus.
let focusTabOnArrival: string | null = null;

interface Props<T extends string> {
    tabs: readonly { value: T; label: string }[];
    active: T;
    fallback: T;
    ariaLabel: string;
    /** For tabs that are routes of their own (#1472): each tab's path, instead of `?tab=`. */
    paths?: Record<T, string>;
}

/** The tab bar of a page made of several former pages (#1468-#1472): the tab lives in `?tab=` or the path. */
export default function PageTabs<T extends string>({ tabs, active, fallback, ariaLabel, paths }: Props<T>) {
    const navigate = useNavigate();
    const [, setTab] = useTabParam<T>(
        tabs.map((tab) => tab.value),
        fallback
    );
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (focusTabOnArrival !== active) return;
        focusTabOnArrival = null;
        ref.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus();
    }, [active]);

    return (
        <div ref={ref} className="no-print" style={{ marginBottom: 20 }}>
            <SegmentedToggle<T>
                ariaLabel={ariaLabel}
                value={active}
                onChange={(tab) => {
                    if (tab === active) return;
                    focusTabOnArrival = tab;
                    if (paths) navigate(paths[tab]);
                    else setTab(tab);
                }}
                wrap
                options={[...tabs]}
            />
        </div>
    );
}
