import DOMPurify from 'dompurify';

/** Filesystem-safe filename fragment: letters (any script), combining marks and digits stay, every other run becomes one underscore. */
export function sanitizeFilename(name: string): string {
    return name.normalize('NFC').replace(/[^\p{L}\p{M}\p{N}]+/gu, '_');
}

/**
 * Hands out file names that are unique within one batch, numbering repeats before the extension
 * (a.docx, a_2.docx). Case-insensitive, since Windows and macOS file systems are.
 */
export function createUniqueFilenames(): (name: string) => string {
    const used = new Set<string>();
    return (name) => {
        const dot = name.lastIndexOf('.');
        const stem = dot > 0 ? name.slice(0, dot) : name;
        const ext = dot > 0 ? name.slice(dot) : '';
        let candidate = name;
        for (let n = 2; used.has(candidate.toLowerCase()); n++) candidate = `${stem}_${n}${ext}`;
        used.add(candidate.toLowerCase());
        return candidate;
    };
}

/** `min-max` range label, collapsed to a single number when they're equal (e.g. single-point levels). */
export function formatPointsRange(min: number, max: number): string {
    return min === max ? `${max}` : `${min}-${max}`;
}

const HTML_BLOCK_TAGS = new Set([
    'P',
    'DIV',
    'LI',
    'TR',
    'H1',
    'H2',
    'H3',
    'H4',
    'H5',
    'H6',
    'BLOCKQUOTE',
    'UL',
    'OL',
    'TABLE',
    'TD',
    'TH',
    'BR',
]);

// Strip HTML tags from TipTap output via DOMParser — shared by any plain-text label (e.g. a table
// cell, a comment, a question prompt) that embeds TipTap-authored markup. A regex approach would
// leave entities like &amp; encoded and could misparse literal "<"/">" in plain text (e.g. "x < y")
// as a tag; DOMParser handles both correctly. Plain .textContent would also collapse list
// items/paragraphs together with no separator, so block elements insert a trailing space.
export function stripHtmlTags(text: string): string {
    if (!text) return '';
    const doc = new DOMParser().parseFromString(text, 'text/html');
    let result = '';
    const walk = (node: ChildNode) => {
        if (node.nodeType === Node.TEXT_NODE) {
            // DOMParser text nodes always carry textContent, so the '' fallback is unreachable — kept defensive.
            /* v8 ignore next 1 */
            result += node.textContent ?? '';
            return;
        }
        if (node.nodeType !== Node.ELEMENT_NODE) return;
        node.childNodes.forEach(walk);
        if (HTML_BLOCK_TAGS.has((node as Element).tagName)) result += ' ';
    };
    doc.body.childNodes.forEach(walk);
    return result.replace(/\s+/g, ' ').trim();
}

/** stripHtmlTags() for text whose newlines are meaningful (cloze prompts store paragraph breaks as "\n"), which plain stripHtmlTags collapses into single spaces. */
export function stripHtmlKeepLineBreaks(text: string): string {
    return stripHtmlTags(text.replace(/\r?\n/g, '\uE000')).replace(/ ?\uE000 ?/g, '\n');
}

const TOP_LEVEL_BLOCK_TAGS = new Set([
    'P',
    'DIV',
    'H1',
    'H2',
    'H3',
    'H4',
    'H5',
    'H6',
    'UL',
    'OL',
    'BLOCKQUOTE',
    'HR',
    'TABLE',
    'PRE',
]);

/** Wraps runs of top-level text and inline elements (e.g. `Read <b>this</b> carefully.`) in <p>, so block-oriented converters don't drop the text around the markup. */
function wrapTopLevelInline(html: string): string {
    const root = new DOMParser().parseFromString(`<div>${DOMPurify.sanitize(html)}</div>`, 'text/html').body
        .firstElementChild!;
    const isInline = (node: ChildNode) =>
        node.nodeType === Node.TEXT_NODE
            ? !!node.textContent?.trim()
            : node.nodeType === Node.ELEMENT_NODE && !TOP_LEVEL_BLOCK_TAGS.has((node as Element).tagName);
    if (!Array.from(root.childNodes).some(isInline)) return html;

    let paragraph: HTMLParagraphElement | null = null;
    for (const node of Array.from(root.childNodes)) {
        if (isInline(node) || (paragraph && node.nodeType === Node.TEXT_NODE)) {
            if (!paragraph) {
                paragraph = root.ownerDocument.createElement('p');
                root.insertBefore(paragraph, node);
            }
            paragraph.appendChild(node);
        } else {
            paragraph = null;
        }
    }
    return root.innerHTML;
}

/** Normalises a stored question prompt to HTML: TipTap output passes through, legacy plain text keeps its line breaks, and stray top-level text gets a paragraph. */
export function promptToHtml(prompt: string): string {
    if (!prompt) return '';
    if (/<[a-z][^>]*>/i.test(prompt)) return wrapTopLevelInline(prompt);
    return prompt
        .split(/\r?\n/)
        .map((line) => `<p>${escapeHtml(line)}</p>`)
        .join('');
}

/**
 * Plain-text rendering of a comment that may contain pasted or TipTap-authored HTML.
 * @alias
 */
export const stripCommentHtml = stripHtmlTags;

/** Escape untrusted text for safe interpolation into export HTML (e.g. student free-text answers). */
export function escapeHtml(text: string): string {
    return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Whether rich-text HTML shows anything (text or an image), judged on sanitised output so tag-stripping tricks can't hide content. */
export function hasRichContent(html: string | undefined): boolean {
    if (!html) return false;
    const text = DOMPurify.sanitize(html, { ALLOWED_TAGS: [], KEEP_CONTENT: true });
    return text.trim() !== '' || /<img/i.test(html);
}
