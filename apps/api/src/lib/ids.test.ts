import { describe, expect, it } from "vitest";
import { newUuidV7, RE_UUID } from "./ids.js";

describe("UUIDv7", () => {
  it("porte la version 7, la variante RFC et l'horodatage en tête", () => {
    const t = Date.UTC(2026, 11, 22, 4, 30);
    const u = newUuidV7(t);
    expect(u).toMatch(RE_UUID);
    expect(u[14]).toBe("7");
    expect("89ab").toContain(u[19]);
    expect(parseInt(u.replace(/-/g, "").slice(0, 12), 16)).toBe(t);
  });
  it("se trie dans l'ordre de création et ne se répète pas", () => {
    const a = newUuidV7(1_000), b = newUuidV7(2_000);
    expect(a < b).toBe(true);
    expect(new Set(Array.from({ length: 1000 }, () => newUuidV7(5_000))).size).toBe(1000);
  });
});
