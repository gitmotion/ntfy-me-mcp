import { z } from "zod";

/**
 * What every line of an ntfy answer has. Only for telling ntfy from something else
 * that answers 200, such as a login page (#69); messageDataSchema checks the rest.
 */
export const ntfyEventSchema = z.object({
    id: z.string().min(1),
    event: z.string(),
});

/** ntfy's confirmation of a published message: the message it stored (#69). */
export const publishReceiptSchema = ntfyEventSchema.extend({
    event: z.literal("message"),
});

/**
 * What an ntfy message id looks like (12 letters and digits today). The answer is
 * untrusted, so only an id of this shape is shown to the model (#71).
 */
export const NTFY_MESSAGE_ID_PATTERN = /^[A-Za-z0-9]{1,32}$/;
