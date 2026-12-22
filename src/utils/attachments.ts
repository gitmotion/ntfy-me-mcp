import MarkdownIt from "markdown-it";
import { validateAttachUrl } from "./validation.js";

const IMAGE_PATH_PATTERN = /\.(?:png|jpe?g|gif|webp)$/i;

// linkify also reports bare URLs as links; only ones that spell out http(s)://.
const parser = new MarkdownIt({ linkify: true });
parser.linkify.set({ fuzzyLink: false, fuzzyEmail: false, fuzzyIP: false });

// A single-label name, *.localhost or 127.x.x.x: never this machine, seen from a phone.
const UNREACHABLE_HOST_PATTERN = /^[^.]*$|\.localhost$|^127\./;

/** The URL to attach, or undefined if it isn't allowed or a phone could never load it. */
function toAttachableUrl(url: string | number | null): URL | undefined {
    try {
        const parsed = new URL(validateAttachUrl(String(url ?? "")));

        return UNREACHABLE_HOST_PATTERN.test(parsed.hostname) ? undefined : parsed;
    } catch {
        return undefined;
    }
}

/**
 * Finds the image in a message to attach to the notification (#27): the first
 * markdown image, else the first link or bare URL whose path ends in .png,
 * .jpg, .jpeg, .gif or .webp. Skips anything inside code, URLs that `attach`
 * wouldn't accept, and SVGs, which ntfy apps can't show (mostly status badges).
 *
 * @param text The message body to scan
 * @returns The image URL, or undefined if there is none
 */
export function detectImageUrl(text: string): string | undefined {
    let linkedImage: string | undefined;

    for (const token of parser.parse(text, {}).flatMap(({ children }) => children ?? [])) {
        if (token.type === "image") {
            const image = toAttachableUrl(token.attrGet("src"));
            if (image && !/\.svg$/i.test(image.pathname)) {
                return image.href;
            }
        } else if (token.type === "link_open" && !linkedImage) {
            const link = toAttachableUrl(token.attrGet("href"));
            if (link && IMAGE_PATH_PATTERN.test(link.pathname)) {
                linkedImage = link.href;
            }
        }
    }

    return linkedImage;
}
