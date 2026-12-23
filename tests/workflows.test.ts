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
});
