import { type ViewAction } from "../schemas/viewAction.schema.js";
import { isSameLink } from "./attachments.js";
import { validateActionUrl } from "./validation.js";

// URL regex pattern to find URLs in text
const URL_PATTERN = /https?:\/\/(?:www\.)?[-a-zA-Z0-9@:%._\+~#=]{1,256}\.[a-zA-Z0-9()]{1,6}\b(?:[-a-zA-Z0-9()@:%_\+.~#?&\/=]*)/gi;

/**
 * Removes what the pattern picks up after a URL: sentence punctuation, and a
 * closing parenthesis that has no opening one inside the URL (markdown links).
 * @param url The matched text
 * @returns The URL itself
 */
function cleanUrl(url: string): string {
  let end = url.length;
  let unopened = url.split(')').length - url.split('(').length;

  for (; end > 0; end--) {
    const last = url[end - 1];
    if (last === ')' && unopened > 0) {
      unopened--;
    } else if (!'.:?'.includes(last)) {
      break;
    }
  }

  return url.slice(0, end);
}

/**
 * Reads a URL from where the pattern found it to where it really ends: a space, a
 * quote, or a ")" that closes something opened before it. The pattern itself stops
 * early at characters such as "," or "é". A loop, because a regex that trims the
 * end is quadratic on a long run of punctuation.
 */
function readWholeUrl(text: string, start: number): string {
  let end = start;
  for (let depth = 0; end < text.length && !/[\s<>"`]/.test(text[end]); end++) {
    if (text[end] === '(') {
      depth++;
    } else if (text[end] === ')' && depth-- === 0) {
      break;
    }
  }
  while (end > start && ")].,:;!?'*".includes(text[end - 1])) {
    end--;
  }

  return text.slice(start, end);
}

/**
 * Whether the pattern stopped in the middle of a link, at a character it doesn't
 * know. In a markdown link only the closing mark ends it; elsewhere, so do spaces,
 * closing marks and sentence punctuation.
 */
function wasCutShort(text: string, start: number, end: number): boolean {
  const before = text.slice(Math.max(0, start - 3), start);
  const after = text.slice(end, end + 8);
  if (before.endsWith('](<')) {
    return !after.startsWith('>');
  }
  if (before.endsWith('](')) {
    return !/^(?:[)\s]|$)/.test(after);
  }

  return !/^(?:[\s)\]>"'`”’»」]|$)/.test(after) && !/^[,;!*_…]+(?:\s|$)/.test(after);
}

/**
 * Whether a match is the attached image, so it needs no button (#27): the same link,
 * or its first part where the pattern stopped early. A button to that part would be
 * broken. "&amp" is what is left of an "&amp;" in markdown.
 */
function isAttachedImage(text: string, match: RegExpExecArray, attachedUrl: string): boolean {
  const start = match.index;
  const url = cleanUrl(match[0]);
  if ([url, readWholeUrl(text, start)].some((link) => isSameLink(link, attachedUrl))) {
    return true;
  }

  const firstPart = URL.parse(url.replace(/&amp$/, ''))?.href;
  return firstPart !== undefined && attachedUrl.startsWith(firstPart) && wasCutShort(text, start, start + match[0].length);
}

/** An automatic button follows the same rules as one the agent asks for (#29). */
function isAllowedLink(url: string): boolean {
  try {
    validateActionUrl(url);
    return true;
  } catch {
    return false;
  }
}

/**
 * Extract URLs from text and create view actions
 * 
 * @param text The text to process for URLs
 * @param attachedUrl The image already attached to the notification, which needs no button (#27)
 * @returns Array of view actions
 */
export function processActions(text: string, attachedUrl?: string): ViewAction[] {
  // Using matchAll to get all matches with their positions
  const urlMatches = Array.from(text.matchAll(new RegExp(URL_PATTERN)));
  const actions: ViewAction[] = [];

  if (urlMatches.length === 0) {
    return actions;
  }

  // Process URLs for actions (first 3)
  const actionUrls = urlMatches
    .filter(match => !attachedUrl || !isAttachedImage(text, match, attachedUrl))
    .map(match => cleanUrl(match[0]))
    .filter(isAllowedLink)
    .slice(0, 3);

  for (const url of actionUrls) {
    let label: string;
    try {
      const urlObj = new URL(url);
      label = urlObj.hostname.replace(/^www\./, '').replace(/\.(com|org|net|io|dev)$/, '');
    } catch {
      label = 'link';
    }

    actions.push({
      action: "view",
      label: `Open ${label}`,
      url,
      clear: true
    });
  }

  return actions;
}