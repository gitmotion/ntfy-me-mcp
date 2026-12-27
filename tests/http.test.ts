import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { expect, it } from "vitest";
import { httpSettings } from "../src/http.js";
import { spawnServer } from "./helpers/server.js";

const settings = { MCP_TRANSPORT: "streamable-http", MCP_AUTH_TOKEN: "a".repeat(40) };

it("defaults to stdio and rejects invalid listener settings", () => {
    expect(httpSettings({})).toBeUndefined();
    expect(httpSettings(settings)).toMatchObject({ host: "127.0.0.1", port: 3000 });
    for (const invalid of [{ MCP_PORT: "65536" }, { MCP_HOST: "?" }, { MCP_AUTH_TOKEN: "" }, { MCP_TRANSPORT: "http" }]) {
        expect(() => httpSettings({ ...settings, ...invalid })).toThrow();
    }
});

it("isolates HTTP clients and sends only ntfy credentials upstream", async () => {
    const auth: Array<string | undefined> = [];
    const local = createServer((req, res) => {
        auth.push(req.headers.authorization);
        req.resume();
        res.writeHead(200, { "Content-Type": "application/x-ndjson" })
            .end('{"id":"xE73Iyuabi2Q","time":1,"event":"message","topic":"test","message":"ok"}\n');
    });
    const listen = async (server: typeof local) => {
        server.listen(0, "127.0.0.1");
        await once(server, "listening");
        return (server.address() as AddressInfo).port;
    };
    const probe = createServer();
    const port = await listen(probe);
    probe.close();
    await once(probe, "close");
    const child = spawnServer({
        ...settings, MCP_PORT: String(port), NTFY_URL: "http://127.0.0.1:" + await listen(local),
        NTFY_TOPIC: "test", NTFY_TOKEN: "tk_local",
    });
    const url = new URL("http://127.0.0.1:" + port + "/mcp");
    const headers = { Authorization: "Bearer " + settings.MCP_AUTH_TOKEN };
    const client = new Client({ name: "test", version: "1" });
    try {
        for await (const line of child.stderr.iterator({ destroyOnReturn: false })) {
            if (line.toString().includes("running on Streamable HTTP")) break;
        }
        expect((await fetch(url)).status).toBe(401);
        expect((await fetch(url, { headers })).status).toBe(405);
        expect((await fetch(url, { headers: { ...headers, Origin: "https://example.org" } })).status).toBe(403);
        expect((await fetch(new URL("/", url))).status).toBe(404);
        await client.connect(new StreamableHTTPClientTransport(url, { requestInit: { headers } }));
        expect((await client.listTools()).tools.map(t => t.name)).toEqual(["ntfy_me", "ntfy_me_fetch"]);
        const results = await Promise.all([
            client.callTool({ name: "ntfy_me", arguments: { title: "test", message: "ok" } }),
            client.callTool({ name: "ntfy_me_fetch", arguments: {} }),
        ]);
        for (const result of results) expect(result.isError).toBeFalsy();
        expect(auth).toEqual(["Bearer tk_local", "Bearer tk_local"]);
    } finally {
        await client.close();
        child.kill();
        local.close();
    }
});
