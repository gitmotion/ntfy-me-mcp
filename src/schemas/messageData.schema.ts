import { z } from "zod";

// ntfy only knows type, size and expires for files it stores itself, so a file
// attached by link has none of them (#69).
export const messageAttachmentSchema = z.object({
    name: z.string(),
    type: z.string().optional(),
    size: z.number().optional(),
    expires: z.number().optional(),
    url: z.string(),
});

export const messageDataSchema = z
    .object({
        id: z.string(),
        time: z.number(),
        event: z.string(),
        topic: z.string(),
        message: z.string().optional(),
        title: z.string().optional(),
        priority: z.number().optional(),
        tags: z.array(z.string()).optional(),
        click: z.string().optional(),
        attachment: messageAttachmentSchema.optional(),
        expires: z.number().optional(),
    })
    .catchall(z.unknown());

export type MessageData = z.infer<typeof messageDataSchema>;