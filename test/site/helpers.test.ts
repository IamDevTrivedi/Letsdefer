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
