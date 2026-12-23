import { readFile } from "node:fs/promises";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { SITE_ASSET_COPIES, syncSiteAssets } from "../../scripts/sync-site-assets.ts";
import { REPO_ROOT } from "./helpers.ts";

describe("site assets", () => {
  beforeAll(async () => {
    await syncSiteAssets();
  });

  it("copies every published asset byte-for-byte from docs", async () => {
    for (const [source, destination] of SITE_ASSET_COPIES) {
      const [expected, actual] = await Promise.all([
        readFile(path.join(REPO_ROOT, source)),
        readFile(path.join(REPO_ROOT, destination)),
      ]);
      expect(actual.equals(expected), destination).toBe(true);
    }
  });

  it("publishes four brand assets and all seven diagrams", () => {
    const destinations = SITE_ASSET_COPIES.map(([, destination]) => destination);
    expect(destinations.filter((item) => item.startsWith("site/assets/diagrams/"))).toHaveLength(7);
    expect(destinations.filter((item) => !item.startsWith("site/assets/diagrams/"))).toEqual([
      "site/assets/letsdefer-logo.png",
      "site/assets/letsdefer-logo-512.png",
      "site/assets/letsdefer-logo-description.png",
      "site/assets/letsdefer-bot-qr.png",
    ]);
  });
});
