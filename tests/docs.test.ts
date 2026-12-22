import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const root = new URL("../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");

const source = readdirSync(new URL("src/", root), { recursive: true, encoding: "utf8" })
    .filter((path) => path.endsWith(".ts"))
    .map((path) => read(`src/${path}`))
    .join("\n");
const envVars = [...new Set([...source.matchAll(/process\.env(?:\.|\[["'])(NTFY_[A-Z_]+)/g)].map(([, name]) => name))];

describe("docs stay in step with the code (#61)", () => {
    it("finds the env vars the server reads", () => {
        expect(envVars).toEqual(expect.arrayContaining(["NTFY_TOPIC", "NTFY_URL", "NTFY_TOKEN"]));
    });

    it.each([
        ["README.md", /^\| `(NTFY_[A-Z_]+)` \|/gm],
        ["docker/README.md", /^\| `(NTFY_[A-Z_]+)` \|/gm],
        [".env.example", /^(NTFY_[A-Z_]+)=/gm],
    ])("%s has an entry for exactly the env vars the server reads", (path, entry) => {
        const documented = [...read(path).matchAll(entry)].map(([, name]) => name);

        expect(documented.sort()).toEqual([...envVars].sort());
    });

    it("publishes docker/README.md, which fits Docker Hub's 25,000-byte limit", () => {
        expect(read(".github/workflows/publish-docker.yml")).toContain("readme-filepath: ./docker/README.md\n");
        expect(Buffer.byteLength(read("docker/README.md"))).toBeLessThan(25_000);
    });
});
