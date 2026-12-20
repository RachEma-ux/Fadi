/** L’assembleur est un outil de fabrication du paquet, distinct de son hôte Sandbox. */
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { assembler, texteDuPaquet } from "../extensions/escaliers/assembler.mjs";

const contenu = readFileSync(new URL("../extensions/escaliers/escaliers.fadi-addon.json", import.meta.url), "utf8");
const PAQUET = JSON.parse(contenu);

describe("extension « Escaliers » — assemblage", () => {
  it("le paquet versionné est exactement l'assemblage de ses sources", () => {
    expect(contenu).toBe(texteDuPaquet());
    expect(PAQUET).toEqual(assembler());
  });

  it("produit les mêmes octets et les mêmes marches historiques hors ligne", () => {
    const a = assembler(), b = assembler();
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    const temoins = JSON.parse(readFileSync(new URL("./modules/sandbox/planche/fixtures/escaliers-f074-contours-historiques.json", import.meta.url), "utf8"));
    const calculer = (code: string) => runInNewContext(code + "\nJSON.stringify(temoins.map(t => marches(t.entree)))", {
      temoins, planche: { sur() {}, panneau: { sur() {} } },
    });
    expect(calculer(a.code)).toBe(calculer(b.code));
    expect(JSON.parse(calculer(a.code))).toEqual(temoins.map((t: { marches: unknown }) => t.marches));
  });
});
