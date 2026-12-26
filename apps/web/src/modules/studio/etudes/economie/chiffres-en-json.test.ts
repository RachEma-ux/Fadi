import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import en from "../../../../lib/i18n/en.json";
import * as i18n from "../../../../lib/i18n";
import { Traducteur } from "../../../../lib/i18n/traduire";
import { avertissementsAffiches } from "./estimation";
import { GABARITS_CHIFFRES_STUDIO06, TEXTES_CHIFFRES_STUDIO06 } from "./messages";

/**
 * Revue D #881 (P3), D-163 : les gabarits chiffrés de Studio 06 (« Dalle 1,2 » et analogues), rendus hors traduction
 * du DOM, ont leur français dans le code et leur anglais dans `en.json`, sous la même clé ; aucun anglais en dur.
 */
const dico = en as Record<string, string>;
// Lu par l'espace de noms : le témoin reste exécutable (et rouge) sur une base qui n'a pas encore ce point d'entrée.
const definirTraducteurInterface = (t: Traducteur | null) =>
  (i18n as { definirTraducteurInterface?: (t: Traducteur | null) => void }).definirTraducteurInterface?.(t);

describe("gabarits chiffrés de Studio 06 : paire FR/EN par en.json", () => {
  beforeAll(() => definirTraducteurInterface(new Traducteur(dico)));
  afterAll(() => definirTraducteurInterface(null));

  it("chaque gabarit français a son anglais dans en.json, et c'est lui qui est rendu", () => {
    const { fr, en: rendu } = TEXTES_CHIFFRES_STUDIO06;
    const gabarits = Object.values(fr).flatMap((t) => typeof t === "string" ? [t] : [t.une, t.n]);
    expect(GABARITS_CHIFFRES_STUDIO06).toEqual(gabarits);
    expect(gabarits.filter((t) => !dico[t])).toEqual([]);
    for (const k of Object.keys(fr) as (keyof typeof fr)[]) {
      const t = fr[k];
      expect(rendu[k], k).toEqual(typeof t === "string" ? dico[t] : { une: dico[t.une], n: dico[t.n] });
    }
  });

  it("messages.ts ne porte plus l'anglais de ces gabarits", () => {
    const source = readFileSync(new URL("./messages.ts", import.meta.url), "utf8");
    for (const t of ["Quantity: from {0}", "inconsistent coverage ({1})", "Published on {0}", "Cash flows by period"]) {
      expect(source, t).not.toContain(t);
    }
  });

  it("le libellé saisi « Dalle 1,2 » reste intact en anglais, sans passer par la traduction du DOM", () => {
    const v = { avertissements: [{ code: "probleme", poste: "p1", detail: "0,5 m²" }] } as never;
    const libelles = new Map([["p1", "Dalle 1,2"]]);
    expect(avertissementsAffiches(v, libelles, "en")).toEqual(["“Dalle 1,2”: inconsistent coverage (0,5 m²)."]);
    // Le DOM préserve le nom cité, mais convertit la décimale du détail extérieur aux guillemets.
    const traducteur = new Traducteur(dico);
    expect(traducteur.traduire("« Dalle 1,2 » : couverture incohérente (0,5 m²)."))
      .toBe("“Dalle 1,2”: inconsistent coverage (0.5 m²).");
    expect(traducteur.traduire("Exclu : Dalle 1,2")).toContain("1.2");
  });
});
