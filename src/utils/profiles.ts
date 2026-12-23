import { parseBooleanEnv, parseTopicAllowlist } from "./env.js";
import {
    hasUnresolvedPlaceholder,
    isUnresolvedInputReference,
    parseEmailRecipient,
    validateStartupConfig,
} from "./validation.js";

export type Env = Record<string, string | undefined>;

/** What can be set for a destination: NTFY_URL, NTFY_TOPIC and so on. */
export const DESTINATION_SETTINGS = ["URL", "TOPIC", "TOPICS_ALLOWLIST", "TOKEN", "EMAIL", "EMAIL_DEFAULT", "AUTO_ATTACH"] as const;
type ReadSetting = (name: (typeof DESTINATION_SETTINGS)[number]) => string | undefined;

/** One ntfy server, with the topics, token and email address that belong to it. */
export interface Destination {
    url: string;
    topic: string;
    /** Blank when there is none. */
    token: string;
    /** `topic` plus the allowlist, or empty without an allowlist (#34). */
    allowedTopics: string[];
    /** The only address notifications can be emailed to (#25). Never logged. */
    email?: string;
    emailByDefault: boolean;
    autoAttach: boolean;
}

const SETTING_NAMES = new RegExp(`\\bNTFY_(?=(?:${DESTINATION_SETTINGS.join("|")})\\b)`, "g");

/** Names the settings in `text` as they are called with `prefix`: NTFY_TOKEN → NTFY_PROFILE_WORK_TOKEN. */
export function renameSettings(text: string, prefix: string): string {
    return text.replace(SETTING_NAMES, prefix);
}

/**
 * Reads and checks the settings of one destination, those whose names start with `prefix`.
 *
 * @param defaultUrl The server to use when none is set. Without it, one must be set.
 * @throws Error with the text to log before exiting. It names the setting, never its value.
 */
export function readDestination(env: Env, prefix: string, defaultUrl?: string): Destination {
    try {
        return checkDestination((name) => env[prefix + name], defaultUrl);
    } catch (error) {
        throw new Error(renameSettings(error instanceof Error ? error.message : String(error), prefix));
    }
}

/** Its errors use the names without a profile; readDestination puts the prefix in. */
function checkDestination(read: ReadSetting, defaultUrl?: string): Destination {
    // With a default, a url of only spaces is refused below rather than taken as unset.
    const url = defaultUrl === undefined ? read("URL")?.trim() : read("URL") || defaultUrl;
    if (!url) {
        throw new Error("NTFY_URL environment variable is required. Set it to the address of the ntfy server. Exiting.");
    }

    // Before anything logs the url (#30): one with embedded credentials must never
    // reach stderr, which clients keep in log files.
    const { topic } = validateStartupConfig(read("TOPIC"), url);

    const token = read("TOKEN")?.trim() ?? "";
    checkToken(token);

    const allowlist = exitingWith(() => parseTopicAllowlist(read("TOPICS_ALLOWLIST")));

    // Checked here because ntfy drops the whole notification when it rejects the address.
    const email = exitingWith(() => parseEmailRecipient(read("EMAIL")));
    const emailByDefault = parseBooleanEnv(read("EMAIL_DEFAULT"));
    if (emailByDefault && !email) {
        throw new Error("NTFY_EMAIL_DEFAULT=true needs NTFY_EMAIL, the address to email. Exiting.");
    }
    if (email === "yes" && !token) {
        throw new Error("NTFY_EMAIL=yes needs NTFY_TOKEN: it means the address of the ntfy account the token belongs to. Exiting.");
    }

    return {
        url,
        topic,
        token,
        allowedTopics: allowlist.length > 0 ? [...new Set([topic, ...allowlist])] : [],
        email,
        emailByDefault,
        autoAttach: parseBooleanEnv(read("AUTO_ATTACH"), true),
    };
}

/** stdin and stdout are the MCP channel, so the server can't ask for a token the client failed to fill in. */
function checkToken(token: string): void {
    if (isUnresolvedInputReference(token)) {
        throw new Error(
            "NTFY_TOKEN is an unresolved ${input:…} reference: the server received the placeholder itself (from your MCP client config or ./.env) instead of your token. Set NTFY_TOKEN to the token itself (or to a reference your client resolves, such as an environment variable), or remove it for public topics. Exiting."
        );
    }

    // Any other ${…} (#46), e.g. ${env:NTFY_TOKEN}. Sent as a bearer token, it makes ntfy servers
    // with auth enabled (ntfy.sh among them) answer 401 to every request, even on public topics.
    if (hasUnresolvedPlaceholder(token)) {
        throw new Error(
            "NTFY_TOKEN contains an unresolved ${…} placeholder: your MCP client (or ./.env) passed the placeholder text instead of substituting it, and ntfy servers with auth enabled (such as ntfy.sh) reject it on every request. Set NTFY_TOKEN to the token itself (or to a reference your client resolves), or remove it for public topics. Exiting."
        );
    }
}

/** These helpers' errors don't say that the server stops because of them. */
function exitingWith<T>(parse: () => T): T {
    try {
        return parse();
    } catch (error) {
        throw new Error(`${error instanceof Error ? error.message : String(error)} Exiting.`);
    }
}
