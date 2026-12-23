// Builds ntfy-me-mcp.mcpb, the one-click install for Claude Desktop: a zip of the built server,
// its dependencies and manifest.json with the version from package.json.
// Run `npm run build` first. Needs the `zip` command.
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const output = resolve(process.argv[2] ?? join(root, "ntfy-me-mcp.mcpb"));
const readJson = (path) => JSON.parse(readFileSync(join(root, path), "utf8"));
const stage = mkdtempSync(join(tmpdir(), "ntfy-me-mcpb-"));

try {
    for (const path of ["build", "package.json", "package-lock.json", "LICENSE"]) {
        cpSync(join(root, path), join(stage, path), { recursive: true });
    }
    execFileSync("npm", ["ci", "--omit=dev", "--ignore-scripts", "--no-audit", "--no-fund"], {
        cwd: stage,
        stdio: "inherit",
    });

    const manifest = { ...readJson("mcpb/manifest.json"), version: readJson("package.json").version };
    writeFileSync(join(stage, "manifest.json"), JSON.stringify(manifest, null, 2));

    rmSync(output, { force: true });
    execFileSync("zip", ["-q", "-r", "-X", output, "."], { cwd: stage, stdio: "inherit" });
    console.log(`Built ${output} (version ${manifest.version})`);
} finally {
    rmSync(stage, { recursive: true, force: true });
}
