import { beforeAll, describe, expect, it } from "vitest";
import { syncSiteAssets } from "../../scripts/sync-site-assets.ts";
import {
  findBrokenLocalRefs,
  missingFragmentTargets,
  readSiteFile,
  thirdPartyRequestRefs,
} from "./helpers.ts";

const DIAGRAMS = [
  ["system-architecture.png", 2752, 2040],
  ["defer-sequence.png", 2752, 1920],
  ["defer-lifecycle.png", 2112, 1680],
  ["l1-routing-flow.png", 2112, 1680],
  ["dynamodb-er.png", 2112, 1680],
  ["ci-cd-pipeline.png", 2752, 1920],
  ["credential-chain.png", 2752, 1920],
] as const;

const SECTIONS = ["system", "lifecycle", "routing", "data", "stack", "pipeline", "decisions"];

describe("architecture page", () => {
  let html = "";

  beforeAll(async () => {
    await syncSiteAssets();
    html = await readSiteFile("architecture.html");
  });

  it("has metadata, one h1, and the shared nav with Architecture current", () => {
    expect(html).toContain("<title>Architecture &amp; tech — Lets Defer</title>");
    expect(html).toContain(
      '<link rel="canonical" href="https://iamdevtrivedi.github.io/Letsdefer/architecture.html">',
    );
    expect(html).toContain('<link rel="stylesheet" href="styles.css">');
    expect(html).toContain('<a href="architecture.html" aria-current="page">Architecture</a>');
    expect(html.match(/<h1\b/g) ?? []).toHaveLength(1);
  });

  it("embeds all seven diagrams with dimensions, alt text, and lazy loading", () => {
    for (const [file, width, height] of DIAGRAMS) {
      const tag = html.match(new RegExp(`<img[^>]*src="assets/diagrams/${file}"[^>]*>`))?.[0] ?? "";
      expect(tag, file).toContain(`width="${width}"`);
      expect(tag, file).toContain(`height="${height}"`);
      expect(tag, file).toContain('loading="lazy"');
      expect(tag, file).toMatch(/alt="[^"]{20,}"/);
    }
  });

  it("covers every section, the stack, and the behaviour facts", () => {
    for (const id of SECTIONS) {
      expect(html, id).toContain(`id="${id}"`);
    }
    for (const text of [
      "Function URL",
      "Lambda L1",
      "Lambda L2",
      "DynamoDB",
      "EventBridge Scheduler",
      "SQS dead-letter queue",
      "CloudWatch",
      "SSM Parameter Store",
      "Terraform",
      "GitHub Actions",
      "OIDC",
      "Node.js 26",
      "TypeScript 7.1",
      "ap-south-1",
      "PENDING",
      "SENT",
      "DELETED",
      "FAILED",
      "403",
      "30 days",
      "24 hours",
      "never logged",
      "by-user",
      "at most once",
    ]) {
      expect(html, text).toContain(text);
    }
  });

  it("links back to the overview and privacy pages with no broken references", async () => {
    expect(html).toContain('href="index.html"');
    expect(html).toContain('href="privacy.html"');
    expect(missingFragmentTargets(html)).toEqual([]);
    expect(await findBrokenLocalRefs(html, "architecture.html")).toEqual([]);
    expect(thirdPartyRequestRefs(html)).toEqual([]);
    expect(html).not.toContain("<script");
  });
});
