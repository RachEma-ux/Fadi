import { gunzipSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { corpsJson } from "./corps-compresse";

const lire = async (b: string | Blob) => Buffer.from(await new Blob([b]).arrayBuffer());
const lourd = [`{"nom":"é"`, `,"modele":"${"trait ".repeat(300_000)}"}`] as const;
afterEach(() => vi.unstubAllGlobals());

describe("corps d'un envoi qui porte un dessin", () => {
  it("lourd : compressé, annoncé comme tel, et rendu à l'octet près", async () => {
    const c = await corpsJson(...lourd);
    expect(c.headers).toEqual({ "Content-Type": "application/json", "Content-Encoding": "gzip" });
    expect((await lire(c.body)).length).toBeLessThan(lourd[1].length / 8);
    expect(gunzipSync(await lire(c.body)).toString("utf8")).toBe(lourd.join(""));
  });
  it("léger, ou navigateur qui ne sait pas compresser : envoyé tel quel", async () => {
    const leger = await corpsJson("{}");
    expect(leger.headers).toEqual({ "Content-Type": "application/json" });
    expect((await lire(leger.body)).toString()).toBe("{}");
    for (const absent of [undefined, class { constructor() { throw new TypeError("gzip"); } }]) {
      vi.stubGlobal("CompressionStream", absent);
      const c = await corpsJson(...lourd);
      expect(c.headers).not.toHaveProperty("Content-Encoding");
      expect((await lire(c.body)).toString("utf8")).toBe(lourd.join(""));
    }
  });
});
