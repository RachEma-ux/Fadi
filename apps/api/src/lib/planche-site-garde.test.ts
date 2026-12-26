/** STW-1069 : la mémoire d'un site importé survit à l'enregistrement d'un onglet resté sur une ancienne version. */
import { describe, expect, it, vi } from "vitest";
import { aContenuSite, ajouterRectangle, creerGroupeDepuisFaces, definirDonneesOccurrence, marquerSiteImporte, modeleVide, v3, type Modele } from "@parcours/sandbox-planche-model";
import { garderMemoireSite } from "./planche-site-garde.js";

const dessin = (): Modele => ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele;
function avecTerrain(): Modele {
  const t = creerGroupeDepuisFaces(dessin(), [[[v3(9, 0, 0), v3(12, 0, 0), v3(12, 3, 1), v3(9, 3, 1)]]], { nom: "Talus" });
  return definirDonneesOccurrence(t.modele, t.occurrence, { "contexte-analyses": { a: 1 } } as never).modele;
}

describe("mémoire du site au serveur", () => {
  it("terrain effacé par un vieil onglet : le dessin reçu en garde la mémoire, et l'enregistrement suivant aussi", async () => {
    expect(aContenuSite(avecTerrain())).toBe(true);
    const garde = await garderMemoireSite(dessin(), async () => avecTerrain());
    expect(garde).toEqual(marquerSiteImporte(dessin()));
    expect(await garderMemoireSite(dessin(), async () => garde)).toEqual(garde);
  });

  it("dessin qui dit encore son site : rendu tel quel, sans relire la version remplacée", async () => {
    const lire = vi.fn(async () => null);
    for (const m of [avecTerrain(), marquerSiteImporte(dessin())]) expect(await garderMemoireSite(m, lire)).toBe(m);
    expect(lire).not.toHaveBeenCalled();
  });

  it("aucun site avant ni maintenant : rien n'est ajouté", async () => {
    const m = dessin();
    expect(await garderMemoireSite(m, async () => dessin())).toBe(m);
    expect(await garderMemoireSite(m, async () => null)).toBe(m);
  });
});
