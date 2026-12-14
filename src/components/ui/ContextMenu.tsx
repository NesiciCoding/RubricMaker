import React from 'react';
import { Check } from 'lucide-react';
import DropdownMenu from './DropdownMenu';
import type { ContextMenuItem } from '../../hooks/useContextMenu';

export type { ContextMenuItem };

export interface ContextMenuProps {
    open: boolean;
    point: { x: number; y: number } | null;
    items: ContextMenuItem[];
    onClose: () => void;
    anchorRef: React.RefObject<HTMLElement | null>;
    ariaLabel?: string;
}

export default function ContextMenu({ open, point, items, onClose, anchorRef, ariaLabel }: ContextMenuProps) {
    return (
        <DropdownMenu
            open={open}
            onClose={onClose}
            anchorRef={anchorRef}
            point={point}
            ariaLabel={ariaLabel}
            minWidth={200}
        >
            {items.map((item) => (
                <button
                    key={item.key}
                    type="button"
                    role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
                    aria-checked={item.checked}
                    className="btn btn-ghost btn-sm"
                    disabled={item.disabled}
                    style={{
                        width: '100%',
                        justifyContent: 'flex-start',
                        gap: 8,
                        color: item.danger ? 'var(--red-text)' : undefined,
                    }}
                    onClick={() => {
                        onClose();
                        // Focus goes back to whatever was invoked before the action runs: a keyboard user
                        // choosing an item would otherwise lose their place to <body>. An action that opens
                        // something focusable still wins, because it takes focus afterwards.
                        anchorRef.current?.focus({ preventScroll: true });
                        item.onSelect();
                    }}
                >
                    {item.checked === undefined ? (
                        item.icon
                    ) : (
                        <span
                            aria-hidden="true"
                            style={{ display: 'inline-flex', width: 14, justifyContent: 'center', flexShrink: 0 }}
                        >
                            {item.checked ? <Check size={14} /> : null}
                        </span>
                    )}
                    {item.label}
                </button>
            ))}
        </DropdownMenu>
    );
}
