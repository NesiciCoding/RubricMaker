import { describe, expect, it } from 'vitest';
import { comparePath, peerAnalyticsPath, peerReviewPath, selfAssessPath, speakingPath } from './rubricPaths';

describe('rubricPaths', () => {
    it('nests every rubric sub-view under /rubrics/:id', () => {
        expect(peerAnalyticsPath('r1')).toBe('/rubrics/r1/peer-analytics');
        expect(comparePath('r1')).toBe('/rubrics/r1/compare');
        expect(comparePath('r1', 'c1')).toBe('/rubrics/r1/compare/c1');
        expect(speakingPath('r1', 's1')).toBe('/rubrics/r1/speaking/s1');
        expect(selfAssessPath('r1', 's1')).toBe('/students/s1/self-assess/r1');
        expect(peerReviewPath('r1', 's1')).toBe('/rubrics/r1/peer-review/s1');
    });

    it('carries the page to return to, encoded', () => {
        const origin = '/students/s1?tab=cefr';
        const from = `from=${encodeURIComponent(origin)}`;
        expect(comparePath('r1', 'c1', origin)).toBe(`/rubrics/r1/compare/c1?${from}`);
        expect(speakingPath('r1', 's1', origin)).toBe(`/rubrics/r1/speaking/s1?${from}`);
        expect(selfAssessPath('r1', 's1', origin)).toBe(`/students/s1/self-assess/r1?${from}`);
        expect(peerReviewPath('r1', 's1', { reviewerId: 's3', origin })).toBe(
            `/rubrics/r1/peer-review/s1?reviewerId=s3&${from}`
        );
    });
});
