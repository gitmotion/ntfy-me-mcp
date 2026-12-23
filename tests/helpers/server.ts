import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Starts the compiled server and talks to it like an MCP client. CI runs
// `npm run build` before `npm test`.
const entry = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "build", "index.js");

export type JsonRpcResponse = {
    id: number;
    result?: {
        tools?: Array<{ name: string; inputSchema: { properties: Record<string, { enum?: string[]; type?: string; anyOf?: unknown }> } }>;
        isError?: boolean;
        content?: Array<{ text: string }>;
        instructions?: string;
    };
};

export function spawnServer(extraEnv: Record<string, string>) {
    // An empty folder, so that no .env can change the settings.
    const cwd = mkdtempSync(join(tmpdir(), "ntfy-me-test-"));
    const child = spawn(process.execPath, [entry], {
        cwd,
        env: {
            PATH: process.env.PATH,
            NTFY_TOPIC: "tool_list_probe",
            NTFY_URL: "http://127.0.0.1:9",
            NTFY_ALLOW_TOPIC_OVERRIDE: "false",
            NTFY_ALLOW_URL_OVERRIDE: "false",
            ...extraEnv,
        },
        stdio: ["pipe", "pipe", "pipe"],
    });
    child.once("close", () => rmSync(cwd, { recursive: true, force: true }));
    return child;
}

/**
 * Initializes an MCP session, sends `requests` one after the other (ids from 2), and
 * returns the responses by id (1 is the answer to initialize) and the server's log.
 * The default limit is shorter than vitest's, so that a failure shows the log.
 */
export async function exchange(
    extraEnv: Record<string, string>,
    requests: Array<{ method: string; params?: object }>,
    limitMs = 4000
) {
    const child = spawnServer(extraEnv);
    const closed = new Promise<void>((resolve) => child.once("close", () => resolve()));
    let stderr = "";
    child.stderr.on("data", (chunk) => (stderr += chunk));
    const responses = new Map<number, JsonRpcResponse>();

    try {
        await new Promise<void>((resolve, reject) => {
            let buffer = "";
            const timer = setTimeout(() => reject(new Error(`missing JSON-RPC responses: ${stderr}`)), limitMs);
            const send = (message: object) => child.stdin.write(`${JSON.stringify(message)}\n`);
            child.stdout.on("data", (chunk) => {
                buffer += chunk;
                const lines = buffer.split("\n");
                buffer = lines.pop() ?? "";
                for (const line of lines.filter(Boolean)) {
                    const message = JSON.parse(line) as JsonRpcResponse;
                    if (typeof message.id !== "number") continue; // a notification
                    responses.set(message.id, message);
                    if (message.id === 1) {
                        send({ jsonrpc: "2.0", method: "notifications/initialized" });
                    }
                    // Request n has the id n + 2.
                    const next = requests.at(message.id - 1);
                    if (next) {
                        send({ jsonrpc: "2.0", id: message.id + 1, ...next });
                    } else {
                        clearTimeout(timer);
                        resolve();
                    }
                }
            });
            send({
                jsonrpc: "2.0",
                id: 1,
                method: "initialize",
                params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "0" } },
            });
        });
    } finally {
        child.kill();
        // Read stderr only after the pipes close, so log lines written just
        // before the last response can't be missed.
        await closed;
    }

    return { responses, stderr };
}

// For configurations that should stop the server before it starts serving.
export async function startupFailure(extraEnv: Record<string, string>) {
    const child = spawnServer(extraEnv);
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));

    const exitCode = await new Promise<number | null>((resolve) => {
        const timer = setTimeout(() => {
            child.kill();
            resolve(null);
        }, 4000);
        child.once("close", (code) => {
            clearTimeout(timer);
            resolve(code);
        });
    });

    return { exitCode, stdout, stderr };
}
