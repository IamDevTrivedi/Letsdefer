import { randomUUID } from "node:crypto";
import { copyFile, mkdir, rename, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = fileURLToPath(new URL("..", import.meta.url));

export const SITE_ASSET_COPIES: readonly (readonly [source: string, destination: string])[] = [
  ["docs/assets/letsdefer-logo.png", "site/assets/letsdefer-logo.png"],
  ["docs/assets/letsdefer-logo-512.png", "site/assets/letsdefer-logo-512.png"],
  ["docs/assets/letsdefer-logo-description.png", "site/assets/letsdefer-logo-description.png"],
  ["docs/assets/letsdefer-bot-qr.png", "site/assets/letsdefer-bot-qr.png"],
  ["docs/diagrams/png/system-architecture.png", "site/assets/diagrams/system-architecture.png"],
  ["docs/diagrams/png/defer-sequence.png", "site/assets/diagrams/defer-sequence.png"],
  ["docs/diagrams/png/defer-lifecycle.png", "site/assets/diagrams/defer-lifecycle.png"],
  ["docs/diagrams/png/l1-routing-flow.png", "site/assets/diagrams/l1-routing-flow.png"],
  ["docs/diagrams/png/dynamodb-er.png", "site/assets/diagrams/dynamodb-er.png"],
  ["docs/diagrams/png/ci-cd-pipeline.png", "site/assets/diagrams/ci-cd-pipeline.png"],
  ["docs/diagrams/png/credential-chain.png", "site/assets/diagrams/credential-chain.png"],
];

export async function syncSiteAssets(rootDir = REPO_ROOT): Promise<void> {
  for (const [source, destination] of SITE_ASSET_COPIES) {
    const target = path.join(rootDir, destination);
    const temp = path.join(
      path.dirname(target),
      `.${path.basename(target)}.${process.pid}.${randomUUID()}.tmp`,
    );
    await mkdir(path.dirname(target), { recursive: true });
    try {
      await copyFile(path.join(rootDir, source), temp);
      await rename(temp, target);
    } catch (error) {
      await rm(temp, { force: true });
      throw error;
    }
  }
}

if (
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  await syncSiteAssets();
}
