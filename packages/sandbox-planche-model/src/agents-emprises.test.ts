import { describe, expect, it } from "vitest";
import { MAX_OBJETS_EMPRISES, emprisesPourAgent } from "./agents-emprises.js";
import { ajouterRectangle, grouper, modeleVide } from "./geometrie-libre.js";
import { boiteDuDessin } from "./plan-de-vol.js";
import { v3 } from "./vecteur.js";

const rectangle = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele;
const groupe = (() => {
  const ids = [...Object.keys(rectangle.racine.faces), ...Object.keys(rectangle.racine.aretes)];
  return grouper(rectangle, ids, { nom: "Dalle", genre: "groupe" });
})();

describe("A15.1 · emprises de la Planche pour l'agent", () => {
  it("rend la boîte du dessin et ses dimensions en mètres", () => {
    const r = emprisesPourAgent(rectangle);
    expect(r).toEqual({ etat: "evalue", objets: [], objetsOmis: 0,
      dessin: { min: v3(0, 0, 0), max: v3(4, 3, 0), dimensions: { x: 4, y: 3, z: 0 } } });
  });

  it("rend chaque objet de la racine avec son nom et sa définition ; inconnu « introuvable », sans boîte inventée", () => {
    const r = emprisesPourAgent(groupe.modele, [groupe.occurrence, "absent", groupe.occurrence]);
    expect(r.etat).toBe("evalue");
    if (r.etat !== "evalue") return;
    expect(r.objets).toHaveLength(2);
    expect(r.objets[0]).toMatchObject({ id: groupe.occurrence, etat: "evalue", nom: null, masque: false,
      emprise: { min: v3(0, 0, 0), max: v3(4, 3, 0), dimensions: { x: 4, y: 3, z: 0 } } });
    expect(r.objets[1]).toEqual({ id: "absent", etat: "introuvable" });
    expect(r.dessin).toMatchObject({ min: v3(0, 0, 0), max: v3(4, 3, 0) });
  });

  it("arrondit min, max et dimensions au micromètre, comme les emprises Studio", () => {
    const m = ajouterRectangle(modeleVide(), v3(0.1, 0.2, 0), v3(1 / 3, 0, 0), v3(0, 0.1, 0)).modele;
    const r = emprisesPourAgent(m);
    expect(r).toEqual({ etat: "evalue", objets: [], objetsOmis: 0,
      dessin: { min: v3(0.1, 0.2, 0), max: v3(0.433333, 0.3, 0), dimensions: { x: 0.333333, y: 0.1, z: 0 } } });
  });

  it("une seule passe bornée sur la racine : lectures linéaires et même boîte que boiteDuDessin (revue A, #850 P2)", () => {
    const lectures = (n: number) => {
      let m = modeleVide();
      for (let i = 0; i < n; i++) {
        const avant = new Set([...Object.keys(m.racine.faces), ...Object.keys(m.racine.aretes)]);
        m = ajouterRectangle(m, v3(i * 2, 0, i), v3(1, 0, 0), v3(0, 1, 0)).modele;
        const nouveaux = [...Object.keys(m.racine.faces), ...Object.keys(m.racine.aretes)].filter((id) => !avant.has(id));
        m = grouper(m, nouveaux, { nom: `G${i}`, genre: "groupe" }).modele;
      }
      expect(Object.keys(m.racine.occurrences)).toHaveLength(n);
      let compte = 0;
      const occurrences = new Proxy(m.racine.occurrences, { get: (t, k, r) => { compte++; return Reflect.get(t, k, r); } });
      const r = emprisesPourAgent({ ...m, racine: { ...m.racine, occurrences } });
      if (r.etat !== "evalue") throw new Error(r.motif);
      const attendue = boiteDuDessin(m)!;
      expect(r.dessin).toMatchObject({ min: attendue.min, max: attendue.max });
      return compte;
    };
    for (const n of [8, 16, 32]) expect(lectures(n)).toBeLessThanOrEqual(4 * n);
  });

  it("un modèle vide n'a pas d'emprise : null, jamais une boîte nulle", () => {
    expect(emprisesPourAgent(modeleVide())).toEqual({ etat: "evalue", dessin: null, objets: [], objetsOmis: 0 });
  });

  it("borne la liste et compte les objets omis ; au-delà du budget du métré, rien n'est évalué", () => {
    const o = groupe.modele.racine.occurrences[groupe.occurrence]!;
    const avec = (n: number) => ({ ...groupe.modele, racine: { ...groupe.modele.racine,
      occurrences: Object.fromEntries(Array.from({ length: n }, (_, i) => ["o-" + String(i).padStart(5, "0"), { ...o, id: "o-" + String(i).padStart(5, "0") }])) } });
    const r = emprisesPourAgent(avec(MAX_OBJETS_EMPRISES + 5));
    expect(r).toMatchObject({ etat: "evalue", objetsOmis: 5 });
    if (r.etat === "evalue") expect(r.objets.map((x) => x.id)).toEqual(Array.from({ length: MAX_OBJETS_EMPRISES }, (_, i) => "o-" + String(i).padStart(5, "0")));
    expect(emprisesPourAgent(avec(30_000))).toEqual({ etat: "non_evalue", motif: "budget_metres_depasse" });
  });
});
