/** How long to wait for a whole answer. MCP clients usually give up on a tool after 60 seconds. */
export const ANSWER_TIMEOUT_MS = 45_000;

/** More than ntfy ever sends: it stops at 10 MB of messages, not counting the JSON around them. */
export const MAX_ANSWER_BYTES = 32 * 1024 * 1024;

export class AnswerTooLargeError extends Error {}

/** Whether the time limit on the request ran out, before or while its answer arrived. */
export function isTimeout(error: unknown): boolean {
    return error instanceof DOMException && error.name === "TimeoutError";
}

/** The whole answer as text. Stops at MAX_ANSWER_BYTES, so no server can fill the memory (#76). */
export async function readAnswer(response: Response): Promise<string> {
    const decoder = new TextDecoder();
    let text = "";
    let size = 0;
    for await (const chunk of response.body ?? []) {
        size += chunk.byteLength;
        if (size > MAX_ANSWER_BYTES) {
            // Leaving the loop also closes the connection.
            throw new AnswerTooLargeError();
        }
        text += decoder.decode(chunk, { stream: true });
    }

    return text + decoder.decode();
}
