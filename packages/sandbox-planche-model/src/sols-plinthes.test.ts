/**
 * Famille F07, lot 6 (point 108) : sol et plinthes d'un local. Calcul (onglets, coupures aux baies basses, refus nommés),
 * pose (deux groupes au niveau du local), suivi du local et des baies, modification à la main, persistance et échange,
 * outil.
 */
import { describe, expect, it } from "vitest";
import { modifierBaie, poserBaie, type SaisieBaie } from "./baies.js";
import { appliquerDeltaPlanche, differencePlanche, lireModelePlanche } from "./delta.js";
import { type Modele, ajouterFaceContour, deplacer, masquerEntites, modeleVide } from "./geometrie-libre.js";
import { creerLocal, supprimerLocal } from "./locaux.js";
import { poserMurs } from "./murs.js";
import { ajouterNiveau, modifierSolFini } from "./niveaux.js";
import type { ContexteOutil } from "./outils/machine.js";
import { ERREUR_SOL_PLINTHES_SANS_LOCAL, MOTIFS_ERREUR_SOL_PLINTHES, machineSolPlinthes } from "./outils/sol-plinthes.js";
import {
  type ParametresSolPlinthes,
  calculPlinthe,
  calculSolPlinthes,
  erreurParametresSolPlinthes,
  localSousRayon,
  modifierSolPlinthes,
  poserSolPlinthes,
  retirerElementSolPlinthes,
  retirerSolPlinthes,
  solPlinthesDeOccurrence,
  solPlinthesIntacte,
  solsPlinthesDuModele,
  suivreSolsPlinthes,
} from "./sols-plinthes.js";
import { v3 } from "./vecteur.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
// Valeurs de test seulement (aucune n'est fournie par Fadi).
const P: ParametresSolPlinthes = { sol: 0.08, hauteur: 0.08, epaisseur: 0.012 };
const porte: SaisieBaie = { genre: "porte", distance: 1.2, largeur: 0.9, hauteur: 2.1, allege: 0, vantaux: 1, main: "gauche", cote: "gauche" };
const pf: SaisieBaie = { genre: "porte-fenetre", distance: 0.8, largeur: 1.4, hauteur: 2.15, allege: 0, vantaux: 2, main: "gauche", cote: "gauche" };
const fenetre: SaisieBaie = { genre: "fenetre", distance: 1.9, largeur: 1.0, hauteur: 1.25, allege: 0.95, vantaux: 1, main: "gauche", cote: "gauche" };

/** Local en L de 25 m² (pourtour 22) au niveau Rez (sol fini 0,08), bordé de trois murs de 0,30 portant P1, PF1 et F2. */
function sejour() {
  let m: Modele = ok(ajouterNiveau(modeleVide(), { nom: "Rez", altitude: 0, hauteur: 2.7 })).modele;
  const niveau = Object.keys(m.annotations!.niveaux!)[0]!;
  m = ok(modifierSolFini(m, niveau, 0.08)).modele;
  const avant = new Set(Object.keys(m.racine.faces));
  m = ajouterFaceContour(m, [v3(0, 0, 0), v3(6, 0, 0), v3(6, 3, 0), v3(3.5, 3, 0), v3(3.5, 5, 0), v3(0, 5, 0)], v3(0, 0, 1)).modele;
  const face = Object.keys(m.racine.faces).find((f) => !avant.has(f))!;
  const l = ok(creerLocal(m, face, { numero: "3", nom: "Séjour" }));
  m = l.modele;
  const murs = ok(poserMurs(m, [[v3(0, -0.15, 0), v3(6, -0.15, 0)], [v3(6.15, 0, 0), v3(6.15, 3, 0)], [v3(3.5, 5.15, 0), v3(0, 5.15, 0)]], { epaisseur: 0.3, hauteur: 2.7, reference: "axe" }));
  m = murs.modele;
  const [m1, m2, m3] = murs.ids as [string, string, string];
  const p1 = ok(poserBaie(m, m1, porte));
  const p2 = ok(poserBaie(p1.modele, m2, pf));
  const p3 = ok(poserBaie(p2.modele, m3, fenetre));
  return { m: p3.modele, local: l.id, niveau, face, murs: [m1, m2, m3] as const, baies: [p1.id, p2.id, p3.id] as const };
}

function boite(m: Modele, occurrence: string) {
  const o = m.racine.occurrences[occurrence]!;
  const pts = Object.values(m.definitions[o.definition]!.contenu.sommets).map((s) => s.position);
  const b = (k: "x" | "y" | "z") => [Math.min(...pts.map((p) => p[k])), Math.max(...pts.map((p) => p[k]))] as const;
  return { x: b("x"), y: b("y"), z: b("z") };
}

describe("sol et plinthes : calcul", () => {
  it("valeurs : au moins un élément, la plinthe demande hauteur et épaisseur, tout positif", () => {
    expect(erreurParametresSolPlinthes(P)).toBeNull();
    expect(erreurParametresSolPlinthes({ sol: 0.08, hauteur: null, epaisseur: null })).toBeNull();
    expect(erreurParametresSolPlinthes({ sol: null, hauteur: 0.08, epaisseur: 0.012 })).toBeNull();
    expect(erreurParametresSolPlinthes({ sol: null, hauteur: null, epaisseur: null })).toBe("vide");
    expect(erreurParametresSolPlinthes({ sol: null, hauteur: 0.08, epaisseur: null })).toBe("epaisseur");
    expect(erreurParametresSolPlinthes({ sol: null, hauteur: null, epaisseur: 0.01 })).toBe("hauteur");
    expect(erreurParametresSolPlinthes({ ...P, sol: 0 })).toBe("sol");
    expect(erreurParametresSolPlinthes({ ...P, hauteur: -1 })).toBe("hauteur");
  });

  it("carré sans baie : quatre morceaux joints en onglet, coins intérieurs sur la bissectrice", () => {
    const carre = [[{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }, { x: 0, y: 3 }]];
    const k = ok(calculPlinthe(carre, [], 0.1));
    expect(k.morceaux).toHaveLength(4);
    expect(k.morceaux.every((x) => x.debutLie && x.finLie)).toBe(true);
    expect(k.morceaux.reduce((s, x) => s + x.longueur, 0)).toBeCloseTo(14, 12);
    const [, , q1, q0] = k.morceaux[0]!.empreinte;
    expect(q0).toEqual({ x: expect.closeTo(0.1, 12), y: expect.closeTo(0.1, 12) });
    expect(q1).toEqual({ x: expect.closeTo(3.9, 12), y: expect.closeTo(0.1, 12) });
  });

  it("trou (poteau) : plinthe tout autour, côté local ; épaisseur trop forte refusée", () => {
    const b = [
      [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 0, y: 4 }],
      [{ x: 2, y: 2 }, { x: 2, y: 2.3 }, { x: 2.3, y: 2.3 }, { x: 2.3, y: 2 }],
    ];
    const k = ok(calculPlinthe(b, [], 0.02));
    expect(k.morceaux).toHaveLength(8);
    // Autour du poteau, la plinthe est à l'extérieur du trou : son coin décalé sort du carré 2..2,3.
    const q0 = k.morceaux[4]!.empreinte[3]!;
    expect(q0.x).toBeCloseTo(1.98, 12);
    expect(q0.y).toBeCloseTo(1.98, 12);
    expect(calculPlinthe([[{ x: 0, y: 0 }, { x: 0.1, y: 0 }, { x: 0.1, y: 0.1 }, { x: 0, y: 0.1 }]], [], 0.06)).toEqual({ ok: false, erreur: "trop-epaisse" });
  });

  it("local bordé de murs : coupure aux portes et portes-fenêtres, pas sous la fenêtre haute", () => {
    const { m, local, baies } = sejour();
    const k = ok(calculSolPlinthes(m, local, P)).calcul;
    expect(k.coupures.map((c) => c.baie).sort()).toEqual([baies[0], baies[1]].sort());
    expect(k.longueur).toBeCloseTo(22 - 0.9 - 1.4, 9);
    expect(k.base).toBeCloseTo(0.08, 12);
    expect(k.haut).toBeCloseTo(0.16, 12);
    // Coupure de P1 : arête y = 0, de x = 1,2 à 2,1.
    const c = k.coupures.find((x) => x.baie === baies[0])!;
    expect([c.t0, c.t1]).toEqual([expect.closeTo(1.2, 9), expect.closeTo(2.1, 9)]);
    // Coupure aux extrémités droites (pas d'onglet) : 2 morceaux sur l'arête y = 0.
    expect(k.morceaux.filter((x) => Math.abs(x.empreinte[0]!.y) < 1e-9 && Math.abs(x.empreinte[1]!.y) < 1e-9)).toHaveLength(2);
  });

  it("fenêtre basse (allège sous le haut de la plinthe) : coupée elle aussi", () => {
    const { m, local, murs, baies } = sejour();
    const b = ok(modifierBaie(m, murs[2], baies[2], { allege: 0.05 }));
    const k = ok(calculSolPlinthes(b.modele, local, P)).calcul;
    expect(k.coupures).toHaveLength(3);
  });
});

describe("sol et plinthes : pose et suivi", () => {
  it("pose : sol de la face sur l'épaisseur, plinthe posée dessus, deux groupes au niveau du local", () => {
    const { m, local, niveau } = sejour();
    const r = ok(poserSolPlinthes(m, local, P));
    const s = r.modele.annotations!.solsPlinthes![r.id]!;
    expect(r.id).toMatch(/^p/);
    const bs = boite(r.modele, s.occurrenceSol!);
    expect(bs.z).toEqual([expect.closeTo(0, 12), expect.closeTo(0.08, 12)]);
    expect(bs.x).toEqual([expect.closeTo(0, 12), expect.closeTo(6, 12)]);
    const bp = boite(r.modele, s.occurrencePlinthe!);
    expect(bp.z).toEqual([expect.closeTo(0.08, 12), expect.closeTo(0.16, 12)]);
    expect(bp.x).toEqual([expect.closeTo(0, 12), expect.closeTo(6, 12)]);
    expect(r.modele.racine.occurrences[s.occurrenceSol!]!.niveau).toBe(niveau);
    expect(r.modele.racine.occurrences[s.occurrencePlinthe!]!.niveau).toBe(niveau);
    expect(r.modele.definitions[r.modele.racine.occurrences[s.occurrencePlinthe!]!.definition]!.nom).toBe("Plinthes 3");
    expect(solPlinthesIntacte(r.modele, s)).toBe(true);
    expect(solPlinthesDeOccurrence(r.modele, s.occurrenceSol!)?.id).toBe(r.id);
    // Le sol fini du niveau n'est pas écrit.
    expect(r.modele.annotations!.niveaux![niveau]!.solFini).toBe(0.08);
  });

  it("sol seul, plinthe seule (posée sur la face) ; reposer garde l'identifiant", () => {
    const { m, local } = sejour();
    const a = ok(poserSolPlinthes(m, local, { sol: 0.05, hauteur: null, epaisseur: null }));
    expect(a.modele.annotations!.solsPlinthes![a.id]!.occurrencePlinthe).toBeNull();
    const b = ok(poserSolPlinthes(a.modele, local, { sol: null, hauteur: 0.1, epaisseur: 0.01 }));
    expect(b.id).toBe(a.id);
    const s = b.modele.annotations!.solsPlinthes![b.id]!;
    expect(s.occurrenceSol).toBeNull();
    expect(boite(b.modele, s.occurrencePlinthe!).z).toEqual([expect.closeTo(0, 12), expect.closeTo(0.1, 12)]);
    expect(solsPlinthesDuModele(b.modele)).toHaveLength(1);
  });

  it("baie déplacée : plinthe recoupée dans le même pas ; local supprimé : tout retiré", () => {
    const { m, local, murs, baies } = sejour();
    const a = ok(poserSolPlinthes(m, local, P));
    const avant = a.modele.annotations!.solsPlinthes![a.id]!;
    const b = ok(modifierBaie(a.modele, murs[0], baies[0], { distance: 2.4, largeur: 1.2 }));
    const s = suivreSolsPlinthes(b.modele);
    const apres = s.annotations!.solsPlinthes![a.id]!;
    expect(apres.empreinte).not.toBe(avant.empreinte);
    expect(ok(calculSolPlinthes(s, local, P)).calcul.longueur).toBeCloseTo(22 - 1.2 - 1.4, 9);
    expect(suivreSolsPlinthes(s)).toBe(s);
    const sans = suivreSolsPlinthes(ok(supprimerLocal(s, local)).modele);
    expect(sans.annotations?.solsPlinthes?.[a.id]).toBeUndefined();
    expect(sans.racine.occurrences[apres.occurrenceSol!]).toBeUndefined();
    expect(sans.racine.occurrences[apres.occurrencePlinthe!]).toBeUndefined();
  });

  it("modifiée à la main : figée (ni régénérée ni modifiable)", () => {
    const { m, local, murs, baies } = sejour();
    const a = ok(poserSolPlinthes(m, local, P));
    const s = a.modele.annotations!.solsPlinthes![a.id]!;
    const def = a.modele.racine.occurrences[s.occurrencePlinthe!]!.definition;
    const sommet = Object.keys(a.modele.definitions[def]!.contenu.sommets)[0]!;
    const main = deplacer(a.modele, [sommet], v3(0, 0, 0.01), { dans: s.occurrencePlinthe! }).modele;
    expect(solPlinthesIntacte(main, s)).toBe(false);
    expect(modifierSolPlinthes(main, a.id, { hauteur: 0.1 })).toEqual({ ok: false, erreur: "construction" });
    const b = suivreSolsPlinthes(ok(modifierBaie(main, murs[0], baies[0], { distance: 2.4 })).modele);
    expect(b.annotations!.solsPlinthes![a.id]!.occurrencePlinthe).toBe(s.occurrencePlinthe);
  });

  it("valeur changée, champ vidé, retrait explicite", () => {
    const { m, local } = sejour();
    const a = ok(poserSolPlinthes(m, local, P));
    const b = ok(modifierSolPlinthes(a.modele, a.id, { hauteur: 0.1 }));
    const s = b.modele.annotations!.solsPlinthes![a.id]!;
    expect(boite(b.modele, s.occurrencePlinthe!).z[1]).toBeCloseTo(0.18, 12);
    const c = ok(modifierSolPlinthes(b.modele, a.id, { hauteur: null, epaisseur: null }));
    expect(c.modele.annotations!.solsPlinthes![a.id]!.occurrencePlinthe).toBeNull();
    expect(c.modele.racine.occurrences[s.occurrencePlinthe!]).toBeUndefined();
    const d = ok(retirerSolPlinthes(c.modele, a.id));
    expect(d.modele.annotations?.solsPlinthes?.[a.id]).toBeUndefined();
    expect(solsPlinthesDuModele(d.modele)).toHaveLength(0);
  });

  it("persistance et échange : relu à l'identique, delta appliqué", () => {
    const { m, local } = sejour();
    const a = ok(poserSolPlinthes(m, local, P));
    const relu = lireModelePlanche(JSON.parse(JSON.stringify(a.modele)));
    expect(relu?.annotations?.solsPlinthes?.[a.id]).toEqual(a.modele.annotations!.solsPlinthes![a.id]);
    const d = differencePlanche(m, a.modele)!;
    const x = appliquerDeltaPlanche(m, JSON.parse(JSON.stringify(d)));
    expect(x.annotations?.solsPlinthes?.[a.id]).toEqual(a.modele.annotations!.solsPlinthes![a.id]);
  });
});

describe("outil Sol et plinthes (lot 6)", () => {
  const ctx = (m: Modele, p: ParametresSolPlinthes | undefined) => ({ modele: m, selection: [], separateurDecimal: ",", ...(p ? { parametresSolPlinthes: p } : {}) }) as unknown as ContexteOutil;
  const evenement = (genre: "clic" | "survol", origine: ReturnType<typeof v3>, direction: ReturnType<typeof v3>) => ({ genre, rayon: { origine, direction }, tolerance: 0.001, double: false, modificateurs: { maj: false, ctrl: false, alt: false } });

  it("le rayon qui touche le sol du local le vise ; un clic génère en un pas", () => {
    const { m, local } = sejour();
    expect(localSousRayon(m, { origine: v3(1, 1, 10), direction: v3(0, 0, -1) }, null)).toBe(local);
    // Dans l'encoche du L : aucun local.
    expect(localSousRayon(m, { origine: v3(5, 4, 10), direction: v3(0, 0, -1) }, null)).toBeNull();
    const c = ctx(m, P);
    const survol = machineSolPlinthes.traiter(machineSolPlinthes.initial(), evenement("survol", v3(1, 1, 10), v3(0, 0, -1)) as never, c);
    expect(survol.etat.cible).toBe(local);
    expect(machineSolPlinthes.vue(survol.etat, c).apercu.lignes).toHaveLength(1);
    const t = machineSolPlinthes.traiter(survol.etat, evenement("clic", v3(1, 1, 10), v3(0, 0, -1)) as never, c);
    expect(t.operation).toBe("Sol et plinthes");
    expect(solsPlinthesDuModele(t.modele!)).toHaveLength(1);
  });

  it("face du local masquée : le local n'est plus visé, rien n'est généré", () => {
    const { m, local } = sejour();
    const cache = masquerEntites(m, [m.annotations!.locaux![local]!.face]).modele;
    const t = machineSolPlinthes.traiter(machineSolPlinthes.initial(), evenement("clic", v3(1, 1, 10), v3(0, 0, -1)) as never, ctx(cache, P));
    expect(t.etat.erreur).toBe(ERREUR_SOL_PLINTHES_SANS_LOCAL);
    expect(t.modele).toBeUndefined();
  });

  it("hors local, motif ; valeurs vides, motif", () => {
    const { m } = sejour();
    const hors = machineSolPlinthes.traiter(machineSolPlinthes.initial(), evenement("clic", v3(5, 4, 10), v3(0, 0, -1)) as never, ctx(m, P));
    expect(hors.etat.erreur).toBe(ERREUR_SOL_PLINTHES_SANS_LOCAL);
    const vide = machineSolPlinthes.traiter(machineSolPlinthes.initial(), evenement("clic", v3(1, 1, 10), v3(0, 0, -1)) as never, ctx(m, { sol: null, hauteur: null, epaisseur: null }));
    expect(vide.etat.erreur).toBe(MOTIFS_ERREUR_SOL_PLINTHES.vide);
    expect(vide.modele).toBeUndefined();
  });
});

describe("sol et plinthes : retrait d'un élément", () => {
  it("retirer la plinthe garde le sol, même modifié à la main ; retirer le dernier retire l'entrée", () => {
    const { m, local } = sejour();
    const a = ok(poserSolPlinthes(m, local, P));
    const s = a.modele.annotations!.solsPlinthes![a.id]!;
    const def = a.modele.racine.occurrences[s.occurrenceSol!]!.definition;
    const sommet = Object.keys(a.modele.definitions[def]!.contenu.sommets)[0]!;
    const main = deplacer(a.modele, [sommet], v3(0, 0, 0.001), { dans: s.occurrenceSol! }).modele;
    const b = ok(retirerElementSolPlinthes(main, a.id, "plinthe"));
    const e = b.modele.annotations!.solsPlinthes![a.id]!;
    expect(e.occurrencePlinthe).toBeNull();
    expect(e.hauteur).toBeNull();
    expect(b.modele.racine.occurrences[s.occurrencePlinthe!]).toBeUndefined();
    expect(b.modele.racine.occurrences[s.occurrenceSol!]).toBeDefined();
    const c = ok(retirerElementSolPlinthes(b.modele, a.id, "sol"));
    expect(c.modele.annotations?.solsPlinthes?.[a.id]).toBeUndefined();
  });
});
