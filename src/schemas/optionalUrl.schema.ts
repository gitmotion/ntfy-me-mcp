import { z } from "zod";

/**
 * An optional link checked by one of the validators in utils/validation.ts.
 * One string schema rather than a union, so the model sees a plain string and
 * a rejected link reports the validator's fixed message. A blank string passes
 * through as "" for the caller to interpret.
 *
 * @param validate Throws an Error with a fixed, safe message when the link isn't allowed
 */
function createLinkSchema(validate: (url: string) => unknown) {
    return z
        .string()
        .superRefine((value, ctx) => {
            const url = value.trim();
            if (!url) {
                return;
            }

            try {
                validate(url);
            } catch (error) {
                ctx.addIssue({
                    code: "custom",
                    message: error instanceof Error ? error.message : "Invalid url",
                });
            }
        })
        .optional();
}

/** Optional link where blank or whitespace-only means "not provided" (agents often send ""). */
export function createOptionalUrlSchema(validate: (url: string) => unknown, description: string) {
    return createLinkSchema(validate)
        .transform((value) => value?.trim() || undefined)
        .describe(description);
}

/**
 * Optional link where blank is kept as "", because it means something other
 * than leaving the parameter out: `attach: ""` turns image detection off (#27).
 */
export function createOptionalUrlOrBlankSchema(validate: (url: string) => unknown, description: string) {
    return createLinkSchema(validate)
        .transform((value) => value?.trim())
        .describe(description);
}
