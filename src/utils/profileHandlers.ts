import type { FetchToolInput } from "../schemas/fetchTool.schema.js";
import type { NotifyToolInput } from "../schemas/notifyTool.schema.js";
import { Logger, withLogFormat } from "./logger.js";
import { renameSettings, type Profile, type Profiles } from "./profiles.js";
import { createToolHandlers } from "./toolHandlers.js";

const logger = Logger.getInstance();

type Handlers = ReturnType<typeof createToolHandlers>;
type Destination = { profile?: string; topic?: string; accessToken?: string };

const SENDING = {
    failed: "Failed to send ntfy notification",
    nothingDone: "Nothing was sent.",
    notAnother: "Don't send it through another profile unless the user asks.",
};
const FETCHING = {
    failed: "Failed to fetch ntfy messages",
    nothingDone: "Nothing was fetched.",
    notAnother: "Don't use another profile instead unless the user asks.",
};

function failure(error: string, profile?: string) {
    return {
        content: [{ type: "text" as const, text: error }],
        structuredContent: { success: false, ...(profile && { profile }), error },
        isError: true,
    };
}

/**
 * The tools when profiles are configured (#43). Every profile has handlers of its own
 * that know only its server, topics, token and email address, so nothing can reach
 * another profile's server. What is left to do here is to pick them, and to refuse a
 * call that doesn't fit.
 */
export function createProfileHandlers({ profiles, blank }: Profiles) {
    // One that has vanished counts: the caller may still mean it.
    const areSeveral = profiles.length + blank.length > 1;
    const all = profiles.map((profile) => ({
        profile,
        handlers: createToolHandlers({
            profile: profile.name,
            getDefaultTopic: () => profile.topic,
            getDefaultUrl: () => profile.url,
            getDefaultToken: () => profile.token,
            getDefaultEmail: () => profile.email,
            emailByDefault: profile.emailByDefault,
            autoAttach: profile.autoAttach,
            allowedTopics: profile.allowedTopics,
        }),
    }));

    /** Why `topic` can't be used with `profile`, if so. */
    function refuseTopic({ name, allowedTopics }: Profile, topic?: string): string | undefined {
        if (!topic || allowedTopics.includes(topic)) {
            return undefined;
        }

        const ownTopics =
            allowedTopics.length > 0
                ? `the profile ${name} has the topics ${allowedTopics.join(", ")}.`
                : `the profile ${name} has one fixed topic, so leave topic out.`;
        // Only from the lists the agent can see: a profile's only topic is not to be confirmed.
        const others = profiles.filter((other) => other.allowedTopics.includes(topic)).map((other) => other.name);
        return `Invalid topic: ${ownTopics}${others.length > 0 ? ` This topic belongs to the profile ${others.join(" and ")}.` : ""}`;
    }

    async function call<Result extends { isError?: boolean; structuredContent: { error?: string } }>(
        { profile: name, topic, accessToken }: Destination,
        words: typeof SENDING,
        run: (handlers: Handlers) => Promise<Result>
    ) {
        const chosen = name?.trim() ? all.find(({ profile }) => profile.name === name) : all[0];
        const advice = areSeveral ? ` ${words.notAnother}` : "";
        const refuse = (reason: string, profile?: string, hint = advice) => {
            logger.error(`${words.failed}: ${reason}`);
            return failure(`${reason} ${words.nothingDone}${hint}`, profile);
        };
        if (!chosen) {
            return refuse(`Invalid profile: use one of ${profiles.map((profile) => profile.name).join(", ")}.`);
        }
        if (accessToken?.trim() && !name?.trim() && areSeveral) {
            // No advice against another profile, because one has to be named.
            return refuse("Invalid access token: with several profiles, name the one it is for in profile.", undefined, "");
        }

        const { profile, handlers } = chosen;
        const wrongTopic = refuseTopic(profile, topic?.trim());
        if (wrongTopic) {
            return refuse(wrongTopic, profile.name);
        }

        const rename = (text: string) =>
            renameSettings(text, profile.prefix)
                // With profiles, there is no url parameter to speak of.
                .replace(", or url if you passed one", "")
                // Without the profile, ntfy_me_fetch would look in the default one.
                .replace("Check with ntfy_me_fetch before", "Check with ntfy_me_fetch and the same profile and topic before");
        const result = await withLogFormat((line) => `[${profile.name}] ${rename(line)}`, () => run(handlers));
        if (!result.isError) {
            return result;
        }

        const error = rename(result.structuredContent.error ?? words.failed);
        return failure(`Profile ${profile.name}: ${error}${/[.!?]$/.test(error) ? "" : "."}${advice}`, profile.name);
    }

    return {
        handleNotifyTool: ({ profile, ...input }: NotifyToolInput & { profile?: string }) =>
            call({ ...input, profile }, SENDING, (handlers) => handlers.handleNotifyTool(input)),
        handleFetchTool: ({ profile, ...input }: FetchToolInput & { profile?: string }) =>
            call({ ...input, profile }, FETCHING, (handlers) => handlers.handleFetchTool(input)),
    };
}
