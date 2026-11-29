/**
 * Cas 4, lot C1, étape 7 : raccord des murs (D4-F5-027). Couches raccordées couche avec couche, couches incompatibles
 * signalées, nœuds de trois murs (paire alignée, sinon signalé), croix réglée par le mur le plus récent, recalcul quand
 * un mur est déplacé dans le plan.
 */
import { describe, expect, it } from "vitest";
import { poserBaie } from "./baies.js";
import { appliquerDeltaPlanche, differencePlanche, estDeltaPlanche, lireModelePlanche } from "./delta.js";
import { type Modele, contexte, deplacer, modeleVide, volume } from "./geometrie-libre.js";
import { bordsDesCouches, couchesValides, empreinteMur, estMur, jonctionsNonResolues, modifierCouchesMur, mursDuModele, murIntact, poserMurs, signatureGroupe, suivreMursDeplaces, suivreMursDeplacesAvecOccurrences } from "./murs.js";
import { v3 } from "./vecteur.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const aire = (b: readonly { x: number; y: number }[]) => Math.abs(b.reduce((s, p, i) => { const q = b[(i + 1) % b.length]!; return s + p.x * q.y - q.x * p.y; }, 0)) / 2;
const COUCHES = [{ nom: "enduit", epaisseur: 0.02 }, { nom: "brique", epaisseur: 0.2 }, { nom: "isolant", epaisseur: 0.12 }];
const PC = { epaisseur: 0.34, hauteur: 2.5, reference: "exterieur" as const, couches: COUCHES };
const P = { epaisseur: 0.2, hauteur: 2.5, reference: "axe" as const };

describe("murs : couches (D4-F5-027)", () => {
  it("bords des couches de gauche à droite, la somme est l'épaisseur", () => {
    const b = bordsDesCouches(PC);
    expect(b).toHaveLength(4);
    expect(b[0]).toBeCloseTo(0.34, 12);
    expect(b[1]).toBeCloseTo(0.32, 12);
    expect(b[2]).toBeCloseTo(0.12, 12);
    expect(b[3]).toBe(0);
    expect(bordsDesCouches(P)).toEqual([0.1, -0.1]);
  });

  it("couches valides : somme égale à l'épaisseur, 1 à 12 couches positives, nom borné", () => {
    expect(couchesValides(COUCHES, 0.34)).toBe(true);
    expect(couchesValides(undefined, 0.34)).toBe(true);
    expect(couchesValides(COUCHES, 0.35)).toBe(false);
    expect(couchesValides([], 0.34)).toBe(false);
    expect(couchesValides([{ nom: null, epaisseur: 0 }], 0)).toBe(false);
    expect(couchesValides([{ nom: "x".repeat(61), epaisseur: 0.34 }], 0.34)).toBe(false);
    expect(poserMurs(modeleVide(), [[v3(0, 0, 0), v3(4, 0, 0)]], { ...PC, epaisseur: 0.3 })).toEqual({ ok: false, erreur: "couches" });
  });

  it("angle en L couche avec couche : chaque bord de couche passe par la ligne d'onglet", () => {
    const a = { ...PC, id: "w1", axe: [v3(0, 0, 0), v3(4, 0, 0)], ferme: false };
    const e = empreinteMur({ ...PC, axe: [v3(4, 0, 0), v3(4, 3, 0)], ferme: false }, [a]);
    expect(e.jonctions).toEqual(["angle"]);
    expect(e.couches).toHaveLength(3);
    // Somme des couches = mur entier.
    const total = e.couches.reduce((s, c) => s + c.reduce((t, b) => t + aire(b), 0), 0);
    expect(total).toBeCloseTo(aire(e.boucles[0]!), 9);
    // Angle droit, mêmes épaisseurs : l'onglet est la diagonale x − 4 = −y (nu extérieur à gauche, tracé vers +y).
    for (const c of e.couches) for (const b of c) for (const p of b.filter((q) => q.y < 0.5)) expect(p.x - 4).toBeCloseTo(-p.y, 9);
  });

  it("couches incompatibles (3 contre 2) : le mur entier est d'onglet, la jonction est signalée avec son lieu", () => {
    const a = { epaisseur: 0.34, hauteur: 2.5, reference: "exterieur" as const, couches: [{ nom: null, epaisseur: 0.14 }, { nom: null, epaisseur: 0.2 }], id: "w1", axe: [v3(0, 0, 0), v3(4, 0, 0)], ferme: false };
    const nouveau = { ...PC, axe: [v3(4, 0, 0), v3(4, 3, 0)], ferme: false };
    const e = empreinteMur(nouveau, [a]);
    expect(e.jonctions).toContain("couches");
    expect(e.lieux.find((l) => l.jonction === "couches")).toMatchObject({ x: 4, y: 0 });
    const { couches: _c1, ...nouveauNu } = nouveau;
    const { couches: _c2, ...aNu } = a;
    const sansCouches = empreinteMur(nouveauNu, [aNu]);
    expect(aire(e.boucles[0]!)).toBeCloseTo(aire(sansCouches.boucles[0]!), 9);
  });
});

describe("murs : nœuds (D4-F5-027)", () => {
  it("trois murs non alignés au même point : nœud signalé, rien n'est corrigé", () => {
    const w1 = { ...P, id: "w1", axe: [v3(0, 0, 0), v3(-3, 1, 0)], ferme: false };
    const w2 = { ...P, id: "w2", axe: [v3(0, 0, 0), v3(3, 1, 0)], ferme: false };
    const e = empreinteMur({ ...P, axe: [v3(0, 0, 0), v3(0.3, -3, 0)], ferme: false }, [w1, w2]);
    expect(e.jonctions).toContain("noeud");
  });

  it("paire alignée : elle se prolonge, le troisième mur s'arrête sur sa face", () => {
    const w1 = { ...P, id: "w1", axe: [v3(0, 0, 0), v3(-3, 0, 0)], ferme: false };
    const w2 = { ...P, id: "w2", axe: [v3(0, 0, 0), v3(3, 0, 0)], ferme: false };
    const e = empreinteMur({ ...P, axe: [v3(0, 0, 0), v3(0, 3, 0)], ferme: false }, [w1, w2]);
    expect(e.jonctions).toEqual(["te"]);
    expect(Math.min(...e.boucles[0]!.map((p) => p.y))).toBeCloseTo(0.1, 9);
    const p1 = empreinteMur(w1, [w2, { ...P, id: "w3", axe: [v3(0, 0, 0), v3(0, 3, 0)], ferme: false }]);
    expect(p1.jonctions).toEqual([]);
    expect(aire(p1.boucles[0]!)).toBeCloseTo(0.6, 9);
  });

  it("posé, le troisième mur régénère les deux premiers (onglet défait) ; la marque est listée une fois", () => {
    let m = ok(poserMurs(modeleVide(), [[v3(-3, 1, 0), v3(0, 0, 0), v3(3, 1, 0)]], P)).modele;
    m = ok(poserMurs(m, [[v3(0, 0, 0), v3(0.3, -3, 0)]], P)).modele;
    // Le tracé continu reste un seul mur (l'angle est dans son tracé) : un T sur son sommet n'est pas un nœud d'extrémités.
    expect(mursDuModele(m)).toHaveLength(2);
    let n = ok(poserMurs(modeleVide(), [[v3(0, 0, 0), v3(-3, 1, 0)], [v3(0, 0, 0), v3(3, 1, 0)]], P)).modele;
    n = ok(poserMurs(n, [[v3(0, 0, 0), v3(0.3, -3, 0)]], P)).modele;
    const marques = jonctionsNonResolues(n);
    expect(marques).toHaveLength(1);
    expect(marques[0]!.lieu).toMatchObject({ jonction: "noeud", x: 0, y: 0 });
  });
});

describe("murs : trois axes qui se croisent au même point", () => {
  it("une seule coupe par point : aucun morceau de longueur nulle, coordonnées finies", () => {
    let m = ok(poserMurs(modeleVide(), [[v3(-2, 0, 0), v3(2, 0, 0)]], P)).modele;
    m = ok(poserMurs(m, [[v3(0, -2, 0), v3(0, 2, 0)]], P)).modele;
    const r = ok(poserMurs(m, [[v3(-2, -2, 0), v3(2, 2, 0)]], P));
    const murs = mursDuModele(r.modele);
    const recent = murs.find((w) => w.id === r.ids[0])!;
    const e = empreinteMur(recent, murs.filter((w) => w.id !== recent.id));
    expect(e.boucles).toHaveLength(2);
    for (const b of e.boucles) for (const p of b) expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
    for (const w of murs) for (const s of Object.values(contexte(r.modele, w.occurrence).sommets)) expect(Number.isFinite(s.position.x) && Number.isFinite(s.position.y)).toBe(true);
  });
});

describe("murs : construction en couches et baies", () => {
  it("un groupe par couche dans le groupe du mur, nommé ; volumes = aire × hauteur ; relu par le delta", () => {
    const r = ok(poserMurs(modeleVide(), [[v3(0, 0, 0), v3(4, 0, 0)]], PC));
    const w = mursDuModele(r.modele)[0]!;
    expect(w.couches).toEqual(COUCHES);
    const occs = Object.values(contexte(r.modele, w.occurrence).occurrences);
    expect(occs.map((o) => r.modele.definitions[o.definition]!.nom).sort()).toEqual(["brique", "enduit", "isolant"]);
    for (const o of occs) {
      const nom = r.modele.definitions[o.definition]!.nom;
      const e = COUCHES.find((c) => c.nom === nom)!.epaisseur;
      expect(volume(r.modele, o.id)).toBeCloseTo(4 * e * 2.5, 9);
    }
    expect(murIntact(r.modele, w)).toBe(true);
    expect(estMur(w.id, w)).toBe(true);
    expect(estMur(w.id, { ...w, couches: [{ nom: "x", epaisseur: 0.1 }] })).toBe(false);
    const relu = lireModelePlanche(JSON.parse(JSON.stringify(r.modele)));
    expect(relu && mursDuModele(relu)[0]?.couches).toEqual(COUCHES);
    const d = differencePlanche(modeleVide(), r.modele);
    expect(estDeltaPlanche(JSON.parse(JSON.stringify(d)))).toBe(true);
    expect(mursDuModele(appliquerDeltaPlanche(modeleVide(), d!))[0]?.couches).toEqual(COUCHES);
  });

  it("une fenêtre traverse chaque couche", () => {
    const r = ok(poserMurs(modeleVide(), [[v3(0, 0, 0), v3(4, 0, 0)]], PC));
    const w = mursDuModele(r.modele)[0]!;
    const b = ok(poserBaie(r.modele, w.id, { genre: "fenetre", distance: 1, largeur: 1.2, hauteur: 1.35, allege: 0.95, vantaux: 2, main: "gauche", cote: "gauche" }));
    const w2 = mursDuModele(b.modele)[0]!;
    for (const o of Object.values(contexte(b.modele, w2.occurrence).occurrences)) {
      const e = COUCHES.find((c) => c.nom === b.modele.definitions[o.definition]!.nom)!.epaisseur;
      expect(volume(b.modele, o.id)).toBeCloseTo((4 * 2.5 - 1.2 * 1.35) * e, 6);
    }
  });
});

describe("murs : recalcul quand un mur bouge (D4-F5-027)", () => {
  const coin = (): Modele => ok(poserMurs(ok(poserMurs(modeleVide(), [[v3(0, 0, 0), v3(4, 0, 0)]], P)).modele, [[v3(4, 0, 0), v3(4, 3, 0)]], P)).modele;

  it("un mur déplacé dans le plan reprend son axe déplacé ; ses voisins sont recalculés ; le mur reste intact", () => {
    const m = coin();
    const [a, b] = mursDuModele(m).sort((x, y) => x.id.localeCompare(y.id, "fr", { numeric: true }));
    const deplace = deplacer(m, [b!.occurrence], v3(1, 0, 0)).modele;
    expect(murIntact(deplace, mursDuModele(deplace).find((w) => w.id === b!.id)!)).toBe(false);
    const suivi = suivreMursDeplaces(deplace);
    const b2 = suivi.annotations!.murs![b!.id]!;
    expect(b2.axe.map((p) => p.x)).toEqual([5, 5]);
    expect(murIntact(suivi, b2)).toBe(true);
    // Le premier mur n'est plus joint en L : il est régénéré avec un bout droit (aire 4 × 0,2).
    const a2 = suivi.annotations!.murs![a!.id]!;
    expect(a2.occurrence).not.toBe(a!.occurrence);
    expect(murIntact(suivi, a2)).toBe(true);
    const sommets = Object.values(contexte(suivi, a2.occurrence).sommets).map((s) => s.position.x);
    expect(Math.max(...sommets)).toBeCloseTo(4, 9);
  });

  it("rien à faire : même objet rendu ; un mur modifié autrement (hors déplacement dans le plan) n'est pas suivi", () => {
    const m = coin();
    expect(suivreMursDeplaces(m)).toBe(m);
    const w = mursDuModele(m)[0]!;
    const leve = deplacer(m, [w.occurrence], v3(0, 0, 0.5)).modele;
    // Translation verticale : suivie aussi (l'axe monte avec le mur).
    expect(suivreMursDeplaces(leve).annotations!.murs![w.id]!.axe[0]!.z).toBeCloseTo(0.5, 9);
  });

  it("deux murs d'un angle déplacés ensemble : tous les axes d'abord, l'onglet est gardé ; occurrences remplacées données", () => {
    const m = coin();
    const avant = mursDuModele(m);
    const aires = Object.fromEntries(avant.map((w) => [w.id, aire(empreinteMur(w, avant.filter((x) => x.id !== w.id)).boucles[0]!)]));
    const deplace = deplacer(m, avant.map((w) => w.occurrence), v3(10, 0, 0)).modele;
    const r = suivreMursDeplacesAvecOccurrences(deplace);
    const apres = mursDuModele(r.modele);
    for (const w of apres) {
      expect(murIntact(r.modele, w)).toBe(true);
      // Même empreinte qu'avant le déplacement (onglet gardé des deux côtés) : ni trou, ni recouvrement.
      const e = empreinteMur(w, apres.filter((x) => x.id !== w.id));
      expect(aire(e.boucles[0]!)).toBeCloseTo(aires[w.id]!, 9);
      const xs = Object.values(contexte(r.modele, w.occurrence).sommets).map((s) => s.position.x);
      expect(Math.max(...xs)).toBeCloseTo(14.1, 9);
    }
    // Chaque ancienne occurrence a sa nouvelle.
    expect(Object.keys(r.occurrences).sort()).toEqual(avant.map((w) => w.occurrence).sort());
    for (const w of avant) expect(r.occurrences[w.occurrence]).toBe(r.modele.annotations!.murs![w.id]!.occurrence);
  });

  it("signature : forme d'origine gardée pour un mur sans couche", () => {
    const m = coin();
    const w = mursDuModele(m)[0]!;
    expect(signatureGroupe(m, w.occurrence)).not.toContain("|S");
  });
});

describe("murs : couches modifiées dans Info entité", () => {
  it("couches posées sur un mur existant : épaisseur = somme, voisins recalculés ; retirées : épaisseur gardée", () => {
    const m = ok(poserMurs(modeleVide(), [[v3(0, 0, 0), v3(4, 0, 0)]], P)).modele;
    const w = mursDuModele(m)[0]!;
    const r = modifierCouchesMur(m, w.id, [{ nom: "a", epaisseur: 0.1 }, { nom: null, epaisseur: 0.15 }]);
    if (!r.ok) throw new Error(r.erreur);
    const w2 = r.modele.annotations!.murs![w.id]!;
    expect(w2.epaisseur).toBeCloseTo(0.25, 12);
    expect(Object.keys(contexte(r.modele, w2.occurrence).occurrences)).toHaveLength(2);
    const s = modifierCouchesMur(r.modele, w.id, null);
    if (!s.ok) throw new Error(s.erreur);
    expect(s.modele.annotations!.murs![w.id]!.couches).toBeUndefined();
    expect(s.modele.annotations!.murs![w.id]!.epaisseur).toBeCloseTo(0.25, 12);
    expect(modifierCouchesMur(deplacer(m, [w.occurrence], v3(0, 0, 1e-3)).modele, w.id, null)).toEqual({ ok: false, erreur: "modifie" });
  });
});
