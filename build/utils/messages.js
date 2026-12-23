import { ANSWER_TIMEOUT_MS, AnswerTooLargeError, isTimeout, readAnswer } from './answers.js';
import { encodeHeaderValue } from './headers.js';
import { describeError, Logger } from './logger.js';
import { messageDataSchema, } from '../schemas/messageData.schema.js';
import { ntfyEventSchema, sinceRefusedSchema, stoppedPartwaySchema } from '../schemas/ntfyAnswer.schema.js';
import { ntfyFetchOptionsSchema, } from '../schemas/ntfyFetchOptions.schema.js';
import { NOT_NTFY_HINT, REDIRECT_NOT_FOLLOWED_HINT, describeRedirect, describeRefusal, getOtherServer, validateAccessToken, validateNtfyTopic, validateNtfyUrl, } from './validation.js';
const logger = Logger.getInstance();
/** The parsed line, or undefined if it isn't JSON. */
function parseLine(line) {
    try {
        return JSON.parse(line);
    }
    catch {
        return undefined;
    }
}
/**
 * ntfy's time spans stop at hours, and it answers 400 to "1d" (#71). So days and weeks
 * are sent as hours: "1d" as "+24h", "1d12h" as "+24h12h", which ntfy adds up. The
 * plus keeps it from looking like a message id: any 12 letters and digits are one.
 */
function toNtfySince(since) {
    return String(since)
        .trim()
        .replace(/^(\d{1,5})([dw])((?:\d+[hms])*)$/i, (_, count, unit, rest) => `+${Number(count) * (unit.toLowerCase() === 'd' ? 24 : 7 * 24)}h${rest.toLowerCase()}`);
}
const SINCE_HINT = ". Check since: it takes a time span such as 10m, 2h or 1d, a Unix time in seconds, a message id, or all.";
/** Whether ntfy refused the request because of `since`. */
async function isSinceRefused(response) {
    if (response.status !== 400) {
        return false;
    }
    const answer = await readAnswer(response).catch(() => '');
    return sinceRefusedSchema.safeParse(parseLine(answer)).success;
}
const TIMED_OUT = 'Failed to fetch ntfy messages: no complete answer within 45 seconds. Try again, or use a shorter since.';
/** Whether the answer ends in the middle of a line. ntfy ends every one with a line break. */
const isCutOff = (answer, lines) => lines.length > 0 && lines.at(-1) === undefined && !answer.endsWith('\n');
/**
 * Why the answer lacks messages, if it does (#76). ntfy sends the oldest message first.
 *
 * @param lines The answer's lines, each undefined if it isn't JSON
 * @param messages The message in each line, or undefined if it has none
 */
function describeMissing(response, answer, lines, messages) {
    const reasons = [];
    if (response.headers.get('x-messages-truncated') === '1') {
        reasons.push("ntfy sends only the newest 10 MB, and applies filters afterwards, so older messages are missing. They can't be fetched; a shorter since gives a complete list of that shorter time.");
    }
    const errors = lines.map((line) => stoppedPartwaySchema.safeParse(line).data);
    const stopped = errors.find((error) => error !== undefined);
    if (stopped) {
        reasons.push(stopped.http === 429
            ? 'ntfy stopped partway because one of its limits was reached, so the newest messages are missing. Use a shorter since, or try again later.'
            : 'ntfy stopped partway because of an error, so the newest messages are missing. Try again.');
    }
    else if (isCutOff(answer, lines)) {
        // A proxy can hide that its connection to ntfy broke.
        reasons.push('The answer broke off partway, so the newest messages are missing. Try again.');
    }
    const unread = messages.filter((message, index) => !message && !errors[index]).length - (isCutOff(answer, lines) ? 1 : 0);
    if (unread > 0) {
        logger.warn(`Skipping ${unread} line(s) of ntfy's answer: not in a form this version knows.`);
        reasons.push(`${unread} line(s) of the answer couldn't be read, so messages may be missing. Updating ntfy-me-mcp may help.`);
    }
    return reasons.join(' ') || undefined;
}
/**
 * Fetches cached messages from an ntfy server
 *
 * @param options Configuration options for the fetch operation. `onOtherServer` is told
 * which server answered, if a redirect led to another one
 * @returns The messages, or null if there are none
 */
export async function fetchMessages(options) {
    try {
        // Validate the URL to prevent prompt injection via malicious URL values
        validateNtfyUrl(options.url, "url");
        const topic = validateNtfyTopic(options.topic, 'topic');
        const parsedOptions = ntfyFetchOptionsSchema.parse({
            ...options,
            topic,
        });
        // Prepare the URL with proper handling of trailing slashes
        const baseUrl = parsedOptions.url.endsWith("/")
            ? parsedOptions.url.slice(0, -1)
            : parsedOptions.url;
        // Build the poll URL; URLSearchParams encodes `since` so it can't add parameters
        const endpoint = new URL(`${baseUrl}/${topic}/json`);
        endpoint.searchParams.set('poll', '1');
        if (parsedOptions.since !== undefined && parsedOptions.since !== null) {
            endpoint.searchParams.set('since', toNtfySince(parsedOptions.since));
        }
        // Prepare headers
        const headers = {};
        // Add authorization if token is provided
        if (parsedOptions.token) {
            headers.Authorization = `Bearer ${validateAccessToken(parsedOptions.token)}`;
        }
        // Add filter headers if provided
        // Filter values are RFC 2047-encoded when they aren't plain ASCII (see headers.ts)
        if (parsedOptions.messageId) {
            headers['X-ID'] = encodeHeaderValue(parsedOptions.messageId);
        }
        if (parsedOptions.messageText) {
            headers['X-Message'] = encodeHeaderValue(parsedOptions.messageText);
        }
        if (parsedOptions.messageTitle) {
            headers['X-Title'] = encodeHeaderValue(parsedOptions.messageTitle);
        }
        if (parsedOptions.priorities) {
            // Handle both string and string[] formats
            const priorityValue = Array.isArray(parsedOptions.priorities)
                ? parsedOptions.priorities.join(',')
                : parsedOptions.priorities;
            headers['X-Priority'] = priorityValue;
        }
        if (parsedOptions.tags) {
            // Handle both string and string[] formats
            const tagsValue = Array.isArray(parsedOptions.tags)
                ? parsedOptions.tags.join(',')
                : parsedOptions.tags;
            headers['X-Tags'] = encodeHeaderValue(tagsValue);
        }
        // Log helpful message with filter information
        const appliedFilters = [];
        if (parsedOptions.messageId)
            appliedFilters.push('messageId');
        if (parsedOptions.messageTitle)
            appliedFilters.push('messageTitle');
        if (parsedOptions.messageText)
            appliedFilters.push('messageText');
        if (parsedOptions.priorities)
            appliedFilters.push('priorities');
        if (parsedOptions.tags)
            appliedFilters.push('tags');
        logger.info(`Fetching messages for topic ${topic}` +
            `${appliedFilters.length > 0 ? ` with filters: ${appliedFilters.join(', ')}` : ''}`);
        // Make the API call
        const response = await fetch(endpoint.toString(), {
            headers,
            redirect: parsedOptions.followRedirects ? 'follow' : 'manual',
            signal: AbortSignal.timeout(ANSWER_TIMEOUT_MS),
        });
        if (!response.ok) {
            // Handle authentication errors
            if (response.status === 401 || response.status === 403) {
                throw new Error('Authentication failed when fetching messages. ' +
                    describeRefusal(response, endpoint.href, parsedOptions.token, 'This ntfy topic requires an access token.'));
            }
            // Handle other errors
            throw new Error(`Failed to fetch ntfy messages. Status code: ${response.status}` +
                (!parsedOptions.followRedirects && response.status >= 300 && response.status < 400
                    ? REDIRECT_NOT_FOLLOWED_HINT
                    : '') +
                (describeRedirect(response) && `.${describeRedirect(response)}`) +
                ((await isSinceRefused(response)) ? SINCE_HINT : ''));
        }
        const otherServer = getOtherServer(response, endpoint.href);
        if (otherServer)
            options.onOtherServer?.(otherServer);
        // Get the raw response data
        const rawResponse = await readAnswer(response).catch((error) => {
            if (isTimeout(error))
                throw error;
            if (error instanceof AnswerTooLargeError) {
                throw new Error('Failed to fetch ntfy messages: the answer is larger than 64 MB. Use a shorter since.');
            }
            logger.error(`The connection broke while reading ntfy's answer: ${describeError(error)}`);
            throw new Error('Failed to fetch ntfy messages: the connection broke before the whole answer arrived. Try again.');
        });
        // Process the response as line-delimited JSON
        const lines = rawResponse
            .split('\n')
            .filter((line) => line.trim().length > 0)
            .map(parseLine);
        // Another server's answer, e.g. a login page, is not an empty topic (#69). ntfy
        // names the format even when there is nothing to send.
        const hasNtfyFormat = response.headers.get('content-type')?.includes('ndjson') ?? false;
        const isFromNtfy = lines.length > 0
            ? lines.some((line) => ntfyEventSchema.safeParse(line).success) ||
                // The start of the only message, cut off on the way.
                (hasNtfyFormat && isCutOff(rawResponse, lines) && rawResponse.startsWith('{"id":"'))
            : hasNtfyFormat;
        if (!isFromNtfy) {
            throw new Error('Failed to fetch ntfy messages: not an answer from ntfy.' + (describeRedirect(response) || NOT_NTFY_HINT));
        }
        // ntfy filters a list after cutting it, so an empty answer can be incomplete too.
        const messages = lines.map((line) => messageDataSchema.safeParse(line).data);
        const incomplete = describeMissing(response, rawResponse, lines, messages);
        if (lines.length === 0 && !incomplete)
            return null;
        // Organize messages by topic
        const messageRecords = {};
        messages.filter((message) => message !== undefined).forEach((data) => {
            const topic = data.topic;
            if (!messageRecords[topic])
                messageRecords[topic] = [];
            messageRecords[topic].push(data);
        });
        return { topics: messageRecords, ...(incomplete && { incomplete }) };
    }
    catch (error) {
        logger.error('Failed to fetch messages from ntfy server.');
        throw isTimeout(error) ? new Error(TIMED_OUT) : error;
    }
}
