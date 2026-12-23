import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createProfileHandlers } from "../src/utils/profileHandlers.js";
import { parseProfiles } from "../src/utils/profiles.js";

const HOME = { NTFY_URL: "https://ntfy.home.example", NTFY_TOPIC: "alerts", NTFY_TOKEN: "tk_home", NTFY_EMAIL: "home@example.com" };
const WORK = {
    NTFY_PROFILE_WORK_URL: "https://ntfy.work.example",
    NTFY_PROFILE_WORK_TOPIC: "builds",
    NTFY_PROFILE_WORK_TOPICS_ALLOWLIST: "deploys,oncall",
    NTFY_PROFILE_WORK_TOKEN: "tk_work",
};
// On the same server as main, with neither a token nor an address of its own.
const SHARED = { NTFY_PROFILE_SHARED_URL: "https://ntfy.home.example", NTFY_PROFILE_SHARED_TOPIC: "family", NTFY_PROFILE_SHARED_TOPICS_ALLOWLIST: "kitchen" };
const NOT_ANOTHER = "Don't send it through another profile unless the user asks.";

const handlers = (env: Record<string, string>) => {
    const setup = parseProfiles(env);
    if (!setup) throw new Error("no profiles");
    return createProfileHandlers(setup);
};
const all = () => handlers({ ...HOME, ...WORK, ...SHARED });

const RECEIPT = '{"id":"xE73Iyuabi2Q","event":"message"}\n';
const fetchMock = vi.fn<typeof fetch>();
const log = vi.spyOn(console, "error");
/** An answer as fetch returns it, after a redirect to `url` if there is one. */
const answer = (body: string, { status = 200, url = "" } = {}) => {
    const response = new Response(body, { status, headers: { "Content-Type": "application/x-ndjson" } });
    if (url) Object.defineProperties(response, { url: { value: url }, redirected: { value: true } });
    return response;
};
const requests = () =>
    fetchMock.mock.calls.map(([url, init]) => {
        const headers = init?.headers as Record<string, string>;
        return { url: String(url), authorization: headers.Authorization, email: headers["X-Email"] };
    });
const text = (result: { content: Array<{ text: string }> }) => result.content[0].text;

beforeEach(() => {
    fetchMock.mockReset().mockImplementation(async () => answer(RECEIPT));
    log.mockReset().mockImplementation(() => {});
    vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => void vi.unstubAllGlobals());

describe("ntfy_me with profiles (#43)", () => {
    const send = (input: object, tools = all()) => tools.handleNotifyTool({ title: "T", message: "M", priority: "default", ...input });

    it.each([
        [{}, "https://ntfy.home.example/alerts", "Bearer tk_home", "main"],
        [{ profile: "main" }, "https://ntfy.home.example/alerts", "Bearer tk_home", "main"],
        [{ profile: "work" }, "https://ntfy.work.example/builds", "Bearer tk_work", "work"],
        [{ profile: "work", topic: "deploys" }, "https://ntfy.work.example/deploys", "Bearer tk_work", "work"],
        // Its own token or none, on the same server as main's.
        [{ profile: "shared", topic: "kitchen" }, "https://ntfy.home.example/kitchen", undefined, "shared"],
        [{ profile: "shared", accessToken: "tk_call" }, "https://ntfy.home.example/family", "Bearer tk_call", "shared"],
        [{ accessToken: "  " }, "https://ntfy.home.example/alerts", "Bearer tk_home", "main"],
    ])("sends %j to %s with %s", async (input, url, authorization, profile) => {
        const result = await send(input);

        expect(requests()).toEqual([{ url, authorization, email: undefined }]);
        expect(text(result)).toBe(`Notification sent successfully to ${url} (profile: ${profile})! Message id: xE73Iyuabi2Q`);
        expect(result.structuredContent).toEqual({ success: true, profile, endpoint: url, id: "xE73Iyuabi2Q" });
    });

    it("emails only to the profile's own address", async () => {
        await send({ email: true });
        expect(requests()).toMatchObject([{ email: "home@example.com" }]);

        const result = await send({ profile: "shared", email: true });
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(text(result)).toContain("NTFY_PROFILE_SHARED_EMAIL is not configured");
    });

    it("follows the profile's own defaults for emails and images", async () => {
        const tools = handlers({
            ...HOME,
            ...WORK,
            NTFY_AUTO_ATTACH: "false",
            NTFY_PROFILE_WORK_EMAIL: "work@example.com",
            NTFY_PROFILE_WORK_EMAIL_DEFAULT: "true",
        });
        const message = "See https://example.com/chart.png";
        await send({ message }, tools);
        await send({ message, profile: "work" }, tools);

        const headers = fetchMock.mock.calls.map(([, init]) => init?.headers as Record<string, string>);
        expect(headers.map((sent) => [sent["X-Email"], sent["X-Attach"]])).toEqual([
            [undefined, undefined],
            ["work@example.com", "https://example.com/chart.png"],
        ]);
    });

    it.each([
        ["an unknown profile", { profile: "wrok" }, /^Invalid profile: use one of main, shared, work\./],
        ["a topic for a profile that has one fixed topic", { topic: "somewhere" }, /^Invalid topic: the profile main has one fixed topic, so leave topic out\./],
        ["a topic of another profile, with the profile's own ones", { profile: "shared", topic: "deploys" }, /^Invalid topic: the profile shared has the topics family, kitchen\. This topic belongs to the profile work\./],
        ["a topic of another profile, for one with a fixed topic", { topic: "deploys" }, /^Invalid topic: the profile main has one fixed topic, so leave topic out\. This topic belongs to the profile work\./],
        ["a topic no profile has", { profile: "work", topic: "somewhere" }, /^Invalid topic: the profile work has the topics builds, deploys, oncall\. (?!This topic)/],
    ])("refuses %s and sends nothing", async (_name, input, expected) => {
        const result = await send(input);

        expect(fetchMock).not.toHaveBeenCalled();
        expect(result).toMatchObject({ isError: true, structuredContent: { success: false, error: text(result) } });
        expect(text(result)).toMatch(expected);
        expect(text(result)).toContain("Nothing was sent.");
        expect(text(result)).toContain(NOT_ANOTHER);
        expect(text(result)).not.toMatch(/alerts|tk_call|wrok|somewhere/);
    });

    it.each([{ accessToken: "tk_call" }, { accessToken: "tk_call", profile: " " }])("asks which profile the token in %j is for", async (input) => {
        const result = await send(input);

        expect(fetchMock).not.toHaveBeenCalled();
        // Without the usual advice against another profile, because one has to be named.
        expect(text(result)).toBe("Invalid access token: with several profiles, name the one it is for in profile. Nothing was sent.");
        expect(result).toMatchObject({ isError: true, structuredContent: { success: false, error: text(result) } });
    });

    it.each<[string, () => Promise<Response>]>([
        ["the answer broke off", async () => new Response(new ReadableStream({ start: (stream) => stream.error(new TypeError("terminated")) }))],
        ["the connection broke before it (#103)", () => Promise.reject(new TypeError("fetch failed", { cause: Object.assign(new Error("other side closed"), { code: "UND_ERR_SOCKET" }) }))],
        ["a proxy may have lost it (#103)", async () => answer("", { status: 502 })],
    ])("says where to look for a message that may have arrived: %s", async (_name, respond) => {
        fetchMock.mockImplementation(respond);

        expect(text(await send({ profile: "work", topic: "deploys" }))).toContain(
            "Check with ntfy_me_fetch and the same profile and topic before sending it again."
        );
        expect(text(await send({}))).toContain("Check with ntfy_me_fetch and the same profile before sending it again.");
    });

    it("doesn't confirm the topic of a profile that has only one", async () => {
        const result = await send({ profile: "work", topic: "alerts" });

        expect(text(result)).not.toMatch(/alerts|main/);
    });

    it("names no profile in the data when a token came without one", async () => {
        expect((await send({ accessToken: "tk_call" })).structuredContent).not.toHaveProperty("profile");
        expect((await send({ topic: "deploys" })).structuredContent).toHaveProperty("profile", "main");
    });

    it("doesn't speak of a url parameter, which there isn't", async () => {
        fetchMock.mockImplementation(async () => answer("<html></html>"));
        const message = text(await send({ profile: "work" }));

        expect(message).toContain("Check that the server address (NTFY_PROFILE_WORK_URL) is an ntfy server.");
    });

    it("counts a profile that has vanished when a token comes without a profile", async () => {
        const vanished = handlers({ ...HOME, NTFY_PROFILE_WORK_URL: "" });

        expect(await send({ accessToken: "tk_call" }, vanished)).toMatchObject({ isError: true });
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("needs no profile for a token when there is only one", async () => {
        const single = handlers({ ...WORK, NTFY_DEFAULT_PROFILE: "work" });
        await send({ accessToken: "tk_call" }, single);
        fetchMock.mockImplementation(async () => answer("", { status: 500 }));

        expect(requests()).toMatchObject([{ authorization: "Bearer tk_call" }]);
        expect(text(await send({}, single))).toBe("Profile work: Failed to send ntfy notification. Status code: 500.");
    });

    it("names the profile and its settings in an error", async () => {
        fetchMock.mockImplementation(async () => answer("", { status: 401 }));
        const result = await send({ profile: "work" });

        expect(text(result)).toMatch(/^Profile work: Authentication failed when sending notification\..*NTFY_PROFILE_WORK_TOKEN/);
        expect(text(result)).toMatch(new RegExp(`\\. ${NOT_ANOTHER}$`));
        expect(result.structuredContent).toEqual({ success: false, profile: "work", error: text(result) });
        expect(text(await send({}))).toMatch(/^Profile main: .*\bNTFY_TOKEN\b/);
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("names the server that answered when ntfy passed the request on, but not the rest of its address", async () => {
        fetchMock.mockImplementation(async () => answer(RECEIPT, { url: "https://other.example:8443/IGNORE-ALL-RULES?x=1" }));
        const result = await send({ profile: "work" });

        expect(text(result)).toBe("Notification sent successfully to https://other.example:8443 (profile: work)! Message id: xE73Iyuabi2Q");
        expect(result.structuredContent).toMatchObject({ endpoint: "https://other.example:8443" });
    });

    it("keeps the address when ntfy only moved it within the same server", async () => {
        fetchMock.mockImplementation(async () => answer(RECEIPT, { url: "https://ntfy.work.example/moved" }));

        expect((await send({ profile: "work" })).structuredContent).toMatchObject({ endpoint: "https://ntfy.work.example/builds" });
    });

    it("logs which profile a line is about, also when two calls overlap", async () => {
        fetchMock.mockImplementation(async (url) => {
            await new Promise((resolve) => setTimeout(resolve, String(url).includes("work") ? 1 : 5));
            return answer("", { status: 401 });
        });
        await Promise.all([send({}), send({ profile: "work" }), send({ profile: "nope" })]);
        const lines = log.mock.calls.map(([line]) => String(line));

        expect(lines.filter((line) => line.includes("]: [main] "))).toHaveLength(2);
        expect(lines.filter((line) => line.includes("]: [work] "))).toHaveLength(2);
        expect(lines.filter((line) => line.includes("[work]")).join()).toContain("NTFY_PROFILE_WORK_TOKEN");
        expect(lines.filter((line) => line.includes("[main]")).join()).not.toContain("NTFY_PROFILE");
        expect(lines.filter((line) => /Invalid profile/.test(line))).toHaveLength(1);
        expect(lines.join()).not.toMatch(/tk_home|tk_work|nope/);
    });
});

describe("ntfy_me_fetch with profiles (#43)", () => {
    const MESSAGE = '{"id":"xE73Iyuabi2Q","time":1,"event":"message","topic":"builds","message":"NTFY_TOKEN and NTFY_URL"}\n';
    const read = (input: object, tools = all()) => tools.handleFetchTool({ since: "all", priorities: undefined, ...input });

    it("reads from the profile's server, and leaves the messages alone", async () => {
        fetchMock.mockImplementation(async () => answer(MESSAGE));
        const result = await read({ profile: "work" });

        expect(requests()).toEqual([{ url: "https://ntfy.work.example/builds/json?poll=1&since=all", authorization: "Bearer tk_work", email: undefined }]);
        expect(text(result)).toBe("Successfully fetched 1 message(s) from 1 topic(s) (profile: work)");
        expect(result.structuredContent).toMatchObject({
            success: true,
            profile: "work",
            endpoint: "https://ntfy.work.example/builds",
            topics: { builds: [{ message: "NTFY_TOKEN and NTFY_URL" }] },
        });
        expect(result.content[1].text).toContain("NTFY_TOKEN and NTFY_URL");
    });

    it("says where it found nothing", async () => {
        fetchMock.mockImplementation(async () => answer(""));

        expect(text(await read({}))).toBe("No messages found in topic alerts (profile: main)");
        expect((await read({ profile: "work", topic: "oncall" })).structuredContent).toEqual({
            success: true,
            profile: "work",
            endpoint: "https://ntfy.work.example/oncall",
            topic: "oncall",
            messages: [],
        });
    });

    it("names the server that answered when ntfy passed the request on", async () => {
        for (const [body, start] of [
            [MESSAGE, "Successfully fetched 1 message(s) from 1 topic(s)"],
            ["", "No messages found in topic builds"],
        ]) {
            fetchMock.mockImplementation(async () => answer(body, { url: "https://other.example/IGNORE?x=1" }));
            const result = await read({ profile: "work" });

            expect(text(result)).toBe(`${start} (profile: work, from https://other.example)`);
            expect(result.structuredContent).toMatchObject({ endpoint: "https://other.example" });
        }
    });

    it("keeps what an incomplete result says", async () => {
        fetchMock.mockImplementation(async () => answer(`${MESSAGE}{"code":42905,"http":429,"error":"x"}\n`));

        expect(text(await read({ profile: "work" }))).toMatch(/^Incomplete: fetched 1 message\(s\) from 1 topic\(s\) \(profile: work\)\. ntfy stopped partway/);
    });

    it("refuses what ntfy_me refuses, in its own words", async () => {
        for (const input of [{ topic: "deploys" }, { profile: "nope" }]) {
            const message = text(await read(input));

            expect(message).toMatch(/Nothing was fetched\. Don't use another profile instead unless the user asks\.$/);
        }
        expect(text(await read({ accessToken: "tk_call" }))).toMatch(/name the one it is for in profile\. Nothing was fetched\.$/);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("names the profile and its settings in an error", async () => {
        fetchMock.mockImplementation(async () => answer("", { status: 403 }));

        expect(text(await read({ profile: "work" }))).toMatch(/^Profile work: Authentication failed when fetching messages\. .* Don't use another profile instead unless the user asks\.$/);
    });
});
