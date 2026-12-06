import { describe, expect, it } from "vitest";
import type { PlanDeCoupe } from "./annotations.js";
import { projeterPlan } from "./plan-vectoriel.js";
import { lireModelePlanche } from "./delta.js";
import { groupesFacesCoupe, materialiserFacesCoupe, sourceFacesCoupe } from "./faces-coupe-liees.js";
import { type Modele, ajouterRectangle, baliserOccurrences, creerGroupeDepuisFaces, modeleVide, modifierAnnotations, peindreFaces, pousserTirer } from "./geometrie-libre.js";
import { v3 } from "./vecteur.js";

const coupe: PlanDeCoupe = { id: "p1", origine: v3(0, 0, 1), normale: v3(0, 0, 1), u: v3(1, 0, 0), w: v3(0, 1, 0),
  demiU: 3, demiW: 3, actif: true, inverse: false, nom: "Coupe de test" };
const poser = (m: Modele, p: PlanDeCoupe = coupe) => modifierAnnotations(m, (a) => { a.plansDeCoupe[p.id] = p; }).modele;
function boite() {
  const r = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele;
  const f = Object.values(r.racine.faces)[0]!;
  return poser(pousserTirer(r, f.id, f.normale.z > 0 ? 3 : -3).modele);
}

describe("F10.3 : faces natives liées au plan", () => {
  it("crée une face native, préserve le dessin et garde le lien à la réouverture", () => {
    const m = boite();
    const source = modifierAnnotations(m, (a) => { a.materiaux["m012"] = { id: "m012", nom: "Béton", couleur: "#808080" }; }).modele;
    const avec = peindreFaces(source, Object.keys(source.racine.faces), "m012").modele;
    const r = materialiserFacesCoupe(avec, "p1", "creer");
    if (!r.ok) throw new Error(r.erreur);
    expect(r.faces).toBe(1);
    expect(r.modele.racine.faces).toEqual(avec.racine.faces);
    const vue = { direction: v3(0, 0, -1), haut: v3(0, 1, 0) };
    expect(projeterPlan(r.modele, vue, { plan: coupe })).toEqual(projeterPlan(avec, vue, { plan: coupe }));
    const o = r.modele.racine.occurrences[r.occurrence]!;
    expect(o).toMatchObject({ verrouille: true, horsAccrochage: true });
    expect(sourceFacesCoupe(o)).toEqual({ format: "faces-coupe/1", planId: "p1" });
    expect(Object.values(r.modele.definitions[o.definition]!.contenu.faces)[0]?.materiauRecto).toBe("m012");
    const relu = lireModelePlanche(JSON.parse(JSON.stringify(r.modele)));
    expect(relu).not.toBeNull();
    expect(groupesFacesCoupe(relu!, "p1").map((x) => x.id)).toEqual([r.occurrence]);
    expect(materialiserFacesCoupe(r.modele, "p1", "creer")).toMatchObject({ ok: false, erreur: "deja-cree" });
  });

  it("actualise au plan déplacé en conservant l’identifiant et sans empiler de duplicata", () => {
    const r = materialiserFacesCoupe(boite(), "p1", "creer");
    if (!r.ok) throw new Error(r.erreur);
    const nouvelleCoupe = poser(r.modele, { ...coupe, origine: v3(0, 0, 2) });
    const a = materialiserFacesCoupe(nouvelleCoupe, "p1", "actualiser");
    if (!a.ok) throw new Error(a.erreur);
    expect(a.occurrence).toBe(r.occurrence);
    expect(groupesFacesCoupe(a.modele, "p1")).toHaveLength(1);
    const o = a.modele.racine.occurrences[a.occurrence]!;
    expect(Object.values(a.modele.definitions[o.definition]!.contenu.sommets).every((s) => s.position.z === 2)).toBe(true);
    const inactive = poser(a.modele, { ...coupe, origine: v3(0, 0, 10) });
    const vide = materialiserFacesCoupe(inactive, "p1", "actualiser");
    expect(vide).toMatchObject({ ok: false, erreur: "section-vide" });
    expect(vide.modele).toBe(inactive);
  });

  it("garde le vide entouré de parois, même lorsque ses bords sont regroupés séparément par le poché", () => {
    const carres = [[[0, 0], [10, 0], [10, 10], [0, 10]], [[3, 3], [3, 7], [7, 7], [7, 3]]];
    const parois = carres.flatMap((carre) => carre.map(([x, y], i) => {
      const [u, v] = carre[(i + 1) % carre.length]!;
      return [[v3(x!, y!, 0), v3(u!, v!, 0), v3(u!, v!, 2), v3(x!, y!, 2)]];
    }));
    const m = poser(creerGroupeDepuisFaces(modeleVide(), parois).modele);
    const r = materialiserFacesCoupe(m, "p1", "creer");
    if (!r.ok) throw new Error(r.erreur);
    expect(r.faces).toBe(1);
    const o = r.modele.racine.occurrences[r.occurrence]!;
    expect(Object.values(r.modele.definitions[o.definition]!.contenu.faces)[0]?.trous).toHaveLength(1);
  });

  it("refuse deux solides indépendants imbriqués au lieu de trouer le plus grand (Codex #731)", () => {
    // Le petit pavé part de z = 0,5 : il flotte dans le grand sans toucher ses faces.
    const pave = (m: Modele, x: number, cote: number) => {
      const z = x ? 0.5 : 0;
      const r = ajouterRectangle(m, v3(x, x, z), v3(cote, 0, 0), v3(0, cote, 0)).modele;
      const f = Object.values(r.racine.faces).find((g) => Math.abs(g.normale.z) > 0.9 &&
        Object.keys(m.racine.faces).every((k) => k !== g.id))!;
      return pousserTirer(r, f.id, f.normale.z > 0 ? 2 : -2).modele;
    };
    const m = poser(pave(pave(modeleVide(), 0, 10), 3, 4));
    expect(materialiserFacesCoupe(m, "p1", "creer")).toEqual({ ok: false, erreur: "topologie", modele: m });
  });

  it("garde la balise du groupe à l’actualisation (Codex #731)", () => {
    const r = materialiserFacesCoupe(boite(), "p1", "creer");
    if (!r.ok) throw new Error(r.erreur);
    const balise = modifierAnnotations(r.modele, (a) => { a.balises["b1"] = { id: "b1", nom: "Coupes", visible: true } as never; }).modele;
    const balisee = baliserOccurrences(balise, [r.occurrence], "b1").modele;
    expect(balisee.racine.occurrences[r.occurrence]?.balise).toBe("b1");
    const a = materialiserFacesCoupe(balisee, "p1", "actualiser");
    if (!a.ok) throw new Error(a.erreur);
    expect(a.modele.racine.occurrences[a.occurrence]?.balise).toBe("b1");
  });

  it("refuse un plan inconnu, une mise à jour sans lien ou une section ouverte sans rien écrire", () => {
    const m = poser(ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(3, 0, 0), v3(0, 0, 3)).modele);
    expect(materialiserFacesCoupe(m, "p44", "creer")).toEqual({ ok: false, erreur: "plan", modele: m });
    expect(materialiserFacesCoupe(m, "p1", "actualiser")).toEqual({ ok: false, erreur: "sans-groupe", modele: m });
    expect(materialiserFacesCoupe(m, "p1", "creer")).toEqual({ ok: false, erreur: "section-ouverte", modele: m });
  });
});
