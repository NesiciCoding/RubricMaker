import { useEffect, useState } from 'react';
import { act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderRoutedPage, assertRoutedPageDidNotCrash } from './renderRoutedPage';

function Crashes(): never {
    throw new Error('boom on render');
}

let crashLater: () => void = () => {};

function CrashesLater() {
    const [crash, setCrash] = useState(false);
    useEffect(() => {
        crashLater = () => setCrash(true);
    }, []);
    if (crash) throw new Error('boom after render');
    return <h1>Late page</h1>;
}

describe('renderRoutedPage', () => {
    beforeEach(() => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.spyOn(console, 'warn').mockImplementation(() => {});
    });
    afterEach(() => vi.restoreAllMocks());

    it('renders a page that does not crash', () => {
        const { getByRole } = renderRoutedPage(<h1>Real page</h1>, '/x/1', '/x/:id');
        expect(getByRole('heading', { name: 'Real page' })).toBeTruthy();
    });

    it('fails when the page crashes on render instead of handing back the error screen', () => {
        expect(() => renderRoutedPage(<Crashes />)).toThrow(/error screen instead: boom on render/);
        expect(() => assertRoutedPageDidNotCrash()).not.toThrow();
    });

    it('fails a later check when the page crashes after its first render', () => {
        renderRoutedPage(<CrashesLater />);
        act(() => crashLater());
        expect(() => assertRoutedPageDidNotCrash()).toThrow(/boom after render/);
    });
});
