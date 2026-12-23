import { z } from "zod";

export const toolHandlerConfigSchema = z.object({
    // The profile these handlers belong to (#43). Answers then say where a call went.
    profile: z.string().optional(),
    getDefaultTopic: z
        .function({
            input: [],
            output: z.union([z.string(), z.undefined()]),
        })
        .optional(),
    getDefaultUrl: z
        .function({
            input: [],
            output: z.string(),
        })
        .optional(),
    getDefaultToken: z
        .function({
            input: [],
            output: z.union([z.string(), z.undefined()]),
        })
        .optional(),
    // NTFY_EMAIL (#25): the only recipient; the agent never supplies one.
    getDefaultEmail: z
        .function({
            input: [],
            output: z.union([z.string(), z.undefined()]),
        })
        .optional(),
    // NTFY_EMAIL_DEFAULT (#25): email every notification unless a call says email: false.
    emailByDefault: z.boolean().optional(),
    // NTFY_AUTO_ATTACH (#74), on by default: attach the first image linked in a message.
    autoAttach: z.boolean().optional(),
    allowTopicOverride: z.boolean().optional(),
    allowUrlOverride: z.boolean().optional(),
    // NTFY_TOPIC plus NTFY_TOPICS_ALLOWLIST (#34). Non-empty → only these topics; wins over allowTopicOverride.
    allowedTopics: z.array(z.string()).optional(),
});

export type ToolHandlerConfig = z.infer<typeof toolHandlerConfigSchema>;