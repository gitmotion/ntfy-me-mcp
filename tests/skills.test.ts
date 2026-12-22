import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fetchToolInputSchema } from "../src/schemas/fetchTool.schema.js";
import { notifyToolInputSchema } from "../src/schemas/notifyTool.schema.js";
import { NTFY_PRIORITIES } from "../src/schemas/ntfyPriority.schema.js";

const root = new URL("../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");

const skills = readdirSync(new URL("skills/", root)).map((directory) => {
    const content = read(`skills/${directory}/SKILL.md`);
    const [, frontmatter = "", body = ""] = content.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/) ?? [];
    const fields = Object.fromEntries(
        frontmatter.split("\n").map((line) => {
            const [, key = line, value = ""] = line.match(/^([a-z-]+): (.*)$/) ?? [];
            return [key, value];
        })
    );
    const examples = [...body.matchAll(/```json\n([\s\S]*?)```/g)].map(([, json]) => JSON.parse(json) as object);

    return { directory, body, fields, examples };
});

const bodyOf = (name: string) => skills.find(({ directory }) => directory === name)?.body ?? "";

// An MCP client's config file; every other JSON example is a tool call.
const isClientConfig = (example: object) => "mcpServers" in example || "servers" in example;

describe("Agent Skills (#44)", () => {
    it("ships the three skills, and the README lists each one", () => {
        expect(skills.map(({ directory }) => directory).sort()).toEqual(["ntfy-me", "ntfy-me-ask", "ntfy-me-setup"]);
        for (const { directory } of skills) {
            expect(read("README.md")).toContain(`](skills/${directory}/SKILL.md)`);
        }
    });

    // https://agentskills.io/specification
    it.each(skills)("$directory follows the Agent Skills spec", ({ directory, fields, body }) => {
        expect(Object.keys(fields).sort()).toEqual(["description", "name"]);
        expect(fields.name).toBe(directory);
        expect(fields.name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
        expect(fields.name.length).toBeLessThanOrEqual(64);
        expect(fields.description.length).toBeGreaterThan(0);
        expect(fields.description.length).toBeLessThanOrEqual(1024);
        // Either would end or break an unquoted YAML value.
        expect(fields.description).not.toMatch(/: | #|^["'[{>|*&!%@`]/);
        expect(body.split("\n").length).toBeLessThan(500);
    });

    it.each(skills)("every tool call shown in $directory is one the tools accept", ({ examples }) => {
        const calls = examples.filter((example) => !isClientConfig(example));

        expect(calls.length).toBeGreaterThan(0);
        for (const call of calls) {
            const schema = "title" in call ? notifyToolInputSchema : fetchToolInputSchema;
            const { error } = schema.strict().safeParse(call);

            expect(error?.issues, JSON.stringify(call)).toBeUndefined();
        }
    });

    it("the core skill explains every ntfy_me parameter", () => {
        const explained = new Set([...bodyOf("ntfy-me").matchAll(/`([a-zA-Z]+)`/g)].map(([, name]) => name));

        expect(Object.keys(notifyToolInputSchema.shape).filter((name) => !explained.has(name))).toEqual([]);
    });

    it("the core skill's priority table lists exactly the accepted values", () => {
        const listed = [...bodyOf("ntfy-me").matchAll(/^\| `([^`]+)` \|/gm)].map(([, name]) => name);

        // The table's header row names the parameter itself.
        expect(listed).toEqual(["priority", ...NTFY_PRIORITIES]);
    });

    it("skills only name settings the server reads", () => {
        const settings = new Set(read(".env.example").match(/^NTFY_[A-Z_]+/gm));
        const named = skills.flatMap(({ body }) => body.match(/\bNTFY_[A-Z_]+\b/g) ?? []);

        expect(named.filter((name) => !settings.has(name))).toEqual([]);
    });
});
