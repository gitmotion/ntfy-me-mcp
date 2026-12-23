import { describe, expect, it } from "vitest";
import { readDestination, renameSettings } from "../src/utils/profiles.js";

const DEFAULT_URL = "https://ntfy.sh";
const WORK = "NTFY_PROFILE_WORK_";

/** Settings by their name after the prefix: { TOKEN: "x" } → { NTFY_PROFILE_WORK_TOKEN: "x" }. */
const settings = (prefix: string, values: Record<string, string>) =>
    Object.fromEntries(Object.entries({ URL: "https://ntfy.example.com", TOPIC: "alerts", ...values }).map(([name, value]) => [prefix + name, value]));

describe("readDestination", () => {
    it.each(["NTFY_", WORK])("reads the settings that start with %s", (prefix) => {
        const env = {
            ...settings("NTFY_OTHER_", { TOKEN: "tk_other", EMAIL: "other@example.com" }),
            ...settings(prefix, {
                TOPIC: " alerts ",
                TOKEN: " tk_secret ",
                TOPICS_ALLOWLIST: "builds, alerts",
                EMAIL: "me@example.com",
                EMAIL_DEFAULT: "true",
                AUTO_ATTACH: "false",
            }),
        };

        expect(readDestination(env, prefix)).toEqual({
            url: "https://ntfy.example.com",
            topic: "alerts",
            token: "tk_secret",
            allowedTopics: ["alerts", "builds"],
            email: "me@example.com",
            emailByDefault: true,
            autoAttach: false,
        });
    });

    it.each([{ NTFY_TOPIC: "alerts" }, { NTFY_TOPIC: "alerts", NTFY_URL: "", NTFY_TOKEN: " ", NTFY_TOPICS_ALLOWLIST: "", NTFY_EMAIL: " ", NTFY_AUTO_ATTACH: "" }])(
        "takes %j as no more than a topic",
        (env) => {
            expect(readDestination(env, "NTFY_", DEFAULT_URL)).toEqual({
                url: DEFAULT_URL,
                topic: "alerts",
                token: "",
                allowedTopics: [],
                email: undefined,
                emailByDefault: false,
                autoAttach: true,
            });
        }
    );

    it.each([undefined, "", "  "])("needs a url when there is no default, and %j isn't one", (url) => {
        const env = { [`${WORK}TOPIC`]: "alerts", [`${WORK}URL`]: url };

        expect(() => readDestination(env, WORK)).toThrow(/^NTFY_PROFILE_WORK_URL environment variable is required\./);
    });

    // SECRET stands for what must not end up in a log.
    it.each([
        ["TOPIC", { TOPIC: "" }],
        ["TOPIC", { TOPIC: "SECRET topic" }],
        ["URL", { URL: "SECRET.example.com" }],
        ["URL", { URL: "ftp://SECRET.example.com" }],
        ["URL", { URL: "https://SECRET:SECRET@ntfy.example.com" }],
        ["TOKEN", { TOKEN: "${input:SECRET}" }],
        ["TOKEN", { TOKEN: "${env:SECRET}" }],
        ["TOPICS_ALLOWLIST", { TOPICS_ALLOWLIST: "ok,SECRET topic" }],
        ["TOPICS_ALLOWLIST", { TOPICS_ALLOWLIST: ",," }],
        ["EMAIL", { EMAIL: "SECRET" }],
        ["EMAIL_DEFAULT", { EMAIL_DEFAULT: "true" }],
        ["EMAIL", { EMAIL: "yes" }],
    ])("names %s when %j can't work, and never its value", (name, values) => {
        for (const prefix of ["NTFY_", WORK]) {
            let message = "";
            try {
                readDestination(settings(prefix, values), prefix);
            } catch (error) {
                message = (error as Error).message;
            }

            expect(message).toMatch(new RegExp(`\\b${prefix}${name}\\b`));
            expect(message).not.toContain("SECRET");
            // Every setting it mentions is one of this destination's.
            expect(message.match(/\bNTFY_\w+/g)?.filter((setting) => !setting.startsWith(prefix))).toEqual([]);
        }
    });
});

describe("readDestination with several mistakes", () => {
    it("reports them one at a time, in the order it always had", () => {
        const env: Record<string, string> = { ...settings("NTFY_", { TOPIC: "", URL: "x", TOKEN: "${input:x}", TOPICS_ALLOWLIST: ",,", EMAIL: "me" }) };
        const fixes = { NTFY_TOPIC: "alerts", NTFY_URL: "https://ntfy.example.com", NTFY_TOKEN: "", NTFY_TOPICS_ALLOWLIST: "", NTFY_EMAIL: "" };

        for (const [name, fixed] of Object.entries(fixes)) {
            expect(() => readDestination(env, "NTFY_", DEFAULT_URL)).toThrow(new RegExp(`^(Invalid )?${name}\\b`));
            env[name] = fixed;
        }
        expect(readDestination(env, "NTFY_", DEFAULT_URL).topic).toBe("alerts");
    });
});

describe("renameSettings", () => {
    it("gives every setting the profile's prefix", () => {
        const text = "NTFY_URL NTFY_TOPIC NTFY_TOPICS_ALLOWLIST NTFY_TOKEN NTFY_EMAIL=yes NTFY_EMAIL_DEFAULT NTFY_AUTO_ATTACH.";

        expect(renameSettings(text, WORK)).toBe(text.replaceAll("NTFY_", WORK));
        expect(renameSettings(text, "NTFY_")).toBe(text);
    });

    it.each(["NTFY_PROFILE_WORK_TOKEN", "NTFY_ALLOW_URL_OVERRIDE", "NTFY_TOPIC_X", "MY_NTFY_TOKEN"])("leaves %s alone", (text) => {
        expect(renameSettings(text, WORK)).toBe(text);
    });
});
