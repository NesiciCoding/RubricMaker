import StarterKit from '@tiptap/starter-kit';

/**
 * Doc / paragraph / text / history only. The cloze, hot-text and error-correction editors store a flat
 * string with inline markers ({{gap}}, [[fragment]]) that the parsers in testScoring.ts read unchanged,
 * so no bold, lists, headings or other structure may be produced here.
 */
export const FLAT_PILL_STARTER_KIT = StarterKit.configure({
    bold: false,
    italic: false,
    strike: false,
    code: false,
    codeBlock: false,
    blockquote: false,
    bulletList: false,
    orderedList: false,
    listItem: false,
    listKeymap: false,
    heading: false,
    horizontalRule: false,
    hardBreak: false,
    link: false,
    underline: false,
    dropcursor: false,
    gapcursor: false,
    trailingNode: false,
});
