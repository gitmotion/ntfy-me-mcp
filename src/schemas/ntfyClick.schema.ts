import { validateClickUrl } from "../utils/validation.js";
import { createOptionalUrlSchema } from "./optionalUrl.schema.js";

/**
 * Optional click link (X-Click) ntfy opens when the notification is tapped
 * (#26). Blank counts as not provided.
 */
export function createOptionalClickUrlSchema(description: string) {
    return createOptionalUrlSchema(validateClickUrl, description);
}
