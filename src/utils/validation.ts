import {
    NTFY_TOPIC_MAX_LENGTH,
    NTFY_TOPIC_PATTERN,
} from "../schemas/ntfyTopic.schema.js";

/**
 * Validates that a URL string is a proper HTTP or HTTPS URL.
 * Prevents prompt injection via malicious URL parameters.
 *
 * @param url The URL string to validate
 * @param fieldName The name of the field being validated (for error messages)
 * @throws Error if the URL is not valid or uses an unsupported scheme
 */
export function validateNtfyUrl(url: string, fieldName = "ntfyUrl"): void {
    let parsed: URL;
    try {
        parsed = new URL(url);
    } catch {
        throw new Error(
            `Invalid ${fieldName}: not a valid URL. Only http:// and https:// URLs are supported.`
        );
    }

    if (parsed.username || parsed.password) {
        throw new Error(
            `Invalid ${fieldName}: credentials in the URL are not supported. Use NTFY_TOKEN or the accessToken parameter instead.`
        );
    }

    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        throw new Error(
            `Invalid ${fieldName}: unsupported scheme. Only http:// and https:// URLs are supported.`
        );
    }

    // The topic is appended to this URL, and ntfy also reads its parameters from
    // the query: "?email=…" would email anyone, and would hide the topic (#25).
    // Checked on the raw text, because URL drops an empty "?" or "#".
    if (/[?#]/.test(url)) {
        throw new Error(`Invalid ${fieldName}: a query (?) or fragment (#) is not supported.`);
    }
}

/**
 * ntfy's default message-size-limit, in bytes. A longer message normally arrives
 * whole, as a text file; with an attachment ntfy cuts it off here instead (#27).
 */
export const NTFY_MESSAGE_SIZE_LIMIT = 4096;

/**
 * Checks a per-call url and reduces it to the server it names (#25). An agent may
 * choose which server a request goes to, and nothing else about the request: ntfy
 * has endpoints under other paths that publish to any topic or email anyone.
 *
 * @param url The per-call url argument
 * @returns The server's origin, e.g. "https://ntfy.example.com"
 * @throws Error with an "Invalid url:" message if it's more than a server's address
 */
export function parseServerUrl(url: string): string {
    validateNtfyUrl(url, "url");

    const { origin, pathname } = new URL(url);
    if (pathname !== "/") {
        throw new Error(
            "Invalid url: a path is not supported. Give only the server's address, such as https://ntfy.example.com, or leave url out to use NTFY_URL."
        );
    }

    return origin;
}

/**
 * Added to the error when a redirect isn't followed. A server the agent chose could
 * redirect to any address, NTFY_URL's own endpoints included (#25).
 */
export const REDIRECT_NOT_FOLLOWED_HINT =
    ". The server redirects, which isn't followed for a per-call url. Use the server's final address.";

const REDIRECT_FOLLOWED_HINT =
    " The server redirected the request: set NTFY_URL to its final address, for example https:// instead of http://. If it redirects to a login page, ntfy must be reachable without that login.";

/**
 * What to add to an error when fetch followed a redirect to get there (#69). Nothing
 * for a status the redirect can't have caused: a bad argument, or a size, rate or
 * server problem.
 */
export function describeRedirect({ redirected, status }: { redirected: boolean; status: number }): string {
    return redirected && status !== 400 && status !== 413 && status !== 429 && status < 500 ? REDIRECT_FOLLOWED_HINT : "";
}

/**
 * The advice for a 401 or 403. fetch drops the token when a redirect leaves the
 * server, so then asking for a token would mislead (#69). A chain that leaves and
 * comes back drops it too, but the response only shows where it ended.
 *
 * @param requestedUrl Where the request was sent, before any redirect
 * @param token The token it was sent with, if any
 * @param tokenAdvice What to say when the topic really needs a (different) token
 */
export function describeRefusal(
    response: Pick<Response, "redirected" | "status" | "url">,
    requestedUrl: string,
    token: string | undefined,
    tokenAdvice: string
): string {
    if (!response.redirected || isSameOrigin(response.url, requestedUrl)) {
        return tokenAdvice;
    }

    return (token ? "An access token isn't passed on to another address." : tokenAdvice) + REDIRECT_FOLLOWED_HINT;
}

/** Added to an error when the answer didn't come from ntfy (#69). */
export const NOT_NTFY_HINT =
    " Check that the server address (NTFY_URL, or url if you passed one) is an ntfy server.";

/** ntfy shows at most this many action buttons per notification (#29). */
export const NTFY_MAX_ACTIONS = 3;

/**
 * The rule for links the receiving device opens or loads: http(s) only, no
 * embedded credentials. The messages are fixed, so nothing the agent sent is
 * echoed back.
 *
 * @returns The normalized URL. ntfy drops a notification whose attachment or
 * icon doesn't start with a lowercase "http://" or "https://", which the URL
 * parser is more lenient about.
 */
function validateHttpLink(url: string, field: "action" | "attach" | "icon"): string {
    let parsed: URL;
    try {
        parsed = new URL(url);
    } catch {
        throw new Error(
            `Invalid ${field} url: not a valid URL. Only http:// and https:// links are supported.`
        );
    }

    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        throw new Error(`Invalid ${field} url: only http:// and https:// links are supported.`);
    }

    if (parsed.username || parsed.password) {
        throw new Error(`Invalid ${field} url: links with embedded credentials are not supported.`);
    }

    return parsed.href;
}

/**
 * Validates a view action's link (#29).
 *
 * @param url The link the action button opens
 * @throws Error with an "Invalid action url:" message if the link isn't allowed
 */
export function validateActionUrl(url: string): void {
    validateHttpLink(url, "action");
}

/**
 * Validates the attachment link, X-Attach (#27).
 *
 * @param url The link to the file or image
 * @returns The normalized link to send
 * @throws Error with an "Invalid attach url:" message if the link isn't allowed
 */
export function validateAttachUrl(url: string): string {
    return validateHttpLink(url, "attach");
}

/**
 * Validates the notification icon link, X-Icon (#27).
 *
 * @param url The link to the icon
 * @returns The normalized link to send
 * @throws Error with an "Invalid icon url:" message if the link isn't allowed
 */
export function validateIconUrl(url: string): string {
    return validateHttpLink(url, "icon");
}

/** Schemes a notification's click link may use (#26), as ntfy's click action supports. */
const CLICK_URL_SCHEMES = new Set(["http:", "https:", "mailto:", "geo:", "ntfy:"]);

/**
 * Validates a notification's click link (X-Click): http(s), mailto:, geo: or
 * ntfy:// only, and no embedded credentials (#26). The messages are fixed, so
 * nothing the agent sent is echoed back.
 *
 * @param url The link opened when the notification is tapped
 * @throws Error with an "Invalid click url:" message if the link isn't allowed
 */
export function validateClickUrl(url: string): void {
    let parsed: URL;
    try {
        parsed = new URL(url);
    } catch {
        throw new Error(
            "Invalid click url: not a valid URL. Only http://, https://, mailto:, geo: and ntfy:// links are supported."
        );
    }

    if (!CLICK_URL_SCHEMES.has(parsed.protocol)) {
        throw new Error(
            "Invalid click url: only http://, https://, mailto:, geo: and ntfy:// links are supported."
        );
    }

    if (parsed.username || parsed.password) {
        throw new Error("Invalid click url: links with embedded credentials are not supported.");
    }
}

/**
 * Enforces the view-action rules at request-building time, the same rules the
 * tool schema applies, so callers that bypass the schema can't send more.
 *
 * @param actions The agent-supplied view actions
 * @throws Error with an "Invalid actions:" or "Invalid action url:" message
 */
export function validateViewActions(actions: readonly { url: string }[]): void {
    if (actions.length > NTFY_MAX_ACTIONS) {
        throw new Error(
            `Invalid actions: at most ${NTFY_MAX_ACTIONS} view actions are allowed per notification.`
        );
    }

    for (const action of actions) {
        validateActionUrl(action.url);
    }
}

/**
 * Checks whether two URLs share an origin (scheme, host and port).
 * Used to decide whether the configured NTFY_TOKEN may be sent to a URL.
 *
 * @param url The URL a request is about to be sent to
 * @param otherUrl The URL to compare against (e.g. NTFY_URL)
 * @returns True when both parse and their origins match; false otherwise
 */
export function isSameOrigin(url: string, otherUrl: string): boolean {
    try {
        const origin = new URL(url).origin;
        // Opaque origins (file:, data:, mailto:, …) all serialize to "null".
        return origin !== "null" && origin === new URL(otherUrl).origin;
    } catch {
        return false;
    }
}

/**
 * The server that answered, if a redirect led to another one. Only its scheme and host:
 * it chose the rest of its address itself.
 */
export function getOtherServer(response: Pick<Response, "redirected" | "url">, requestedUrl: string): string | undefined {
    return response.redirected && !isSameOrigin(response.url, requestedUrl) ? URL.parse(response.url)?.origin : undefined;
}

/**
 * Detects unresolved client-side input placeholders such as ${input:ntfy_token}.
 * The server cannot inspect editor config directly, but it can identify placeholder
 * values that were passed through unchanged.
 *
 * @param value The configured token value
 * @returns True when the value is an unresolved input placeholder
 */
export function isUnresolvedInputReference(value?: string | null): boolean {
    if (!value) {
        return false;
    }

    return /^\$\{input:[^}]+\}$/.test(value.trim());
}

/**
 * Detects an unresolved `${…}` placeholder anywhere in a value (#46), such as
 * `${env:NTFY_TOKEN}` or `${NTFY_TOKEN}`: the MCP client passed the placeholder
 * text instead of substituting it. A real ntfy token never contains "${".
 *
 * @param value The value to check (e.g. NTFY_TOKEN)
 * @returns True when the value contains "${"
 */
export function hasUnresolvedPlaceholder(value?: string | null): boolean {
    return Boolean(value?.includes("${"));
}

/**
 * Validates that an ntfy topic uses only a conservative set of URL-safe characters.
 *
 * @param topic The topic value to validate
 * @param fieldName The field name to use in error messages
 * @returns The trimmed topic value
 */
export function validateNtfyTopic(
    topic: string,
    fieldName = "ntfyTopic"
): string {
    const trimmedTopic = topic.trim();

    if (!trimmedTopic) {
        throw new Error(`Invalid ${fieldName}: topic cannot be empty.`);
    }

    if (trimmedTopic.length > NTFY_TOPIC_MAX_LENGTH) {
        throw new Error(
            `Invalid ${fieldName}: topic must be ${NTFY_TOPIC_MAX_LENGTH} characters or fewer.`
        );
    }

    if (!NTFY_TOPIC_PATTERN.test(trimmedTopic)) {
        throw new Error(
            `Invalid ${fieldName}: topic may only contain letters, numbers, underscores, and hyphens.`
        );
    }

    return trimmedTopic;
}

// Node error codes are constant identifiers (ECONNREFUSED, UND_ERR_CONNECT_TIMEOUT,
// CERT_HAS_EXPIRED, …), so a code matching this shape is safe to show the model.
const ERROR_CODE_PATTERN = /^[A-Z][A-Z0-9_]{1,63}$/;

// Codes that mean no connection was established, so the request can't have
// reached ntfy. Anything else (e.g. a reset after sending) may have published.
const CONNECT_PHASE_CODES = new Set([
    "ECONNREFUSED",
    "ENOTFOUND",
    "EAI_AGAIN",
    "EHOSTUNREACH",
    "ENETUNREACH",
    "UND_ERR_CONNECT_TIMEOUT",
    // Without a system call, only for a server that closes during the TLS handshake (#103).
    "ECONNRESET",
]);
const TLS_ERROR_CODE_PATTERN = /CERT|SELF_SIGNED|UNABLE_TO_|^ERR_TLS_|^ERR_SSL_/;

/**
 * Whether a network failure came before there was a connection. The system call says
 * more than the code: ETIMEDOUT, for example, can also end a connection that was made.
 * undici's and OpenSSL's errors have only a code.
 */
function isConnectPhaseError(cause: { syscall?: unknown }, code: string): boolean {
    // One failed attempt to connect for each of the server's addresses (#103).
    if (cause instanceof AggregateError) {
        return true;
    }

    return cause.syscall === undefined
        ? CONNECT_PHASE_CODES.has(code) || TLS_ERROR_CODE_PATTERN.test(code)
        : cause.syscall === "connect" || cause.syscall === "getaddrinfo";
}

/**
 * Reads a native `fetch` network failure (`TypeError: fetch failed` with a
 * `cause.code`), if the code looks like a plain Node error identifier.
 *
 * @returns The code, and whether there was a connection when it failed
 */
function getNetworkFailure(error: unknown): { code: string; wasConnected: boolean } | undefined {
    if (!(error instanceof TypeError) || error.message !== "fetch failed") {
        return undefined;
    }

    const cause: unknown = error.cause;
    if (typeof cause !== "object" || cause === null) {
        return undefined;
    }

    const { code } = cause as { code?: unknown };
    return typeof code === "string" && ERROR_CODE_PATTERN.test(code)
        ? { code, wasConnected: !isConnectPhaseError(cause, code) }
        : undefined;
}

/**
 * The error code if the connection broke before an answer arrived. ntfy may have got
 * the request by then (#103).
 */
export function getBrokenConnectionCode(error: unknown): string | undefined {
    const failure = getNetworkFailure(error);
    return failure?.wasConnected ? failure.code : undefined;
}

// undici's names for an answer it can't make sense of. The first one often has no code.
const UNREADABLE_ANSWER_ERRORS = new Set([
    "HTTPParserError",
    "HeadersOverflowError",
    "ResponseContentLengthMismatchError",
]);

/** Whether something answered, but not with valid HTTP. A proxy can spoil ntfy's answer (#103). */
export function isUnreadableAnswer(error: unknown): boolean {
    return (
        error instanceof TypeError &&
        error.message === "fetch failed" &&
        error.cause instanceof Error &&
        UNREADABLE_ANSWER_ERRORS.has(error.cause.name)
    );
}

/** Native `fetch` gives up after 20 redirects, without an error code. */
function isRedirectLoop(error: unknown): boolean {
    return (
        error instanceof TypeError &&
        error.message === "fetch failed" &&
        error.cause instanceof Error &&
        error.cause.message === "redirect count exceeded"
    );
}

/**
 * Sanitizes an error message to prevent prompt injection via reflected input.
 * Truncates the message and removes any potential instruction overrides.
 *
 * @param error The caught error
 * @param fallbackMessage A safe fallback message if sanitization is needed
 * @returns A sanitized error message string
 */
export function sanitizeErrorMessage(
    error: unknown,
    fallbackMessage: string
): string {
    const networkFailure = getNetworkFailure(error);
    if (networkFailure) {
        return networkFailure.wasConnected
            ? `${fallbackMessage}: the request to the ntfy server failed (${networkFailure.code})`
            : `${fallbackMessage}: could not connect to the ntfy server (${networkFailure.code})`;
    }

    if (isRedirectLoop(error)) {
        return `${fallbackMessage}: the server keeps redirecting.${REDIRECT_FOLLOWED_HINT}`;
    }

    if (error instanceof Error) {
        // Only allow explicit safe error messages through directly.
        if (
            error.message.startsWith("Invalid url:") ||
            error.message.startsWith("Invalid ntfyUrl:") ||
            error.message.startsWith("Invalid ntfy URL:") ||
            error.message.startsWith("Invalid NTFY_URL:") ||
            error.message.startsWith("Invalid topic:") ||
            error.message.startsWith("Invalid ntfyTopic:") ||
            error.message.startsWith("Invalid NTFY_TOPIC:") ||
            error.message.startsWith("Invalid access token:") ||
            error.message.startsWith("Invalid action url:") ||
            error.message.startsWith("Invalid actions:") ||
            error.message.startsWith("Invalid click url:") ||
            error.message.startsWith("Invalid attach url:") ||
            error.message.startsWith("Invalid attachment:") ||
            error.message.startsWith("Invalid icon url:") ||
            error.message.startsWith("Invalid email configuration:") ||
            error.message.startsWith("Authentication failed when sending notification.") ||
            error.message.startsWith("Authentication failed when fetching messages.") ||
            error.message.startsWith("Failed to send ntfy notification. Status code:") ||
            error.message.startsWith("Failed to send ntfy notification: not confirmed.") ||
            error.message.startsWith("Failed to fetch ntfy messages. Status code:") ||
            error.message.startsWith("Failed to fetch ntfy messages: not an answer from ntfy.") ||
            error.message.startsWith("Failed to fetch ntfy messages: the connection broke") ||
            error.message.startsWith("Failed to fetch ntfy messages: no complete answer within") ||
            error.message.startsWith("Failed to fetch ntfy messages: the answer is larger than")
        ) {
            return error.message;
        }

        return fallbackMessage;
    }

    return fallbackMessage;
}

// One bare address. ntfy answers 400 to "Name <address>" and to a list, and drops
// the notification. It accepts "mailto:a@b.c", a@b.c in brackets or in quotes
// (which `docker --env-file` keeps) and "a@b.c.", but mail servers refuse those,
// and then nobody is told.
const EMAIL_LOCAL_PART = String.raw`[^\s\p{C}.,;:<>()\[\]\\@"“”${"`"}]+`;
// Letters, digits and hyphens, plus the dots inside Catalan and Japanese names, and "_".
const EMAIL_DOMAIN_PART = String.raw`[\p{L}\p{M}\p{N}_·・-]+`;
const EMAIL_ADDRESS_PATTERN = new RegExp(
    `^(?!')${EMAIL_LOCAL_PART}(?:\\.${EMAIL_LOCAL_PART})*@${EMAIL_DOMAIN_PART}(?:\\.${EMAIL_DOMAIN_PART})*$`,
    "u"
);

/** Values ntfy reads as "the account's own verified address". */
const ACCOUNT_EMAIL_VALUES = new Set(["yes", "true", "1"]);

/**
 * Validates NTFY_EMAIL (#25): one bare email address, or yes/true/1 for the ntfy
 * account's verified address. The message is fixed, so the address is never
 * echoed into logs.
 *
 * @param value The raw NTFY_EMAIL value
 * @returns The recipient to send as X-Email, or undefined when unset or blank
 * @throws Error starting with "Invalid NTFY_EMAIL:" when ntfy would reject it
 */
export function parseEmailRecipient(value?: string): string | undefined {
    const recipient = value?.trim();
    if (!recipient) {
        return undefined;
    }

    if (ACCOUNT_EMAIL_VALUES.has(recipient.toLowerCase())) {
        return "yes";
    }

    if (hasUnresolvedPlaceholder(recipient) || !EMAIL_ADDRESS_PATTERN.test(recipient)) {
        throw new Error(
            'Invalid NTFY_EMAIL: set one plain email address (user@example.com), or "yes" for your ntfy account\'s verified address.'
        );
    }

    return recipient;
}

const ACCESS_TOKEN_PATTERN = /^[\x21-\x7e]+$/;

/**
 * Checks that an access token can be sent in an Authorization header.
 * Rejecting it here, with a fixed message, keeps the token out of the
 * header-validation errors fetch would otherwise throw (and we'd log).
 *
 * Surrounding whitespace is trimmed first (fetch trims header values anyway).
 *
 * @param token The access token (from accessToken or NTFY_TOKEN)
 * @returns The trimmed token when it's valid
 * @throws Error with an allow-listed message when it isn't
 */
export function validateAccessToken(token: string): string {
    const trimmedToken = token.trim();
    if (!ACCESS_TOKEN_PATTERN.test(trimmedToken)) {
        throw new Error(
            "Invalid access token: it may only contain printable ASCII characters without spaces."
        );
    }

    return trimmedToken;
}

/**
 * Validates the startup environment configuration (NTFY_TOPIC and NTFY_URL).
 * Fails fast with clear error messages before connecting or logging configuration.
 *
 * @param topic The NTFY_TOPIC environment variable
 * @param url The NTFY_URL environment variable (defaults to https://ntfy.sh)
 * @returns The validated topic and url
 * @throws Error if topic is missing/invalid or url is invalid
 */
export function validateStartupConfig(
    topic: string | undefined,
    url: string = "https://ntfy.sh"
): { topic: string; url: string } {
    if (!topic) {
        throw new Error(
            "NTFY_TOPIC environment variable is required. Set it where your other settings are: in your MCP client's config, or in ./.env if you keep all of them there."
        );
    }

    const validatedTopic = validateNtfyTopic(topic, "NTFY_TOPIC");
    validateNtfyUrl(url, "NTFY_URL");

    return { topic: validatedTopic, url };
}

