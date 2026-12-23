import { getParseErrorMessage } from "@modelcontextprotocol/sdk/server/zod-compat.js";
import { toJsonSchemaCompat } from "@modelcontextprotocol/sdk/server/zod-json-schema-compat.js";
import { describe, expect, it } from "vitest";
import { createFetchProfilesInputSchema } from "../src/schemas/fetchTool.schema.js";
import { createNotifyProfilesInputSchema } from "../src/schemas/notifyTool.schema.js";
import { describeProfiles } from "../src/schemas/profile.schema.js";
import { parseProfiles } from "../src/utils/profiles.js";

const HOME = { NTFY_URL: "https://ntfy.home.example", NTFY_TOPIC: "hidden_topic", NTFY_DESCRIPTION: "My phone: personal messages" };
const WORK = {
    NTFY_PROFILE_WORK_URL: "https://ntfy.work.example",
    NTFY_PROFILE_WORK_TOPIC: "builds",
    NTFY_PROFILE_WORK_TOPICS_ALLOWLIST: "deploys,oncall",
    NTFY_PROFILE_WORK_TOKEN: "tk_secret",
    NTFY_PROFILE_WORK_EMAIL: "secret@example.com",
    NTFY_PROFILE_WORK_DESCRIPTION: "The team: builds, deploys and incidents.",
};
const setUp = (env: Record<string, string>) => {
    const setup = parseProfiles(env);
    if (!setup) throw new Error("no profiles");
    return setup;
};
const both = setUp({ ...HOME, ...WORK });
const noTopics = setUp({ ...HOME, ...WORK, NTFY_PROFILE_WORK_TOPICS_ALLOWLIST: "" });

const tools = [
    ["ntfy_me", createNotifyProfilesInputSchema, { title: "T", message: "M" }],
    ["ntfy_me_fetch", createFetchProfilesInputSchema, {}],
] as const;
type Parameters = Record<string, { type?: string; enum?: string[]; description?: string }>;
const parameters = (schema: ReturnType<(typeof tools)[number][1]>) =>
    toJsonSchemaCompat(schema, { strictUnions: true, pipeStrategy: "input" }) as { properties: Parameters; required?: string[]; additionalProperties: unknown };

describe.each(tools)("%s with profiles (#43)", (_tool, createSchema, minimum) => {
    /** What the agent is told, as the SDK words it, or undefined when the call goes through. */
    const refusal = (input: object, setup = both) => {
        const result = createSchema(setup).safeParse({ ...minimum, ...input });
        return result.success ? undefined : getParseErrorMessage(result.error);
    };

    it("offers the profiles by name, and says when to use each", () => {
        const { profile } = parameters(createSchema(both)).properties;

        expect(profile).toMatchObject({ type: "string", enum: ["main", "work"] });
        expect(profile.description).toContain("main: used if you leave this out. My phone: personal messages. One fixed topic: if the user names a topic here, ask before");
        expect(profile.description).toContain("work: The team: builds, deploys and incidents. Topics: builds, deploys, oncall.");
        expect(parameters(createSchema(both)).required ?? []).not.toContain("profile");
    });

    it("offers profile for a single one too", () => {
        const { profile } = parameters(createSchema(setUp({ ...WORK, NTFY_DEFAULT_PROFILE: "work" }))).properties;

        expect(profile.enum).toEqual(["work"]);
    });

    it("offers the topics of the profiles that have a list, and none otherwise", () => {
        const { topic } = parameters(createSchema(both)).properties;

        expect(topic.enum).toEqual(["builds", "deploys", "oncall"]);
        // Without the last sentence, an agent once sent to the first topic instead of asking.
        expect(topic.description).toMatch(/if you leave this out, the first one\. If the user names a topic that isn't listed there, ask before (sending|fetching)$/);
        expect(topic.description).not.toContain("NTFY_");
        expect(parameters(createSchema(noTopics)).properties).not.toHaveProperty("topic");
    });

    it("never offers url, and shows no hidden topic, token, address or name of a setting", () => {
        for (const setup of [both, noTopics]) {
            const schema = parameters(createSchema(setup));

            expect(schema.properties).not.toHaveProperty("url");
            expect(schema.additionalProperties).toBe(false);
            expect(JSON.stringify(schema)).not.toMatch(/hidden_topic|secret|NTFY_|ntfy\.\w+\.example/);
        }
    });

    it("takes a blank profile and topic as left out", () => {
        for (const blank of ["", "  "]) {
            expect(createSchema(both).parse({ ...minimum, profile: blank, topic: blank })).toMatchObject({ profile: undefined, topic: undefined });
        }
        expect(createSchema(both).parse({ ...minimum, profile: "work", topic: " deploys " })).toMatchObject({ profile: "work", topic: "deploys" });
    });

    // A client's rule that asks before `public` must not be passed with ` public `.
    it.each([" work", "work ", "Work", "WORK", "SECRET", "MAIN"])("refuses the profile %j and lists the names", (profile) => {
        expect(refusal({ profile })).toBe("Unknown profile. Use one of: main, work. at profile");
    });

    it("refuses a topic outside the list, and says for which profiles it is", () => {
        const message = refusal({ profile: "work", topic: "hidden_topic" });

        expect(message).toContain("builds, deploys, oncall");
        expect(message).toContain("only for profiles whose description lists topics");
        expect(message).not.toContain("hidden_topic");
    });

    it.each(["SECRET", "url", "Profile", "profil", "toppic"])("refuses the unknown parameter %s without repeating it", (name) => {
        const message = refusal({ [name]: "SECRET" }) ?? "";

        expect(message).toMatch(/^Unknown parameter\. This tool accepts only: (title, message|profile), /);
        expect(message.split(/[ ,.]+/)).not.toContain(name);
        for (const parameter of Object.keys(parameters(createSchema(both)).properties)) {
            expect(message).toContain(parameter);
        }
    });

    // Gemini CLI adds it to the schema of every tool, and sends it on.
    it("lets a client's own parameter through, but nothing with it", () => {
        expect(refusal({ profile: "work", wait_for_previous: true })).toBeUndefined();
        const message = refusal({ profil: "work", wait_for_previous: true });
        expect(message).toMatch(/^Unknown parameter\./);
        expect(message).not.toContain("wait_for_previous");
        expect(parameters(createSchema(both)).properties).not.toHaveProperty("wait_for_previous");
    });

    it("refuses topic as unknown when no profile has a list", () => {
        expect(refusal({ topic: "builds" }, noTopics)).toMatch(/^Unknown parameter\./);
    });
});

describe("what ntfy_me says about images", () => {
    const attach = (values: Record<string, string>) => parameters(createNotifyProfilesInputSchema(setUp({ ...HOME, ...WORK, ...values }))).properties.attach.description;

    it("depends on every profile's setting", () => {
        expect(attach({})).toContain("If omitted, the first image in the message is attached. ");
        expect(attach({ NTFY_AUTO_ATTACH: "false", NTFY_PROFILE_WORK_AUTO_ATTACH: "false" })).toContain("If omitted, nothing is attached. ");
        expect(attach({ NTFY_PROFILE_WORK_AUTO_ATTACH: "false" })).toContain("If omitted, the first image in the message is attached, but nothing with the profile work, where images in the message are sent as links. ");
    });
});

describe("describeProfiles", () => {
    it("names them for the server's instructions, without topics", () => {
        expect(describeProfiles(both)).toBe(
            "main: used if you leave this out. My phone: personal messages. work: The team: builds, deploys and incidents."
        );
    });

    it("says only what is known of a profile without a description", () => {
        expect(describeProfiles(setUp({ ...HOME, ...WORK, NTFY_PROFILE_WORK_DESCRIPTION: "" }))).toBe(
            "main: used if you leave this out. My phone: personal messages. work."
        );
    });
});
