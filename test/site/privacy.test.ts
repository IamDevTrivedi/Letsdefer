import { beforeAll, describe, expect, it } from "vitest";
import { syncSiteAssets } from "../../scripts/sync-site-assets.ts";
import {
  findBrokenLocalRefs,
  missingFragmentTargets,
  readSiteFile,
  thirdPartyRequestRefs,
} from "./helpers.ts";

describe("privacy page", () => {
  let html = "";

  beforeAll(async () => {
    await syncSiteAssets();
    html = await readSiteFile("privacy.html");
  });

  it("has metadata, one h1, and the shared nav with Privacy current", () => {
    expect(html).toContain("<title>Privacy Policy — Lets Defer</title>");
    expect(html).toContain(
      '<link rel="canonical" href="https://iamdevtrivedi.github.io/Letsdefer/privacy.html">',
    );
    expect(html).toContain('<link rel="stylesheet" href="styles.css">');
    expect(html).toContain('<a href="privacy.html" aria-current="page">Privacy</a>');
    expect(html.match(/<h1\b/g) ?? []).toHaveLength(1);
  });

  it("contains the full policy, with facts matching the bot", () => {
    expect(html).toContain("Last updated: 23 December 2026");
    for (const text of [
      "What we store",
      "How we use it",
      "Where it is stored",
      "Deletion",
      "Third parties",
      "This website",
      "Contact",
      "Changes",
      "ap-south-1",
      "30 days",
      "24 hours",
      "14 days",
      "never written to logs",
      "no cookies, analytics, or third-party requests",
      "Telegram",
      "AWS",
      "/delete &lt;number&gt;",
      "/delete all",
      "DELETED",
      "https://iamdevtrivedi.github.io/Letsdefer/privacy.html",
    ]) {
      expect(html, text).toContain(text);
    }
  });

  it("uses a real contact link and no placeholder", () => {
    expect(html).toContain('href="https://github.com/IamDevTrivedi"');
    expect(html).not.toMatch(/\[contact|TBD|TODO/i);
  });

  it("links back to the overview and architecture pages with no broken references", async () => {
    expect(html).toContain('href="index.html"');
    expect(html).toContain('href="architecture.html"');
    expect(missingFragmentTargets(html)).toEqual([]);
    expect(await findBrokenLocalRefs(html, "privacy.html")).toEqual([]);
    expect(thirdPartyRequestRefs(html)).toEqual([]);
    expect(html).not.toContain("<script");
  });
});
