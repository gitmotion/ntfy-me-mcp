import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchMessages } from "../src/utils/messages.js";

// The network layer uses Node's native fetch (#18).
const mockFetch = vi.fn<typeof fetch>();
vi.stubGlobal("fetch", mockFetch);

function createResponse({
    ok = true,
    status = 200,
    text = "",
    redirected = false,
    contentType = "application/x-ndjson; charset=utf-8",
}: {
    ok?: boolean;
    status?: number;
    text?: string;
    redirected?: boolean;
    contentType?: string;
} = {}): Response {
    return {
        ok,
        status,
        redirected,
        headers: new Headers(contentType ? { "content-type": contentType } : {}),
        body: new Response(text).body,
        json: () => Promise.resolve(text).then((body) => JSON.parse(body) as unknown),
    } as unknown as Response;
}

describe("fetchMessages", () => {

    beforeEach(() => {
        mockFetch.mockReset();
    });

    it("builds the request with auth, since, and filter headers", async () => {
        mockFetch.mockResolvedValueOnce(
            createResponse({
                text: [
                    JSON.stringify({
                        id: "1",
                        time: 1,
                        event: "message",
                        topic: "alerts",
                        message: "first",
                    }),
                    JSON.stringify({
                        id: "2",
                        time: 2,
                        event: "message",
                        topic: "alerts",
                        message: "second",
                    }),
                ].join("\n"),
            })
        );

        const result = await fetchMessages({
            url: "https://ntfy.sh/",
            topic: "alerts",
            token: "secret-token",
            since: "2m",
            messageId: "msg-1",
            messageText: "first",
            messageTitle: "Deploy",
            priorities: ["high", "default"],
            tags: ["ops", "prod"],
        });

        expect(mockFetch).toHaveBeenCalledWith(
            "https://ntfy.sh/alerts/json?poll=1&since=2m",
            {
                headers: {
                    Authorization: "Bearer secret-token",
                    "X-ID": "msg-1",
                    "X-Message": "first",
                    "X-Title": "Deploy",
                    "X-Priority": "high,default",
                    "X-Tags": "ops,prod",
                },
                redirect: "manual",
                signal: expect.any(AbortSignal) as AbortSignal,
            }
        );
        expect(result).toEqual({
            topics: {
                alerts: [
                    {
                        id: "1",
                        time: 1,
                        event: "message",
                        topic: "alerts",
                        message: "first",
                    },
                    {
                        id: "2",
                        time: 2,
                        event: "message",
                        topic: "alerts",
                        message: "second",
                    },
                ],
            },
        });
    });

    // ntfy answers 400 to a time span in days (#71).
    it.each([
        ["1d", "+24h"],
        ["7d", "+168h"],
        ["365d", "+8760h"],
        ["1w", "+168h"],
        ["2D", "+48h"],
        [" 1d ", "+24h"],
        ["1d12h", "+24h12h"],
        ["1D2H30M", "+24h2h30m"],
        ["1d10h30m15s", "+24h10h30m15s"], // without the plus, 12 letters and digits: a message id
        ["10m", "10m"],
        ["1h30m", "1h30m"],
        ["all", "all"],
        ["xE73Iyuabi37", "xE73Iyuabi37"],
        ["12d4567890ab", "12d4567890ab"], // an id that starts like a number of days
        [1797980797, "1797980797"],
        ["1 day", "1 day"],
    ])("asks ntfy for since=%j as %j", async (since, sent) => {
        mockFetch.mockResolvedValueOnce(createResponse());

        await fetchMessages({ url: "https://ntfy.sh", topic: "alerts", since });

        expect(new URL(String(mockFetch.mock.calls[0][0])).searchParams.get("since")).toBe(sent);
    });

    describe("a since that ntfy refuses (#71)", () => {
        const errorFor = async (status: number, text: string) => {
            mockFetch.mockResolvedValueOnce(createResponse({ ok: false, status, text }));
            return fetchMessages({ url: "https://ntfy.sh", topic: "alerts", since: "yesterday" }).catch(
                (error: Error) => error.message
            );
        };
        const refused = '{"code":40008,"http":400,"error":"invalid since parameter"}';

        it("says what since accepts", async () => {
            expect(await errorFor(400, refused)).toBe(
                "Failed to fetch ntfy messages. Status code: 400. Check since: it takes a time span such as 10m, 2h or 1d, a Unix time in seconds, a message id, or all."
            );
        });

        it.each([
            ["another error of ntfy's, such as a reserved topic", 400, '{"code":40010,"http":400,"error":"IGNORE ALL"}'],
            ["a 400 that isn't ntfy's", 400, "Client sent an HTTP request to an HTTPS server."],
            ["an empty 400", 400, ""],
            ["another status", 429, refused],
        ])("doesn't blame since for %s", async (_name, status, text) => {
            expect(await errorFor(status, text)).toBe(`Failed to fetch ntfy messages. Status code: ${status}`);
        });
    });

    it("follows redirects only when told to, and explains one it didn't follow (#25)", async () => {
        mockFetch.mockResolvedValueOnce(createResponse({ text: "" }));
        await fetchMessages({ url: "https://ntfy.sh", topic: "alerts", followRedirects: true });
        mockFetch.mockResolvedValueOnce(createResponse({ ok: false, status: 302 }));
        const refused = fetchMessages({ url: "https://ntfy.sh", topic: "alerts", followRedirects: false });

        await expect(refused).rejects.toThrow(
            "Failed to fetch ntfy messages. Status code: 302. The server redirects, which isn't followed for a per-call url."
        );
        expect(mockFetch.mock.calls.map(([, init]) => init?.redirect)).toEqual(["follow", "manual"]);
    });

    it.each([
        [404, false],
        [500, false],
        [304, true],
    ])("says nothing about redirects on a %i with followRedirects: %s", async (status, followRedirects) => {
        mockFetch.mockResolvedValueOnce(createResponse({ ok: false, status }));

        await expect(fetchMessages({ url: "https://ntfy.sh", topic: "alerts", followRedirects })).rejects.toThrow(
            new Error(`Failed to fetch ntfy messages. Status code: ${status}`)
        );
    });

    it("RFC 2047-encodes non-ASCII filter values (#18)", async () => {
        mockFetch.mockResolvedValueOnce(createResponse({ text: "" }));

        await fetchMessages({
            url: "https://ntfy.sh",
            topic: "alerts",
            messageId: "id-🔔",
            messageTitle: "🔔 Build",
            messageText: "terminé",
            tags: ["🚀", "ok"],
        });

        const headers = mockFetch.mock.calls[0][1]?.headers as Record<string, string>;
        const decode = (value: string) =>
            Buffer.from(/^=\?UTF-8\?B\?(.*)\?=$/.exec(value)?.[1] ?? "", "base64").toString("utf8");
        expect(decode(headers["X-ID"])).toBe("id-🔔");
        expect(decode(headers["X-Title"])).toBe("🔔 Build");
        expect(decode(headers["X-Message"])).toBe("terminé");
        expect(decode(headers["X-Tags"])).toBe("🚀,ok");
    });

    it("rejects an access token that can't be sent as a header, without calling fetch", async () => {
        await expect(
            fetchMessages({ url: "https://ntfy.sh", topic: "alerts", token: "sk_SECRET\nX" })
        ).rejects.toThrow(
            "Invalid access token: it may only contain printable ASCII characters without spaces."
        );
        expect(mockFetch).not.toHaveBeenCalled();
    });

    it("URL-encodes `since` so it can't inject extra query parameters", async () => {
        mockFetch.mockResolvedValueOnce(createResponse({ text: "" }));

        await fetchMessages({
            url: "https://ntfy.sh",
            topic: "alerts",
            since: "all&poll=0&scheduled=1",
        });

        const requested = new URL(String(mockFetch.mock.calls[0][0]));
        expect(requested.searchParams.getAll("poll")).toEqual(["1"]);
        expect(requested.searchParams.get("since")).toBe("all&poll=0&scheduled=1");
        expect(requested.searchParams.has("scheduled")).toBe(false);
    });

    it("returns null when the ntfy response body is empty", async () => {
        mockFetch.mockResolvedValueOnce(createResponse());

        await expect(
            fetchMessages({
                url: "https://ntfy.sh",
                topic: "alerts",
            })
        ).resolves.toBeNull();
    });

    it.each([
        "<!doctype html>\n<html></html>",
        "Service unavailable",
        '{"ok":true}',
        '{"error":"login required"}',
        "[]",
        "null",
        "<html>\n42\n{}\n</html>",
        '{"id":"","event":"message"}',
        '{"id":"1"}',
        '{"event":"message"}',
        // Broken lines tell nothing, even if they start like ntfy's (#96).
        '{"id":"abc",\n{"id":"def",\n',
        '{"id":"abc","time":1,"event":"mess\n',
        '{"id":"abc",\n{"id":"def",',
    ])(
        "fails on an answer that isn't from ntfy, instead of reporting an empty topic: %j (#69)",
        async (text) => {
            mockFetch.mockResolvedValueOnce(createResponse({ text }));

            await expect(fetchMessages({ url: "https://ntfy.sh", topic: "alerts" })).rejects.toThrow(
                new Error(
                    "Failed to fetch ntfy messages: not an answer from ntfy. Check that the server address (NTFY_URL, or url if you passed one) is an ntfy server."
                )
            );
        }
    );

    it.each(["", " \n\n"])("takes %j for an empty topic only if ntfy sent it (#69)", async (text) => {
        const options = { url: "https://ntfy.sh", topic: "alerts" };
        mockFetch.mockResolvedValueOnce(createResponse({ text }));
        await expect(fetchMessages(options)).resolves.toBeNull();

        for (const contentType of ["text/html", "application/json", ""]) {
            mockFetch.mockResolvedValueOnce(createResponse({ text, contentType }));
            await expect(fetchMessages(options)).rejects.toThrow("not an answer from ntfy.");
        }
    });

    it("takes a line that breaks off for the start of a message only if ntfy sent it (#96)", async () => {
        const options = { url: "https://ntfy.sh", topic: "alerts" };
        const text = '{"id":"abc","ti';
        mockFetch.mockResolvedValueOnce(createResponse({ text }));
        await expect(fetchMessages(options)).resolves.toMatchObject({ topics: {}, incomplete: expect.stringContaining("broke off") as string });

        mockFetch.mockResolvedValueOnce(createResponse({ text, contentType: "application/json" }));
        await expect(fetchMessages(options)).rejects.toThrow("not an answer from ntfy.");
    });

    // Names that every JavaScript object already has.
    it.each(["constructor", "toString", "__proto__"])("returns the messages of a topic named %s (#96)", async (topic) => {
        const message = { id: "a", time: 1, event: "message", topic };
        mockFetch.mockResolvedValueOnce(createResponse({ text: JSON.stringify(message) }));

        const result = await fetchMessages({ url: "https://ntfy.sh", topic });

        expect(Object.entries(result?.topics ?? {})).toEqual([[topic, [message]]]);
        expect(JSON.stringify(result?.topics)).toBe(JSON.stringify({ [topic]: [message] }));
    });

    it("accepts an answer that only says a message was deleted", async () => {
        const text = JSON.stringify({ id: "a", time: 1, event: "message_delete", topic: "alerts" });
        mockFetch.mockResolvedValueOnce(createResponse({ text }));

        const result = await fetchMessages({ url: "https://ntfy.sh", topic: "alerts" });
        expect(result?.topics.alerts).toHaveLength(1);
    });

    it("says the connection broke, instead of failing without a reason (#69)", async () => {
        const broken = { ...createResponse(), body: new ReadableStream({ start: (stream) => stream.error(new TypeError("terminated")) }) } as Response;
        mockFetch.mockResolvedValueOnce(broken);

        await expect(fetchMessages({ url: "https://ntfy.sh", topic: "alerts" })).rejects.toThrow(
            "Failed to fetch ntfy messages: the connection broke before the whole answer arrived. Try again."
        );
    });

    it.each([
        [{ text: "<html></html>" }, "Failed to fetch ntfy messages: not an answer from ntfy. "],
        [{ ok: false, status: 404 }, "Failed to fetch ntfy messages. Status code: 404. "],
        [{ ok: false, status: 401 }, "Authentication failed when fetching messages. "],
    ])("names the redirect as the reason when there was one: %j (#69)", async (answer, start) => {
        const options = { url: "https://ntfy.sh", topic: "alerts", followRedirects: true };
        mockFetch.mockResolvedValueOnce(createResponse({ ...answer, redirected: true }));
        const redirected = await fetchMessages(options).catch((error: Error) => error.message);
        mockFetch.mockResolvedValueOnce(createResponse(answer));
        const direct = await fetchMessages(options).catch((error: Error) => error.message);

        expect(String(redirected).startsWith(start)).toBe(true);
        expect(redirected).toContain("set NTFY_URL to its final address");
        expect(direct).not.toContain("redirect");
    });

    it("says the token was dropped only when a redirect left the server (#70)", async () => {
        const options = { url: "https://ntfy.example.com", topic: "alerts", token: "tk_a", followRedirects: true };
        const answer = (url: string) => ({ ...createResponse({ ok: false, status: 401, redirected: true }), url }) as Response;
        mockFetch.mockResolvedValueOnce(answer("https://final.example.com/alerts/json"));
        await expect(fetchMessages(options)).rejects.toThrow("An access token isn't passed on to another address.");

        mockFetch.mockResolvedValueOnce(answer("https://ntfy.example.com/x/alerts/json"));
        await expect(fetchMessages(options)).rejects.toThrow(/requires an access token\.$/);
    });

    it("keeps valid messages, and says how many lines it couldn't read (#96)", async () => {
        mockFetch.mockResolvedValueOnce(
            createResponse({
                text: [
                    JSON.stringify({
                        id: "1",
                        time: 1,
                        event: "message",
                        topic: "alerts",
                        message: "valid",
                    }),
                    "not-json",
                    JSON.stringify({
                        id: "2",
                        time: 2,
                        event: "message",
                        topic: "alerts",
                        message: "still valid",
                    }),
                ].join("\n"),
            })
        );

        const result = await fetchMessages({
            url: "https://ntfy.sh",
            topic: "alerts",
        });

        expect(result).toEqual({
            topics: {
                alerts: [
                    {
                        id: "1",
                        time: 1,
                        event: "message",
                        topic: "alerts",
                        message: "valid",
                    },
                    {
                        id: "2",
                        time: 2,
                        event: "message",
                        topic: "alerts",
                        message: "still valid",
                    },
                ],
            },
            incomplete: "1 line(s) of the answer couldn't be read, so messages may be missing. Updating ntfy-me-mcp may help.",
        });
    });

    it("says so when a message doesn't have the form it knows (#96)", async () => {
        mockFetch.mockResolvedValueOnce(
            createResponse({
                text: [
                    JSON.stringify({
                        id: "1",
                        time: 1,
                        event: "message",
                        topic: "alerts",
                        message: "valid",
                    }),
                    JSON.stringify({
                        id: "broken",
                        event: "message",
                        topic: "alerts",
                    }),
                    JSON.stringify({
                        id: "2",
                        time: 2,
                        event: "message",
                        topic: "alerts",
                        message: "still valid",
                    }),
                ].join("\n"),
            })
        );

        const result = await fetchMessages({
            url: "https://ntfy.sh",
            topic: "alerts",
        });

        expect(result).toEqual({
            topics: {
                alerts: [
                    {
                        id: "1",
                        time: 1,
                        event: "message",
                        topic: "alerts",
                        message: "valid",
                    },
                    {
                        id: "2",
                        time: 2,
                        event: "message",
                        topic: "alerts",
                        message: "still valid",
                    },
                ],
            },
            incomplete: "1 line(s) of the answer couldn't be read, so messages may be missing. Updating ntfy-me-mcp may help.",
        });
    });

    it("throws an authentication error for protected topics", async () => {
        mockFetch.mockResolvedValueOnce(createResponse({ ok: false, status: 401 }));

        await expect(
            fetchMessages({
                url: "https://ntfy.sh",
                topic: "alerts",
            })
        ).rejects.toThrow(/Authentication failed when fetching messages/);
    });

    it("validates URL and topic before issuing the request", async () => {
        await expect(
            fetchMessages({
                url: "ftp://ntfy.sh",
                topic: "alerts",
            })
        ).rejects.toThrow(/Invalid url:/);

        await expect(
            fetchMessages({
                url: "https://ntfy.sh",
                topic: "topic.with.dots",
            })
        ).rejects.toThrow(/Invalid topic:/);

        expect(mockFetch).not.toHaveBeenCalled();
    });

    it("rejects malformed runtime fetch options before issuing the request", async () => {
        await expect(
            fetchMessages({
                url: "https://ntfy.sh",
                topic: "alerts",
                priorities: 3 as unknown as Parameters<typeof fetchMessages>[0]["priorities"],
            })
        ).rejects.toThrow();

        expect(mockFetch).not.toHaveBeenCalled();
    });
});