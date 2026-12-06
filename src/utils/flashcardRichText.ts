import type { FlashcardCard } from '../types';
import { isBlankHtml } from './isBlankHtml';
import { promptToHtml } from './exportDataPrep';

export type FlashcardRichField = 'front' | 'back';

const HTML_KEY = { front: 'frontHtml', back: 'backHtml' } as const;

/**
 * Turns the rich editor's HTML for a card side into the card fields to store. The plain `front` /
 * `back` always carries the text, because search, insights, test-question generation and the
 * "has cards" checks read it; the HTML is kept only when it adds formatting, so a card typed into
 * the rich editor without any formatting stays a plain card.
 */
export function richFieldPatch(field: FlashcardRichField, html: string): Partial<FlashcardCard> {
    const key = HTML_KEY[field];
    if (isBlankHtml(html)) return { [field]: '', [key]: undefined };
    const plain = plainParagraphText(html);
    if (plain !== null) return { [field]: plain, [key]: undefined };
    return { [field]: blockText(html), [key]: html };
}

/** The text of HTML that is a single paragraph of unformatted text, or null when it holds more. */
function plainParagraphText(html: string): string | null {
    const body = new DOMParser().parseFromString(html, 'text/html').body;
    if (body.childNodes.length !== 1) return null;
    const paragraph = body.firstChild;
    if (!(paragraph instanceof HTMLParagraphElement)) return null;
    if ([...paragraph.childNodes].some((node) => node.nodeType !== Node.TEXT_NODE)) return null;
    return paragraph.textContent ?? '';
}

const BLOCKS = 'p, li, h1, h2, h3, h4, h5, h6, blockquote, pre, td, th, br';

/** The text of formatted HTML: blocks are separated by a space, inline formatting adds none. */
function blockText(html: string): string {
    const body = new DOMParser().parseFromString(html, 'text/html').body;
    for (const block of body.querySelectorAll(BLOCKS)) block.after(' ');
    return (body.textContent ?? '').replace(/\s+/g, ' ').trim();
}

/** What the rich editor opens with for a card side: its formatting, or its plain text as a paragraph. */
export function richFieldHtml(card: FlashcardCard, field: FlashcardRichField): string {
    return card[HTML_KEY[field]] ?? promptToHtml(card[field]);
}

export function hasFormatting(card: FlashcardCard, field: FlashcardRichField): boolean {
    return Boolean(card[HTML_KEY[field]]);
}
