/**
 * Famille F07, lot 3 (point 94) : rampe par tronçons, pente saisie, paliers ; rive de rampe pour le garde-corps ; outil.
 */
import { describe, expect, it } from "vitest";
import { estSourceChemin, lireChemin, riveRampeVisee } from "./chemins.js";
import { appliquerDeltaPlanche, differencePlanche } from "./delta.js";
import { poserGardeCorps } from "./garde-corps.js";
import { boiteOccurrence, deplacer, modeleVide, type Modele } from "./geometrie-libre.js";
import { ajouterNiveau, modifierSolFini } from "./niveaux.js";
import { machineRampe, traceRampe } from "./outils/rampe.js";
import type { ContexteOutil } from "./outils/machine.js";
import {
  lireRampe,
  calculRampe,
  controleRampe,
  denivele,
  directionApresPalier,
  estRampe,
  modifierRampe,
  poserRampe,
  rampeDeOccurrence,
  rampeIntacte,
  rampesDuModele,
  rangerPoint,
  repereRampe,
  riveRampe,
  type ParametresRampe,
} from "./rampes.js";
import { v3 } from "./vecteur.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};

/** Rez (sol fini ±0,00) et Entrée (sol fini +0,60), comme la maquette. */
function site(): { m: Modele; rez: string; entree: string } {
  const a = ok(ajouterNiveau(modeleVide(), { nom: "Rez", altitude: 0, hauteur: 2.8 }));
  const b = ok(ajouterNiveau(a.modele, { nom: "Entrée", altitude: 0.6, hauteur: 2.8 }));
  let m = ok(modifierSolFini(b.modele, a.id, 0)).modele;
  m = ok(modifierSolFini(m, b.id, 0)).modele;
  return { m, rez: a.id, entree: b.id };
}
const valeurs = (rez: string, entree: string): ParametresRampe => ({ depart: rez, arrivee: entree, largeur: 1.2, pente: 0.05, palier: 1.4, epaisseur: 0.2 });
/** Rampe en L de la maquette : T1 6,00 vers +x, palier 1,40, T2 vers +y. */
const L = [v3(0, 0.6, 0), v3(6, 0.6, 0), v3(6.8, 5, 0)];

describe("rampe : calcul (lot 3)", () => {
  it("rampe en L de la maquette : T1 6,00 à 5 %, P1 1,40, T2 6,00 jusqu'au niveau, total 13,40", () => {
    const { m, rez, entree } = site();
    const d = ok(denivele(m, rez, entree));
    expect(d.z0).toBe(0);
    expect(d.hauteur).toBeCloseTo(0.6, 9);
    const pts = [L[0]!, L[1]!, rangerPoint(L.slice(0, 2), valeurs(rez, entree), L[2]!)!];
    expect(pts[2]!.x).toBeCloseTo(6.8, 9);
    const k = ok(calculRampe(pts, valeurs(rez, entree), d.z0, d.hauteur)).calcul;
    expect(k.morceaux.map((x) => `${x.genre[0]}${x.rang}`)).toEqual(["t1", "p1", "t2"]);
    const [t1, p1, t2] = k.morceaux;
    expect(t1!.longueur).toBeCloseTo(6, 9);
    expect(t1!.fin.z).toBeCloseTo(0.3, 9);
    expect(p1!.longueur).toBeCloseTo(1.4, 9);
    expect(p1!.debut.z).toBeCloseTo(0.3, 9);
    expect(p1!.fin.z).toBeCloseTo(0.3, 9);
    // T2 part du bord du palier (y = 0,6 + 0,6) sur l'axe x = 6 + 1,40 − 0,60.
    expect(t2!.debut.x).toBeCloseTo(6.8, 9);
    expect(t2!.debut.y).toBeCloseTo(1.2, 9);
    expect(t2!.longueur).toBeCloseTo(6, 9);
    expect(t2!.fin.y).toBeCloseTo(7.2, 9);
    expect(t2!.fin.z).toBeCloseTo(0.6, 9);
    expect(k.longueurPlan).toBeCloseTo(13.4, 9);
    expect(k.reste).toBe(0);
  });

  it("tracé : chaque tronçon garde sa longueur, le reste à monter est donné ; le tronçon qui dépasse est raccourci", () => {
    const { m, rez, entree } = site();
    const p = valeurs(rez, entree);
    const k = traceRampe(m, L.slice(0, 2), p, v3(6.8, 5.6, 0))!;
    expect(k.morceaux).toHaveLength(3);
    expect(k.morceaux[2]!.longueur).toBeCloseTo(4.4, 9);
    expect(k.reste).toBeCloseTo(0.08, 9);
    const loin = traceRampe(m, L.slice(0, 2), p, v3(6.8, 20, 0))!;
    expect(loin.morceaux[2]!.longueur).toBeCloseTo(6, 9);
    expect(loin.reste).toBe(0);
  });

  it("tout droit : le palier s'aligne, le tronçon suivant part au bout du palier", () => {
    const { m, rez, entree } = site();
    const p = valeurs(rez, entree);
    const c = rangerPoint([v3(0, 0, 0), v3(4, 0, 0)], p, v3(9, 0.3, 0))!;
    expect(c.y).toBeCloseTo(0, 9);
    const k = ok(calculRampe([v3(0, 0, 0), v3(4, 0, 0), c], p, 0, 0.6)).calcul;
    expect(k.morceaux[2]!.debut.x).toBeCloseTo(5.4, 9);
    expect(k.morceaux[2]!.longueur).toBeCloseTo(8, 9);
    void m;
  });

  it("virage à droite ; directions permises seulement : tout droit, gauche, droite", () => {
    const u = { x: 1, y: 0 };
    expect(directionApresPalier({ x: 0, y: 0 }, u, 1.4, 1.2, { x: 0.8, y: -5 }).y).toBe(-1);
    expect(directionApresPalier({ x: 0, y: 0 }, u, 1.4, 1.2, { x: 5, y: 1 })).toEqual(u);
    // Un point hors des axes permis est refusé par le calcul (rien n'est redressé).
    expect(calculRampe([v3(0, 0, 0), v3(6, 0, 0), v3(7, 4, 0)], { largeur: 1.2, pente: 0.05, palier: 1.4, epaisseur: 0.2 }, 0, 0.6)).toEqual({ ok: false, erreur: "angle" });
  });

  it("erreurs : niveaux non évalués, arrivée plus basse, trop haut avant le dernier tronçon, palier court dans un virage", () => {
    const { m, rez, entree } = site();
    const a = ok(ajouterNiveau(m, { nom: "Sans sol fini", altitude: 3, hauteur: 2.8 }));
    expect(poserRampe(a.modele, L, { ...valeurs(rez, entree), arrivee: a.id })).toEqual({ ok: false, erreur: "non-evaluee" });
    expect(poserRampe(m, L, { ...valeurs(entree, rez) })).toEqual({ ok: false, erreur: "niveaux" });
    expect(poserRampe(m, [v3(0, 0, 0), v3(20, 0, 0), v3(30, 0, 0)], valeurs(rez, entree))).toEqual({ ok: false, erreur: "trop-haut" });
    expect(poserRampe(m, L, { ...valeurs(rez, entree), palier: 1 })).toEqual({ ok: false, erreur: "palier" });
    expect(poserRampe(m, L, { ...valeurs(rez, entree), pente: 0 })).toEqual({ ok: false, erreur: "pente" });
    expect(poserRampe(m, [v3(0, 0, 0)], valeurs(rez, entree))).toEqual({ ok: false, erreur: "chemin" });
  });

  it("contrôle : non évalué (aucune table sourcée), jamais une pente maximale en dur", () => {
    expect(controleRampe()).toEqual({ statut: "non-evalue", motif: "aucune-table" });
  });
});

describe("rampe : objet (lot 3)", () => {
  it("pose en un groupe rattaché au départ, repère R1 ; régénération sous le même id, attributs repris", () => {
    const { m, rez, entree } = site();
    const pts = [L[0]!, L[1]!, rangerPoint(L.slice(0, 2), valeurs(rez, entree), L[2]!)!];
    const r = ok(poserRampe(m, pts, valeurs(rez, entree)));
    const rp = r.modele.annotations!.rampes![r.id]!;
    expect(r.id.startsWith("r")).toBe(true);
    expect(r.modele.racine.occurrences[rp.occurrence]!.niveau).toBe(rez);
    expect(repereRampe(r.modele, r.id)).toBe("R1");
    expect(rampesDuModele(r.modele)).toHaveLength(1);
    expect(rampeDeOccurrence(r.modele, rp.occurrence)!.id).toBe(r.id);
    expect(rampeIntacte(r.modele, rp)).toBe(true);
    const b = boiteOccurrence(r.modele, rp.occurrence)!;
    expect(b.min.z).toBeCloseTo(-0.2, 6);
    expect(b.max.z).toBeCloseTo(0.6, 6);
    expect(b.max.y).toBeCloseTo(7.2, 6);
    // Pente 6 % : T1 garde 6,00 (monte 0,36), T2 se raccourcit à 4,00.
    const m2 = ok(modifierRampe(r.modele, r.id, { pente: 0.06 }));
    expect(m2.id).toBe(r.id);
    const r2 = m2.modele.annotations!.rampes![r.id]!;
    expect(r2.pente).toBe(0.06);
    expect(r2.points[2]!.y).toBeCloseTo(5.2, 9);
    expect(boiteOccurrence(m2.modele, r2.occurrence)!.max.y).toBeCloseTo(5.2, 6);
    // Groupe déplacé à la main : plus régénéré.
    const bouge = deplacer(m2.modele, [r2.occurrence], v3(1, 0, 0)).modele;
    expect(modifierRampe(bouge, r.id, { pente: 0.05 })).toEqual({ ok: false, erreur: "construction" });
  });

  it("delta et document : la table des rampes passe et se vérifie", () => {
    const { m, rez, entree } = site();
    const r = ok(poserRampe(m, L.slice(0, 2), valeurs(rez, entree)));
    const d = differencePlanche(m, r.modele);
    const apres = appliquerDeltaPlanche(m, d!)!;
    expect(apres.annotations?.rampes?.[r.id]).toEqual(r.modele.annotations!.rampes![r.id]);
    const rp = r.modele.annotations!.rampes![r.id]!;
    expect(estRampe(r.id, rp)).toBe(true);
    expect(estRampe(r.id, { ...rp, pente: -1 })).toBe(false);
    expect(estRampe(r.id, { ...rp, points: [v3(0, 0, 0)] })).toBe(false);
  });
});

describe("rive de rampe et garde-corps (lot 3, intégration au lot 1)", () => {
  it("rive intérieure : bord de T1, contour du palier jusqu'au départ de T2, bord de T2 ; rive extérieure : tout le palier", () => {
    const { rez, entree } = site();
    const pts = [L[0]!, L[1]!, rangerPoint(L.slice(0, 2), valeurs(rez, entree), L[2]!)!];
    const k = ok(calculRampe(pts, valeurs(rez, entree), 0, 0.6)).calcul;
    const g = riveRampe(k, 1.2, "gauche");
    expect(g.map((q) => [+q.x.toFixed(3), +q.y.toFixed(3), +q.z.toFixed(3)])).toEqual([
      [0, 1.2, 0],
      [6, 1.2, 0.3],
      [6.2, 1.2, 0.3],
      [6.2, 7.2, 0.6],
    ]);
    const dr = riveRampe(k, 1.2, "droite");
    expect(dr.map((q) => [+q.x.toFixed(3), +q.y.toFixed(3), +q.z.toFixed(3)])).toEqual([
      [0, 0, 0],
      [6, 0, 0.3],
      [7.4, 0, 0.3],
      [7.4, 1.2, 0.3],
      [7.4, 7.2, 0.6],
    ]);
  });

  it("garde-corps sur la rive d'une rampe : rattaché au départ, profil en pente, suit la rampe régénérée", () => {
    const { m, rez, entree } = site();
    const pts = [L[0]!, L[1]!, rangerPoint(L.slice(0, 2), valeurs(rez, entree), L[2]!)!];
    const r = ok(poserRampe(m, pts, valeurs(rez, entree)));
    const v = riveRampeVisee(r.modele, v3(3, 0.02, 0.15), 0.15)!;
    expect(v).toEqual({ rampe: r.id, cote: "droite" });
    expect(estSourceChemin({ genre: "rampe", ...v })).toBe(true);
    const c = lireChemin(r.modele, { genre: "rampe", ...v })!;
    expect(c.profil).toBe("pente");
    expect(c.longueurPlan).toBeCloseTo(6 + 1.4 + 1.2 + 6, 9);
    const gc = ok(poserGardeCorps(r.modele, { genre: "rampe", ...v }, { hauteur: 1, pas: 1.5, barreau: 0.02, vide: 0.11, mainCourante: 0.04 }));
    const occ = gc.modele.annotations!.gardeCorps![gc.id]!.occurrence;
    expect(gc.modele.racine.occurrences[occ]!.niveau).toBe(rez);
    expect(boiteOccurrence(gc.modele, occ)!.max.z).toBeCloseTo(1.6, 6);
  });
});

describe("outil Rampe (lot 3)", () => {
  const ctx = (m: Modele, p: ParametresRampe, extra: Partial<ContexteOutil> = {}) =>
    ({ modele: m, selection: [], separateurDecimal: ",", parametresRampe: { valeurs: p }, ...extra }) as unknown as ContexteOutil;
  const rayon = (x: number, y: number) => ({ origine: v3(x, y, 50), direction: v3(0, 0, -1) });
  const clic = (x: number, y: number) => ({ genre: "clic" as const, rayon: rayon(x, y), tolerance: 0.001, double: false, modificateurs: { maj: false, ctrl: false, alt: false } });

  it("clics : départ, fin de T1, puis T2 qui atteint l'arrivée : la rampe se pose d'elle-même en un pas", () => {
    const { m, rez, entree } = site();
    const c = ctx(m, valeurs(rez, entree));
    let e = machineRampe.initial();
    e = machineRampe.traiter(e, clic(0, 0.6) as never, c).etat;
    e = machineRampe.traiter(e, clic(6, 0.6) as never, c).etat;
    expect(e.points).toHaveLength(2);
    const v = machineRampe.vue(machineRampe.traiter(e, { genre: "survol", rayon: rayon(6.8, 5.6), tolerance: 0.001, modificateurs: { maj: false, ctrl: false, alt: false } } as never, c).etat, c);
    expect(v.rampe!.calcul.reste).toBeCloseTo(0.08, 6);
    const t = machineRampe.traiter(e, clic(6.8, 9) as never, c);
    expect(t.operation).toBe("Rampe");
    expect(t.etat.points).toHaveLength(0);
    expect(rampesDuModele(t.modele!)).toHaveLength(1);
  });

  it("Retour arrière retire le dernier tronçon ; une pente tapée change la pente en cours ; Entrée pose", () => {
    const { m, rez, entree } = site();
    const c = ctx(m, valeurs(rez, entree));
    let e = machineRampe.initial();
    e = machineRampe.traiter(e, clic(0, 0) as never, c).etat;
    e = machineRampe.traiter(e, clic(3, 0) as never, c).etat;
    e = machineRampe.traiter(e, { genre: "touche", touche: "Suppr", etat: "enfoncee" } as never, c).etat;
    expect(e.points).toHaveLength(1);
    e = machineRampe.traiter(e, clic(3, 0) as never, c).etat;
    e = machineRampe.traiter(e, { genre: "saisie", texte: "4 %" } as never, c).etat;
    expect(e.pente).toBeCloseTo(0.04, 9);
    const t = machineRampe.traiter(e, { genre: "touche", touche: "Entree", etat: "enfoncee" } as never, c);
    const r = rampesDuModele(t.modele!)[0]!;
    expect(r.pente).toBeCloseTo(0.04, 9);
    expect(r.points[1]!.x).toBeCloseTo(15, 9);
  });

  it("garde-corps choisi dans la barre : posé avec la rampe dans le même pas ; sans valeurs, la pose est refusée", () => {
    const { m, rez, entree } = site();
    const GC = { hauteur: 1, pas: 1.5, barreau: 0.02, vide: 0.11, mainCourante: 0.04 };
    const sans = ctx(m, valeurs(rez, entree), { parametresRampe: { valeurs: valeurs(rez, entree), gardeCorps: { cotes: ["gauche"], valeurs: null } } } as never);
    let e = machineRampe.initial();
    e = machineRampe.traiter(e, clic(0, 0) as never, sans).etat;
    const refus = machineRampe.traiter(e, clic(20, 0) as never, sans);
    expect(refus.modele).toBeUndefined();
    expect(refus.etat.erreur).toMatch(/Garde-corps choisi/);
    const avec = ctx(m, valeurs(rez, entree), { parametresRampe: { valeurs: valeurs(rez, entree), gardeCorps: { cotes: ["gauche", "droite"], valeurs: GC } } } as never);
    const t = machineRampe.traiter(e, clic(20, 0) as never, avec);
    expect(t.operation).toBe("Rampe");
    expect(Object.values(t.modele!.annotations!.gardeCorps!).map((g) => g.chemin)).toEqual([
      { genre: "rampe", rampe: rampesDuModele(t.modele!)[0]!.id, cote: "gauche" },
      { genre: "rampe", rampe: rampesDuModele(t.modele!)[0]!.id, cote: "droite" },
    ]);
  });
});

describe("rampe : revue de #676", () => {
  it("troisième tronçon après un virage : la direction est celle du tronçon, pas des deux derniers points", () => {
    const { m, rez, entree } = site();
    const p = valeurs(rez, entree);
    const pts = [v3(0, 0.6, 0), v3(6, 0.6, 0), v3(6.8, 3.2, 0)];
    const c = rangerPoint(pts, p, v3(6.8, 9, 0))!;
    expect(c.x).toBeCloseTo(6.8, 9);
    expect(c.y).toBeCloseTo(9, 9);
    const r = ok(poserRampe(m, [...pts, c], { ...p, pente: 0.03 }));
    expect(lireRampeTest(r.modele, r.id)!.morceaux.map((x) => `${x.genre[0]}${x.rang}`)).toEqual(["t1", "p1", "t2", "p2", "t3"]);
  });

  it("largeur ou palier changés : la rampe en L se régénère, tronçons de même direction et de même longueur", () => {
    const { m, rez, entree } = site();
    const p = valeurs(rez, entree);
    const pts = [L[0]!, L[1]!, rangerPoint(L.slice(0, 2), p, L[2]!)!];
    const r = ok(poserRampe(m, pts, p));
    const a = ok(modifierRampe(r.modele, r.id, { palier: 1.5 }));
    const k = lireRampeTest(a.modele, r.id)!;
    expect(k.morceaux[2]!.debut.x).toBeCloseTo(6.9, 9);
    expect(k.morceaux[2]!.longueur).toBeCloseTo(6, 9);
    const b = ok(modifierRampe(a.modele, r.id, { largeur: 1.3 }));
    const k2 = lireRampeTest(b.modele, r.id)!;
    expect(k2.morceaux[0]!.longueur).toBeCloseTo(6, 9);
    expect(k2.morceaux[2]!.u.y).toBeCloseTo(1, 9);
  });
});

function lireRampeTest(m: Modele, id: string) {
  return lireRampe(m, m.annotations!.rampes![id]!);
}
