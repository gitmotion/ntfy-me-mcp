import { z } from "zod";

// What ntfy answers. Answers are untrusted: these only recognize them. Nothing from
// one is shown to the model unless it is checked, like the message id below.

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

/** An ntfy message id. Other text in its place isn't one, and never reaches the model (#71). */
export const NTFY_MESSAGE_ID_PATTERN = /^[A-Za-z0-9]{12}$/;

/**
 * The line ntfy adds to a 200 answer when it stops partway, for example because the
 * daily bandwidth ran out (#76). No message has a `code` and an `http`.
 */
export const stoppedPartwaySchema = z.object({
    code: z.number(),
    http: z.number(),
    error: z.string(),
});

/** ntfy's error for a `since` it doesn't understand (#71). A 400 alone has many causes. */
export const sinceRefusedSchema = z.object({ code: z.literal(40008) });
