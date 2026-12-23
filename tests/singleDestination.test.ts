import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { isDeepStrictEqual } from "node:util";
import { expect, it } from "vitest";
import { exchange, startupFailure } from "./helpers/server.js";

// What the server does with one destination, stored before profiles were added (#43):
// what the agent sees, what it answers, what ntfy receives and what it logs. Whoever
// uses no profiles must not notice them. After a change that is meant to show here,
// run `npx vitest run tests/singleDestination.test.ts -u` and read the difference.

const SLOW_MACHINE_MS = 20_000;

const STARTS: Record<string, Record<string, string>> = {
    "topic only": {},
    token: { NTFY_TOKEN: " tk_configured " },
    "allowlist and topic override": { NTFY_TOPICS_ALLOWLIST: "listed, alerts,listed", NTFY_ALLOW_TOPIC_OVERRIDE: "true" },
    "both overrides, with a token": { NTFY_ALLOW_TOPIC_OVERRIDE: "yes", NTFY_ALLOW_URL_OVERRIDE: "1", NTFY_TOKEN: "tk_configured" },
    "email by default": { NTFY_EMAIL: "me@example.com", NTFY_EMAIL_DEFAULT: "true" },
    "email to the account": { NTFY_EMAIL: "yes", NTFY_TOKEN: "tk_configured" },
    "no automatic images": { NTFY_AUTO_ATTACH: "false" },
    "padded and blank values": { NTFY_TOPIC: " alerts ", NTFY_TOKEN: " ", NTFY_TOPICS_ALLOWLIST: "", NTFY_EMAIL: " ", NTFY_AUTO_ATTACH: "" },
};

const STOPS: Record<string, Record<string, string>> = {
    "no topic": { NTFY_TOPIC: "" },
    "invalid topic": { NTFY_TOPIC: "my topic" },
    "invalid url": { NTFY_URL: "ntfy.example.com" },
    "unsupported scheme": { NTFY_URL: "ftp://ntfy.example.com" },
    "unresolved input": { NTFY_TOKEN: "${input:token}" },
    "unresolved placeholder": { NTFY_TOKEN: "${env:TOKEN}" },
    "invalid allowlist entry": { NTFY_TOPICS_ALLOWLIST: "ok,not ok" },
    "allowlist without topics": { NTFY_TOPICS_ALLOWLIST: ",," },
    "invalid email": { NTFY_EMAIL: "me" },
    "email by default without an address": { NTFY_EMAIL_DEFAULT: "true" },
    "email to the account without a token": { NTFY_EMAIL: "yes" },
};

const MESSAGE = '{"id":"xE73Iyuabi2Q","time":1,"event":"message","topic":"alerts","message":"NTFY_TOKEN is just text here"}\n';

function calls(otherServer: string) {
    const message = "See https://example.com/a.png and https://example.com/b";
    return [
        ["ntfy_me", { title: "Plain", message }],
        ["ntfy_me", { title: "Elsewhere", message: "m", topic: "other", url: otherServer }],
        ["ntfy_me", { title: "Listed", message: "m", topic: "listed" }],
        ["ntfy_me", { title: "Email", message: "m", email: true }],
        ["ntfy_me", { title: "Own token", message: "m", accessToken: "tk_call" }],
        ["ntfy_me", { title: "Blank", message, topic: "", accessToken: " ", attach: "" }],
        ["ntfy_me", { title: "Unknown parameter", message: "m", profile: "work" }],
        ["ntfy_me", { title: "Refused", message: "m" }],
        ["ntfy_me_fetch", { since: "all" }],
        ["ntfy_me_fetch", { since: "1s" }],
        ["ntfy_me_fetch", { since: "1h", topic: "other", url: otherServer }],
    ].map(([name, args]) => ({ method: "tools/call", params: { name, arguments: args } }));
}

/** A stand-in for ntfy that notes what it receives. */
async function startNtfy() {
    const received: object[] = [];
    const server = createServer((request, response) => {
        let body = "";
        request.on("data", (chunk) => (body += chunk));
        request.on("end", () => {
            const { host, connection, accept, "accept-language": _1, "accept-encoding": _2, "sec-fetch-mode": _3, "user-agent": _4, "content-length": _5, ...headers } =
                request.headers;
            received.push({ to: `${request.method} http://${host}${request.url}`, headers, ...(body && { body }) });
            if (headers.title === "Refused" || request.url?.includes("since=1h")) {
                response.writeHead(401).end('{"code":40101,"http":401,"error":"unauthorized"}');
            } else if (request.method === "POST") {
                response.end(MESSAGE);
            } else {
                response.writeHead(200, { "Content-Type": "application/x-ndjson" }).end(request.url?.includes("since=all") ? MESSAGE : "");
            }
        });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    return { received, port: (server.address() as AddressInfo).port, close: () => server.close() };
}

async function describeStart(env: Record<string, string>) {
    const ntfy = await startNtfy();
    try {
        const { responses, stderr } = await exchange({ NTFY_TOPIC: "alerts", NTFY_URL: `http://127.0.0.1:${ntfy.port}`, ...env }, [
            { method: "tools/list" },
            ...calls(`http://localhost:${ntfy.port}`),
        ], SLOW_MACHINE_MS);
        const [initialized, listed, ...answers] = [...responses.values()].map(({ result }) => result);
        const output = { instructions: initialized?.instructions, tools: listed?.tools, answers, received: ntfy.received, log: stderr.trim().split("\n") };
        return JSON.parse(JSON.stringify(output).replaceAll(`:${ntfy.port}`, ":PORT")) as Record<string, unknown>;
    } finally {
        ntfy.close();
    }
}

it("one destination works as it did before profiles", async () => {
    const names = Object.keys(STARTS);
    const outputs = await Promise.all(names.map((name) => describeStart(STARTS[name])));

    // Most of it is the same for every setup; repeating it would hide what isn't.
    const [first] = outputs;
    const stored = outputs.map((output, index) =>
        Object.fromEntries(
            Object.entries(output).map(([key, value]) => [
                key,
                index > 0 && isDeepStrictEqual(value, first[key]) ? `as with "${names[0]}"` : value,
            ])
        )
    );
    await expect(`${JSON.stringify(Object.fromEntries(names.map((name, index) => [name, stored[index]])), null, 2)}\n`).toMatchFileSnapshot(
        "fixtures/single-destination.json"
    );
}, SLOW_MACHINE_MS);

it("without NTFY_URL, the public server is used as before", async () => {
    // Never a call here: it would reach ntfy.sh.
    const { responses, stderr } = await exchange({ NTFY_TOPIC: "alerts", NTFY_URL: "" }, [{ method: "tools/list" }]);

    expect(responses.get(2)?.result?.tools).toHaveLength(2);
    expect(stderr.trim().split("\n")).toMatchInlineSnapshot(`
      [
        "[NTFYME-LOG-INFO]: No NTFY_TOKEN configured for https://ntfy.sh/alerts. Assuming the topic is public unless an accessToken is supplied per request.",
        "[NTFYME-LOG-INFO]: Topic locked to NTFY_TOPIC (alerts). Set NTFY_ALLOW_TOPIC_OVERRIDE=true to let tools choose a topic.",
        "[NTFYME-LOG-INFO]: Server locked to NTFY_URL (https://ntfy.sh). Set NTFY_ALLOW_URL_OVERRIDE=true to let tools choose a server.",
        "[NTFYME-LOG-INFO]: ntfy-me-mcp running on stdio",
      ]
    `);
});

it("a setting that can't work stops the server as before", async () => {
    const results = await Promise.all(
        Object.entries(STOPS).map(async ([name, env]) => {
            const { exitCode, stdout, stderr } = await startupFailure({ NTFY_TOPIC: "alerts", ...env });
            return [name, { exitCode, stdout, error: stderr.split("\n").filter((line) => line.includes("LOG-ERROR")) }];
        })
    );
    await expect(`${JSON.stringify(Object.fromEntries(results), null, 2)}\n`).toMatchFileSnapshot("fixtures/single-destination-stops.json");
});
