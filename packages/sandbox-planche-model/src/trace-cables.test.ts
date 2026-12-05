/**
 * F21, lot 2 : tracer les câbles (chemin mur-plafond-mur calculé, coins glissés, longueur et réserve), suivi des appareils,
 * refus motivés. Modèle non trivial : murs en L raccordés, niveau avec sol fini, local en L à plafond déclaré.
 */
import { describe, expect, it } from "vitest";
import { cibleAppareilMur, poserAppareilMur, retirerAppareil, suivreAppareils } from "./appareils-electriques.js";
import { lireModelePlanche } from "./delta.js";
import { type Modele, ajouterFaceContour, deplacer, modeleVide, rattacherOccurrencesNiveau } from "./geometrie-libre.js";
import { creerLocal, modifierLocal } from "./locaux.js";
import { mursDuModele, poserMurs, suivreMursDeplaces } from "./murs.js";
import { ajouterNiveau, modifierSolFini } from "./niveaux.js";
import { baliseElectricite, bilanCircuits, creerCircuit, estCableElectrique, longueurCable, supprimerCircuit } from "./reseaux-electriques.js";
import { apercuCable, appareilSousRayon, cablesDuCircuit, cablesSansAppareil, coinsCalcules, modifierCable, poserCable, type SaisieCable, suivreCables, supprimerCable } from "./trace-cables.js";
import { v3 } from "./vecteur.js";
import { clic, partie, rayonV, saisie as saisieMesures, TOLERANCE, touche } from "./outils/essais-formes.js";
import type { EvenementOutil } from "./outils/machine.js";
import { ERREUR_CABLE_SANS_APPAREIL, MOTIFS_ERREUR_CABLE, machineTracerCables, type EtatCable } from "./outils/tracer-cables.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const JAUNE = "#e0a100";

/** Séjour en L (murs (0,0) → (6,0) → (6,4), épaisseur 0,20), sol fini 0,05, plafond déclaré 2,50 ; P1 au mur sud, P2 au mur est. */
function sejour(avecLocal = true) {
  const n = ok(ajouterNiveau(modeleVide(), { nom: "R", altitude: 0, hauteur: 2.8 }));
  const r = ok(poserMurs(n.modele, [[v3(0, 0, 0), v3(6, 0, 0), v3(6, 4, 0)]], { epaisseur: 0.2, hauteur: 2.5, reference: "axe" }));
  const murs = r.ids.map((id) => r.modele.annotations!.murs![id]!);
  let m: Modele = rattacherOccurrencesNiveau(r.modele, murs.map((w) => w.occurrence), n.id).modele;
  m = ok(modifierSolFini(m, n.id, 0.05)).modele;
  let local: string | null = null;
  if (avecLocal) {
    const avant = m;
    m = ajouterFaceContour(m, [v3(0, 0, 0), v3(6, 0, 0), v3(6, 4, 0), v3(2, 4, 0), v3(2, 2, 0), v3(0, 2, 0)], v3(0, 0, 1)).modele;
    const face = Object.keys(m.racine.faces).find((f) => !avant.racine.faces[f])!;
    const l = ok(creerLocal(m, face, { numero: "1", nom: "Séjour", hauteur: 2.5 }));
    m = l.modele;
    local = l.id;
  }
  const c = ok(creerCircuit(m, { nom: "C1 Prises séjour", tableau: "TD rez", cable: null }));
  m = c.modele;
  const poser = (x: number, y: number) => {
    const p = cibleAppareilMur(m, v3(x, y, 0.35))!;
    const a = ok(poserAppareilMur(m, { genre: "prise", element: null, circuit: c.id, repere: "", mur: p.mur, cote: p.cote, distance: p.distance, hauteur: 0.3 }, JAUNE));
    m = a.modele;
    return a.id;
  };
  const p1 = poser(1.2, 0.1);
  const p2 = poser(5.9, 2);
  return { m, niveau: n.id, local, circuit: c.id, p1, p2 };
}
const saisie = (s: ReturnType<typeof sejour>, v: Partial<SaisieCable> = {}): SaisieCable => ({ circuit: s.circuit, depart: s.p1, arrivee: s.p2, passage: 0.15, reserve: 0.5, coins: null, ...v });

describe("Tracer un câble (F21, lot 2a)", () => {
  it("chemin mur-plafond-mur : montée, passage en L le long du mur de départ sous le plafond, descente ; longueurs", () => {
    const s = sejour();
    const ap = apercuCable(s.m, saisie(s));
    if (typeof ap === "string") throw new Error(ap);
    expect(ap.plafond).toEqual({ z: 2.5, origine: "declaree", depuis: "depart" });
    expect(ap.zPassage).toBeCloseTo(2.35, 12);
    const r = (p: { x: number; y: number; z: number }) => [p.x, p.y, p.z].map((x) => Math.round(x * 1e6) / 1e6);
    expect(ap.chemin.map(r)).toEqual([[1.2, 0.1, 0.35], [1.2, 0.1, 2.35], [5.9, 0.1, 2.35], [5.9, 2, 2.35], [5.9, 2, 0.35]]);
    expect(ap.coins.map((c) => [c.x, c.y].map((x) => Math.round(x * 1e6) / 1e6))).toEqual([[5.9, 0.1]]);
    expect(ap.manuel).toBe(false);
    expect(ap.trace).toBeCloseTo(2 + 4.7 + 1.9 + 2, 9);
    expect(ap.total).toBeCloseTo(ap.trace + 0.5, 9);
  });

  it("coins glissés : gardés tels quels, le chemin passe par eux à l'altitude du passage", () => {
    const s = sejour();
    const ap = apercuCable(s.m, saisie(s, { coins: [{ x: 1.2, y: 1 }, { x: 5.9, y: 1 }] }));
    if (typeof ap === "string") throw new Error(ap);
    expect(ap.manuel).toBe(true);
    expect(ap.chemin.length).toBe(6);
    expect(ap.trace).toBeCloseTo(2 + 0.9 + 4.7 + 1 + 2, 9);
  });

  it("coin calculé : aucun quand départ et arrivée sont alignés sur la direction du mur", () => {
    expect(coinsCalcules({ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 1, y: 0 })).toEqual([]);
    expect(coinsCalcules({ x: 0, y: 0 }, { x: 3, y: 2 }, { x: 0, y: 2 })).toEqual([{ x: 0, y: 2 }]);
  });

  it("pose : un pas, balise Électricité, relu tel quel ; longueur du circuit évaluée ; câbles par circuit", () => {
    const s = sejour();
    expect(bilanCircuits(s.m)[0]!.longueur).toBeNull();
    const r = ok(poserCable(s.m, saisie(s), JAUNE));
    const c = r.modele.annotations!.cables![r.id]!;
    expect(estCableElectrique(r.id, c)).toBe(true);
    expect(c).toMatchObject({ circuit: s.circuit, depart: s.p1, arrivee: s.p2, passage: 0.15, reserve: 0.5, coins: null, balise: baliseElectricite(r.modele) });
    expect(longueurCable(c)).toBeCloseTo(11.1, 9);
    expect(bilanCircuits(r.modele)[0]!.longueur).toBeCloseTo(11.1, 9);
    expect(cablesDuCircuit(r.modele, s.circuit).map((x) => x.id)).toEqual([r.id]);
    expect(lireModelePlanche(JSON.parse(JSON.stringify(r.modele)))?.annotations?.cables).toEqual(r.modele.annotations!.cables);
    expect(supprimerCircuit(r.modele, s.circuit)).toEqual({ ok: false, erreur: "circuit-utilise" });
  });

  it("réserve vide = non saisie : total = tracé ; modifier coins et réserve recalcule ; supprimer en un pas", () => {
    const s = sejour();
    const r = ok(poserCable(s.m, saisie(s, { reserve: null }), JAUNE));
    expect(longueurCable(r.modele.annotations!.cables![r.id]!)).toBeCloseTo(10.6, 9);
    const m2 = ok(modifierCable(r.modele, r.id, { coins: [{ x: 1.2, y: 2 }], reserve: 1 })).modele;
    const c2 = m2.annotations!.cables![r.id]!;
    expect(c2.coins).toEqual([{ x: 1.2, y: 2 }]);
    expect(longueurCable(c2)).toBeCloseTo(2 + 1.9 + 4.7 + 2 + 1, 9);
    expect(ok(supprimerCable(m2, r.id)).modele.annotations?.cables).toBeUndefined();
    expect(supprimerCable(m2, "k99")).toEqual({ ok: false, erreur: "absent" });
  });

  it("refus motivés : circuit, appareils, même appareil, passage, réserve, coins", () => {
    const s = sejour();
    expect(apercuCable(s.m, saisie(s, { circuit: null }))).toBe("circuit");
    expect(apercuCable(s.m, saisie(s, { depart: "x99" }))).toBe("depart");
    expect(apercuCable(s.m, saisie(s, { arrivee: "x99" }))).toBe("arrivee");
    expect(apercuCable(s.m, saisie(s, { arrivee: s.p1 }))).toBe("meme-appareil");
    expect(apercuCable(s.m, saisie(s, { passage: -0.1 }))).toBe("passage");
    expect(apercuCable(s.m, saisie(s, { passage: 2.5 }))).toBe("passage");
    expect(apercuCable(s.m, saisie(s, { reserve: -1 }))).toBe("reserve");
    expect(apercuCable(s.m, saisie(s, { coins: [{ x: Number.NaN, y: 0 }] }))).toBe("coins");
  });

  it("plafond : sans local, hauteur d'étage ; sans étage ni local, refus « sans-plafond »", () => {
    const s = sejour(false);
    const ap = apercuCable(s.m, saisie(s));
    if (typeof ap === "string") throw new Error(ap);
    expect(ap.plafond).toEqual({ z: 2.8, origine: "etage", depuis: "etage" });
    const sansEtage = { ...s.m, annotations: { ...s.m.annotations!, niveaux: {} } } as Modele;
    expect(apercuCable(sansEtage, saisie(s))).toBe("sans-plafond");
  });

  it("plafond du local : hauteur de l'étage du local quand le local n'en déclare pas", () => {
    const s = sejour();
    const m = ok(modifierLocal(s.m, s.local!, { numero: "1", nom: "Séjour" })).modele;
    const ap = apercuCable(m, saisie(s));
    if (typeof ap === "string") throw new Error(ap);
    expect(ap.plafond.depuis).toBe("depart");
    expect(["etage", "mesuree"]).toContain(ap.plafond.origine);
  });
});

describe("Le câble suit ses appareils (F21, lot 2)", () => {
  it("mur de départ déplacé : le chemin est refait en gardant les coins glissés", () => {
    const s = sejour();
    const r = ok(poserCable(s.m, saisie(s, { coins: [{ x: 3, y: 1 }] }), JAUNE));
    const w = mursDuModele(r.modele).find((x) => x.axe[0]!.y === 0 && x.axe[1]!.y === 0)!;
    const bouge = suivreAppareils(r.modele, suivreMursDeplaces(deplacer(r.modele, [w.occurrence], v3(0, -0.5, 0)).modele));
    const apres = suivreCables(bouge);
    const c = apres.annotations!.cables![r.id]!;
    expect(c.coins).toEqual([{ x: 3, y: 1 }]);
    expect(c.chemin[0]!.y).toBeCloseTo(-0.4, 9);
    expect(suivreCables(apres)).toBe(apres);
  });

  it("appareil retiré : câble gardé avec son dernier chemin, signalé", () => {
    const s = sejour();
    const r = ok(poserCable(s.m, saisie(s), JAUNE));
    const m = ok(retirerAppareil(r.modele, s.p2)).modele;
    expect(cablesSansAppareil(m).map((c) => c.id)).toEqual([r.id]);
    expect(suivreCables(m)).toBe(m);
    expect(cablesSansAppareil(r.modele)).toEqual([]);
  });

  it("appareil visé par un rayon : le plus proche du rayon, à la tolérance près", () => {
    const s = sejour();
    const rayon = { origine: v3(1.2, 3, 0.35), direction: v3(0, -1, 0) };
    expect(appareilSousRayon(s.m, rayon, 0.05)).toBe(s.p1);
    expect(appareilSousRayon(s.m, { origine: v3(1.5, 3, 0.35), direction: v3(0, -1, 0) }, 0.05)).toBeNull();
    // Un appareil caché (étage isolé, mur masqué) ne se vise pas.
    expect(appareilSousRayon(s.m, rayon, 0.05, (a) => a.id !== s.p1)).toBeNull();
  });
});

describe("Outil Tracer les câbles (F21, lot 2)", () => {
  const avec = (m: Modele, circuit: string | null) => {
    const q = partie<EtatCable>(machineTracerCables, m, ",");
    const base = q.ctx;
    q.ctx = () => ({ ...base(), parametresCable: { circuit, couleurBalise: JAUNE } });
    return q;
  };
  const glisse = (genre: "appui" | "glisser" | "relache", x: number, y: number): EvenementOutil => ({ genre, rayon: rayonV(x, y), tolerance: TOLERANCE, ecran: { x: 0, y: 0 } });

  it("clic départ, clic arrivée, coin glissé, « passage ; réserve » au champ Mesures, Entrée : un câble en un pas", () => {
    const s = sejour();
    const p = avec(s.m, s.circuit).jouer(clic(1.2, 0.1), clic(5.9, 2), glisse("appui", 5.9, 0.1), glisse("glisser", 5.9, 1), glisse("relache", 5.9, 1), saisieMesures("0,15 ; 0,50"), touche("Entree"));
    expect(p.operations).toEqual(["Câble électrique"]);
    const [c] = Object.values(p.modele.annotations!.cables!);
    expect(c).toMatchObject({ depart: s.p1, arrivee: s.p2, passage: 0.15, reserve: 0.5, coins: [{ x: 5.9, y: 1 }] });
    expect(p.etat.depart).toBeNull();
  });

  it("sans circuit : refus nommé ; clic dans le vide : refus nommé ; même appareil : refus", () => {
    const s = sejour();
    const sans = avec(s.m, null).jouer(clic(1.2, 0.1), clic(5.9, 2), touche("Entree"));
    expect(sans.operations).toEqual([]);
    expect(sans.etat.erreur).toBe(MOTIFS_ERREUR_CABLE.circuit);
    expect(avec(s.m, s.circuit).jouer(clic(3, 3)).etat.erreur).toBe(ERREUR_CABLE_SANS_APPAREIL);
    expect(avec(s.m, s.circuit).jouer(clic(1.2, 0.1), clic(1.2, 0.1)).etat.erreur).toBe(MOTIFS_ERREUR_CABLE["meme-appareil"]);
    // Appareil caché dans la vue : le clic ne le prend pas.
    const cache = avec(s.m, s.circuit);
    const base = cache.ctx;
    cache.ctx = () => ({ ...base(), parametresCable: { circuit: s.circuit, couleurBalise: JAUNE, visible: (a) => a.id !== s.p1 } });
    expect(cache.jouer(clic(1.2, 0.1)).etat.depart).toBeNull();
  });

  it("Modifier le chemin : le câble rouvert est enregistré en place (un pas), pas dupliqué", () => {
    const s = sejour();
    const r = ok(poserCable(s.m, saisie(s), JAUNE));
    const q = avec(r.modele, s.circuit);
    q.etat = machineTracerCables.configurer!(q.etat, "modifier", r.id, q.ctx()).etat;
    q.etat = machineTracerCables.configurer!(q.etat, "reserve", "1,00", q.ctx()).etat;
    const p = q.jouer(touche("Entree"));
    expect(p.operations).toEqual(["Modifier le chemin du câble"]);
    expect(Object.keys(p.modele.annotations!.cables!)).toEqual([r.id]);
    expect(p.modele.annotations!.cables![r.id]!.reserve).toBe(1);
  });
});
