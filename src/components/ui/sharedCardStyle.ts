import type { CSSProperties } from 'react';

/** Card surface for the public share-link pages (/feedback, /preview); follows the app theme. */
export const sharedCardStyle: CSSProperties = {
    background: 'var(--bg-card)',
    borderRadius: 12,
    padding: 24,
    marginBottom: 16,
    border: '1px solid var(--border)',
    boxShadow: '0 1px 3px rgba(0,0,0,.06)',
};
