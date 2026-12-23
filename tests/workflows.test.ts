import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const folder = new URL("../.github/workflows/", import.meta.url);
const workflows = readdirSync(folder).map((name) => [name, readFileSync(new URL(name, folder), "utf8")]);

describe("GitHub workflows (#72)", () => {
    it.each(workflows)("%s pins every action to a commit and names its version", (_name, workflow) => {
        const uses = workflow.match(/uses: .+/g);

        expect(uses).not.toBeNull();
        expect(uses?.filter((use) => !/^uses: [\w./-]+@[\da-f]{40} # v\d+\.\d+\.\d+$/.test(use))).toEqual([]);
    });

    // Otherwise the image reports the version that package.json happened to have.
    it("sets the release's version before it builds the image", () => {
        const [, workflow] = workflows.find(([name]) => name === "publish-docker.yml") ?? [];
        const steps = workflow?.split(/^ {6}- name: /m) ?? [];
        const sync = steps.findIndex((step) => /\bnpm version "\$\{\{ steps\.release_version\.outputs\.version \}\}"/.test(step));

        expect(sync).toBeGreaterThan(-1);
        expect(steps[sync]).toContain("if: github.event_name == 'release'");
        expect(steps.findIndex((step) => step.includes("docker/build-push-action@"))).toBeGreaterThan(sync);
    });

    describe("the Claude Desktop bundle (#81)", () => {
        const [, workflow = ""] = workflows.find(([name]) => name === "publish-mcpb.yml") ?? [];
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
            expect(jobs.attach.match(/^ +(?:run|uses): .*$/gm)?.join("\n")).not.toMatch(/\bnp[mx]\b|setup-node|checkout/);
            expect(jobs.build).not.toContain("secrets.");
            expect(jobs.build).toContain("persist-credentials: false");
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
