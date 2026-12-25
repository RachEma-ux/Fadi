/** Noms saisis montrés à qui n'a pas le droit d'export : au moindre doute, un nom neutre. */
import { describe, expect, it, vi } from "vitest";
import { ecrireZip } from "@parcours/sandbox-planche-model";
import { compositionPaquet, indiceMontre, nomDouteux } from "./planche-c3-c5-emission.js";

vi.mock("../db/client.js", () => ({ db: {}, pool: {} }));

describe("noms des fichiers d'un paquet", () => {
  it.each(["Premier-Jeu-Plan", "Jeu-feuilles", "Dossier-marche-modele", "Feuille A101", "Facade-nord", "2 feuilles", "IFC4, repère local", "IFC4X3_ADD2, repère local", "12 lignes de débit", "Étage 2", "Coupe A-A", "Niveau 2 Ouest", "Surface 12 m²", "O2"])("montre « %s »", (nom) => {
    expect(nomDouteux(nom)).toBe(false);
  });
  it.each(["Essai-111111-25-Jeu", "essai-1.25_-2.50", "1.25 / -2.50", "Essai 11 22 33", "Parcelle fictive", "Essai 9999", "rue-Exemple-Jeu", "lat_1", "E111111.25", "１．２５ ２．５０", "١٫٢٥ ٢٫٥٠", "१.२५", "𝟏𝟏.𝟐𝟓", "1O.25 2O.5"])("tait « %s »", (nom) => {
    expect(nomDouteux(nom)).toBe(true);
  });
  it("applique la même règle à l'indice", () => {
    for (const indice of ["A", "B2", "02", ""]) expect(indiceMontre(indice, false)).toBe(indice);
    for (const indice of ["1.25/-2.50", "E111111.25"]) {
      expect(indiceMontre(indice, false)).toBeNull();
      expect(indiceMontre(indice, true)).toBe(indice);
    }
  });
  it("garde le type et la taille, et rend les noms avec le droit d'export", () => {
    const o = (t: string) => new TextEncoder().encode(t);
    const zip = Buffer.from(ecrireZip([
      { nom: "Essai-9999-modele.ifc", donnees: o("a") }, { nom: "Jeu-Plan.dxf", donnees: o("bc") },
      { nom: "rapports/Jeu-Plan.dxf.txt", donnees: o("Contenu : Feuille A101\n") }, { nom: "manifeste.txt", donnees: o("m") },
    ], new Date("2026-12-20T09:10:00Z")));
    expect(compositionPaquet(zip, false)).toMatchObject([{ nom: null, type: "IFC", contenu: null, taille: 1 }, { nom: "Jeu-Plan.dxf", type: "DXF", contenu: "Feuille A101", taille: 2 }]);
    const autre = Buffer.from(ecrireZip([{ nom: "Essai-9999.lieu", donnees: o("a") }], new Date("2026-12-20T09:10:00Z")));
    expect(compositionPaquet(autre, false)).toMatchObject([{ nom: null, type: "" }]);
    expect(compositionPaquet(zip, true)).toMatchObject([{ nom: "Essai-9999-modele.ifc" }, { nom: "Jeu-Plan.dxf" }]);
  });
});
