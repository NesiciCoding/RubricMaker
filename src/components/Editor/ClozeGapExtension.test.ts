import { Editor, type JSONContent } from '@tiptap/core';
import { describe, it, expect, vi, afterEach } from 'vitest';
import StarterKit from '@tiptap/starter-kit';
import { ClozeGap, promptToClozeContent, clozeContentToPrompt } from './ClozeGapExtension';

const MINIMAL_KIT = StarterKit.configure({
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

function roundTrip(prompt: string): string {
    const editor = new Editor({ extensions: [MINIMAL_KIT, ClozeGap], content: promptToClozeContent(prompt) });
    const result = clozeContentToPrompt(editor);
    editor.destroy();
    return result;
}

describe('ClozeGapExtension prompt <-> doc conversion', () => {
    it('round-trips plain text with no gaps', () => {
        expect(roundTrip('No gaps here.')).toBe('No gaps here.');
    });

    it('round-trips a single-answer gap', () => {
        expect(roundTrip('Fill in {{blank}}.')).toBe('Fill in {{blank}}.');
    });

    it('round-trips a dropdown gap with multiple alternatives', () => {
        expect(roundTrip('Pick {{correct|wrong1|wrong2}} carefully.')).toBe(
            'Pick {{correct|wrong1|wrong2}} carefully.'
        );
    });

    it('round-trips multiple gaps in one prompt', () => {
        expect(roundTrip('{{a}} and {{b|c}} together.')).toBe('{{a}} and {{b|c}} together.');
    });

    it('round-trips an empty prompt', () => {
        expect(roundTrip('')).toBe('');
    });

    it('builds the expected doc shape for a single gap', () => {
        const doc = promptToClozeContent('Say {{hi}}');
        expect(doc).toEqual({
            type: 'doc',
            content: [
                {
                    type: 'paragraph',
                    content: [
                        { type: 'text', text: 'Say ' },
                        { type: 'clozeGap', attrs: { alternatives: ['hi'], roles: null } },
                    ],
                },
            ],
        });
    });

    it('keeps per-option roles for a marked dropdown gap', () => {
        const doc = promptToClozeContent("Say {{=don't|=do not|~doesn't}} now");
        expect(doc.content?.[0].content?.[1]).toEqual({
            type: 'clozeGap',
            attrs: { alternatives: ["don't", 'do not', "doesn't"], roles: ['correct', 'correct', 'wrong'] },
        });
        expect(roundTrip("Say {{=don't|=do not|~doesn't}} now")).toBe("Say {{=don't|=do not|~doesn't}} now");
    });
});

describe('ClozeGap word-formation stems', () => {
    const make = (prompt: string, wordFormation: boolean) =>
        new Editor({ extensions: [MINIMAL_KIT, ClozeGap], content: promptToClozeContent(prompt, wordFormation) });

    it('moves a (STEM) after a gap into the gap and writes it back unchanged', () => {
        const prompt = 'Her {{happiness}}(HAPPY) was clear but the {{end}} was not.';
        const editor = make(prompt, true);
        expect(editor.state.doc.firstChild!.child(1).attrs.stem).toBe('HAPPY');
        expect(clozeContentToPrompt(editor)).toBe(prompt);
        editor.destroy();
    });

    it('leaves a parenthesis after a gap as plain text when word formation is off', () => {
        const editor = make('A {{b}}(c) d', false);
        expect(editor.state.doc.firstChild!.child(1).attrs.stem).toBeNull();
        expect(clozeContentToPrompt(editor)).toBe('A {{b}}(c) d');
        editor.destroy();
    });
});

describe('ClozeGap marked typed gaps', () => {
    it('round-trips an explicitly marked typed gap unchanged', () => {
        const make = (prompt: string) =>
            new Editor({ extensions: [MINIMAL_KIT, ClozeGap], content: promptToClozeContent(prompt) });
        const editor = make('Pick {{=cat|~dog}} now');
        expect(clozeContentToPrompt(editor)).toBe('Pick {{=cat|~dog}} now');
        editor.destroy();
    });
});

describe('ClozeGapExtension node view', () => {
    function makeEditor(content: string | JSONContent) {
        return new Editor({ extensions: [MINIMAL_KIT, ClozeGap], content });
    }

    afterEach(() => {
        vi.restoreAllMocks();
    });

    function getPopover(): HTMLElement {
        const popover = document.querySelector('.cloze-gap-popover') as HTMLElement | null;
        expect(popover).not.toBeNull();
        return popover!;
    }

    it('renders the pill with a badge and edits alternatives through the popover', () => {
        const editor = makeEditor(promptToClozeContent('Fill {{old|alt}} here.'));
        const pill = editor.view.dom.querySelector('.cloze-gap-pill') as HTMLElement;
        expect(pill).not.toBeNull();
        expect(pill.textContent).toContain('old');
        expect(pill.textContent).toContain('+1');
        expect(pill.title).toBe('old | alt');

        pill.click();
        const popover = getPopover();
        expect(popover.querySelector('.cloze-gap-popover-label')?.textContent).toBe('Correct answers');
        const chipTexts = () =>
            [...popover.querySelectorAll('.cloze-gap-popover-chip > span:first-child')].map((c) => c.textContent);
        expect(chipTexts()).toEqual(['old', 'alt']);

        const input = popover.querySelector('.cloze-gap-popover-input') as HTMLInputElement;
        input.value = 'new|alt2';
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        expect(chipTexts()).toEqual(['old', 'alt', 'new', 'alt2']);
        (popover.querySelector('.cloze-gap-popover-chip-remove') as HTMLButtonElement).click();
        expect(chipTexts()).toEqual(['alt', 'new', 'alt2']);
        (popover.querySelector('.cloze-gap-popover-save') as HTMLButtonElement).click();

        expect(clozeContentToPrompt(editor)).toBe('Fill {{alt|new|alt2}} here.');
        expect(document.querySelector('.cloze-gap-popover')).toBeNull();
        editor.destroy();
    });

    it('does not add an answer twice, ignoring case', () => {
        const editor = makeEditor(promptToClozeContent('Fill {{Old}} here.'));
        (editor.view.dom.querySelector('.cloze-gap-pill') as HTMLElement).click();
        const popover = getPopover();
        const input = popover.querySelector('.cloze-gap-popover-input') as HTMLInputElement;
        input.value = 'old|Other';
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        (popover.querySelector('.cloze-gap-popover-save') as HTMLButtonElement).click();
        expect(clozeContentToPrompt(editor)).toBe('Fill {{Old|Other}} here.');
        editor.destroy();
    });

    it('ignores Enter while an IME composition is active, and adds the answer once it ends', () => {
        const editor = makeEditor(promptToClozeContent('Fill {{old}} here.'));
        (editor.view.dom.querySelector('.cloze-gap-pill') as HTMLElement).click();
        const popover = getPopover();
        const input = popover.querySelector('.cloze-gap-popover-input') as HTMLInputElement;
        const chipCount = () => popover.querySelectorAll('.cloze-gap-popover-chip').length;
        input.value = 'に';
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }));
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 229, bubbles: true }));
        expect(input.value).toBe('に');
        expect(chipCount()).toBe(1);
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        expect(input.value).toBe('');
        expect(chipCount()).toBe(2);
        editor.destroy();
    });

    it('keeps =/~ markers typed into the answer box, and on gaps that already have them', () => {
        const editor = makeEditor(promptToClozeContent('Fill {{=yes|~no}} here.'));
        (editor.view.dom.querySelector('.cloze-gap-pill') as HTMLElement).click();
        const popover = getPopover();
        expect(
            [...popover.querySelectorAll('.cloze-gap-popover-chip > span:first-child')].map((c) => c.textContent)
        ).toEqual(['=yes', '~no']);
        const input = popover.querySelector('.cloze-gap-popover-input') as HTMLInputElement;
        input.value = '=ok';
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        (popover.querySelector('.cloze-gap-popover-save') as HTMLButtonElement).click();
        expect(clozeContentToPrompt(editor)).toBe('Fill {{=yes|~no|=ok}} here.');
        editor.destroy();
    });

    it('saves an answer that was typed but not yet added', () => {
        const editor = makeEditor(promptToClozeContent('Fill {{old}} here.'));
        (editor.view.dom.querySelector('.cloze-gap-pill') as HTMLElement).click();
        const popover = getPopover();
        (popover.querySelector('.cloze-gap-popover-input') as HTMLInputElement).value = 'extra';
        (popover.querySelector('.cloze-gap-popover-save') as HTMLButtonElement).click();
        expect(clozeContentToPrompt(editor)).toBe('Fill {{old|extra}} here.');
        editor.destroy();
    });

    it('keeps the gap untouched when the popover is cancelled', () => {
        const editor = makeEditor(promptToClozeContent('Fill {{old}} here.'));
        const pill = editor.view.dom.querySelector('.cloze-gap-pill') as HTMLElement;
        pill.click();
        const popover = getPopover();
        (popover.querySelector('.cloze-gap-popover-actions button') as HTMLButtonElement).click();
        expect(clozeContentToPrompt(editor)).toBe('Fill {{old}} here.');
        expect(document.querySelector('.cloze-gap-popover')).toBeNull();
        editor.destroy();
    });

    it('closes without changes when every answer is removed', () => {
        const editor = makeEditor(promptToClozeContent('Fill {{old}} here.'));
        (editor.view.dom.querySelector('.cloze-gap-pill') as HTMLElement).click();
        const popover = getPopover();
        (popover.querySelector('.cloze-gap-popover-chip-remove') as HTMLButtonElement).click();
        (popover.querySelector('.cloze-gap-popover-save') as HTMLButtonElement).click();
        expect(clozeContentToPrompt(editor)).toBe('Fill {{old}} here.');
        expect(document.querySelector('.cloze-gap-popover')).toBeNull();
        editor.destroy();
    });

    it('saves on Enter and cancels on Escape from the input', () => {
        const editor = makeEditor(promptToClozeContent('Fill {{old}} here.'));
        const pill = editor.view.dom.querySelector('.cloze-gap-pill') as HTMLElement;
        pill.click();
        let input = getPopover().querySelector('.cloze-gap-popover-input') as HTMLInputElement;
        input.value = 'fresh';
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        // The first Enter adds the chip; Enter on the now-empty box saves.
        expect(document.querySelector('.cloze-gap-popover')).not.toBeNull();
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        expect(clozeContentToPrompt(editor)).toBe('Fill {{old|fresh}} here.');
        expect(document.querySelector('.cloze-gap-popover')).toBeNull();

        pill.click();
        input = getPopover().querySelector('.cloze-gap-popover-input') as HTMLInputElement;
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(document.querySelector('.cloze-gap-popover')).toBeNull();
        expect(clozeContentToPrompt(editor)).toBe('Fill {{old|fresh}} here.');
        editor.destroy();
    });

    it('closes the previous popover when opening a second gap, and on outside click', () => {
        const editor = makeEditor(promptToClozeContent('Fill {{a}} and {{b}} here.'));
        const pills = editor.view.dom.querySelectorAll('.cloze-gap-pill');
        (pills[0] as HTMLElement).click();
        expect(document.querySelectorAll('.cloze-gap-popover').length).toBe(1);
        (pills[1] as HTMLElement).click();
        expect(document.querySelectorAll('.cloze-gap-popover').length).toBe(1);

        document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        expect(document.querySelectorAll('.cloze-gap-popover').length).toBe(0);
        editor.destroy();
    });

    it('closes an open popover when the node view is destroyed', () => {
        const editor = makeEditor(promptToClozeContent('Fill {{old}} here.'));
        const pill = editor.view.dom.querySelector('.cloze-gap-pill') as HTMLElement;
        pill.click();
        expect(document.querySelector('.cloze-gap-popover')).not.toBeNull();
        editor.destroy();
        expect(document.querySelector('.cloze-gap-popover')).toBeNull();
    });

    it('renders a dash pill when the alternatives list is empty', () => {
        const editor = makeEditor(promptToClozeContent(''));
        editor.commands.insertClozeGap([]);
        const pill = editor.view.dom.querySelector('.cloze-gap-pill') as HTMLElement;
        expect(pill.textContent).toBe('—');
        editor.destroy();
    });

    it('parses a gap without a data-alternatives attribute as the default answer', () => {
        const editor = makeEditor('<p>Hi <span data-cloze-gap></span></p>');
        expect(clozeContentToPrompt(editor)).toBe('Hi {{answer}}');
        editor.destroy();
    });

    it('round-trips a multi-paragraph document with newlines', () => {
        const editor = makeEditor('<p>One</p><p>Two</p>');
        expect(clozeContentToPrompt(editor)).toBe('One\nTwo');
        editor.destroy();
    });

    it('rejects an update for a different node type at the gap position', () => {
        const editor = makeEditor(promptToClozeContent('Fill {{old}} here.'));
        // Replace the gap node with a plain text node via a transaction so the
        // node view's update() receives a different node type.
        const gapPos = editor.state.doc.descendants((node, pos) => {
            if (node.type.name === 'clozeGap') {
                editor
                    .chain()
                    .focus()
                    .command(({ tr }) => {
                        tr.replaceWith(pos, pos + node.nodeSize, editor.schema.text('replaced'));
                        return true;
                    })
                    .run();
                return false;
            }
            return true;
        });
        expect(gapPos).not.toBe(false);
        expect(clozeContentToPrompt(editor)).toBe('Fill replaced here.');
        editor.destroy();
    });

    it('serializes the gap back to HTML via renderHTML', () => {
        const editor = makeEditor(promptToClozeContent('Fill {{old|alt}} here.'));
        const html = editor.getHTML();
        expect(html).toContain('data-cloze-gap');
        expect(html).toContain('data-alternatives="old|alt"');
        editor.destroy();
    });

    it('updates the pill content when the node changes in place', () => {
        const editor = makeEditor(promptToClozeContent('Fill {{old}} here.'));
        editor.commands.insertClozeGap(['fresh']);
        const pill = editor.view.dom.querySelector('.cloze-gap-pill') as HTMLElement;
        expect(pill.textContent).toBe('fresh');
        editor.destroy();
    });

    it('turns a selected word into the gap instead of inserting a placeholder', () => {
        const editor = makeEditor('<p>The cat sat</p>');
        editor.commands.setTextSelection({ from: 5, to: 9 });
        editor.commands.insertClozeGap(['answer']);
        expect(clozeContentToPrompt(editor)).toBe('The {{cat}} sat');
        editor.destroy();
    });

    it('refuses a selection that contains a line break and leaves the text untouched', () => {
        const editor = makeEditor({
            type: 'doc',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'one\ntwo' }] }],
        });
        editor.commands.setTextSelection({ from: 1, to: 8 });
        expect(editor.commands.insertClozeGap(['answer'])).toBe(false);
        expect(clozeContentToPrompt(editor)).toBe('one\ntwo');
        editor.destroy();
    });

    it('keeps the spaces around a selection outside the gap', () => {
        const editor = makeEditor('<p>The cat sat</p>');
        editor.commands.setTextSelection({ from: 4, to: 9 });
        editor.commands.insertClozeGap(['answer']);
        expect(clozeContentToPrompt(editor)).toBe('The {{cat}} sat');
        editor.destroy();
    });

    it('keeps the extra options of a dropdown gap and uses the selection as the correct one', () => {
        const editor = makeEditor('<p>The cat sat</p>');
        editor.commands.setTextSelection({ from: 5, to: 8 });
        editor.commands.insertClozeGap(['correct', 'wrong1'], ['correct', 'wrong']);
        expect(clozeContentToPrompt(editor)).toBe('The {{=cat|~wrong1}} sat');
        editor.destroy();
    });
});
