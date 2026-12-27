import { timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { isIP } from "node:net";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { Logger, describeError } from "./utils/logger.js";
const logger = Logger.getInstance();
export function httpSettings(env) {
    const mode = env.MCP_TRANSPORT ?? "stdio";
    if (mode === "stdio")
        return;
    if (mode !== "streamable-http")
        throw new Error("Expected MCP_TRANSPORT=stdio or streamable-http.");
    const host = env.MCP_HOST ?? "127.0.0.1";
    const port = env.MCP_PORT ?? "3000";
    const token = env.MCP_AUTH_TOKEN;
    if (!isIP(host))
        throw new Error("MCP_HOST must be an IP address.");
    if (!/^[1-9]\d{0,4}$/.test(port) || Number(port) > 65535)
        throw new Error("Invalid MCP_PORT.");
    if (!token || !/^[a-zA-Z0-9._~+/-]{32,}=*$/.test(token)) {
        throw new Error("Set MCP_AUTH_TOKEN to a random bearer token of at least 32 characters.");
    }
    return { host, port: Number(port), authorization: Buffer.from("Bearer " + token) };
}
export function serveHttp({ host, port, authorization }, makeServer) {
    const listener = createServer(async (req, res) => {
        if (req.url !== "/mcp")
            return res.writeHead(404).end();
        // Server-to-server only. Never accept browser-originated requests.
        if (req.headers.origin !== undefined)
            return res.writeHead(403).end();
        const provided = Buffer.from(req.headers.authorization ?? "");
        if (provided.length !== authorization.length || !timingSafeEqual(provided, authorization)) {
            return res.writeHead(401, { "WWW-Authenticate": "Bearer" }).end();
        }
        if (req.method !== "POST")
            return res.writeHead(405, { Allow: "POST" }).end();
        try {
            // A transport owns its protocol callbacks. Concurrent requests must never share them.
            const server = makeServer();
            const transport = new StreamableHTTPServerTransport({
                sessionIdGenerator: undefined,
                enableJsonResponse: true,
            });
            res.once("close", () => void server.close().catch(err => logger.error(describeError(err))));
            await server.connect(transport);
            await transport.handleRequest(req, res);
        }
        catch (err) {
            logger.error(describeError(err));
            if (!res.headersSent)
                res.writeHead(500);
            res.end();
        }
    });
    listener.on("error", err => {
        logger.error(describeError(err));
        process.exitCode = 1;
    });
    return listener.listen(port, host, () => logger.info("ntfy-me-mcp running on Streamable HTTP at /mcp"));
}
