import { beforeAll, describe, expect, it } from "vitest";
import { syncSiteAssets } from "../../scripts/sync-site-assets.ts";
import {
  findBrokenLocalRefs,
  missingFragmentTargets,
  readSiteFile,
  refs,
  thirdPartyRequestRefs,
} from "./helpers.ts";

describe("landing page", () => {
  let html = "";

  beforeAll(async () => {
    await syncSiteAssets();
    html = await readSiteFile("index.html");
  });

  it("has metadata, one h1, and a local stylesheet", () => {
    expect(html).toContain("<title>Lets Defer — Telegram reminders, right on time</title>");
    expect(html).toContain('<meta name="viewport" content="width=device-width, initial-scale=1">');
    expect(html).toContain('<link rel="stylesheet" href="styles.css">');
    expect(html).toContain(
      '<link rel="canonical" href="https://iamdevtrivedi.github.io/Letsdefer/">',
    );
    expect(html).toContain(
      'property="og:image" content="https://iamdevtrivedi.github.io/Letsdefer/assets/letsdefer-logo-description.png"',
    );
    expect(html.match(/<h1\b/g) ?? []).toHaveLength(1);
    expect(html).toContain('href="https://t.me/letsdefer_bot"');
    expect(html).toContain('aria-current="page"');
  });

  it("covers the format, examples, features, and every command", () => {
    for (const text of [
      "DD MMM [YYYY] HH:MM[am|pm] your task",
      "25 Dec 6:00pm call the bank",
      "25 Dec 2026 18:00 pay the rent",
      "Fast, natural input",
      "Time zone aware",
      "Clear reminders",
      "One-tap cancel",
      "Private by design",
      "/start",
      "/help",
      "/list",
      "/mytime",
      "/changetimezone",
      "/delete &lt;number&gt;",
      "/delete all",
    ]) {
      expect(html, text).toContain(text);
    }
  });

  it("links to the bot, architecture, and privacy pages with no broken references", async () => {
    expect(html).toContain("architecture.html");
    expect(html).toContain("privacy.html");
    expect(refs(html, "href")).toEqual(expect.arrayContaining(["#how-it-works", "#commands"]));
    expect(missingFragmentTargets(html)).toEqual([]);
    expect(await findBrokenLocalRefs(html, "index.html")).toEqual([]);
    expect(thirdPartyRequestRefs(html)).toEqual([]);
    expect(html).not.toContain("<script");
  });

  it("defines the shared palette and responsive rules", async () => {
    const css = await readSiteFile("styles.css");
    for (const token of [
      "--paper: #f5f5f5",
      "--ink: #2d3142",
      "--muted: #4f5d75",
      "--accent: #bf4520",
      "--link: #2e5aa8",
    ]) {
      expect(css).toContain(token);
    }
    expect(css).toContain("@media");
    expect(css).toContain("max-width: 100%");
    expect(css).toContain("overflow-x: auto");
    expect(css).not.toMatch(/@import\b/i);
    expect(css).not.toMatch(/url\(\s*["']?\s*(?:https?:)?\/\//i);
  });
});
