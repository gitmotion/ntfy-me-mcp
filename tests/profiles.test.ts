import { describe, expect, it } from "vitest";
import { isProfileSetting, parseProfiles, readDestination, renameSettings } from "../src/utils/profiles.js";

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

describe("parseProfiles", () => {
    const MAIN = settings("NTFY_", { URL: "https://ntfy.home.example" });
    const work = (values: Record<string, string> = {}) => settings(WORK, { URL: "https://ntfy.work.example", TOPIC: "builds", ...values });
    const names = (env: Record<string, string>) => parseProfiles(env)?.profiles.map(({ name }) => name);

    it.each([{}, MAIN, { ...MAIN, NTFY_DESCRIPTION: "line one\nline two", NTFY_WORK_TOKEN: "x" }, { ...MAIN, NTFY_PROFILE_LISTEN_HTTP: ":9090" }])(
        "finds none in %j",
        (env) => {
            expect(parseProfiles(env)).toBeUndefined();
        }
    );

    it("reads today's settings as the profile main, next to another one", () => {
        const env = {
            ...MAIN,
            NTFY_DESCRIPTION: " My phone: personal messages ",
            NTFY_TOKEN: "tk_home",
            NTFY_EMAIL: "me@example.com",
            ...work({ TOPICS_ALLOWLIST: "deploys,oncall", DESCRIPTION: "The team: builds, deploys and incidents" }),
        };

        expect(parseProfiles(env)).toEqual({
            profiles: [
                {
                    name: "main",
                    prefix: "NTFY_",
                    description: "My phone: personal messages",
                    url: "https://ntfy.home.example",
                    topic: "alerts",
                    token: "tk_home",
                    allowedTopics: [],
                    email: "me@example.com",
                    emailByDefault: false,
                    autoAttach: true,
                },
                {
                    // Nothing of main's, its token and email address least of all.
                    name: "work",
                    prefix: WORK,
                    description: "The team: builds, deploys and incidents",
                    url: "https://ntfy.work.example",
                    topic: "builds",
                    token: "",
                    allowedTopics: ["builds", "deploys", "oncall"],
                    email: undefined,
                    emailByDefault: false,
                    autoAttach: true,
                },
            ],
            blank: [],
            warnings: [],
        });
    });

    it("puts the default first and sorts the others by name", () => {
        const env = { ...MAIN, ...work(), ...settings("NTFY_PROFILE_MY_TEAM_", {}), ...settings("NTFY_PROFILE_2_", {}) };

        expect(names(env)).toEqual(["main", "2", "my-team", "work"]);
        for (const value of ["my-team", "my_team", "MY_TEAM", " My-Team "]) {
            expect(names({ ...env, NTFY_DEFAULT_PROFILE: value })).toEqual(["my-team", "2", "main", "work"]);
        }
    });

    it("tells a profile's name from the setting after it", () => {
        const env = { ...work({ EMAIL: "me@example.com", EMAIL_DEFAULT: "true" }), ...settings("NTFY_PROFILE_WORK_EMAIL_", {}), NTFY_DEFAULT_PROFILE: "work" };

        expect(parseProfiles(env)?.profiles).toMatchObject([{ name: "work", emailByDefault: true }, { name: "work-email", emailByDefault: false }]);
    });

    describe("stops", () => {
        const failure = (env: Record<string, string>) => {
            try {
                parseProfiles(env);
            } catch (error) {
                return (error as Error).message;
            }
            return "";
        };

        it.each([
            "NTFY_PROFILE_WORK_TOPCI",
            "NTFY_PROFLIE_WORK_URL",
            "NTFY_PROFILES_WORK_URL",
            "NTFY_DEFAULT_PROFIL",
            "NTFY_PROFILE_DEFAULT",
            "NTFY_PROFILE_URL",
            "NTFY_PROFILE__URL",
            "NTFY_PROFILE_MY__TEAM_URL",
            "NTFY_PROFILE_MY-TEAM_URL",
            "NTFY_PROFILE_Work_URL",
            "ntfy_profile_work_url",
            "NTFY_PROFILE_WORK_ALLOW_URL_OVERRIDE",
        ])("at the misspelled %s, blank or not", (name) => {
            for (const value of ["SECRET", ""]) {
                const message = failure({ ...MAIN, ...work(), [name]: value });

                expect(message).toContain(`${name} isn't a setting`);
                expect(message).not.toContain("SECRET");
            }
        });

        it.each(["MAIN", "DEFAULT"])("at a profile called %s", (name) => {
            expect(failure({ ...MAIN, ...settings(`NTFY_PROFILE_${name}_`, {}) })).toMatch(new RegExp(`NTFY_PROFILE_${name}_`));
        });

        it("when main has no url of its own, because someone may have NTFY_TOPIC for the ntfy command", () => {
            for (const url of ["", " "]) {
                const message = failure({ NTFY_TOPIC: "alerts", NTFY_URL: url, ...work() });

                expect(message).toContain("NTFY_URL");
                expect(message).toContain("https://ntfy.sh");
                expect(message).toContain("set NTFY_TOPIC to nothing");
            }
        });

        it.each(["NTFY_URL", "NTFY_DESCRIPTION"])("at a placeholder in main's %s", (name) => {
            expect(failure({ ...MAIN, ...work(), [name]: "https://${SECRET}" })).toMatch(new RegExp(`^${name} contains an unresolved`));
        });

        it.each(["URL", "TOPIC"])("when a profile has no %s", (name) => {
            expect(failure({ ...MAIN, ...work({ [name]: " " }) })).toMatch(new RegExp(`^NTFY_PROFILE_WORK_${name} environment variable is required`));
        });

        it("without a default when there is no main, even with one profile", () => {
            expect(failure(work())).toMatch(/^NTFY_DEFAULT_PROFILE environment variable is required.*: work\b/);
            expect(names({ ...work(), NTFY_DEFAULT_PROFILE: "work" })).toEqual(["work"]);
        });

        it.each(["SECRET", "${env:SECRET}", "default"])("at the default %j, which no profile has", (value) => {
            const message = failure({ ...MAIN, ...work(), NTFY_DEFAULT_PROFILE: value });

            expect(message).toMatch(/^Invalid NTFY_DEFAULT_PROFILE: .*main, work/);
            expect(message).not.toContain("SECRET");
        });

        it("at a default whose settings are all blank, and says so", () => {
            const message = failure({ ...MAIN, ...settings(WORK, { URL: "", TOPIC: " " }), NTFY_DEFAULT_PROFILE: "work" });

            expect(message).toMatch(/^Invalid NTFY_DEFAULT_PROFILE: .*main/);
            expect(message).toContain("All settings of work are blank");
        });

        it("when no profile has any settings", () => {
            const blank = settings(WORK, { URL: "", TOPIC: "" });

            for (const env of [blank, { ...blank, NTFY_TOPIC: "", NTFY_DEFAULT_PROFILE: "" }, { NTFY_DEFAULT_PROFILE: "work" }]) {
                expect(failure(env)).toMatch(/^No profile has any settings/);
            }
        });

        it.each([
            ["TOKEN", "${WORK_TOKEN}"],
            ["TOPICS_ALLOWLIST", "SECRET topic"],
            ["EMAIL", "SECRET"],
            ["EMAIL", "yes"],
            ["URL", "https://${SECRET}"],
            ["TOPIC", "${SECRET}"],
            ["DESCRIPTION", "${env:SECRET}"],
            ["AUTO_ATTACH", "${SECRET}"],
            ["DESCRIPTION", "SECRET\nsecond line"],
            ["DESCRIPTION", "SECRET\u2028second line"],
            ["DESCRIPTION", "SECRET\u2029second line"],
            ["DESCRIPTION", "SECRET\u0007"],
            ["DESCRIPTION", "é".repeat(201)],
        ])("at %s=%j, naming the profile's own setting", (name, value) => {
            const message = failure({ ...MAIN, NTFY_TOKEN: "tk_home", ...work({ [name]: value }) });

            expect(message).toContain(`${WORK}${name}`);
            expect(message).not.toMatch(/SECRET|WORK_TOKEN}|tk_home/);
            expect(message.match(/\bNTFY_\w+/g)?.filter((setting) => !setting.startsWith(WORK))).toEqual([]);
        });

        it("not at a description of 200 characters", () => {
            const description = "é".repeat(200);

            expect(parseProfiles({ ...MAIN, ...work({ DESCRIPTION: description }) })?.profiles[1].description).toBe(description);
        });
    });

    describe("warns, and goes on,", () => {
        it.each([
            ["about the override settings", { NTFY_ALLOW_TOPIC_OVERRIDE: "true", NTFY_ALLOW_URL_OVERRIDE: "1" }, /^NTFY_ALLOW_TOPIC_OVERRIDE, NTFY_ALLOW_URL_OVERRIDE .*_TOPICS_ALLOWLIST/],
            ["about a name that lacks PROFILE_", { NTFY_HOME_TOKEN: "SECRET" }, /NTFY_HOME_TOKEN.*NTFY_PROFILE_/],
            ["about a profile with only blank settings", settings("NTFY_PROFILE_MY_TEAM_", { URL: "", TOPIC: " " }), /my-team/],
        ])("%s", (_name, values, expected) => {
            const { profiles, warnings } = parseProfiles({ ...MAIN, ...work(), ...values }) ?? {};

            expect(profiles?.map(({ name }) => name)).toEqual(["main", "work"]);
            expect(warnings).toEqual([expect.stringMatching(expected)]);
            expect(warnings?.[0]).not.toContain("SECRET");
        });

        it("about today's settings that belong to no profile without NTFY_TOPIC", () => {
            const env = { NTFY_TOKEN: "SECRET", NTFY_EMAIL: "SECRET", NTFY_URL: "https://SECRET.example", ...work(), NTFY_DEFAULT_PROFILE: "work" };
            const { profiles, warnings } = parseProfiles(env) ?? {};

            expect(profiles).toHaveLength(1);
            expect(warnings).toEqual([expect.stringMatching(/^NTFY_URL, NTFY_TOKEN, NTFY_EMAIL .*NTFY_TOPIC/)]);
            expect(warnings?.[0]).not.toContain("SECRET");
        });

        it("about nothing when the overrides are off and unknown names are blank", () => {
            const env = { ...MAIN, ...work(), NTFY_ALLOW_TOPIC_OVERRIDE: "false", NTFY_ALLOW_URL_OVERRIDE: "", NTFY_HOME_TOKEN: " " };

            expect(parseProfiles(env)?.warnings).toEqual([]);
        });
    });

    it("remembers profiles that have vanished", () => {
        expect(parseProfiles({ ...MAIN, ...settings(WORK, { URL: "", TOPIC: "" }) })).toMatchObject({ profiles: [{ name: "main" }], blank: ["work"] });
    });
});

describe("isProfileSetting", () => {
    it.each(["NTFY_PROFILE_WORK_URL", "NTFY_DEFAULT_PROFILE", "NTFY_PROFLIE_WORK_URL", "ntfy_profile_work_url"])("%s", (name) => {
        expect(isProfileSetting(name)).toBe(true);
    });

    it.each(["NTFY_TOPIC", "NTFY_PROFILE_LISTEN_HTTP", "AWS_PROFILE", "MY_NTFY_PROFILE", "NTFY_WORK_URL"])("not %s", (name) => {
        expect(isProfileSetting(name)).toBe(false);
    });
});
