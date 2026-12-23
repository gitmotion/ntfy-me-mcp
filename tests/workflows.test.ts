import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { describe, expect, it } from "vitest";

const folder = new URL("../.github/workflows/", import.meta.url);
const workflows = readdirSync(folder).map((name) => [name, readFileSync(new URL(name, folder), "utf8")]);
const readWorkflow = (file: string) => workflows.find(([name]) => name === file)?.[1] ?? "";

type Context = { [key: string]: string | boolean | Context };

/** Fills in expressions such as `${{ inputs.tag || github.ref }}`, as GitHub does. */
function fillIn(text: string, context: Context): string {
    const read = (path: string) =>
        path.split(".").reduce<Context[string] | undefined>((value, key) => (typeof value === "object" ? value[key] : undefined), context);

    return text.replace(/\$\{\{ (.+?) \}\}/g, (_, expression: string) => String(expression.split(" || ").map(read).find(Boolean) ?? ""));
}

const readStep = (workflow: string, name: string) => workflow.split(/^ {6}- name: /m).find((text) => text.startsWith(`${name}\n`)) ?? "";

/** Runs a step's own script with bash, and returns its outputs and what it called npm with. */
function runStep(workflow: string, name: string, context: Context) {
    const step = readStep(workflow, name);
    const script = (/^ {8}run: \|\n((?: {10}.*\n|\n)+)/m.exec(step) ?? /^ {8}run: ([^|\n].*)$/m.exec(step))?.[1].replace(/^ {10}/gm, "");
    const env = [workflow.split(/^env:\n/m)[1]?.split(/^\S/m)[0], /^ {8}env:\n((?: {10}.*\n)+)/m.exec(step)?.[1]]
        .flatMap((block) => [...(block ?? "").matchAll(/^ +(\w+): (.+)$/gm)])
        .map(([, key, value]) => [key, fillIn(value, context)]);
    if (!script) {
        throw new Error(`No script in the step "${name}"`);
    }

    const temp = mkdtempSync(join(tmpdir(), "ntfymcp-workflow-"));
    try {
        writeFileSync(join(temp, "npm"), '#!/bin/sh\necho "npm=$*" >> "$GITHUB_OUTPUT"\n', { mode: 0o755 });
        writeFileSync(join(temp, "output"), "");
        execFileSync("bash", ["-e", "-c", fillIn(script, context)], {
            env: {
                ...Object.fromEntries(env),
                PATH: temp + delimiter + process.env.PATH,
                GITHUB_OUTPUT: join(temp, "output"),
                GITHUB_SHA: "0123456789abcdef",
            },
            stdio: "pipe",
        });
        const output = readFileSync(join(temp, "output"), "utf8");
        const lists = [...output.matchAll(/^(\w+)<<EOF\n([^]*?)^EOF$/gm)];

        return Object.fromEntries([...output.matchAll(/^(\w+)=(.*)$/gm), ...lists].map(([, key, value]) => [key, value.trimEnd()]));
    } finally {
        rmSync(temp, { recursive: true });
    }
}

describe("GitHub workflows (#72)", () => {
    it.each(workflows)("%s pins every action to a commit and names its version", (_name, workflow) => {
        const uses = workflow.match(/uses: .+/g);

        expect(uses).not.toBeNull();
        expect(uses?.filter((use) => !/^uses: [\w./-]+@[\da-f]{40} # v\d+\.\d+\.\d+$/.test(use))).toEqual([]);
    });

    // Otherwise the image reports the version that package.json happened to have.
    it("sets the release's version before it builds the image", () => {
        const steps = readWorkflow("publish-docker.yml").split(/^ {6}- name: /m);
        const sync = steps.findIndex((step) => /\bnpm version "\$\{\{ steps\.release_version\.outputs\.version \}\}"/.test(step));

        expect(sync).toBeGreaterThan(-1);
        expect(steps[sync]).toContain("if: github.event_name == 'release'");
        expect(steps.findIndex((step) => step.includes("docker/build-push-action@"))).toBeGreaterThan(sync);
    });

    // The image gets its version from the checked-out folder; without `context`, the action
    // reads the repository again, where package.json still has another version.
    it("builds the image from the folder with that version, and only pushes a release", () => {
        const build = readStep(readWorkflow("publish-docker.yml"), "Build Docker image");

        expect(build).toContain("context: .\n");
        expect(build).toContain("push: ${{ github.event_name == 'release' }}\n");
        expect(build).toContain("tags: ${{ steps.image_tags.outputs.tags }}\n");
        expect(readStep(readWorkflow("publish-docker.yml"), "Generate image tags")).toContain("id: image_tags\n");
    });

    const conditionOf = (file: string, step: string) => /^ {8}if: (.+)$/m.exec(readStep(readWorkflow(file), step))?.[1];

    it.each([
        ["publish-npm.yml", "Resolve release version"],
        ["publish-npm.yml", "Publish to npm"],
        ["publish-docker.yml", "Resolve release version"],
    ])("%s: %s, only for a release", (file, step) => {
        expect(conditionOf(file, step)).toBe("github.event_name == 'release'");
    });

    it("leaves the Docker Hub page as it is for a prerelease (#84)", () => {
        expect(conditionOf("publish-docker.yml", "Update Docker Hub description")).toBe(
            "steps.release_version.outputs.prerelease != 'true' && (github.event_name == 'release' || github.event_name == 'workflow_dispatch')"
        );
    });

    // Publishing a release creates its tag, so both events start the same workflows at once.
    it.each(workflows.filter(([, workflow]) => /^ {2}release:/m.test(workflow)))("%s: a push or a manual run for the same tag can't cancel a release (#90)", (_name, workflow) => {
        const [, group = "", cancels] = /^concurrency:\n {2}group: (.+)\n {2}cancel-in-progress: (.+)$/m.exec(workflow) ?? [];
        const groupFor = (event_name: string, event: Context = {}) =>
            fillIn(group, { github: { workflow: "w", ref: "refs/tags/v1.7.0", event_name, event }, inputs: { tag: "v1.7.0" } });
        const release = groupFor("release", { release: { tag_name: "v1.7.0" } });

        expect(release).toContain("v1.7.0");
        if (cancels !== "false") {
            expect([groupFor("push"), groupFor("workflow_dispatch")]).not.toContain(release);
        }
    });

    describe.skipIf(process.platform === "win32")("a prerelease (#84)", () => {
        const publish = (tag_name: string, prerelease: boolean) => {
            const github = { event_name: "release", repository: "gitmotion/ntfy-me-mcp", repository_owner: "gitmotion", event: { release: { tag_name, prerelease }, repository: { name: "ntfy-me-mcp" } } };
            // The last step gets the outputs of the first one under the id that it has in the workflow.
            const run = (file: string, step: string) => {
                const workflow = readWorkflow(file);
                const [, id] = /^ {8}id: (\w+)$/m.exec(readStep(workflow, "Resolve release version")) ?? [];
                const steps = { [id]: { outputs: runStep(workflow, "Resolve release version", { github }) } };

                return runStep(workflow, step, { github, steps });
            };
            const images = run("publish-docker.yml", "Generate image tags").tags.split("\n");
            const tagsOf = (image: string) => images.filter((tag) => tag.startsWith(`${image}:`)).map((tag) => tag.slice(image.length + 1));

            return {
                npm: run("publish-npm.yml", "Publish to npm").npm,
                dockerHub: tagsOf("gitmotion/ntfy-me-mcp"),
                ghcr: tagsOf("ghcr.io/gitmotion/ntfy-me-mcp"),
            };
        };

        it("doesn't change what a normal release publishes", () => {
            expect(publish("v1.7.0", false)).toEqual({
                // Without --tag, so that npm still refuses to make an older version the latest.
                npm: "publish --access public --provenance",
                dockerHub: ["sha-0123456789ab", "1.7.0", "latest"],
                ghcr: ["sha-0123456789ab", "1.7.0", "latest"],
            });
        });

        it.each([
            ["a version such as 1.7.0-rc.1", "v1.7.0-rc.1", false],
            ["a release marked as one on GitHub", "v1.7.0", true],
        ])("leaves latest alone: %s", (_case, tag, prerelease) => {
            const version = tag.slice(1);

            expect(publish(tag, prerelease)).toEqual({
                npm: "publish --access public --provenance --tag next",
                dockerHub: ["sha-0123456789ab", version],
                ghcr: ["sha-0123456789ab", version],
            });
        });
    });

    describe("the Claude Desktop bundle (#81)", () => {
        const workflow = readWorkflow("publish-mcpb.yml");
        const jobs = Object.fromEntries(
            workflow
                .split(/^jobs:\n/m)[1]
                .split(/^ {2}(?=[\w-]+:\n)/m)
                .filter(Boolean)
                .map((job) => [job.slice(0, job.indexOf(":")), job])
        );

        it("is built after the tests passed, with the release's version", () => {
            const order = ["ref: refs/tags/${{ env.TAG }}", "npm version ", "run: npm run build", "run: npm run bundle"];
            const positions = order.map((step) => jobs.build.indexOf(step));

            expect(jobs.build).toContain("needs: wait-for-tests");
            expect(positions).not.toContain(-1);
            expect(positions).toEqual([...positions].sort((a, b) => a - b));
        });

        // Packages' code runs in the other job, so it never gets a token that can change the release.
        it("is attached by a job that can write but runs no packages' code", () => {
            expect(Object.keys(jobs)).toEqual(["wait-for-tests", "build", "attach"]);
            expect(workflow.match(/contents: write/g)).toHaveLength(1);
            expect(jobs.attach).toContain("contents: write");
            expect(jobs.attach.replace(/^ *#.*$/gm, "")).not.toMatch(/\bnp[mx]\b|setup-node|checkout/);
            expect(jobs.build).not.toContain("secrets.");
            expect(jobs.build).toContain("persist-credentials: false");
        });

        // The README's button downloads it from the latest release, and GitHub goes by the mark, not the version.
        it("doesn't reach the README's button with a prerelease (#84)", () => {
            expect(jobs.attach.match(/\brun: .+$/gm)).toEqual([
                'run: gh release edit "$TAG" --prerelease --repo "$GITHUB_REPOSITORY"',
                'run: gh release upload "$TAG" ntfy-me-mcp.mcpb --clobber --repo "$GITHUB_REPOSITORY"',
            ]);
            expect(conditionOf("publish-mcpb.yml", "Mark a version such as v1.7.0-rc.1 as a prerelease")).toBe("contains(env.TAG, '-')");
        });

        it("is handed over to that job, which needs no checkout to attach it", () => {
            const artifact = (job: string) => /-artifact@.*\n +with:\n +name: (\S+)/.exec(job)?.[1];

            expect(jobs.attach).toContain("needs: build\n");
            expect(artifact(jobs.build)).toBe("bundle");
            expect(artifact(jobs.attach)).toBe("bundle");
            expect(jobs.attach).toContain('--repo "$GITHUB_REPOSITORY"');
        });
    });
});
