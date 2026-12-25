import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { REQUETE_BARRE_ACTIONS, REQUETE_BARRE_DOMAINES, REQUETE_BARRE_PLANCHES, REQUETE_TELEPHONE } from "../domaines/DomainesStudio";

describe("seuils de la barre de l'espace", () => {
  const css = readFileSync(new URL("./espace.css", import.meta.url), "utf8").replace(/\s+/g, "");
  it("le code et la feuille de style replient la barre à la même largeur", () => {
    for (const q of [REQUETE_BARRE_DOMAINES, REQUETE_BARRE_ACTIONS, REQUETE_BARRE_PLANCHES, REQUETE_TELEPHONE]) expect(css).toContain(`@media${q.replace(/\s+/g, "")}{`);
  });
});
