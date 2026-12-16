import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

interface Props {
    title: string;
    onClose: () => void;
    /** Renders the chart at the given height. */
    children: (height: number) => React.ReactNode;
}

/** A chart blown up over the whole page; Escape, the Close button or a click outside closes it. */
export default function ChartFullscreen({ title, onClose, children }: Props) {
    const { t } = useTranslation();

    useEffect(() => {
        const handler = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, [onClose]);

    // Portalled to <body>: a fixed overlay inside page content is positioned against
    // the nearest transformed ancestor instead of the viewport (#1017).
    return createPortal(
        <div
            style={{
                position: 'fixed',
                inset: 0,
                zIndex: 1000,
                background: 'rgba(0,0,0,0.85)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 32,
            }}
            onClick={onClose}
        >
            <div
                style={{
                    background: 'var(--bg-card)',
                    borderRadius: 12,
                    padding: 24,
                    width: '100%',
                    maxWidth: '95vw',
                }}
                onClick={(e) => e.stopPropagation()}
            >
                <div
                    style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: 16,
                    }}
                >
                    <h2 style={{ margin: 0 }}>{title}</h2>
                    <button className="btn btn-ghost btn-sm" onClick={onClose}>
                        {t('statistics.action_close_fullscreen')}
                    </button>
                </div>
                {children(Math.min(window.innerHeight * 0.7, 600))}
            </div>
        </div>,
        document.body
    );
}
