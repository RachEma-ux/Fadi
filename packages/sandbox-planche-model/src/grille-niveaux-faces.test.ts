import { describe, expect, it } from "vitest";
import { grilleNiveauxSurFace } from "./grille-niveaux-faces.js";
import { v3 } from "./vecteur.js";
import { baseDuPlan } from "./geometrie-libre.js";

describe("grille native pour cotes de niveau", () => {
  const face = { normale: v3(0, 0, 1), exterieur: [v3(0, 0, 2), v3(4, 0, 2), v3(4, 4, 2), v3(0, 4, 2)],
    trous: [[v3(1, 1, 2), v3(3, 1, 2), v3(3, 3, 2), v3(1, 3, 2)]] };
  it("garde les mètres et l'altitude de la face, sans cote dans son vide", () => {
    const g = grilleNiveauxSurFace(face, 1);
    if (!g.ok) throw new Error(g.erreur);
    expect(g.points).toHaveLength(12);
    expect(g.points.every((p) => p.z === 2 && !(p.x > 1 && p.x < 3 && p.y > 1 && p.y < 3))).toBe(true);
  });
  it("suit le repère d'une face verticale sans remplacer son altitude par zéro", () => {
    const n = v3(0, 1, 0);
    const { u, w } = baseDuPlan(n);
    const q = (a: number, b: number) => v3(a * u.x + b * w.x, 3, 8 + a * u.z + b * w.z);
    const g = grilleNiveauxSurFace({ normale: n, exterieur: [q(0, 0), q(3, 0), q(3, 4), q(0, 4)], trous: [] }, 1);
    if (!g.ok) throw new Error(g.erreur);
    expect(g.points).toHaveLength(12);
    expect(new Set(g.points.map((p) => p.z)).size).toBeGreaterThan(1);
    expect(g.points.every((p) => p.y === 3)).toBe(true);
  });
  it("refuse un pas invalide, un coût trop grand et une face non plane", () => {
    expect(grilleNiveauxSurFace(face, NaN)).toEqual({ ok: false, erreur: "pas" });
    expect(grilleNiveauxSurFace(face, 0.001)).toEqual({ ok: false, erreur: "limite" });
    expect(grilleNiveauxSurFace({ ...face, normale: v3(1, 0, 0) }, 1)).toEqual({ ok: false, erreur: "face" });
  });
});

describe("association de la grille aux faces générées", () => {
  it("déplace les niveaux avec les faces, sans supprimer une cote manuelle", async () => {
    const { ajouterRectangle, modeleVide, modifierAnnotations, pousserTirer } = await import("./geometrie-libre.js");
    const { materialiserFacesCoupe } = await import("./faces-coupe-liees.js");
    const { lireGrilleLiee, poserGrilleNiveauxFacesCoupe } = await import("./grille-niveaux-faces.js");
    const r = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele;
    const f = Object.values(r.racine.faces)[0]!;
    const source = modifierAnnotations(pousserTirer(r, f.id, f.normale.z > 0 ? 3 : -3).modele, (a) => {
      a.plansDeCoupe["p1"] = { id: "p1", origine: v3(0, 0, 1), normale: v3(0, 0, 1), u: v3(1, 0, 0), w: v3(0, 1, 0),
        demiU: 3, demiW: 3, actif: true, inverse: false, nom: "Coupe" };
      a.cotes["c9999"] = { id: "c9999", genre: "niveau", reference: "projet", point: v3(0, 0, 3), position: v3(0.6, 0.5, 3) };
    }).modele;
    const groupe = materialiserFacesCoupe(source, "p1", "creer");
    if (!groupe.ok) throw new Error(groupe.erreur);
    const grille = poserGrilleNiveauxFacesCoupe(groupe.modele, groupe.occurrence, 1);
    if (!grille.ok) throw new Error(grille.erreur);
    expect(grille.cotes).toBe(12);
    const anciennes = lireGrilleLiee(grille.modele.racine.occurrences[groupe.occurrence])!.cotes;
    const modele = modifierAnnotations(grille.modele, (a) => {
      a.plansDeCoupe["p1"] = { ...a.plansDeCoupe["p1"]!, origine: v3(0, 0, 2) };
    }).modele;
    const maj = materialiserFacesCoupe(modele, "p1", "actualiser");
    if (!maj.ok) throw new Error(maj.erreur);
    expect(maj.modele.annotations?.cotes["c9999"]).toEqual(source.annotations?.cotes["c9999"]);
    expect(anciennes.every((x) => !maj.modele.annotations?.cotes[x.cote])).toBe(true);
    const actualisees = lireGrilleLiee(maj.modele.racine.occurrences[maj.occurrence])!.cotes;
    expect(actualisees).toHaveLength(12);
    expect(actualisees.every(({ cote }) => {
      const c = maj.modele.annotations?.cotes[cote];
      return c?.genre === "niveau" && c.point.z === 2;
    })).toBe(true);
  });

  it("efface les cotes engendrées avec leur groupe, jamais une cote manuelle (Codex #731)", async () => {
    const { ajouterRectangle, effacerEntites, modeleVide, modifierAnnotations, pousserTirer, verrouillerOccurrences } = await import("./geometrie-libre.js");
    const { materialiserFacesCoupe } = await import("./faces-coupe-liees.js");
    const { lireGrilleLiee, poserGrilleNiveauxFacesCoupe } = await import("./grille-niveaux-faces.js");
    const r = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele;
    const f = Object.values(r.racine.faces)[0]!;
    const source = modifierAnnotations(pousserTirer(r, f.id, f.normale.z > 0 ? 3 : -3).modele, (a) => {
      a.plansDeCoupe["p1"] = { id: "p1", origine: v3(0, 0, 1), normale: v3(0, 0, 1), u: v3(1, 0, 0), w: v3(0, 1, 0),
        demiU: 3, demiW: 3, actif: true, inverse: false, nom: "Coupe" };
      a.cotes["c9999"] = { id: "c9999", genre: "niveau", reference: "projet", point: v3(0, 0, 3), position: v3(0.6, 0.5, 3) };
    }).modele;
    const groupe = materialiserFacesCoupe(source, "p1", "creer");
    if (!groupe.ok) throw new Error(groupe.erreur);
    const grille = poserGrilleNiveauxFacesCoupe(groupe.modele, groupe.occurrence, 1);
    if (!grille.ok) throw new Error(grille.erreur);
    const engendrees = lireGrilleLiee(grille.modele.racine.occurrences[groupe.occurrence])!.cotes;
    expect(engendrees).toHaveLength(12);
    const libre = verrouillerOccurrences(grille.modele, [groupe.occurrence], false).modele;
    const efface = effacerEntites(libre, [groupe.occurrence]).modele;
    expect(efface.racine.occurrences[groupe.occurrence]).toBeUndefined();
    expect(engendrees.every((x) => !efface.annotations?.cotes[x.cote])).toBe(true);
    expect(efface.annotations?.cotes["c9999"]).toEqual(source.annotations?.cotes["c9999"]);
  });
});
