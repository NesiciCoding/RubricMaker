import { describe, expect, it } from 'vitest';
import { hasFormatting, richFieldHtml, richFieldPatch } from './flashcardRichText';

describe('flashcard rich text', () => {
    it('stores unformatted text as a plain card side, entities and quotes included', () => {
        expect(richFieldPatch('front', '<p>fish &amp; "chips" &lt;3</p>')).toEqual({
            front: 'fish & "chips" <3',
            frontHtml: undefined,
        });
    });

    it('stores an emptied editor as an empty side', () => {
        expect(richFieldPatch('back', '<p></p>')).toEqual({ back: '', backHtml: undefined });
    });

    it('keeps the HTML beside the plain text once there is formatting or more than one block', () => {
        expect(richFieldPatch('front', '<p><strong>go</strong> → went</p>')).toEqual({
            front: 'go → went',
            frontHtml: '<p><strong>go</strong> → went</p>',
        });
        expect(richFieldPatch('back', '<ul><li><p>went</p></li><li><p>gone</p></li></ul>')).toEqual({
            back: 'went gone',
            backHtml: '<ul><li><p>went</p></li><li><p>gone</p></li></ul>',
        });
        expect(richFieldPatch('back', '<p>one</p><p>two</p>')).toMatchObject({
            back: 'one two',
            backHtml: '<p>one</p><p>two</p>',
        });
    });

    it('adds no space where formatting starts inside a word', () => {
        expect(richFieldPatch('front', '<p>un<strong>believ</strong>able<br>line &amp; more</p>')).toMatchObject({
            front: 'unbelievable line & more',
        });
    });

    it('opens the editor with the formatting, or with the plain text as a paragraph', () => {
        const card = { id: 'c', front: 'a < b', back: 'x', backHtml: '<p><em>x</em></p>' };
        expect(richFieldHtml(card, 'front')).toBe('<p>a &lt; b</p>');
        expect(richFieldHtml(card, 'back')).toBe('<p><em>x</em></p>');
        expect(richFieldHtml({ id: 'c', front: '', back: '' }, 'front')).toBe('');
        expect(hasFormatting(card, 'front')).toBe(false);
        expect(hasFormatting(card, 'back')).toBe(true);
    });
});
