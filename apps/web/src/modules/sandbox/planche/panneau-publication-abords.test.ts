/** X-360 : textes de la section « Autour du bâtiment » et des crédits du lecteur. */
import { describe, expect, it } from "vitest";
import { cleLigneAbords, resumeAbords, texteCredit, texteCreditsLecteur, texteMotifAbords } from "./panneau-publication-abords";

describe("X-360 · abords de la publication", () => {
  it("une licence ou une attribution absente se lit « non déclarée », jamais inventée", () => {
    expect(texteCredit({ role: "terrain", titre: "MNT d'essai", licence: null, attribution: null })).toBe("Terrain : MNT d'essai · licence non déclarée · attribution non déclarée");
    expect(texteCredit({ role: "bati", titre: null, licence: "ODbL 1.0", attribution: "© essai" })).toBe("Bâti : couche sans titre · ODbL 1.0 · © essai");
  });

  it("le lecteur montre titre, licence et attribution de chaque source, comme le panneau ; rien sans crédit", () => {
    expect(texteCreditsLecteur([])).toBeNull();
    expect(texteCreditsLecteur([{ role: "terrain", titre: "MNT", licence: null, attribution: null }, { role: "bati", titre: "Bâti", licence: "ODbL 1.0", attribution: null }])).toBe("Crédits : Terrain : MNT (licence non déclarée ; attribution non déclarée) · Bâti : Bâti (ODbL 1.0 ; attribution non déclarée)");
    expect(texteCreditsLecteur([{ role: "bati", titre: "Bâti", licence: "ODbL 1.0", attribution: "© contributeurs" }])).toBe("Crédits : Bâti : Bâti (ODbL 1.0 ; © contributeurs)");
  });

  it("résumé d'une ligne : terrain, voisins, et si l'accord est donné (jamais « montré » sur l'accord seul)", () => {
    const e = { terrain: { triangles: 1200 }, voisins: { enVolume: 14, auSol: 3, aRecharger: 0 }, credits: [] };
    expect(resumeAbords(e, false)).toBe(`Non montré sur le lien · Terrain : ${(1200).toLocaleString("fr-FR")} triangles · Voisins : 14 en volume, 3 au sol`);
    expect(resumeAbords({ ...e, terrain: null }, true)).toBe("Accord donné pour le lien · Voisins : 14 en volume, 3 au sol");
  });

  it("une publication listée ne se dit « site montré » que si le serveur le montre", () => {
    expect(cleLigneAbords({ accord: true })).toBe("planche.publication.abords.ligne.accord");
    expect(cleLigneAbords({ accord: true, montre: false })).toBe("planche.publication.abords.ligne.accord");
    expect(cleLigneAbords({ accord: true, montre: true })).toBe("planche.publication.abords.ligne.montre");
    expect(cleLigneAbords({ accord: false })).toBe("planche.publication.abords.ligne.cache");
  });

  it("un motif de refus se lit en phrase, jamais en code", () => {
    for (const m of ["illisible", "texte-coordonnees", "geometrie-projetee", "a-republier"]) expect(texteMotifAbords(m)).not.toBe(m);
    expect(texteMotifAbords("Erreur rédigée.")).toBe("Erreur rédigée.");
  });
});
