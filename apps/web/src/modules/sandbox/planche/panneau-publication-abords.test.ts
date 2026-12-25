/** X-360 : textes de la section « Autour du bâtiment » et des crédits du lecteur. */
import { describe, expect, it } from "vitest";
import { resumeAbords, texteCredit, texteCreditsLecteur } from "./panneau-publication-abords";

describe("X-360 · abords de la publication", () => {
  it("une licence ou une attribution absente se lit « non déclarée », jamais inventée", () => {
    expect(texteCredit({ role: "terrain", titre: "MNT d'essai", licence: null, attribution: null })).toBe("Terrain : MNT d'essai · non déclarée · non déclarée");
    expect(texteCredit({ role: "bati", titre: null, licence: "ODbL 1.0", attribution: "© essai" })).toBe("Bâti : couche sans titre · ODbL 1.0 · © essai");
  });

  it("le lecteur montre titre et licence de chaque source ; rien sans crédit", () => {
    expect(texteCreditsLecteur([])).toBeNull();
    expect(texteCreditsLecteur([{ role: "terrain", titre: "MNT", licence: null, attribution: null }, { role: "bati", titre: "Bâti", licence: "ODbL 1.0", attribution: null }])).toBe("Crédits : Terrain : MNT (non déclarée) · Bâti : Bâti (ODbL 1.0)");
  });

  it("résumé d'une ligne : terrain, voisins, et si le lien les montre", () => {
    const e = { terrain: { triangles: 1200 }, voisins: { enVolume: 14, auSol: 3, aRecharger: 0 }, credits: [] };
    expect(resumeAbords(e, false)).toBe(`Terrain : ${(1200).toLocaleString("fr-FR")} triangles · Voisins : 14 en volume, 3 au sol · non montré sur le lien`);
    expect(resumeAbords({ ...e, terrain: null }, true)).toBe("Voisins : 14 en volume, 3 au sol · montré sur le lien");
  });
});
