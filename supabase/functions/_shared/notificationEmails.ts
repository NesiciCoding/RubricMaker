// Dutch + English bodies for the notification emails the edge functions send directly over SMTP
// (the sign-in emails are GoTrue's, in public/email-templates/). The teacher digest can be rendered
// in any of the app's five interface languages; the other emails and the digest default stay
// bilingual Dutch + English. Every value that came from a teacher or the database is escaped
// before it reaches HTML.

export interface RenderedEmail {
    subject: string;
    html: string;
    text: string;
}

export interface DigestCounts {
    moderation?: number;
    overdueGrading?: number;
    unreadMessages?: number;
}

export interface DigestOverdueItem {
    kind: 'test' | 'essay';
    name: string;
    studentCount: number;
    oldestAt?: string | null;
}

export interface DigestUnreadMessageItem {
    studentName?: string | null;
    contextLabel?: string | null;
    count?: number;
    oldestAt?: string | null;
}

export interface DigestModerationItem {
    rubricName?: string | null;
    studentName?: string | null;
    markerName?: string | null;
    oldestAt?: string | null;
}

export interface DigestDetails {
    overdueGrading?: { count: number; oldestAt?: string | null; items: DigestOverdueItem[] };
    unreadMessages?: { count: number; oldestAt?: string | null; items: DigestUnreadMessageItem[] };
    moderation?: { count: number; oldestAt?: string | null; items: DigestModerationItem[] };
}

export interface DigestLinks {
    overdueGrading?: string | null;
    unreadMessages?: string | null;
    moderation?: string | null;
}

export const DIGEST_LANGUAGES = ['en', 'nl', 'fr', 'de', 'es'] as const;
export type DigestLanguage = (typeof DIGEST_LANGUAGES)[number];

export function isDigestLanguage(value: unknown): value is DigestLanguage {
    return typeof value === 'string' && (DIGEST_LANGUAGES as readonly string[]).includes(value);
}

const PREVIEW_MAX = 300;

export function escapeEmailHtml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

export function safeHttpUrl(value: string | null | undefined): string | null {
    if (!value) return null;
    try {
        const url = new URL(value);
        return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
    } catch {
        return null;
    }
}

function oneLine(value: string | null | undefined, max = 120): string {
    return (value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function clip(value: string, max: number): string {
    const trimmed = value.trim();
    return trimmed.length > max ? `${trimmed.slice(0, max - 1).trimEnd()}…` : trimmed;
}

interface Section {
    heading: string;
    paragraphs: string[];
    quote?: string;
    bullets?: string[];
    button?: string;
    note?: string;
}

function renderHtml(nl: Section, en: Section, link: string | null): string {
    const p = (text: string) => `<p style="margin: 0 0 16px;">${text}</p>`;
    const section = (s: Section, lang: string, headingSize: string) =>
        [
            `<div lang="${lang}">`,
            `<h2 style="margin: 0 0 16px; font-size: ${headingSize};">${escapeEmailHtml(s.heading)}</h2>`,
            ...s.paragraphs.map((t) => p(escapeEmailHtml(t))),
            s.bullets?.length
                ? `<ul style="margin: 0 0 16px; padding-left: 20px;">${s.bullets.map((b) => `<li>${escapeEmailHtml(b)}</li>`).join('')}</ul>`
                : '',
            s.quote
                ? `<blockquote style="margin: 0 0 16px; padding: 8px 12px; border-left: 3px solid #d1d5db; color: #374151; white-space: pre-wrap;">${escapeEmailHtml(s.quote)}</blockquote>`
                : '',
            link && s.button
                ? `<p style="margin: 0 0 16px;"><a href="${escapeEmailHtml(link)}" style="display: inline-block; background: #4f46e5; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 6px;">${escapeEmailHtml(s.button)}</a></p>`
                : '',
            s.note
                ? `<p style="margin: 0 0 16px; color: #6b7280; font-size: 13px;">${escapeEmailHtml(s.note)}</p>`
                : '',
            '</div>',
        ].join('\n');
    return [
        '<!DOCTYPE html>',
        '<html lang="nl">',
        '<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><title>RubricMaker</title></head>',
        '<body style="font-family: -apple-system, Helvetica, Arial, sans-serif; color: #1f2937; padding: 24px; max-width: 480px; margin: 0 auto;">',
        section(nl, 'nl', '22px'),
        '<hr style="border: none; border-top: 1px solid #e5e7eb; margin: 24px 0;" />',
        section(en, 'en', '18px'),
        '<p style="margin: 24px 0 0; color: #9ca3af; font-size: 12px;">RubricMaker</p>',
        '</body>',
        '</html>',
        '',
    ].join('\n');
}

function renderText(nl: Section, en: Section, link: string | null): string {
    const section = (s: Section) =>
        [
            s.heading,
            '',
            ...s.paragraphs.flatMap((t) => [t, '']),
            ...(s.bullets?.length ? [...s.bullets.map((b) => `- ${b}`), ''] : []),
            ...(s.quote ? [s.quote.replace(/^/gm, '> '), ''] : []),
            ...(link && s.button ? [`${s.button}: ${link}`, ''] : []),
            ...(s.note ? [s.note, ''] : []),
        ].join('\n');
    return `${section(nl)}\n----\n\n${section(en)}`.trimEnd() + '\n';
}

function render(subject: string, nl: Section, en: Section, link: string | null): RenderedEmail {
    return { subject, html: renderHtml(nl, en, link), text: renderText(nl, en, link) };
}

function greeting(name: string, word: string): string {
    return name ? `${word} ${name},` : `${word},`;
}

export function renderGradedEmail(input: {
    studentName?: string | null;
    teacherName?: string | null;
    rubricName: string;
    portalUrl?: string | null;
}): RenderedEmail {
    const student = oneLine(input.studentName, 80);
    const teacher = oneLine(input.teacherName, 80);
    const rubric = oneLine(input.rubricName, 160);
    const link = safeHttpUrl(input.portalUrl);
    return render(
        `Nieuwe beoordeling / New grade: ${rubric}`,
        {
            heading: 'Je werk is beoordeeld',
            paragraphs: [
                greeting(student, 'Hoi'),
                `${teacher || 'Je docent'} heeft je werk voor "${rubric}" beoordeeld.`,
                link
                    ? 'Bekijk je cijfer en feedback in RubricMaker.'
                    : 'Log in op RubricMaker om je cijfer en feedback te bekijken.',
            ],
            button: 'Bekijk je beoordeling',
        },
        {
            heading: 'Your work has been graded',
            paragraphs: [
                greeting(student, 'Hi'),
                `${teacher || 'Your teacher'} has graded your work for "${rubric}".`,
                link
                    ? 'See your grade and feedback in RubricMaker.'
                    : 'Sign in to RubricMaker to see your grade and feedback.',
            ],
            button: 'View your grade',
        },
        link
    );
}

export function renderMessageEmail(input: {
    studentName?: string | null;
    teacherName?: string | null;
    contextLabel?: string | null;
    bodyPreview?: string | null;
    portalUrl?: string | null;
}): RenderedEmail {
    const student = oneLine(input.studentName, 80);
    const teacher = oneLine(input.teacherName, 80);
    const context = oneLine(input.contextLabel, 160);
    const preview = clip(input.bodyPreview ?? '', PREVIEW_MAX);
    const link = safeHttpUrl(input.portalUrl);
    return render(
        context
            ? `Nieuw bericht / New message: ${context}`
            : 'Nieuw bericht van je docent / New message from your teacher',
        {
            heading: 'Je hebt een nieuw bericht',
            paragraphs: [
                greeting(student, 'Hoi'),
                context
                    ? `${teacher || 'Je docent'} heeft je een bericht gestuurd over "${context}".`
                    : `${teacher || 'Je docent'} heeft je een bericht gestuurd.`,
            ],
            quote: preview || undefined,
            button: 'Lees en beantwoord',
        },
        {
            heading: 'You have a new message',
            paragraphs: [
                greeting(student, 'Hi'),
                context
                    ? `${teacher || 'Your teacher'} sent you a message about "${context}".`
                    : `${teacher || 'Your teacher'} sent you a message.`,
            ],
            quote: preview || undefined,
            button: 'Read and reply',
        },
        link
    );
}

export function digestTotal(counts: DigestCounts): number {
    return (counts.moderation ?? 0) + (counts.overdueGrading ?? 0) + (counts.unreadMessages ?? 0);
}

const DAY_MS = 86_400_000;

function ageDays(iso: string | null | undefined, nowMs: number): number | null {
    if (!iso) return null;
    const parsed = Date.parse(iso);
    if (!Number.isFinite(parsed)) return null;
    return Math.max(0, Math.floor((nowMs - parsed) / DAY_MS));
}

interface DigestCopy {
    heading: string;
    greetingWord: string;
    legacyIntro: string;
    intro: (total: number) => string;
    footerNote: string;
    openApp: string;
    subject: (total: number) => string;
    duration: (days: number) => string;
    oldestWaiting: (days: number) => string;
    oldestItemClause: (days: number) => string;
    studentsLabel: (count: number) => string;
    overdueHeading: (count: number) => string;
    overdueFallbackName: string;
    overdueFallbackBullet: (count: number) => string;
    overdueThresholdNote: (days: number) => string;
    overdueButton: string;
    unreadHeading: (count: number) => string;
    unreadStudentFallback: string;
    unreadFallbackBullet: (count: number) => string;
    unreadButton: string;
    moderationHeading: (count: number) => string;
    moderationRubricFallback: string;
    moderationSecondMarking: (marker: string) => string;
    moderationFallbackBullet: (count: number) => string;
    moderationButton: string;
}

const DIGEST_COPY: Record<DigestLanguage, DigestCopy> = {
    nl: {
        heading: 'Wat er op je wacht',
        greetingWord: 'Hoi',
        legacyIntro: 'Dit staat er voor je klaar in RubricMaker:',
        intro: (total) => `Je hebt ${total} openstaande ${total === 1 ? 'zaak' : 'zaken'} in RubricMaker.`,
        footerNote:
            'Je ontvangt dit overzicht omdat je het hebt aangezet in Instellingen → E-mailoverzicht. Daar pas je dit ook aan of zet je het uit.',
        openApp: 'Open RubricMaker',
        subject: (total) =>
            total > 0
                ? `Je RubricMaker-overzicht: ${total} openstaande ${total === 1 ? 'zaak' : 'zaken'}`
                : 'Je RubricMaker-overzicht',
        duration: (days) => (days <= 0 ? 'minder dan een dag' : days === 1 ? '1 dag' : `${days} dagen`),
        oldestWaiting: (days) => `oudste wacht ${DIGEST_COPY.nl.duration(days)}`,
        oldestItemClause: (days) => `, oudste ${DIGEST_COPY.nl.duration(days)} geleden`,
        studentsLabel: (count) => `${count} ${count === 1 ? 'leerling' : 'leerlingen'}`,
        overdueHeading: (count) => `Beoordelen — ${count} ${count === 1 ? 'batch' : 'batches'}`,
        overdueFallbackName: 'Opdracht',
        overdueFallbackBullet: (count) =>
            `${count} ingeleverd${count === 1 ? ' werk wacht' : 'e werken wachten'} op beoordeling`,
        overdueThresholdNote: (days) =>
            `Je drempel voor te late beoordeling staat op ${days} ${days === 1 ? 'dag' : 'dagen'}.`,
        overdueButton: 'Open beoordelen',
        unreadHeading: (count) => `Berichten — ${count} ${count === 1 ? 'ongelezen gesprek' : 'ongelezen gesprekken'}`,
        unreadStudentFallback: 'Leerling',
        unreadFallbackBullet: (count) => `${count} ongelezen ${count === 1 ? 'bericht' : 'berichten'} van leerlingen`,
        unreadButton: 'Lees berichten',
        moderationHeading: (count) => `Moderatie — ${count} ${count === 1 ? 'open geschil' : 'open geschillen'}`,
        moderationRubricFallback: 'Beoordeling',
        moderationSecondMarking: (marker) => (marker ? `tweede beoordeling van ${marker}` : 'tweede beoordeling'),
        moderationFallbackBullet: (count) =>
            `${count} ${count === 1 ? 'melding wacht' : 'meldingen wachten'} op moderatie`,
        moderationButton: 'Bekijk moderatie',
    },
    en: {
        heading: "What's waiting for you",
        greetingWord: 'Hi',
        legacyIntro: "Here's what's waiting for you in RubricMaker:",
        intro: (total) => `You have ${total} ${total === 1 ? 'item' : 'items'} waiting in RubricMaker.`,
        footerNote:
            'You get this digest because you turned it on in Settings → Email digest, where you can change or turn it off.',
        openApp: 'Open RubricMaker',
        subject: (total) =>
            total > 0
                ? `Your RubricMaker digest: ${total} ${total === 1 ? 'item needs' : 'items need'} you`
                : 'Your RubricMaker digest',
        duration: (days) => (days <= 0 ? 'less than a day' : days === 1 ? '1 day' : `${days} days`),
        oldestWaiting: (days) => `oldest waiting ${DIGEST_COPY.en.duration(days)}`,
        oldestItemClause: (days) => `, oldest ${DIGEST_COPY.en.duration(days)} ago`,
        studentsLabel: (count) => `${count} ${count === 1 ? 'student' : 'students'}`,
        overdueHeading: (count) => `Grading — ${count} ${count === 1 ? 'batch' : 'batches'}`,
        overdueFallbackName: 'Assignment',
        overdueFallbackBullet: (count) =>
            `${count} handed-in ${count === 1 ? 'piece of work is' : 'pieces of work are'} waiting to be graded`,
        overdueThresholdNote: (days) => `Your overdue-grading threshold is ${days} ${days === 1 ? 'day' : 'days'}.`,
        overdueButton: 'Open grading',
        unreadHeading: (count) => `Messages — ${count} unread ${count === 1 ? 'conversation' : 'conversations'}`,
        unreadStudentFallback: 'Student',
        unreadFallbackBullet: (count) => `${count} unread student ${count === 1 ? 'message' : 'messages'}`,
        unreadButton: 'Read messages',
        moderationHeading: (count) => `Moderation — ${count} open ${count === 1 ? 'dispute' : 'disputes'}`,
        moderationRubricFallback: 'Grade',
        moderationSecondMarking: (marker) => (marker ? `second marking by ${marker}` : 'second marking'),
        moderationFallbackBullet: (count) =>
            `${count} ${count === 1 ? 'report is' : 'reports are'} waiting for moderation`,
        moderationButton: 'View moderation',
    },
    fr: {
        heading: 'Ce qui vous attend',
        greetingWord: 'Bonjour',
        legacyIntro: 'Voici ce qui vous attend dans RubricMaker :',
        intro: (total) =>
            `Vous avez ${total} ${total === 1 ? 'élément en attente' : 'éléments en attente'} dans RubricMaker.`,
        footerNote:
            'Vous recevez ce résumé parce que vous l’avez activé dans Paramètres → Résumé par e-mail. Vous pouvez le modifier ou le désactiver à cet endroit.',
        openApp: 'Ouvrir RubricMaker',
        subject: (total) =>
            total > 0
                ? `Votre résumé RubricMaker : ${total} ${total === 1 ? 'élément en attente' : 'éléments en attente'}`
                : 'Votre résumé RubricMaker',
        duration: (days) => (days <= 0 ? 'moins d’un jour' : days === 1 ? '1 jour' : `${days} jours`),
        oldestWaiting: (days) => `le plus ancien attend depuis ${DIGEST_COPY.fr.duration(days)}`,
        oldestItemClause: (days) => `, le plus ancien il y a ${DIGEST_COPY.fr.duration(days)}`,
        studentsLabel: (count) => `${count} ${count === 1 ? 'élève' : 'élèves'}`,
        overdueHeading: (count) => `Notation — ${count} ${count === 1 ? 'lot' : 'lots'}`,
        overdueFallbackName: 'Devoir',
        overdueFallbackBullet: (count) =>
            `${count} ${count === 1 ? 'travail rendu en attente de notation' : 'travaux rendus en attente de notation'}`,
        overdueThresholdNote: (days) =>
            `Votre seuil de retard pour la notation est de ${days} ${days === 1 ? 'jour' : 'jours'}.`,
        overdueButton: 'Ouvrir les notations',
        unreadHeading: (count) =>
            `Messages — ${count} ${count === 1 ? 'conversation non lue' : 'conversations non lues'}`,
        unreadStudentFallback: 'Élève',
        unreadFallbackBullet: (count) =>
            `${count} ${count === 1 ? 'message non lu d’élève' : 'messages non lus d’élèves'}`,
        unreadButton: 'Lire les messages',
        moderationHeading: (count) => `Modération — ${count} ${count === 1 ? 'litige ouvert' : 'litiges ouverts'}`,
        moderationRubricFallback: 'Évaluation',
        moderationSecondMarking: (marker) => (marker ? `deuxième notation par ${marker}` : 'deuxième notation'),
        moderationFallbackBullet: (count) =>
            `${count} ${count === 1 ? 'signalement en attente de modération' : 'signalements en attente de modération'}`,
        moderationButton: 'Voir la modération',
    },
    de: {
        heading: 'Was auf Sie wartet',
        greetingWord: 'Hallo',
        legacyIntro: 'Das wartet in RubricMaker auf Sie:',
        intro: (total) =>
            total === 1
                ? 'Bei Ihnen wartet 1 offener Punkt in RubricMaker.'
                : `Bei Ihnen warten ${total} offene Punkte in RubricMaker.`,
        footerNote:
            'Sie erhalten diese Zusammenfassung, weil Sie sie in Einstellungen → E-Mail-Zusammenfassung aktiviert haben. Dort können Sie sie ändern oder deaktivieren.',
        openApp: 'RubricMaker öffnen',
        subject: (total) =>
            total > 0
                ? `Ihre RubricMaker-Zusammenfassung: ${total} ${total === 1 ? 'offener Punkt wartet' : 'offene Punkte warten'} auf Sie`
                : 'Ihre RubricMaker-Zusammenfassung',
        duration: (days) => (days <= 0 ? 'weniger als einem Tag' : days === 1 ? '1 Tag' : `${days} Tagen`),
        oldestWaiting: (days) => `ältester wartet seit ${DIGEST_COPY.de.duration(days)}`,
        oldestItemClause: (days) => `, ältester vor ${DIGEST_COPY.de.duration(days)}`,
        studentsLabel: (count) => `${count} ${count === 1 ? 'Schüler:in' : 'Schüler:innen'}`,
        overdueHeading: (count) => `Bewerten — ${count} ${count === 1 ? 'Stapel' : 'Stapel'}`,
        overdueFallbackName: 'Aufgabe',
        overdueFallbackBullet: (count) =>
            `${count} ${count === 1 ? 'abgegebene Arbeit wartet' : 'abgegebene Arbeiten warten'} auf die Bewertung`,
        overdueThresholdNote: (days) =>
            `Ihre Fälligkeitsschwelle für Bewertungen liegt bei ${days} ${days === 1 ? 'Tag' : 'Tagen'}.`,
        overdueButton: 'Bewertung öffnen',
        unreadHeading: (count) =>
            `Nachrichten — ${count} ${count === 1 ? 'ungelesene Unterhaltung' : 'ungelesene Unterhaltungen'}`,
        unreadStudentFallback: 'Schüler:in',
        unreadFallbackBullet: (count) =>
            `${count} ${count === 1 ? 'ungelesene Schülernachricht' : 'ungelesene Schülernachrichten'}`,
        unreadButton: 'Nachrichten lesen',
        moderationHeading: (count) => `Moderation — ${count} ${count === 1 ? 'offener Konflikt' : 'offene Konflikte'}`,
        moderationRubricFallback: 'Bewertung',
        moderationSecondMarking: (marker) => (marker ? `Zweitbewertung von ${marker}` : 'Zweitbewertung'),
        moderationFallbackBullet: (count) =>
            `${count} ${count === 1 ? 'Meldung wartet' : 'Meldungen warten'} auf die Moderation`,
        moderationButton: 'Moderation ansehen',
    },
    es: {
        heading: 'Lo que te espera',
        greetingWord: 'Hola',
        legacyIntro: 'Esto es lo que te espera en RubricMaker:',
        intro: (total) =>
            `Tienes ${total} ${total === 1 ? 'elemento pendiente' : 'elementos pendientes'} en RubricMaker.`,
        footerNote:
            'Recibes este resumen porque lo activaste en Configuración → Resumen por correo. Allí puedes cambiarlo o desactivarlo.',
        openApp: 'Abrir RubricMaker',
        subject: (total) =>
            total > 0
                ? `Tu resumen de RubricMaker: ${total} ${total === 1 ? 'elemento pendiente' : 'elementos pendientes'}`
                : 'Tu resumen de RubricMaker',
        duration: (days) => (days <= 0 ? 'menos de un día' : days === 1 ? '1 día' : `${days} días`),
        oldestWaiting: (days) => `el más antiguo espera desde ${DIGEST_COPY.es.duration(days)}`,
        oldestItemClause: (days) => `, el más antiguo hace ${DIGEST_COPY.es.duration(days)}`,
        studentsLabel: (count) => `${count} ${count === 1 ? 'estudiante' : 'estudiantes'}`,
        overdueHeading: (count) => `Calificación — ${count} ${count === 1 ? 'lote' : 'lotes'}`,
        overdueFallbackName: 'Tarea',
        overdueFallbackBullet: (count) =>
            `${count} ${count === 1 ? 'trabajo entregado espera calificación' : 'trabajos entregados esperan calificación'}`,
        overdueThresholdNote: (days) =>
            `Tu umbral de retraso para calificar es de ${days} ${days === 1 ? 'día' : 'días'}.`,
        overdueButton: 'Abrir calificación',
        unreadHeading: (count) =>
            `Mensajes — ${count} ${count === 1 ? 'conversación sin leer' : 'conversaciones sin leer'}`,
        unreadStudentFallback: 'Estudiante',
        unreadFallbackBullet: (count) =>
            `${count} ${count === 1 ? 'mensaje de estudiante sin leer' : 'mensajes de estudiantes sin leer'}`,
        unreadButton: 'Leer mensajes',
        moderationHeading: (count) => `Moderación — ${count} ${count === 1 ? 'disputa abierta' : 'disputas abiertas'}`,
        moderationRubricFallback: 'Calificación',
        moderationSecondMarking: (marker) => (marker ? `segunda calificación por ${marker}` : 'segunda calificación'),
        moderationFallbackBullet: (count) =>
            `${count} ${count === 1 ? 'informe espera moderación' : 'informes esperan moderación'}`,
        moderationButton: 'Ver moderación',
    },
};

interface DigestBlock {
    heading: string;
    meta?: string;
    bullets: string[];
    button: string;
    link: string | null;
    note?: string;
}

interface DigestLanguageContent {
    lang: DigestLanguage;
    heading: string;
    paragraphs: string[];
    blocks: DigestBlock[];
    footerNote: string;
}

function renderDigestSectionsHtml(
    lang: DigestLanguage,
    headingSize: string,
    heading: string,
    paragraphs: string[],
    blocks: DigestBlock[],
    footerNote: string
): string {
    const parts: string[] = [`<div lang="${lang}">`];
    parts.push(`<h2 style="margin: 0 0 16px; font-size: ${headingSize};">${escapeEmailHtml(heading)}</h2>`);
    for (const text of paragraphs) parts.push(`<p style="margin: 0 0 16px;">${escapeEmailHtml(text)}</p>`);
    for (const block of blocks) {
        parts.push(`<h3 style="margin: 20px 0 4px; font-size: 16px;">${escapeEmailHtml(block.heading)}</h3>`);
        if (block.meta) {
            parts.push(
                `<p style="margin: 0 0 8px; color: #6b7280; font-size: 13px;">${escapeEmailHtml(block.meta)}</p>`
            );
        }
        if (block.bullets.length) {
            parts.push(
                `<ul style="margin: 0 0 12px; padding-left: 20px;">${block.bullets
                    .map((b) => `<li>${escapeEmailHtml(b)}</li>`)
                    .join('')}</ul>`
            );
        }
        if (block.link) {
            parts.push(
                `<p style="margin: 0 0 12px;"><a href="${escapeEmailHtml(block.link)}" style="display: inline-block; background: #4f46e5; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 6px;">${escapeEmailHtml(block.button)}</a></p>`
            );
        }
        if (block.note) {
            parts.push(
                `<p style="margin: 0 0 12px; color: #6b7280; font-size: 13px;">${escapeEmailHtml(block.note)}</p>`
            );
        }
    }
    parts.push(`<p style="margin: 20px 0 0; color: #6b7280; font-size: 13px;">${escapeEmailHtml(footerNote)}</p>`);
    parts.push('</div>');
    return parts.join('\n');
}

function renderDigestSectionsText(
    heading: string,
    paragraphs: string[],
    blocks: DigestBlock[],
    footerNote: string
): string {
    const parts: string[] = [heading, '', ...paragraphs.flatMap((p) => [p, ''])];
    for (const block of blocks) {
        parts.push(block.heading);
        if (block.meta) parts.push(block.meta);
        if (block.bullets.length) parts.push(...block.bullets.map((b) => `- ${b}`));
        if (block.link) parts.push(`${block.button}: ${block.link}`);
        if (block.note) parts.push(block.note);
        parts.push('');
    }
    parts.push(footerNote);
    return parts.join('\n');
}

function digestHtmlWrap(lang: DigestLanguage, body: string[]): string {
    return [
        '<!DOCTYPE html>',
        `<html lang="${lang}">`,
        '<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><title>RubricMaker</title></head>',
        '<body style="font-family: -apple-system, Helvetica, Arial, sans-serif; color: #1f2937; padding: 24px; max-width: 480px; margin: 0 auto;">',
        ...body,
        '<p style="margin: 24px 0 0; color: #9ca3af; font-size: 12px;">RubricMaker</p>',
        '</body>',
        '</html>',
        '',
    ].join('\n');
}

function legacyDigestSection(
    copy: DigestCopy,
    teacher: string,
    counts: { overdueGrading: number; unreadMessages: number; moderation: number }
): Section {
    const bullets: string[] = [];
    if (counts.unreadMessages > 0) bullets.push(copy.unreadFallbackBullet(counts.unreadMessages));
    if (counts.overdueGrading > 0) bullets.push(copy.overdueFallbackBullet(counts.overdueGrading));
    if (counts.moderation > 0) bullets.push(copy.moderationFallbackBullet(counts.moderation));
    return {
        heading: copy.heading,
        paragraphs: [greeting(teacher, copy.greetingWord), copy.legacyIntro],
        bullets,
        button: copy.openApp,
        note: copy.footerNote,
    };
}

function renderSingleHtml(lang: DigestLanguage, section: Section, link: string | null): string {
    const block = [
        `<div lang="${lang}">`,
        `<h2 style="margin: 0 0 16px; font-size: 22px;">${escapeEmailHtml(section.heading)}</h2>`,
        ...section.paragraphs.map((t) => `<p style="margin: 0 0 16px;">${escapeEmailHtml(t)}</p>`),
        section.bullets?.length
            ? `<ul style="margin: 0 0 16px; padding-left: 20px;">${section.bullets
                  .map((b) => `<li>${escapeEmailHtml(b)}</li>`)
                  .join('')}</ul>`
            : '',
        link && section.button
            ? `<p style="margin: 0 0 16px;"><a href="${escapeEmailHtml(link)}" style="display: inline-block; background: #4f46e5; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 6px;">${escapeEmailHtml(section.button)}</a></p>`
            : '',
        section.note
            ? `<p style="margin: 0 0 16px; color: #6b7280; font-size: 13px;">${escapeEmailHtml(section.note)}</p>`
            : '',
        '</div>',
    ].filter(Boolean);
    return digestHtmlWrap(lang, block);
}

function renderSingleText(section: Section, link: string | null): string {
    return (
        [
            section.heading,
            '',
            ...section.paragraphs.flatMap((t) => [t, '']),
            ...(section.bullets?.length ? [...section.bullets.map((b) => `- ${b}`), ''] : []),
            ...(link && section.button ? [`${section.button}: ${link}`, ''] : []),
            ...(section.note ? [section.note, ''] : []),
        ]
            .join('\n')
            .trimEnd() + '\n'
    );
}

function buildEnrichedContent(
    copy: DigestCopy,
    lang: DigestLanguage,
    teacher: string,
    details: DigestDetails,
    counts: { overdueGrading: number; unreadMessages: number; moderation: number; total: number },
    overdueThresholdDays: number | null | undefined,
    links: { overdueGrading: string | null; unreadMessages: string | null; moderation: string | null },
    nowMs: number
): DigestLanguageContent {
    const blocks: DigestBlock[] = [];

    if (counts.overdueGrading > 0) {
        const d = details.overdueGrading;
        const oldest = d?.oldestAt ?? d?.items?.map((i) => i.oldestAt).find(Boolean) ?? null;
        const days = ageDays(oldest, nowMs);
        const items = d?.items?.slice(0, 3) ?? [];
        const bullets = items.length
            ? items.map((item) => {
                  const itemDays = ageDays(item.oldestAt, nowMs);
                  const age = itemDays === null ? '' : copy.oldestItemClause(itemDays);
                  const name = oneLine(item.name, 120) || copy.overdueFallbackName;
                  return `${name} — ${copy.studentsLabel(item.studentCount)}${age}`;
              })
            : [copy.overdueFallbackBullet(counts.overdueGrading)];
        blocks.push({
            heading: copy.overdueHeading(counts.overdueGrading),
            meta: days === null ? undefined : copy.oldestWaiting(days),
            bullets,
            button: copy.overdueButton,
            link: links.overdueGrading,
            note: overdueThresholdDays != null ? copy.overdueThresholdNote(overdueThresholdDays) : undefined,
        });
    }

    if (counts.unreadMessages > 0) {
        const d = details.unreadMessages;
        const oldest = d?.oldestAt ?? d?.items?.map((i) => i.oldestAt).find(Boolean) ?? null;
        const days = ageDays(oldest, nowMs);
        const items = d?.items?.slice(0, 3) ?? [];
        const bullets = items.length
            ? items.map((item) => {
                  const name = oneLine(item.studentName, 80) || copy.unreadStudentFallback;
                  const context = oneLine(item.contextLabel, 120);
                  return context ? `${name} — ${context}` : name;
              })
            : [copy.unreadFallbackBullet(counts.unreadMessages)];
        blocks.push({
            heading: copy.unreadHeading(counts.unreadMessages),
            meta: days === null ? undefined : copy.oldestWaiting(days),
            bullets,
            button: copy.unreadButton,
            link: links.unreadMessages,
        });
    }

    if (counts.moderation > 0) {
        const d = details.moderation;
        const oldest = d?.oldestAt ?? d?.items?.map((i) => i.oldestAt).find(Boolean) ?? null;
        const days = ageDays(oldest, nowMs);
        const items = d?.items?.slice(0, 3) ?? [];
        const bullets = items.length
            ? items.map((item) => {
                  const rubric = oneLine(item.rubricName, 120) || copy.moderationRubricFallback;
                  const marker = oneLine(item.markerName, 80);
                  return `${rubric} — ${copy.moderationSecondMarking(marker)}`;
              })
            : [copy.moderationFallbackBullet(counts.moderation)];
        blocks.push({
            heading: copy.moderationHeading(counts.moderation),
            meta: days === null ? undefined : copy.oldestWaiting(days),
            bullets,
            button: copy.moderationButton,
            link: links.moderation,
        });
    }

    return {
        lang,
        heading: copy.heading,
        paragraphs: [greeting(teacher, copy.greetingWord), copy.intro(counts.total)],
        blocks,
        footerNote: copy.footerNote,
    };
}

export function renderDigestEmail(input: {
    teacherName?: string | null;
    counts?: DigestCounts;
    details?: DigestDetails;
    overdueThresholdDays?: number | null;
    appUrl?: string | null;
    links?: DigestLinks;
    nowMs?: number;
    /** One language for a single-language email; unset/unknown keeps the bilingual Dutch + English digest. */
    language?: DigestLanguage | null;
}): RenderedEmail {
    const teacher = oneLine(input.teacherName, 80);
    const home = safeHttpUrl(input.appUrl);
    const counts: DigestCounts = input.counts ?? {};
    const details = input.details;
    const overdueGrading = details?.overdueGrading?.count ?? counts.overdueGrading ?? 0;
    const unreadMessages = details?.unreadMessages?.count ?? counts.unreadMessages ?? 0;
    const moderation = details?.moderation?.count ?? counts.moderation ?? 0;
    const total = overdueGrading + unreadMessages + moderation;
    const language = isDigestLanguage(input.language) ? input.language : null;
    const copies: DigestCopy[] = language ? [DIGEST_COPY[language]] : [DIGEST_COPY.nl, DIGEST_COPY.en];
    const langs: DigestLanguage[] = language ? [language] : ['nl', 'en'];
    const subject = copies.map((copy) => copy.subject(total)).join(' / ');

    if (!details) {
        const sections = copies.map((copy) =>
            legacyDigestSection(copy, teacher, { overdueGrading, unreadMessages, moderation })
        );
        if (sections.length === 1) {
            return {
                subject,
                html: renderSingleHtml(langs[0], sections[0], home),
                text: renderSingleText(sections[0], home),
            };
        }
        return render(subject, sections[0], sections[1], home);
    }

    const nowMs = input.nowMs ?? Date.now();
    const links = {
        overdueGrading: safeHttpUrl(input.links?.overdueGrading) ?? home,
        unreadMessages: safeHttpUrl(input.links?.unreadMessages) ?? home,
        moderation: safeHttpUrl(input.links?.moderation) ?? home,
    };
    const contents = copies.map((copy, i) =>
        buildEnrichedContent(
            copy,
            langs[i],
            teacher,
            details,
            { overdueGrading, unreadMessages, moderation, total },
            input.overdueThresholdDays,
            links,
            nowMs
        )
    );

    if (contents.length === 1) {
        const content = contents[0];
        return {
            subject,
            html: digestHtmlWrap(content.lang, [
                renderDigestSectionsHtml(
                    content.lang,
                    '22px',
                    content.heading,
                    content.paragraphs,
                    content.blocks,
                    content.footerNote
                ),
            ]),
            text:
                renderDigestSectionsText(content.heading, content.paragraphs, content.blocks, content.footerNote) +
                '\n',
        };
    }

    const [nlContent, enContent] = contents;
    const html = digestHtmlWrap('nl', [
        renderDigestSectionsHtml(
            'nl',
            '22px',
            nlContent.heading,
            nlContent.paragraphs,
            nlContent.blocks,
            nlContent.footerNote
        ),
        '<hr style="border: none; border-top: 1px solid #e5e7eb; margin: 24px 0;" />',
        renderDigestSectionsHtml(
            'en',
            '18px',
            enContent.heading,
            enContent.paragraphs,
            enContent.blocks,
            enContent.footerNote
        ),
    ]);
    const text =
        `${renderDigestSectionsText(nlContent.heading, nlContent.paragraphs, nlContent.blocks, nlContent.footerNote)}\n----\n\n` +
        `${renderDigestSectionsText(enContent.heading, enContent.paragraphs, enContent.blocks, enContent.footerNote)}\n`;
    return { subject, html, text };
}
