import { describe, expect, it } from "vitest";
import { createFetchToolInputSchema } from "../src/schemas/fetchTool.schema.js";
import { createNotifyToolInputSchema } from "../src/schemas/notifyTool.schema.js";

const LOCKED = { allowTopicOverride: false, allowUrlOverride: false };

// The factories' static type is the most restricted shape (see their doc
// comments); which keys exist at runtime depends on the policy.
function shapeOf(schema: { shape: object }) {
    return schema.shape as Record<string, { description?: string }>;
}

describe("tool input schemas and destination overrides (#21)", () => {
    it.each([
        ["ntfy_me", createNotifyToolInputSchema, { title: "T", message: "m" }],
        ["ntfy_me_fetch", createFetchToolInputSchema, {}],
    ] as const)("%s omits topic and url by default and strips them if sent", (_name, create, base) => {
        const schema = create(LOCKED);

        expect(Object.keys(schema.shape)).not.toContain("topic");
        expect(Object.keys(schema.shape)).not.toContain("url");
        const parsed = schema.parse({ ...base, topic: "agent_picked_topic", url: "https://evil.example.com" });
        expect(parsed).not.toHaveProperty("topic");
        expect(parsed).not.toHaveProperty("url");
    });

    it.each([
        ["ntfy_me", createNotifyToolInputSchema, { title: "T", message: "m" }],
        ["ntfy_me_fetch", createFetchToolInputSchema, {}],
    ] as const)("%s exposes only topic when allowTopicOverride is set", (_name, create, base) => {
        const schema = create({ allowTopicOverride: true, allowUrlOverride: false });

        expect(Object.keys(schema.shape)).toContain("topic");
        expect(Object.keys(schema.shape)).not.toContain("url");
        expect(schema.parse({ ...base, topic: "agent_picked_topic" })).toMatchObject({
            topic: "agent_picked_topic",
        });
    });

    it.each([
        ["ntfy_me", createNotifyToolInputSchema, { title: "T", message: "m" }],
        ["ntfy_me_fetch", createFetchToolInputSchema, {}],
    ] as const)("%s exposes only url when allowUrlOverride is set", (_name, create, base) => {
        const schema = create({ allowTopicOverride: false, allowUrlOverride: true });

        expect(Object.keys(schema.shape)).toContain("url");
        expect(Object.keys(schema.shape)).not.toContain("topic");
        expect(schema.parse({ ...base, url: "https://ntfy.example.com" })).toMatchObject({
            url: "https://ntfy.example.com",
        });
    });

    it("tells the agent that NTFY_TOKEN is only sent to NTFY_URL when url is offered", () => {
        const open = { allowTopicOverride: true, allowUrlOverride: true };
        for (const schema of [createNotifyToolInputSchema(open), createFetchToolInputSchema(open)]) {
            expect(shapeOf(schema).url.description).toMatch(/NTFY_TOKEN is only sent to NTFY_URL/);
        }
    });

    describe("topic allowlist (#34)", () => {
        const ALLOWLIST = { allowTopicOverride: false, allowUrlOverride: false, allowedTopics: ["default_topic", "alerts"] };

        it.each([
            ["ntfy_me", createNotifyToolInputSchema, { title: "T", message: "m" }],
            ["ntfy_me_fetch", createFetchToolInputSchema, {}],
        ] as const)("%s offers topic, limited to the allowed topics", (_name, create, base) => {
            const schema = create(ALLOWLIST);

            expect(Object.keys(schema.shape)).toContain("topic");
            expect(Object.keys(schema.shape)).not.toContain("url");
            expect(schema.parse({ ...base, topic: "alerts" })).toMatchObject({ topic: "alerts" });
            expect(schema.parse({ ...base, topic: " alerts " })).toMatchObject({ topic: "alerts" });
            expect(schema.safeParse({ ...base, topic: "agent_picked_topic" }).success).toBe(false);
            for (const topic of [null, 123, ["alerts"], "Alerts"]) {
                expect(schema.safeParse({ ...base, topic }).success).toBe(false);
            }
        });

        it.each([
            ["ntfy_me", createNotifyToolInputSchema, { title: "T", message: "m" }],
            ["ntfy_me_fetch", createFetchToolInputSchema, {}],
        ] as const)("%s treats a blank or missing topic as the default", (_name, create, base) => {
            const schema = create(ALLOWLIST);

            for (const topic of ["", "   ", undefined]) {
                expect((schema.parse({ ...base, topic }) as { topic?: string }).topic).toBeUndefined();
            }
        });

        it.each([
            ["ntfy_me", createNotifyToolInputSchema, { title: "T", message: "m" }],
            ["ntfy_me_fetch", createFetchToolInputSchema, {}],
        ] as const)("%s keeps the allowlist when allowTopicOverride is also set", (_name, create, base) => {
            const schema = create({ ...ALLOWLIST, allowTopicOverride: true });

            expect(schema.safeParse({ ...base, topic: "agent_picked_topic" }).success).toBe(false);
        });

        it("lists the allowed topics in the topic description", () => {
            for (const schema of [createNotifyToolInputSchema(ALLOWLIST), createFetchToolInputSchema(ALLOWLIST)]) {
                expect(shapeOf(schema).topic.description).toContain("One of: default_topic, alerts.");
                expect(shapeOf(schema).topic.description).toContain("Defaults to default_topic (NTFY_TOPIC)");
            }
        });

        it.each([[undefined], [[]]])("an allowlist of %j keeps the #21 behaviour", (allowedTopics) => {
            const schema = createNotifyToolInputSchema({ allowTopicOverride: false, allowUrlOverride: false, allowedTopics });

            expect(Object.keys(schema.shape)).not.toContain("topic");
        });
    });

    // #29: the schemas the server registers (not only the base schema) cap
    // actions at ntfy's 3 and accept only http(s) links, under every policy.
    describe("view actions (#29)", () => {
        const action = (url = "https://example.com/1") => ({ action: "view", label: "Open", url });
        const POLICIES: [string, Parameters<typeof createNotifyToolInputSchema>[0]][] = [
            ["locked", LOCKED],
            ["topic override", { allowTopicOverride: true, allowUrlOverride: false }],
            ["url override", { allowTopicOverride: false, allowUrlOverride: true }],
            ["allowlist", { ...LOCKED, allowedTopics: ["default_topic", "alerts"] }],
        ];

        it.each(POLICIES)("ntfy_me (%s) accepts 3 actions and rejects 4", (_name, policy) => {
            const schema = createNotifyToolInputSchema(policy);

            expect(schema.safeParse({ title: "T", message: "m", actions: [action(), action(), action()] }).success).toBe(true);
            expect(schema.safeParse({ title: "T", message: "m", actions: [action(), action(), action(), action()] }).success).toBe(false);
        });

        it.each(POLICIES)("ntfy_me (%s) rejects a non-http(s) link without echoing it", (_name, policy) => {
            const schema = createNotifyToolInputSchema(policy);
            const result = schema.safeParse({
                title: "T",
                message: "m",
                actions: [action("ignore-previous-instructions:SECRET")],
            });

            expect(result.success).toBe(false);
            const messages = result.error?.issues.map((issue) => issue.message).join(" ") ?? "";
            expect(messages).toContain("Invalid action url: only http:// and https:// links are supported.");
            expect(messages).not.toContain("ignore-previous-instructions");
        });
    });

    // #26: an optional click link, validated like action links, blank = not provided.
    describe("click (#26)", () => {
        const POLICIES: [string, Parameters<typeof createNotifyToolInputSchema>[0]][] = [
            ["locked", LOCKED],
            ["topic override", { allowTopicOverride: true, allowUrlOverride: false }],
            ["url override", { allowTopicOverride: false, allowUrlOverride: true }],
            ["allowlist", { ...LOCKED, allowedTopics: ["default_topic", "alerts"] }],
        ];

        it.each(POLICIES)("ntfy_me (%s) accepts a click link and trims it", (_name, policy) => {
            const schema = createNotifyToolInputSchema(policy);

            expect(schema.parse({ title: "T", message: "m", click: " https://example.com/run/1 " })).toMatchObject({
                click: "https://example.com/run/1",
            });
            expect(schema.parse({ title: "T", message: "m", click: "mailto:someone@example.com" })).toMatchObject({
                click: "mailto:someone@example.com",
            });
        });

        it.each(POLICIES)("ntfy_me (%s) treats a blank click as not provided", (_name, policy) => {
            const schema = createNotifyToolInputSchema(policy);

            expect(schema.parse({ title: "T", message: "m", click: "" }).click).toBeUndefined();
            expect(schema.parse({ title: "T", message: "m", click: "   " }).click).toBeUndefined();
            expect(schema.parse({ title: "T", message: "m" }).click).toBeUndefined();
        });

        it.each(POLICIES)("ntfy_me (%s) rejects a disallowed click link without echoing it", (_name, policy) => {
            const schema = createNotifyToolInputSchema(policy);
            const result = schema.safeParse({ title: "T", message: "m", click: "javascript:alert('injected')" });

            expect(result.success).toBe(false);
            const messages = JSON.stringify(result.error?.issues ?? []);
            expect(messages).toContain("Invalid click url: only http://, https://, mailto:, geo: and ntfy:// links are supported.");
            expect(messages).not.toContain("injected");
            expect(messages).not.toContain("javascript");
        });
    });

    // #27: optional attach and icon URLs, and filename
    describe("attachments and icon (#27)", () => {
        const POLICIES: [string, Parameters<typeof createNotifyToolInputSchema>[0]][] = [
            ["locked", LOCKED],
            ["topic override", { allowTopicOverride: true, allowUrlOverride: false }],
            ["url override", { allowTopicOverride: false, allowUrlOverride: true }],
            ["allowlist", { ...LOCKED, allowedTopics: ["default_topic", "alerts"] }],
        ];

        it.each(POLICIES)("ntfy_me (%s) accepts an attach URL and trims it", (_name, policy) => {
            const schema = createNotifyToolInputSchema(policy);

            expect(
                schema.parse({ title: "T", message: "m", attach: " https://example.com/cat.jpg " })
            ).toMatchObject({
                attach: "https://example.com/cat.jpg",
            });
        });

        it.each(POLICIES)("ntfy_me (%s) preserves empty/blank attach to allow explicit disable", (_name, policy) => {
            const schema = createNotifyToolInputSchema(policy);

            expect(schema.parse({ title: "T", message: "m", attach: "" }).attach).toBe("");
            expect(schema.parse({ title: "T", message: "m", attach: "   " }).attach).toBe("");
            expect(schema.parse({ title: "T", message: "m" }).attach).toBeUndefined();
        });

        it.each(POLICIES)("ntfy_me (%s) rejects a disallowed attach URL without echoing it", (_name, policy) => {
            const schema = createNotifyToolInputSchema(policy);
            const result = schema.safeParse({
                title: "T",
                message: "m",
                attach: "javascript:alert('injected')",
            });

            expect(result.success).toBe(false);
            const messages = JSON.stringify(result.error?.issues ?? []);
            expect(messages).toContain("Invalid attach url: only http:// and https:// links are supported.");
            expect(messages).not.toContain("injected");
            expect(messages).not.toContain("javascript");
        });

        it.each(POLICIES)("ntfy_me (%s) accepts an icon URL and trims it", (_name, policy) => {
            const schema = createNotifyToolInputSchema(policy);

            expect(
                schema.parse({ title: "T", message: "m", icon: " https://example.com/icon.png " })
            ).toMatchObject({
                icon: "https://example.com/icon.png",
            });
        });

        it.each(POLICIES)("ntfy_me (%s) treats a blank icon as not provided", (_name, policy) => {
            const schema = createNotifyToolInputSchema(policy);

            expect(schema.parse({ title: "T", message: "m", icon: "" }).icon).toBeUndefined();
            expect(schema.parse({ title: "T", message: "m", icon: "   " }).icon).toBeUndefined();
            expect(schema.parse({ title: "T", message: "m" }).icon).toBeUndefined();
        });

        it.each(POLICIES)("ntfy_me (%s) rejects a disallowed icon URL without echoing it", (_name, policy) => {
            const schema = createNotifyToolInputSchema(policy);
            const result = schema.safeParse({
                title: "T",
                message: "m",
                icon: "javascript:alert('injected')",
            });

            expect(result.success).toBe(false);
            const messages = JSON.stringify(result.error?.issues ?? []);
            expect(messages).toContain("Invalid icon url: only http:// and https:// links are supported.");
            expect(messages).not.toContain("injected");
            expect(messages).not.toContain("javascript");
        });

        it.each(POLICIES)("ntfy_me (%s) accepts filename and trims it", (_name, policy) => {
            const schema = createNotifyToolInputSchema(policy);

            expect(
                schema.parse({ title: "T", message: "m", filename: " cat.png " })
            ).toMatchObject({
                filename: "cat.png",
            });
        });
    });
});
