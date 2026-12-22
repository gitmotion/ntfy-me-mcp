import { type ViewAction } from "../schemas/viewAction.schema.js";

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

/** Compares URLs as a browser would (host case, percent-encoding). */
function isSameUrl(url: string, otherUrl: string): boolean {
  return URL.parse(url)?.href === URL.parse(otherUrl)?.href;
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
    .map(match => cleanUrl(match[0]))
    .filter(url => !attachedUrl || !isSameUrl(url, attachedUrl))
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