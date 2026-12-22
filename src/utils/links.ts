import MarkdownIt from "markdown-it";

// Only for its rules on escapes and percent-encoding; attachments.ts parses with it.
const { utils, normalizeLink } = new MarkdownIt();

const LINK_START = /https?:\/\//gi;

// No URL contains these as they are, so they end a link wherever it stands. The
// invisible ones steer the direction of text; the joiners that spell words are not here.
const NEVER_IN_LINK = /[\s\p{Cc}\u200B\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF<>`|^—]/u;

// Punctuation and symbols outside ASCII, from "，" and "»" to "→" and emoji, belong to the
// sentence. Three are common inside names: Paral·lel, レオナルド・ダ・ヴィンチ, It’s.
const SENTENCE_MARK = /(?![\p{ASCII}·・’])[\p{Ps}\p{Pe}\p{Pi}\p{Pf}\p{Po}\p{S}]/u;

// Scripts written without spaces, or with endings attached to the word before.
const UNSPACED = String.raw`\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}\p{sc=Thai}\p{sc=Lao}\p{sc=Khmer}\p{sc=Myanmar}`;
const UNSPACED_LETTER = new RegExp(`[${UNSPACED}]`, "u");
// Such a word with more of a URL after it, as in "日本.png" or "会社/概要".
const UNSPACED_IN_LINK = new RegExp(String.raw`[${UNSPACED}\p{M}\d]+(?:[/?#=&_%-][^\s]|\.[a-z\d])`, "iuy");

const OPENING_BRACKET: Record<string, string> = { ")": "(", "]": "[", "}": "{" };

/** Whether an HTML entity such as "&quot;" or "&gt;" starts here and stands for the end of a link. */
function isEscapedEnd(text: string, index: number): boolean {
    const entity = /^&#?\w+;/.exec(text.slice(index, index + 12))?.[0];

    return entity !== undefined && /["<>\s]/.test(utils.unescapeAll(entity));
}

/**
 * Whether the word that starts here is the next one of the sentence, glued to the link
 * as in "https://example.com/runを見て", rather than a name in the link.
 */
function isGluedWord(text: string, index: number, siteRoot: number): boolean {
    if (!UNSPACED_LETTER.test(String.fromCodePoint(text.codePointAt(index) ?? 0))) return false;
    if (!/[a-z\d)\]}]/i.test(text[index - 1]) && index - 1 !== siteRoot) return false;

    UNSPACED_IN_LINK.lastIndex = index;
    return !UNSPACED_IN_LINK.test(text);
}

/** The end of a markdown link's target, `](…)` or `](<…>)`: its closing mark, and nothing before it. */
function endOfTarget(text: string, start: number): number {
    const inAngleBrackets = text[start - 1] === "<";
    let open = 0;

    for (let end = start; end < text.length; end++) {
        const char = text[end];
        if (inAngleBrackets ? /[>\n]/.test(char) : /\s/.test(char) || (char === ")" && open-- === 0)) {
            return end;
        }
        if (char === "(") {
            open++;
        }
    }

    return text.length;
}

/**
 * The end of a link that stands in plain text, where only what surrounds it tells.
 *
 * @param start Where the link starts
 * @param hostStart Where its host starts, after the "//"
 */
function endOfPlainLink(text: string, start: number, hostStart: number): number {
    const before = text[start - 1] ?? "";
    const siteRoot = text.indexOf("/", hostStart);
    const open: Record<string, number> = { "(": 0, "[": 0, "{": 0 };
    let end = hostStart;

    while (end < text.length) {
        const char = String.fromCodePoint(text.codePointAt(end) ?? 0);
        const next = text.slice(end + 1, end + 9);

        if (NEVER_IN_LINK.test(char) || SENTENCE_MARK.test(char)) break;
        // Quotes: JSON inside a link's braces has its own.
        if (char === '"' && open["{"] === 0) break;
        // The quote that opened it closes it, but not the one in "it's".
        if (char === "'" && before === "'" && !/^[a-z\d]/i.test(next)) break;
        // A list of links without spaces.
        if (/[,;]/.test(char) && /^https?:\/\//i.test(next)) break;
        // Escapes: markdown's "\_" and JSON's "\u0026" ("&") are part of it, "\n" and "\"" are not.
        if (char === "\\" && !/^(?:[-_*~.#=&+!]|u0026)/i.test(next)) break;
        if (char === "&" && isEscapedEnd(text, end)) break;
        if (isGluedWord(text, end, siteRoot)) break;
        // A closing bracket that the link didn't open.
        if (char in OPENING_BRACKET && open[OPENING_BRACKET[char]]-- === 0) break;

        if (char in open) {
            open[char]++;
        }
        end += char.length;
    }

    // What ends the sentence, or the bold, italic or struck text around the link.
    const isTrailing = (char: string) => ".,:;!?'’–([{".includes(char) || (/[*_~]/.test(before) && char === before);
    while (end > hostStart && isTrailing(text[end - 1])) {
        end--;
    }

    return end;
}

/**
 * Finds the http(s) links in a message, in order. Each is whole: none is cut off at a
 * character that is unusual in a URL, and none takes in what surrounds it (#78).
 *
 * It reads the text itself rather than the parsed markdown, because most messages are
 * only partly markdown, and links stand in JSON, logs and sentences of any language.
 *
 * @param text The text to search
 * @returns The links with escapes undone and percent-encoded, as a markdown parser gives them
 */
export function* readLinks(text: string): Generator<string> {
    let end = 0;

    for (const { 0: scheme, index: start } of text.matchAll(LINK_START)) {
        // A link inside the last one, e.g. web.archive.org/web/2026/https://example.com
        if (start < end) continue;

        const isTarget = /\](?:\(\s*<?|:\s*<)$/.test(text.slice(Math.max(0, start - 8), start));
        end = isTarget ? endOfTarget(text, start) : endOfPlainLink(text, start, start + scheme.length);
        yield normalizeLink(utils.unescapeAll(text.slice(start, end).replace(/\\u0026/gi, "&")));
    }
}

/** Whether two links lead to the same address, however they are escaped. */
export function isSameLink(link: string, otherLink: string): boolean {
    const [first, second] = [link, otherLink].map((url) => URL.parse(normalizeLink(url))?.href);

    return first !== undefined && first === second;
}
