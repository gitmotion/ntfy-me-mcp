import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DESTINATION_SETTINGS, parseProfiles } from "../src/utils/profiles.js";

const root = new URL("../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");

const source = readdirSync(new URL("src/", root), { recursive: true, encoding: "utf8" })
    .filter((path) => path.endsWith(".ts"))
    .map((path) => read(`src/${path}`))
    .join("\n");
// A destination's settings are read through a typed list, the others by their name.
const envReads = [...source.matchAll(/\benv(?:\.|\[["'])(NTFY_[A-Z_]+)/g)].map(([, name]) => name);
const envVars = [...new Set([...DESTINATION_SETTINGS.map((name) => `NTFY_${name}`), ...envReads])];

describe("docs stay in step with the code (#61)", () => {
    it("finds the env vars the server reads", () => {
        expect(envVars).toEqual(expect.arrayContaining(["NTFY_TOPIC", "NTFY_URL", "NTFY_TOKEN"]));
        // A read in another form, such as destructuring, would go unnoticed. Of the six other uses,
        // three decide whether the settings come from the environment or from ./.env, and two
        // hand them to readDestination and parseProfiles. One reads HTTP settings before dotenv.
        expect(source.match(/process\.env\b(?!\.NTFY_)/g)).toHaveLength(6);
    });

    it.each([
        ["README.md", /^\| `(NTFY_[A-Z_]+)` \|/gm],
        ["docker/README.md", /^\| `(NTFY_[A-Z_]+)` \|/gm],
        [".env.example", /^(?:# )?(NTFY_(?!PROFILE_)[A-Z_]+)=/gm],
        ["Dockerfile", /^# - (NTFY_[A-Z_]+):/gm],
    ])("%s has an entry for exactly the env vars the server reads", (path, entry) => {
        const documented = [...read(path).matchAll(entry)].map(([, name]) => name);

        expect(documented.sort()).toEqual([...envVars].sort());
    });

    describe("smithery.yaml", () => {
        const commandFunction = () => {
            const [, code] = /commandFunction:\n.*?\|-?\n(.*?)\n {2}\w/s.exec(read("smithery.yaml")) ?? [];
            if (!code) throw new Error("commandFunction not found in smithery.yaml");
            return code.trim();
        };
        const toCommand = (config: object) =>
            (new Function(`return ${commandFunction()}`)() as (config: object) => { env: Record<string, string> })(config);

        it("has a form field for everything the command uses, and leaves images on", () => {
            const [, form = ""] = /^ {4}properties:\n(.*?)^ {2}\w/ms.exec(read("smithery.yaml")) ?? [];
            const fields = [...form.matchAll(/^ {6}(\w+):$/gm)].map(([, name]) => name);
            const used = [...commandFunction().matchAll(/config\.(\w+)/g)].map(([, name]) => name);

            expect(fields.sort()).toEqual([...new Set(used)].sort());
            expect(form).toMatch(/^ {6}autoAttach:\n {8}type: boolean\n {8}default: true$/m);
        });

        // Its form can't hold a list of unknown length, so it has no profiles.
        it("can set every env var the server reads for one destination", () => {
            const { env } = toCommand({
                topic: "t",
                url: "https://ntfy.example.com",
                token: "x",
                topicsAllowlist: "a",
                allowTopicOverride: true,
                allowUrlOverride: true,
                email: "yes",
                emailDefault: true,
                autoAttach: false,
            });

            expect(Object.keys(env).sort()).toEqual(envVars.filter((name) => !["NTFY_DESCRIPTION", "NTFY_DEFAULT_PROFILE"].includes(name)).sort());
            expect(env).toMatchObject({ NTFY_EMAIL_DEFAULT: "true", NTFY_AUTO_ATTACH: "false" });
        });

        it("leaves out what the form leaves out, so the server's defaults apply", () => {
            expect(toCommand({ topic: "t" }).env).toEqual({ NTFY_TOPIC: "t" });
            expect(toCommand({ topic: "t", emailDefault: false, autoAttach: true }).env).toEqual({ NTFY_TOPIC: "t" });
        });
    });

    // Someone copies these into a config file, and most clients reject comments there.
    it.each(["README.md", "docker/README.md", "skills/ntfy-me-setup/SKILL.md"])("%s has only JSON examples that parse", (path) => {
        const text = read(path);
        const examples = [
            ...[...text.matchAll(/^```jsonc?\n(.*?)^```/gms)].map(([, example]) => example),
            // Examples of a call for people, with unquoted keys, aren't meant to be JSON.
            ...[...text.matchAll(/<pre><code>(\{(?!\s*title:).*?)<\/code><\/pre>/gs)].map(([, example]) => example),
        ];

        expect(examples).not.toEqual([]);
        for (const example of examples) {
            expect(() => JSON.parse(example), example).not.toThrow();
        }
    });

    it("the README's example of profiles works, and logs what it says", () => {
        const section = read("README.md").split("### Profiles: several places to send to")[1].split("\n### ")[0];
        const example = JSON.parse(/^```json\n(.*?)^```/ms.exec(section)?.[1] ?? "") as { mcpServers: Record<string, { env: Record<string, string> }> };
        const { env } = example.mcpServers["ntfy-me-mcp"];
        const setup = parseProfiles({ ...env, NTFY_TOPIC: "alerts", NTFY_PROFILE_WORK_TOKEN: "tk_work" });

        expect(setup?.warnings).toEqual([]);
        expect(setup?.profiles.map(({ name, url, allowedTopics, token }) => [name, url, allowedTopics.length || 1, Boolean(token)])).toEqual([
            ["main", "https://ntfy.home.example", 1, false],
            ["work", "https://ntfy.work.example", 3, true],
        ]);
        expect(section).toContain("Profile main (default): https://ntfy.home.example, one topic, without a token,");
        expect(section).toContain("Profile work: https://ntfy.work.example, 3 topics, with a token,");
        // Every setting of a profile is in the table.
        for (const name of DESTINATION_SETTINGS) {
            expect(section).toMatch(new RegExp(`\\| \`.*_${name}\`.* \\|`));
        }
    });

    it("every link inside the README leads to a section", () => {
        const readme = read("README.md");
        const slugs = [...readme.replace(/^```.*?^```/gms, "").matchAll(/^#{1,6} (.+)$/gm)].map(([, heading]) =>
            heading
                .replace(/<[^>]+>/g, "")
                .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
                .trim()
                .toLowerCase()
                .replace(/[^\p{L}\p{N}_\- ]/gu, "")
                .replaceAll(" ", "-")
        );
        // GitHub numbers repeated headings: example-usage, example-usage-1.
        const sections = slugs.map((slug, index) => {
            const earlier = slugs.slice(0, index).filter((other) => other === slug).length;
            return earlier ? `${slug}-${earlier}` : slug;
        });
        const targets = [...sections, ...[...readme.matchAll(/<a id="([^"]+)"/g)].map(([, id]) => id)];
        const links = [...readme.matchAll(/(?:\]\(|href=")#([^)"]+)/g)].map(([, link]) => link);

        expect(links.length).toBeGreaterThan(20);
        expect(links.filter((link) => !targets.includes(link))).toEqual([]);
        // Older versions of the setup skill and of the README link here.
        expect(targets).toContain("secure-token-handling-vscode");
    });

    it("publishes docker/README.md, which fits Docker Hub's 25,000-byte limit", () => {
        expect(read(".github/workflows/publish-docker.yml")).toMatch(
            /^ +readme-filepath: \.\/docker\/README\.md$/m
        );
        expect(Buffer.byteLength(read("docker/README.md"))).toBeLessThan(25_000);
    });
});
