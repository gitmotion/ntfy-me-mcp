import { createServer } from "node:http";
import { connect as openSocket, createServer as createTcpServer, type AddressInfo } from "node:net";
import { afterEach, describe, expect, inject, it } from "vitest";
import { callTool, connect, type McpSession, pollTopic, uniqueTopic } from "./helpers.js";

const ntfyUrl = inject("ntfyUrl");
const attachmentsNtfyUrl = inject("attachmentsNtfyUrl");

describe("ntfy_me against a real ntfy server", () => {
    let session: McpSession | undefined;

    afterEach(async () => {
        // Close first: stdout is parsed until the server exits, and it must
        // have carried only JSON-RPC for the whole session.
        const current = session;
        session = undefined;
        await current?.close();
        expect(current?.errors ?? []).toEqual([]);
    });

    it("publishes title, message, priority and tags", async () => {
        const topic = uniqueTopic("e2e_notify");
        session = await connect({ NTFY_URL: ntfyUrl, NTFY_TOPIC: topic });

        const result = await callTool(session, "ntfy_me", {
            title: "Build finished",
            message: "All checks passed",
            priority: "high",
            tags: ["white_check_mark", "ci"],
        });

        expect(result.isError).toBeFalsy();
        const [message, ...rest] = await pollTopic(ntfyUrl, topic);
        expect(rest).toEqual([]);
        expect(result.content[0].text).toBe(
            `Notification sent successfully to ${ntfyUrl}/${topic}! Message id: ${message.id}`
        );
        expect(result.structuredContent).toEqual({ success: true, endpoint: `${ntfyUrl}/${topic}`, id: message.id });
        expect(message).toMatchObject({
            title: "Build finished",
            message: "All checks passed",
            priority: 4,
            tags: ["white_check_mark", "ci"],
        });
    });

    it("gives whole links to the buttons, with commas and accents (#78)", async () => {
        const topic = uniqueTopic("e2e_buttons");
        session = await connect({ NTFY_URL: ntfyUrl, NTFY_TOPIC: topic });

        await callTool(session, "ntfy_me", {
            title: "Links",
            message: "**Map:** https://www.google.com/maps/@48.8566,2.3522,15z, see [Élysée](https://fr.wikipedia.org/wiki/Élysée).",
        });

        const [message] = await pollTopic(ntfyUrl, topic);
        expect(message.actions?.map(({ label, url }) => [label, url])).toEqual([
            ["Open google", "https://www.google.com/maps/@48.8566,2.3522,15z"],
            ["Open fr.wikipedia", "https://fr.wikipedia.org/wiki/%C3%89lys%C3%A9e"],
        ]);
    });

    it("attaches an image and icon, and filename never swallows the message (#27)", async () => {
        const topic = uniqueTopic("e2e_attach");
        session = await connect({ NTFY_URL: ntfyUrl, NTFY_TOPIC: topic });

        const results = [
            await callTool(session, "ntfy_me", {
                title: "Detected",
                message: "Chart: ![chart](https://example.com/chart_(1).png)",
                filename: "chart.png",
                icon: "https://example.com/icon.png",
            }),
            await callTool(session, "ntfy_me", { title: "No image", message: "the build failed", filename: "log.txt" }),
        ];

        expect(results.filter(({ isError }) => isError)).toEqual([]);
        const messages = await pollTopic(ntfyUrl, topic);
        expect(messages.find(({ title }) => title === "Detected")).toMatchObject({
            message: "Chart: ![chart](https://example.com/chart_(1).png)",
            attachment: { name: "chart.png", url: "https://example.com/chart_(1).png" },
            icon: "https://example.com/icon.png",
        });
        // ntfy_me_fetch must return a message with a linked image too (#69).
        const fetched = await callTool(session, "ntfy_me_fetch", {});
        expect(fetched.structuredContent?.messageCount).toBe(2);
        const plain = messages.find(({ title }) => title === "No image");
        expect(plain?.message).toBe("the build failed");
        expect(plain?.attachment).toBeUndefined();
    });

    it("sends no image that a device would load by itself with NTFY_AUTO_ATTACH=false (#74, #88)", async () => {
        const topic = uniqueTopic("e2e_links");
        session = await connect({ NTFY_URL: ntfyUrl, NTFY_TOPIC: topic, NTFY_AUTO_ATTACH: "false" });

        const { isError } = await callTool(session, "ntfy_me", { title: "Done", message: "**Done** ![chart](https://example.com/chart.png)" });

        expect(isError).toBeFalsy();
        const [message] = await pollTopic(ntfyUrl, topic);
        expect(message).toMatchObject({ message: "**Done** [chart](https://example.com/chart.png)", content_type: "text/markdown" });
        expect(message.attachment).toBeUndefined();
    });

    it("never lets ntfy cut a long message short because it contains an image (#27)", async () => {
        const topic = uniqueTopic("e2e_long");
        session = await connect({ NTFY_URL: attachmentsNtfyUrl, NTFY_TOPIC: topic });
        const message = `https://example.com/chart.png ${"report line ".repeat(500)}THE END`;

        const result = await callTool(session, "ntfy_me", { title: "Long", message });

        expect(result.isError).toBeFalsy();
        // ntfy stores a message this long as a text file.
        const [{ attachment }] = await pollTopic(attachmentsNtfyUrl, topic);
        const file = await fetch(new URL(new URL(attachment?.url ?? "").pathname, attachmentsNtfyUrl));
        expect(await file.text()).toBe(message);
    });

    it("explains a notification the server refused because of the email, and email: false gets it through (#25)", async () => {
        const topic = uniqueTopic("e2e_email");
        // This ntfy has no smtp-sender settings, like most self-hosted servers.
        session = await connect({
            NTFY_URL: ntfyUrl,
            NTFY_TOPIC: topic,
            NTFY_EMAIL: "alice@example.com",
            NTFY_EMAIL_DEFAULT: "true",
        });

        const refused = await callTool(session, "ntfy_me", { title: "T", message: "with email" });
        const sent = await callTool(session, "ntfy_me", { title: "T", message: "without email", email: false });

        expect(refused.isError).toBe(true);
        expect(refused.content[0].text).toContain("Status code: 400. This notification also asked for an email");
        expect(sent.isError).toBeFalsy();
        expect((await pollTopic(ntfyUrl, topic)).map(({ message }) => message)).toEqual(["without email"]);
        expect(session.stderr()).not.toContain("alice@example.com");
    });

    it("delivers non-ASCII title, message, tags and action labels intact (#18)", async () => {
        const topic = uniqueTopic("e2e_unicode");
        session = await connect({ NTFY_URL: ntfyUrl, NTFY_TOPIC: topic });

        const result = await callTool(session, "ntfy_me", {
            title: "🔔 Déploiement terminé ✅",
            message: "Café crème 🎉 — 完了",
            tags: ["tada", "déploiement"],
            actions: [{ action: "view", label: "Ouvrir 📄", url: "https://example.com/run/1" }],
        });

        expect(result.isError).toBeFalsy();
        const [message] = await pollTopic(ntfyUrl, topic);
        expect(message.title).toBe("🔔 Déploiement terminé ✅");
        expect(message.message).toBe("Café crème 🎉 — 完了");
        expect(message.tags).toEqual(["tada", "déploiement"]);
        expect(message.actions?.[0]).toMatchObject({
            action: "view",
            label: "Ouvrir 📄",
            url: "https://example.com/run/1",
        });
    });

    it("sends markdown and turns URLs in the message into view actions", async () => {
        const topic = uniqueTopic("e2e_markdown");
        session = await connect({ NTFY_URL: ntfyUrl, NTFY_TOPIC: topic });

        await callTool(session, "ntfy_me", {
            title: "Release notes",
            message: "## v1.5.0\n\n- **topic lock**\n- emoji headers\n\nDetails: https://example.com/releases/1.5.0",
        });

        const [message] = await pollTopic(ntfyUrl, topic);
        expect(message.content_type).toBe("text/markdown");
        expect(message.actions).toEqual([
            expect.objectContaining({ action: "view", url: "https://example.com/releases/1.5.0" }),
        ]);
    });

    it("sends a plain message as plain text (no markdown, no actions)", async () => {
        const topic = uniqueTopic("e2e_plain");
        session = await connect({ NTFY_URL: ntfyUrl, NTFY_TOPIC: topic });

        await callTool(session, "ntfy_me", { title: "Plain", message: "nothing special here" });

        const [message] = await pollTopic(ntfyUrl, topic);
        expect(message.content_type).toBeUndefined();
        expect(message.actions).toBeUndefined();
    });

    it("rejects invalid arguments with an MCP validation error and sends nothing", async () => {
        const topic = uniqueTopic("e2e_invalid");
        session = await connect({ NTFY_URL: ntfyUrl, NTFY_TOPIC: topic });

        const result = await callTool(session, "ntfy_me", { message: "missing title", priority: "urgent" });

        expect(result.isError).toBe(true);
        expect(result.content[0].text).toMatch(/^MCP error -32602: Input validation error/);
        expect(result.content[0].text).not.toContain("missing title");
        expect(result.content[0].text).not.toContain("urgent");
        expect(await pollTopic(ntfyUrl, topic)).toEqual([]);
    });

    it("rejects more than 3 actions and non-http(s) action links, echoing nothing and sending nothing (#29)", async () => {
        const topic = uniqueTopic("e2e_actions");
        session = await connect({ NTFY_URL: ntfyUrl, NTFY_TOPIC: topic });
        const action = (url: string) => ({ action: "view", label: "Open", url });

        const tooMany = await callTool(session, "ntfy_me", {
            title: "T",
            message: "m",
            actions: [1, 2, 3, 4].map((n) => action(`https://example.com/${n}`)),
        });
        const badLink = await callTool(session, "ntfy_me", {
            title: "T",
            message: "m",
            actions: [action("javascript:alert('injected')")],
        });

        for (const result of [tooMany, badLink]) {
            expect(result.isError).toBe(true);
            expect(result.content[0].text).toMatch(/^MCP error -32602: Input validation error/);
        }
        expect(badLink.content[0].text).toContain("Invalid action url: only http:// and https:// links are supported.");
        expect(badLink.content[0].text).not.toContain("javascript");
        expect(badLink.content[0].text).not.toContain("injected");
        expect(await pollTopic(ntfyUrl, topic)).toEqual([]);
    });

    it("sends a click link, including a non-ASCII one, that ntfy stores intact (#26)", async () => {
        const topic = uniqueTopic("e2e_click");
        session = await connect({ NTFY_URL: ntfyUrl, NTFY_TOPIC: topic });

        const web = await callTool(session, "ntfy_me", { title: "Web", message: "m", click: "https://example.com/über?q=ä" });
        const mail = await callTool(session, "ntfy_me", { title: "Mail", message: "m", click: "mailto:someone@example.com" });
        const bad = await callTool(session, "ntfy_me", { title: "Bad", message: "m", click: "javascript:alert('injected')" });

        expect(web.isError).toBeFalsy();
        expect(mail.isError).toBeFalsy();
        expect(bad.isError).toBe(true);
        expect(bad.content[0].text).toContain("Invalid click url:");
        expect(bad.content[0].text).not.toContain("injected");
        const messages = await pollTopic(ntfyUrl, topic);
        expect(messages.map((message) => [message.title, message.click])).toEqual([
            ["Web", "https://example.com/über?q=ä"],
            ["Mail", "mailto:someone@example.com"],
        ]);
    });

    it("reports a server that refuses the connection with a fixed message, leaking no details", async () => {
        // A port that was free a moment ago, so the connection is really refused
        // (port 9 would be blocked by fetch itself before any connection attempt).
        const closedPort = await new Promise<number>((resolve) => {
            const probe = createServer();
            probe.listen(0, "127.0.0.1", () => {
                const { port } = probe.address() as AddressInfo;
                probe.close(() => resolve(port));
            });
        });
        const topic = uniqueTopic("e2e_down");
        session = await connect({ NTFY_URL: `http://127.0.0.1:${closedPort}`, NTFY_TOPIC: topic });

        const result = await callTool(session, "ntfy_me", { title: "T", message: "m" });

        expect(result.isError).toBe(true);
        expect(result.content[0].text).toBe(
            "Failed to send ntfy notification: could not connect to the ntfy server (ECONNREFUSED)"
        );
        expect(JSON.stringify(result)).not.toMatch(/\bat \S+ \(|node:internal/);
        expect(session.stderr()).toContain("ECONNREFUSED");
    });

    it("warns when the connection breaks before ntfy's answer, and ntfy_me_fetch then finds the message (#103)", async () => {
        // Passes everything on to ntfy, but closes the connection when ntfy answers a POST.
        const { hostname, port } = new URL(ntfyUrl);
        const relay = createTcpServer((client) => {
            const upstream = openSocket(Number(port), hostname);
            let isPost = false;
            client.once("data", (chunk) => (isPost = chunk.toString().startsWith("POST")));
            client.pipe(upstream);
            upstream.on("data", (chunk) => (isPost ? client.destroy() : client.write(chunk)));
            client.on("error", () => undefined).on("close", () => upstream.destroy());
            upstream.on("error", () => undefined).on("close", () => client.destroy());
        });
        await new Promise<void>((resolve) => relay.listen(0, "127.0.0.1", resolve));

        try {
            session = await connect({
                NTFY_URL: `http://127.0.0.1:${(relay.address() as AddressInfo).port}`,
                NTFY_TOPIC: uniqueTopic("e2e_broken"),
            });
            const sent = await callTool(session, "ntfy_me", { title: "T", message: "Sent once" });
            const found = await callTool(session, "ntfy_me_fetch", {});

            expect(sent.isError).toBe(true);
            expect(sent.content[0].text).toMatch(
                /^Failed to send ntfy notification: not confirmed\. The connection broke before ntfy answered \((UND_ERR_SOCKET|ECONNRESET)\), so it may or may not have been delivered\. Check with ntfy_me_fetch before sending it again\.$/
            );
            expect(found.structuredContent).toMatchObject({ success: true, messageCount: 1 });
            expect(found.content[1].text).toContain("Sent once");
        } finally {
            relay.close();
        }
    });
});
