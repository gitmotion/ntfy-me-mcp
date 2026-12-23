import { z } from "zod";
import type { Profile, Profiles } from "../utils/profiles.js";
import { createAllowedTopicSchema } from "./ntfyTopic.schema.js";

/**
 * Lists the profiles for the agent, the default first (#43). `details` adds what only
 * one tool needs to say about a profile.
 */
export function describeProfiles({ profiles }: Profiles, details: (profile: Profile) => string = () => ""): string {
    return profiles
        .map((profile, index) => {
            const { description = "" } = profile;
            const text = [
                index === 0 ? "used if you leave this out." : "",
                /[^.!?]$/.test(description) ? `${description}.` : description,
                details(profile),
            ]
                .filter(Boolean)
                .join(" ");
            return text ? `${profile.name}: ${text}` : `${profile.name}.`;
        })
        .join(" ");
}

/**
 * The parameters that choose where a call goes when profiles are configured (#43).
 * There is no `url`, and a topic is only offered when a profile has a list of them.
 *
 * A profile's only topic is never named: on a public server, whoever knows it can read it.
 *
 * Note: the static type always has `topic`. The input type is the same without it.
 */
export function createProfileParameters(setup: Profiles, use: "send" | "fetch") {
    const names = setup.profiles.map(({ name }) => name);
    const topics = [...new Set(setup.profiles.flatMap(({ allowedTopics }) => allowedTopics))];
    const [purpose, doing] = use === "send" ? ["Where to send it", "sending"] : ["Where to look for messages", "fetching"];
    const list = describeProfiles(setup, ({ allowedTopics }) =>
        allowedTopics.length > 0
            ? `Topics: ${allowedTopics.join(", ")}.`
            : `One fixed topic: if the user names a topic here, ask before ${doing}.`
    );

    return {
        // Exactly as listed: a client's rule about one profile must not be passed with
        // spaces or capitals. Only a blank one counts as left out, as everywhere.
        profile: z
            .preprocess(
                (value) => (typeof value === "string" && !value.trim() ? undefined : value),
                z.enum(names, { error: `Unknown profile. Use one of: ${names.join(", ")}.` }).optional()
            )
            .describe(`${purpose}. ${list}`),
        ...((topics.length > 0
            ? {
                  topic: createAllowedTopicSchema(
                      topics as [string, ...string[]],
                      `One of the topics listed for the profile you use; if you leave this out, the first one. If the user names a topic that isn't listed there, ask before ${doing}`,
                      `Unknown topic. There is: ${topics.join(", ")}, only for profiles whose description lists topics.`
                  ),
              }
            : {}) as { topic: ReturnType<typeof createAllowedTopicSchema> }),
        accessToken: z
            .string()
            .optional()
            .describe("Optional access token to use instead of this profile's token. Only together with profile"),
    };
}

/** What a client adds to every tool on its own. It means nothing here. */
const CLIENT_PARAMETERS = [
    "wait_for_previous", // Gemini CLI, google-gemini/gemini-cli#27403
];

/**
 * With profiles, a parameter the tool doesn't have is refused instead of dropped, so a
 * misspelled `profile` can't send a message to the default one. The error doesn't repeat it.
 */
export function refuseOtherParameters<Shape extends z.core.$ZodLooseShape>(shape: Shape) {
    const accepted = Object.keys(shape);
    const known = new Set([...accepted, ...CLIENT_PARAMETERS]);
    return (
        z
            .looseObject(shape)
            .superRefine((input, context) => {
                if (Object.keys(input).some((name) => !known.has(name))) {
                    context.addIssue({ code: "custom", message: `Unknown parameter. This tool accepts only: ${accepted.join(", ")}.` });
                }
            })
            // What the agent sees must not say that anything goes.
            .meta({ additionalProperties: false })
    );
}
