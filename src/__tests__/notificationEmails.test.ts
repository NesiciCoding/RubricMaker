import { describe, expect, it } from 'vitest';
import {
    DIGEST_LANGUAGES,
    digestTotal,
    escapeEmailHtml,
    isDigestLanguage,
    renderDigestEmail,
    renderGradedEmail,
    renderMessageEmail,
    safeHttpUrl,
} from '@shared/notificationEmails.ts';

describe('safeHttpUrl', () => {
    it('keeps http(s) links and drops everything else', () => {
        expect(safeHttpUrl('https://app.example.nl/#/portal/s1')).toBe('https://app.example.nl/#/portal/s1');
        expect(safeHttpUrl('javascript:alert(1)')).toBeNull();
        expect(safeHttpUrl('not a url')).toBeNull();
        expect(safeHttpUrl(undefined)).toBeNull();
    });
});

describe('renderGradedEmail', () => {
    it('names the rubric and links to the portal in both languages', () => {
        const email = renderGradedEmail({
            studentName: 'Sam',
            teacherName: 'Mevr. de Vries',
            rubricName: 'Betoog',
            portalUrl: 'https://app.example.nl/#/portal/s1',
        });
        expect(email.subject).toBe('Nieuwe beoordeling / New grade: Betoog');
        expect(email.html).toContain('Mevr. de Vries heeft je werk voor &quot;Betoog&quot; beoordeeld.');
        expect(email.html).toContain('has graded your work for &quot;Betoog&quot;');
        expect(email.html).toContain('href="https://app.example.nl/#/portal/s1"');
        expect(email.text).toContain('Bekijk je beoordeling: https://app.example.nl/#/portal/s1');
        expect(email.text).toContain('Hi Sam,');
    });

    it('escapes teacher-supplied text and leaves out an unsafe link', () => {
        const email = renderGradedEmail({ rubricName: '<script>x</script>', portalUrl: 'javascript:alert(1)' });
        expect(email.html).not.toContain('<script>');
        expect(email.html).toContain('&lt;script&gt;');
        expect(email.html).not.toContain('href=');
        expect(email.text).toContain('Log in op RubricMaker');
    });

    it('keeps the subject on one line', () => {
        expect(renderGradedEmail({ rubricName: 'a\r\nBcc: x@y.nl' }).subject).not.toMatch(/[\r\n]/);
    });
});

describe('renderMessageEmail', () => {
    it('quotes a clipped preview and mentions the thread context', () => {
        const email = renderMessageEmail({
            contextLabel: 'Essay 3',
            bodyPreview: 'x'.repeat(400),
            portalUrl: 'https://app.example.nl/#/portal/s1',
        });
        expect(email.subject).toBe('Nieuw bericht / New message: Essay 3');
        expect(email.html).toContain('Je docent heeft je een bericht gestuurd over &quot;Essay 3&quot;.');
        expect(email.html).toContain(`${'x'.repeat(299)}…`);
        expect(email.html).not.toContain('x'.repeat(301));
        expect(email.text).toContain('Read and reply: https://app.example.nl/#/portal/s1');
    });

    it('works without context or preview', () => {
        const email = renderMessageEmail({ teacherName: 'Jan' });
        expect(email.subject).toBe('Nieuw bericht van je docent / New message from your teacher');
        expect(email.html).toContain('Jan sent you a message.');
        expect(email.html).not.toContain('<blockquote');
    });
});

describe('renderDigestEmail', () => {
    it('lists only the non-zero categories, with singular and plural wording', () => {
        const email = renderDigestEmail({
            teacherName: 'Jan',
            counts: { unreadMessages: 1, overdueGrading: 3, moderation: 0 },
            appUrl: 'https://app.example.nl/#/',
        });
        expect(email.html).toContain('<li>1 ongelezen bericht van leerlingen</li>');
        expect(email.html).toContain('<li>3 ingeleverde werken wachten op beoordeling</li>');
        expect(email.html).toContain('<li>1 unread student message</li>');
        expect(email.html).toContain('<li>3 handed-in pieces of work are waiting to be graded</li>');
        expect(email.html).not.toContain('moderat');
        expect(email.text).toContain('Open RubricMaker: https://app.example.nl/#/');
        expect(email.text).toContain('turn it off');
    });

    it('totals the counts', () => {
        expect(digestTotal({ moderation: 2, overdueGrading: 1 })).toBe(3);
        expect(digestTotal({})).toBe(0);
    });

    it('renders per-category details, oldest items and action links when given them', () => {
        const nowMs = Date.parse('2026-12-17T12:00:00Z');
        const email = renderDigestEmail({
            teacherName: 'Jan',
            counts: { unreadMessages: 3, overdueGrading: 2, moderation: 1 },
            details: {
                overdueGrading: {
                    count: 2,
                    oldestAt: '2026-12-08T08:00:00Z',
                    items: [
                        { kind: 'test', name: 'Betoog 3', studentCount: 3, oldestAt: '2026-12-08T08:00:00Z' },
                        { kind: 'essay', name: 'Essay 2', studentCount: 1, oldestAt: '2026-12-13T08:00:00Z' },
                        { kind: 'test', name: 'Derde <b>toets</b>', studentCount: 2, oldestAt: '2026-12-14T08:00:00Z' },
                        { kind: 'test', name: 'Verborgen vierde', studentCount: 9, oldestAt: '2026-12-15T08:00:00Z' },
                    ],
                },
                unreadMessages: {
                    count: 3,
                    oldestAt: '2026-12-16T09:00:00Z',
                    items: [
                        { studentName: 'Sanne', contextLabel: 'Betoog 3', oldestAt: '2026-12-16T09:00:00Z' },
                        { studentName: 'Tim', contextLabel: null, oldestAt: '2026-12-16T10:00:00Z' },
                    ],
                },
                moderation: {
                    count: 1,
                    oldestAt: '2026-12-15T10:00:00Z',
                    items: [{ rubricName: 'BTW-toets', markerName: 'Mevr. Jansen', oldestAt: '2026-12-15T10:00:00Z' }],
                },
            },
            overdueThresholdDays: 7,
            appUrl: 'https://app.example.nl/#/',
            links: {
                overdueGrading: 'https://app.example.nl/#/to-grade',
                unreadMessages: 'https://app.example.nl/#/messages',
                moderation: 'https://app.example.nl/#/second-marking',
            },
            nowMs,
        });

        expect(email.subject).toBe(
            'Je RubricMaker-overzicht: 6 openstaande zaken / Your RubricMaker digest: 6 items need you'
        );
        expect(email.html).toContain('Beoordelen — 2 batches');
        expect(email.html).toContain('oudste wacht 9 dagen');
        expect(email.html).toContain('<li>Betoog 3 — 3 leerlingen, oudste 9 dagen geleden</li>');
        expect(email.html).toContain('Derde &lt;b&gt;toets&lt;/b&gt;');
        expect(email.html).not.toContain('Derde <b>toets</b>');
        expect(email.html).not.toContain('Verborgen vierde');
        expect(email.html).toContain('Je drempel voor te late beoordeling staat op 7 dagen.');
        expect(email.html).toContain('Your overdue-grading threshold is 7 days.');
        expect(email.html).toContain('Berichten — 3 ongelezen gesprekken');
        expect(email.html).toContain('<li>Sanne — Betoog 3</li>');
        expect(email.html).toContain('<li>Tim</li>');
        expect(email.html).toContain('Moderatie — 1 open geschil');
        expect(email.html).toContain('<li>BTW-toets — tweede beoordeling van Mevr. Jansen</li>');
        expect(email.html).toContain('href="https://app.example.nl/#/to-grade"');
        expect(email.html).toContain('href="https://app.example.nl/#/messages"');
        expect(email.html).toContain('href="https://app.example.nl/#/second-marking"');
        expect(email.text).toContain('Open beoordelen: https://app.example.nl/#/to-grade');
        expect(email.text).toContain('Open grading: https://app.example.nl/#/to-grade');
        expect(email.text).toContain('Lees berichten: https://app.example.nl/#/messages');
        expect(email.text).toContain('Bekijk moderatie: https://app.example.nl/#/second-marking');
    });

    it('uses singular wording and omits categories the teacher did not opt into', () => {
        const email = renderDigestEmail({
            teacherName: 'Jan',
            counts: { overdueGrading: 1, unreadMessages: 0, moderation: 0 },
            details: {
                overdueGrading: {
                    count: 1,
                    oldestAt: '2026-12-16T12:00:00Z',
                    items: [{ kind: 'test', name: 'Quiz', studentCount: 1, oldestAt: '2026-12-16T12:00:00Z' }],
                },
            },
            appUrl: 'https://app.example.nl/#/',
            nowMs: Date.parse('2026-12-17T12:00:00Z'),
        });

        expect(email.subject).toBe(
            'Je RubricMaker-overzicht: 1 openstaande zaak / Your RubricMaker digest: 1 item needs you'
        );
        expect(email.html).toContain('Beoordelen — 1 batch');
        expect(email.html).toContain('<li>Quiz — 1 leerling, oudste 1 dag geleden</li>');
        expect(email.html).toContain('Grading — 1 batch');
        expect(email.html).toContain('<li>Quiz — 1 student, oldest 1 day ago</li>');
        expect(email.html).not.toContain('Berichten');
        expect(email.html).not.toContain('Moderatie');
        expect(email.html).not.toContain('drempel');
    });

    it('falls back to the legacy count bullet when a detail RPC returned no items', () => {
        const email = renderDigestEmail({
            teacherName: 'Jan',
            counts: { overdueGrading: 2, moderation: 1 },
            details: {
                overdueGrading: { count: 2, items: [] },
                moderation: { count: 1, items: [] },
            },
            appUrl: 'https://app.example.nl/#/',
        });

        expect(email.html).toContain('<li>2 ingeleverde werken wachten op beoordeling</li>');
        expect(email.html).toContain('<li>1 melding wacht op moderatie</li>');
        expect(email.html).toContain('href="https://app.example.nl/#/"');
    });

    it('renders the enriched digest in one chosen language', () => {
        const email = renderDigestEmail({
            teacherName: 'Jan',
            counts: { unreadMessages: 1, overdueGrading: 1, moderation: 1 },
            details: {
                overdueGrading: {
                    count: 1,
                    oldestAt: '2026-12-08T08:00:00Z',
                    items: [{ kind: 'test', name: 'Betoog 3', studentCount: 1, oldestAt: '2026-12-08T08:00:00Z' }],
                },
                unreadMessages: {
                    count: 1,
                    oldestAt: '2026-12-16T09:00:00Z',
                    items: [{ studentName: 'Sanne', contextLabel: 'Betoog 3', oldestAt: '2026-12-16T09:00:00Z' }],
                },
                moderation: {
                    count: 1,
                    oldestAt: '2026-12-15T10:00:00Z',
                    items: [{ rubricName: 'BTW-toets', markerName: 'Mevr. Jansen', oldestAt: '2026-12-15T10:00:00Z' }],
                },
            },
            overdueThresholdDays: 7,
            language: 'fr',
            appUrl: 'https://app.example.nl/#/',
            links: {
                overdueGrading: 'https://app.example.nl/#/to-grade',
                unreadMessages: 'https://app.example.nl/#/messages',
                moderation: 'https://app.example.nl/#/second-marking',
            },
            nowMs: Date.parse('2026-12-17T12:00:00Z'),
        });

        expect(email.subject).toBe('Votre résumé RubricMaker : 3 éléments en attente');
        expect(email.html).toContain('<html lang="fr">');
        expect(email.html).toContain('Ce qui vous attend');
        expect(email.html).toContain('Notation — 1 lot');
        expect(email.html).toContain('<li>Betoog 3 — 1 élève, le plus ancien il y a 9 jours</li>');
        expect(email.html).toContain('Votre seuil de retard pour la notation est de 7 jours.');
        expect(email.html).toContain('Messages — 1 conversation non lue');
        expect(email.html).toContain('Modération — 1 litige ouvert');
        expect(email.text).toContain('Ouvrir les notations: https://app.example.nl/#/to-grade');
        expect(email.text).not.toContain('----');
        expect(email.html).not.toContain('<div lang="nl">');
        expect(email.html).not.toContain('<div lang="en">');
        expect(email.html).not.toContain('What&#39;s waiting for you');
    });

    it('renders a single-language digest in every supported language', () => {
        for (const language of DIGEST_LANGUAGES) {
            const email = renderDigestEmail({
                teacherName: 'Jan',
                counts: { overdueGrading: 1 },
                language,
                appUrl: 'https://app.example.nl/#/',
            });
            expect(email.html).toContain(`<html lang="${language}">`);
            expect(email.html).toContain(`<div lang="${language}">`);
            expect(email.text).not.toContain('----');
            expect(email.subject).not.toContain(' / ');
            expect(email.html.match(/<div lang=/g)).toHaveLength(1);
        }
        expect(isDigestLanguage('nl')).toBe(true);
        expect(isDigestLanguage('pt')).toBe(false);
    });

    it('keeps the bilingual Dutch + English digest when the language is unset', () => {
        const email = renderDigestEmail({
            teacherName: 'Jan',
            counts: { overdueGrading: 1 },
            appUrl: 'https://app.example.nl/#/',
        });
        expect(email.html).toContain('<div lang="nl">');
        expect(email.html).toContain('<div lang="en">');
        expect(email.text).toContain('----');
    });
});

describe('escapeEmailHtml', () => {
    it('escapes quotes so values are safe inside attributes', () => {
        expect(escapeEmailHtml(`"'&<>`)).toBe('&quot;&#39;&amp;&lt;&gt;');
    });
});
