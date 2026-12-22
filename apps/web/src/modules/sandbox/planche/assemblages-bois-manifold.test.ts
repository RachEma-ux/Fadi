/** F08.10 — assemblages bois avec le vrai moteur manifold-3d (Node, WASM) : volumes, jeu mesuré, refus, recalcul, suppression. */
import { beforeAll, describe, expect, it } from "vitest";
import {
  PLACEMENT_DEFAUT, analyserBoite, apercuAssemblageBois, assemblagesBois, assemblerBois, contexte, copier, csvAssemblagesBois, csvDebit, csvDebitPanneaux, listeAssemblagesBois, listeDebit, listeDebitPanneaux, tourillonsAPrevoir, couperParProfil, deplacer, deplacerSommets, effacerEntites, estSolide, exporterIfc,
  maillageDuSolide, modeleVide, modifierAssemblageBois, partsAssemblages, percerPanneauBois, poserPanneau, poserPiece, retirerAssemblageBois,
  suivreSuppressionBois, transformer, verrouillerOccurrences, volume, rendreUnique, MOTIFS_ASSEMBLAGE_BOIS, type AdaptateurBooleens, type Id, type Modele, type ParametresAssemblageBois, type SectionProfil, type TypeAssemblageBois,
} from "@parcours/sandbox-planche-model";
import { chargerBooleens } from "./booleens-manifold";

const v3 = (x: number, y: number, z: number) => ({ x, y, z });
/** Sections et cotes d'essai (données du test). */
const rect = (l: number, h: number): SectionProfil => ({ exterieur: [{ y: -l / 2, z: -h / 2 }, { y: l / 2, z: -h / 2 }, { y: l / 2, z: h / 2 }, { y: -l / 2, z: h / 2 }], trous: [] });
const OPT = { designation: "Bois d'essai", source: { genre: "saisie" } as const };
const TENON = { epaisseur: 0.012, largeur: 0.048, longueur: 0.04, decalage: 0, jeu: 0.0002, fond: 0.001 };
const MI = { profondeur: 0.02, jeu: 0.0002 };

let moteur: AdaptateurBooleens;
beforeAll(async () => { moteur = await chargerBooleens(); });

/** Traverse 40 × 60 de 600 mm, bout contre un montant 60 × 60 de 900 mm. */
function cadre(): { m: Modele; t: Id; p: Id } {
  const p = poserPiece(modeleVide(), { a: v3(0, 0, 0), b: v3(0, 0, 0.9) }, rect(0.06, 0.06), PLACEMENT_DEFAUT, OPT);
  const t = poserPiece(p.modele, { a: v3(0.03, 0, 0.45), b: v3(0.63, 0, 0.45) }, rect(0.04, 0.06), PLACEMENT_DEFAUT, OPT);
  return { m: t.modele, t: t.occurrence, p: p.occurrence };
}
/** Deux longerons 60 × 40 qui se croisent au même niveau. */
function croix(): { m: Modele; a: Id; b: Id } {
  const a = poserPiece(modeleVide(), { a: v3(-0.5, 0, 0), b: v3(0.5, 0, 0) }, rect(0.06, 0.04), PLACEMENT_DEFAUT, OPT);
  const b = poserPiece(a.modele, { a: v3(0, -0.5, 0), b: v3(0, 0.5, 0) }, rect(0.06, 0.04), PLACEMENT_DEFAUT, OPT);
  return { m: b.modele, a: a.occurrence, b: b.occurrence };
}
const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(`refus : ${JSON.stringify(r)}`);
  return r as Extract<T, { ok: true }>;
};
const poser = (m: Modele, a: Id, b: Id, type: TypeAssemblageBois, p: ParametresAssemblageBois) => ok(assemblerBois(m, a, b, type, p, moteur));
const V = (m: Modele, id: Id): number => volume(m, id)!;
const defDe = (m: Modele, id: Id) => m.definitions[contexte(m).occurrences[id]!.definition]!;
const mm3 = 9; // décimales : 1e-9 m³ = 1 mm³
/** Volume commun à deux pièces en place : nul, elles ne se pénètrent pas. */
const commun = (m: Modele, a: Id, b: Id): number => {
  const x = moteur.intersection(maillageDuSolide(m, a), maillageDuSolide(m, b));
  let s = 0;
  const P = (i: number) => x.positions.slice(3 * i, 3 * i + 3) as [number, number, number];
  for (let i = 0; i < x.triangles.length; i += 3) {
    const [a1, b1, c1] = [P(x.triangles[i]!), P(x.triangles[i + 1]!), P(x.triangles[i + 2]!)];
    s += (a1[0] * (b1[1] * c1[2] - b1[2] * c1[1]) - a1[1] * (b1[0] * c1[2] - b1[2] * c1[0]) + a1[2] * (b1[0] * c1[1] - b1[1] * c1[0])) / 6;
  }
  return Math.abs(s);
};

describe("Tenon-mortaise (F08.10)", () => {
  it("borgne : le tenon s'ajoute, la mortaise se creuse avec son jeu, les pièces ne se pénètrent pas", () => {
    const { m, t, p } = cadre();
    const r = poser(m, t, p, "tenon", TENON);
    expect(estSolide(r.modele, t) && estSolide(r.modele, p)).toBe(true);
    expect(V(r.modele, t) - V(m, t)).toBeCloseTo(0.012 * 0.048 * 0.04, mm3);
    expect(V(m, p) - V(r.modele, p)).toBeCloseTo(0.0124 * 0.0484 * 0.041, mm3);
    expect(commun(r.modele, t, p)).toBeLessThan(1e-9);
    // Une pièce assemblée est protégée des recalculs qui ignoreraient l'assemblage.
    expect(defDe(r.modele, t).piece?.coupesProfil).toBe(1);
    expect(partsAssemblages(defDe(r.modele, t))![0]!.ajout).toEqual({ axe: 0, bout: expect.any(Number), valeur: 0.04 });
    // Rien de la position dans le dessin n'est enregistré : la même paire posée ailleurs donne les mêmes données.
    const loin = deplacer(m, [t, p], v3(123, 45, 6)).modele;
    const ailleurs = poser(loin, t, p, "tenon", TENON).modele;
    const nombres = (x: unknown): number[] => JSON.stringify(x).match(/-?\d+(\.\d+)?(e-?\d+)?/g)!.map(Number);
    const [n1, n2] = [nombres(defDe(r.modele, p).donnees), nombres(defDe(ailleurs, p).donnees)];
    expect(n1.every((x, i) => Math.abs(x - n2[i]!) < 1e-9)).toBe(true);
  });

  it("débouchant : la mortaise traverse, le jeu en fond ne compte pas", () => {
    const { m, t, p } = cadre();
    const r = poser(m, t, p, "tenon", { ...TENON, longueur: 0.06 });
    expect(V(m, p) - V(r.modele, p)).toBeCloseTo(0.0124 * 0.0484 * 0.06, mm3);
    const vue = apercuAssemblageBois(m, t, p, "tenon", { ...TENON, longueur: 0.06 });
    expect(vue.ok && vue.debouchant).toBe(true);
  });

  it("panneau dans panneau : tablette à tenon dans un côté, ajout sur la bonne cote", () => {
    const c = ok(poserPanneau(modeleVide(), { origine: v3(0, 0, 0), x: v3(0, 0, 1), y: v3(0, 1, 0), z: v3(-1, 0, 0) }, { longueur: 0.8, largeur: 0.3, epaisseur: 0.022 }));
    const t = ok(poserPanneau(c.modele, { origine: v3(0, 0, 0.4), x: v3(0, 1, 0), y: v3(1, 0, 0), z: v3(0, 0, 1) }, { longueur: 0.3, largeur: 0.5, epaisseur: 0.022 }));
    const r = poser(t.modele, t.occurrence, c.occurrence, "tenon", { epaisseur: 0.008, largeur: 0.2, longueur: 0.01, decalage: 0, jeu: 0, fond: 0.001 });
    expect(partsAssemblages(defDe(r.modele, t.occurrence))![0]!.ajout).toEqual({ axe: 1, bout: expect.any(Number), valeur: 0.01 });
    expect(V(r.modele, t.occurrence) - V(t.modele, t.occurrence)).toBeCloseTo(0.008 * 0.2 * 0.01, mm3);
  });

  it("refus nommés, sans toucher au dessin", () => {
    const { m, t, p } = cadre();
    const motif = (x: Partial<ParametresAssemblageBois>, a = t, b = p, mm = m, mot: AdaptateurBooleens | undefined = moteur) => {
      const r = assemblerBois(mm, a, b, "tenon", { ...TENON, ...x } as ParametresAssemblageBois, mot);
      return r.ok ? "ok" : r.motif;
    };
    expect(motif({ jeu: null })).toBe("valeurs");
    expect(motif({ longueur: 0 })).toBe("valeurs");
    expect(motif({}, t, t)).toBe("meme-piece");
    expect(motif({}, p, t)).toBe("contact");
    expect(motif({ epaisseur: 0.05 })).toBe("tenon");
    expect(motif({ decalage: 0.02 })).toBe("tenon");
    expect(motif({ largeur: 0.06, jeu: 0.001, epaisseur: 0.04 })).toBe("ok");
    expect(motif({ longueur: 0.0595 })).toBe("fond");
    expect(assemblerBois(m, t, p, "tenon", TENON, undefined)).toEqual({ ok: false, motif: "moteur" });
    expect(motif({}, t, p, verrouillerOccurrences(m, [p], true).modele)).toBe("verrouille");
    expect(motif({}, t, p, transformer(m, [p], [1, 0, 0, 0, 0, 1.5, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]).modele)).toBe("echelle");
    // Pièce coupée par profil : jamais recalculée.
    const outil = poserPiece(m, { a: v3(-1, 0, 0.8), b: v3(1, 0, 0.8) }, rect(0.02, 0.02), PLACEMENT_DEFAUT, OPT);
    expect(motif({}, t, p, couperParProfil(outil.modele, p, outil.occurrence, moteur).modele)).toBe("recoupee");
    // Bout en porte-à-faux : la mortaise sortirait du montant.
    expect(motif({}, t, p, deplacer(m, [t], v3(0, 0.03, 0)).modele)).toBe("hors-piece");
  });

  it("deux traverses dans le même montant : tenons qui se rencontrent refusés, décalés acceptés", () => {
    const { m, t, p } = cadre();
    const u = poserPiece(m, { a: v3(0, 0.03, 0.45), b: v3(0, 0.63, 0.45) }, rect(0.04, 0.06), PLACEMENT_DEFAUT, OPT);
    const un = poser(u.modele, t, p, "tenon", TENON);
    expect(assemblerBois(un.modele, u.occurrence, p, "tenon", TENON, moteur)).toEqual({ ok: false, motif: "chevauche" });
    const deux = poser(un.modele, u.occurrence, p, "tenon", { ...TENON, longueur: 0.02 });
    expect(assemblagesBois(deux.modele)).toHaveLength(2);
    expect(defDe(deux.modele, p).piece?.coupesProfil).toBe(2);
  });
});

describe("Mi-bois (F08.10)", () => {
  it("chaque pièce perd l'empreinte de l'autre, avec le jeu ; les faces restent au même niveau", () => {
    const { m, a, b } = croix();
    const r = poser(m, a, b, "mi-bois", MI);
    const entaille = 0.06 * 0.0604 * 0.02;
    expect(V(m, a) - V(r.modele, a)).toBeCloseTo(entaille, mm3);
    expect(V(m, b) - V(r.modele, b)).toBeCloseTo(entaille, mm3);
    expect(commun(r.modele, a, b)).toBeLessThan(1e-9);
  });
  it("deux panneaux croisés sur chant ; pièces parallèles, sans croisement et entaille totale refusées", () => {
    const p1 = ok(poserPanneau(modeleVide(), { origine: v3(-0.3, -0.009, 0), x: v3(1, 0, 0), y: v3(0, 0, 1), z: v3(0, 1, 0) }, { longueur: 0.6, largeur: 0.3, epaisseur: 0.018 }));
    const p2 = ok(poserPanneau(p1.modele, { origine: v3(-0.009, -0.3, 0), x: v3(0, 1, 0), y: v3(0, 0, 1), z: v3(1, 0, 0) }, { longueur: 0.6, largeur: 0.3, epaisseur: 0.018 }));
    const r = poser(p2.modele, p1.occurrence, p2.occurrence, "mi-bois", { profondeur: 0.15, jeu: 0.0001 });
    expect(V(p2.modele, p1.occurrence) - V(r.modele, p1.occurrence)).toBeCloseTo(0.018 * 0.0182 * 0.15, mm3);
    const { m, a, b } = croix();
    const motif = (mm: Modele, p: ParametresAssemblageBois) => { const x = assemblerBois(mm, a, b, "mi-bois", p, moteur); return x.ok ? "ok" : x.motif; };
    expect(motif(m, { profondeur: 0.04, jeu: 0 })).toBe("profondeur");
    expect(motif(deplacer(m, [b], v3(0, 0, 0.04)).modele, MI)).toBe("croisement");
    expect(motif(deplacer(m, [b], v3(2, 0, 0)).modele, MI)).toBe("croisement");
  });
});

describe("Assemblage enregistré (F08.10)", () => {
  it("relu d'un dessin enregistré, modifié puis retiré : la géométrie d'origine revient exactement", () => {
    const { m, t, p } = cadre();
    const r = poser(m, t, p, "tenon", TENON);
    const relu = JSON.parse(JSON.stringify(r.modele)) as Modele;
    const plus = ok(modifierAssemblageBois(relu, r.id, { ...TENON, longueur: 0.03 }, moteur));
    expect(V(plus.modele, t) - V(m, t)).toBeCloseTo(0.012 * 0.048 * 0.03, mm3);
    expect(assemblagesBois(plus.modele)).toMatchObject([{ id: r.id, type: "tenon", nombre: 1, seules: 0, deplace: false, paires: [[t, p]] }]);
    const sans = ok(retirerAssemblageBois(plus.modele, r.id, moteur));
    expect(assemblagesBois(sans.modele)).toEqual([]);
    for (const id of [t, p]) {
      expect(analyserBoite(defDe(sans.modele, id).contenu)).not.toBeNull();
      expect(V(sans.modele, id)).toBeCloseTo(V(m, id), 12);
      expect(defDe(sans.modele, id).piece).toEqual(defDe(m, id).piece);
      expect(defDe(sans.modele, id).donnees).toBeUndefined();
    }
  });

  it("copie de la paire : deux assemblages ; copie d'une seule pièce : signalée ; pièce déplacée : signalée", () => {
    const { m, t, p } = cadre();
    const r = poser(m, t, p, "tenon", TENON);
    const paire = copier(r.modele, [t, p], v3(0, 3, 0)).modele;
    expect(assemblagesBois(paire)).toMatchObject([{ nombre: 2, seules: 0, deplace: false }]);
    expect(assemblagesBois(paire)[0]!.paires).toHaveLength(2);
    const une = copier(r.modele, [t], v3(0, 3, 0)).modele;
    expect(assemblagesBois(une)).toMatchObject([{ nombre: 1, seules: 1, deplace: false }]);
    expect(assemblagesBois(deplacer(r.modele, [t], v3(0.1, 0, 0)).modele)).toMatchObject([{ nombre: 1, deplace: true }]);
    // Les copies changent ensemble.
    const change = ok(modifierAssemblageBois(paire, r.id, { ...TENON, longueur: 0.02 }, moteur)).modele;
    for (const o of Object.keys(contexte(change).occurrences)) expect(estSolide(change, o)).toBe(true);
  });

  it("copies d'un même montant : seule la pièce choisie est usinée", () => {
    const { m, t, p } = cadre();
    const c = copier(m, [p], v3(3, 0, 0)).modele;
    const autre = Object.keys(contexte(c).occurrences).find((o) => o !== t && o !== p)!;
    const r = poser(c, t, p, "tenon", TENON);
    expect(V(r.modele, autre)).toBeCloseTo(V(m, p), 12);
    expect(V(r.modele, p)).toBeLessThan(V(m, p));
  });

  it("supprimer une des deux pièces retire l'assemblage de l'autre ; copie restante : rien n'est retiré", () => {
    const { m, t, p } = cadre();
    const r = poser(m, t, p, "tenon", TENON);
    const apres = effacerEntites(r.modele, [t]).modele;
    const s = suivreSuppressionBois(r.modele, apres, moteur);
    expect(s.retires).toEqual([r.id]);
    expect(V(s.modele, p)).toBeCloseTo(V(m, p), 12);
    expect(suivreSuppressionBois(r.modele, apres, undefined)).toMatchObject({ retires: [], gardes: [r.id] });
    const paire = copier(r.modele, [t, p], v3(0, 3, 0)).modele;
    expect(suivreSuppressionBois(paire, effacerEntites(paire, [t]).modele, moteur)).toMatchObject({ retires: [], gardes: [] });
  });

  it("pièce retouchée à la main ou données illisibles : refus, jamais d'écrasement", () => {
    const { m, t, p } = cadre();
    const r = poser(m, t, p, "tenon", TENON);
    const def = defDe(r.modele, p);
    const s = Object.values(def.contenu.sommets).sort((x, y) => y.position.x + y.position.z - x.position.x - x.position.z)[0]!;
    const main = deplacerSommets(r.modele, new Map([[s.id, v3(s.position.x + 0.01, s.position.y, s.position.z)]]), { dans: p }).modele;
    expect(modifierAssemblageBois(main, r.id, { ...TENON, longueur: 0.03 }, moteur)).toEqual({ ok: false, motif: "geometrie" });
    const casse = { ...r.modele, definitions: { ...r.modele.definitions, [def.id]: { ...def, donnees: { "bois-assemblages": { format: "autre/9" } } } } };
    expect(partsAssemblages(casse.definitions[def.id])).toBeNull();
    expect(assemblerBois(casse, t, p, "tenon", TENON, moteur).ok).toBe(false);
  });

  it("panneau percé : les perçages restent, un usinage sur un perçage est refusé, percer ensuite reste recalculable", () => {
    const c = ok(poserPanneau(modeleVide(), { origine: v3(0, 0, 0), x: v3(1, 0, 0), y: v3(0, 1, 0), z: v3(0, 0, 1) }, { longueur: 0.8, largeur: 0.3, epaisseur: 0.022 }));
    const gabarit = (x: number) => ({ ref: { id: "essai", source: "Fiche", version: 1 }, genre: "charniere" as const, percages: [{ x, y: 0.15, diametre: 0.01, profondeur: 0.012 }] });
    const trame = (x: number) => ({ source: "saisie" as const, axe: "xy" as const, pas: 0.05, origine: { x, y: 0.15 } });
    const perce = percerPanneauBois(c.modele, c.occurrence, gabarit(0.1), trame(0.1));
    if (!perce.ok) throw new Error(JSON.stringify(perce));
    const pose = (x: number) => poserPiece(perce.modele, { a: v3(x, 0.15, 0.022), b: v3(x, 0.15, 0.5) }, rect(0.04, 0.04), PLACEMENT_DEFAUT, OPT);
    const P = { epaisseur: 0.02, largeur: 0.02, longueur: 0.01, decalage: 0, jeu: 0, fond: 0.001 };
    const sur = pose(0.1);
    expect(assemblerBois(sur.modele, sur.occurrence, c.occurrence, "tenon", P, moteur)).toEqual({ ok: false, motif: "chevauche" });
    const loin = pose(0.5);
    const r = poser(loin.modele, loin.occurrence, c.occurrence, "tenon", P);
    expect(V(loin.modele, c.occurrence) - V(r.modele, c.occurrence)).toBeCloseTo(0.02 * 0.02 * 0.011, mm3);
    expect(percerPanneauBois(r.modele, c.occurrence, gabarit(0.5), trame(0.5))).toEqual({ ok: false, motif: "superposition", index: 0 });
    const encore = percerPanneauBois(r.modele, c.occurrence, gabarit(0.7), trame(0.7));
    if (!encore.ok) throw new Error(JSON.stringify(encore));
    const sans = ok(retirerAssemblageBois(encore.modele, r.id, moteur));
    expect(V(sans.modele, c.occurrence)).toBeCloseTo(2 * V(perce.modele, c.occurrence) - V(c.modele, c.occurrence), mm3);
  });
});

/** Deux panneaux en angle : P1 debout (épaisseur vers −x), P2 à plat, bout contre P1 et dessus au ras de son chant. */
function angle(e1 = 0.02, e2 = 0.018, l2 = 0.3): { m: Modele; p1: Id; p2: Id } {
  const c = ok(poserPanneau(modeleVide(), { origine: v3(0, 0, 0), x: v3(0, 0, 1), y: v3(0, 1, 0), z: v3(-1, 0, 0) }, { longueur: 0.8, largeur: 0.3, epaisseur: e1 }));
  const t = ok(poserPanneau(c.modele, { origine: v3(0, 0, 0.8 - e2), x: v3(1, 0, 0), y: v3(0, 1, 0), z: v3(0, 0, 1) }, { longueur: 0.5, largeur: l2, epaisseur: e2 }));
  return { m: t.modele, p1: c.occurrence, p2: t.occurrence };
}
const TOUR = { nombre: 3, diametre: 0.008, longueur: 0.03, profondeur: 0.02, entraxe: 0.1, fond: 0.001 };
const QUEUES = { nombre: 3, angle: 10, largeur: 0.05, jeu: 0.0001 };

describe("Tourillons (F08.10)", () => {
  const disque = 24 * 0.004 ** 2 * Math.sin((2 * Math.PI) / 48); // aire du perçage à 48 côtés
  it("perçages en face à face : profondeurs lues de la longueur, du partage et du jeu en fond", () => {
    const { m, p1, p2 } = angle();
    const r = poser(m, p2, p1, "tourillons", TOUR);
    expect(V(m, p2) - V(r.modele, p2)).toBeCloseTo(3 * disque * 0.02, mm3);
    expect(V(m, p1) - V(r.modele, p1)).toBeCloseTo(3 * disque * 0.011, mm3);
    const vue = apercuAssemblageBois(m, p2, p1, "tourillons", TOUR);
    if (!vue.ok) throw new Error(vue.motif);
    // Chaque trou de la première pièce a le même axe que son vis-à-vis.
    const axe = (u: { contour: readonly { x: number; y: number; z: number }[] }) => ["y", "z"].map((k) => u.contour.reduce((s, q) => s + q[k as "y"], 0) / u.contour.length);
    vue.a.forEach((u, i) => axe(u).forEach((v, k) => expect(v).toBeCloseTo(axe(vue.b[i]!)[k]!, 9)));
    expect(vue.a.map((u) => axe(u)[0]!).sort()).toEqual([0.05, 0.15, 0.25].map((x) => expect.closeTo(x, 9)));
    expect(vue.profondeurB).toBeCloseTo(0.011, 12);
    expect(vue.ajout).toBeUndefined();
  });
  it("un seul tourillon n'a pas d'entraxe ; refus nommés", () => {
    const { m, p1, p2 } = angle();
    poser(m, p2, p1, "tourillons", { ...TOUR, nombre: 1, entraxe: null });
    const motif = (x: Partial<ParametresAssemblageBois>) => { const r = assemblerBois(m, p2, p1, "tourillons", { ...TOUR, ...x } as ParametresAssemblageBois, moteur); return r.ok ? "ok" : r.motif; };
    expect(motif({ entraxe: null })).toBe("valeurs");
    expect(motif({ nombre: 2.5 })).toBe("valeurs");
    expect(motif({ entraxe: 0.008 })).toBe("entraxe");
    expect(motif({ entraxe: 0.15 })).toBe("hors-piece");
    expect(motif({ profondeur: 0.03 })).toBe("partage");
    expect(motif({ profondeur: 0.01 })).toBe("fond");
  });
});

describe("Queue d'aronde (F08.10)", () => {
  it("queues débouchantes : la matière suit l'angle, le jeu élargit les logements, la cote de débit s'allonge", () => {
    const { m, p1, p2 } = angle();
    const r = poser(m, p2, p1, "aronde", QUEUES);
    const t = Math.tan((10 * Math.PI) / 180);
    const moyenne = 0.05 - 0.02 * t;
    expect(V(r.modele, p2) - V(m, p2)).toBeCloseTo(3 * moyenne * 0.02 * 0.018, mm3);
    expect(V(m, p1) - V(r.modele, p1)).toBeCloseTo(3 * (moyenne + 0.0002 / Math.cos((10 * Math.PI) / 180)) * 0.02 * 0.0181, mm3);
    expect(commun(r.modele, p1, p2)).toBeLessThan(1e-9);
    expect(partsAssemblages(defDe(r.modele, p2))![0]!.ajout).toEqual({ axe: 0, bout: expect.any(Number), valeur: expect.closeTo(0.02, 9) });
    const sans = ok(retirerAssemblageBois(r.modele, r.id, moteur));
    expect(V(sans.modele, p1)).toBeCloseTo(V(m, p1), 12);
  });
  it("refus nommés : profilés, largeurs différentes, pas en angle, queues trop larges ou trop inclinées", () => {
    const motif = (m: Modele, a: Id, b: Id, x: Partial<ParametresAssemblageBois> = {}) => { const r = assemblerBois(m, a, b, "aronde", { ...QUEUES, ...x } as ParametresAssemblageBois, moteur); return r.ok ? "ok" : r.motif; };
    const c = cadre();
    expect(motif(c.m, c.t, c.p)).toBe("panneaux");
    const { m, p1, p2 } = angle();
    expect(motif(m, p2, p1, { largeur: 0.1 })).toBe("queues");
    expect(motif(m, p2, p1, { angle: 60 })).toBe("queues");
    expect(motif(m, p2, p1, { angle: 95 })).toBe("valeurs");
    const etroit = angle(0.02, 0.018, 0.25);
    expect(motif(etroit.m, etroit.p2, etroit.p1)).toBe("largeurs");
    expect(motif(deplacer(m, [p2], v3(0, 0, -0.1)).modele, p2, p1)).toBe("coin");
  });
});

describe("Débit des assemblages (F08.10)", () => {
  it("sans assemblage : aucune trace dans le dessin, et la clé de débit d'avant", () => {
    const { m, t, p } = cadre();
    expect(JSON.stringify(m)).not.toContain("assemblages");
    expect(JSON.parse(listeDebit(m).find((l) => l.occurrences.includes(t))!.cle)).toHaveLength(8);
    expect(listeAssemblagesBois(m)).toEqual([]);
    // Assembler puis retirer : les deux CSV reviennent octet pour octet.
    const r = poser(m, t, p, "tenon", TENON);
    const sans = ok(retirerAssemblageBois(r.modele, r.id, moteur)).modele;
    expect(csvDebit(listeDebit(sans))).toBe(csvDebit(listeDebit(m)));
    expect(csvDebit(listeDebit(r.modele))).not.toBe(csvDebit(listeDebit(m)));
  });
  it("traverse : 600 mm entre arasements, 640 mm au débit ; usinages différents, lignes différentes ; masse non évaluée", () => {
    const { m, t, p } = cadre();
    const seule = copier(m, [t], v3(0, 3, 0)).modele;
    expect(listeDebit(seule).find((l) => l.occurrences.includes(t))!.nombre).toBe(2);
    const r = poser(seule, t, p, "tenon", TENON);
    const lignes = listeDebit(r.modele, { portee: "tout", masseVolumique: { valeur: 500, source: "essai" } });
    const l = lignes.find((x) => x.occurrences.includes(t))!;
    expect(l).toMatchObject({ nombre: 1, longueurUnitaire: expect.closeTo(0.64, 9), masse: null, motifMasse: { genre: "assemblee" } });
    expect(lignes.filter((x) => Math.abs(x.longueurUnitaire - 0.6) < 1e-9)).toHaveLength(1);
    // Deux traverses usinées de la même façon restent sur une ligne.
    const bout = poserPiece(r.modele, { a: v3(-0.03, 0, 0.45), b: v3(-0.63, 0, 0.45) }, rect(0.04, 0.06), PLACEMENT_DEFAUT, OPT);
    const m2 = poserPiece(bout.modele, { a: v3(2, 0, 0), b: v3(2, 0, 0.9) }, rect(0.06, 0.06), PLACEMENT_DEFAUT, OPT);
    const pose = deplacer(m2.modele, [bout.occurrence], v3(2, 0, 0)).modele;
    const deux = poser(pose, bout.occurrence, m2.occurrence, "tenon", TENON).modele;
    expect(listeDebit(deux).find((x) => x.occurrences.includes(t))!.occurrences).toContain(bout.occurrence);
  });
  it("panneau à queues : la cote de débit s'allonge de l'épaisseur traversée, la cote finie ne change pas", () => {
    const { m, p1, p2 } = angle();
    const r = poser(m, p2, p1, "aronde", QUEUES).modele;
    const l = listeDebitPanneaux(r).find((x) => x.occurrences.includes(p2))!;
    expect([l.longueur, l.debit.longueur, l.debit.largeur]).toEqual([0.5, expect.closeTo(0.52, 9), 0.3]);
    expect(csvDebitPanneaux(r, [l])).toContain(";520.0;300.0;");
  });
  it("lignes et CSV des assemblages : repères, pièces, usinages, tourillons comptés, résistance non évaluée", () => {
    const { m, p1, p2 } = angle();
    const r = poser(m, p2, p1, "tourillons", TOUR);
    const c = copier(r.modele, [p1, p2], v3(0, 3, 0)).modele;
    const l = listeAssemblagesBois(c);
    expect(l).toMatchObject([{ repere: "A1", type: "tourillons", nombre: 2, usinages: [{ genre: "percage", nombre: 6 }] }]);
    expect(tourillonsAPrevoir(l)).toEqual([{ diametre: 0.008, longueur: 0.03, nombre: 6 }]);
    expect(listeAssemblagesBois(c, { portee: "selection", selection: [] })).toEqual([]);
    const [entete, ligne] = csvAssemblagesBois(l).split("\r\n");
    expect(entete!.split(";").length).toBe(ligne!.split(";").length);
    expect(ligne).toBe("A1;Tourillons;Panneau;Panneau;2;3;;;30;;;20;8;100;;1;6 perçages;non évalué;");
  });
  it("un tenon à chaque bout compte deux fois ; l'IFC et le volume lisent la géométrie recalculée", () => {
    const { m, t, p } = cadre();
    const q = poserPiece(m, { a: v3(0.66, 0, 0), b: v3(0.66, 0, 0.9) }, rect(0.06, 0.06), PLACEMENT_DEFAUT, OPT);
    const un = poser(q.modele, t, p, "tenon", TENON).modele;
    // Le bout déjà assemblé reste choisi : la première pièce touche deux montants, chacun par son bout.
    const deux = poser(un, t, q.occurrence, "tenon", TENON).modele;
    expect(listeDebit(deux).find((x) => x.occurrences.includes(t))!.longueurUnitaire).toBeCloseTo(0.68, 9);
    // Bout du tenon : x = 0,03 − 0,04 = −0,01 m, absent de la pièce d'origine.
    const boutTenon = /[(,]-0?\.0(?:1|0999\d*|10000\d*)0*,/;
    expect(exporterIfc(q.modele, "Essai", new Date(0)).contenu).not.toMatch(boutTenon);
    expect(exporterIfc(deux, "Essai", new Date(0)).contenu).toMatch(boutTenon);
    expect(V(deux, t)).toBeCloseTo(0.6 * 0.04 * 0.06 + 2 * 0.012 * 0.048 * 0.04, mm3);
  });
});

describe("Relecture du 22.12.2026 : pièces toujours solides, copies séparées, bornes (F08.10)", () => {
  /** Accepté : les deux pièces sont des solides, ne se pénètrent pas, se modifient, puis retrouvent leur matière. */
  const suivi = (m: Modele, a: Id, b: Id, type: TypeAssemblageBois, p: ParametresAssemblageBois, q: ParametresAssemblageBois) => {
    const r = poser(m, a, b, type, p);
    expect(estSolide(r.modele, a) && estSolide(r.modele, b)).toBe(true);
    expect(commun(r.modele, a, b)).toBeLessThan(1e-8);
    const modifie = ok(modifierAssemblageBois(r.modele, r.id, q, moteur));
    const sans = ok(retirerAssemblageBois(modifie.modele, r.id, moteur)).modele;
    expect(V(sans, a)).toBeCloseTo(V(m, a), 12);
    expect(V(sans, b)).toBeCloseTo(V(m, b), 12);
    return r;
  };
  const refuse = (m: Modele, a: Id, b: Id, type: TypeAssemblageBois, p: ParametresAssemblageBois) => {
    const r = assemblerBois(m, a, b, type, p, moteur);
    return r.ok ? "ok" : { motif: r.motif, mm: r.mesure === undefined ? null : Math.round(r.mesure * 1e7) / 1e4 };
  };

  it("P1 : tenon à un seul épaulement, ou sans épaulement, accepté, solide, modifiable et retirable", () => {
    const { m, t, p } = cadre();
    // Section 40 × 60 : un épaulement en largeur (décalage au ras), puis aucun en épaisseur, puis aucun du tout.
    const un = suivi(m, t, p, "tenon", { ...TENON, decalage: 0.006 }, { ...TENON, decalage: 0.006, longueur: 0.03 });
    expect(V(un.modele, t) - V(m, t)).toBeCloseTo(0.012 * 0.048 * 0.04, mm3);
    suivi(m, t, p, "tenon", { ...TENON, epaisseur: 0.04 }, TENON);
    const plein = { ...TENON, epaisseur: 0.04, largeur: 0.06, longueur: 0.02 };
    const nu = suivi(m, t, p, "tenon", plein, { ...plein, longueur: 0.03 });
    expect(V(nu.modele, t)).toBeCloseTo(0.04 * 0.06 * 0.62, mm3);
  });

  it("P1 : tout usinage accepté laisse deux solides ; sinon refus nommé avec le bois restant", () => {
    const { m, t, p } = cadre();
    expect(refuse(m, t, p, "tenon", { ...TENON, largeur: 0.0599 })).toEqual({ motif: "mince", mm: 0.05 });
    // Mortaise au ras du côté du montant : il ne resterait aucun bois.
    expect(refuse(m, t, p, "tenon", { ...TENON, epaisseur: 0.04, jeu: 0.01 })).toEqual({ motif: "mince", mm: 0 });
    const a18 = angle(0.02, 0.018);
    expect(refuse(a18.m, a18.p2, a18.p1, "tourillons", { ...TOUR, diametre: 0.018 })).toEqual({ motif: "mince", mm: 0 });
    expect(refuse(a18.m, a18.p2, a18.p1, "tourillons", { ...TOUR, diametre: 0.0179 })).toEqual({ motif: "mince", mm: 0.05 });
    suivi(a18.m, a18.p2, a18.p1, "tourillons", { ...TOUR, diametre: 0.017 }, TOUR);
    // Queues : pied de queue, bois entre deux logements, bois au bord.
    const t10 = Math.tan((10 * Math.PI) / 180);
    expect(refuse(a18.m, a18.p2, a18.p1, "aronde", { ...QUEUES, largeur: 0.04 * t10 + 0.0001 })).toEqual({ motif: "mince", mm: 0.1 });
    expect(refuse(a18.m, a18.p2, a18.p1, "aronde", { ...QUEUES, jeu: 0, largeur: 0.0999 })).toEqual({ motif: "mince", mm: 0.05 });
    expect(refuse(a18.m, a18.p2, a18.p1, "tenon", { epaisseur: 0.018, largeur: 0.1, longueur: 0.0189, decalage: 0, jeu: 0, fond: 0.00105 })).toEqual({ motif: "mince", mm: 0 });
    // Balayage : jamais d'assemblage accepté qui ne se relise pas.
    for (const e of [0.0002, 0.0005, 0.001, 0.002]) for (const l of [0.06 - 2 * e - 0.0004, 0.06 - 4 * e - 0.0004]) {
      const r = assemblerBois(m, t, p, "tenon", { ...TENON, largeur: l }, moteur);
      if (r.ok) ok(retirerAssemblageBois(r.modele, r.id, moteur));
      else expect(["mince", "solide"]).toContain(r.motif);
    }
    expect(MOTIFS_ASSEMBLAGE_BOIS.mince).toContain("{mesure}");
  });

  it("P1 : balayage de cotes limites, sur les quatre types et en pose tournée : accepté veut dire solide et retirable", () => {
    const c = Math.cos(0.3), q = Math.sin(0.3);
    const tourne = (m: Modele, ids: Id[]) => transformer(m, ids, [c, -q, 0, 1.234, q, c, 0, 5.678, 0, 0, 1, 0.9, 0, 0, 0, 1]).modele;
    const k = cadre(), x = croix(), n = angle();
    const bases = [[k.m, k.t, k.p], [x.m, x.a, x.b], [n.m, n.p2, n.p1]] as const;
    const fines = [0, 0.00005, 0.00011, 0.0002, 0.001];
    let acceptes = 0;
    const essayer = (i: 0 | 1 | 2, type: TypeAssemblageBois, p: ParametresAssemblageBois) => {
      for (const m of [bases[i][0], tourne(bases[i][0], [bases[i][1], bases[i][2]])]) {
        const [, a, b] = bases[i];
        const r = assemblerBois(m, a, b, type, p, moteur);
        if (!r.ok) { expect(r.motif, JSON.stringify(p)).not.toMatch(/geometrie|section/); continue; }
        acceptes++;
        expect(commun(r.modele, a, b), JSON.stringify(p)).toBeLessThan(2e-8);
        const sans = ok(retirerAssemblageBois(r.modele, r.id, moteur)).modele;
        expect(V(sans, a)).toBeCloseTo(V(m, a), 9);
      }
    };
    for (const e of fines) {
      for (const l of [0.02, 0.06]) for (const jeu of [0, 0.0002]) essayer(0, "tenon", { epaisseur: 0.04 - 2 * e, largeur: l - 2 * e, longueur: 0.03, decalage: 0, jeu, fond: 0 });
      essayer(0, "tenon", { ...TENON, longueur: 0.059 - e, fond: 0.001 });
      essayer(0, "tourillons", { nombre: 1, diametre: 0.04 - 2 * e, longueur: 0.05, profondeur: 0.025, entraxe: null, fond: 0 });
      essayer(1, "mi-bois", { profondeur: 0.02 + e, jeu: e });
      essayer(1, "mi-bois", { profondeur: 0.04 - e, jeu: 0 });
      essayer(2, "tourillons", { ...TOUR, diametre: 0.018 - 2 * e });
      essayer(2, "tourillons", { ...TOUR, entraxe: 0.008 + e });
      essayer(2, "aronde", { ...QUEUES, largeur: 0.1 - 0.0003 - 2 * e });
      essayer(2, "aronde", { ...QUEUES, largeur: 0.04 * Math.tan((10 * Math.PI) / 180) + e });
    }
    expect(acceptes).toBeGreaterThan(40);
  }, 30_000);

  it("P2-1 : une copie rendue unique a son propre assemblage : modifier ou retirer l'un ne change pas l'autre", () => {
    const { m, t, p } = cadre();
    const r = poser(m, t, p, "tenon", TENON);
    const c = copier(r.modele, [t, p], v3(0, 3, 0));
    const [t2, p2] = [t, p].map((o) => Object.values(c.modele.racine.occurrences).find((x) => x.id !== o && x.definition === c.modele.racine.occurrences[o]!.definition)!.id) as [Id, Id];
    const u = rendreUnique(rendreUnique(c.modele, t2).modele, p2).modele;
    const l = assemblagesBois(u);
    expect(l.map((x) => [x.nombre, x.seules, x.deplace])).toEqual([[1, 0, false], [1, 0, false]]);
    expect(new Set(l.map((x) => x.id)).size).toBe(2);
    expect(l[0]!.id).toBe(r.id);
    const court = ok(modifierAssemblageBois(u, l[0]!.id, { ...TENON, longueur: 0.02 }, moteur)).modele;
    expect(V(court, t2)).toBe(V(u, t2));
    expect(V(court, p2)).toBe(V(u, p2));
    expect(V(court, t)).toBeLessThan(V(u, t));
    const autre = ok(modifierAssemblageBois(court, l[1]!.id, { ...TENON, longueur: 0.03 }, moteur)).modele;
    expect(V(autre, t)).toBe(V(court, t));
    expect(assemblagesBois(autre).map((x) => x.parametres["longueur"])).toEqual([0.02, 0.03]);
    const sans = ok(retirerAssemblageBois(autre, l[1]!.id, moteur)).modele;
    expect(assemblagesBois(sans)).toHaveLength(1);
    expect(V(sans, t)).toBe(V(court, t));
    // Supprimer une pièce de la copie ne touche que la copie.
    const suite = suivreSuppressionBois(u, effacerEntites(u, [t2]).modele, moteur);
    expect(suite.retires).toHaveLength(1);
    expect(V(suite.modele, p2)).toBeCloseTo(V(m, p), 12);
    expect(V(suite.modele, p)).toBe(V(u, p));
    // Une seule des deux pièces unique : le montant reste partagé, les deux paires changent ensemble et restent ajustées.
    const demi = rendreUnique(c.modele, t2).modele;
    const [seul] = assemblagesBois(demi);
    const d = ok(modifierAssemblageBois(demi, seul!.id, { ...TENON, longueur: 0.02 }, moteur)).modele;
    expect(V(d, t2)).toBeCloseTo(V(d, t), 12);
  });

  it("P2-2 : un tenon posé sur un tenon existant est refusé ; les pièces ne se pénètrent jamais", () => {
    const { m, t, p } = cadre();
    // La traverse porte déjà un tenon ; une pièce posée contre ce même bout le contiendrait.
    const un = poser(m, t, p, "tenon", TENON).modele;
    const x = poserPiece(un, { a: v3(0.03, 0, 0.45), b: v3(-0.5, 0, 0.45) }, rect(0.06, 0.06), PLACEMENT_DEFAUT, OPT);
    for (const [a, b] of [[x.occurrence, t], [t, x.occurrence]] as const)
      for (const q of [{ ...TENON, largeur: 0.03 }, { ...TENON, epaisseur: 0.006, largeur: 0.02 }, { ...TENON, largeur: 0.03, longueur: 0.02 }])
        expect(refuse(x.modele, a, b, "tenon", q)).toMatchObject({ motif: "chevauche" });
  });

  it("P3 : le jeu du mi-bois reste borné par la pièce logée et par la pièce entaillée", () => {
    const { m, a, b } = croix();
    expect(refuse(m, a, b, "mi-bois", { ...MI, jeu: 0.06 })).toEqual({ motif: "jeu", mm: 60 });
    // Croisement à 10 mm du bout : le jeu ne peut pas emporter le bois qui reste.
    const bout = deplacer(m, [b], v3(0.46, 0, 0)).modele;
    suivi(bout, a, b, "mi-bois", MI, { ...MI, profondeur: 0.015 });
    expect(refuse(bout, a, b, "mi-bois", { ...MI, jeu: 0.01 })).toEqual({ motif: "mince", mm: 0 });
    expect(refuse(bout, a, b, "mi-bois", { ...MI, jeu: 0.02 })).toEqual({ motif: "mince", mm: 0 });
    // Croisement au ras du bout : entaille ouverte, sans bois à garder de ce côté.
    suivi(deplacer(m, [b], v3(0.47, 0, 0)).modele, a, b, "mi-bois", MI, { ...MI, profondeur: 0.015 });
  });
});
