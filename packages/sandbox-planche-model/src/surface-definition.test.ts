import { describe, expect, it } from "vitest";
import { poserBaie } from "./baies.js";
import { csvChiffragePublication } from "./chiffrage-sorties.js";
import { lignesChiffrables, surfaceAncienneRegle } from "./chiffrage.js";
import { modifierDalle, poserDalle, surfaceDalle } from "./dalles.js";
import {
  ajouterRectangle, copier, deplacer, deplacerVersContexte, grouper, grouperVide, identifierOccurrencesIfc, modeleVide, pousserTirer,
  transformer, echelle, type Id, type Modele,
} from "./geometrie-libre.js";
import { poserMenuiserie } from "./menuiseries-generees.js";
import { surfaceClassee } from "./metre-classe.js";
import { inventorierOccurrencesMetrees } from "./metres.js";
import { poserMurs } from "./murs.js";
import { REGLE_SURFACE, VIDES_IFC_LUS } from "./surface-definition.js";
import { poserToiture, surfaceRampante } from "./toitures.js";
import { v3 } from "./vecteur.js";

function ok<T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> {
  if (!r.ok) throw Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
}
function objet(m: Modele, id: Id) {
  const inv = ok(inventorierOccurrencesMetrees(m, { portee: "tout" }));
  const o = inv.objets.find((x) => x.chemin.at(-1) === id);
  if (!o) throw Error(id);
  return o;
}
const surface = (m: Modele, id: Id) => surfaceClassee(objet(m, id));
const contour = [v3(0, 0, 0), v3(6, 0, 0), v3(6, 4, 0), v3(0, 4, 0)];
const tremie = [v3(1, 1, 0), v3(3, 1, 0), v3(3, 2, 0), v3(1, 2, 0)];
const dalle = () => {
  const r = ok(poserDalle(modeleVide(), contour, [tremie], { epaisseur: 0.2, usage: "plancher", decalage: 0 }, null));
  return { m: r.modele, d: Object.values(r.modele.annotations!.dalles!)[0]! };
};
function boite(m: Modele, l: number, p: number, h: number) {
  const f = ajouterRectangle(m, v3(0, 0, 0), v3(l, 0, 0), v3(0, p, 0)).modele;
  const s = pousserTirer(f, Object.keys(f.racine.faces)[0]!, h).modele;
  return grouper(s, Object.keys(s.racine.faces), { nom: "Boîte" });
}
const GUID = "0HsV_yqw5ZwNlRhZDXWa6d";
const importe = (classe: string, m: Modele, id: Id) => identifierOccurrencesIfc(m, { [id]: { classe, globalId: GUID } }).modele;
const videsLus = (m: Modele, id: Id): Modele => ({ ...m, racine: { ...m.racine, occurrences: { ...m.racine.occurrences,
  [id]: { ...m.racine.occurrences[id]!, donnees: { ifc: { vides: VIDES_IFC_LUS } } } } } });

describe("surface par définition", () => {
  it("dalle : le dessus seulement, trémie déduite, égal à surfaceDalle ; toutes les faces restent la somme brute", () => {
    const { m, d } = dalle();
    expect(surfaceDalle(d)).toBe(22);
    expect(surface(m, d.occurrence)).toEqual({ quantite: 22 });
    // Dessus et dessous 44, rives 20 × 0,2 et bords de trémie 6 × 0,2.
    expect(objet(m, d.occurrence).faces).toBeCloseTo(49.2, 9);
  });

  it("dalle déplacée, rangée dans un groupe ou modifiée : sa surface suit ; mise à l'échelle en plan : la surface réelle", () => {
    const { m, d } = dalle();
    const loin = deplacer(m, [d.occurrence], v3(3, 2, 1)).modele;
    expect(surface(loin, d.occurrence)).toEqual({ quantite: 22 });
    const g = grouperVide(loin);
    expect(surface(deplacerVersContexte(g.modele, [d.occurrence], g.occurrence).modele, d.occurrence)).toEqual({ quantite: 22 });
    const pleine = ok(modifierDalle(m, d.id, { tremies: [] })).modele;
    expect(surface(pleine, pleine.annotations!.dalles![d.id]!.occurrence)).toEqual({ quantite: 24 });
    expect(surface(transformer(m, [d.occurrence], echelle(v3(0, 0, 0), v3(2, 1, 1))).modele, d.occurrence)).toEqual({ quantite: 44 });
  });

  it("toiture : plate, le dessus ; en pente, la surface rampante", () => {
    for (const [type, pente] of [["plate", null], ["deux-pans", 30]] as const) {
      const m = ok(poserToiture(modeleVide(), contour, { type, pente, epaisseur: 0.3, decalage: 0 }, null)).modele;
      const t = Object.values(m.annotations!.toitures!)[0]!;
      expect(surface(m, t.occurrence).quantite).toBeCloseTo(surfaceRampante(t)!, 9);
    }
  });

  it("menuiserie : la baie, largeur × hauteur ; mur : jamais une surface sans qualification", () => {
    const w = ok(poserMurs(modeleVide(), [[v3(0, 0, 0), v3(5, 0, 0)]], { epaisseur: 0.3, hauteur: 2.7, reference: "axe" }));
    const id = w.ids[0]!;
    const b = ok(poserBaie(w.modele, id, { genre: "fenetre", distance: 1, largeur: 1, hauteur: 1.25, allege: 0.95, vantaux: 1, main: "gauche", cote: "gauche" }));
    const m = ok(poserMenuiserie(b.modele, id, b.id, { dormant: 0.07, profondeur: 0.07, ouvrant: 0.06, vitrage: 0.024,
      seuil: 0.02, pose: "tableau", decalage: 0.1, colonnes: 2, rangees: 3, petitBois: 0.03 })).modele;
    expect(surface(m, Object.values(m.annotations!.menuiseriesGenerees!)[0]!.occurrence)).toEqual({ quantite: 1.25 });
    expect(surface(m, m.annotations!.murs![id]!.occurrence)).toEqual({ quantite: null, motif: "surface-mur-non-qualifiee" });
  });

  it("solide sans classe : aucune surface définie, sa somme des faces ne se chiffre pas", () => {
    const g = boite(modeleVide(), 2, 1, 1);
    expect(objet(g.modele, g.occurrence).faces).toBeCloseTo(10, 9);
    expect(surface(g.modele, g.occurrence)).toEqual({ quantite: null, motif: "definition-absente" });
    const [ligne] = lignesChiffrables(g.modele, "metres")!;
    expect(ligne).toMatchObject({ motifsQuantite: ["definition-absente"] });
    expect(ligne!.grandeurs).toContainEqual({ unite: "m²", quantite: null });
    expect(ligne!.grandeurs).toContainEqual({ unite: "m³", quantite: "2" });
  });

  it("chiffrage des métrés : deux dalles copiées comptent deux dessus", () => {
    const { m, d } = dalle();
    const deux = copier(m, [d.occurrence], v3(10, 0, 0)).modele;
    const [ligne] = lignesChiffrables(deux, "metres")!;
    expect(ligne!.grandeurs).toContainEqual({ unite: "pièce", quantite: "2" });
    expect(ligne!.grandeurs).toContainEqual({ unite: "m²", quantite: "44" });
  });
});

describe("surface d'un objet importé d'IFC", () => {
  it("dalle : non évaluée tant que l'import n'atteste pas ses vides ; ensuite, la surface de la dalle native, dite calculée sur l'objet importé", () => {
    const { m, d } = dalle();
    const { dalles: _native, ...annotations } = m.annotations!;
    const seule = importe("IfcSlab", { ...m, annotations: annotations as NonNullable<Modele["annotations"]> }, d.occurrence);
    expect(surface(seule, d.occurrence)).toEqual({ quantite: null, motif: "vides-non-lus" });
    expect(surface(videsLus(seule, d.occurrence), d.occurrence)).toEqual({ quantite: 22, surImport: true });
  });

  it("dalle aux vides non percés ou lue en partie : sa surface se tait, même attestée, comme son volume", () => {
    const { m, d } = dalle();
    const { dalles: _native, ...annotations } = m.annotations!;
    const lue = videsLus(importe("IfcSlab", { ...m, annotations: annotations as NonNullable<Modele["annotations"]> }, d.occurrence), d.occurrence);
    const definition = lue.racine.occurrences[d.occurrence]!.definition;
    for (const ifc of [{ decoupesNonFaites: 1 }, { enPartie: true }]) {
      const recue = { ...lue, definitions: { ...lue.definitions, [definition]: { ...lue.definitions[definition]!, donnees: { ifc } } } } as Modele;
      expect(surface(recue, d.occurrence)).toEqual({ quantite: null, motif: "vides-non-lus" });
      expect(objet(recue, d.occurrence).volume).toBeNull();
    }
  });

  it("objet plan lu en partie, sans classe : ni sa surface ni celle du groupe qui le contient", () => {
    const f = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(2, 0, 0), v3(0, 1, 0)).modele;
    const g = grouper(f, Object.keys(f.racine.faces), { nom: "Plan", genre: "composant" });
    const h = grouper(g.modele, [g.occurrence], { nom: "Autour", genre: "composant" });
    expect(surface(h.modele, h.occurrence)).toEqual({ quantite: 2 });
    const definition = g.modele.racine.occurrences[g.occurrence]!.definition;
    const recu = { ...h.modele, definitions: { ...h.modele.definitions, [definition]: { ...h.modele.definitions[definition]!, donnees: { ifc: { enPartie: true } } } } } as Modele;
    expect(surface(recu, g.occurrence)).toEqual({ quantite: null, motif: "vides-non-lus" });
    expect(surface(recu, h.occurrence).quantite).toBeNull();
  });

  it("dalle à ressaut ou inclinée : non évaluée, jamais approchée", () => {
    const g = boite(modeleVide(), 4, 3, 0.2);
    const incline = transformer(videsLus(importe("IfcSlab", g.modele, g.occurrence), g.occurrence), [g.occurrence], [1, 0, 0, 0, 0, Math.cos(0.1), -Math.sin(0.1), 0, 0, Math.sin(0.1), Math.cos(0.1), 0, 0, 0, 0, 1]).modele;
    expect(surface(incline, g.occurrence)).toEqual({ quantite: null, motif: "geometrie-modifiee" });
  });

  it.each([["IfcWall", "surface-mur-non-qualifiee"], ["IfcStair", "definition-absente"], ["IfcColumn", "definition-absente"],
    ["IfcBuildingElementProxy", "definition-absente"], ["IfcDoor", "definition-absente"]])("%s sans définition : %s", (classe, motif) => {
    const g = boite(modeleVide(), 1, 0.2, 2);
    expect(surface(importe(classe, g.modele, g.occurrence), g.occurrence)).toEqual({ quantite: null, motif });
  });
});

it("une publication d'avant la règle garde ses chiffres et le signale", () => {
  const poste = { genre: "metres", libelle: "Dalle", lot: "GO", unite: "m²", quantite: "49.2", code: "D", prixUnitaire: "10",
    sourcePrix: "Témoin", montant: "492", motif: null } as const;
  expect(surfaceAncienneRegle("metres", undefined, [poste])).toBe(true);
  expect(surfaceAncienneRegle("metres", REGLE_SURFACE, [poste])).toBe(false);
  expect(surfaceAncienneRegle("locaux", undefined, [poste])).toBe(false);
  expect(surfaceAncienneRegle("metres", undefined, [{ ...poste, unite: "m³" }])).toBe(false);
  const calcul = { postes: [poste], lots: [], coefficient: null, sousTotal: "492", total: "492", evalues: 1, nombre: 1 };
  const publication = { id: "1", portee: "metres", bordereau: "1", empreinteBordereau: "x", devise: "CHF", date: "2026-12-20", calcul } as const;
  expect(csvChiffragePublication(publication)).toContain('"49.2"');
  expect(csvChiffragePublication(publication)).toContain('"complet_regle_surface_anterieure"');
  expect(csvChiffragePublication({ ...publication, regleSurface: REGLE_SURFACE })).toContain('"complet"');
});
