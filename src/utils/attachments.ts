import MarkdownIt from "markdown-it";
import { validateAttachUrl } from "./validation.js";

const IMAGE_PATH_PATTERN = /\.(?:png|jpe?g|gif|webp)$/i;

// linkify also reports bare URLs as links; only ones that spell out http(s)://.
const parser = new MarkdownIt({ linkify: true });
parser.linkify.set({ fuzzyLink: false, fuzzyEmail: false, fuzzyIP: false });

/** The URL to attach, or undefined if it isn't allowed or a phone could never load it. */
function toAttachableUrl(url: string | number | null): URL | undefined {
    try {
        const parsed = new URL(validateAttachUrl(String(url ?? "")));

        // "localhost" and other bare host names mean nothing to the receiving device.
        return parsed.hostname.includes(".") ? parsed : undefined;
    } catch {
        return undefined;
    }
}

/**
 * Finds the image in a message to attach to the notification (#27): the first
 * markdown image, else the first link or bare URL whose path ends in .png,
 * .jpg, .jpeg, .gif or .webp. A URL that `attach` wouldn't accept is skipped,
 * and so is anything inside code.
 *
 * @param text The message body to scan
 * @returns The image URL, or undefined if there is none
 */
export function detectImageUrl(text: string): string | undefined {
    let linkedImage: string | undefined;

    for (const token of parser.parse(text, {}).flatMap(({ children }) => children ?? [])) {
        if (token.type === "image") {
            const image = toAttachableUrl(token.attrGet("src"));
            if (image) {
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
