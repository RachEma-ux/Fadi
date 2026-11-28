/**
 * Cas 4, lot C1, étape 1c (D4-F5-117) : étages répétés liés à un étage courant ; une modification de la source passe aux
 * étages liés en un pas ; une copie modifiée devient une exception locale, listée et réversible ; détacher rompt le lien.
 */
import { describe, expect, it } from "vitest";
import { appliquerDeltaPlanche, differencePlanche, lireModelePlanche } from "./delta.js";
import { detacherEtage, etagesLies, etatLien, lireSaisieRepetition, nomsProposes, repeterEtage, retablirException, synchroniserEtagesLies } from "./etages-repetes.js";
import { type Modele, ajouterRectangle, copier, deplacer, effacerEntites, grouper, modeleVide, rattacherOccurrencesNiveau, renommerOccurrence } from "./geometrie-libre.js";
import { ajouterNiveau, estNiveau, modifierNiveau, objetsDuNiveau, supprimerNiveau } from "./niveaux.js";
import { v3 } from "./vecteur.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};

/** RDC ±0,00 et R+1 +2,85 ; deux objets groupés rattachés à R+1. */
function immeuble(): { m: Modele; rdc: string; r1: string; objets: string[] } {
  const a = ok(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 2.85 }));
  const b = ok(ajouterNiveau(a.modele, { nom: "R+1", altitude: 2.85, hauteur: 2.85 }));
  let m = b.modele;
  const objets: string[] = [];
  for (const x of [0, 5]) {
    const avant = m;
    m = ajouterRectangle(m, v3(x, 0, 2.85), v3(4, 0, 0), v3(0, 3, 0)).modele;
    const g = grouper(m, Object.keys(m.racine.faces).filter((f) => !avant.racine.faces[f]));
    m = g.modele;
    objets.push(g.occurrence);
  }
  m = rattacherOccurrencesNiveau(m, objets, b.id).modele;
  return { m, rdc: a.id, r1: b.id, objets };
}
const z = (m: Modele, o: string): number => m.racine.occurrences[o]!.transformation[11]!;
const copiesDe = (m: Modele, etage: string): Record<string, string> =>
  Object.fromEntries(Object.values(m.racine.occurrences).filter((o) => o.niveau === etage && o.copieDe).map((o) => [o.copieDe!, o.id]));

describe("étages répétés (lot C1, étape 1c)", () => {
  it("répète R+1 trois fois : R+2 à R+4 au pas de 2,85 m, liés, remplis de copies décalées", () => {
    const x = immeuble();
    const r = ok(repeterEtage(x.m, x.r1, { fois: 3, hauteur: 2.85, noms: ["R+2", "R+3", "R+4"] }));
    const m = r.modele;
    const lies = etagesLies(m, x.r1);
    expect(lies.map((n) => [n.nom, n.altitude])).toEqual([["R+2", 5.7], ["R+3", 8.55], ["R+4", 11.4]]);
    expect(lies.every((n) => n.lien?.source === x.r1 && estNiveau(n.id, n))).toBe(true);
    for (const n of lies) {
      const c = copiesDe(m, n.id);
      expect(Object.keys(c).sort()).toEqual([...x.objets].sort());
      for (const o of x.objets) expect(z(m, c[o]!) - z(m, o)).toBeCloseTo(n.altitude - 2.85, 9);
    }
    expect(etatLien(m, x.r1)).toEqual({ genre: "source", lies: 3 });
    expect(etatLien(m, lies[0]!.id)).toMatchObject({ genre: "lie", exceptions: [] });
    expect(etatLien(m, x.rdc)).toEqual({ genre: "aucun" });
    // Le document relu et le delta gardent liens et copies.
    const relu = lireModelePlanche(JSON.parse(JSON.stringify(m)))!;
    expect(relu.annotations?.niveaux).toEqual(m.annotations?.niveaux);
    expect(relu.racine.occurrences).toEqual(m.racine.occurrences);
    expect(appliquerDeltaPlanche(x.m, differencePlanche(x.m, m)!)?.racine.occurrences).toEqual(m.racine.occurrences);
  });

  it("une modification de la source passe aux étages liés, dans le même modèle (un pas)", () => {
    const x = immeuble();
    let m = ok(repeterEtage(x.m, x.r1, { fois: 2, hauteur: 2.85, noms: ["R+2", "R+3"] })).modele;
    const avant = m;
    const bouge = deplacer(m, [x.objets[0]!], v3(1, 0, 0)).modele;
    m = synchroniserEtagesLies(avant, bouge);
    for (const n of etagesLies(m, x.r1)) {
      const c = m.racine.occurrences[copiesDe(m, n.id)[x.objets[0]!]!]!;
      expect(c.transformation[3]).toBeCloseTo(m.racine.occurrences[x.objets[0]!]!.transformation[3]!, 9);
    }
    // Renommer l'objet source : le nom passe aussi.
    const nomme = renommerOccurrence(m, x.objets[1]!, "Mur nord").modele;
    m = synchroniserEtagesLies(m, nomme);
    expect(etagesLies(m, x.r1).every((n) => m.racine.occurrences[copiesDe(m, n.id)[x.objets[1]!]!]!.nom === "Mur nord")).toBe(true);
    // Un objet ajouté à la source est copié ; un objet retiré de la source disparaît des étages liés.
    const detache = rattacherOccurrencesNiveau(m, [x.objets[1]!], null).modele;
    m = synchroniserEtagesLies(m, detache);
    expect(etagesLies(m, x.r1).every((n) => Object.keys(copiesDe(m, n.id)).join() === x.objets[0])).toBe(true);
    // Rien à faire : le même modèle revient.
    expect(synchroniserEtagesLies(m, m)).toBe(m);
  });

  it("une copie modifiée sur un étage lié devient une exception locale, listée et réversible", () => {
    const x = immeuble();
    let m = ok(repeterEtage(x.m, x.r1, { fois: 2, hauteur: 2.85, noms: ["R+2", "R+3"] })).modele;
    const [r2, r3] = etagesLies(m, x.r1);
    const copie = copiesDe(m, r3!.id)[x.objets[0]!]!;
    m = synchroniserEtagesLies(m, deplacer(m, [copie], v3(0, 2, 0)).modele);
    expect(etatLien(m, r3!.id)).toMatchObject({ genre: "lie", exceptions: [x.objets[0]] });
    // La source bouge : R+2 suit, l'exception de R+3 reste où elle est.
    const yException = m.racine.occurrences[copie]!.transformation[7]!;
    m = synchroniserEtagesLies(m, deplacer(m, [x.objets[0]!], v3(0, 0.5, 0)).modele);
    expect(m.racine.occurrences[copie]!.transformation[7]).toBeCloseTo(yException, 9);
    expect(m.racine.occurrences[copiesDe(m, r2!.id)[x.objets[0]!]!]!.transformation[7]).toBeCloseTo(m.racine.occurrences[x.objets[0]!]!.transformation[7]!, 9);
    // Une copie effacée est aussi une exception (elle n'est pas recréée).
    const autre = copiesDe(m, r2!.id)[x.objets[1]!]!;
    m = synchroniserEtagesLies(m, effacerEntites(m, [autre]).modele);
    expect(m.racine.occurrences[autre]).toBeUndefined();
    expect(etatLien(m, r2!.id)).toMatchObject({ exceptions: [x.objets[1]] });
    // Rétablir : la copie revient à l'image de la source.
    // Comme dans la Planche : le suivi passe aussi après « Rétablir » (avant = modèle avec l'exception).
    const avantRetablir = m;
    m = synchroniserEtagesLies(avantRetablir, ok(retablirException(m, r3!.id, x.objets[0]!)).modele);
    expect(etatLien(m, r3!.id)).toMatchObject({ exceptions: [] });
    const c3 = m.racine.occurrences[copiesDe(m, r3!.id)[x.objets[0]!]!]!;
    expect(c3.transformation[7]).toBeCloseTo(m.racine.occurrences[x.objets[0]!]!.transformation[7]!, 9);
    m = ok(retablirException(m, r2!.id, x.objets[1]!)).modele;
    expect(copiesDe(m, r2!.id)[x.objets[1]!]).toBeDefined();
    expect(retablirException(m, r2!.id, x.objets[1]!)).toEqual({ ok: false, erreur: "pas-exception" });
  });

  it("Copier une copie sur un étage lié : le double reste où il est posé, indépendant ; la copie suivie ne bouge pas", () => {
    const x = immeuble();
    let m = ok(repeterEtage(x.m, x.r1, { fois: 1, hauteur: 2.85, noms: ["R+2"] })).modele;
    const [r2] = etagesLies(m, x.r1);
    const copie = copiesDe(m, r2!.id)[x.objets[0]!]!;
    const xCopie = m.racine.occurrences[copie]!.transformation[3]!;
    const avant = m;
    const apres = copier(m, [copie], v3(5, 0, 0)).modele;
    const double = Object.keys(apres.racine.occurrences).find((k) => !avant.racine.occurrences[k])!;
    m = synchroniserEtagesLies(avant, apres);
    expect(m.racine.occurrences[double]!.transformation[3]).toBeCloseTo(xCopie + 5, 9);
    expect(m.racine.occurrences[double]!.copieDe).toBeUndefined();
    expect(m.racine.occurrences[double]!.niveau).toBe(r2!.id);
    expect(copiesDe(m, r2!.id)[x.objets[0]!]).toBe(copie);
    expect(m.racine.occurrences[copie]!.transformation[3]).toBeCloseTo(xCopie, 9);
    expect(etatLien(m, r2!.id)).toMatchObject({ exceptions: [] });
    // La source bouge ensuite : la copie suivie suit, le double reste.
    m = synchroniserEtagesLies(m, deplacer(m, [x.objets[0]!], v3(0, 1, 0)).modele);
    expect(m.racine.occurrences[double]!.transformation[3]).toBeCloseTo(xCopie + 5, 9);
    expect(m.racine.occurrences[copie]!.transformation[7]).toBeCloseTo(m.racine.occurrences[x.objets[0]!]!.transformation[7]!, 9);
  });

  it("une exception dont l'objet source disparaît reste, indépendante, aux suivis suivants", () => {
    const x = immeuble();
    let m = ok(repeterEtage(x.m, x.r1, { fois: 1, hauteur: 2.85, noms: ["R+2"] })).modele;
    const [r2] = etagesLies(m, x.r1);
    const copie = copiesDe(m, r2!.id)[x.objets[0]!]!;
    m = synchroniserEtagesLies(m, deplacer(m, [copie], v3(0, 2, 0)).modele);
    expect(etatLien(m, r2!.id)).toMatchObject({ exceptions: [x.objets[0]] });
    m = synchroniserEtagesLies(m, effacerEntites(m, [x.objets[0]!]).modele);
    expect(m.racine.occurrences[copie]).toBeDefined();
    expect(m.racine.occurrences[copie]!.copieDe).toBeUndefined();
    expect(etatLien(m, r2!.id)).toMatchObject({ exceptions: [] });
    // Une modification sans rapport : l'ancienne exception n'est pas effacée.
    m = synchroniserEtagesLies(m, renommerOccurrence(m, x.objets[1]!, "Mur sud").modele);
    expect(m.racine.occurrences[copie]).toBeDefined();
  });

  it("changer l'altitude d'un étage lié déplace ses copies sans créer d'exception", () => {
    const x = immeuble();
    let m = ok(repeterEtage(x.m, x.r1, { fois: 1, hauteur: 2.85, noms: ["R+2"] })).modele;
    const r2 = etagesLies(m, x.r1)[0]!;
    m = synchroniserEtagesLies(m, ok(modifierNiveau(m, r2.id, { nom: "R+2", altitude: 6, hauteur: 2.85 })).modele);
    expect(etatLien(m, r2.id)).toMatchObject({ exceptions: [] });
    expect(z(m, copiesDe(m, r2.id)[x.objets[0]!]!) - z(m, x.objets[0]!)).toBeCloseTo(6 - 2.85, 9);
  });

  it("détacher rompt le lien sans rien déplacer ; une source supprimée détache ses étages", () => {
    const x = immeuble();
    let m = ok(repeterEtage(x.m, x.r1, { fois: 2, hauteur: 2.85, noms: ["R+2", "R+3"] })).modele;
    const [r2, r3] = etagesLies(m, x.r1);
    const avant = JSON.stringify(objetsDuNiveau(m, r2!.id).map((o) => m.racine.occurrences[o]!.transformation));
    m = ok(detacherEtage(m, r2!.id)).modele;
    expect(m.annotations!.niveaux![r2!.id]!.lien).toBeUndefined();
    expect(Object.keys(copiesDe(m, r2!.id))).toEqual([]);
    expect(JSON.stringify(objetsDuNiveau(m, r2!.id).map((o) => m.racine.occurrences[o]!.transformation))).toBe(avant);
    expect(detacherEtage(m, r2!.id)).toEqual({ ok: false, erreur: "pas-lie" });
    // La source disparaît : R+3 est détaché, ses objets restent.
    const nb = objetsDuNiveau(m, r3!.id).length;
    m = synchroniserEtagesLies(m, ok(supprimerNiveau(m, x.r1)).modele);
    expect(m.annotations!.niveaux![r3!.id]!.lien).toBeUndefined();
    expect(objetsDuNiveau(m, r3!.id).length).toBe(nb);
    expect(Object.values(m.racine.occurrences).some((o) => o.copieDe)).toBe(false);
  });

  it("refus nommés ; saisie ; noms proposés", () => {
    const x = immeuble();
    expect(repeterEtage(x.m, "n999", { fois: 1, hauteur: 2.85, noms: ["R+2"] })).toEqual({ ok: false, erreur: "source" });
    expect(repeterEtage(x.m, x.r1, { fois: 2, hauteur: 2.85, noms: ["R+2"] })).toEqual({ ok: false, erreur: "noms" });
    expect(repeterEtage(x.m, x.r1, { fois: 1, hauteur: 2.85, noms: ["rdc"] })).toEqual({ ok: false, erreur: "nom-pris" });
    expect(repeterEtage(x.m, x.rdc, { fois: 1, hauteur: 2.85, noms: ["R+9"] })).toEqual({ ok: false, erreur: "occupe" });
    expect(repeterEtage(x.m, x.r1, { fois: 0, hauteur: 2.85, noms: [] })).toEqual({ ok: false, erreur: "fois" });
    const m = ok(repeterEtage(x.m, x.r1, { fois: 1, hauteur: 2.85, noms: ["R+2"] })).modele;
    expect(repeterEtage(m, etagesLies(m, x.r1)[0]!.id, { fois: 1, hauteur: 2.85, noms: ["R+3"] })).toEqual({ ok: false, erreur: "source-liee" });
    expect(lireSaisieRepetition({ fois: "3 fois", hauteur: "2,85 m", noms: "R+2, R+3, R+4" })).toEqual({ valeurs: { fois: 3, hauteur: 2.85, noms: ["R+2", "R+3", "R+4"] } });
    expect(lireSaisieRepetition({ fois: "2", hauteur: "2,85", noms: "R+2" })).toEqual({ erreur: "noms" });
    expect(lireSaisieRepetition({ fois: "x", hauteur: "2,85", noms: "" })).toEqual({ erreur: "fois" });
    expect(nomsProposes(x.m, x.r1, 3)).toEqual(["R+2", "R+3", "R+4"]);
    expect(nomsProposes(x.m, x.rdc, 1)).toEqual(["R+1"]);
    expect(estNiveau("n1", { id: "n1", nom: "A", altitude: 0, hauteur: 3, lien: { source: "n1" } })).toBe(false);
  });
});
