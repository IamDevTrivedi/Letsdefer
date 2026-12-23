import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { REPO_ROOT } from "./helpers.ts";

const read = (relative: string) => readFile(path.join(REPO_ROOT, relative), "utf8");

function deployJobPermissions(workflow: string): Record<string, string> {
  const lines = workflow
    .split(/\r?\n/)
    .filter((line) => line.trim() !== "" && !line.trim().startsWith("#"));
  const indentOf = (line: string) => line.length - line.trimStart().length;

  const jobsStart = lines.findIndex((line) => /^jobs:\s*$/.test(line));
  expect(jobsStart, "jobs: section").toBeGreaterThanOrEqual(0);

  const deployStart = lines.findIndex(
    (line, index) => index > jobsStart && indentOf(line) === 2 && line.trim() === "deploy:",
  );
  expect(deployStart, "deploy job").toBeGreaterThan(jobsStart);

  let deployEnd = deployStart + 1;
  while (deployEnd < lines.length && indentOf(lines[deployEnd] ?? "") > 2) {
    deployEnd++;
  }

  const jobLines = lines.slice(deployStart + 1, deployEnd);
  const permissionsStart = jobLines.findIndex(
    (line) => indentOf(line) === 4 && line.trim() === "permissions:",
  );
  expect(permissionsStart, "deploy job permissions block").toBeGreaterThanOrEqual(0);

  const permissions: Record<string, string> = {};
  for (const line of jobLines.slice(permissionsStart + 1)) {
    if (indentOf(line) !== 6) break;
    const match = /^ {6}([\w-]+):\s*(\S+)\s*$/.exec(line);
    expect(match, `permission entry: ${line}`).not.toBeNull();
    if (match) {
      permissions[match[1] ?? ""] = match[2] ?? "";
    }
  }
  return permissions;
}

describe("GitHub Pages workflow and docs", () => {
  it("deploys site/ through GitHub Actions after site tests and asset sync", async () => {
    const workflow = await read(".github/workflows/pages.yml");
    for (const needle of [
      "workflow_dispatch:",
      '"site/**"',
      '"docs/assets/**"',
      '"docs/diagrams/png/**"',
      '".github/workflows/pages.yml"',
      "pages: write",
      "id-token: write",
      "actions/configure-pages@v6",
      "actions/upload-pages-artifact@v5",
      "path: site",
      "actions/deploy-pages@v5",
      "npm test -- test/site",
      "node scripts/sync-site-assets.ts",
    ]) {
      expect(workflow, needle).toContain(needle);
    }
    const testStep = workflow.indexOf("npm test -- test/site");
    const syncStep = workflow.indexOf("node scripts/sync-site-assets.ts");
    const uploadStep = workflow.indexOf("actions/upload-pages-artifact@v5");
    const deployStep = workflow.indexOf("actions/deploy-pages@v5");
    expect(testStep).toBeGreaterThan(-1);
    expect(syncStep).toBeGreaterThan(testStep);
    expect(uploadStep).toBeGreaterThan(syncStep);
    expect(deployStep).toBeGreaterThan(uploadStep);
  });

  it("grants the deploy job contents, pages, and id-token permissions", async () => {
    const workflow = await read(".github/workflows/pages.yml");
    expect(deployJobPermissions(workflow)).toEqual({
      contents: "read",
      pages: "write",
      "id-token": "write",
    });
  });

  it("documents setup, URLs, and local preview", async () => {
    const docs = await read("docs/deployment.md");
    for (const needle of [
      "## Website (GitHub Pages)",
      "https://iamdevtrivedi.github.io/Letsdefer/",
      "https://iamdevtrivedi.github.io/Letsdefer/privacy.html",
      "public repository",
      "build_type=workflow",
      "npm run sync:site",
      "python3 -m http.server 8080 --directory site",
    ]) {
      expect(docs, needle).toContain(needle);
    }
  });

  it("links the README to the live site and logo", async () => {
    const readme = await read("README.md");
    for (const needle of [
      "docs/assets/letsdefer-logo-512.png",
      "https://iamdevtrivedi.github.io/Letsdefer/",
      "https://iamdevtrivedi.github.io/Letsdefer/architecture.html",
      "https://iamdevtrivedi.github.io/Letsdefer/privacy.html",
    ]) {
      expect(readme, needle).toContain(needle);
    }
  });
});
