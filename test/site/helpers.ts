import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const REPO_ROOT = fileURLToPath(new URL("../..", import.meta.url));
export const SITE_DIR = path.join(REPO_ROOT, "site");

export async function readSiteFile(relativePath: string): Promise<string> {
  return readFile(path.join(SITE_DIR, relativePath), "utf8");
}

export function refs(html: string, attribute: "href" | "src"): string[] {
  return [...html.matchAll(new RegExp(`\\b${attribute}="([^"]+)"`, "g"))].map(
    (match) => match[1] ?? "",
  );
}

export function localRefs(html: string): string[] {
  return [...refs(html, "href"), ...refs(html, "src")].filter(
    (ref) => !/^(https?:|mailto:|#|\/\/)/.test(ref),
  );
}

export function missingFragmentTargets(html: string): string[] {
  const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1] ?? ""));
  const fragments = refs(html, "href")
    .filter((ref) => ref.startsWith("#") && ref.length > 1)
    .map((ref) => ref.slice(1));
  return [...new Set(fragments.filter((fragment) => !ids.has(fragment)))];
}

export function thirdPartyRequestRefs(html: string): string[] {
  const tags = [...html.matchAll(/<(script|img|link)\b[^>]*>/g)].map((match) => match[0]);
  return tags
    .filter((tag) => !/\brel="canonical"/.test(tag))
    .flatMap((tag) => [...refs(tag, "href"), ...refs(tag, "src")])
    .filter((ref) => /^(https?:)?\/\//.test(ref));
}

export async function findBrokenLocalRefs(html: string, pageFile: string): Promise<string[]> {
  const broken: string[] = [];
  for (const ref of localRefs(html)) {
    if (ref.startsWith("/")) {
      broken.push(ref);
      continue;
    }
    const [pathPart = ""] = ref.split("#");
    const [filePart = ""] = pathPart.split("?");
    const target = path.resolve(SITE_DIR, path.dirname(pageFile), filePart);
    try {
      await access(target);
    } catch {
      broken.push(ref);
    }
  }
  return broken;
}
