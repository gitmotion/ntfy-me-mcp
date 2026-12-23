import { parseBooleanEnv, parseTopicAllowlist } from "./env.js";
import {
    hasUnresolvedPlaceholder,
    isUnresolvedInputReference,
    parseEmailRecipient,
    validateStartupConfig,
} from "./validation.js";

export type Env = Record<string, string | undefined>;

/** What can be set for a destination: NTFY_URL, NTFY_TOPIC and so on. Only profiles use the description. */
export const DESTINATION_SETTINGS = ["URL", "TOPIC", "TOPICS_ALLOWLIST", "TOKEN", "EMAIL", "EMAIL_DEFAULT", "AUTO_ATTACH", "DESCRIPTION"] as const;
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
    // Blank means not set. Where there is a default server, spaces were always refused instead.
    const read: ReadSetting = (name) => (defaultUrl === undefined ? env[prefix + name]?.trim() : env[prefix + name]);
    try {
        return checkDestination(read, defaultUrl);
    } catch (error) {
        throw new Error(renameSettings(error instanceof Error ? error.message : String(error), prefix));
    }
}

/** Its errors use the names without a profile; readDestination puts the prefix in. */
function checkDestination(read: ReadSetting, defaultUrl?: string): Destination {
    const url = read("URL") || defaultUrl;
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

/** A destination the agent can choose by name (#43). */
export interface Profile extends Destination {
    name: string;
    /** What its settings start with: NTFY_PROFILE_WORK_, or NTFY_ for main. */
    prefix: string;
    /** Tells the agent when to use it. */
    description?: string;
}

export interface Profiles {
    /** The default first, then by name. */
    profiles: Profile[];
    /** Profiles that don't exist because all their settings are blank. */
    blank: string[];
    /** To log. The server starts all the same. */
    warnings: string[];
}

/** Today's settings, next to other profiles. */
const MAIN = "main";
const DESCRIPTION_MAX_LENGTH = 200;
const PROFILE_SETTING = new RegExp(`^NTFY_PROFILE_([A-Z0-9]+(?:_[A-Z0-9]+)*)_(?:${DESTINATION_SETTINGS.join("|")})$`);
const ENDS_LIKE_A_SETTING = new RegExp(`^NTFY_.+_(?:${DESTINATION_SETTINGS.join("|")})$`);

/** Any NTFY_ name with PROF in it, so that a misspelled one is noticed. ntfy's own server has one too. */
export function isProfileSetting(name: string): boolean {
    return /^NTFY_.*PROF/i.test(name) && name !== "NTFY_PROFILE_LISTEN_HTTP";
}

/**
 * Reads the profiles (#43), or returns undefined when there is no profile setting: then
 * nothing about profiles applies. A blank one counts too, so that a profile that has
 * vanished, for example because a variable isn't set, is noticed.
 *
 * @throws Error with the text to log before exiting. It names the setting, never its value.
 */
export function parseProfiles(env: Env): Profiles | undefined {
    const settings = Object.keys(env).filter(isProfileSetting);
    if (settings.length === 0) {
        return undefined;
    }

    const isSet = (name: string) => Boolean(env[name]?.trim());
    const { used, blank } = findProfiles(settings, isSet);
    const profiles = used.map((name) => readProfile(env, toProfileName(name), `NTFY_PROFILE_${name}_`));
    if (isSet("NTFY_TOPIC")) {
        if (!isSet("NTFY_URL")) {
            throw new Error(
                `NTFY_URL environment variable is required. Next to other profiles, the settings without PROFILE_ in their name are the profile "${MAIN}", and it needs a server too: your own, or https://ntfy.sh for the public one. If you don't want this profile, set NTFY_TOPIC to nothing. Exiting.`
            );
        }
        profiles.push(readProfile(env, MAIN, "NTFY_"));
    }

    const defaultName = readDefaultName(env, profiles, blank);
    return {
        profiles: profiles.sort((a, b) =>
            a.name === defaultName ? -1 : b.name === defaultName ? 1 : a.name < b.name ? -1 : 1
        ),
        blank,
        warnings: describeUnused(env, isSet, blank),
    };
}

/** MY_TEAM, as in the name of a setting, is my-team for the agent. */
function toProfileName(text: string): string {
    return text.trim().toLowerCase().replaceAll("_", "-");
}

/** The profiles that have settings, by their name in them, and those whose settings are all blank. */
function findProfiles(settings: string[], isSet: (name: string) => boolean): { used: string[]; blank: string[] } {
    const misspelled = settings.filter((name) => name !== "NTFY_DEFAULT_PROFILE" && !PROFILE_SETTING.test(name));
    if (misspelled.length > 0) {
        throw new Error(
            `${misspelled.map((name) => `${name} isn't a setting`).join(", ")}. A profile's settings are NTFY_PROFILE_<NAME>_ followed by ${DESTINATION_SETTINGS.join(", ")}. The name has capital letters, digits and single underscores. NTFY_DEFAULT_PROFILE names the default. Exiting.`
        );
    }

    const found = new Map<string, boolean>();
    for (const setting of settings) {
        const name = PROFILE_SETTING.exec(setting)?.[1];
        if (name) {
            found.set(name, found.get(name) || isSet(setting));
        }
    }
    // In a test, agents sent "the default" to a profile of that name, whatever the default was.
    const reserved = [...found.keys()].find((name) => ["MAIN", "DEFAULT"].includes(name));
    if (reserved) {
        throw new Error(
            `NTFY_PROFILE_${reserved}_ can't be used: "${MAIN}" is the profile of the settings without PROFILE_ in their name, and "default" would be mistaken for the one NTFY_DEFAULT_PROFILE names. Choose another name. Exiting.`
        );
    }

    return {
        used: [...found].filter(([, hasSettings]) => hasSettings).map(([name]) => name),
        blank: [...found].filter(([, hasSettings]) => !hasSettings).map(([name]) => toProfileName(name)),
    };
}

function readProfile(env: Env, name: string, prefix: string): Profile {
    // The token's own check, in readDestination, says more.
    const unresolved = DESTINATION_SETTINGS.find((setting) => setting !== "TOKEN" && hasUnresolvedPlaceholder(env[prefix + setting]));
    if (unresolved) {
        throw new Error(
            `${prefix}${unresolved} contains an unresolved \${…} placeholder: your MCP client (or ./.env) passed the placeholder text instead of substituting it. Set the value itself, or a reference your client resolves. Exiting.`
        );
    }

    const description = env[`${prefix}DESCRIPTION`]?.trim() || undefined;
    if (description && (/[\p{Cc}\p{Zl}\p{Zp}]/u.test(description) || [...description].length > DESCRIPTION_MAX_LENGTH)) {
        throw new Error(
            `Invalid ${prefix}DESCRIPTION: one line of at most ${DESCRIPTION_MAX_LENGTH} characters is allowed. Exiting.`
        );
    }

    return { name, prefix, description, ...readDestination(env, prefix) };
}

function readDefaultName(env: Env, profiles: Profile[], blank: string[]): string {
    const names = profiles.map(({ name }) => name).sort();
    const vanished = blank.length > 0 ? ` All settings of ${blank.join(", ")} are blank.` : "";
    if (names.length === 0) {
        throw new Error(
            `No profile has any settings.${vanished} Set at least NTFY_PROFILE_<NAME>_URL and NTFY_PROFILE_<NAME>_TOPIC. Exiting.`
        );
    }

    const wanted = env.NTFY_DEFAULT_PROFILE?.trim();
    if (!wanted && !names.includes(MAIN)) {
        // Even for a single profile: a misspelled NTFY_TOPIC would otherwise change the default.
        throw new Error(
            `NTFY_DEFAULT_PROFILE environment variable is required. Set it to the profile to use when a call names none: ${names.join(", ")}.${vanished} Exiting.`
        );
    }

    const name = wanted ? toProfileName(wanted) : MAIN;
    if (!names.includes(name)) {
        throw new Error(`Invalid NTFY_DEFAULT_PROFILE: there is no such profile. There is: ${names.join(", ")}.${vanished} Exiting.`);
    }
    return name;
}

/** What is set and has no effect. */
function describeUnused(env: Env, isSet: (name: string) => boolean, blank: string[]): string[] {
    const warnings: string[] = [];
    const overrides = ["NTFY_ALLOW_TOPIC_OVERRIDE", "NTFY_ALLOW_URL_OVERRIDE"].filter((name) => parseBooleanEnv(env[name]));
    if (overrides.length > 0) {
        warnings.push(
            `${overrides.join(", ")} has no effect with profiles: the agent can only use the servers and topics you set up. List more topics for a profile in its _TOPICS_ALLOWLIST.`
        );
    }

    const known = DESTINATION_SETTINGS.map((name) => `NTFY_${name}`);
    const withoutTopic = isSet("NTFY_TOPIC") ? [] : known.filter(isSet);
    if (withoutTopic.length > 0) {
        warnings.push(`${withoutTopic.join(", ")} belongs to no profile: without NTFY_TOPIC, there is no profile "${MAIN}".`);
    }

    if (blank.length > 0) {
        warnings.push(`No profile ${blank.join(", ")}: all of its settings are blank.`);
    }

    const unknown = Object.keys(env).filter(
        (name) => ENDS_LIKE_A_SETTING.test(name) && !known.includes(name) && !isProfileSetting(name) && isSet(name)
    );
    if (unknown.length > 0) {
        warnings.push(`Not used: ${unknown.join(", ")}. A setting of a profile starts with NTFY_PROFILE_.`);
    }
    return warnings;
}
