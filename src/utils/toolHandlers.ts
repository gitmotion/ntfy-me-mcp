import { type FetchToolInput } from "../schemas/fetchTool.schema.js";
import { type NotifyToolInput } from "../schemas/notifyTool.schema.js";
import { NTFY_MESSAGE_ID_PATTERN, publishReceiptSchema } from "../schemas/ntfyAnswer.schema.js";
import {
    toolHandlerConfigSchema,
    type ToolHandlerConfig,
} from "../schemas/toolHandlerConfig.schema.js";
import { describeError, Logger } from "./logger.js";
import { encodeHeaderValue } from "./headers.js";
import { validateAccessToken } from "./validation.js";
import { detectMarkdown, replaceImagesWithLinks } from "./markdown.js";
import { fetchMessages } from "./messages.js";
import { processActions } from "./actions.js";
import { detectImageUrl } from "./attachments.js";
import { ANSWER_TIMEOUT_MS, AnswerTooLargeError, isTimeout, readAnswer } from "./answers.js";
import {
    NTFY_MESSAGE_SIZE_LIMIT,
    NOT_NTFY_HINT,
    REDIRECT_NOT_FOLLOWED_HINT,
    describeRedirect,
    describeRefusal,
    getBrokenConnectionCode,
    getOtherServer,
    isSameOrigin,
    isUnreadableAnswer,
    parseServerUrl,
    sanitizeErrorMessage,
    validateNtfyTopic,
    validateAttachUrl,
    validateClickUrl,
    validateIconUrl,
    validateNtfyUrl,
    validateViewActions,
} from "./validation.js";

const logger = Logger.getInstance();

// Normalizes a URL for the "is this the configured server?" warning check
// (case of scheme/host, default ports, trailing slashes).
function normalizeUrlForComparison(value: string): string {
    try {
        return new URL(value.trim()).href.replace(/\/+$/, "");
    } catch {
        return value.trim().replace(/\/+$/, "");
    }
}

function isRedirect(status: number): boolean {
    return status >= 300 && status < 400;
}

const NOT_CONFIRMED = "Failed to send ntfy notification: not confirmed.";

const CHECK_FIRST = "Check with ntfy_me_fetch before sending it again.";

const MAYBE_DELIVERED = `so it may or may not have been delivered. ${CHECK_FIRST}`;

const PROBABLY_DELIVERED = `The connection broke before ntfy's whole answer arrived, so it was probably delivered. ${CHECK_FIRST}`;

/**
 * Names in CHECK_FIRST what the call named: without the same topic, for example,
 * ntfy_me_fetch looks in the default one and finds nothing (#103).
 */
function sayWhereToCheck(message: string, named: Record<string, string | undefined>): string {
    const names = Object.keys(named).filter((name) => named[name]?.trim());
    return names.length === 0
        ? message
        : message.replace(
              CHECK_FIRST,
              `Check with ntfy_me_fetch and the same ${new Intl.ListFormat("en-GB").format(names)} before sending it again.`
          );
}

/**
 * What a proxy answers when ntfy's answer got lost or never came (#103). Envoy uses 503
 * for that, and 520 and 524 are Cloudflare's. None of them says whether ntfy had the
 * notification. A 500 is ntfy's own, and the README explains it.
 */
const LOST_ANSWER_STATUSES = new Set([502, 503, 504, 520, 524]);

/** What to say if the request went out and no usable answer came back; undefined for any other error. */
function describeLostAnswer(error: unknown): Error | undefined {
    const code = getBrokenConnectionCode(error);
    const reason = isTimeout(error)
        ? "There was no complete answer within 45 seconds"
        : isUnreadableAnswer(error)
          ? "The answer couldn't be read"
          : code && `The connection broke before ntfy answered (${code})`;

    return reason ? new Error(`${NOT_CONFIRMED} ${reason}, ${MAYBE_DELIVERED}`) : undefined;
}

function notFromNtfy(response: Response): Error {
    return new Error(
        `${NOT_CONFIRMED} The answer didn't come from ntfy, so it was probably not published.` +
        (describeRedirect(response) || NOT_NTFY_HINT)
    );
}

/**
 * Reads ntfy's confirmation that it stored the message, and throws if there is none
 * (#69). A 200 alone proves nothing: a login page answers it too, and so does the ntfy
 * web app after a 301, 302 or 303, because fetch then repeats the POST as a GET.
 *
 * @returns The stored message's id, or undefined if it doesn't look like one
 */
async function readReceipt(response: Response): Promise<string | undefined> {
    let body: string;
    try {
        body = await readAnswer(response);
    } catch (error) {
        if (isTimeout(error)) throw error;
        if (error instanceof AnswerTooLargeError) throw notFromNtfy(response);
        logger.error(`The connection broke while reading ntfy's answer: ${describeError(error)}`);
        throw new Error(
            response.redirected
                ? `${NOT_CONFIRMED} The connection broke before the answer arrived, ${MAYBE_DELIVERED}${describeRedirect(response)}`
                : `${NOT_CONFIRMED} ${PROBABLY_DELIVERED}`
        );
    }

    let answer: unknown;
    try {
        answer = JSON.parse(body);
    } catch {
        // The start of a receipt, cut off on the way: ntfy did store the message.
        if (body.startsWith('{"id":"')) {
            throw new Error(`${NOT_CONFIRMED} ${PROBABLY_DELIVERED}`);
        }
        // Otherwise not JSON, so not ntfy; reported below.
    }
    const receipt = publishReceiptSchema.safeParse(answer);
    if (!receipt.success) {
        throw notFromNtfy(response);
    }

    return NTFY_MESSAGE_ID_PATTERN.test(receipt.data.id) ? receipt.data.id : undefined;
}

export function createToolHandlers(config: ToolHandlerConfig = {}) {
    const parsedConfig = toolHandlerConfigSchema.parse(config);
    const getDefaultTopic = parsedConfig.getDefaultTopic ?? (() => undefined);
    const getDefaultUrl = parsedConfig.getDefaultUrl ?? (() => "https://ntfy.sh");
    const getDefaultToken = parsedConfig.getDefaultToken ?? (() => undefined);
    const getDefaultEmail = parsedConfig.getDefaultEmail ?? (() => undefined);
    const emailByDefault = parsedConfig.emailByDefault ?? false;
    const autoAttach = parsedConfig.autoAttach ?? true;
    const allowTopicOverride = parsedConfig.allowTopicOverride ?? false;
    const allowUrlOverride = parsedConfig.allowUrlOverride ?? false;
    const allowedTopics = (parsedConfig.allowedTopics ?? []).map((topic) => topic.trim());
    const { profile } = parsedConfig;

    /** NTFY_URL, or the bare origin of another server if the agent may choose one. */
    function resolveUrl(url?: string): string {
        const defaultUrl = getDefaultUrl();
        if (!url?.trim() || normalizeUrlForComparison(url) === normalizeUrlForComparison(defaultUrl)) {
            return defaultUrl;
        }

        if (allowUrlOverride) {
            const server = parseServerUrl(url.trim());

            // The same server means NTFY_URL as configured, its path included.
            return isSameOrigin(server, defaultUrl) ? defaultUrl : server;
        }

        logger.warn(
            "Ignoring the per-call url: url overrides are disabled. Set NTFY_ALLOW_URL_OVERRIDE=true to allow them."
        );
        return defaultUrl;
    }

    function resolveTopic(topic?: string): string {
        // The allowlist is the more restrictive setting, so it wins over allowTopicOverride.
        // NTFY_TOPIC is always allowed, as in the schema enum.
        if (allowedTopics.length > 0 && topic?.trim()) {
            if (!allowedTopics.includes(topic.trim()) && topic.trim() !== getDefaultTopic()?.trim()) {
                throw new Error("Invalid topic: not in NTFY_TOPICS_ALLOWLIST.");
            }
            return validateNtfyTopic(topic, "topic");
        }

        if (topic && allowTopicOverride && allowedTopics.length === 0) {
            return validateNtfyTopic(topic, "topic");
        }

        const defaultTopic = getDefaultTopic();
        if (topic?.trim() && topic.trim() !== defaultTopic?.trim()) {
            logger.warn(
                "Ignoring the per-call topic: topic overrides are disabled. Set NTFY_ALLOW_TOPIC_OVERRIDE=true to allow them."
            );
        }

        if (defaultTopic) {
            return validateNtfyTopic(defaultTopic, "NTFY_TOPIC");
        }

        throw new Error(
            "NTFY_TOPIC environment variable is required. Set it where your other settings are: in your MCP client's config, or in ./.env if you keep all of them there."
        );
    }

    /**
     * A non-blank accessToken is always used. A blank one ("", "  ") means "not
     * provided" (#38), like the other optional inputs. The configured NTFY_TOKEN
     * is only attached when the request goes to the same origin as NTFY_URL, so
     * a per-call url can't redirect the configured credential to another server.
     */
    function resolveToken(
        url: string,
        accessToken?: string
    ): { token?: string; withheldDefaultToken: boolean } {
        // Never fold NTFY_TOKEN into this value: an explicit token skips the
        // same-origin check below.
        const explicitToken = accessToken?.trim();
        if (explicitToken) {
            return { token: explicitToken, withheldDefaultToken: false };
        }

        const defaultToken = getDefaultToken();
        if (!defaultToken) {
            return { token: undefined, withheldDefaultToken: false };
        }

        if (isSameOrigin(url, getDefaultUrl())) {
            return { token: defaultToken, withheldDefaultToken: false };
        }

        logger.warn(
            "Not sending NTFY_TOKEN: the request URL is not on the NTFY_URL server. Pass accessToken to authenticate with another server."
        );
        return { token: undefined, withheldDefaultToken: true };
    }

    /**
     * The X-Email recipient for this call, or undefined for no email (#25). It is
     * always NTFY_EMAIL, and like NTFY_TOKEN it only goes to NTFY_URL's server: a
     * per-call url must not reveal the operator's address to another server. A
     * call that asks for email and can't have it fails rather than silently
     * dropping it; one that only inherits NTFY_EMAIL_DEFAULT is sent without it.
     *
     * "yes" means the address of whichever account sends the request. So it only
     * works with NTFY_TOKEN: with a per-call accessToken, the agent would pick the
     * account, and with it the recipient.
     */
    function resolveEmail(url: string, token?: string, email?: boolean): string | undefined {
        if (!(email ?? emailByDefault)) {
            return undefined;
        }

        const recipient = getDefaultEmail();
        if (!recipient) {
            throw new Error(
                "Invalid email configuration: email was requested, but NTFY_EMAIL is not configured. Nothing was sent; send again without email."
            );
        }

        let unavailable: string;
        if (!isSameOrigin(url, getDefaultUrl())) {
            unavailable = "email is only available on the NTFY_URL server";
        } else if (recipient === "yes" && (!token || token !== getDefaultToken())) {
            unavailable = "NTFY_EMAIL=yes only works with NTFY_TOKEN, not with a per-call accessToken";
        } else {
            return recipient;
        }

        if (email) {
            throw new Error(
                `Invalid email configuration: ${unavailable}. Nothing was sent; send again without email.`
            );
        }

        logger.warn(`Not emailing this notification: ${unavailable}.`);
        return undefined;
    }

    /**
     * The X-Attach link (#27): `attach` if given, nothing if it's blank, else the
     * first image in the message, unless NTFY_AUTO_ATTACH turned that off (#74). A
     * message too long to be sent with an attachment is sent without the detected
     * image, and refused with an explicit one, so ntfy never drops the end of it.
     */
    function resolveAttachment(message: string, attach?: string): string | undefined {
        const url = attach?.trim();
        if (url === "") {
            return undefined;
        }

        const isTooLong = Buffer.byteLength(message) > NTFY_MESSAGE_SIZE_LIMIT;
        if (url === undefined) {
            return isTooLong || !autoAttach ? undefined : detectImageUrl(message);
        }

        const attachUrl = validateAttachUrl(url);
        if (isTooLong) {
            throw new Error(
                `Invalid attachment: with an attachment, ntfy cuts the message off after ${NTFY_MESSAGE_SIZE_LIMIT} bytes. Nothing was sent; shorten the message, or put the link in it and set attach to "".`
            );
        }
        return attachUrl;
    }

    /**
     * Why a notification that asked for an email may have failed. ntfy refuses all
     * of it when it can't send the email, so say how to get the rest through.
     */
    function describeEmailFailure(status: number): string {
        if (isRedirect(status)) {
            return ". The NTFY_URL server redirects, and NTFY_EMAIL is not passed on to another address. Set NTFY_URL to the final address.";
        }
        if (status === 400) {
            return ". This notification also asked for an email, which the ntfy server may not have enabled or may not allow for NTFY_EMAIL. Send again with email: false to skip the email.";
        }
        if (status === 429) {
            return ". A limit of the ntfy server was reached. If it is the email limit, sending again with email: false will work.";
        }
        return "";
    }

    const WITHHELD_TOKEN_HINT =
        "NTFY_TOKEN is only sent to the NTFY_URL server; pass the 'accessToken' parameter to authenticate with this server.";

    async function handleNotifyTool({
        title,
        message,
        url: customUrl,
        topic: customTopic,
        accessToken,
        priority,
        tags,
        markdown,
        actions,
        click,
        attach,
        filename,
        icon,
        email,
    }: NotifyToolInput) {
        try {
            const url = resolveUrl(customUrl);
            const topic = resolveTopic(customTopic);

            validateNtfyUrl(url, "url");
            const { token, withheldDefaultToken } = resolveToken(url, accessToken);

            const baseUrl = url.endsWith("/") ? url.slice(0, -1) : url;
            const endpoint = `${baseUrl}/${topic}`;
            const headers: Record<string, string> = {
                Title: encodeHeaderValue(title),
            };

            if (token) {
                headers.Authorization = `Bearer ${validateAccessToken(token)}`;
            }

            if (priority) {
                headers.Priority = priority;
            }

            const attachUrl = resolveAttachment(message, attach);
            if (attachUrl) {
                headers["X-Attach"] = encodeHeaderValue(attachUrl);
            }

            // Never without an attachment: ntfy then takes the message itself as
            // the file, and the user sees only "You received a file" (#27).
            const attachmentName = filename?.trim();
            if (attachmentName && attachUrl) {
                headers["X-Filename"] = encodeHeaderValue(attachmentName);
            } else if (attachmentName) {
                logger.warn("Ignoring filename: this notification has no attachment.");
            }

            const iconUrl = icon?.trim();
            if (iconUrl) {
                headers["X-Icon"] = encodeHeaderValue(validateIconUrl(iconUrl));
            }

            if (actions) {
                validateViewActions(actions);
            }
            const viewActions = actions || processActions(message, attachUrl);
            const wantsMarkdown =
                markdown !== undefined ? markdown : detectMarkdown(message);
            // Without automatic images, only as markdown if no app can load one from it (#88).
            const markdownBody =
                wantsMarkdown && !autoAttach ? replaceImagesWithLinks(message) : message;
            const shouldUseMarkdown = wantsMarkdown && markdownBody !== undefined;

            if (shouldUseMarkdown) {
                headers["X-Markdown"] = "true";
            }

            if (tags && tags.length > 0) {
                headers.Tags = encodeHeaderValue(tags.join(","));
            }

            if (viewActions.length > 0) {
                headers["X-Actions"] = encodeHeaderValue(JSON.stringify(viewActions));
            }

            // Blank means not provided; otherwise validated like the schema does (#26).
            const clickUrl = click?.trim();
            if (clickUrl) {
                validateClickUrl(clickUrl);
                headers["X-Click"] = encodeHeaderValue(clickUrl);
            }

            const onDefaultServer = isSameOrigin(url, getDefaultUrl());
            const emailRecipient = resolveEmail(url, token, email);
            if (emailRecipient) {
                headers["X-Email"] = encodeHeaderValue(emailRecipient);
            }

            const cleanEndpoint = endpoint.trim();

            logger.info(
                `Sending notification to ${cleanEndpoint}` +
                `${shouldUseMarkdown ? " with Markdown formatting" : ""}` +
                `${viewActions.length > 0 ? ` and ${viewActions.length} view action(s)` : ""}` +
                `${emailRecipient ? " and forwarding to email" : ""}`
            );

            const response = await fetch(cleanEndpoint, {
                method: "POST",
                body: markdownBody ?? message,
                headers,
                // Only the operator's server may send the request on elsewhere, and
                // never with X-Email: fetch would repeat it, as it only drops
                // Authorization.
                redirect: onDefaultServer && !emailRecipient ? "follow" : "manual",
                signal: AbortSignal.timeout(ANSWER_TIMEOUT_MS),
            });

            if (!response.ok) {
                if (response.status === 401 || response.status === 403) {
                    throw new Error(
                        "Authentication failed when sending notification. " +
                        (withheldDefaultToken
                            ? WITHHELD_TOKEN_HINT
                            : describeRefusal(
                                response,
                                cleanEndpoint,
                                token,
                                "This ntfy topic requires an access token. Please provide a token using the 'accessToken' parameter " +
                                "or set the NTFY_TOKEN environment variable."
                            ))
                    );
                }

                throw new Error(
                    `Failed to send ntfy notification. Status code: ${response.status}` +
                    (emailRecipient ? describeEmailFailure(response.status) : "") +
                    (LOST_ANSWER_STATUSES.has(response.status) ? `. ntfy didn't confirm it, ${MAYBE_DELIVERED}` : "") +
                    (!onDefaultServer && isRedirect(response.status) ? REDIRECT_NOT_FOLLOWED_HINT : "") +
                    (describeRedirect(response) && `.${describeRedirect(response)}`)
                );
            }

            const id = await readReceipt(response);
            // Without profiles, answers stay as they were.
            const answeredBy = (profile && getOtherServer(response, cleanEndpoint)) || cleanEndpoint;

            return {
                content: [
                    {
                        type: "text" as const,
                        text: `Notification sent successfully to ${answeredBy}${profile ? ` (profile: ${profile})` : ""}!${id ? ` Message id: ${id}` : ""}`,
                    },
                ],
                structuredContent: {
                    success: true,
                    ...(profile && { profile }),
                    endpoint: answeredBy,
                    ...(id ? { id } : {}),
                },
            };
        } catch (error: unknown) {
            logger.error(`Failed to send ntfy notification: ${describeError(error)}`);
            const message = sayWhereToCheck(
                sanitizeErrorMessage(describeLostAnswer(error) ?? error, "Failed to send ntfy notification"),
                { profile, topic: customTopic, url: customUrl, accessToken }
            );
            return {
                content: [
                    {
                        type: "text" as const,
                        text: message,
                    },
                ],
                structuredContent: {
                    success: false,
                    error: message,
                },
                isError: true,
            };
        }
    }

    async function handleFetchTool({
        url: customUrl,
        topic: customTopic,
        accessToken,
        since,
        messageId,
        messageText,
        messageTitle,
        priorities,
        tags,
    }: FetchToolInput) {
        try {
            const url = resolveUrl(customUrl);
            const topic = resolveTopic(customTopic);
            const sinceSetting = since === null ? undefined : since || "10m";

            validateNtfyUrl(url, "url");
            const { token, withheldDefaultToken } = resolveToken(url, accessToken);

            let otherServer: string | undefined;
            const fetched = await fetchMessages({
                ...(profile && { onOtherServer: (origin: string) => void (otherServer = origin) }),
                url,
                followRedirects: isSameOrigin(url, getDefaultUrl()),
                topic,
                token,
                since: sinceSetting,
                messageId,
                messageText,
                messageTitle,
                priorities,
                tags,
            }).catch((error: unknown) => {
                if (
                    withheldDefaultToken &&
                    error instanceof Error &&
                    error.message.startsWith("Authentication failed when fetching messages.")
                ) {
                    throw new Error(`Authentication failed when fetching messages. ${WITHHELD_TOKEN_HINT}`);
                }
                throw error;
            });

            const source = profile ? ` (profile: ${profile}${otherServer ? `, from ${otherServer}` : ""})` : "";
            const place = profile && { profile, endpoint: otherServer ?? `${url.replace(/\/$/, "")}/${topic}` };

            if (!fetched) {
                return {
                    content: [
                        {
                            type: "text" as const,
                            text: `No messages found in topic ${topic}${source}`,
                        },
                    ],
                    structuredContent: {
                        success: true,
                        ...place,
                        topic,
                        messages: [],
                    },
                };
            }

            const { topics: messageRecords, incomplete } = fetched;
            const messagesCount = Object.values(messageRecords).reduce(
                (sum, messages) => sum + messages.length,
                0
            );
            const formattedMessages = Object.entries(messageRecords).map(
                ([recordTopic, messages]) => ({
                    type: "text" as const,
                    text: `Topic: ${recordTopic}\nMessages: ${messages.length}\n${JSON.stringify(
                        messages,
                        null,
                        2
                    )}`,
                })
            );

            return {
                content: [
                    {
                        type: "text" as const,
                        text:
                            `${incomplete ? "Incomplete: fetched" : "Successfully fetched"} ${messagesCount} message(s) from ` +
                            `${Object.keys(messageRecords).length} topic(s)${source}${incomplete ? `. ${incomplete}` : ""}`,
                    },
                    ...formattedMessages,
                ],
                structuredContent: {
                    success: true,
                    ...place,
                    messageCount: messagesCount,
                    topics: messageRecords,
                    ...(incomplete && { incomplete }),
                },
            };
        } catch (error: unknown) {
            logger.error(`Failed to fetch ntfy messages: ${describeError(error)}`);
            const message = sanitizeErrorMessage(error, "Failed to fetch ntfy messages");
            return {
                content: [
                    {
                        type: "text" as const,
                        text: message,
                    },
                ],
                structuredContent: {
                    success: false,
                    error: message,
                },
                isError: true,
            };
        }
    }

    return {
        resolveTopic,
        handleNotifyTool,
        handleFetchTool,
    };
}