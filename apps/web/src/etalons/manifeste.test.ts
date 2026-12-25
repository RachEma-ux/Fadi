/** Registre des étalons (X-109) : complet, sans fichier orphelin, et les fichiers déposés sont ceux que le générateur produit. */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DOSSIER, MANIFESTE, fichiersPresents, lire } from "./lecture-etalons";

const suite = (prefixe: string, n: number) => Array.from({ length: n }, (_, i) => `${prefixe}${String(i + 1).padStart(2, "0")}`);
const ICI = fileURLToPath(new URL("./", import.meta.url));

describe("registre des fichiers étalons", () => {
  it("les 62 étalons décrits y sont, une fois chacun", () => {
    expect(MANIFESTE.etalons.map((e) => e.id)).toEqual([...suite("ET-A-", 16), ...suite("ER-", 26), ...suite("E-FAB-", 20)]);
  });

  it("chaque fichier du dossier est cité, chaque fichier cité existe", () => {
    expect([...new Set(MANIFESTE.etalons.flatMap((e) => e.fichiers))].sort()).toEqual(fichiersPresents());
  });

  it("un étalon joué a son essai et son fichier, un étalon incomplet dit ce qui manque", () => {
    const titres = readdirSync(ICI).filter((f) => f.endsWith(".test.ts") && f !== "manifeste.test.ts").flatMap((f) => [...readFileSync(ICI + f, "utf8").matchAll(/^\s*it(?:\.fails)?(?:\.each\(.*\))?\((?:"|`)(.*)$|^\s*it\.each\((.*)$/gm)].map((m) => m[0]));
    const nomme = (id: string, ecart = false) => titres.some((t) => t.includes(id) && (!ecart || /^\s*it\.fails\b/.test(t)));
    for (const e of MANIFESTE.etalons) {
      if (e.etat === "a-faire") expect(e.fichiers, e.id).toHaveLength(0);
      else expect(e.fichiers.length, e.id).toBeGreaterThan(0);
      if (e.etat === "controle" || e.etat === "partiel" || e.etat === "ecart") expect(nomme(e.id), e.id).toBe(true);
      expect(nomme(e.id, true), `${e.id} : écart déclaré des deux côtés`).toBe(e.etat === "ecart");
      expect(e.reste === undefined, e.id).toBe(e.etat === "controle");
    }
  });

  it("le générateur, indépendant de Fadi, redonne les mêmes fichiers", () => {
    expect(lire("generer.mjs")).not.toMatch(/from "@|from "\.\.?\//);
    const sortie = mkdtempSync(join(tmpdir(), "etalons-"));
    try {
      execFileSync(process.execPath, [`${DOSSIER}generer.mjs`, sortie]);
      expect(fichiersPresents(sortie)).toEqual(fichiersPresents());
      for (const nom of fichiersPresents()) expect(readFileSync(join(sortie, nom), "utf8") === lire(nom), nom).toBe(true);
    } finally {
      rmSync(sortie, { recursive: true, force: true });
    }
  });
});
