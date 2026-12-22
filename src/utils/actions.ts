import { domainToUnicode } from "node:url";
import { type ViewAction } from "../schemas/viewAction.schema.js";
import { isSameLink, readLinks } from "./links.js";
import { NTFY_MAX_ACTIONS, validateActionUrl } from "./validation.js";

/**
 * Whether a link in a message gets a button: the rules for one the agent asks for
 * (#29), and a host with a dot, because "localhost" is another machine on a phone.
 */
function getsButton(url: string): boolean {
  try {
    validateActionUrl(url);
  } catch {
    return false;
  }

  // As written, because a URL parser reads "http://123" as 0.0.0.123.
  const host = /^https?:\/\/([^/?#:]+)/i.exec(url)?.[1].replace(/\.$/, '') ?? '';
  return host.includes('.') && !/\.localhost$/i.test(host);
}

/** The site's name for the label: "github" or "münchen.de". */
function describeSite(url: string): string {
  const { hostname } = new URL(url);
  const name = domainToUnicode(hostname);
  // Letters of another alphabet stay encoded: "аpple.com" with a Cyrillic "а" must not pass for Apple.
  const isLatin = /^[\p{ASCII}ßæøœłđþð]*$/u.test(name.normalize('NFD').replace(/\p{M}/gu, ''));

  return (isLatin ? name : hostname)
    .replace(/^www\./, '')
    .replace(/\.(com|org|net|io|dev)$/, '');
}

/**
 * Extract URLs from text and create view actions
 *
 * @param text The text to process for URLs
 * @param attachedUrl The image already attached to the notification, which needs no button (#27)
 * @returns Array of view actions, one for each of the first links
 */
export function processActions(text: string, attachedUrl?: string): ViewAction[] {
  const urls = new Set<string>();

  for (const url of readLinks(text)) {
    if (getsButton(url) && !(attachedUrl && isSameLink(url, attachedUrl))) {
      urls.add(url);
    }
    if (urls.size === NTFY_MAX_ACTIONS) {
      break;
    }
  }

  return [...urls].map((url) => ({
    action: 'view',
    label: `Open ${describeSite(url)}`,
    url,
    clear: true,
  }));
}
