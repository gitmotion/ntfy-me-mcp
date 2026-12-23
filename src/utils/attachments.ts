import MarkdownIt from "markdown-it";
import { encodeLink, readLinks } from "./links.js";
import { validateAttachUrl } from "./validation.js";

const IMAGE_PATH_PATTERN = /\.(?:png|jpe?g|gif|webp)$/i;

// Knows what is an image and what is code; links in the text come from readLinks.
const parser = new MarkdownIt();
// Its own encoder keeps capitals such as "Ü" in a host, which then can't be found (#82).
parser.normalizeLink = encodeLink;

// A name without a dot, *.localhost and this machine's own addresses: seen from a
// phone, never the machine the agent meant. Matched without trailing dots; the URL
// parser writes ::ffff:127.0.0.1 as ::ffff:7f00:1.
const UNREACHABLE_HOST_PATTERN = /^[^.:]*$|\.localhost$|^127(?:\.\d+){3}$|^0\.0\.0\.0$|^\[::1?\]$|^\[::ffff:(?:7f[\da-f]{2}:[\da-f]{1,4}|0:0)\]$/;

/** The URL to attach, or undefined if it isn't allowed or a phone could never load it. */
function toAttachableUrl(url: unknown): URL | undefined {
    try {
        const parsed = new URL(validateAttachUrl(String(url ?? "")));

        return UNREACHABLE_HOST_PATTERN.test(parsed.hostname.replace(/\.+$/, "")) ? undefined : parsed;
    } catch {
        return undefined;
    }
}

/** How often each link stands in the texts, in the order they come. */
function countLinks(texts: string[]): Map<string, number> {
    const counts = new Map<string, number>();
    for (const link of texts.flatMap((text) => [...readLinks(text)])) {
        counts.set(link, (counts.get(link) ?? 0) + 1);
    }

    return counts;
}

/**
 * Finds the image in a message to attach to the notification (#27): the first
 * markdown image, else the first link whose path ends in .png, .jpg, .jpeg, .gif or
 * .webp. Skips anything inside code, URLs that `attach` wouldn't accept, and SVGs,
 * which ntfy apps can't show (mostly status badges).
 *
 * @param text The message body to scan
 * @returns The image URL, or undefined if there is none
 */
export function detectImageUrl(text: string): string | undefined {
    const tokens = parser.parse(text, {}).flatMap((token) => [token, ...(token.children ?? [])]);

    for (const image of tokens.filter(({ type }) => type === "image")) {
        const url = toAttachableUrl(image.attrGet("src"));
        if (url && !/\.svg$/i.test(url.pathname)) {
            return url.href;
        }
    }

    const code = tokens.filter(({ type }) => ["code_inline", "code_block", "fence"].includes(type));
    const linksInCode = countLinks(code.map(({ content }) => content));
    for (const [link, count] of countLinks([text])) {
        const url = count > (linksInCode.get(link) ?? 0) ? toAttachableUrl(link) : undefined;
        if (url && IMAGE_PATH_PATTERN.test(url.pathname)) {
            return url.href;
        }
    }

    return undefined;
}
