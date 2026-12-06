import { describe, expect, it } from "vitest";
import { ajouterFenetre, ajouterRectangle, composerFeuille, creerFeuille, modeleVide, modifierFeuille, modifierFenetre, pdfFeuilles, relirePdf, sha256Hex, v3 } from "./index.js";
import { comparerInstantanesRevision } from "./revision-feuille.js";

const libelles = { projet: "Projet", phase: "Phase", titre: "Titre", date: "Date", numero: "N°", indice: "Indice",
  echelles: "Échelles", vueDessus: "Dessus", echelle: "{e}" };

function jeu() {
  const m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele;
  const r = creerFeuille(m, { numero: "A01", nom: "Plan" });
  if (!r.ok) throw new Error(r.erreur);
  const e = ajouterFenetre(r.modele, r.id, { scene: null, coupe: "aucune", x: 22, y: 20, echelle: 100 });
  if (!e.ok) throw new Error(e.erreur);
  const a = modifierFeuille(e.modele, r.id, { indice: "A" });
  if (!a.ok) throw new Error(a.erreur);
  return { a: a.modele, feuille: r.id, fenetre: e.id };
}

describe("composition des éditions de feuille", () => {
  it("ne considère pas le cartouche de l'indice comme une évolution de la géométrie", () => {
    const { a, feuille } = jeu();
    const b = modifierFeuille(a, feuille, { indice: "B" });
    if (!b.ok) throw new Error(b.erreur);
    const p = composerFeuille(a, a.annotations!.feuilles![feuille]!, libelles, true);
    const q = composerFeuille(b.modele, b.modele.annotations!.feuilles![feuille]!, libelles, true);
    expect(p.revision?.marques.length).toBe(1);
    expect(comparerInstantanesRevision(p.revision!, q.revision!)).toEqual({ genre: "compare", ecarts: [] });
    expect(sha256Hex(pdfFeuilles([p], "A01"))).not.toBe(sha256Hex(pdfFeuilles([q], "A01")));
    expect(relirePdf(pdfFeuilles([p], "A01"))?.pages).toHaveLength(1);
  });

  it("garde l'identité de la vue déplacée et n'ajoute pas de métadonnées dans l'export historique", () => {
    const { a, feuille, fenetre } = jeu();
    const f = a.annotations!.feuilles![feuille]!;
    const p = composerFeuille(a, f, libelles, true);
    expect(composerFeuille(a, f, libelles).revision).toBeUndefined();
    const b = modifierFenetre(a, feuille, fenetre, { x: 62, y: 55 });
    if (!b.ok) throw new Error(b.erreur);
    const q = composerFeuille(b.modele, b.modele.annotations!.feuilles![feuille]!, libelles, true);
    expect(comparerInstantanesRevision(p.revision!, q.revision!)).toMatchObject({
      genre: "compare", ecarts: [{ id: fenetre, genre: "modification" }],
    });
  });
});
