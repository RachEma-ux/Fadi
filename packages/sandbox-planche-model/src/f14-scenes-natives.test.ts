import { describe, expect, it } from "vitest";
import { modifierScene, ajouterScenes, scenesTypes } from "./balises-l4.js";
import { creerDossierScenes, deplacerDansListe, feuillesCitantScene, renommerScene, scenesOrdonnees } from "./scenes-liste.js";
import { modeleVide, ajouterRectangle } from "./geometrie-libre.js";
import { ajouterFenetre, creerFeuille } from "./feuilles.js";
import { lireModelePlanche } from "./delta.js";
import { v3 } from "./vecteur.js";

const ok = <T extends { ok: boolean }>(r: T | null): Extract<T, { ok: true }> => {
  if (!r?.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const relire = (m: ReturnType<typeof modeleVide>) => {
  const lu = lireModelePlanche(JSON.parse(JSON.stringify(m)));
  if (!lu) throw new Error("Brouillon Planche rejeté");
  return lu;
};

describe("F14.2 — témoins des scènes natives avant la propagation", () => {
  it("les quatre façades du gabarit restent ordonnées et une feuille cite la vue par identifiant malgré le renommage", () => {
    const m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele;
    const vues = ajouterScenes(m, scenesTypes(m, [{ genre: "facades", echelle: 50 }]));
    expect(vues.extra).toHaveLength(4);
    const [sud, est, nord, ouest] = vues.extra;
    expect(scenesOrdonnees(vues.modele).map((s) => s.nom)).toEqual(["Façade sud 1:50", "Façade est 1:50", "Façade nord 1:50", "Façade ouest 1:50"]);

    const feuille = ok(creerFeuille(vues.modele, { numero: "A03", nom: "Vues de référence" }));
    const fenetre = ok(ajouterFenetre(feuille.modele, feuille.id, { scene: est!, echelle: 100, coupe: "aucune", x: 40, y: 35 }));
    const dossier = ok(creerDossierScenes(fenetre.modele, "Façades"));
    const range = ok(deplacerDansListe(dossier.modele, { genre: "scene", id: est! }, dossier.id, 0));
    const m2 = relire(ok(renommerScene(range.modele, est!, "Est · permis")).modele);
    expect(scenesOrdonnees(m2).map((s) => s.id)).toEqual([sud, nord, ouest, est]);
    const scene = m2.annotations!.scenes![est!]!;
    const native = vues.modele.annotations!.scenes![est!]!;
    expect(scene).toMatchObject({ nom: "Est · permis", projection: "parallele", echelle: 50, position: native.position, cible: native.cible, dossier: dossier.id });
    expect(feuillesCitantScene(m2, est!).map((f) => f.numero)).toEqual(["A03"]);
    expect(m2.annotations!.feuilles![feuille.id]!.fenetres[0]).toMatchObject({ scene: est, echelle: 100 });
  });

  it("une scène caméra seule n'est pas une scène mémorisant zéro balise, zéro coupe et zéro objet masqué", () => {
    const camera = { position: v3(8, -10, 5), cible: v3(0, 0, 0), projection: "perspective" as const, champDeVision: 35 };
    const r = ajouterScenes(modeleVide(), [
      { ...camera, nom: "Caméra seule" },
      { ...camera, nom: "Visibilité vide mémorisée", etat: { balisesVisibles: [], plansActifs: [], masques: [], style: "filaire" }, ombres: false },
    ]);
    const [ancien, explicite] = r.extra;
    const m = relire(r.modele);
    expect(m.annotations!.scenes![ancien!]!.etat).toBeUndefined();
    expect(m.annotations!.scenes![explicite!]!.etat).toEqual({ balisesVisibles: [], plansActifs: [], masques: [], style: "filaire" });
    expect(m.annotations!.scenes![explicite!]!.ombres).toBe(false);

    const misAJour = relire(modifierScene(m, explicite!, { nom: "Un autre nom" }).modele);
    expect(misAJour.annotations!.scenes![explicite!]!.etat).toEqual(m.annotations!.scenes![explicite!]!.etat);
    expect(misAJour.annotations!.scenes![explicite!]!.ombres).toBe(false);
  });
});
