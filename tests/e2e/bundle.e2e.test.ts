import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";
import { callTool, connect, pollTopic, uniqueTopic } from "./helpers.js";

const root = join(import.meta.dirname, "..", "..");
const readJson = (...path: string[]): unknown => JSON.parse(readFileSync(join(...path), "utf8"));

interface Manifest {
    version: string;
    server: { mcp_config: { args: string[]; env: Record<string, string> } };
    tools: Array<{ name: string }>;
    user_config: Record<string, { default?: string }>;
}

describe("the Claude Desktop bundle (#81)", () => {
    let directory: string;
    let manifest: Manifest;

    beforeAll(() => {
        directory = mkdtempSync(join(tmpdir(), "ntfy-me-bundle-"));
        const file = join(directory, "ntfy-me-mcp.mcpb");

        execFileSync("node", [join(root, "mcpb", "build.mjs"), file], { stdio: "pipe" });
        execFileSync("unzip", ["-q", file, "-d", join(directory, "bundle")]);
        manifest = readJson(directory, "bundle", "manifest.json") as Manifest;
    });

    afterAll(() => rmSync(directory, { recursive: true, force: true }));

    it("starts the way Claude Desktop starts it, and sends to the topic from the settings form", async () => {
        const url = inject("ntfyUrl");
        const topic = uniqueTopic("bundle");
        // What someone fills in for an open topic: no token.
        const settings: Record<string, string> = { topic, url };
        const fill = (text: string) =>
            text
                .replaceAll("${__dirname}", join(directory, "bundle"))
                .replace(/\$\{user_config\.(\w+)\}/g, (placeholder, key: string) => settings[key] ?? manifest.user_config[key].default ?? placeholder);
        const { args, env } = manifest.server.mcp_config;

        const session = await connect(
            Object.fromEntries(Object.entries(env).map(([name, value]) => [name, fill(value)])),
            args.map(fill)
        );
        try {
            const { tools } = await session.client.listTools();
            const result = await callTool(session, "ntfy_me", { title: "From the bundle", message: "It works" });

            expect(tools.map(({ name }) => name)).toEqual(manifest.tools.map(({ name }) => name));
            expect(result.isError).toBeFalsy();
            expect(await pollTopic(url, topic)).toEqual([expect.objectContaining({ title: "From the bundle", message: "It works" })]);
            expect(session.client.getServerVersion()?.version).toBe(manifest.version);
        } finally {
            await session.close();
        }
    });

    it("has the version from package.json, which the release sets", () => {
        expect(manifest.version).toBe((readJson(root, "package.json") as { version: string }).version);
    });
});
