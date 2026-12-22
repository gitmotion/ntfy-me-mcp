import { domainToASCII } from "node:url";
import MarkdownIt from "markdown-it";

// Only for its rules on escapes and percent-encoding; attachments.ts parses with it.
const { utils, normalizeLink } = new MarkdownIt();

// Not the first of a doubled "https://https://example.com".
const LINK_START = /https?:\/\/(?!https?:\/\/)/gi;

// A character escaped by JSON ("\u0026"), markdown ("\_") or HTML ("&amp;").
const ESCAPE = String.raw`\\u([\da-f]{4})|\\([!-/:-@[-\x60{-~])|&#?\w{1,10};`;
const ESCAPE_HERE = new RegExp(ESCAPE, "iy");
const ESCAPES = new RegExp(ESCAPE, "gi");

// No URL contains these as they are, so they end a link wherever it stands. The
// invisible ones steer the direction of text; the joiners that spell words are not here.
const NEVER_IN_LINK = /[\s\p{Cc}\u200B\u200E\u200F\u202A-\u202E\u2060-\u2069<>`|^\\—]/u;

// Punctuation and symbols outside ASCII, from "，" and "»" to "→" and emoji, belong to the
// sentence. A few are common inside names: Paral·lel, レオナルド・ダ・ヴィンチ, C♯, 4×4.
const SENTENCE_MARK = /(?![\p{ASCII}·・’♯♭×])[\p{Ps}\p{Pe}\p{Pi}\p{Pf}\p{Po}\p{S}]/u;

// What a host is written with, in any script, and a port or a user name.
const IN_HOST = /[\p{L}\p{M}\p{N}._%:@-]/u;
const IPV6_HOST = /\[[\da-f:.]+\]/iy;

// Marks that sentences use as well, with what follows them when they are part of a link.
const APOSTROPHE_IN_LINK = /^(?!s(?![\w/?#=&%+-]))[\p{L}\p{N}_]/iu; // "/it's/ok", not "the link's page"
const BRACKET_IN_LINK = /^(?!https?:\/\/)/i;
const GOES_ON: Record<string, RegExp> = {
    "'": APOSTROPHE_IN_LINK,
    "’": APOSTROPHE_IN_LINK,
    "–": /^[\p{Lu}\p{N}]/u, // Michelson–Morley
    "*": /^(?!\*)/, // not the end of **bold**
    "(": BRACKET_IN_LINK,
    "[": BRACKET_IN_LINK,
    "{": BRACKET_IN_LINK,
};

// Scripts written without spaces, or with endings attached to the word before.
const UNSPACED = String.raw`\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}\p{sc=Thai}\p{sc=Lao}\p{sc=Khmer}\p{sc=Myanmar}`;
const UNSPACED_LETTER = new RegExp(`[${UNSPACED}]`, "u");
// Such a word with more of a URL after it, as in "日本.png" or "会社/概要".
const UNSPACED_IN_LINK = new RegExp(String.raw`[${UNSPACED}\d]+(?:[/?#=&_%-][^\s]|\.[a-z\d])`, "iuy");

const OPENING_BRACKET: Record<string, string> = { ")": "(", "]": "[", "}": "{" };

// "_" and "~" also end links, so one at the end belongs to the text around the link only
// if one before it on the line is still open: "_see https://example.com/x_".
const openMark = (mark: string) =>
    new RegExp(String.raw`(?<![\p{L}\p{N}${mark}])(${mark}+)(?![\s/${mark}])(?:[^\n${mark}]|(?<=[\p{L}\p{N}])${mark}+(?=[\p{L}\p{N}]))*$`, "u");
const OPEN_MARK: Record<string, RegExp> = { _: openMark("_"), "~": openMark("~") };

function undoEscape(escape: string, jsonCode?: string, escaped?: string): string {
    return jsonCode ? String.fromCharCode(Number.parseInt(jsonCode, 16)) : (escaped ?? utils.unescapeAll(escape));
}

/** The character at `index`, whether it stands there as it is or escaped, and where the next one is. */
function readChar(text: string, index: number): { char: string; next: number } {
    ESCAPE_HERE.lastIndex = index;
    const [escape, jsonCode, escaped] = ESCAPE_HERE.exec(text) ?? [];
    const char = escape && undoEscape(escape, jsonCode, escaped);
    if (escape && char && char !== escape) {
        return { char, next: index + escape.length };
    }

    const plain = String.fromCodePoint(text.codePointAt(index) ?? 0);
    return { char: plain, next: index + plain.length };
}

/** The end of a markdown link's target, `](…)` or `](<…>)`: its closing mark, and nothing before it. */
function endOfTarget(text: string, start: number): number {
    const inAngleBrackets = text[start - 1] === "<";
    let open = 0;
    let end = start;

    while (end < text.length) {
        const { char, next } = readChar(text, end);
        const isEscaped = next - end > char.length;
        if (!isEscaped && (inAngleBrackets ? /[>\n]/.test(char) : /\s/.test(char) || (char === ")" && open-- === 0))) {
            break;
        }
        if (char === "(" && !isEscaped) {
            open++;
        }
        end = next;
    }

    // Without a closing mark or a title, it only looked like a target.
    return /^(?:[)>]|\s+["'()])/.test(text.slice(end, end + 9)) ? end : trimEnd(text, start, end);
}

/** Whether a "," or ";" is part of a link, rather than what ends a cell, a field or a command. */
function isSeparatorInLink(text: string, start: number, index: number, inPath: boolean): boolean {
    const separator = text[index];
    const rest = text.slice(index + 1, index + 60);
    // The ";" of an escape such as "&quot;" separates nothing.
    const before = /&#?\w{1,10};$/.test(text.slice(Math.max(0, start - 12), start)) ? undefined : text[start - 1];

    // "1,https://example.com/x,failed" and "https://example.com/1,https://example.com/2"
    if (before === separator || /^https?:\/\//i.test(rest)) return false;
    // "url=https://example.com/x;status=500" and "{url:https://example.com/x?a=1,ok:true}"
    if (before && /^[\w.-]+([=:])/.exec(rest)?.[1] === before) return false;
    // "/app;jsessionid=1A2B", but not "curl https://example.com/x;echo done"
    if (separator === ";") return /^[\w.-]+=/.test(rest);

    return (
        !inPath ||
        // "/wiki/Paris,_Texas"
        /^[_%+]/.test(rest) ||
        // "/maps/@48.8566,2.3522,15z"
        (/^-?\d/.test(rest) && /\d\.\d+$/.test(text.slice(Math.max(start, index - 20), index))) ||
        // "/upload/w_400,h_300/sample"
        /^(?:[a-z]+[_-][^,/\s]+,)*[a-z]+[_-][^,/\s]+\//i.test(rest) ||
        // "/a,b.png"
        /^[\w%+-][\w.%+-]*\.[a-z][a-z\d]{1,4}(?![\w-]|[.,]\w)/i.test(rest)
    );
}

/** The end of a link without what ends the sentence, or the bold or italic text around it. */
function trimEnd(text: string, start: number, end: number): number {
    const trim = () => {
        while (".,:!?'’*\\".includes(text[end - 1])) {
            end--;
        }
    };

    trim();
    const opened = OPEN_MARK[text[end - 1]]?.exec(text.slice(Math.max(0, start - 300), start + 1))?.[1];
    if (opened && text.slice(start, end).endsWith(opened)) {
        end -= opened.length;
    }
    // A note, as in "https://example.com/x[1]", but not the last folder of "/app/[slug]".
    end -= /(?:\[\d+\]|(?<=[\p{L}\p{N}])\[[^\][]*\])+$/u.exec(text.slice(start, end))?.[0].length ?? 0;
    trim();

    return end;
}

/**
 * The end of a link that stands in plain text, where only what surrounds it tells.
 *
 * @param start Where the link starts
 * @param hostStart Where its host starts, after the "//"
 * @returns The end of the link, and where reading stopped, which can be further on
 */
function endOfPlainLink(text: string, start: number, hostStart: number): { end: number; stop: number } {
    const opened: Record<string, number[]> = { "(": [], "[": [], "{": [] };
    let part: "host" | "path" | "query" = "host";
    let siteRoot = -1;
    let previous = "";
    let nameEnd = 0;

    IPV6_HOST.lastIndex = hostStart;
    let stop = hostStart + (IPV6_HOST.exec(text)?.[0].length ?? 0);

    while (stop < text.length) {
        const { char, next } = readChar(text, stop);
        const rest = text.slice(next, next + 9);

        if (NEVER_IN_LINK.test(char) || SENTENCE_MARK.test(char)) break;
        if (char === "/" && part === "host") {
            part = "path";
            siteRoot = stop;
        } else if (char === "?" || char === "#") {
            part = "query";
        }
        if (part === "host" && !IN_HOST.test(char)) break;
        // Quotes: JSON inside a link's braces has its own.
        if (char === '"' && opened["{"].length === 0) break;
        if (GOES_ON[char]?.test(rest) === false) break;
        // Between the link's own brackets, as in "?time=(from:a,to:b)", nothing around it counts.
        const isNested = Object.values(opened).some(({ length }) => length > 0);
        if (/[,;]/.test(char) && !isNested && !isSeparatorInLink(text, start, stop, part === "path")) break;
        // A closing bracket that the link didn't open.
        if (char in OPENING_BRACKET && opened[OPENING_BRACKET[char]].pop() === undefined) break;
        // The next word of the sentence, glued on as in "https://example.com/runを見て", unless
        // it is a name in the link. Each such word is looked at once, however long it is.
        if (stop >= nameEnd && UNSPACED_LETTER.test(char) && (/[a-z\d)\]}]/i.test(previous) || stop - 1 === siteRoot)) {
            UNSPACED_IN_LINK.lastIndex = stop;
            if (!UNSPACED_IN_LINK.test(text)) break;
            nameEnd = UNSPACED_IN_LINK.lastIndex - 1;
        }

        opened[char]?.push(stop);
        previous = char;
        stop = next;
    }

    // A bracket that the link opens but doesn't close: "https://example.com/x(expires today)".
    const unclosed = Object.values(opened).flatMap(([first]) => first ?? []);

    return { end: trimEnd(text, start, Math.min(stop, ...unclosed)), stop };
}

/** Encodes a link as a browser does: its host in ASCII, and the rest percent-encoded. */
function encodeLink(link: string): string {
    const withAsciiHost = link.replace(/^(https?:\/\/)([^/?#:@]*[^\p{ASCII}][^/?#:@]*)/iu, (_, scheme: string, host: string) => {
        return scheme + (domainToASCII(host) || host);
    });

    return normalizeLink(withAsciiHost);
}

/**
 * Finds the http(s) links in a message, in order. Each is whole: none is cut off at a
 * character that is unusual in a URL, and none takes in what surrounds it (#78).
 *
 * It reads the text itself rather than the parsed markdown, because most messages are
 * only partly markdown, and links stand in JSON, logs and sentences of any language.
 * A mark that both links and sentences use counts as part of the link only if a link
 * goes on after it.
 *
 * @param text The text to search
 * @returns The links with escapes undone and percent-encoded, as a markdown parser gives them
 */
export function* readLinks(text: string): Generator<string> {
    let readUpTo = 0;

    for (const { 0: scheme, index: start } of text.matchAll(LINK_START)) {
        // A link inside the last one, e.g. web.archive.org/web/2026/https://example.com
        if (start < readUpTo) continue;

        const isTarget = /\](?:\(\s*<?|:\s*<)$/.test(text.slice(Math.max(0, start - 8), start));
        const { end, stop } = isTarget
            ? { end: endOfTarget(text, start), stop: 0 }
            : endOfPlainLink(text, start, start + scheme.length);
        readUpTo = Math.max(end, stop);
        yield encodeLink(text.slice(start, end).replace(ESCAPES, undoEscape));
    }
}

/** Whether two links lead to the same address, however they are escaped. */
export function isSameLink(link: string, otherLink: string): boolean {
    const [first, second] = [link, otherLink].map((url) => URL.parse(encodeLink(url))?.href);

    return first !== undefined && first === second;
}
