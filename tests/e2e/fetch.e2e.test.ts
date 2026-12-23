import { afterEach, beforeAll, describe, expect, inject, it } from "vitest";
import { callTool, connect, type McpSession, type NtfyMessage, publishDirect, uniqueTopic } from "./helpers.js";

const ntfyUrl = inject("ntfyUrl");

type FetchedTopics = Record<string, Array<{ id: string; title?: string; message: string; priority?: number; tags?: string[] }>>;

function fetchedTitles(result: { structuredContent?: Record<string, unknown> }): string[] {
    const topics = (result.structuredContent?.topics ?? {}) as FetchedTopics;
    return Object.values(topics)
        .flat()
        .map((message) => message.title ?? "")
        .sort();
}

/** The messages in the order the tool lists them. */
function fetchedMessages(result: { structuredContent?: Record<string, unknown> }): string[] {
    return Object.values((result.structuredContent?.topics ?? {}) as FetchedTopics)
        .flat()
        .map(({ message }) => message);
}

describe("ntfy_me_fetch against a real ntfy server", () => {
    const topic = uniqueTopic("e2e_fetch");
    let deploy: NtfyMessage;
    // Published in this order: routine, deploy, outage, French.
    let session: McpSession | undefined;

    beforeAll(async () => {
        await publishDirect(ntfyUrl, { topic, title: "routine", message: "nightly backup ok", priority: 2, tags: ["backup"] });
        deploy = await publishDirect(ntfyUrl, { topic, title: "🚀 deploy", message: "v1.5.0 is live", priority: 4, tags: ["deploy"] });
        await publishDirect(ntfyUrl, { topic, title: "outage", message: "api down", priority: 5, tags: ["fire", "deploy"] });
        await publishDirect(ntfyUrl, { topic, title: "French", message: "mise en production", priority: 3, tags: ["déploiement"] });
    });

    afterEach(async () => {
        // Close first: stdout is parsed until the server exits, and it must
        // have carried only JSON-RPC for the whole session.
        const current = session;
        session = undefined;
        await current?.close();
        expect(current?.errors ?? []).toEqual([]);
    });

    it("returns every cached message on NTFY_TOPIC", async () => {
        session = await connect({ NTFY_URL: ntfyUrl, NTFY_TOPIC: topic });

        const result = await callTool(session, "ntfy_me_fetch", { since: "all" });

        expect(result.isError).toBeFalsy();
        expect(result.structuredContent?.messageCount).toBe(4);
        expect(fetchedTitles(result)).toEqual(["French", "outage", "routine", "🚀 deploy"].sort());
    });

    it.each([
        ["priorities", { priorities: ["max"] }, ["outage"]],
        ["two priorities", { priorities: ["max", "low"] }, ["outage", "routine"]],
        ["tags", { tags: ["deploy"] }, ["outage", "🚀 deploy"]],
        ["two tags (all must match)", { tags: ["deploy", "fire"] }, ["outage"]],
        ["a non-ASCII tag (#18)", { tags: ["déploiement"] }, ["French"]],
        ["a non-ASCII title (#18)", { messageTitle: "🚀 deploy" }, ["🚀 deploy"]],
        ["message text", { messageText: "nightly backup ok" }, ["routine"]],
    ] as const)("filters by %s", async (_label, filters, expected) => {
        session = await connect({ NTFY_URL: ntfyUrl, NTFY_TOPIC: topic });

        const result = await callTool(session, "ntfy_me_fetch", { since: "all", ...filters });

        expect(result.isError).toBeFalsy();
        expect(fetchedTitles(result)).toEqual([...expected].sort());
    });

    it("finds a message by its id", async () => {
        session = await connect({ NTFY_URL: ntfyUrl, NTFY_TOPIC: topic });

        const result = await callTool(session, "ntfy_me_fetch", { since: "all", messageId: deploy.id });

        expect(fetchedTitles(result)).toEqual(["🚀 deploy"]);
    });

    it("with a message id, returns everything after it and nothing from an earlier second (#71)", async () => {
        const own = uniqueTopic("e2e_since");
        const publish = (message: string) => publishDirect(ntfyUrl, { topic: own, message });
        const nextSecond = () => new Promise((resolve) => setTimeout(resolve, 1_100));
        await publish("earlier");
        await nextSecond();
        await publish("just before");
        const marker = await publish("marker");
        await publish("just after");
        await nextSecond();
        await publish("later");
        session = await connect({ NTFY_URL: ntfyUrl, NTFY_TOPIC: own });

        const result = await callTool(session, "ntfy_me_fetch", { since: marker.id });

        // ntfy v2.31.0 and newer include what came in the marker's second, before it too.
        expect(fetchedMessages(result).filter((message) => message !== "just before")).toEqual(["just after", "later"]);
    });

    it.each(["1d", "1w", "1d2h", "1d10h30m15s"])("accepts since=%s, which ntfy itself doesn't (#71)", async (since) => {
        session = await connect({ NTFY_URL: ntfyUrl, NTFY_TOPIC: topic });

        const result = await callTool(session, "ntfy_me_fetch", { since });

        expect(result.isError).toBeFalsy();
        expect(fetchedTitles(result)).toHaveLength(4);
    });

    it("says what since accepts when ntfy doesn't understand it (#71)", async () => {
        session = await connect({ NTFY_URL: ntfyUrl, NTFY_TOPIC: topic });

        const result = await callTool(session, "ntfy_me_fetch", { since: "yesterday" });

        expect(result.isError).toBe(true);
        expect(result.content[0].text).toContain("Status code: 400. Check since: it takes a time span such as 10m");
    });

    it("doesn't blame since for another 400, such as a topic name ntfy keeps for itself (#71)", async () => {
        session = await connect({ NTFY_URL: ntfyUrl, NTFY_TOPIC: "account" });

        const result = await callTool(session, "ntfy_me_fetch", {});

        expect(result.content[0].text).toBe("Failed to fetch ntfy messages. Status code: 400");
    });

    // The steps of skills/ntfy-me-ask.
    it("finds the replies to a question by the id ntfy_me returned for it (#71)", async () => {
        const own = uniqueTopic("e2e_ask");
        session = await connect({ NTFY_URL: ntfyUrl, NTFY_TOPIC: own });
        await publishDirect(ntfyUrl, { topic: own, message: "SQLITE" });

        const asked = await callTool(session, "ntfy_me", { title: "Which database?", message: "SQLITE or POSTGRES?" });
        await publishDirect(ntfyUrl, { topic: own, message: "postgres" });
        const polled = await callTool(session, "ntfy_me_fetch", { since: "15m" });

        const [messages] = Object.values((polled.structuredContent?.topics ?? {}) as FetchedTopics);
        const question = messages.findIndex(({ id }) => id === asked.structuredContent?.id);
        expect(question).toBe(1);
        expect(messages.slice(question + 1).map(({ message }) => message)).toEqual(["postgres"]);
    });
});
