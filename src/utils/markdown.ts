import MarkdownIt from 'markdown-it';
import { NTFY_MESSAGE_SIZE_LIMIT } from './validation.js';

/**
 * Checks if a string contains markdown formatting by attempting to parse it
 * and examining the resulting tokens.
 * 
 * @param text The text to check for markdown formatting
 * @returns true if markdown formatting is detected, false otherwise
 */
export function containsMarkdown(text: string): boolean {
  if (!text) {
    return false;
  }

  // Initialize markdown parser with default options
  const md = new MarkdownIt();
  
  // Parse the text into tokens
  const tokens = md.parse(text, {});

  for (const token of tokens) {
    if (['heading_open', 'blockquote_open', 'bullet_list_open', 'ordered_list_open', 
         'fence', 'hr', 'table_open', 'code_block'].includes(token.type)) {
      return true;
    }

    if (token.type === 'inline' && token.children) {
      for (const child of token.children) {
        if (child.type !== 'text' && child.type !== 'softbreak') {
          return true;
        }
      }
    }
  }

  return false;
}

/**
 * Whether a line contains [text](url) or ![alt](url). Not a pattern, because
 * /\[.+?\]\(.+?\)/ takes over a second on 4 KB of "[](" (#70).
 */
function hasMarkdownLink(text: string): boolean {
  return text.split(/[\n\r\u2028\u2029]/).some((line) => {
    const open = line.indexOf('[');
    const middle = open < 0 ? -1 : line.indexOf('](', open + 2);
    return middle >= 0 && line.lastIndexOf(')') > middle + 2;
  });
}

/**
 * Simple test to check if a string has common markdown patterns
 * This is a fallback in case the parser-based approach fails to detect some patterns
 * 
 * @param text The text to check for markdown patterns
 * @returns true if common markdown patterns are found, false otherwise
 */
export function hasCommonMarkdownPatterns(text: string): boolean {
  // Common markdown patterns to detect
  const markdownPatterns = [
    /\*\*.+?\*\*/,                  // Bold text: **bold**
    /\*.+?\*/,                      // Italic text: *italic*
    /__.+?__/,                      // Bold text: __bold__
    /_.+?_/,                        // Italic text: _italic_
    /~~.+?~~/,                      // Strikethrough: ~~strikethrough~~
    /^#+\s+.+$/m,                   // Headers: # Header
    /^\s*[-*+]\s+.+$/m,             // Unordered lists: - item or * item or + item
    /^\s*\d+\.\s+.+$/m,             // Ordered lists: 1. item
    /^\s*>.+$/m,                    // Blockquotes: > quote
    /`[^`]+`/,                      // Inline code: `code`
    /```[\s\S]*?```/,               // Code blocks: ```code```
    /\|.+\|.+\|/,                   // Tables: |col1|col2|
    /^-{3,}$/m,                     // Horizontal rules: ---
  ];

  // Check if any markdown pattern matches
  return hasMarkdownLink(text) || markdownPatterns.some(pattern => pattern.test(text));
}

/**
 * Combined approach to detect markdown in text
 * First tries using the faster regex pattern matching, then falls back to the more thorough parser-based approach
 * 
 * @param message The text to check for markdown
 * @returns true if markdown is detected by either method, false otherwise
 */
export function detectMarkdown(message: string): boolean {
  // By default ntfy delivers a longer message as a text file, which no app renders.
  // Some of the patterns are quadratic, so reading all of it could block the server
  // (#70). On a server with a higher limit, `markdown: true` covers the rest.
  const text = message.slice(0, NTFY_MESSAGE_SIZE_LIMIT);

  // First try the faster regex-based approach
  const hasCommonPatterns = hasCommonMarkdownPatterns(text);
  
  // If that finds markdown, return immediately
  if (hasCommonPatterns) {
    return true;
  }
  
  // Fall back to the more thorough but slower parser-based approach
  return containsMarkdown(text);
}