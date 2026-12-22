import { z } from "zod";

/**
 * ntfy's confirmation of a published message: the message it stored (#69).
 * Anything else answering 200, such as a login page or the ntfy web app after a
 * redirect turned the POST into a GET, means nothing was published.
 */
export const publishReceiptSchema = z.object({
    id: z.string().min(1),
    event: z.literal("message"),
});
