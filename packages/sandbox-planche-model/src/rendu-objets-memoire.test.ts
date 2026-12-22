/**
 * Mémoire du rendu des objets de la racine (`geometrieVisible`) et des lectures de dalle (`tableauLocaux`) : le résultat
 * est toujours celui d'un calcul fait de zéro, et seul ce qui a changé est refait.
 */
import { describe, expect, it } from "vitest";
import { type Modele, ajouterRectangle, deplacer, grouper, modeleVide, modifierAnnotations, peindreOccurrences, pousserTirer } from "./geometrie-libre.js";
import { geometrieVisible, type OptionsGeometrieVisible } from "./inference.js";
import { creerBalisesPhase, classerSelection } from "./balises-l4.js";
import { v3 } from "./vecteur.js";

/** Le même dessin, sans aucun objet partagé avec l'original : rien ne peut venir de la mémoire. */
const neuf = (m: Modele): Modele => structuredClone(m) as Modele;

function boite(m: Modele, x: number, y: number, h = 2.5): { modele: Modele; occ: string } {
  const r = ajouterRectangle(m, v3(x, y, 0), v3(1, 0, 0), v3(0, 0.2, 0)).modele;
  const f = Object.keys(r.racine.faces).find((k) => !m.racine.faces[k])!;
  const p = pousserTirer(r, f, h).modele;
  const g = grouper(p, Object.keys(p.racine.faces).filter((k) => !m.racine.faces[k]));
  return { modele: g.modele, occ: g.occurrence };
}

function dessin(): { modele: Modele; occs: string[] } {
  let m = modeleVide();
  const occs: string[] = [];
  for (let i = 0; i < 5; i++) {
    const b = boite(m, i * 2, 0);
    m = b.modele;
    occs.push(b.occ);
  }
  return { modele: m, occs };
}

const OPTIONS: readonly OptionsGeometrieVisible[] = [{}, { avecCheminsOccurrences: true }, { etat: "projete" }, { sourcesDxf: true, avecCheminsOccurrences: true }];

function memeQueDeZero(m: Modele): void {
  for (const o of OPTIONS) expect(geometrieVisible(m, o)).toEqual(geometrieVisible(neuf(m), o));
}

describe("mémoire du rendu des objets de la racine", () => {
  it("déplacer un objet ne refait que lui ; le rendu est celui d'un calcul de zéro", () => {
    const { modele, occs } = dessin();
    memeQueDeZero(modele);
    const avant = geometrieVisible(modele, { avecCheminsOccurrences: true });
    const apres = deplacer(modele, [occs[2]!], { x: 0, y: 0.7, z: 0 }).modele;
    memeQueDeZero(apres);
    const g = geometrieVisible(apres, { avecCheminsOccurrences: true });
    const de = (x: typeof g, occ: string) => x.faces.filter((f) => f.cheminOccurrence?.[0] === occ);
    // Les objets inchangés sont relus tels quels, l'objet déplacé est refait.
    expect(de(g, occs[0]!)[0]).toBe(de(avant, occs[0]!)[0]);
    expect(de(g, occs[2]!)[0]).not.toBe(de(avant, occs[2]!)[0]);
    expect(de(g, occs[2]!)[0]!.exterieur[0]!.y).toBeCloseTo(de(avant, occs[2]!)[0]!.exterieur[0]!.y + 0.7, 9);
  });

  it("une matière, une balise masquée ou verrouillée, l'état affiché : jamais un rendu d'avant", () => {
    const { modele, occs } = dessin();
    memeQueDeZero(modele);
    const peint = modifierAnnotations(modele, (a) => {
      a.materiaux["mat1"] = { id: "mat1", nom: "Brique", couleur: "#aa5533" } as never;
    }).modele;
    const p = peindreOccurrences(peint, [occs[1]!], "mat1").modele;
    memeQueDeZero(p);
    expect(geometrieVisible(p).faces.some((f) => f.materiau === "mat1")).toBe(true);
    const ph = creerBalisesPhase(p, { existant: "#111111", demolir: "#222222", projete: "#333333" });
    const classe = classerSelection(ph.modele, [occs[3]!], ph.extra.demolir).modele;
    memeQueDeZero(classe);
    const masque = modifierAnnotations(classe, (a) => {
      a.balises[ph.extra.demolir] = { ...a.balises[ph.extra.demolir]!, visible: false };
    }).modele;
    memeQueDeZero(masque);
    expect(geometrieVisible(masque).faces.length).toBeLessThan(geometrieVisible(classe).faces.length);
    const verrou = modifierAnnotations(classe, (a) => {
      a.balises[ph.extra.demolir] = { ...a.balises[ph.extra.demolir]!, verrouillee: true };
    }).modele;
    memeQueDeZero(verrou);
    expect(geometrieVisible(verrou).faces.some((f) => f.verrouillee)).toBe(true);
    // Retour à l'état d'avant (annulation) : même rendu que de zéro.
    memeQueDeZero(classe);
  });

  it("un contenu d'objet changé (pousser une face dans le groupe) est refait", () => {
    const { modele, occs } = dessin();
    memeQueDeZero(modele);
    const def = modele.racine.occurrences[occs[4]!]!.definition;
    const face = Object.values(modele.definitions[def]!.contenu.faces).find((f) => Math.abs(f.normale.z - 1) < 1e-9)!;
    const pousse = pousserTirer(modele, face.id, 0.5, { dans: occs[4]! }).modele;
    memeQueDeZero(pousse);
  });
});
