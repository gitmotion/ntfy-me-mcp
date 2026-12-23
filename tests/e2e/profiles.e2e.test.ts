import { afterEach, beforeEach, describe, expect, inject, it } from "vitest";
import { callTool, connect, type McpSession, pollTopic, publishDirect, uniqueTopic } from "./helpers.js";

const openUrl = inject("ntfyUrl");
// This server denies all anonymous access.
const authUrl = inject("authNtfyUrl");
const authToken = inject("authToken");

describe("two ntfy servers as two profiles (#43)", () => {
    let session: McpSession | undefined;
    let phone: string;
    let builds: string;
    let deploys: string;

    beforeEach(async () => {
        [phone, builds, deploys] = ["e2e_phone", "e2e_builds", "e2e_deploys"].map(uniqueTopic);
        session = await connect({
            NTFY_URL: openUrl,
            NTFY_TOPIC: phone,
            NTFY_PROFILE_WORK_URL: authUrl,
            NTFY_PROFILE_WORK_TOPIC: builds,
            NTFY_PROFILE_WORK_TOPICS_ALLOWLIST: deploys,
            NTFY_PROFILE_WORK_TOKEN: authToken,
            // The same server as work's, without its token.
            NTFY_PROFILE_GUEST_URL: authUrl,
            NTFY_PROFILE_GUEST_TOPIC: builds,
        });
    });

    afterEach(async () => {
        const current = session;
        session = undefined;
        await current?.close();
        expect(current?.errors ?? []).toEqual([]);
        expect(current?.stderr()).not.toContain(authToken);
    });

    const call = (name: string, args: Record<string, unknown>) => {
        if (!session) throw new Error("no session");
        return callTool(session, name, args);
    };

    it("sends and fetches with each profile's own server, topic and token", async () => {
        const results = [
            await call("ntfy_me", { title: "Mine", message: "for my phone" }),
            await call("ntfy_me", { title: "Built", message: "for the team", profile: "work" }),
            await call("ntfy_me", { title: "Deployed", message: "for the team", profile: "work", topic: deploys }),
        ];

        expect(results.map(({ structuredContent }) => structuredContent)).toEqual([
            expect.objectContaining({ success: true, profile: "main", endpoint: `${openUrl}/${phone}` }),
            expect.objectContaining({ success: true, profile: "work", endpoint: `${authUrl}/${builds}` }),
            expect.objectContaining({ success: true, profile: "work", endpoint: `${authUrl}/${deploys}` }),
        ]);
        expect((await pollTopic(openUrl, phone)).map(({ title }) => title)).toEqual(["Mine"]);
        expect((await pollTopic(authUrl, builds, authToken)).map(({ title }) => title)).toEqual(["Built"]);
        expect((await pollTopic(authUrl, deploys, authToken)).map(({ title }) => title)).toEqual(["Deployed"]);

        const fetched = await call("ntfy_me_fetch", { profile: "work", topic: deploys, since: "all" });
        expect(fetched.structuredContent).toMatchObject({ profile: "work", messageCount: 1, topics: { [deploys]: [{ title: "Deployed" }] } });
    });

    it("doesn't lend a profile's token to another one on the same server", async () => {
        const sent = await call("ntfy_me", { title: "T", message: "m", profile: "guest" });
        const fetched = await call("ntfy_me_fetch", { profile: "guest" });

        expect(sent.structuredContent?.error).toMatch(/^Profile guest: Authentication failed when sending .*\bNTFY_PROFILE_GUEST_TOKEN\b/);
        expect(fetched.structuredContent?.error).toMatch(/^Profile guest: Authentication failed when fetching /);
        expect(await pollTopic(authUrl, builds, authToken)).toEqual([]);
    });

    it("sends nothing anywhere after a refusal", async () => {
        const refused = [
            await call("ntfy_me", { title: "T", message: "m", profil: "work" }),
            await call("ntfy_me", { title: "T", message: "m", profile: "WORK" }),
            await call("ntfy_me", { title: "T", message: "m", topic: deploys }),
            await call("ntfy_me", { title: "T", message: "m", accessToken: authToken }),
        ];

        expect(refused.map(({ isError }) => isError)).toEqual([true, true, true, true]);
        expect(await pollTopic(openUrl, phone)).toEqual([]);
        expect(await pollTopic(authUrl, builds, authToken)).toEqual([]);
        expect(await pollTopic(authUrl, deploys, authToken)).toEqual([]);
    });

    it("leaves a fetched message as it is, whatever names of settings it has", async () => {
        await publishDirect(openUrl, { topic: phone, message: "Set NTFY_TOKEN and NTFY_PROFILE_WORK_TOKEN" });

        const fetched = await call("ntfy_me_fetch", { profile: "main", since: "all" });

        expect(fetched.structuredContent).toMatchObject({ topics: { [phone]: [{ message: "Set NTFY_TOKEN and NTFY_PROFILE_WORK_TOKEN" }] } });
    });
});
