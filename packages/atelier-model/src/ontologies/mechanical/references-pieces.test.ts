import { describe, expect, it } from "vitest";
import { appliquerLot, CONTRAT_COMMANDES } from "../../commandes/index.js";
import type { Commande } from "../../commandes/base.js";
import { genererTableau } from "../../documents/tableaux.js";
import { exporterIfc } from "../../echanges/ifc.js";
import { modeleVide, type ModeleAtelier, type Occurrence } from "../../modele.js";
import { planifierReprise } from "../../reprise.js";
import { numerosAssemblages, piecesDeReference, referencePrise } from "./references-pieces.js";

const P = [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1];
const I = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7];
const pt = (x: number, y: number) => ({ x, y, frame: "local" as const, unit: "m" as const });
const solide = (id: string, nom: string, dx: number, empreinteBrep: string): Commande => ({ type: "solideExact.creer", params: { id, niveauId: "n1", nom, brep: "QlJFUA==", moteur: "occt-wasm", versionMoteur: "5.6.1", empreinteBrep, maillage: { positions: P.map((v, i) => (i % 3 ? v : v * dx)), indices: I }, volume: dx, aire: 4 * dx + 2, faces: 6, operation: { type: "extrusion", sources: [], libelle: nom } } });
const assemblage = (id: string, nom: string, autres: Record<string, unknown> = {}): Commande => ({ type: "assemblage.creer", params: { id, niveauId: "n1", nom, position: pt(0, 0), ...autres } });
const piece = (id: string, sourceId: string, autres: Record<string, unknown> = {}): Commande => ({ type: "pieceMecanique.creer", params: { id, sourceId, ...autres } });
const modifier = (id: string, params: Record<string, unknown>): Commande => ({ type: "pieceMecanique.modifier", params: { id, params } });
const contenir = (id: string, parentId: string | null): Commande => ({ type: "assemblage.modifier", params: { id, params: { parentId } } });

let n = 0;
const lot = (etat: ModeleAtelier, ...commands: Commande[]) => appliquerLot(etat, { requestId: `req-${++n}`, baseRevision: 0, contract: CONTRAT_COMMANDES, label: "lot", commands });
const base = (...suite: Commande[]) => lot(modeleVide(),
  { type: "niveau.creer", params: { id: "n1", nom: "RDC", elevation: 0, hauteur: 3 } }, { type: "ontologie.activer", params: { nom: "mechanical" } },
  solide("s1", "Socle", 2, "00000000000000a1"), solide("s2", "Boulon", 3, "00000000000000a2"), ...suite).etat;
const P1 = (e: ModeleAtelier, id: string) => (e.objets[id] as Occurrence<"piece-mecanique">).params;
const A1 = (e: ModeleAtelier, id: string) => (e.objets[id] as Occurrence<"assemblage">).params;

describe("référence unique d'une pièce (DA-10-13)", () => {
  it("la référence d'une pièce différente est refusée et nommée, sans égard à la casse ; une référence vide aussi", () => {
    const e = base(assemblage("a", "Ventilation"), piece("p1", "s1", { assemblageId: "a", reference: "VEN-01" }), piece("p2", "s2"));
    expect(() => lot(e, modifier("p2", { reference: " ven-01 " }))).toThrow(/VEN-01|ven-01/);
    expect(() => lot(e, modifier("p2", { reference: "VEN-01" }))).toThrow("VEN-01 est déjà la référence de « Socle » (Ventilation) : choisir une autre référence");
    expect(() => lot(e, piece("p3", "s2", { reference: "VEN-01" }))).toThrow(/déjà la référence/);
    expect(() => lot(e, modifier("p2", { reference: "  " }))).toThrow(/référence vide/);
    expect(referencePrise(e, e.objets["p2"] as never, "ven-01")?.id).toBe("p1");
    expect(referencePrise(e, e.objets["p1"] as never, "VEN-01")).toBeNull();
  });

  it("des pièces identiques partagent la référence ; référence, révision et origine y changent ensemble, et s'annulent d'un geste", () => {
    const e = base(piece("p1", "s2", { reference: "B-1", revision: "A" }), piece("p2", "s2"), piece("p3", "s1", { reference: "C-1" }));
    const e1 = lot(e, modifier("p2", { reference: "B-1" })).etat;
    expect(P1(e1, "p2").revision).toBe("A"); // reprise de la pièce déjà référencée
    expect(piecesDeReference(e1, e1.objets["p1"] as never).map((o) => o.id)).toEqual(["p1", "p2"]);
    const r = lot(e1, modifier("p2", { reference: "B-2", revision: "B", provenance: { type: "conception" } }));
    for (const id of ["p1", "p2"]) expect(P1(r.etat, id)).toMatchObject({ reference: "B-2", revision: "B", provenance: { type: "conception" } });
    expect(P1(r.etat, "p3")).toEqual(P1(e, "p3"));
    expect(appliquerLot(r.etat, { requestId: "inv", baseRevision: 0, contract: CONTRAT_COMMANDES, label: "Annuler", commands: [r.inverse] }).etat.objets).toEqual(e1.objets);
  });

  it("deux pièces de même forme mais de matériaux différents ne partagent pas une référence", () => {
    const e = base(piece("p1", "s2", { reference: "B-1", materiau: "acier" }), piece("p2", "s2", { materiau: "inox" }));
    expect(() => lot(e, modifier("p2", { reference: "B-1" }))).toThrow(/déjà la référence/);
  });

  it("une copie reste une occurrence de la même pièce", () => {
    const e = base(piece("p1", "s2", { reference: "B-1", revision: "A" }));
    const r = lot(e, { type: "transformer.copier", params: { dx: 5, dy: 0 }, cibles: ["p1"] });
    expect(P1(r.etat, r.effets.crees[0]!)).toMatchObject({ reference: "B-1", revision: "A" });
  });

  it("la numérotation ne reprend jamais une référence du projet : elle prend le premier rang libre", () => {
    const e = base(piece("x", "s1", { reference: "cta-01" }), assemblage("a", "CTA"), piece("p1", "s2", { assemblageId: "a" }), piece("p2", "s1", { assemblageId: "a" }), { type: "assemblage.numeroter", params: { id: "a" } });
    expect([P1(e, "p1"), P1(e, "p2")].map((p) => [p.numero, p.reference])).toEqual([[1, "CTA-02"], [2, "CTA-03"]]);
  });

  it("un doublon d'un ancien projet se lit et la pièce se modifie ; seule une nouvelle référence est contrôlée", () => {
    const e = base(piece("p1", "s1", { reference: "R" }), piece("p2", "s2"));
    const ancien = { ...e, objets: { ...e.objets, p2: { ...e.objets["p2"]!, params: { ...P1(e, "p2"), reference: "R" } } } } as ModeleAtelier;
    const e1 = lot(ancien, modifier("p2", { nom: "Boulon court" })).etat;
    expect(P1(e1, "p2").nom).toBe("Boulon court");
    expect(P1(e1, "p1").revision).toBeUndefined();
  });

  it("l'origine est une conception ou une désignation présente dans un catalogue du projet", () => {
    const e = base({ type: "catalogue.importer", params: { id: "c1", nom: "Boulonnerie", csv: "designation;source;edition;page\nB12;Fiche;2024;3" } }, piece("p1", "s2"));
    expect(() => lot(e, modifier("p1", { provenance: { type: "catalogue", catalogueId: "c1", designation: "B99" } }))).toThrow(/n'est pas une désignation du catalogue « Boulonnerie »/);
    expect(() => lot(e, modifier("p1", { provenance: { type: "catalogue", catalogueId: "c9", designation: "B12" } }))).toThrow(/catalogue inconnu/);
    expect(() => lot(e, modifier("p1", { provenance: { type: "autre" } }))).toThrow(/type/);
    const e1 = lot(e, modifier("p1", { provenance: { type: "catalogue", catalogueId: "c1", designation: "B12" } })).etat;
    expect(P1(e1, "p1").provenance).toEqual({ type: "catalogue", catalogueId: "c1", designation: "B12" });
    expect(P1(lot(e1, modifier("p1", { provenance: null })).etat, "p1").provenance).toBeUndefined();
  });
});

describe("numérotation des assemblages à plusieurs niveaux (DA-10-15)", () => {
  const arbre = () => base(assemblage("z", "Centrale", { position: pt(1, 1) }), assemblage("y", "Ventilation", { position: pt(3, 1), parentId: "z" }), assemblage("x", "Moteur", { position: pt(3, 2), parentId: "y" }), assemblage("w", "Accès", { parentId: "z" }), assemblage("v", "Portique 10"), assemblage("u", "Portique 2"),
    piece("p1", "s1", { assemblageId: "x" }), piece("p2", "s2", { assemblageId: "z", revision: "B" }));

  const numeros = (e: ModeleAtelier) => Object.fromEntries(numerosAssemblages(e));

  it("trois niveaux, dans l'ordre de l'ajout ; renommer ne change aucun numéro", () => {
    const e = arbre();
    expect(numeros(e)).toEqual({ z: "1", y: "1.1", x: "1.1.1", w: "1.2", v: "2", u: "3" });
    const renomme = lot(e, { type: "assemblage.modifier", params: { id: "w", params: { nom: "AAA" } } }, { type: "assemblage.modifier", params: { id: "u", params: { nom: "AAB" } } }).etat;
    expect(numeros(renomme)).toEqual(numeros(e));
  });

  it("changer de contenant prend la suite du nouveau, sans toucher aux numéros des autres", () => {
    const sorti = lot(arbre(), contenir("y", null)).etat;
    expect(numeros(sorti)).toEqual({ z: "1", w: "1.2", v: "2", u: "3", y: "4", x: "4.1" });
    expect("parentId" in A1(sorti, "y")).toBe(false);
    expect(numeros(lot(sorti, contenir("y", "z")).etat)).toMatchObject({ w: "1.2", y: "1.3", x: "1.3.1" });
  });

  it("pièces puis sous-assemblages dans une seule suite, jamais deux fois le même numéro", () => {
    const e = lot(arbre(), piece("p3", "s1", { assemblageId: "z" }), { type: "assemblage.numeroter", params: { id: "z" } }).etat;
    const suite = (m: ModeleAtelier) => [P1(m, "p2").numero, P1(m, "p3").numero, A1(m, "y").rang, A1(m, "w").rang];
    expect(suite(e)).toEqual([1, 2, 3, 4]);
    expect(numeros(e)).toMatchObject({ y: "1.3", x: "1.3.1", w: "1.4" });
    // Une pièce numérotée ailleurs entre : elle prend la suite ; « Numéroter » la remet avant les sous-assemblages.
    const e1 = lot(e, { type: "assemblage.numeroter", params: { id: "x" } }, { type: "assemblage.rattacher", params: { id: "z", pieces: ["p1"] } }).etat;
    expect([...suite(e1), P1(e1, "p1").numero]).toEqual([1, 2, 3, 4, 5]);
    const e2 = lot(e1, { type: "assemblage.numeroter", params: { id: "z" } }).etat;
    expect([...suite(e2), P1(e2, "p1").numero]).toEqual([1, 2, 4, 5, 3]);
    expect(() => lot(e2, modifier("p1", { numero: 4 }))).toThrow("le numéro 4 est déjà celui de « Ventilation » dans cet assemblage");
  });

  it("un ancien projet sans rang garde les numéros affichés quand un assemblage s'ajoute", () => {
    const e = arbre();
    const ancien = { ...e, objets: Object.fromEntries(Object.entries(e.objets).map(([k, o]) => { const { rang: _r, ...params } = o.params as { rang?: number }; void _r; return [k, { ...o, params }]; })) } as ModeleAtelier;
    expect(numeros(ancien)).toEqual({ u: "1", v: "2", z: "3", w: "3.1", y: "3.2", x: "3.2.1" });
    expect(numeros(lot(ancien, assemblage("a", "Avant")).etat)).toEqual({ ...numeros(ancien), a: "4" });
  });

  it("un assemblage ne se contient jamais, même par un sous-assemblage", () => {
    const e = arbre();
    expect(() => lot(e, contenir("z", "z"))).toThrow(/contenu dans lui-même/);
    expect(() => lot(e, contenir("z", "x"))).toThrow(/contenu dans lui-même/);
    expect(() => lot(e, contenir("z", "p1"))).toThrow(/assemblage inconnu/);
  });

  it("supprimer un assemblage fait remonter ses sous-assemblages d'un niveau", () => {
    const e = lot(arbre(), { type: "assemblage.supprimer", params: { id: "y" } }).etat;
    expect(A1(e, "x").parentId).toBe("z");
    expect(numerosAssemblages(e).get("x")).toBe("1.3");
  });

  it("déplacer et tourner l'assemblage emporte ses sous-assemblages et leurs pièces, une seule fois", () => {
    const e = arbre();
    const d = lot(e, { type: "transformer.deplacer", params: { dx: 10, dy: 0 }, cibles: ["z"] }).etat;
    expect([A1(d, "y").position.x, A1(d, "x").position.x]).toEqual([13, 13]);
    expect(Math.min(...P1(d, "p1").emprise.map((q) => q.x))).toBeCloseTo(13, 6);
    const deux = lot(e, { type: "transformer.deplacer", params: { dx: 10, dy: 0 }, cibles: ["z", "y"] }).etat;
    expect([A1(deux, "y").position.x, A1(deux, "x").position.x]).toEqual([13, 13]);
    const t = lot(e, { type: "assemblage.modifier", params: { id: "z", params: { angle: { value: 90, unit: "deg" }, z: 0.5 } } }).etat;
    expect(A1(t, "y")).toMatchObject({ position: { x: 1, y: 3 }, angle: { value: 90 }, z: 0.5 });
    expect(A1(t, "x")).toMatchObject({ position: { x: 0, y: 3 }, angle: { value: 90 }, z: 0.5 });
    const r = lot(e, { type: "transformer.deplacer", params: { dx: 10, dy: 0 }, cibles: ["z"] });
    expect(lot(r.etat, r.inverse).etat.objets).toEqual(e.objets);
    expect(A1(lot(e, { type: "transformer.deplacer", params: { dx: 1, dy: 0 }, cibles: ["y"] }).etat, "z").position.x).toBe(1);
  });

  it("copiés ensemble, les sous-assemblages restent dans la copie", () => {
    const r = lot(arbre(), { type: "transformer.copier", params: { dx: 5, dy: 0 }, cibles: ["z", "y"] });
    const copies = r.effets.crees.map((id) => r.etat.objets[id] as Occurrence<"assemblage">);
    expect(copies.find((a) => a.params.nom === "Ventilation")!.params.parentId).toBe(copies.find((a) => a.params.nom === "Centrale")!.id);
  });

  it("repris dans un autre projet, l'arbre suit ; sans le contenant, le lien est retiré et dit", () => {
    const cible = base();
    const reprendre = (source: ModeleAtelier) => {
      const plan = planifierReprise(source, cible, { familles: ["mecanique"], origine: { projet: "p", nom: "Source", revision: 1 } });
      const e = lot(cible, plan.commande!).etat;
      const par = (nom: string) => Object.values(e.objets).find((o) => o.classe === "assemblage" && o.params.nom === nom) as Occurrence<"assemblage">;
      return { plan, par };
    };
    const sansPieces = lot(arbre(), { type: "pieceMecanique.supprimer", params: { id: "p1" } }, { type: "pieceMecanique.supprimer", params: { id: "p2" } }).etat;
    const { par } = reprendre(sansPieces);
    expect(par("Moteur").params.parentId).toBe(par("Ventilation").id);
    const { z: _z, ...objets } = sansPieces.objets;
    void _z;
    const r = reprendre({ ...sansPieces, objets });
    expect("parentId" in r.par("Ventilation").params).toBe(false);
    expect(r.plan.rapport.remarques.some((x) => x.includes("lien retiré"))).toBe(true);
  });

  it("nomenclature et IFC portent l'arbre, la révision et l'origine", () => {
    const e = lot(arbre(), modifier("p2", { provenance: { type: "conception" } })).etat;
    const t = genererTableau(e, "nomenclature");
    expect(t.colonnes.slice(-3)).toEqual(["N° d'assemblage", "Révision", "Origine"]);
    expect(t.lignes.map((l) => l.slice(-3))).toEqual([["1", "B", "conception"], ["1.1.1", null, null]]);
    const ifc = exporterIfc(e, { projet: { id: "proj", nom: "Test", code: "T" }, revision: 1, horodatage: "2026-10-08T00:00:00Z" }).contenu;
    expect(ifc).toContain("IFCPROPERTYSINGLEVALUE('NumeroHierarchique',$,IFCLABEL('1.1.1'),$)");
    expect(ifc).toContain("IFCPROPERTYSINGLEVALUE('Revision',$,IFCLABEL('B'),$)");
    // Centrale agrège sa pièce et ses deux sous-assemblages ; Ventilation agrège Moteur ; Moteur, sa pièce.
    expect(ifc).toMatch(/IFCRELAGGREGATES\('[^']+',\$,\$,\$,#\d+,\(#\d+,#\d+,#\d+\)\)/);
  });
});
