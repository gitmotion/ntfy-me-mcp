import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { validateNtfyTopic } from "../src/utils/validation.js";

const root = new URL("../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");

interface ServerConfig {
    command: string;
    args: string[];
    env: Record<string, string>;
}

interface Setting {
    type: string;
    required?: boolean;
    sensitive?: boolean;
    default?: string;
}

const readme = read("README.md");
const packageJson = JSON.parse(read("package.json")) as { name: string; scripts: Record<string, string> };

/** The link behind one of the README's install buttons. */
const button = (name: string) => new URL(readme.split(`[![Install in ${name}](`)[1].split("](")[1].split(")\n")[0]);

const vscodeConfig = () => {
    const link = button("VS Code").searchParams.get("url") ?? "";
    const { name, ...config } = JSON.parse(decodeURIComponent(link.replace(/^vscode:mcp\/install\?/, ""))) as ServerConfig & { name: string };
    return { name, config };
};

const cursorConfig = () => {
    const { searchParams } = button("Grok Build (formerly Cursor)");
    const config = JSON.parse(Buffer.from(searchParams.get("config") ?? "", "base64").toString()) as ServerConfig;
    return { name: searchParams.get("name"), config };
};

const plugin = JSON.parse(read("plugins/ntfy-me/.claude-plugin/plugin.json")) as {
    name: string;
    userConfig: Record<string, Setting>;
    mcpServers: Record<string, ServerConfig>;
};

const bundle = JSON.parse(read("mcpb/manifest.json")) as {
    server: { entry_point: string; mcp_config: ServerConfig };
    user_config: Record<string, Setting>;
};

describe("one-click installs (#81)", () => {
    it.each([
        ["VS Code", vscodeConfig],
        ["Grok Build (formerly Cursor)", cursorConfig],
    ])("the %s button adds the published server, with a topic to fill in and no token", (_name, decode) => {
        expect(decode()).toEqual({
            name: "ntfy-me-mcp",
            config: {
                command: "npx",
                args: ["-y", packageJson.name],
                env: { NTFY_TOPIC: "<your-topic>", NTFY_URL: "https://ntfy.sh" },
            },
        });
    });

    it("uses https links, because GitHub removes any other kind", () => {
        expect(button("VS Code").href).toMatch(/^https:\/\/vscode\.dev\/redirect\?url=vscode%3Amcp%2Finstall%3F/);
        expect(button("Grok Build (formerly Cursor)").href).toMatch(/^https:\/\/cursor\.com\/install-mcp\?/);
    });

    it("the placeholder isn't a valid topic, so the server doesn't start until it is replaced", () => {
        expect(() => validateNtfyTopic("<your-topic>")).toThrow();
        expect(readme).toContain("Until `<your-topic>` is replaced, the server doesn't start.");
    });

    // Someone who forgets to replace a topic that is valid would share it with everyone who did the same.
    it.each([
        ["README.md", ["<your-topic>"]],
        [".env.example", ["<your-topic>"]],
        ["skills/ntfy-me-setup/SKILL.md", ["<your-topic>"]],
        // The second is only for checking that the image runs.
        ["docker/README.md", ["<your-topic>", "test"]],
    ])("every example in %s has that placeholder", (path, expected) => {
        const topics = [...read(path).matchAll(/NTFY_TOPIC"?(?:=| = |: )"?([\w<&;>-]+)/g)].map(([, topic]) =>
            topic.replace("&lt;", "<").replace("&gt;", ">")
        );

        expect([...new Set(topics)].sort()).toEqual(expected);
    });

    it.each(["README.md", "docker/README.md", "skills/ntfy-me-setup/SKILL.md"])("no example in %s contains a token", (path) => {
        const tokens = [...read(path).matchAll(/NTFY_TOKEN"?(?:=| = |: )"?([^\s"'`<|]+)/g)].map(([, token]) => token);

        expect(tokens).not.toEqual([]);
        expect(tokens.filter((token) => !/^(?:\$?\{[\w:-]+\}|your-access-token)$/.test(token))).toEqual([]);
    });

    it.each([
        ["README.md", /<code>((?:claude|codex) mcp add .*?)<\/code>|`((?:claude|codex) mcp add .*?)`/g],
        ["skills/ntfy-me-setup/SKILL.md", /^((?:claude|codex) mcp add .*)$/gm],
    ])("every command in %s names the ntfy server, so nobody's own server is left out by accident", (path, command) => {
        const commands = [...read(path).matchAll(command)].map(([, first, second]) => first ?? second);

        expect(commands.length).toBeGreaterThan(1);
        expect(commands.filter((line) => !line.includes("NTFY_URL=https://ntfy.sh"))).toEqual([]);
    });

    it("the Claude Desktop button downloads the file that the release workflow attaches", () => {
        const { href } = button("Claude Desktop");
        const file = href.split("/").at(-1) ?? "";

        expect(href).toBe(`https://github.com/gitmotion/ntfy-me-mcp/releases/latest/download/${file}`);
        expect(packageJson.scripts.bundle).toBe("node mcpb/build.mjs");
        expect(read("mcpb/build.mjs")).toContain(`join(root, "${file}")`);
        expect(read(".github/workflows/publish-mcpb.yml")).toContain(`gh release upload "$TAG" ${file} `);
    });

    it.each([
        ["Claude Code plugin", plugin.mcpServers["ntfy-me-mcp"], plugin.userConfig],
        ["Claude Desktop bundle", bundle.server.mcp_config, bundle.user_config],
    ])("the %s asks for the topic, and treats the token as a secret", (_name, server, settings) => {
        expect(server.env).toEqual({
            NTFY_TOPIC: "${user_config.topic}",
            NTFY_URL: "${user_config.url}",
            NTFY_TOKEN: "${user_config.token}",
        });
        expect(Object.keys(settings).sort()).toEqual(["token", "topic", "url"]);
        expect(settings.topic).toMatchObject({ required: true });
        expect(settings.topic).not.toHaveProperty("default");
        expect(settings.url.default).toBe("https://ntfy.sh");
        expect(settings.token.sensitive).toBe(true);
        expect(settings.token.required ?? false).toBe(false);
    });

    it("the bundle has a default for every optional setting", () => {
        // Claude Desktop passes an empty setting without one as the text ${user_config.…},
        // and the server refuses to start with that as its token.
        for (const [name, setting] of Object.entries(bundle.user_config)) {
            expect("default" in setting, name).toBe(!setting.required);
        }
    });

    it("the marketplace lists the plugin, which starts the published server", () => {
        const { name, plugins } = JSON.parse(read(".claude-plugin/marketplace.json")) as {
            name: string;
            plugins: Array<{ name: string; source: string }>;
        };

        expect(plugins).toEqual([expect.objectContaining({ name: plugin.name, source: "./plugins/ntfy-me" })]);
        expect(existsSync(new URL(`${plugins[0].source}/.claude-plugin/plugin.json`, root))).toBe(true);
        expect(plugin.mcpServers["ntfy-me-mcp"]).toMatchObject({ command: "npx", args: ["-y", packageJson.name] });
        expect(readme).toContain(`/plugin install ${plugin.name} --marketplace gitmotion/${name}\``);
    });

    // A copy, because Windows checks out a symlink as a text file. ntfy-me-ask isn't in the
    // plugin: it's only safe on an access-controlled topic.
    it("the plugin includes the ntfy-me skill as it is in skills/", () => {
        expect(read("plugins/ntfy-me/skills/ntfy-me/SKILL.md")).toBe(read("skills/ntfy-me/SKILL.md"));
        expect(existsSync(new URL("plugins/ntfy-me/skills/ntfy-me-ask", root))).toBe(false);
    });
});
