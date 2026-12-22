import { describe, expect, it } from "vitest";
import { createPrng, hashString, randomRange } from "../../src/shared/prng.js";

describe("prng", () => {
  it("produces identical sequences for identical seeds and salts", () => {
    const a = createPrng(42, "rain");
    const b = createPrng(42, "rain");
    const seqA = Array.from({ length: 20 }, () => a());
    const seqB = Array.from({ length: 20 }, () => b());
    expect(seqA).toEqual(seqB);
  });

  it("produces different sequences for different seeds or salts", () => {
    const a = createPrng(42, "rain");
    const b = createPrng(43, "rain");
    const c = createPrng(42, "snow");
    expect(a()).not.toEqual(b());
    expect(createPrng(42, "rain")()).not.toEqual(c());
  });

  it("maps values into requested range", () => {
    const rng = createPrng(123);
    for (let i = 0; i < 50; i++) {
      const val = randomRange(rng, -5, 10);
      expect(val).toBeGreaterThanOrEqual(-5);
      expect(val).toBeLessThan(10);
    }
  });

  it("hashes strings deterministically", () => {
    expect(hashString("clipforge")).toBe(hashString("clipforge"));
    expect(hashString("a")).not.toBe(hashString("b"));
  });
});
