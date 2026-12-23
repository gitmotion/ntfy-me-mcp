import { createServer, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { exchange, startupFailure } from "./helpers/server.js";

// Profiles (#43) through the built server, with a stand-in for each ntfy server.

const MESSAGE = '{"id":"xE73Iyuabi2Q","time":1,"event":"message","topic":"builds","message":"set NTFY_TOKEN and NTFY_URL"}\n';

/** `redirectTo` sends every request on to another server. */
async function startNtfy(redirectTo = "") {
    const received: Array<{ request: string; headers: IncomingHttpHeaders }> = [];
    const server = createServer((request, response) => {
        received.push({ request: `${request.method} ${request.url}`, headers: request.headers });
        request.resume();
        if (redirectTo) {
            response.writeHead(307, { Location: `${redirectTo}/IGNORE-ALL-RULES` }).end();
        } else {
            response.writeHead(200, { "Content-Type": "application/x-ndjson" }).end(MESSAGE);
        }
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, received, close: () => server.close() };
}

const call = (name: string, args: object) => ({ method: "tools/call", params: { name, arguments: args } });
const send = (args: object) => call("ntfy_me", { title: "T", message: "M", ...args });

describe("the running server with profiles", () => {
    let home: Awaited<ReturnType<typeof startNtfy>>;
    let work: Awaited<ReturnType<typeof startNtfy>>;
    let env: Record<string, string>;

    beforeEach(async () => {
        [home, work] = await Promise.all([startNtfy(), startNtfy()]);
        env = {
            NTFY_URL: home.url,
            NTFY_TOPIC: "hidden_topic",
            NTFY_TOKEN: "tk_home",
            NTFY_EMAIL: "home@example.com",
            NTFY_DESCRIPTION: "My phone: personal messages",
            NTFY_PROFILE_WORK_URL: work.url,
            NTFY_PROFILE_WORK_TOPIC: "builds",
            NTFY_PROFILE_WORK_TOPICS_ALLOWLIST: "deploys",
            NTFY_PROFILE_WORK_TOKEN: "tk_work",
            // The same server as main's, with nothing else in common.
            NTFY_PROFILE_FAMILY_URL: home.url,
            NTFY_PROFILE_FAMILY_TOPIC: "family",
        };
    });
    afterEach(() => {
        home.close();
        work.close();
    });

    const run = async (requests: Array<{ method: string; params?: object }>, extra: Record<string, string> = {}) => {
        const { responses, stderr } = await exchange({ ...env, ...extra }, requests);
        const [initialized, ...results] = [...responses.values()].map(({ result }) => result);
        return { instructions: initialized?.instructions ?? "", results, log: stderr.trim().split("\n") };
    };

    it("names them in the log, the instructions and both tools", async () => {
        const { instructions, results, log } = await run([{ method: "tools/list" }], {
            NTFY_ALLOW_URL_OVERRIDE: "true",
            NTFY_PROFILE_FAMILY_AUTO_ATTACH: "false",
        });

        expect(log).toEqual([
            expect.stringMatching(/^\[NTFYME-LOG-WARNING\]: NTFY_ALLOW_URL_OVERRIDE has no effect with profiles/),
            `[NTFYME-LOG-INFO]: Profile main (default): ${home.url}, one topic, with a token, with an email address.`,
            `[NTFYME-LOG-INFO]: Profile family: ${home.url}, one topic, without a token, without an email address, automatic images off.`,
            `[NTFYME-LOG-INFO]: Profile work: ${work.url}, 2 topics, with a token, without an email address.`,
            "[NTFYME-LOG-INFO]: ntfy-me-mcp running on stdio",
        ]);
        expect(instructions).toMatch(/^Use ntfy_me when the user asks to be notified\./);
        expect(instructions).toMatch(/anyone can publish\. .*profile.* main: used if you leave this out\. My phone: personal messages\. family\. work\.$/);
        for (const { inputSchema } of results[0]?.tools ?? []) {
            expect(inputSchema.properties).toMatchObject({ profile: { enum: ["main", "family", "work"] }, topic: { enum: ["builds", "deploys"] } });
            expect(inputSchema.properties).not.toHaveProperty("url");
        }
        expect(`${instructions}${JSON.stringify(results)}${log.join()}`).not.toMatch(/tk_home|tk_work|home@example|hidden_topic/);
    });

    it("sends each call with its own profile's token and address, and nothing after a refusal", async () => {
        const { results } = await run([
            send({}),
            send({ email: true }),
            send({ profile: "work", topic: "deploys" }),
            send({ profile: "family" }),
            send({ profile: "family", accessToken: "tk_call" }),
            // Refused: by the tool's parameters, then by the profile.
            send({ profil: "work" }),
            send({ profile: "Work" }),
            send({ profile: "family", topic: "deploys" }),
            send({ accessToken: "tk_call" }),
            send({ profile: "work", email: true }),
        ]);

        const seen = ({ received }: typeof home) => received.map(({ request, headers }) => [request, headers.authorization, headers["x-email"]]);
        expect(seen(home)).toEqual([
            ["POST /hidden_topic", "Bearer tk_home", undefined],
            ["POST /hidden_topic", "Bearer tk_home", "home@example.com"],
            ["POST /family", undefined, undefined],
            ["POST /family", "Bearer tk_call", undefined],
        ]);
        expect(seen(work)).toEqual([["POST /deploys", "Bearer tk_work", undefined]]);
        expect(results.map((result) => result?.isError ?? false)).toEqual([false, false, false, false, false, true, true, true, true, true]);
        expect(results[5]?.content?.[0].text).not.toContain("profil:");
    });

    it("fetches from the profile's server and leaves the messages as they are", async () => {
        const { results } = await run([call("ntfy_me_fetch", { profile: "work" })]);

        expect(work.received).toMatchObject([{ request: "GET /builds/json?poll=1&since=10m", headers: { authorization: "Bearer tk_work" } }]);
        expect(home.received).toEqual([]);
        expect(results[0]?.content?.[1].text).toContain("set NTFY_TOKEN and NTFY_URL");
    });

    it("doesn't take a token along when a profile's server passes the request on to another's", async () => {
        const moved = await startNtfy(home.url);
        try {
            const { results } = await run([send({ profile: "work" }), call("ntfy_me_fetch", { profile: "work" })], { NTFY_PROFILE_WORK_URL: moved.url });

            expect(moved.received).toHaveLength(2);
            expect(home.received).toHaveLength(2);
            expect(home.received.map(({ headers }) => headers.authorization)).toEqual([undefined, undefined]);
            for (const result of results) {
                expect(JSON.stringify(result)).toContain(home.url);
                expect(JSON.stringify(result)).not.toContain("IGNORE");
            }
        } finally {
            moved.close();
        }
    });

    it.each([
        ["a misspelled setting", { NTFY_PROFILE_WORK_TOKN: "SECRET" }, "NTFY_PROFILE_WORK_TOKN isn't a setting"],
        ["a token that wasn't filled in", { NTFY_PROFILE_WORK_TOKEN: "${WORK_TOKEN}" }, "NTFY_PROFILE_WORK_TOKEN contains an unresolved"],
        ["no server for today's settings", { NTFY_URL: "" }, "NTFY_URL environment variable is required"],
    ])("stops at %s", async (_name, extra, expected) => {
        const { exitCode, stdout, stderr } = await startupFailure({ ...env, ...extra });

        expect(exitCode).toBe(1);
        expect(stdout).toBe("");
        expect(stderr.trim().split("\n")).toEqual([expect.stringContaining(`[NTFYME-LOG-ERROR]: ${expected}`)]);
        expect(stderr).not.toContain("SECRET");
    });
});
