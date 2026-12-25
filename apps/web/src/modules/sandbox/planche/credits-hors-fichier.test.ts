import { afterEach, describe, expect, it, vi } from "vitest";
import { ajouterRectangle, CREDIT_A_DEMANDER, exporterGltf, exporterIfc, exporterObj, grouper, mentionsTerrainSite, modeleVide, v3, type Modele } from "@parcours/sandbox-planche-model";

const relief = (credit: string): Modele => {
  const m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(3, 0, 0), v3(0, 2, 0)).modele;
  const g = grouper(m, [...Object.keys(m.racine.faces), ...Object.keys(m.racine.aretes)]).modele, [id, o] = Object.entries(g.racine.occurrences)[0]!;
  return { ...g, racine: { ...g.racine, occurrences: { [id]: { ...o, donnees: { "origine-objets": { objet: [{ credits: [credit] }] } } } } } };
};
async function enAnglais() {
  vi.resetModules();
  vi.stubGlobal("localStorage", { getItem: (k: string) => (k === "fadi.langue" ? "en" : null), setItem: () => {}, removeItem: () => {} });
  return import("./credits-hors-fichier");
}
afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

describe("fichiers écrits par l'invité d'une session", () => {
  it("la phrase neutre suit la langue de l'interface dans le glTF, l'OBJ et l'IFC ; le dessin garde la sienne", async () => {
    const { pourFichier, noteCreditsNonRepris } = await enAnglais(), m = relief(CREDIT_A_DEMANDER), anglais = "Terrain credit: ask the session host.";
    const ecrit = pourFichier(m);
    for (const texte of [new TextDecoder().decode(exporterGltf(ecrit).octets), exporterObj(ecrit).contenu, exporterIfc(ecrit).contenu]) {
      expect(texte).toContain(anglais);
      expect(texte).not.toContain("à demander à l'hôte");
    }
    expect(mentionsTerrainSite(m)).toEqual([CREDIT_A_DEMANDER]);
    expect(noteCreditsNonRepris(undefined)).toBeNull();
    expect(noteCreditsNonRepris(1)).toMatch(/^1 terrain credit is not kept/);
    expect(noteCreditsNonRepris(5)).toMatch(/^5 terrain credits are not kept/);
  });

  it("un crédit nommé s'écrit tel quel, sans copier le dessin", async () => {
    const { pourFichier } = await enAnglais(), m = relief("Crédit de recette du relief");
    expect(pourFichier(m)).toBe(m);
  });
});
