import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const envVars = [...new Set(read("src/index.ts").match(/(?<=process\.env\.)NTFY_[A-Z_]+/g) ?? [])];

describe("docs stay in step with the code (#61)", () => {
    it("finds the env vars the server reads", () => {
        expect(envVars).toEqual(expect.arrayContaining(["NTFY_TOPIC", "NTFY_URL", "NTFY_TOKEN"]));
    });

    it.each(["README.md", "docker/README.md", ".env.example"])("%s documents every env var", (path) => {
        const documented = new Set(read(path).match(/\bNTFY_[A-Z_]+\b/g) ?? []);

        expect(envVars.filter((name) => !documented.has(name))).toEqual([]);
    });

    it("keeps docker/README.md under Docker Hub's 25,000-byte limit", () => {
        expect(Buffer.byteLength(read("docker/README.md"))).toBeLessThan(25_000);
    });
});
