/**
 * F21, lot 1 : poser un appareil sur un mur (hauteur depuis le sol fini, distance à l'angle, face), le suivre quand son
 * mur est déplacé, scindé ou joint, et poser une trame de luminaires dans un local (bornée par le contour, refus sans
 * plafond). Modèle non trivial : murs en L raccordés, niveau avec sol fini, local en L. Aucune valeur fournie par le code.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  apercuTrame,
  appareilsSansSupport,
  cibleAppareilMur,
  distanceALAngle,
  distanceDepuisAngle,
  modifierAppareil,
  poserAppareilMur,
  poserTrame,
  positionAppareil,
  repereAppareilSuivant,
  retirerAppareil,
  type SaisieAppareilMur,
  type SaisieTrame,
  suivreAppareils,
  symboleAppareil,
} from "./appareils-electriques.js";
import { lireModelePlanche } from "./delta.js";
import { type Modele, ajouterFaceContour, deplacer, effacerEntites, modeleVide, rattacherOccurrencesNiveau } from "./geometrie-libre.js";
import { creerLocal } from "./locaux.js";
import { joindreMurs, scinderMur } from "./murs-scinder.js";
import { mursDuModele, poserMurs, suivreMursDeplaces } from "./murs.js";
import { ajouterNiveau, modifierSolFini } from "./niveaux.js";
import { baliseElectricite, bilanCircuits, creerCircuit } from "./reseaux-electriques.js";
import { v3 } from "./vecteur.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const JAUNE = "#e0a100";

/**
 * Séjour en L : murs d'axe (0,0) → (6,0) → (6,4) (épaisseur 0,20, axe centré, hauteur 2,50), niveau R à 0 avec sol fini
 * de 0,05 ; sol du local en L (6 × 4 moins le coin 2 × 2 en haut à gauche), plafond déclaré à 2,50.
 */
function sejour() {
  const n = ok(ajouterNiveau(modeleVide(), { nom: "R", altitude: 0, hauteur: 2.8 }));
  const r = ok(poserMurs(n.modele, [[v3(0, 0, 0), v3(6, 0, 0), v3(6, 4, 0)]], { epaisseur: 0.2, hauteur: 2.5, reference: "axe" }));
  const murs = r.ids.map((id) => r.modele.annotations!.murs![id]!);
  let m = rattacherOccurrencesNiveau(r.modele, murs.map((w) => w.occurrence), n.id).modele;
  m = ok(modifierSolFini(m, n.id, 0.05)).modele;
  const avant = m;
  m = ajouterFaceContour(m, [v3(0, 0, 0), v3(6, 0, 0), v3(6, 4, 0), v3(2, 4, 0), v3(2, 2, 0), v3(0, 2, 0)], v3(0, 0, 1)).modele;
  const face = Object.keys(m.racine.faces).find((f) => !avant.racine.faces[f])!;
  const l = ok(creerLocal(m, face, { numero: "1", nom: "Séjour", hauteur: 2.5 }));
  const c = ok(creerCircuit(l.modele, { nom: "C1 Prises séjour", tableau: "TD rez", cable: null }));
  return { m: c.modele, niveau: n.id, local: l.id, circuit: c.id, murs: mursDuModele(c.modele) };
}

describe("Poser un appareil sur un mur (F21, lot 1a)", () => {
  it("visée sur la face intérieure : mur, face, hauteur depuis le sol fini, distance à l'angle aux nus raccordés", () => {
    const s = sejour();
    // Le mur sud (axe y = 0) a sa face intérieure à y = 0,10 (côté gauche de l'axe).
    const p = cibleAppareilMur(s.m, v3(1.2, 0.1, 0.35))!;
    expect(p.mur).toBe(s.murs.find((w) => w.axe[0]!.y === 0 && w.axe[1]!.y === 0)?.id);
    expect(p.cote).toBe("gauche");
    expect(p.base).toEqual({ z: 0.05, depuis: "fini" });
    expect(p.hauteur).toBeCloseTo(0.3, 12);
    // Face intérieure : de x = 0 (bout libre du mur) à x = 5,90 (nu du mur est) ; vue de face, l'angle gauche est à 5,90.
    expect(p.angles.debut).toBeCloseTo(0, 9);
    expect(p.angles.fin).toBeCloseTo(5.9, 9);
    expect(distanceALAngle(p, "droite")).toBeCloseTo(1.2, 9);
    expect(distanceALAngle(p, "gauche")).toBeCloseTo(4.7, 9);
    expect(distanceDepuisAngle(p, "gauche", 4.7)).toBeCloseTo(p.distance, 9);
    expect(distanceDepuisAngle(p, "droite", 1.2)).toBeCloseTo(p.distance, 9);
  });

  it("pose : un pas, repère P1 puis P2, balise Électricité d'office, local lu, compté sur son circuit", () => {
    const s = sejour();
    const p = cibleAppareilMur(s.m, v3(1.2, 0.1, 0.35))!;
    const saisie: SaisieAppareilMur = { genre: "prise", element: null, circuit: s.circuit, repere: "", mur: p.mur, cote: p.cote, distance: p.distance, hauteur: 0.3 };
    const r1 = ok(poserAppareilMur(s.m, saisie, JAUNE));
    expect(r1.repere).toBe("P1");
    const a = r1.modele.annotations!.appareils![r1.id]!;
    expect(a).toMatchObject({ genre: "prise", support: p.mur, cote: "gauche", hauteur: 0.3, reference: "fini", local: s.local, balise: baliseElectricite(r1.modele) });
    expect(positionAppareil(r1.modele, a)!.centre.z).toBeCloseTo(0.35, 12);
    const r2 = ok(poserAppareilMur(r1.modele, { ...saisie, distance: p.distance + 1 }, JAUNE));
    expect(r2.repere).toBe("P2");
    expect(bilanCircuits(r2.modele)[0]!.appareils).toBe(2);
    expect(repereAppareilSuivant(r2.modele, "interrupteur")).toBe("S1");
    expect(poserAppareilMur(r2.modele, { ...saisie, repere: "p1" }, JAUNE)).toEqual({ ok: false, erreur: "repere-pris" });
    expect(lireModelePlanche(JSON.parse(JSON.stringify(r2.modele)))?.annotations?.appareils).toEqual(r2.modele.annotations!.appareils);
  });

  it("refus motivés : hors de la face (dans l'angle), plus haut que le mur, circuit absent, mur absent", () => {
    const s = sejour();
    const p = cibleAppareilMur(s.m, v3(1.2, 0.1, 0.35))!;
    const base: SaisieAppareilMur = { genre: "prise", element: { id: "prise-2pt", version: 1, nom: "Prise 2P+T", largeur: 0.08, hauteur: 0.08 }, circuit: null, repere: "", mur: p.mur, cote: "gauche", distance: p.distance, hauteur: 0.3 };
    expect(poserAppareilMur(s.m, { ...base, distance: p.angles.fin - 0.02 }, JAUNE)).toEqual({ ok: false, erreur: "hors-face" });
    expect(poserAppareilMur(s.m, { ...base, hauteur: 2.48 }, JAUNE)).toEqual({ ok: false, erreur: "hors-mur" });
    expect(poserAppareilMur(s.m, { ...base, circuit: "e99" }, JAUNE)).toEqual({ ok: false, erreur: "circuit" });
    expect(poserAppareilMur(s.m, { ...base, mur: "w99" }, JAUNE)).toEqual({ ok: false, erreur: "mur-absent" });
    expect(ok(poserAppareilMur(s.m, base, JAUNE)).repere).toBe("P1");
  });

  it("sans sol fini saisi : hauteur depuis le pied du mur, référence « brut »", () => {
    const s = sejour();
    const m = ok(modifierSolFini(s.m, s.niveau, null)).modele;
    const p = cibleAppareilMur(m, v3(1.2, 0.1, 0.3))!;
    expect(p.base.depuis).toBe("pied");
    const r = ok(poserAppareilMur(m, { genre: "prise", element: null, circuit: null, repere: "", mur: p.mur, cote: p.cote, distance: p.distance, hauteur: 0.3 }, JAUNE));
    expect(r.modele.annotations!.appareils![r.id]!.reference).toBe("brut");
  });

  it("repère et circuit modifiables, retrait en un pas ; symbole tracé sur la face, aux dimensions de l'élément", () => {
    const s = sejour();
    const p = cibleAppareilMur(s.m, v3(1.2, 0.1, 0.35))!;
    const r = ok(poserAppareilMur(s.m, { genre: "prise", element: { id: "p", version: 1, nom: "Prise", largeur: 0.08, hauteur: 0.06 }, circuit: null, repere: "", mur: p.mur, cote: p.cote, distance: p.distance, hauteur: 0.3 }, JAUNE));
    const m = ok(modifierAppareil(r.modele, r.id, { repere: "P10", circuit: s.circuit })).modele;
    expect(m.annotations!.appareils![r.id]).toMatchObject({ repere: "P10", circuit: s.circuit });
    const sym = symboleAppareil(m, m.annotations!.appareils![r.id]!, 0.2)!;
    const cadre = sym[0]!;
    expect(Math.max(...cadre.map((q) => q.x)) - Math.min(...cadre.map((q) => q.x))).toBeCloseTo(0.08, 9);
    expect(Math.max(...cadre.map((q) => q.z)) - Math.min(...cadre.map((q) => q.z))).toBeCloseTo(0.06, 9);
    expect(cadre.every((q) => Math.abs(q.y - 0.101) < 1e-9)).toBe(true);
    expect(ok(retirerAppareil(m, r.id)).modele.annotations?.appareils).toBeUndefined();
  });
});

describe("L'appareil suit son mur", () => {
  const avecPrise = () => {
    const s = sejour();
    const p = cibleAppareilMur(s.m, v3(4.5, 0.1, 0.35))!;
    const r = ok(poserAppareilMur(s.m, { genre: "prise", element: null, circuit: null, repere: "", mur: p.mur, cote: p.cote, distance: p.distance, hauteur: 0.3 }, JAUNE));
    return { ...s, m: r.modele, id: r.id, mur: p.mur };
  };

  it("mur déplacé : l'appareil le suit (même place sur le mur)", () => {
    const s = avecPrise();
    const w = s.m.annotations!.murs![s.mur]!;
    const bouge = suivreMursDeplaces(deplacer(s.m, [w.occurrence], v3(0, -1, 0)).modele);
    const apres = suivreAppareils(s.m, bouge);
    const a = apres.annotations!.appareils![s.id]!;
    expect(a.support).toBe(s.mur);
    expect(positionAppareil(apres, a)!.centre.y).toBeCloseTo(-0.9, 9);
  });

  it("mur scindé : l'appareil passe sur la seconde moitié, à la même place", () => {
    const s = avecPrise();
    const avant = positionAppareil(s.m, s.m.annotations!.appareils![s.id]!)!.centre;
    const r = ok(scinderMur(s.m, s.mur, 3));
    const apres = suivreAppareils(s.m, r.modele);
    const a = apres.annotations!.appareils![s.id]!;
    expect(a.support).toBe(r.murs[1]);
    expect(a.distance).toBeCloseTo(1.5, 9);
    expect(positionAppareil(apres, a)!.centre).toEqual(expect.objectContaining({ x: expect.closeTo(avant.x, 9), y: expect.closeTo(avant.y, 9) }));
  });

  it("mur droit scindé puis joint de nouveau : l'appareil revient sur le mur entier, à sa place", () => {
    const r0 = ok(poserMurs(modeleVide(), [[v3(0, 0, 0), v3(6, 0, 0)]], { epaisseur: 0.2, hauteur: 2.5, reference: "axe" }));
    const mur = r0.ids[0]!;
    const p = cibleAppareilMur(r0.modele, v3(4.5, -0.1, 1.1))!;
    expect(p.cote).toBe("droite");
    const pose = ok(poserAppareilMur(r0.modele, { genre: "interrupteur", element: null, circuit: null, repere: "", mur, cote: p.cote, distance: p.distance, hauteur: p.hauteur }, JAUNE));
    const sc = ok(scinderMur(pose.modele, mur, 3));
    const m1 = suivreAppareils(pose.modele, sc.modele);
    expect(m1.annotations!.appareils![pose.id]!.support).toBe(sc.murs[1]);
    const j = ok(joindreMurs(m1, sc.murs[0], sc.murs[1]));
    expect(j.genre).toBe("fusion");
    const m2 = suivreAppareils(m1, j.modele);
    const a = m2.annotations!.appareils![pose.id]!;
    expect(a).toMatchObject({ support: j.mur, cote: "droite" });
    expect(positionAppareil(m2, a)!.centre).toEqual(expect.objectContaining({ x: expect.closeTo(4.5, 9), y: expect.closeTo(-0.1, 9), z: expect.closeTo(1.1, 9) }));
    expect(appareilsSansSupport(m2)).toHaveLength(0);
  });

  it("mur effacé : l'appareil n'est ni déplacé ni perdu sans signal", () => {
    const s = avecPrise();
    const w = s.m.annotations!.murs![s.mur]!;
    const m = effacerEntites(s.m, [w.occurrence]).modele;
    const sans = { ...m, annotations: { ...m.annotations!, murs: Object.fromEntries(Object.entries(m.annotations!.murs!).filter(([k]) => k !== s.mur)) } } as Modele;
    const apres = suivreAppareils(s.m, sans);
    expect(apres.annotations!.appareils![s.id]).toMatchObject({ support: s.mur, distance: null });
    expect(appareilsSansSupport(apres).map((a) => a.id)).toEqual([s.id]);
  });

  it("occurrence du mur effacée, annotation restée : l'appareil est signalé sans support, rien n'est dessiné", () => {
    const s = avecPrise();
    const w = s.m.annotations!.murs![s.mur]!;
    const m = effacerEntites(s.m, [w.occurrence]).modele;
    const a = m.annotations!.appareils![s.id]!;
    expect(positionAppareil(m, a)).toBeNull();
    expect(symboleAppareil(m, a, 0.1)).toBeNull();
    expect(appareilsSansSupport(m).map((x) => x.id)).toEqual([s.id]);
  });

  it("mur raccourci au-delà de l'appareil : place perdue et signalée, jamais relue depuis la nouvelle origine", () => {
    const r0 = ok(poserMurs(modeleVide(), [[v3(0, 0, 0), v3(6, 0, 0)]], { epaisseur: 0.2, hauteur: 2.5, reference: "axe" }));
    const mur = r0.ids[0]!;
    const p = cibleAppareilMur(r0.modele, v3(1, -0.1, 0.3))!;
    const pose = ok(poserAppareilMur(r0.modele, { genre: "prise", element: null, circuit: null, repere: "", mur, cote: p.cote, distance: p.distance, hauteur: p.hauteur }, JAUNE));
    const w = pose.modele.annotations!.murs![mur]!;
    const court = { ...pose.modele, annotations: { ...pose.modele.annotations!, murs: { ...pose.modele.annotations!.murs!, [mur]: { ...w, axe: [v3(2, 0, 0), v3(6, 0, 0)] } } } } as Modele;
    const apres = suivreAppareils(pose.modele, court);
    const a = apres.annotations!.appareils![pose.id]!;
    expect(a).toMatchObject({ support: mur, distance: null });
    expect(positionAppareil(apres, a)).toBeNull();
    expect(appareilsSansSupport(apres).map((x) => x.id)).toEqual([pose.id]);
  });
});

describe("Trame de luminaires (F21, lot 1b)", () => {
  const trame = (s: ReturnType<typeof sejour>, x: Partial<SaisieTrame> = {}): SaisieTrame => ({ local: s.local, genre: "luminaire", element: null, circuit: s.circuit, repartition: { genre: "nombre", nx: 3, ny: 2 }, calage: { genre: "centree" }, retombee: 0, ...x });

  it("3 × 2 centrée dans un local en L : le point hors du contour est retiré et compté ; hauteur sous plafond depuis le sol fini", () => {
    const s = sejour();
    const ap = apercuTrame(s.m, trame(s));
    if (typeof ap === "string") throw new Error(ap);
    // Grille x = 1, 3, 5 ; y = 1, 3 : (1, 3) tombe dans le coin retiré du L.
    expect(ap.points.map((p) => [p.x, p.y])).toEqual([[1, 1], [3, 1], [5, 1], [3, 3], [5, 3]]);
    expect(ap.retires).toBe(1);
    expect(ap.plafond).toEqual({ z: 2.5, origine: "declaree" });
    expect(ap.base).toEqual({ z: 0.05, reference: "fini" });
    expect(ap.hauteur).toBeCloseTo(2.45, 12);
    expect(ap.entraxes).toEqual({ x: 2, y: 2 });
  });

  it("entraxe et calage depuis un bord avec recul ; retombée saisie", () => {
    const s = sejour();
    const ap = apercuTrame(s.m, trame(s, { repartition: { genre: "entraxe", entraxe: 1.7 }, calage: { genre: "bord", recul: 0.85 }, retombee: 0.1 }));
    if (typeof ap === "string") throw new Error(ap);
    expect(ap.entraxes.x).toBeCloseTo(1.7, 9);
    expect(ap.points[0]).toEqual(expect.objectContaining({ x: expect.closeTo(0.85, 9), y: expect.closeTo(0.85, 9), z: expect.closeTo(2.4, 9) }));
    const c = apercuTrame(s.m, trame(s, { repartition: { genre: "entraxe", entraxe: 1.7 } }));
    if (typeof c === "string") throw new Error(c);
    // Centrée : 3 en x (6 m), 2 en y (4 m), répartis autour du centre de la boîte.
    expect(c.points.length + c.retires).toBe(6);
  });

  it("pose : un pas pour toute la trame, repères L1 à L5, au plafond", () => {
    const s = sejour();
    const r = ok(poserTrame(s.m, trame(s), JAUNE));
    expect(r.reperes).toEqual(["L1", "L2", "L3", "L4", "L5"]);
    expect(r.retires).toBe(1);
    const a = r.modele.annotations!.appareils![r.ids[0]!]!;
    expect(a).toMatchObject({ genre: "luminaire", support: null, local: s.local, reference: "fini", circuit: s.circuit });
    expect(positionAppareil(r.modele, a)!.centre.z).toBeCloseTo(2.5, 12);
    expect(bilanCircuits(r.modele)[0]!.appareils).toBe(5);
    expect(symboleAppareil(r.modele, a, 0.3)).toHaveLength(3);
  });

  it("refus motivés : sans plafond ni hauteur d'étage, retombée qui traverse le sol, trame vide ou trop grande", () => {
    const s = sejour();
    // Local sans hauteur déclarée, rien au-dessus, niveau à hauteur d'étage : hauteur d'étage retenue.
    const { hauteur: _h, ...local } = s.m.annotations!.locaux![s.local]!;
    const sansH = { ...s.m, annotations: { ...s.m.annotations!, locaux: { [s.local]: local } } } as Modele;
    const etage = apercuTrame(sansH, trame(s));
    expect(typeof etage !== "string" && etage.plafond).toEqual({ z: 2.8, origine: "etage" });
    const sansNiveau = { ...sansH, annotations: { ...sansH.annotations!, niveaux: {} } } as Modele;
    expect(apercuTrame(sansNiveau, trame(s))).toBe("sans-plafond");
    expect(apercuTrame(s.m, trame(s, { retombee: 3 }))).toBe("retombee");
    expect(apercuTrame(s.m, trame(s, { repartition: { genre: "nombre", nx: 0, ny: 2 } }))).toBe("trame");
    expect(apercuTrame(s.m, trame(s, { repartition: { genre: "entraxe", entraxe: 0.01 } }))).toBe("trop");
    expect(apercuTrame(s.m, trame(s, { local: "l99" }))).toBe("local");
  });
});

it("appareils-electriques.ts ne porte ni hauteur de pose, ni entraxe, ni norme", () => {
  const src = readFileSync(new URL("./appareils-electriques.ts", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
  expect(src).not.toMatch(/NF ?C|15-100|IEC|SIA|0[.,]3\b|1[.,]1\b|1[.,]3\b/);
});
