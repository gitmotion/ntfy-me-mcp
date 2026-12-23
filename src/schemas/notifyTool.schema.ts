import { z } from "zod";
import { createOptionalClickUrlSchema } from "./ntfyClick.schema.js";
import { createOptionalDefaultedNtfyPrioritySchema } from "./ntfyPriority.schema.js";
import { createAllowedTopicSchema, createOptionalNtfyTopicSchema } from "./ntfyTopic.schema.js";
import { createOptionalUrlOrBlankSchema, createOptionalUrlSchema } from "./optionalUrl.schema.js";
import type { Profiles } from "../utils/profiles.js";
import { createProfileParameters, refuseOtherParameters } from "./profile.schema.js";
import { NTFY_MAX_ACTIONS, validateAttachUrl, validateIconUrl } from "../utils/validation.js";
import { viewActionSchema } from "./viewAction.schema.js";

const createAttachSchema = (autoAttach: boolean, exceptProfiles: string[] = []) =>
    createOptionalUrlOrBlankSchema(
        validateAttachUrl,
        "Optional link (http:// or https://) to an image or file to attach; the user's device downloads it, so it must be reachable from there. " +
            (autoAttach
                ? `If omitted, the first image in the message is attached${exceptProfiles.length > 0 ? `, but nothing with the profile ${exceptProfiles.join(" or ")}, where images in the message are sent as links` : ""}. Set to "" to attach nothing. `
                : "If omitted, nothing is attached. Images in the message are sent as links. ") +
            "With an attachment, the message can be at most 4096 bytes"
    );

export const notifyToolInputSchema = z.object({
    title: z.string().describe("Notification title/status"),
    message: z.string().describe("Notification message/body"),
    url: z
        .string()
        .optional()
        .describe(
            "Optional address of another ntfy server, without a path (defaults to NTFY_URL env var or https://ntfy.sh). NTFY_TOKEN is only sent to NTFY_URL; use accessToken for other servers"
        ),
    topic: createOptionalNtfyTopicSchema(
        "Optional custom ntfy topic (defaults to NTFY_TOPIC env var)"
    ),
    accessToken: z
        .string()
        .optional()
        .describe(
            "Optional access token for authentication (defaults to NTFY_TOKEN env var)"
        ),
    priority: createOptionalDefaultedNtfyPrioritySchema(
        "Message priority level"
    ),
    tags: z.array(z.string()).optional().describe("Tags for the notification"),
    markdown: z
        .boolean()
        .optional()
        .describe("Whether to format the message with Markdown support"),
    actions: z
        .array(viewActionSchema)
        .max(NTFY_MAX_ACTIONS, `At most ${NTFY_MAX_ACTIONS} view actions are allowed per notification`)
        .optional()
        .describe(
            "Optional array of view actions to add to the notification (max 3; each url must be http:// or https://)"
        ),
    click: createOptionalClickUrlSchema(
        "Optional link opened when the notification is tapped (http://, https://, mailto:, geo: or ntfy://)"
    ),
    attach: createAttachSchema(true),
    filename: z
        .string()
        .optional()
        .transform((value) => value?.trim() || undefined)
        .describe("Optional name shown for the attachment, e.g. screenshot.png. Ignored without an attachment"),
    icon: createOptionalUrlSchema(
        validateIconUrl,
        "Optional link (http:// or https://) to a PNG or JPEG shown as the notification's icon"
    ),
    email: z
        .boolean()
        .optional()
        .describe(
            "Set to true to also email this notification to the address the server operator configured, or false to skip the email when it is on by default. Omit to use the operator's default"
        ),
});

type ParsedNotifyToolInput = z.infer<typeof notifyToolInputSchema>;

// Keys a caller may leave out. `topic` because the tool is registered without
// it when topic overrides are disabled (see createNotifyToolInputSchema); the
// others because their transform would otherwise make the key required.
type OptionalNotifyKey = "topic" | "click" | "attach" | "filename" | "icon";

export type NotifyToolInput = Omit<ParsedNotifyToolInput, OptionalNotifyKey> &
    Partial<Pick<ParsedNotifyToolInput, OptionalNotifyKey>>;

/**
 * Builds the ntfy_me input schema for the server's settings.
 * Unless overrides are allowed, `topic` and/or `url` are left out entirely so
 * the agent can't see or send them: requests go to NTFY_TOPIC on NTFY_URL.
 * With `allowedTopics` (NTFY_TOPIC + NTFY_TOPICS_ALLOWLIST), `topic` is an
 * enum of exactly those topics instead. `autoAttach` (NTFY_AUTO_ATTACH) decides
 * what the agent reads about leaving out `attach`.
 *
 * Note: the static return type is the most restricted shape (neither key);
 * which keys exist at runtime depends on the flags. Handlers take the input
 * type with `topic`/`url` optional, so either shape is accepted.
 */
export function createNotifyToolInputSchema({
    allowTopicOverride,
    allowUrlOverride,
    allowedTopics = [],
    autoAttach = true,
}: {
    allowTopicOverride: boolean;
    allowUrlOverride: boolean;
    allowedTopics?: string[];
    autoAttach?: boolean;
}) {
    const schema = notifyToolInputSchema
        .extend({ attach: createAttachSchema(autoAttach) })
        .omit({
            ...(allowTopicOverride ? {} : { topic: true as const }),
            ...(allowUrlOverride ? {} : { url: true as const }),
        });

    if (allowedTopics.length === 0) {
        return schema;
    }

    // NTFY_TOPICS_ALLOWLIST (#34): offer exactly these topics, whatever allowTopicOverride says.
    return schema.extend({
        topic: createAllowedTopicSchema(
            allowedTopics as [string, ...string[]],
            `Topic to send the notification to. One of: ${allowedTopics.join(", ")}. Defaults to ${allowedTopics[0]} (NTFY_TOPIC)`
        ),
    }) as unknown as typeof schema;
}

/** The ntfy_me input when profiles are configured (#43). */
export function createNotifyProfilesInputSchema(setup: Profiles) {
    const { title, message, ...others } = notifyToolInputSchema.omit({ url: true, topic: true, accessToken: true }).shape;
    const withoutImages = setup.profiles.filter(({ autoAttach }) => !autoAttach).map(({ name }) => name);

    return refuseOtherParameters({
        title,
        message,
        ...createProfileParameters(setup, "send"),
        ...others,
        attach: createAttachSchema(withoutImages.length < setup.profiles.length, withoutImages),
    });
}
