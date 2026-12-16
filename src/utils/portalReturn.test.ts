import { describe, expect, it } from 'vitest';
import { portalReturnPath, portalTaskPath } from './portalReturn';

describe('portalTaskPath / portalReturnPath (#1526)', () => {
    it('round-trips the portal Assignments tab through ?from=', () => {
        const path = portalTaskPath('/test/abc', 's 1');
        expect(path).toBe('/test/abc?from=%2Fportal%2Fs%25201%3Ftab%3Dassignments');
        expect(portalReturnPath(new URLSearchParams(path.split('?')[1]))).toBe('/portal/s%201?tab=assignments');
    });

    it('returns nothing for a missing, off-site or non-portal from', () => {
        expect(portalReturnPath(new URLSearchParams())).toBeUndefined();
        expect(portalReturnPath(new URLSearchParams('from=%2F%2Fevil.example'))).toBeUndefined();
        expect(portalReturnPath(new URLSearchParams('from=%2Fsettings'))).toBeUndefined();
    });
});
