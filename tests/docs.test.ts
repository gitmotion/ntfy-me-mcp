import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const root = new URL("../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");

const source = readdirSync(new URL("src/", root), { recursive: true, encoding: "utf8" })
    .filter((path) => path.endsWith(".ts"))
    .map((path) => read(`src/${path}`))
    .join("\n");
const envReads = [...source.matchAll(/process\.env(?:\.|\[["'])(NTFY_[A-Z_]+)/g)].map(([, name]) => name);
const envVars = [...new Set(envReads)];

describe("docs stay in step with the code (#61)", () => {
    it("finds the env vars the server reads", () => {
        expect(envVars).toEqual(expect.arrayContaining(["NTFY_TOPIC", "NTFY_URL", "NTFY_TOKEN"]));
        // A read in another form, such as destructuring, would go unnoticed. The three other
        // uses decide whether the settings come from the environment or from ./.env.
        expect(source.match(/process\.env\b/g)).toHaveLength(envReads.length + 3);
    });

    it.each([
        ["README.md", /^\| `(NTFY_[A-Z_]+)` \|/gm],
        ["docker/README.md", /^\| `(NTFY_[A-Z_]+)` \|/gm],
        [".env.example", /^(NTFY_[A-Z_]+)=/gm],
    ])("%s has an entry for exactly the env vars the server reads", (path, entry) => {
        const documented = [...read(path).matchAll(entry)].map(([, name]) => name);

        expect(documented.sort()).toEqual([...envVars].sort());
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

    it("publishes docker/README.md, which fits Docker Hub's 25,000-byte limit", () => {
        expect(read(".github/workflows/publish-docker.yml")).toMatch(
            /^ +readme-filepath: \.\/docker\/README\.md$/m
        );
        expect(Buffer.byteLength(read("docker/README.md"))).toBeLessThan(25_000);
    });
});
