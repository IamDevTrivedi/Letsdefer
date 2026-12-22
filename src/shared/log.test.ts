import { describe, expect, it } from "vitest";
import { createLogger } from "./log.ts";

describe("createLogger", () => {
  it("writes one JSON line per call at or above the level", () => {
    const lines: string[] = [];
    const log = createLogger("info", (line) => lines.push(line));
    log.info("defer.created", { deferID: "abc" });
    log.debug("noisy");
    log.error("defer.failed");
    expect(lines).toHaveLength(2);
    expect(JSON.parse(lines[0])).toMatchObject({
      level: "info",
      message: "defer.created",
      deferID: "abc",
    });
    expect(JSON.parse(lines[0]).time).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(JSON.parse(lines[1])).toMatchObject({ level: "error", message: "defer.failed" });
  });
});
