import { describe, expect, it } from "vitest";
import { lightsWithPools } from "@/film/set/materials";

/**
 * The gym's lamps are written into three.js's own light shader. An update of
 * three.js could move that text, and the gym would go dark without an error.
 */
describe("the lamps", () => {
  it("are still in the shader, and skip what they do not reach", () => {
    expect(lightsWithPools.match(/directLight\.color \*= overhead\(/g)).toHaveLength(1);
    expect(lightsWithPools.match(/if \( directLight\.color\.r > 0\.0004 \) \{/g)).toHaveLength(2);
    const depth = [...lightsWithPools].reduce((n, c) => n + (c === "{" ? 1 : c === "}" ? -1 : 0), 0);
    expect(depth).toBe(0);
  });
});
