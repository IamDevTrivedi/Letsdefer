import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts", "test/site/**/*.test.ts"],
    // Lambda's clock is UTC; a developer's own time zone must not change a parsed result.
    env: { TZ: "UTC" },
  },
});
