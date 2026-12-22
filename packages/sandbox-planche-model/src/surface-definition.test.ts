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
import { exporterIfcStructure, importerIfcStructure, lireIfcStructure } from "./ifc-structure.js";
import { facesDisjointes, REGLE_SURFACE, VIDES_IFC_LUS } from "./surface-definition.js";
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
const videsLus = (m: Modele, id: Id): Modele => {
  const d = m.definitions[m.racine.occurrences[id]!.definition]!;
  return { ...m, definitions: { ...m.definitions, [d.id]: { ...d, donnees: { ifc: { vides: VIDES_IFC_LUS } } } } };
};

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

  it("toiture en pente déplacée, tournée, en miroir, rangée dans un groupe ou copiée : sa surface ne change pas ; agrandie ou refaite : non évaluée", () => {
    const m = ok(poserToiture(modeleVide(), contour, { type: "deux-pans", pente: 30, epaisseur: 0.3, decalage: 0 }, null)).modele;
    const t = Object.values(m.annotations!.toitures!)[0]!, id = t.occurrence, attendue = { quantite: Math.round(surfaceRampante(t)! * 1e9) / 1e9 };
    const place = deplacer(m, [id], v3(1, 2, 3)).modele;
    expect(surface(place, id)).toEqual(attendue);
    expect(surface(transformer(m, [id], [0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]).modele, id)).toEqual(attendue);
    expect(surface(transformer(m, [id], [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]).modele, id)).toEqual(attendue);
    const g = grouperVide(m);
    expect(surface(deplacerVersContexte(g.modele, [id], g.occurrence).modele, id)).toEqual(attendue);
    const paire = copier(m, [id], v3(20, 0, 0)).modele;
    const copie = Object.keys(paire.racine.occurrences).find((x) => x !== id && !m.racine.occurrences[x])!;
    expect(surface(deplacer(paire, [id], v3(0, 0, 5)).modele, copie)).toEqual(attendue);
    expect(surface(transformer(m, [id], echelle(v3(0, 0, 0), v3(2, 1, 1))).modele, id)).toEqual({ quantite: null, motif: "geometrie-modifiee" });
  });

  it("deux faces d'un même plan qui se recouvrent, debout ou couchées, ne s'additionnent pas", () => {
    const W = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] as const;
    for (const debout of [false, true]) {
      const p = (x: number, y: number) => (debout ? v3(0, x, y) : v3(x, y, 0));
      const face = (x: number) => { const m = ajouterRectangle(modeleVide(), p(x, 0), p(x + 2, 0), p(0, 1)).modele; return m.racine; };
      for (const [x, disjointes] of [[2, true], [3, true], [1, false], [0, false]] as const) {
        const a = face(0), b = face(x), r = (t: object) => Object.fromEntries(Object.entries(t).map(([k, v]) => ["b" + k, v]));
        const fb = Object.values(b.faces)[0]!;
        const c = { ...a, sommets: { ...a.sommets, ...r(b.sommets) }, faces: { ...a.faces, bf: { ...fb, id: "bf", exterieur: fb.exterieur.map((s) => "b" + s) } } } as Modele["racine"];
        expect(facesDisjointes(c, Object.values(c.faces), W), `${debout} ${x}`).toBe(disjointes);
      }
    }
  });

  it("menuiserie : la baie, largeur × hauteur ; mur : une face, 5 × 2,7 m, baie déduite", () => {
    const w = ok(poserMurs(modeleVide(), [[v3(0, 0, 0), v3(5, 0, 0)]], { epaisseur: 0.3, hauteur: 2.7, reference: "axe" }));
    const id = w.ids[0]!;
    const b = ok(poserBaie(w.modele, id, { genre: "fenetre", distance: 1, largeur: 1, hauteur: 1.25, allege: 0.95, vantaux: 1, main: "gauche", cote: "gauche" }));
    const m = ok(poserMenuiserie(b.modele, id, b.id, { dormant: 0.07, profondeur: 0.07, ouvrant: 0.06, vitrage: 0.024,
      seuil: 0.02, pose: "tableau", decalage: 0.1, colonnes: 2, rangees: 3, petitBois: 0.03 })).modele;
    expect(surface(m, Object.values(m.annotations!.menuiseriesGenerees!)[0]!.occurrence)).toEqual({ quantite: 1.25 });
    expect(surface(m, m.annotations!.murs![id]!.occurrence).quantite).toBeCloseTo(13.5 - 1.25, 9);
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

  it("dalle à ressaut ou inclinée : non évaluée, jamais approchée", () => {
    const g = boite(modeleVide(), 4, 3, 0.2);
    const incline = transformer(videsLus(importe("IfcSlab", g.modele, g.occurrence), g.occurrence), [g.occurrence], [1, 0, 0, 0, 0, Math.cos(0.1), -Math.sin(0.1), 0, 0, Math.sin(0.1), Math.cos(0.1), 0, 0, 0, 0, 1]).modele;
    expect(surface(incline, g.occurrence)).toEqual({ quantite: null, motif: "plaque-non-horizontale" });
  });

  it.each([["jointifs", [0, 6], [6, 9], 36], ["qui se recouvrent sur 3 m", [0, 6], [3, 9], null], ["le même écrit deux fois", [0, 6], [0, 6], null],
    ["séparés", [0, 6], [7, 9], 32]] as const)("dalle de deux corps %s, lue dans un IFC : %o et %o donnent %s m²", (_cas, a, b, attendu) => {
    const contenu = exporterIfcStructure(dalle().m, { schema: "IFC4", georef: false, nom: "x", maintenant: new Date(0), reference: null }).contenu;
    const forme = contenu.split("\n").find((x) => /SHAPEREPRESENTATION.*Body/.test(x))!;
    const item = /\((#\d+)\)\);/.exec(forme)![1]!;
    const corps = (n: number, [x0, x1]: readonly [number, number]) => `#${n}=IFCCARTESIANPOINT((${x0}.,0.));
#${n + 1}=IFCCARTESIANPOINT((${x1}.,0.));
#${n + 2}=IFCCARTESIANPOINT((${x1}.,4.));
#${n + 3}=IFCCARTESIANPOINT((${x0}.,4.));
#${n + 4}=IFCPOLYLINE((#${n},#${n + 1},#${n + 2},#${n + 3},#${n}));
#${n + 5}=IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#${n + 4});
#${n + 6}=IFCCARTESIANPOINT((0.,0.,-0.2));
#${n + 7}=IFCAXIS2PLACEMENT3D(#${n + 6},$,$);
#${n + 8}=IFCDIRECTION((0.,0.,1.));
#${n + 9}=IFCEXTRUDEDAREASOLID(#${n + 5},#${n + 7},#${n + 8},0.2);
`;
    const deux = contenu.replace(forme, corps(9000, a) + corps(9100, b) + forme.replace(`(${item})`, "(#9009,#9109)").replace(/'(Tessellation|Brep|SurfaceModel)'/, "'SweptSolid'"))
      // Les trémies de la dalle témoin ne percent pas ces deux corps.
      .replace(/^#\d+=IFCREL(?:VOIDS|FILLS)ELEMENT.*$/gm, "");
    const m = importerIfcStructure(modeleVide(), lireIfcStructure(deux), { niveaux: true, trame: false, georef: false }, "x").modele;
    const id = Object.values(m.racine.occurrences).find((o) => o.ifc?.classe === "IfcSlab")!.id;
    expect(surface(m, id)).toEqual(attendu === null ? { quantite: null, motif: "corps-superposes" } : { quantite: attendu, surImport: true });
  });

  it.each([["IfcStair", "definition-absente"], ["IfcColumn", "definition-absente"],
    ["IfcBuildingElementProxy", "definition-absente"], ["IfcDoor", "definition-absente"]])("%s sans définition : %s", (classe, motif) => {
    const g = boite(modeleVide(), 1, 0.2, 2);
    expect(surface(importe(classe, g.modele, g.occurrence), g.occurrence)).toEqual({ quantite: null, motif });
  });

  it("IfcWall sans constat d'import : ses ouvertures ne sont pas attestées", () => {
    const g = boite(modeleVide(), 1, 0.2, 2);
    expect(surface(importe("IfcWall", g.modele, g.occurrence), g.occurrence)).toEqual({ quantite: null, motif: "vides-non-lus", mur: null });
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
