/** D20 (PLA-016) : écart entre la parcelle et le bâtiment sur des points saisis. Coordonnées inventées seulement. */
import { describe, expect, it } from "vitest";
import { REGLAGES_DEFAUT } from "./annotations.js";
import { controlerPosition, deuxDirections, LATITUDE_GEOGRAPHIQUE, lirePointControle, POINTS_CONTROLE_MAX, RAYON_GEOGRAPHIQUE, sontPointsControle, type PointControlePosition, type ReperesControle } from "./controle-position.js";
import { copieSansPosition } from "./copie-sans-position.js";
import { appliquerDeltaPlanche, differencePlanche, lireModelePlanche } from "./delta.js";
import type { Emplacement } from "./emplacement.js";
import { modeleVide, modifierAnnotations, type Modele } from "./geometrie-libre.js";
import { deltaPartage, modelePartage, rendreReserve } from "./partage-session.js";
import type { PointDeBase } from "./point-de-base.js";
import { versDessin } from "./terrain-site.js";

const BASE: PointDeBase = { e: 1000, n: 2000, systeme: "Système A", rotation: 0 };
const LIEU: Emplacement = { latitude: 1, longitude: 2, nord: 0 };
const REPERES: ReperesControle = { pointDeBase: BASE, emplacement: null, nordEvalue: false };
const cadastral = (nom: string, e: number, n: number, x: number, y: number, systeme = "Système A"): PointControlePosition => ({ nom, connue: { repere: "cadastral", systeme, e, n }, dessin: { x, y }, source: "Plan inventé" });
const SAISIE = { nom: "B1", repere: "cadastral", a: "1 040,02", b: "1999,97", x: "40", y: "0", source: "Plan" } as const;

describe("écart entre la parcelle et le bâtiment", () => {
  it("sans point, ou avec un seul, l'écart le plus grand est non évalué", () => {
    expect(controlerPosition([], REPERES)).toEqual({ points: [], bilan: { etat: "non-evalue", motif: "aucun-point" } });
    const r = controlerPosition([cadastral("B1", 1000, 2030, 0, 30)], REPERES);
    expect(r.points[0]).toMatchObject({ etat: "evalue", distance: 0 });
    expect(r.bilan).toEqual({ etat: "non-evalue", motif: "un-seul-point" });
  });

  it("mesure chaque écart dans les axes du dessin et nomme le plus grand", () => {
    const r = controlerPosition([cadastral("B1", 1000.01, 2030, 0, 30), cadastral("B2", 1040.02, 1999.97, 40, 0)], REPERES);
    const [a, b] = r.points;
    expect(a).toMatchObject({ etat: "evalue", ecart: { x: expect.closeTo(0.01, 9), y: expect.closeTo(0, 9) } });
    expect(b).toMatchObject({ etat: "evalue", ecart: { x: expect.closeTo(0.02, 9), y: expect.closeTo(-0.03, 9) } });
    expect(r.bilan).toEqual({ etat: "evalue", ecartMax: expect.closeTo(Math.hypot(0.02, 0.03), 9), nom: "B2", nombre: 2 });
  });

  it("suit la rotation du point de base, et voit un dessin tourné ou retourné", () => {
    const tourne = { ...REPERES, pointDeBase: { ...BASE, rotation: 90 } };
    // Nord du quadrillage sur +x : 30 m au nord sont à x = 30.
    expect(controlerPosition([cadastral("B1", 1000, 2030, 30, 0), cadastral("B2", 1040, 2000, 0, -40)], tourne).bilan).toMatchObject({ etat: "evalue", ecartMax: expect.closeTo(0, 9) });
    expect(controlerPosition([cadastral("B1", 1000, 2030, 0, 30), cadastral("B2", 1040, 2000, 40, 0)], tourne).bilan).toMatchObject({ ecartMax: expect.closeTo(Math.hypot(40, 40), 6) });
    // Dessin retourné autour de l'axe vert.
    expect(controlerPosition([cadastral("B1", 1000, 2030, 0, 30), cadastral("B2", 1040, 2000, -40, 0)], REPERES).bilan).toMatchObject({ ecartMax: expect.closeTo(80, 6), nom: "B2" });
  });

  it("deux points alignés avec l'origine ne prouvent rien : un dessin retourné y passerait", () => {
    expect(controlerPosition([cadastral("B1", 1010, 2010, 10, 10), cadastral("B2", 1030, 2030, 30, 30)], REPERES).bilan).toEqual({ etat: "non-evalue", motif: "points-alignes" });
    expect(controlerPosition([cadastral("B1", 1000, 2000, 0, 0), cadastral("B2", 1040, 2000, 40, 0)], REPERES).bilan).toEqual({ etat: "non-evalue", motif: "points-alignes" });
    // L'arrondi du calcul ne crée pas une seconde direction.
    for (let k = 1; k < 400; k += 1) expect(deuxDirections([{ x: 0.1 * k, y: 0.3 * k }, { x: 0.7 * k * k, y: 2.1 * k * k }])).toBe(false);
  });

  it("un point sans son repère est non évalué, avec son motif, et ne compte pas", () => {
    const motif = (p: PointControlePosition, r: ReperesControle) => { const m = controlerPosition([p], r).points[0]!; return m.etat === "non-evalue" ? m.motif : m.etat; };
    const g = (longitude: number, latitude: number): PointControlePosition => ({ nom: "G", connue: { repere: "geographic", longitude, latitude }, dessin: { x: 0, y: 0 }, source: "Relevé" });
    expect(motif(cadastral("B1", 1, 2, 0, 0), { ...REPERES, pointDeBase: null })).toBe("sans-point-de-base");
    expect(motif(cadastral("B1", 1, 2, 0, 0, "Système B"), REPERES)).toBe("autre-systeme");
    expect(motif(g(2, 1), REPERES)).toBe("sans-emplacement");
    expect(motif(g(2, 1), { pointDeBase: null, emplacement: LIEU, nordEvalue: false })).toBe("nord-non-evalue");
    expect(motif(g(2, 1), { pointDeBase: null, emplacement: LIEU, nordEvalue: true })).toBe("evalue");
    expect(motif(g(2, 1.01), { pointDeBase: null, emplacement: LIEU, nordEvalue: true })).toBe("hors-domaine");
    expect(motif(g(2, 70), { pointDeBase: null, emplacement: { ...LIEU, latitude: 70 }, nordEvalue: true })).toBe("hors-domaine");
    expect(controlerPosition([cadastral("B1", 1000, 2030, 0, 30), cadastral("B2", 1040, 2000, 40, 0, "Système B")], REPERES).bilan).toEqual({ etat: "non-evalue", motif: "un-seul-point" });
  });

  it("longitude et latitude : juste au centimètre dans tout le domaine annoncé", () => {
    const A = 6378137, E2 = 0.0066943799901413165, RAD = Math.PI / 180;
    const cartesien = (lon: number, lat: number) => { const n = A / Math.sqrt(1 - E2 * Math.sin(lat * RAD) ** 2); return [n * Math.cos(lat * RAD) * Math.cos(lon * RAD), n * Math.cos(lat * RAD) * Math.sin(lon * RAD), n * (1 - E2) * Math.sin(lat * RAD)] as const; };
    const plan = (e: Emplacement, lon: number, lat: number) => {
      const o = cartesien(e.longitude, e.latitude), p = cartesien(lon, lat), d = p.map((v, i) => v - o[i]!), l = e.longitude * RAD, f = e.latitude * RAD;
      return { x: -Math.sin(l) * d[0]! + Math.cos(l) * d[1]!, y: -Math.sin(f) * Math.cos(l) * d[0]! - Math.sin(f) * Math.sin(l) * d[1]! + Math.cos(f) * d[2]! };
    };
    let pire = 0;
    for (const latitude of [-LATITUDE_GEOGRAPHIQUE, -30, 0, 30, LATITUDE_GEOGRAPHIQUE]) for (let k = 0; k < 72; k += 1) {
      const e = { latitude, longitude: 2, nord: 0 }, dLat = ((RAYON_GEOGRAPHIQUE * 0.999) / 111_700) * Math.sin(k * 5 * RAD), dLon = ((RAYON_GEOGRAPHIQUE * 0.999) / 111_700 / Math.cos(latitude * RAD)) * Math.cos(k * 5 * RAD);
      const q = versDessin(e, 2 + dLon, latitude + dLat), r = plan(e, 2 + dLon, latitude + dLat);
      expect(Math.hypot(q.x, q.y)).toBeLessThanOrEqual(RAYON_GEOGRAPHIQUE);
      pire = Math.max(pire, Math.hypot(q.x - r.x, q.y - r.y));
    }
    expect(pire).toBeLessThan(0.01);
  });
});

describe("points de contrôle saisis", () => {
  it("lit la saisie et nomme le premier champ refusé ; un point sans source est refusé", () => {
    const lu = lirePointControle(SAISIE, "Système A", []);
    expect(lu).toEqual({ point: { nom: "B1", connue: { repere: "cadastral", systeme: "Système A", e: 1040.02, n: 1999.97 }, dessin: { x: 40, y: 0 }, source: "Plan" } });
    const refus = (s: Partial<Record<keyof typeof SAISIE, string>>, existants: readonly PointControlePosition[] = []) => { const r = lirePointControle({ ...SAISIE, ...s } as typeof SAISIE, "Système A", existants); return "erreur" in r ? r.erreur : null; };
    expect([refus({ nom: " " }), refus({ a: "" }), refus({ b: "x" }), refus({ x: "" }), refus({ y: "" }), refus({ source: "  " })]).toEqual(["nom", "a", "b", "x", "y", "source"]);
    expect([refus({ repere: "geographic", a: "181", b: "0" }), refus({ repere: "geographic", a: "1", b: "91" })]).toEqual(["a", "b"]);
    const existant = [(lu as { point: PointControlePosition }).point];
    expect([refus({}, existant), refus({ nom: "B2" }, existant), refus({ nom: "B2", a: "1" }, existant)]).toEqual(["nom-pris", "position-prise", null]);
    expect(refus({ nom: "Z" }, Array.from({ length: POINTS_CONTROLE_MAX }, (_, i) => cadastral(`P${i}`, i, 0, 0, 0)))).toBe("trop");
  });

  it("des points reçus ne sont jamais crus sur parole", () => {
    const p = cadastral("B1", 1, 2, 3, 4);
    expect(sontPointsControle([p])).toBe(true);
    for (const faux of [null, {}, [p, p], [{ ...p, source: "" }], [{ ...p, dessin: { x: Number.NaN, y: 0 } }], [{ ...p, connue: { repere: "local", x: 1, y: 2 } }], [{ ...p, connue: { ...p.connue, e: "1" } }]]) expect(sontPointsControle(faux)).toBe(false);
  });

  it("enregistrés avec la Planche ; jamais dans une session partagée ni dans une copie sans position", () => {
    const points = [cadastral("B1", 1000.01, 2030, 0, 30)];
    const avec = (m: Modele, r: object): Modele => modifierAnnotations(m, (a) => void (a.reglages = { ...REGLAGES_DEFAUT, ...r })).modele;
    const vide = modeleVide(), m = avec(vide, { pointDeBase: BASE, pointsControle: points });
    expect(lireModelePlanche(JSON.parse(JSON.stringify(m)))?.annotations?.reglages?.pointsControle).toEqual(points);
    expect(lireModelePlanche(JSON.parse(JSON.stringify(avec(vide, { pointsControle: [{ nom: "B1" }] }))))).toBeNull();
    const d = differencePlanche(vide, m)!;
    expect(appliquerDeltaPlanche(vide, d).annotations?.reglages?.pointsControle).toEqual(points);
    for (const annonce of [null, "point", "emplacement", "les-deux"] as const) {
      expect(JSON.stringify([modelePartage(m, annonce), deltaPartage(d, annonce)])).not.toContain("Plan inventé");
      // L'hôte garde ses points quand le dessin revient de la session.
      expect(rendreReserve(modelePartage(m, annonce), m, annonce).annotations?.reglages?.pointsControle).toEqual(points);
    }
    const copie = copieSansPosition(m, "Essai");
    expect(copie.ok).toBe(true);
    expect(JSON.stringify(copie)).not.toContain("pointsControle");
  });
});
