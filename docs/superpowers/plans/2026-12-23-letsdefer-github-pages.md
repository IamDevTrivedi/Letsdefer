# Lets Defer GitHub Pages Site Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Publish one static GitHub Pages website for Lets Defer that serves as the product landing page, the architecture and technology overview, and the hosted privacy policy URL required by BotFather.

**Architecture:** A zero-dependency static site in `site/` (three HTML pages and one shared stylesheet; no JavaScript, no framework, no build step) deployed by a new `.github/workflows/pages.yml` GitHub Actions workflow. Images stay in `docs/` as the single source of truth and are copied into the gitignored `site/assets/` by `scripts/sync-site-assets.ts` before every local preview, test run, and deploy. Vitest tests under `test/site/` read the HTML and workflow files and pin content, links, metadata, asset sync, and privacy facts.

**Tech Stack:** Static HTML5 + CSS (system fonts only), Node.js 26 (runs TypeScript scripts natively), Vitest 5.1, GitHub Actions (`configure-pages@v6`, `upload-pages-artifact@v5`, `deploy-pages@v5`), GitHub Pages. No new npm, Python, or system dependency.

**Spec:** The request of 2026-12-23 ("Make a proper github page for this project ... marketing ... architecture and tech side explained ... privacy policy page for the telegram bot. All will be in one website"), plus `spec.md` and `src/` (product behaviour the copy must match), `README.md` (marketing copy and commands), `docs/deployment.md` (operations facts), `docs/diagrams/README.md` (diagram inventory), and the Decisions table below. No separate design doc exists; this plan is the written design.

## Global Constraints

- Node 26: local TypeScript imports end in `.ts`; types use `import type`; `erasableSyntaxOnly` means no enums, namespaces, parameter properties or decorators; TypeScript 7.1 strict mode.
- `npm run check` (`biome check .`, `tsc --noEmit`, `vitest run`, `node scripts/build.ts`) must pass. Biome checks `site/*.html` and `site/styles.css` too; run `npm run lint:fix` if formatting is flagged, then re-run `npm run check`.
- Zero new dependencies: no npm packages, no Python, no CSS framework, no font files, no JavaScript. The site is plain HTML5 + one CSS file; system font stacks only.
- The site is self-contained and privacy-consistent: no external fonts, CDNs, analytics, cookies, or scripts. The only third-party URLs are ordinary `<a href>` links (`https://t.me/letsdefer_bot`, `https://github.com/IamDevTrivedi`, `https://github.com/IamDevTrivedi/Letsdefer`); canonical/Open Graph meta URLs are absolute on the Pages origin.
- All local `href`/`src` values inside `site/` are relative and never start with `/`, because a GitHub project site is served from the `/Letsdefer/` subpath. Examples: `styles.css`, `assets/letsdefer-logo-512.png`, `architecture.html`, `#commands`.
- Canonical origin: `https://iamdevtrivedi.github.io/Letsdefer/`. Page URLs: the origin above (`index.html`), `https://iamdevtrivedi.github.io/Letsdefer/architecture.html`, `https://iamdevtrivedi.github.io/Letsdefer/privacy.html`. The last one is the URL to give BotFather for **Edit Privacy Policy**.
- Palette tokens from `docs/diagrams/raw/*.html`: paper `#f5f5f5`, ink `#2d3142`, muted `#4f5d75`, accent `#bf4520`, link blue `#2e5aa8`; lines use `rgba(45,49,66,0.14)`; cards may use `#ffffff`. Body text is ink on paper; text on accent buttons is white; secondary text is muted.
- Site copy is plain text with no emojis, and every factual claim must match this repository's README, code, and docs. Do not invent metrics, user counts, testimonials, or screenshots.
- Every page has `<html lang="en">`, `<meta charset="utf-8">`, the responsive viewport meta, exactly one `<h1>`, a skip link to `#main` on `<main id="main">`, a shared header and footer, and `aria-current="page"` on its own primary-nav link.
- Every `<img>` has an `alt` attribute (empty `alt=""` only for decorative brand marks next to visible text) and numeric `width`/`height`; content images have meaningful alt text.
- Assets: `docs/assets/*.png` and `docs/diagrams/png/*.png` are the only sources. `site/assets/` is generated, listed in `.gitignore`, and never edited by hand or committed. `scripts/sync-site-assets.ts` is the only writer.
- Scope: do not modify `.github/workflows/ci.yml`, `infra/`, `src/`, `spec.md`, or the logo PNGs. The existing `ci.yml` already runs `npm test`, so it picks up `test/site/**` once Vitest's include covers it.
- Repository prerequisite: the GitHub repository `IamDevTrivedi/Letsdefer` is currently private. GitHub Pages on a private repository requires a paid GitHub plan that allows it; otherwise the repository must be made public. One-time setup (done by the user, not by a script in this plan): **Settings > Pages > Build and deployment > Source = GitHub Actions** (or `gh api --method POST repos/IamDevTrivedi/Letsdefer/pages -f build_type=workflow`). Document these in `docs/deployment.md`.
- Git: `git add` and `git commit` need the user's explicit permission (standing rule). Ask once before Task 1's commit, naming all five commits in this plan (one per task). Pushing is asked for separately at the end; a push to `main` triggers the Pages deploy.

## Review Focus

Five failure modes the request implies that a happy-path build would miss. Each has a test in the task that owns it:

1. A project Pages site lives under `/Letsdefer/`, so an absolute local link like `/assets/x.png` breaks live even though it works at `/` locally. Tests "links to the architecture and privacy pages with no broken references" (Task 2) and the link checks in Tasks 3 and 4 use a helper that marks leading-slash refs as broken.
2. Synced images drifting from `docs/` after a logo or diagram update. Test "copies every published asset byte-for-byte from docs" (Task 1) and "deploys site/ through GitHub Actions after site tests and asset sync" (Task 5), which pins the sync step before upload.
3. The privacy page shipping a `[contact email]` placeholder or a claim the code does not keep (reminder text, retention windows, region), or a page quietly loading a third-party font/script. Tests "contains the full policy, with facts matching the bot", "uses a real contact link and no placeholder" (Task 4), and the `thirdPartyRequestRefs` assertions in Tasks 2–4.
4. A 360px-wide phone overflowing horizontally on wide diagrams or the commands table. Test "defines the shared palette and responsive rules" (Task 2) pins `@media`, `max-width: 100%`, and `overflow-x: auto`; diagram images also carry `width`/`height` and meaningful alt text (Task 3).
5. A nav link without active state or an in-page anchor (`#how-it-works`, `#commands`, `#main`) with no matching `id`. `missingFragmentTargets` and `aria-current="page"` assertions in Tasks 2–4.

## Decisions

| # | Question | Decision | Task |
|---|---|---|---|
| 1 | Site stack | Hand-written static HTML + one CSS file under `site/`, no JavaScript, no framework, no build step, system fonts only. Keeps the repo dependency-free, fast, and free of third-party requests; nothing else gives full control of the marketing layout for less setup. | 2–4 |
| 2 | Pages and URLs | Three pages: `index.html` (marketing), `architecture.html` (architecture + tech), `privacy.html` (policy). Canonical base is `https://iamdevtrivedi.github.io/Letsdefer/`; all local refs relative. | 2–4 |
| 3 | Image pipeline | `docs/` stays the single source of truth. `scripts/sync-site-assets.ts` copies 4 brand assets + 7 diagrams into `site/assets/` (gitignored). Tests call the exported `syncSiteAssets()`; the Pages workflow runs it before upload. No committed duplicate binaries. | 1, 5 |
| 4 | Shared design | Palette from the diagram set (paper `#f5f5f5`, ink `#2d3142`, muted `#4f5d75`, accent `#bf4520`, link `#2e5aa8`). Sans system stack for text, monospace for eyebrows/code/commands. Shared header (brand logo + Overview / Architecture / Privacy + "Open the bot" accent button) and footer on all pages. | 2 |
| 5 | Brand images | Header/footer brand mark and favicon use `assets/letsdefer-logo-512.png`; landing "How it works" shows the QR as `assets/letsdefer-bot-qr.png`; `og:image` everywhere is `https://iamdevtrivedi.github.io/Letsdefer/assets/letsdefer-logo-description.png` (the 640×360 banner). | 2–4 |
| 6 | Privacy contact | Use the maintainer's public GitHub profile `https://github.com/IamDevTrivedi` in both Deletion and Contact; no email placeholder, no `[contact email]`, no TBD. | 4 |
| 7 | Policy additions | Keep the policy text approved in chat on 2026-12-23 and add a "This website" section ("no cookies, analytics, or third-party requests") and the privacy URL in "Changes". State that deleted records are marked `DELETED` and expire automatically. | 4 |
| 8 | Deploy pipeline | New `.github/workflows/pages.yml` on pushes to `main` touching `site/**`, asset sources, the sync script, site tests, Vitest config, package files, `.node-version`, or the workflow itself, plus `workflow_dispatch`. It runs `npm ci`, `npm test -- test/site`, syncs assets, uploads `site/`, and deploys with official Pages actions. Existing `ci.yml` is untouched. | 5 |
| 9 | Pages prerequisite | Repo must be public (free plan) or on a Pages-capable paid plan; Pages Source must be set to GitHub Actions once. Documented in `docs/deployment.md`; not automated here. | 5 |
| 10 | Repo docs | README gets the logo and links to the live site, architecture page, and privacy page; `docs/deployment.md` gets a "Website (GitHub Pages)" section with URLs, one-time setup, deploy trigger, and local preview (`npm run sync:site && python3 -m http.server 8080 --directory site`). `package.json` adds `"sync:site": "node scripts/sync-site-assets.ts"`. | 1, 5 |
| 11 | Test harness | Vitest unit include becomes `["src/**/*.test.ts", "test/site/**/*.test.ts"]`. Shared helpers live in `test/site/helpers.ts` (not a test file). Tests read HTML/CSS/YAML/markdown as text and check local files with `node:fs/promises`; no new test dependency. | 1–5 |
| 12 | Architecture copy scope | Every diagram in `docs/diagrams/png/` appears with caption and exact dimensions; sections cover system, lifecycle, routing/safety, data model, stack, CI/CD + credentials, and design choices. Facts come from `README.md`, `spec.md`, `docs/deployment.md`, the MVP plan's Decisions table, and the diagrams README. | 3 |

## File Structure

```
site/
├── index.html                     # Task 2: marketing landing page
├── architecture.html              # Task 3: architecture + tech stack, 7 diagrams
├── privacy.html                   # Task 4: privacy policy (BotFather URL)
├── styles.css                     # Tasks 2–4: shared design system + landing, figure/stack, prose styles
└── assets/                        # generated by sync script; gitignored (Task 1)
scripts/
└── sync-site-assets.ts            # Task 1: copies brand assets + diagrams into site/assets/
test/site/
├── helpers.ts                     # Task 1: REPO_ROOT, SITE_DIR, readSiteFile, refs, localRefs, findBrokenLocalRefs, missingFragmentTargets, thirdPartyRequestRefs
├── helpers.test.ts                # Task 1
├── assets.test.ts                 # Task 1
├── landing.test.ts                # Task 2
├── architecture.test.ts           # Task 3
├── privacy.test.ts                # Task 4
└── workflow.test.ts               # Task 5
.github/workflows/pages.yml        # Task 5
vitest.config.ts                   # Task 1: include test/site
package.json                       # Task 1: sync:site script
.gitignore                         # Task 1: site/assets/
docs/deployment.md                 # Task 5: Website (GitHub Pages) section
README.md                          # Task 5: logo + live site links
```

---

### Task 1: Site asset sync and test harness

**Files:**
- Create: `scripts/sync-site-assets.ts`
- Create: `test/site/helpers.ts`, `test/site/helpers.test.ts`, `test/site/assets.test.ts`
- Modify: `vitest.config.ts`, `package.json`, `.gitignore`

**Interfaces:**
- Produces (Tests 2–5 import these):
  - `SITE_ASSET_COPIES: readonly (readonly [source: string, destination: string])[]` — repo-relative paths, in this exact order: the 4 brand assets (`docs/assets/letsdefer-logo.png`, `letsdefer-logo-512.png`, `letsdefer-logo-description.png`, `letsdefer-bot-qr.png` → `site/assets/<same name>`) followed by the 7 diagrams (`system-architecture.png`, `defer-sequence.png`, `defer-lifecycle.png`, `l1-routing-flow.png`, `dynamodb-er.png`, `ci-cd-pipeline.png`, `credential-chain.png` from `docs/diagrams/png/` → `site/assets/diagrams/<same name>`).
  - `syncSiteAssets(rootDir?: string): Promise<void>` — defaults to repo root; `mkdir({ recursive: true })` then `copyFile` for each pair. CLI entry runs it when `process.argv[1]` resolves to the script file.
  - `REPO_ROOT: string`, `SITE_DIR: string`, `readSiteFile(relativePath: string): Promise<string>`, `refs(html: string, attribute: "href" | "src"): string[]`, `localRefs(html: string): string[]` (drops refs starting `http:`, `https:`, `mailto:`, `#`, `//`), `findBrokenLocalRefs(html: string, pageFile: string): Promise<string[]>` (a leading `/` ref counts as broken; otherwise resolves against `SITE_DIR` + dirname of `pageFile`, strips `#...` and `?...`, checks `access`), `missingFragmentTargets(html: string): string[]` (same-page `href="#id"` with no matching `id="..."`), `thirdPartyRequestRefs(html: string): string[]` (refs starting `http(s)://` or `//` on `<script>`, `<img>`, or `<link>` tags except `<link rel="canonical">`).

- [ ] **Step 1: Write the failing helper and asset tests**

**File: `test/site/helpers.ts`**
```ts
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
  const ids = new Set(
    [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1] ?? ""),
  );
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
```

**File: `test/site/helpers.test.ts`**
```ts
import { describe, expect, it } from "vitest";
import { localRefs, missingFragmentTargets, thirdPartyRequestRefs } from "./helpers.ts";

describe("site test helpers", () => {
  it("keeps relative links and drops external links, mail links, and fragments", () => {
    const html = `<a href="architecture.html">A</a><a href="#commands">C</a><a href="https://t.me/x">T</a><img src="assets/a.png">`;
    expect(localRefs(html)).toEqual(["architecture.html", "assets/a.png"]);
  });

  it("finds fragment links without a matching id", () => {
    expect(missingFragmentTargets(`<a href="#ok">ok</a><h2 id="ok">Ok</h2>`)).toEqual([]);
    expect(missingFragmentTargets(`<a href="#nope">no</a>`)).toEqual(["nope"]);
  });

  it("flags third-party scripts, images, and stylesheets but not canonical links", () => {
    const html = `<link rel="canonical" href="https://example.com/"><script src="https://cdn.example.com/x.js"></script>`;
    expect(thirdPartyRequestRefs(html)).toEqual(["https://cdn.example.com/x.js"]);
  });
});
```

**File: `test/site/assets.test.ts`**
```ts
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
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run test/site`
Expected: FAIL — `No test files found`, because `vitest.config.ts` does not include `test/site/**/*.test.ts` yet; after adding the include it fails with `Cannot find module '../../scripts/sync-site-assets.ts'`.

- [ ] **Step 3: Implement `scripts/sync-site-assets.ts` and wire the harness**

Implement the exported list and function from the Interfaces block using `node:fs/promises` (`copyFile`, `mkdir`), `node:path`, and `node:url`. The CLI guard is:
```ts
if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await syncSiteAssets();
}
```
Modify:
- `vitest.config.ts`: `include: ["src/**/*.test.ts", "test/site/**/*.test.ts"]`.
- `package.json`: add `"sync:site": "node scripts/sync-site-assets.ts"` after `"build"`.
- `.gitignore`: append `site/assets/`.

- [ ] **Step 4: Run tests, typecheck, and lint; verify they pass**

Run: `npm run sync:site && npx vitest run test/site`
Expected: PASS — 5 tests (`helpers.test.ts` 3, `assets.test.ts` 2).
Run: `npm run lint && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add scripts/sync-site-assets.ts test/site/helpers.ts test/site/helpers.test.ts test/site/assets.test.ts vitest.config.ts package.json .gitignore
git commit -m "add site asset sync and test harness"
```

### Task 2: Shared design system and marketing landing page

**Files:**
- Create: `site/styles.css`, `site/index.html`, `test/site/landing.test.ts`
- Test: `test/site/landing.test.ts`

**Interfaces:**
- Consumes: `syncSiteAssets`, `readSiteFile`, `findBrokenLocalRefs`, `missingFragmentTargets`, `refs`, `thirdPartyRequestRefs` from Tasks 1's files.
- Produces: shared header/footer markup and CSS classes reused verbatim by Tasks 3 and 4: `.wrap`, `.skip-link`, `.site-header`, `.header-inner`, `.brand`, `.site-nav`, `.btn`, `.btn-accent`, `.site-footer`, `.footer-inner`, `.footer-brand`, `.footer-nav`, `.eyebrow`, `.lede`.

- [ ] **Step 1: Write the failing test**

**File: `test/site/landing.test.ts`**
```ts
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
    expect(html).toContain(
      '<meta name="viewport" content="width=device-width, initial-scale=1">',
    );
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
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run test/site/landing.test.ts`
Expected: FAIL — `ENOENT ... site/index.html`.

- [ ] **Step 3: Create the shared stylesheet and landing page**

**Shared `<head>` for all pages (Tasks 2–4):**
- First children: `<meta charset="utf-8">`, viewport meta exactly `<meta name="viewport" content="width=device-width, initial-scale=1">`, page `<title>`, `<meta name="description" content="...">`, `<meta name="theme-color" content="#2d3142">`, `<link rel="icon" type="image/png" href="assets/letsdefer-logo-512.png">`, `<link rel="stylesheet" href="styles.css">`, `<link rel="canonical" href="...">`, `og:type` `website`, `og:title`, `og:description`, `og:url` (same as canonical), `og:image` `https://iamdevtrivedi.github.io/Letsdefer/assets/letsdefer-logo-description.png`, `twitter:card` `summary_large_image`.
- Body structure: `<a class="skip-link" href="#main">Skip to content</a>`; header:
```html
<header class="site-header">
  <div class="wrap header-inner">
    <a class="brand" href="index.html" aria-label="Lets Defer home">
      <img src="assets/letsdefer-logo-512.png" alt="" width="36" height="36">
      <span>Lets Defer</span>
    </a>
    <nav class="site-nav" aria-label="Primary">
      <a href="index.html" aria-current="page">Overview</a>
      <a href="architecture.html">Architecture</a>
      <a href="privacy.html">Privacy</a>
      <a class="btn btn-accent" href="https://t.me/letsdefer_bot">Open the bot</a>
    </nav>
  </div>
</header>
```
  On other pages put `aria-current="page"` on that page's link instead (Task 3/4 use `Architecture` / `Privacy`).
- Footer on every page:
```html
<footer class="site-footer">
  <div class="wrap footer-inner">
    <div class="footer-brand">
      <img src="assets/letsdefer-logo-512.png" alt="" width="36" height="36">
      <div>
        <p class="footer-title">Lets Defer</p>
        <p class="footer-tagline">Text yourself a task with a date and time. Get reminded right on time, in your own time zone.</p>
      </div>
    </div>
    <nav class="footer-nav" aria-label="Footer">
      <a href="index.html">Overview</a>
      <a href="architecture.html">Architecture</a>
      <a href="privacy.html">Privacy Policy</a>
      <a href="https://t.me/letsdefer_bot">Telegram</a>
      <a href="https://github.com/IamDevTrivedi/Letsdefer">GitHub</a>
    </nav>
  </div>
</footer>
```
- Wrap page content in `<main id="main">`.

**`site/index.html` copy (exact strings):**
- Title: `Lets Defer — Telegram reminders, right on time`
- Description: `Text yourself a task with a date and time on Telegram. Lets Defer reminds you right on time, in your time zone.`
- Canonical/og:url: `https://iamdevtrivedi.github.io/Letsdefer/`
- Hero: eyebrow `Telegram reminder bot`; `<h1>Text yourself a task. Get reminded right on time.</h1>`; lede `Lets Defer is a Telegram bot that turns one plain message into a reminder in your own time zone. No forms, no menus, no calendar apps.`; buttons `Open @letsdefer_bot on Telegram` → `https://t.me/letsdefer_bot` (`.btn .btn-primary`) and `See how it works` → `#how-it-works` (`.btn .btn-ghost`).
- Hero visual: `<aside class="chat-card" aria-label="Example reminder conversation">` with label `A reminder in two messages`, user bubble `25 Dec 6:00pm call the bank`, bot bubble `Got it. I'll remind you about "call the bank" tomorrow at 6 PM. Defer #1` plus `<span class="delete-chip">Delete</span>`, then reminder bubble `Reminder: call the bank` (`.bubble .bubble-bot .bubble-reminder`). These bubbles are static text, not buttons.
- Features `<section>` with `<h2>Why Lets Defer</h2>` and five `.feature-card` articles, each using the README "Why Lets Defer" title and paragraph verbatim: `Fast, natural input`, `Time zone aware`, `Clear reminders`, `One-tap cancel`, `Private by design` (escape `<your task>` as `&lt;your task&gt;` inside `<code>`).
- How it works `<section id="how-it-works">`, `<h2>How it works</h2>`, ordered list exactly: `Open @letsdefer_bot and tap Start.`, `Pick your time zone from the list.`, `Send a task starting with a date and time.` Examples block `<pre><code>` with lines `25 Dec 6:00pm call the bank` and `25 Dec 2026 18:00 pay the rent`; paragraph `Format: <code>DD MMM [YYYY] HH:MM[am|pm] your task</code>`. QR `<figure class="qr-card">` with `<img src="assets/letsdefer-bot-qr.png" alt="QR code to open @letsdefer_bot on Telegram" width="1168" height="1249">` and `<figcaption>Scan to open <a href="https://t.me/letsdefer_bot">@letsdefer_bot</a></figcaption>`.
- Commands `<section id="commands">`, `<h2>Commands</h2>`, `<div class="table-scroll"><table class="commands-table">` with columns `Command` and `What it does` and the seven rows from `README.md` verbatim: `/start`, `/help`, `/list`, `/mytime`, `/changetimezone`, `/delete <number>` (write `/delete &lt;number&gt;` inside `<code>`), `/delete all`. Each command in `<code>`.
- Teaser `<section>` with two `.teaser-card` articles: heading `Architecture & tech`, link `architecture.html` text `Explore the architecture`, body `Two Lambdas, one DynamoDB table, EventBridge Scheduler, and Terraform — see how a message becomes a reminder.`; heading `Privacy Policy`, link `privacy.html` text `Read the privacy policy`, body `What the bot stores, where it lives in AWS ap-south-1, and how deletion works.`

**`site/styles.css` requirements:**
- `:root` defines exactly these tokens (one per line): `--paper: #f5f5f5;`, `--ink: #2d3142;`, `--muted: #4f5d75;`, `--accent: #bf4520;`, `--link: #2e5aa8;`, `--card: #ffffff;`, `--line: rgba(45, 49, 66, 0.14);`, `--radius: 16px;`, `--font-sans: system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;`, `--font-mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;`.
- Base: `box-sizing: border-box`, zero body margin, `body` paper background / ink text / sans font / line-height 1.6; `img { max-width: 100%; height: auto; display: block; }`; monospace styling for `code`, `pre`, `.eyebrow`; `.wrap { width: min(1120px, 100% - 2.5rem); margin-inline: auto; }`.
- Accessibility: `.skip-link` hidden off-screen until `:focus`; visible `:focus-visible { outline: 3px solid var(--link); outline-offset: 3px; }`; reduced-motion media query disables smooth scroll.
- Header/nav: sticky translucent paper header with bottom `1px solid var(--line)`; `.header-inner` flex with wrap; `.brand` flex row with `img { width: 36px; height: 36px; border-radius: 9px; }`; `.site-nav` flex wrap links; `.btn` pill buttons; `.btn-primary` ink background + white text; `.btn-accent` accent background + white text; `.btn-ghost` transparent with `1px solid var(--line)`.
- Landing: `.hero` with `.hero-grid` two columns collapsing to one under `@media (max-width: 860px)`; `h1` with `clamp(2.4rem, 5vw, 4rem)`, tight line-height/letter-spacing; `.lede` muted max-width 56ch; `.hero-actions` flex wrap; `.chat-card` white card with subtle shadow; `.bubble` / `.bubble-user` (ink background, white text, `margin-left: auto`) / `.bubble-bot` / `.bubble-reminder` (4px accent left border) / `.delete-chip`; `.features-grid` `repeat(auto-fit, minmax(240px, 1fr))`; `.feature-card`, `.teaser-grid`, `.teaser-card`, `.steps`, `.qr-card` (white card, QR image displayed at `width: 170px; height: auto;`), `.table-scroll { overflow-x: auto; }`, `.commands-table` full-width, left-aligned, comfortable cell padding, horizontal rule borders.
- Footer: ink background, paper text, `.footer-inner` flex wrap space-between, brand logo `36px` rounded, `.footer-nav` links wrap with paper color and accent hover.
- Mobile `@media (max-width: 560px)`: `.site-header` positioning static (or header wraps), h1 size reduced, padding tightened, buttons full width where needed.
- No external `@import`, `url(http...)`, or web fonts.

- [ ] **Step 4: Run the test, lint, and typecheck; verify they pass**

Run: `npx vitest run test/site`
Expected: PASS — helpers (3), assets (2), landing (4) = 9 tests.
Run: `npm run lint && npm run typecheck`
Expected: PASS (run `npm run lint:fix` first if Biome formats HTML/CSS, then re-run).

- [ ] **Step 5: Commit**

```bash
git add site/index.html site/styles.css test/site/landing.test.ts
git commit -m "add landing page and shared site styles"
```

### Task 3: Architecture and technology page

**Files:**
- Create: `site/architecture.html`, `test/site/architecture.test.ts`
- Modify: `site/styles.css`

**Interfaces:**
- Consumes: shared header/footer markup and `.wrap`, `.eyebrow`, `.lede`, `.btn` classes from Task 2; synced `site/assets/diagrams/*.png` from Task 1; test helpers from Task 1.
- Produces: seven `<figure class="figure">` blocks, `.page-hero`, `.stat-grid`, `.stack-grid`, `.section`, `.closing-links` CSS classes. Task 4 reuses `.page-hero`, `.section`, `.closing-links`.

- [ ] **Step 1: Write the failing test**

**File: `test/site/architecture.test.ts`**
```ts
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
      const tag =
        html.match(new RegExp(`<img[^>]*src="assets/diagrams/${file}"[^>]*>`))?.[0] ?? "";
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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run test/site/architecture.test.ts`
Expected: FAIL — `ENOENT ... site/architecture.html`.

- [ ] **Step 3: Create the architecture page and extend the stylesheet**

Use the shared `<head>`, header (with `aria-current="page"` on the Architecture link), `<main id="main">`, and footer from Task 2. Page-specific `<head>` values:
- `<title>Architecture &amp; tech — Lets Defer</title>`
- description `How Lets Defer works: AWS Lambda L1 and L2, DynamoDB, EventBridge Scheduler, SQS dead-letter queue, Terraform, and GitHub Actions OIDC.`
- canonical/og:url `https://iamdevtrivedi.github.io/Letsdefer/architecture.html`

**Copy (exact strings):**
- `.page-hero`: eyebrow `Architecture & tech`; `<h1>How Lets Defer works under the hood</h1>`; lede `A small serverless system on AWS: a webhook Lambda that takes your message, one DynamoDB table that remembers it, and a one-time EventBridge schedule that fires the reminder.`
- `.stat-grid` with five `.stat-card` items:
  1. `2 Lambdas` — `L1 handles webhooks and commands; L2 delivers reminders.`
  2. `1 DynamoDB table` — `Users, defers, and update claims in one table.`
  3. `1 schedule per Defer` — `A one-time EventBridge schedule that deletes itself after firing.`
  4. `400+ time zones` — `Standard IANA zones with daylight saving handled.`
  5. `ap-south-1` — `Every AWS resource lives in Mumbai.`
- `<section id="system" class="section">` — `<h2>System at a glance</h2>`; figure `assets/diagrams/system-architecture.png` (2752×2040, `loading="lazy"`, caption `Serverless architecture across Telegram, AWS ap-south-1, and the failure path.`); paragraph: `Telegram POSTs every update to Lambda L1 through a public Lambda Function URL, guarded by a secret header. L1 checks the header, claims the update ID so a resend changes nothing, routes the command or message, stores each Defer in DynamoDB, and creates one EventBridge schedule. At fire time EventBridge Scheduler invokes Lambda L2 with the Defer ID; L2 reads the record and sends the reminder through the Telegram Bot API. Secrets come from SSM Parameter Store at runtime and are cached per Lambda container.`
- `<section id="lifecycle" class="section">` — `<h2>The life of a Defer</h2>`; figures `defer-sequence.png` (2752×1920, caption `Create phase and fire phase across Telegram, L1, DynamoDB, Scheduler, and L2.`) and `defer-lifecycle.png` (2112×1680, caption `Defer state machine: Draft to PENDING, then SENT, DELETED, or FAILED.`); paragraph: `A Defer starts PENDING. L2 marks it SENT after delivery; a Telegram 403 marks it FAILED as undeliverable; deleting marks it DELETED and cancels the schedule. If scheduling fails, L1 removes the new record and tells the user nothing was saved. Delivery errors are retried by Lambda, then land in the SQS dead-letter queue and raise a CloudWatch alarm. Conditional DynamoDB writes ensure each Defer is settled at most once. Reminder text is never logged. Records expire 30 days after fire time through DynamoDB TTL; update claims expire after 24 hours.`
- `<section id="routing" class="section">` — `<h2>Routing and safety in L1</h2>`; figure `l1-routing-flow.png` (2112×1680, caption `How L1 guards, deduplicates, and routes each Telegram update.`); paragraph: `Only private chats are handled; group chats are ignored. Requests without Telegram's webhook secret get a 401 and touch nothing. Each update ID is claimed in DynamoDB for 24 hours, so a resent webhook is a no-op. Commands, inline-button callbacks, and Defer messages each take their own branch, and a user with no time zone gets the zone picker instead.`
- `<section id="data" class="section">` — `<h2>Data model</h2>`; figure `dynamodb-er.png` (2112×1680, caption `Single-table layout for users, defers, and update claims, with the by-user GSI.`); paragraph: `One DynamoDB table, letsdefer, holds users, defers, and 24-hour update claims under prefixed keys. The by-user GSI lists one user's pending defers soonest first. Per-user Defer numbers come from an atomic counter (deferSeq) on the user record, so two messages arriving at once never share a number.`
- `<section id="stack" class="section">` — `<h2>Tech stack</h2>`; nine `.stack-card` items:
  1. `Runtime` — `Node.js 26 and TypeScript 7.1, with Temporal and Intl for time zones; esbuild bundles each Lambda.`
  2. `Compute` — `AWS Lambda (nodejs26.x, arm64): L1 behind a public Function URL, L2 invoked by EventBridge Scheduler.`
  3. `Database` — `DynamoDB single-table design with a by-user GSI and TTL cleanup.`
  4. `Scheduling` — `Amazon EventBridge Scheduler one-time at(...) expressions in schedule group letsdefer, deleted after completion.`
  5. `Reliability` — `SQS dead-letter queue and a CloudWatch alarm (with optional SNS email) for reminders that exhaust retries.`
  6. `Secrets` — `SSM Parameter Store SecureString for the BotFather token and a Terraform-generated webhook secret.`
  7. `Infrastructure as code` — `Terraform 1.17 with the AWS provider 6.75 and S3 remote state; a bootstrap module creates the state bucket, GitHub OIDC provider, and deploy role.`
  8. `CI/CD` — `GitHub Actions with OIDC and no long-lived AWS keys: lint, typecheck, unit tests, DynamoDB Local integration tests, build, Terraform validate, plan and apply, then register the Telegram webhook.`
  9. `Testing and tooling` — `Vitest 5.1, DynamoDB Local 3.3.2, and Biome 2.6.`
- `<section id="pipeline" class="section">` — `<h2>CI/CD and credentials</h2>`; figures `ci-cd-pipeline.png` (2752×1920, caption `The check and deploy pipeline, and the OIDC gate in front of Terraform apply.`) and `credential-chain.png` (2752×1920, caption `Who grants which credential or secret to whom, from local setup to runtime.`); paragraph: `Every pull request and push runs the check job: lint, typecheck, unit tests, integration tests, the Lambda build, and Terraform fmt and validate. A push to main also deploys: GitHub Actions assumes the deploy role through OIDC, runs Terraform against S3 remote state, and registers the Telegram webhook. The bootstrap module creates the state bucket, OIDC provider, and deploy role once.`
- `<section id="decisions" class="section">` — `<h2>Design choices worth knowing</h2>`; `<ul>` of six items:
  - `Deterministic date parsing with standard libraries only; no third-party date parser.`
  - `Reminders must be at least 2 minutes and at most 365 days ahead.`
  - `One one-time schedule per Defer, auto-deleted after it fires.`
  - `Webhook updates are deduplicated for 24 hours in DynamoDB.`
  - `Conditional writes settle each Defer at most once, even if L2 runs twice.`
  - `Private chats only; reminder text is never logged.`
- `.closing-links` nav with `<a href="index.html">Back to overview</a>` and `<a href="privacy.html">Read the privacy policy</a>`.

Each diagram goes in:
```html
<figure class="figure">
  <img src="assets/diagrams/system-architecture.png" alt="Describe what the diagram shows in at least 20 characters" width="2752" height="2040" loading="lazy">
  <figcaption>Caption from the list above</figcaption>
</figure>
```
Alt text must be a meaningful sentence describing that specific diagram (for example, the system diagram alt names Telegram, L1, DynamoDB, Scheduler, L2, and the failure path). Attribute order does not matter; the test matches the tag by `src`.

**Add to `site/styles.css`:**
- `.page-hero { padding: clamp(2.5rem, 6vw, 4.5rem) 0 2rem; }`
- `.section { padding: 2.25rem 0; border-top: 1px solid var(--line); }`, `.section h2 { font-size: clamp(1.5rem, 2.6vw, 2rem); letter-spacing: -0.02em; margin-bottom: 1rem; }`, paragraphs max-width 72ch.
- `.stat-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 0.85rem; margin-top: 1.5rem; }`; `.stat-card` white card, padding 1rem 1.1rem; first line/label styled mono accent or ink bold (`strong`), small muted description.
- `.figure { margin: 1.25rem 0; background: var(--card); border: 1px solid var(--line); border-radius: var(--radius); padding: 0.85rem; }`; `.figure img { width: 100%; height: auto; border-radius: 10px; background: var(--paper); }`; `.figure figcaption { margin-top: 0.65rem; font-family: var(--font-mono); font-size: 0.78rem; color: var(--muted); }`.
- `.stack-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 0.85rem; }`; `.stack-card` white card with padding 1rem 1.1rem; title `h3` 1rem; paragraph muted 0.95rem.
- `.closing-links { display: flex; flex-wrap: wrap; gap: 0.75rem 1.5rem; margin-top: 1.5rem; }`; links use `var(--link)` and underline.
- Under `@media (max-width: 560px)`, tighten `.figure { padding: 0.5rem; }` if needed. No new tokens.

- [ ] **Step 4: Run the tests, lint, and typecheck; verify they pass**

Run: `npx vitest run test/site`
Expected: PASS — 13 tests (helpers 3, assets 2, landing 4, architecture 4).
Run: `npm run lint && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add site/architecture.html site/styles.css test/site/architecture.test.ts
git commit -m "add architecture and tech page"
```

### Task 4: Privacy policy page

**Files:**
- Create: `site/privacy.html`, `test/site/privacy.test.ts`
- Modify: `site/styles.css`

**Interfaces:**
- Consumes: shared header/footer markup, `.page-hero`, `.section`, `.closing-links` from Tasks 2–3; test helpers from Task 1.
- Produces: `https://iamdevtrivedi.github.io/Letsdefer/privacy.html`, the public policy page to paste into BotFather's **Edit Privacy Policy**, plus `.prose` and `.updated` CSS classes.

- [ ] **Step 1: Write the failing test**

**File: `test/site/privacy.test.ts`**
```ts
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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run test/site/privacy.test.ts`
Expected: FAIL — `ENOENT ... site/privacy.html`.

- [ ] **Step 3: Create the privacy page and extend the stylesheet**

Use the shared `<head>`, header (with `aria-current="page"` on the Privacy link), `<main id="main">`, and footer from Task 2. Page-specific `<head>` values:
- `<title>Privacy Policy — Lets Defer</title>`
- description `How Lets Defer (@letsdefer_bot) handles your data: what it stores, where it lives, and how to delete it.`
- canonical/og:url `https://iamdevtrivedi.github.io/Letsdefer/privacy.html`

**Copy (exact strings; wrap commands in `<code>`, keep `<number>` escaped as `&lt;number&gt;`):**
- `.page-hero`: eyebrow `Legal`; `<h1>Privacy Policy</h1>`; `<p class="updated">Last updated: 23 December 2026</p>`; lede `Lets Defer (@letsdefer_bot) is a Telegram reminder bot. This policy explains what data it handles and why.`
- `<article class="prose">`:
  - `<h2>What we store</h2>` — list:
    - `Your Telegram user ID and the chat where you message the bot, used to identify you and send replies.`
    - `Your chosen time zone.`
    - `The reminders you create: task text, scheduled time, status, and timestamps.`
    - `A short-lived record of processed Telegram update IDs (24 hours) to prevent duplicate handling.`
  - `<h2>How we use it</h2>` — list:
    - `To schedule and deliver the reminders you request.`
    - `To respond to bot commands such as /list, /delete, and /mytime.`
    - `To keep the bot secure and prevent duplicate processing.`
    Paragraph: `We do not use your data for advertising, analytics, or profiling, and we do not sell or share it with third parties.`
  - `<h2>Where it is stored</h2>` — paragraph: `Data is stored in Amazon Web Services (DynamoDB and CloudWatch Logs) in the ap-south-1 region. Reminder text is never written to logs. Defer records are automatically removed 30 days after their scheduled time, update-dedupe records are removed after 24 hours, and logs are kept for 14 days.`
  - `<h2>Deletion</h2>` — paragraph: `You can delete pending reminders at any time with /delete <number> or /delete all. Deleted records are marked DELETED and expire automatically. To request deletion of your user record or time zone, contact the maintainer on GitHub at github.com/IamDevTrivedi.` The URL text is a link to `https://github.com/IamDevTrivedi` with `rel="noopener"` optional.
  - `<h2>Third parties</h2>` — paragraph: `Messages are delivered through Telegram, which processes them under its own privacy policy. AWS provides hosting infrastructure. No other third parties receive your data.`
  - `<h2>This website</h2>` — paragraph: `The Lets Defer website is static: it uses no cookies, analytics, or third-party requests.`
  - `<h2>Contact</h2>` — paragraph: `Questions about this policy: contact the maintainer on GitHub at github.com/IamDevTrivedi.` Link to `https://github.com/IamDevTrivedi`.
  - `<h2>Changes</h2>` — paragraph: `We may update this policy from time to time. The latest version will be available at this URL: https://iamdevtrivedi.github.io/Letsdefer/privacy.html.` Link the URL to itself.
- `.closing-links` nav with `<a href="index.html">Back to overview</a>` and `<a href="architecture.html">Architecture &amp; tech</a>`.

**Add to `site/styles.css`:**
- `.prose { max-width: 72ch; padding-bottom: 1rem; }`
- `.prose h2 { font-size: 1.35rem; letter-spacing: -0.01em; margin: 2rem 0 0.6rem; }`
- `.prose ul { padding-left: 1.25rem; display: grid; gap: 0.35rem; margin: 0.5rem 0 1rem; }`
- `.prose p { margin: 0.5rem 0 1rem; }`
- `.prose a { color: var(--link); }` with underline; inline `code` uses paper background and subtle padding/radius.
- `.updated { font-family: var(--font-mono); font-size: 0.82rem; color: var(--muted); margin-top: 0.75rem; }`

- [ ] **Step 4: Run the tests, lint, and typecheck; verify they pass**

Run: `npx vitest run test/site`
Expected: PASS — 17 tests (helpers 3, assets 2, landing 4, architecture 4, privacy 4).
Run: `npm run lint && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add site/privacy.html site/styles.css test/site/privacy.test.ts
git commit -m "add privacy policy page"
```

### Task 5: Pages workflow, README links, and deployment docs

**Files:**
- Create: `.github/workflows/pages.yml`, `test/site/workflow.test.ts`
- Modify: `docs/deployment.md`, `README.md`

**Interfaces:**
- Consumes: `test/site/helpers.ts` `REPO_ROOT`; `scripts/sync-site-assets.ts`; `site/` pages from Tasks 2–4.
- Produces: automatic GitHub Pages deploy on pushes to `main`; live URLs `https://iamdevtrivedi.github.io/Letsdefer/`, `https://iamdevtrivedi.github.io/Letsdefer/architecture.html`, and `https://iamdevtrivedi.github.io/Letsdefer/privacy.html` (BotFather privacy URL).

- [ ] **Step 1: Write the failing test**

**File: `test/site/workflow.test.ts`**
```ts
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { REPO_ROOT } from "./helpers.ts";

const read = (relative: string) => readFile(path.join(REPO_ROOT, relative), "utf8");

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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run test/site/workflow.test.ts`
Expected: FAIL — `ENOENT ... .github/workflows/pages.yml`.

- [ ] **Step 3: Create the workflow and update docs**

**File: `.github/workflows/pages.yml`**
```yaml
name: Pages

on:
  push:
    branches: [main]
    paths:
      - "site/**"
      - "docs/assets/**"
      - "docs/diagrams/png/**"
      - "scripts/sync-site-assets.ts"
      - "test/site/**"
      - "vitest.config.ts"
      - "package.json"
      - "package-lock.json"
      - ".node-version"
      - ".github/workflows/pages.yml"
  workflow_dispatch:

permissions:
  contents: read

concurrency:
  group: pages
  cancel-in-progress: false

jobs:
  deploy:
    runs-on: ubuntu-latest
    permissions:
      pages: write
      id-token: write
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version-file: .node-version
          cache: npm
      - run: npm ci
      - run: npm test -- test/site
      - run: node scripts/sync-site-assets.ts
      - uses: actions/configure-pages@v6
      - uses: actions/upload-pages-artifact@v5
        with:
          path: site
      - id: deployment
        uses: actions/deploy-pages@v5
```

**`docs/deployment.md`:** insert this section between `## Local development` and `## Operating`:

```markdown
## Website (GitHub Pages)

The public website is a static site in `site/`: the marketing landing page (`site/index.html`), the architecture and tech overview (`site/architecture.html`), and the privacy policy (`site/privacy.html`). `.github/workflows/pages.yml` publishes it to GitHub Pages.

- Live URL: https://iamdevtrivedi.github.io/Letsdefer/
- Privacy policy URL for BotFather (Edit Privacy Policy): https://iamdevtrivedi.github.io/Letsdefer/privacy.html
- Prerequisite: the repository must be a public repository, or the GitHub account must be on a plan that allows GitHub Pages for private repositories.
- One-time setup: in **Settings > Pages**, set **Build and deployment > Source** to **GitHub Actions** (or run `gh api --method POST repos/IamDevTrivedi/Letsdefer/pages -f build_type=workflow`).
- On every push to `main` that touches `site/**`, its synced assets, the site tests, or the workflow, the Pages workflow runs `npm test -- test/site`, copies assets with `node scripts/sync-site-assets.ts`, uploads `site/`, and deploys. It can also be started manually with `workflow_dispatch`.
- `site/assets/` is generated and gitignored. The sources live in `docs/assets/` and `docs/diagrams/png/`; `scripts/sync-site-assets.ts` copies them at deploy time and for local previews.
- Local preview: run `npm run sync:site`, then `python3 -m http.server 8080 --directory site`, and open http://localhost:8080/.
```

**`README.md`:** directly under the opening tagline paragraph (before the QR block), add:

```html
<p align="center">
  <a href="https://t.me/letsdefer_bot"><img src="docs/assets/letsdefer-logo-512.png" alt="Lets Defer logo" width="96" /></a>
</p>

<p align="center">
  <a href="https://iamdevtrivedi.github.io/Letsdefer/">Website</a> ·
  <a href="https://iamdevtrivedi.github.io/Letsdefer/architecture.html">Architecture</a> ·
  <a href="https://iamdevtrivedi.github.io/Letsdefer/privacy.html">Privacy Policy</a>
</p>
```

- [ ] **Step 4: Run the full check and verify everything passes**

Run: `npm run check`
Expected: PASS — Biome, `tsc --noEmit`, all existing tests plus the 20 new site tests (204 total), and `node scripts/build.ts`.
Run: `npm run sync:site && find site -type f | sort`
Expected: the three HTML pages, `styles.css`, and the generated `site/assets/**` files exist; `git status --short` shows only the intended tracked files (no `site/assets/` entries).

- [ ] **Step 5: Commit**

```bash
git add .github/workflows/pages.yml test/site/workflow.test.ts docs/deployment.md README.md
git commit -m "add Pages workflow and publish site docs"
```

## Post-implementation handoff

- Ask the user before pushing `main` (a push triggers `pages.yml` and existing backend `deploy` from `ci.yml`).
- Once Pages is enabled and deployed, verify the three URLs from the deployment doc, then paste `https://iamdevtrivedi.github.io/Letsdefer/privacy.html` into BotFather's **Edit Privacy Policy**.
- If the repository stays private on a plan without private Pages, the workflow will run but the deployment step fails at the Pages gate; make the repo public or upgrade before expecting live URLs.
