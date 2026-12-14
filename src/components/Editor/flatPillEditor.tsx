import type { ReactNode } from 'react';

interface FrameProps {
    toolbar: ReactNode;
    children: ReactNode;
    /** Rendered under the editor, e.g. a validation message. */
    footer?: ReactNode;
    /** Editor-specific pill and popover styles. */
    css: string;
}

/** The bordered box shared by the pill editors: a toolbar row, the editor, an optional footer, and its CSS. */
export function FlatPillEditorFrame({ toolbar, children, footer, css }: FrameProps) {
    return (
        <div
            className="pill-editor-frame"
            style={{ border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden' }}
        >
            <div
                style={{
                    display: 'flex',
                    gap: 8,
                    flexWrap: 'wrap',
                    padding: '6px 8px',
                    borderBottom: '1px solid var(--border)',
                    background: 'var(--bg-elevated)',
                }}
            >
                {toolbar}
            </div>
            <div style={{ padding: '8px 10px' }}>{children}</div>
            {footer}
            <style>{css}</style>
        </div>
    );
}
