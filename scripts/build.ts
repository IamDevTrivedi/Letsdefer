import { writeFile } from "node:fs/promises";
import { build } from "esbuild";

const shared = {
  bundle: true,
  platform: "node",
  target: "node26",
  format: "cjs",
  sourcemap: false,
  logLevel: "warning",
} as const;

await build({ ...shared, entryPoints: ["src/l1/handler.ts"], outfile: "dist/l1/index.js" });
await build({ ...shared, entryPoints: ["src/l2/handler.ts"], outfile: "dist/l2/index.js" });

// The project is ESM. Without this file Node would read the bundles as ESM too.
await writeFile("dist/package.json", '{ "type": "commonjs" }\n');
