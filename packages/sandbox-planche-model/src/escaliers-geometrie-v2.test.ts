import { describe, expect, it } from "vitest";
import { lireChemin, longueurEnLong, longueurEnPlan } from "./chemins.js";
import { dallesDuModele, poserDalle } from "./dalles.js";
import { construireGeometrieEscalierV2 } from "./escaliers-geometrie-v2.js";
import { concevoirEscalierV2, type ParametresTypologieEscalierV2 } from "./escaliers-typologies-v2.js";
import { calculGardeCorps, facesGardeCorps, poserGardeCorps } from "./garde-corps.js";
import { appliquer, contexte, creerGroupeDepuisFaces, estSolide, modeleVide, volume, type Id, type Modele } from "./geometrie-libre.js";
import { ajouterNiveau, modifierSolFini } from "./niveaux.js";
import { v3 } from "./vecteur.js";

function ok<T extends { readonly ok: boolean }>(r: T): Extract<T, { ok: true }> {
  if (!r.ok) throw Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
}

const base = { hauteurM: 3.2, contremarches: 16, gironM: 0.30, largeurM: 1, epaisseurM: 0.1,
  materiau: "bois", contexte: "interieur", gardeCorps: { cote: "deux", hauteurM: 1 } } as const;
const courbe = { ...base, type: "courbe", rayonInterieurM: 1.5, sens: "gauche" } as const;
const helicoidal = { ...base, type: "helicoidal", hauteurM: 4.8, contremarches: 24, gironM: 0.32,
  rayonInterieurM: 0.35, sens: "droite", degagementEntreToursM: 2 } as const;
const divergent = { ...base, type: "divergent", contremarchesAvantPalier: 8, profondeurPalierM: 1.25 } as const;

function niveaux(h: number, fini = true) {
  const d = ok(ajouterNiveau(modeleVide(), { nom: "Départ", altitude: 1.2, hauteur: h }));
  const a = ok(ajouterNiveau(d.modele, { nom: "Arrivée", altitude: 1.2 + h, hauteur: 3 }));
  const m = fini
    ? ok(modifierSolFini(ok(modifierSolFini(a.modele, d.id, 0.08)).modele, a.id, 0.08)).modele
    : a.modele;
  return { m, pose: { depart: d.id, arrivee: a.id, xM: 10, yM: -4, angleRad: Math.PI / 2 } };
}

const sommets = (m: Modele, occ: Id) => Object.values(contexte(m, occ).sommets).map(s => s.position);

describe("convertisseur natif d'étude Escaliers V2", () => {
  it.each([courbe, helicoidal, divergent])("implante les prismes étanches et pivote le groupe une seule fois : $type", (p) => {
    const { m, pose } = niveaux(p.hauteurM);
    const ref = ok(concevoirEscalierV2(p)).conception;
    const r = ok(construireGeometrieEscalierV2(m, p, pose));
    const occ = r.modele.racine.occurrences[r.occurrence]!;
    expect(occ.niveau).toBe(pose.depart);
    expect(Object.keys(r.modele.racine.occurrences)).toEqual([r.occurrence]);
    expect(r.departMondeM).toEqual(v3(10, -4, 1.28));
    expect(r.arriveesMondeM).toHaveLength(ref.arriveesM.length);
    for (const [i, q] of r.arriveesMondeM.entries()) {
      expect(q.x).toBeCloseTo(10 - ref.arriveesM[i]!.y);
      expect(q.y).toBeCloseTo(-4 + ref.arriveesM[i]!.x);
      expect(q.z).toBeCloseTo(1.28 + p.hauteurM);
    }
    expect(appliquer(occ.transformation, v3(1, 0, 0)).y).toBeCloseTo(-3);
    expect(appliquer(occ.transformation, v3(1, 0, 0)).x).toBeCloseTo(10);
    expect(r.surfaces).toHaveLength(ref.surfaces.length);
    expect(r.axes).toHaveLength(ref.axesGardeCorps.length);
    expect(estSolide(r.modele, r.occurrence)).toBe(false);
    for (const [i, s] of r.surfaces.entries()) {
      const surface = ref.surfaces[i]!;
      expect(estSolide(r.modele, s.occurrence)).toBe(true);
      expect(volume(r.modele, s.occurrence)).toBeGreaterThan(0);
      const vertices = sommets(r.modele, s.occurrence);
      expect(Math.max(...vertices.map(q => q.z))).toBeCloseTo(surface.dessusM);
      expect(Math.min(...vertices.map(q => q.z))).toBeCloseTo(surface.dessousM);
    }
    const premier = sommets(r.modele, r.surfaces[0]!.occurrence).map(q => appliquer(occ.transformation, q));
    expect(Math.min(...premier.map(q => q.z))).toBeCloseTo(1.28 + ref.surfaces[0]!.dessousM);
    expect(Object.keys(m.racine.occurrences)).toEqual([]);
  });

  it("dessine les deux portées du palier et garde les axes comme des chaînes d'arêtes séparées", () => {
    const { m, pose } = niveaux(divergent.hauteurM);
    const r = ok(construireGeometrieEscalierV2(m, divergent, pose));
    const pente = (p: ParametresTypologieEscalierV2) => ok(concevoirEscalierV2(p)).conception;
    const geo = pente(divergent);
    const palier = sommets(r.modele, r.surfaces.find(s => s.role === "palier")!.occurrence);
    const inf = Math.min(...palier.map(p => p.x)), sup = Math.max(...palier.map(p => p.x));
    for (const volee of ["gauche", "droite"] as const) {
      const p = sommets(r.modele, r.surfaces.find(s => s.volee === volee)!.occurrence);
      const bord = p.filter(q => Math.abs(q.y - (volee === "gauche" ? 0.5 : -0.5)) < 1e-8);
      expect(bord).toHaveLength(4);
      expect(bord.every(q => q.x >= inf && q.x <= sup)).toBe(true);
      // Jonction du parcours en plan; pas de contact artificiel ni de soudure de deux solides.
      expect(Math.min(...bord.map(q => q.z))).toBeGreaterThan(Math.max(...palier.map(q => q.z)));
    }
    for (const [i, axe] of r.axes.entries()) {
      const ctx = contexte(r.modele, axe.occurrence);
      expect(Object.keys(ctx.faces)).toHaveLength(0);
      const aretes = Object.values(ctx.aretes);
      expect(aretes).toHaveLength(geo.axesGardeCorps[i]!.pointsM.length - 1);
      const degres = new Map<Id, number>();
      for (const e of aretes) for (const id of [e.a, e.b]) degres.set(id, (degres.get(id) ?? 0) + 1);
      expect([...degres.values()].filter(n => n === 1)).toHaveLength(2);
      expect([...degres.values()].every(n => n <= 2)).toBe(true);
    }
  });

  it.each([courbe, helicoidal, divergent])("audit F07 : le calcul géométrique accepte les axes 3D de $type, pas la source de pose", (p) => {
    const calc = ok(concevoirEscalierV2(p)).conception;
    const param = { hauteur: p.gardeCorps.hauteurM, pas: 1, barreau: 0.02, vide: 0.1, mainCourante: 0.04 };
    const axesPente = calc.axesGardeCorps.filter(a => a.volee !== "palier");
    for (const axe of axesPente) {
      const points = axe.pointsM.map(q => ({ ...q, z: q.z - param.hauteur }));
      const longueurPlan = longueurEnPlan(points), longueur = longueurEnLong(points);
      expect(longueur).toBeGreaterThan(longueurPlan);
      const source = { genre: "trace", points } as const;
      const m = modeleVide();
      expect(lireChemin(m, source)).toBeNull();
      expect(poserGardeCorps(m, source, param)).toEqual({ ok: false, erreur: "chemin" });
      const chemin = { points, profil: "pente", longueur, longueurPlan } as const;
      const calcGC = calculGardeCorps(chemin, param);
      expect(calcGC.poteaux[0]?.pied).toEqual(points[0]);
      expect(calcGC.poteaux.at(-1)?.pied).toEqual(points.at(-1));
      const faces = facesGardeCorps(chemin, param);
      const natif = creerGroupeDepuisFaces(m, faces, { nom: "Vérification de la géométrie native F07" });
      expect(Object.keys(contexte(natif.modele, natif.occurrence).faces).length).toBeGreaterThan(points.length);
      expect(sommets(natif.modele, natif.occurrence).every(q => [q.x, q.y, q.z].every(Number.isFinite))).toBe(true);
    }
  });

  it("ne modifie aucune dalle ou annotation et refuse une implantation incohérente sans effet", () => {
    const { m, pose } = niveaux(courbe.hauteurM);
    const t = ok(poserDalle(m, [v3(-10, -10, 0), v3(20, -10, 0), v3(20, 20, 0), v3(-10, 20, 0)], [],
      { epaisseur: 0.3, usage: "plancher", decalage: 0 }, m.annotations!.niveaux![pose.arrivee]!));
    const avant = JSON.stringify(t.modele);
    const r = ok(construireGeometrieEscalierV2(t.modele, courbe, pose));
    expect(r.modele.annotations).toEqual(t.modele.annotations);
    expect(dallesDuModele(r.modele)).toEqual(dallesDuModele(t.modele));
    expect(construireGeometrieEscalierV2(t.modele, { ...courbe, hauteurM: 3.3 }, pose)).toEqual({ ok: false, erreur: "niveaux" });
    expect(construireGeometrieEscalierV2(t.modele, { ...courbe, hauteurM: NaN }, pose)).toEqual({ ok: false, erreur: "niveaux" });
    expect(construireGeometrieEscalierV2(t.modele, courbe, { ...pose, angleRad: Infinity })).toEqual({ ok: false, erreur: "implantation" });
    expect(construireGeometrieEscalierV2(t.modele, { ...courbe, largeurM: 0 }, pose)).toEqual({ ok: false, erreur: "conception", erreurConception: "dimensions" });
    const sansFini = niveaux(courbe.hauteurM, false);
    expect(construireGeometrieEscalierV2(sansFini.m, courbe, sansFini.pose)).toEqual({ ok: false, erreur: "non-evaluee" });
    expect(JSON.stringify(t.modele)).toBe(avant);
  });
});
