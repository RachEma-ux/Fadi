/**
 * F02, lot 6 (point 89, 30 novembre 2026) : « Plier » par angle, par rayon et le long d'une courbe ; fibre neutre,
 * charnière sur l'axe moyen, bout de départ fixe, segments adoucis, objets et composants, refus motivés.
 */
import { describe, expect, it } from "vitest";
import { type Id, type Modele, contexte, grouper } from "./geometrie-libre.js";
import {
  ERREUR_PLIER_ANGLE,
  ERREUR_PLIER_COURBE_COURTE,
  ERREUR_PLIER_RAYON,
  ERREUR_PLIER_RIEN,
  ERREUR_PLIER_VALEUR,
  ERREUR_PLIER_SEGMENTS,
  ERREUR_PLIER_TOUR,
  type ReglagesPlier,
  charniereParDefaut,
  geometriePliage,
  plier,
} from "./plier-f02.js";
import { appuiVers, boite, clicVers, echap, glisserVers, partie, relacheVers, saisie } from "./outils/essais-modification.js";
import { CONSIGNES_PLIER, machinePlier } from "./outils/plier.js";
import type { ContexteOutil } from "./outils/machine.js";
import { entreeOutil } from "./registre-sandbox.js";
import { type Vec3, v3 } from "./vecteur.js";

const tous = (m: Modele): Id[] => {
  const c = contexte(m);
  return [...Object.keys(c.faces), ...Object.keys(c.aretes), ...Object.keys(c.occurrences)];
};
const sommets = (m: Modele): Vec3[] => Object.values(contexte(m).sommets).map((s) => s.position);
const pres = (ps: Vec3[], p: Vec3, tol = 1e-9) => ps.some((q) => Math.abs(q.x - p.x) + Math.abs(q.y - p.y) + Math.abs(q.z - p.z) < tol);
const R = (r: Partial<ReglagesPlier>): ReglagesPlier => ({ mode: "angle", valeur: 90, segments: 12, ...r });
/** Planche 4,00 × 0,30 × 0,10 m. */
const planche = () => boite(4, 0.3, 0.1);

describe("F02 lot 6 — Plier", () => {
  it("repère par défaut : longueur rouge, charnière sur l'axe moyen (vert), pli vers le bleu, bout de départ fixe", () => {
    const m = planche();
    expect(charniereParDefaut(m, tous(m))).toBe("y");
    const g = geometriePliage(m, tous(m), {});
    expect(g).toMatchObject({ longueurAxe: "x", charniere: "y", pliAxe: "z", longueur: 4, demiEpaisseur: 0.05 });
    expect(g.origine).toEqual(v3(0, 0.15, 0.05));
  });

  it("par angle (90°) : rayon déduit 2,55 m sur la fibre neutre, 12 segments adoucis, le bout de départ reste", () => {
    const m = planche();
    const r = plier(m, tous(m), R({}));
    const Rn = 4 / (Math.PI / 2);
    expect(r.extra.angle).toBe(90);
    expect(r.extra.longues).toBe(4);
    expect(r.extra.rayon).toBeCloseTo(Rn, 12);
    const ps = sommets(r.modele);
    expect(ps).toHaveLength(13 * 4);
    expect(pres(ps, v3(0, 0, 0))).toBe(true);
    // Bout libre, dessous (h = -0,05) : sur le rayon R + 0,05, tourné d'un quart de tour.
    expect(pres(ps, v3(Rn + 0.05, 0, 0.05 + Rn), 1e-9)).toBe(true);
    expect(pres(ps, v3(Rn - 0.05, 0.3, 0.05 + Rn), 1e-9)).toBe(true);
    const c = contexte(r.modele);
    expect(Object.values(c.aretes).filter((a) => a.adoucie).length).toBe(11 * 4);
  });

  it("par rayon (1,50 m) : angle déduit 152,8° ; 270° par angle passe aussi (par pas de 45°)", () => {
    const m = planche();
    const r = plier(m, tous(m), R({ mode: "rayon", valeur: 1.5 }));
    expect(r.extra.angle).toBeCloseTo((4 / 1.5) * (180 / Math.PI), 9);
    const neutre = sommets(r.modele).filter((p) => p.y === 0);
    expect(neutre.length).toBeGreaterThan(0);
    const r2 = plier(m, tous(m), R({ valeur: 270 }));
    const Rn = 4 / ((3 * Math.PI) / 2);
    expect(pres(sommets(r2.modele), v3(-(Rn + 0.05), 0, 0.05 + Rn), 1e-9)).toBe(true);
  });

  it("point fixe près de l'autre bout : c'est le bout x = 0 qui se relève", () => {
    const m = planche();
    const r = plier(m, tous(m), R({ pointFixe: v3(4, 0.15, 0) }));
    const ps = sommets(r.modele);
    expect(pres(ps, v3(4, 0, 0))).toBe(true);
    expect(pres(ps, v3(0, 0, 0))).toBe(false);
  });

  it("groupe : sa définition est pliée (toutes ses occurrences)", () => {
    const b = planche();
    const g = grouper(b, tous(b));
    const r = plier(g.modele, [g.occurrence], R({}));
    const ps = Object.values(r.modele.definitions[g.definition]!.contenu.sommets).map((s) => s.position);
    expect(ps).toHaveLength(52);
  });

  it("le long d'une courbe : l'axe de la planche se pose sur l'arc depuis son début, longueur conservée", () => {
    const m = planche();
    // Arc de rayon 2 m depuis (0 ; 0,15 ; 0,05), tangent au rouge, tournant vers -y, sur 150° (5,24 m), en 30 segments.
    const RC = 2;
    const points = Array.from({ length: 31 }, (_, i) => {
      const a = Math.PI / 2 - ((5 * Math.PI) / 6) * (i / 30);
      return v3(RC * Math.cos(a), 0.15 - RC + RC * Math.sin(a), 0.05);
    });
    const r = plier(m, tous(m), R({ mode: "courbe", courbe: { points, ferme: false, aretes: 30 } }));
    expect(r.extra.courbe).toBeCloseTo(30 * 2 * RC * Math.sin((5 * Math.PI) / 6 / 60), 9);
    const ps = sommets(r.modele);
    // Départ en place (à la première corde près) ; chaque sommet reste à sa hauteur (plan horizontal) et à ±0,15 m de
    // l'axe de l'arc (corde près).
    expect(pres(ps, v3(0, 0, 0), 0.01)).toBe(true);
    for (const p of ps) {
      expect([0, 0.1].some((z) => Math.abs(p.z - z) < 1e-9)).toBe(true);
      const d = Math.hypot(p.x, p.y - (0.15 - RC));
      expect(Math.min(Math.abs(d - (RC - 0.15)), Math.abs(d - (RC + 0.15)))).toBeLessThan(0.01);
    }
  });

  it("courbe à rebours de l'objet : la planche se retourne sur la droite, sans écraser son axe (relecture Codex #668)", () => {
    const m = planche();
    const r = plier(m, tous(m), R({ mode: "courbe", courbe: { points: [v3(0, 0.15, 0.05), v3(-4, 0.15, 0.05)], ferme: false, aretes: 1 } }));
    const ps = sommets(r.modele);
    // Axe le long de -x depuis le départ ; épaisseur conservée (z de 0 à 0,10), largeur de part et d'autre de y = 0,15.
    expect(Math.min(...ps.map((p) => p.x))).toBeCloseTo(-4, 6);
    expect(Math.max(...ps.map((p) => p.x))).toBeCloseTo(0, 6);
    for (const p of ps) {
      expect([0, 0.1].some((z) => Math.abs(p.z - z) < 1e-6)).toBe(true);
      expect([0, 0.3].some((y) => Math.abs(p.y - y) < 1e-6)).toBe(true);
    }
  });

  it("courbe plane en S : le plan vient d'un coude, pas de la somme qui s'annule (relecture Codex #668)", () => {
    const m = planche();
    const courbe = { points: [v3(0, 0.15, 0.05), v3(2, 0.15, 0.05), v3(4, 0.15, 1.05), v3(6, 0.15, 1.05)], ferme: false, aretes: 3 };
    const r = plier(m, tous(m), R({ mode: "courbe", courbe }));
    // Plan de la courbe : y = 0,15 ; la largeur (le vert) lui reste normale, sans torsion : y reste 0 ou 0,30.
    for (const p of sommets(r.modele)) expect([0, 0.3].some((y) => Math.abs(p.y - y) < 1e-6)).toBe(true);
  });

  it("refus motivés : rayon sous la demi-épaisseur, plus d'un tour, angle hors bornes, segments, courbe trop courte", () => {
    const m = planche();
    expect(() => plier(m, tous(m), R({ mode: "rayon", valeur: 0.04 }))).toThrow(ERREUR_PLIER_RAYON(0.04, 0.05));
    expect(ERREUR_PLIER_RAYON(0.04, 0.05)).toBe("Plier : un rayon de 0,04 m est plus petit que la demi-épaisseur (0,05 m) : la face intérieure se retournerait. Tapez un rayon plus grand.");
    expect(() => plier(m, tous(m), R({ mode: "rayon", valeur: 0.5 }))).toThrow(ERREUR_PLIER_TOUR(4, 0.5, 458.366));
    expect(ERREUR_PLIER_TOUR(4, 0.5, 458.366)).toBe("Plier : 4,00 m sur un rayon de 0,50 m dépasse un tour (458,4°). Tapez un rayon plus grand.");
    expect(() => plier(m, tous(m), R({ valeur: 400 }))).toThrow(ERREUR_PLIER_ANGLE);
    expect(() => plier(m, tous(m), R({ segments: 0 }))).toThrow(ERREUR_PLIER_SEGMENTS);
    const courte = { points: [v3(0, 0, 0), v3(2.4, 0, 0)], ferme: false, aretes: 1 };
    expect(() => plier(m, tous(m), R({ mode: "courbe", courbe: courte }))).toThrow(ERREUR_PLIER_COURBE_COURTE(2.4, 4));
    expect(ERREUR_PLIER_COURBE_COURTE(2.4, 4)).toBe("Plier : la courbe (2,40 m) est plus courte que l'objet (4,00 m). Choisissez une courbe plus longue, ou pliez par angle.");
  });
});

describe("F02 lot 6 — outil", () => {
  it("Plier (Maj+Q, L) : 90 par Mesures, un pas ; « 24s » règle les segments ; mode rayon au panneau", () => {
    expect(entreeOutil("plier").raccourci).toBe("Ctrl+Maj+Espace, Maj+Q, L");
    const m = planche();
    expect(partie(machinePlier, m, [], ",").vue().consigne).toBe(CONSIGNES_PLIER.selection);
    const p = partie(machinePlier, m, tous(m), ",");
    expect(p.vue().consigne).toBe("Plier : charnière selon le vert (Y), point fixe au bout de départ ; glissez la poignée ou tapez l'angle (°). Entrée : appliquer.");
    expect(p.vue().plier).toMatchObject({ mode: "angle", charniere: "y", charniereParDefaut: true, longueurAxe: "x", longueur: 4, segments: "12", pret: false });
    expect(p.vue().references).toHaveLength(1);
    p.jouer(saisie("24s"));
    expect(p.vue().plier?.segments).toBe("24");
    p.jouer(saisie("90"));
    expect(p.operations).toEqual(["Plier"]);
    expect(sommets(p.modele)).toHaveLength(25 * 4);
    const q = partie(machinePlier, planche(), tous(planche()), ",");
    q.configurer("mode", "rayon").configurer("valeur", "1,5");
    expect(q.vue().consigne).toBe("Plier : par rayon, charnière selon le vert (Y) ; tapez le rayon (m). Entrée : appliquer.");
    expect(q.vue().plier).toMatchObject({ mode: "rayon", longues: 4, pret: true });
    expect(q.vue().plier?.angle).toBeCloseTo((4 / 1.5) * (180 / Math.PI), 6);
    expect(q.vue().apercu.pointilles!.length).toBeGreaterThan(40);
    q.configurer("segments", "0");
    expect(q.vue().consigne).toBe(ERREUR_PLIER_SEGMENTS);
  });

  it("poignée glissée (90°), clic pour le point fixe ; refus nommé d'une valeur illisible ; Échap", () => {
    const m = planche();
    const p = partie(machinePlier, m, tous(m), ".");
    const ctx = (): ContexteOutil => ({ ...p.ctx(), projeterEcran: (q) => ({ x: q.x * 100, y: q.z * 100 }) });
    // Poignée : bout libre, au bord de la planche le long du vert : (4 ; 0,3 ; 0,05) ; vue depuis le vert.
    const cote = v3(0, 1, 0);
    let e = machinePlier.traiter(p.etat, appuiVers(v3(4, 0.3, 0.05), cote, { x: 400, y: 5 }), ctx()).etat;
    expect(e.glisse).toBe(true);
    e = machinePlier.traiter(e, glisserVers(v3(2, 0.3, 2.05), cote, { x: 200, y: 205 }), ctx()).etat;
    expect(e.valeurs.angle).toBe("90°");
    e = machinePlier.traiter(e, relacheVers(v3(2, 0.3, 2.05), cote, { x: 200, y: 205 }), ctx()).etat;
    e = machinePlier.traiter(e, clicVers(v3(2, 0.3, 2.05)), ctx()).etat;
    expect(e.pointFixe).toBeNull();
    e = machinePlier.traiter(e, clicVers(v3(4, 0.15, 0.1)), ctx()).etat;
    expect(e.pointFixe).not.toBeNull();
    p.etat = e;
    expect(p.vue().plier?.pointFixeClique).toBe(true);
    expect(p.vue().consigne).toContain("point fixe cliqué");
    p.jouer(saisie("abc"));
    expect(p.vue().erreur).toBe(ERREUR_PLIER_VALEUR);
    expect(p.operations).toEqual([]);
    expect(machinePlier.traiter(p.etat, echap, p.ctx()).etat.pointFixe).toBeNull();
  });

  it("le long d'une courbe : consigne, clic sur l'arête choisit la courbe ; sans sélection : refus", () => {
    const m = planche();
    const p = partie(machinePlier, m, tous(m), ",");
    p.configurer("mode", "courbe");
    expect(p.vue().consigne).toBe(CONSIGNES_PLIER.courbe);
    expect(p.vue().plier).toMatchObject({ mode: "courbe", courbeChoisie: false });
    const vide = partie(machinePlier, m, [], ",");
    vide.jouer(clicVers(v3(1, 0, 0.1)));
    expect(vide.vue().consigne).toBe(ERREUR_PLIER_RIEN);
  });
});
