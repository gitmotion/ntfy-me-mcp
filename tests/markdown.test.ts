import MarkdownIt from 'markdown-it';
import { describe, it, expect } from 'vitest';
import {
    detectMarkdown,
    hasCommonMarkdownPatterns,
    containsMarkdown,
    replaceImagesWithLinks,
} from '../src/utils/markdown.js';

describe('detectMarkdown', () => {
    it('returns false for plain text without markdown patterns', () => {
        expect(detectMarkdown('Hello world')).toBe(false);
        expect(detectMarkdown('Just a simple sentence.')).toBe(false);
        expect(detectMarkdown('Line one\nLine two\nLine three')).toBe(false);
    });

    it('returns true for bold text', () => {
        expect(detectMarkdown('This is **bold** text')).toBe(true);
    });

    it('returns true for italic text', () => {
        expect(detectMarkdown('This is *italic* text')).toBe(true);
    });

    it('returns true for headers', () => {
        expect(detectMarkdown('# Header 1')).toBe(true);
        expect(detectMarkdown('## Header 2')).toBe(true);
        expect(detectMarkdown('### Header 3')).toBe(true);
    });

    it('returns true for unordered lists', () => {
        expect(detectMarkdown('- item one')).toBe(true);
        expect(detectMarkdown('* item one')).toBe(true);
        expect(detectMarkdown('+ item one')).toBe(true);
    });

    it('returns true for ordered lists', () => {
        expect(detectMarkdown('1. First item')).toBe(true);
        expect(detectMarkdown('2. Second item')).toBe(true);
    });

    it('returns true for code blocks', () => {
        expect(detectMarkdown('```\nconst x = 1;\n```')).toBe(true);
        expect(detectMarkdown('```ts\nconst x = 1;\n```')).toBe(true);
    });

    it('returns true for inline code', () => {
        expect(detectMarkdown('Use `console.log()` to debug')).toBe(true);
    });

    it('returns true for links', () => {
        expect(detectMarkdown('Visit [Google](https://google.com)')).toBe(true);
    });

    it('returns true for blockquotes', () => {
        expect(detectMarkdown('> This is a quote')).toBe(true);
    });

    it('returns true for tables', () => {
        expect(detectMarkdown('|col1|col2|col3|')).toBe(true);
    });
});

describe('hasCommonMarkdownPatterns', () => {
    it('returns false for plain text', () => {
        expect(hasCommonMarkdownPatterns('Hello world')).toBe(false);
        expect(hasCommonMarkdownPatterns('Nothing special')).toBe(false);
    });

    it('returns true for strikethrough', () => {
        expect(hasCommonMarkdownPatterns('This is ~~deleted~~ text')).toBe(true);
    });

    it('returns true for images', () => {
        expect(hasCommonMarkdownPatterns('![alt text](https://example.com/img.png)')).toBe(true);
    });

    it('returns true for horizontal rules', () => {
        expect(hasCommonMarkdownPatterns('---')).toBe(true);
        expect(hasCommonMarkdownPatterns('----')).toBe(true);
    });
});

describe('containsMarkdown', () => {
    it('returns false for plain text', () => {
        expect(containsMarkdown('Hello world')).toBe(false);
        expect(containsMarkdown('Just plain text with no formatting')).toBe(false);
        expect(containsMarkdown('email@example.com or call (555) 1234')).toBe(false);
    });

    it('returns false for empty string', () => {
        expect(containsMarkdown('')).toBe(false);
    });

    it('returns true for text with formatting tokens', () => {
        expect(containsMarkdown('This is **bold** text')).toBe(true);
        expect(containsMarkdown('This is *italic* text')).toBe(true);
        expect(containsMarkdown('Some text with `inline code` in it')).toBe(true);
    });
});

describe("detectMarkdown on a long or hostile message (#70)", () => {
    it.each(["![", "[", "[](", "[a](", "![a](", "*a ", "|a ", "`a "])("doesn't block the server on repeated %j", (part) => {
        const start = performance.now();
        detectMarkdown(part.repeat(400_000));

        // Under 0.3 s on a desktop, 0.7 s on a slow CI machine, however long the message is.
        // Reading all of it takes 4 s for "![", and with coverage on more than 5 s for every
        // part with a bracket.
        expect(performance.now() - start).toBeLessThan(2_000);
    });

    // On its own, because in the first 4,096 characters even a cubic pattern takes only a second.
    it.each(["![", "[", "[](", "[a](", "![a](", "*a ", "|a ", "`a "])("has no slow pattern for repeated %j", (part) => {
        const start = performance.now();
        hasCommonMarkdownPatterns(part.repeat(3_000));

        // Milliseconds; a cubic pattern takes 10 s or more.
        expect(performance.now() - start).toBeLessThan(2_000);
    });

    it("reads exactly as far as ntfy shows a message as text", () => {
        expect(detectMarkdown(`${"a".repeat(4_089)} \`code\``)).toBe(true);
        expect(detectMarkdown(`${"a".repeat(4_090)} \`code\``)).toBe(false);
    });

    it.each([
        ["[a](b)", true],
        ["see ![x](y) ok", true],
        ["[](b)", false],
        ["[a]()", false],
        ["[a]\n(b)", false],
        ["(b)[a]", false],
        ["[] [a](b)", true],
        ["[a](b", false],
    ])("finds a link in %j: %s", (text, expected) => {
        expect(hasCommonMarkdownPatterns(text)).toBe(expected);
    });
});

describe('replaceImagesWithLinks (#88)', () => {
    const image = 'https://example.com/chart.png';
    // As the ntfy apps read markdown, except that it finds images with any kind of link.
    const parser = new MarkdownIt('commonmark');
    parser.validateLink = () => true;
    const hasImage = (text: string) => parser.parse(text, {}).some(({ children }) => children?.some(({ type }) => type === 'image'));

    it.each([
        ['an image', `**Done** ![chart](${image})`, `**Done** [chart](${image})`],
        ['one with a title', `![chart](${image} "Load")`, `[chart](${image} "Load")`],
        ['one without a description', `![](${image}) and ![ ](${image})`, `[image](${image}) and [image](${image})`],
        ['one that is a link itself', `[![build](${image})](https://example.com/run/1)`, '[build](https://example.com/run/1)'],
        ['the same with parentheses, a title and spaces', `[ ![build](https://example.com/w/Foo_(bar).svg 'Load') ](https://example.com/run/1)`, '[build](https://example.com/run/1)'],
        ['one in brackets that are no link', `See [![build](${image})]`, `See [[build](${image})]`],
        ['one with a backslash at the end of its description', `![a\\ ](${image})`, `[a\\ ](${image})`],
        ['the same with a title and a reference', `[![](${image} "Load")][run]\n\n[run]: https://example.com/run/1`, '[image][run]\n\n[run]: https://example.com/run/1'],
        ['one in brackets that are escaped', `\\[![chart](${image})](https://example.com/run/1)`, `\\[[chart](${image})](https://example.com/run/1)`],
        ['one by reference', `![chart][1]\n\n[1]: ${image}`, `\\![chart][1]\n\n[1]: ${image}`],
        ['brackets in the description', `![a [b] c](${image})`, `\\![a [b] c](${image})`],
        ['exclamation marks before it', `Done!!![chart](${image})`, `Done!\\![chart](${image})`],
        ['an escaped backslash before it', `\\\\![chart](${image})`, `\\\\[chart](${image})`],
        ['several', `![a](${image})\n- ![b](${image})`, `[a](${image})\n- [b](${image})`],
        ['one next to other code', `\`npm test\` ![chart](${image})`, `\`npm test\` [chart](${image})`],
        ['one next to text that only looks like one', `Use vec![1, 2] ![a](${image})`, `Use vec\\![1, 2] [a](${image})`],
    ])('sends %s as a link', (_case, message, expected) => {
        const text = replaceImagesWithLinks(message);

        expect(text).toBe(expected);
        expect(hasImage(message)).toBe(true);
        expect(hasImage(expected)).toBe(false);
    });

    it.each([
        ['no image', '**Done**, see [the run](https://example.com/run/1)!'],
        ['code that only looks like one', '**Done**\n```rust\nlet v = vec![1, 2];\n```'],
        ['an escaped image', `\\![chart](${image})`],
    ])('leaves a message alone: %s', (_case, message) => {
        expect(replaceImagesWithLinks(message)).toBe(message);
    });

    // Changing the code would show something else, and apps can disagree on what is code: with
    // no title, they put the tags' emoji in front of the message.
    it.each([
        ['inline code', `\`![chart](${image})\` shows ![chart](${image})`],
        ['a code block', `~~~\n![chart](${image})\n~~~`],
        ['an indented code block', `Example:\n\n    ![chart](${image})`],
        ['code before a link', '```js\nif (![1, 2].includes(x)) {}\n```\nSee [the run](https://example.com/run/1)'],
        ['a longer message than ntfy shows', `![chart](${image})${' long'.repeat(1_000)}`],
    ])('gives up on %s, so it is sent as plain text', (_case, message) => {
        expect(replaceImagesWithLinks(message)).toBeUndefined();
    });

    it("doesn't push a message over ntfy's limit", () => {
        const message = (length: number) => `![a][1]\n\n[1]: ${image}\n\n`.padEnd(length, 'x');

        expect(replaceImagesWithLinks(message(4_095))).toHaveLength(4_096);
        expect(replaceImagesWithLinks(message(4_096))).toBeUndefined();
        // Shorter than before, so it still fits.
        expect(replaceImagesWithLinks(`![a](${image})`.padEnd(4_096, 'x'))).toHaveLength(4_095);
        // On a server with a higher limit: more bytes than 4,096, but not more characters.
        expect(replaceImagesWithLinks(`![a](${image})${'я'.repeat(3_000)}`)).toBe(`[a](${image})${'я'.repeat(3_000)}`);
    });

    // Put together at random, but the same in every run.
    it('leaves no image in any text', () => {
        const parts = ['![', '!', '[', ']', '(', ')', '](', `](${image})`, ']:', `[a]: ${image}`, 'a', '![a](b)', '![a]', '[a]', '\\', '`', '```', '\n', '\n\n', '    ', '> ', '- ', '<', '>', '<a b="', '"', ' ', '&#33;', '&lbrack;', '*'];
        let random = 1;
        const pick = () => parts[(random = (random * 48_271) % 2_147_483_647) % parts.length];
        const texts = Array.from({ length: 5_000 }, (_, index) => Array.from({ length: 1 + (index % 14) }, pick).join(''));

        expect(texts.filter(hasImage).length).toBeGreaterThan(500);
        expect(texts.filter((text) => hasImage(replaceImagesWithLinks(text) ?? ''))).toEqual([]);
    });
});
