/**
 * Cas 4, lot C1, suite point 3 (D4-F5-073) : scinder un mur (baies réaffectées, coupe dans une baie refusée, attributs et
 * niveau gardés, raccords) et joindre deux murs (fusion de murs alignés, prolongé ou raccourci jusqu'à l'axe, refus).
 * Cotes rendues orphelines : signalées à réparer.
 */
import { describe, expect, it } from "vitest";
import { poserBaie, type SaisieBaie } from "./baies.js";
import { releverBatiment } from "./controle-batiment.js";
import { controlerCotes } from "./cotes.js";
import { type Modele, contexte, modeleVide, modifierAnnotations, rattacherOccurrencesNiveau, renommerOccurrence, verrouillerOccurrences } from "./geometrie-libre.js";
import { ajouterNiveau, modifierSolFini } from "./niveaux.js";
import { joindreMurs, scinderMur } from "./murs-scinder.js";
import { type ParametresMur, longueurAxe, murIntact, mursDuModele, poserMurs } from "./murs.js";
import { v3 } from "./vecteur.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const P = { epaisseur: 0.2, hauteur: 2.5, reference: "axe" as const };
const fenetre: SaisieBaie = { genre: "fenetre", distance: 1, largeur: 1.2, hauteur: 1.35, allege: 0.95, vantaux: 2, main: "gauche", cote: "gauche" };
const porte: SaisieBaie = { genre: "porte", distance: 2.6, largeur: 0.9, hauteur: 2.1, allege: 0, vantaux: 1, main: "gauche", cote: "droite" };
function mur(axe: [number, number][], m: Modele = modeleVide(), p: ParametresMur = P) {
  const r = ok(poserMurs(m, [axe.map(([x, y]) => v3(x, y, 0))], p));
  return { m: r.modele, id: r.ids[0]! };
}
const W = (m: Modele, id: string) => m.annotations!.murs![id]!;

describe("scinder un mur", () => {
  it("coupe à 2,40 : deux murs intacts, baies réaffectées à leur place, longueurs exactes", () => {
    let { m, id } = mur([[0, 0], [5, 0]]);
    m = ok(poserBaie(m, id, fenetre)).modele;
    m = ok(poserBaie(m, id, porte)).modele;
    const r = ok(scinderMur(m, id, 2.4));
    const [a, b] = r.murs;
    expect(longueurAxe(W(r.modele, a))).toBeCloseTo(2.4, 9);
    expect(longueurAxe(W(r.modele, b))).toBeCloseTo(2.6, 9);
    expect(W(r.modele, a).baies!.map((x) => [x.genre, x.distance])).toEqual([["fenetre", 1]]);
    expect(W(r.modele, b).baies!.map((x) => [x.genre, x.distance])).toEqual([["porte", expect.closeTo(0.2, 9)]]);
    expect(mursDuModele(r.modele)).toHaveLength(2);
    for (const w of mursDuModele(r.modele)) expect(murIntact(r.modele, w)).toBe(true);
  });

  it("coupe dans une baie ou sur son bord : refusée avec la baie (17a) ; à 2 cm du bord : admise", () => {
    let { m, id } = mur([[0, 0], [5, 0]]);
    m = ok(poserBaie(m, id, fenetre)).modele;
    const r = scinderMur(m, id, 1.5);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.erreur).toBe("baie");
      expect(r.baie).toBe(W(m, id).baies![0]!.id);
    }
    expect(scinderMur(m, id, 2.2)).toMatchObject({ ok: false, erreur: "baie" });
    expect(scinderMur(m, id, 2.22)).toMatchObject({ ok: true });
  });

  it("refus : bouts, mur fermé, mur verrouillé, absent", () => {
    const { m, id } = mur([[0, 0], [5, 0]]);
    expect(scinderMur(m, id, 0).ok).toBe(false);
    expect(scinderMur(m, id, 5).ok).toBe(false);
    expect(scinderMur(m, "w999", 2).ok).toBe(false);
    const v = verrouillerOccurrences(m, [W(m, id).occurrence], true).modele;
    expect(scinderMur(v, id, 2)).toMatchObject({ ok: false, erreur: "mur-verrouille", mur: id });
    const f = ok(poserMurs(modeleVide(), [[v3(0, 0, 0), v3(4, 0, 0), v3(4, 3, 0), v3(0, 3, 0), v3(0, 0, 0)]], P));
    expect(scinderMur(f.modele, f.ids[0]!, 2)).toMatchObject({ ok: false, erreur: "ferme" });
  });

  it("coupe sur un angle du tracé : deux murs raccordés en L ; nom gardé par la première moitié seulement", () => {
    let { m, id } = mur([[0, 0], [4, 0], [4, 3]]);
    m = renommerOccurrence(m, W(m, id).occurrence, "Façade").modele;
    const r = ok(scinderMur(m, id, 4));
    const [a, b] = r.murs;
    expect(W(r.modele, a).axe).toHaveLength(2);
    expect(W(r.modele, b).axe).toHaveLength(2);
    expect(r.modele.racine.occurrences[W(r.modele, a).occurrence]!.nom).toBe("Façade");
    expect(r.modele.racine.occurrences[W(r.modele, b).occurrence]!.nom).toBeUndefined();
    // Onglet : volume total inchangé (axe 7 m × 0,2 × 2,5).
    const z0 = (occ: string) => Object.values(contexte(r.modele, occ).sommets).filter((s) => Math.abs(s.position.z) < 1e-9).map((s) => s.position);
    expect(z0(W(r.modele, b).occurrence).some((p) => Math.abs(p.x - 3.9) < 1e-9 && Math.abs(p.y - 0.1) < 1e-9)).toBe(true);
  });

  it("les deux moitiés gardent le niveau, les couches et le repère", () => {
    const { m: m0, id } = mur([[0, 0], [5, 0]], modeleVide(), { ...P, epaisseur: 0.3, couches: [{ nom: "brique", epaisseur: 0.15 }, { nom: "isolant", epaisseur: 0.15 }] });
    const n = ok(ajouterNiveau(m0, { nom: "RDC", altitude: 0, hauteur: 2.85 }));
    const m = rattacherOccurrencesNiveau(n.modele, [W(n.modele, id).occurrence], n.id).modele;
    const r = ok(scinderMur(m, id, 3));
    for (const w of r.murs.map((x) => W(r.modele, x))) {
      expect(r.modele.racine.occurrences[w.occurrence]!.niveau).toBe(n.id);
      expect(w.couches!.map((c) => c.nom)).toEqual(["brique", "isolant"]);
      expect(murIntact(r.modele, w)).toBe(true);
    }
  });

  it("seconde moitié sur un niveau à sol fini : ses baies restent percées depuis le sol fini", () => {
    const { m: m0, id } = mur([[0, 0], [5, 0]]);
    const n = ok(ajouterNiveau(m0, { nom: "RDC", altitude: 0, hauteur: 2.85 }));
    let m = ok(modifierSolFini(rattacherOccurrencesNiveau(n.modele, [W(n.modele, id).occurrence], n.id).modele, n.id, 0.2)).modele;
    m = ok(poserBaie(m, id, { ...fenetre, distance: 3.5, largeur: 1, allege: 1, hauteur: 1 })).modele;
    const zDe = (mm: Modele, occ: string) => Object.values(contexte(mm, occ).sommets).map((s) => s.position.z);
    const proche = (zs: number[], z: number) => zs.some((v) => Math.abs(v - z) < 1e-9);
    expect(proche(zDe(m, W(m, id).occurrence), 1.2)).toBe(true);
    const r = ok(scinderMur(m, id, 2.5));
    const z2 = zDe(r.modele, W(r.modele, r.murs[1]).occurrence);
    expect(proche(z2, 1.2) && proche(z2, 2.2)).toBe(true);
    expect(proche(z2, 1) || proche(z2, 2)).toBe(false);
    expect(murIntact(r.modele, W(r.modele, r.murs[1]))).toBe(true);
  });

  it("cote appuyée sur le bout coupé : rendue orpheline et signalée à réparer", () => {
    const { m: m0, id } = mur([[0, 0], [5, 0]]);
    const occ = W(m0, id).occurrence;
    const ss = Object.values(contexte(m0, occ).sommets).filter((s) => Math.abs(s.position.z) < 1e-9 && Math.abs(s.position.y + 0.1) < 1e-9);
    const s0 = ss.find((s) => s.position.x < 1)!, s1 = ss.find((s) => s.position.x > 4)!;
    const m = modifierAnnotations(m0, (a, nid) => {
      const c = nid("c");
      a.cotes[c] = { id: c, genre: "lineaire", a: s0.position, b: s1.position, position: v3(2.5, -1, 0), sommets: [s0.id, s1.id], chemin: [occ] };
    }).modele;
    expect(controlerCotes(m).orphelines).toEqual([]);
    const r = ok(scinderMur(m, id, 2));
    expect(r.cotes).toHaveLength(1);
    expect(controlerCotes(r.modele).orphelines).toEqual(r.cotes);
    // Contrôle et nettoyage, section bâtiment : rubrique « Cotes à réparer » (17c), la cote à sélectionner.
    expect(releverBatiment(r.modele).filter((p) => p.rubrique === "cotesAReparer").map((p) => p.ids)).toEqual([r.cotes]);
  });
});

describe("joindre deux murs", () => {
  it("alignés, mêmes paramètres : un seul mur, écart comblé, baies reportées", () => {
    let { m, id: a } = mur([[0, 0], [2, 0]]);
    const r2 = mur([[2.5, 0], [5, 0]], m);
    m = ok(poserBaie(r2.m, r2.id, { ...fenetre, distance: 0.5 })).modele;
    const r = ok(joindreMurs(m, a, r2.id));
    expect(r.genre).toBe("fusion");
    expect(mursDuModele(r.modele)).toHaveLength(1);
    expect(longueurAxe(W(r.modele, a))).toBeCloseTo(5, 9);
    expect(W(r.modele, a).baies![0]!.distance).toBeCloseTo(3, 9);
  });

  it("alignés en sens contraire : b retourné, baie gardée à sa place, côté de poussée inversé", () => {
    let { m, id: a } = mur([[0, 0], [2, 0]]);
    const r2 = mur([[5, 0], [2, 0]], m);
    m = ok(poserBaie(r2.m, r2.id, { ...porte, distance: 0.5 })).modele;
    const r = ok(joindreMurs(m, a, r2.id));
    const b = W(r.modele, a).baies![0]!;
    // Porte de 0,90 à 0,50 du bout x = 5 : de x = 3,60 à x = 4,50.
    expect(b.distance).toBeCloseTo(3.6, 9);
    expect(b.cote).toBe("gauche");
  });

  it("alignés mais épaisseurs différentes, ou qui se recouvrent : refusé", () => {
    const { m, id: a } = mur([[0, 0], [2, 0]]);
    const b = mur([[3, 0], [5, 0]], m, { ...P, epaisseur: 0.3 });
    expect(joindreMurs(b.m, a, b.id)).toMatchObject({ ok: false, erreur: "differents" });
    const c = mur([[1, 0], [5, 0]], m);
    expect(joindreMurs(c.m, a, c.id)).toMatchObject({ ok: false, erreur: "chevauchement" });
  });

  it("parallèles non alignés : refusé", () => {
    const { m, id: a } = mur([[0, 0], [2, 0]]);
    const b = mur([[0, 2], [4, 2]], m);
    expect(joindreMurs(b.m, a, b.id)).toMatchObject({ ok: false, erreur: "paralleles" });
  });

  it("prolongé jusqu'à l'axe de l'autre (T), puis raccourci", () => {
    const { m, id: hote } = mur([[0, 0], [6, 0]]);
    const b = mur([[3, 1], [3, 3]], m);
    const r = ok(joindreMurs(b.m, b.id, hote));
    expect(r.genre).toBe("prolonge");
    expect(W(r.modele, b.id).axe[0]).toMatchObject({ x: 3, y: 0 });
    const c = mur([[0, 5], [6, 5]], r.modele);
    const s = ok(joindreMurs(c.m, b.id, c.id));
    expect(s.genre).toBe("prolonge");
    const d = mur([[4, 1], [4, 5]], modeleVide());
    const e = mur([[0, 3], [6, 3]], d.m);
    const t = ok(joindreMurs(e.m, d.id, e.id));
    expect(t.genre).toBe("raccourci");
    expect(longueurAxe(W(t.modele, d.id))).toBeCloseTo(2, 9);
  });

  it("raccourcir couperait une baie : refusé ; début déplacé : baies décalées", () => {
    let { m, id: a } = mur([[0, 0], [0, 4]]);
    m = ok(poserBaie(m, a, { ...fenetre, distance: 2.5 })).modele;
    const b = mur([[-2, 3], [2, 3]], m);
    expect(joindreMurs(b.m, a, b.id)).toMatchObject({ ok: false, erreur: "baie" });
    const c = mur([[-2, -1], [2, -1]], m);
    const r = ok(joindreMurs(c.m, a, c.id));
    expect(W(r.modele, a).baies![0]!.distance).toBeCloseTo(3.5, 9);
  });
});
