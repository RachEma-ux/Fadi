import { describe, expect, it } from "vitest";
import { appliquerLot, CONTRAT_COMMANDES } from "../../commandes/index.js";
import type { Commande } from "../../commandes/base.js";
import { genererTableau } from "../../documents/tableaux.js";
import { exporterIfc } from "../../echanges/ifc.js";
import { modeleVide, type ModeleAtelier, type Occurrence } from "../../modele.js";
import { planifierReprise } from "../../reprise.js";
import { doublonDeReference, numerosAssemblages, piecesDeReference, referencePrise } from "./references-pieces.js";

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

  describe("doublon déjà présent dans un ancien projet", () => {
    const ancien = () => {
      const e = base(piece("p1", "s1", { reference: "A-01", nom: "Socle" }), piece("p2", "s2", { reference: "A-02", nom: "Vis" }));
      return { ...e, objets: { ...e.objets, p2: { ...e.objets["p2"]!, params: { ...P1(e, "p2"), reference: "A-01" } } } } as ModeleAtelier;
    };
    it("supprimer l'une des pièces, annuler puis rétablir : jamais refusé, l'état revient à l'identique", () => {
      const e = ancien();
      const r = lot(e, { type: "pieceMecanique.supprimer", params: { id: "p2" } });
      const annule = lot(r.etat, r.inverse);
      expect(annule.etat.objets).toEqual(e.objets);
      expect(lot(annule.etat, annule.inverse).etat.objets).toEqual(r.etat.objets);
    });
    it("matériau, révision et origine se changent, sans toucher l'autre pièce", () => {
      const e = ancien();
      const r = lot(e, modifier("p2", { materiau: "acier" }), modifier("p2", { reference: "a-01", revision: "B", provenance: { type: "conception" } }));
      expect(P1(r.etat, "p2")).toMatchObject({ materiau: "acier", revision: "B", provenance: { type: "conception" } });
      expect(P1(r.etat, "p1")).toEqual(P1(e, "p1"));
      expect(lot(r.etat, r.inverse).etat.objets).toEqual(e.objets);
    });
    it("même forme et matériaux différents : changer l'une ne change pas l'autre", () => {
      const e = base(piece("p1", "s2", { reference: "A-01", materiau: "acier" }), piece("p2", "s2", { reference: "A-02", materiau: "inox" }));
      const double = { ...e, objets: { ...e.objets, p2: { ...e.objets["p2"]!, params: { ...P1(e, "p2"), reference: "A-01" } } } } as ModeleAtelier;
      const r = lot(double, modifier("p1", { revision: "C" })).etat;
      expect(P1(r, "p2")).toEqual(P1(double, "p2"));
    });
    it("le doublon est signalé, la copie admise, et une autre pièce ne peut toujours pas prendre la référence", () => {
      const e = ancien();
      expect(doublonDeReference(e, e.objets["p1"] as never)?.id).toBe("p2");
      expect(referencePrise(e, e.objets["p1"] as never, "A-01")).toBeNull();
      expect(P1(lot(e, { type: "transformer.copier", params: { dx: 5, dy: 0 }, cibles: ["p2"] }).etat, "p1").reference).toBe("A-01");
      expect(() => lot(e, solide("s3", "Pale", 5, "00000000000000a3"), piece("p3", "s3", { reference: "A-01" }))).toThrow(/déjà la référence/);
    });
    it("repris dans un autre projet, le doublon ne se recopie pas", () => {
      const plan = planifierReprise(ancien(), base(), { familles: ["mecanique"], origine: { projet: "p", nom: "Source", revision: 1 } });
      const pieces = Object.values(lot(base(), plan.commande!).etat.objets).filter((o) => o.classe === "piece-mecanique");
      expect(pieces.map((o) => o.params.reference).sort()).toEqual(["A-01", null]);
    });
  });

  it("4 000 pièces identiques changent ensemble sans recopier le projet à chacune", () => {
    const e = base(piece("p", "s2", { reference: "B-1" }));
    const modele = e.objets["p"]!;
    const objets = { ...e.objets, ...Object.fromEntries(Array.from({ length: 4000 }, (_, i) => [`q${i}`, { ...modele, id: `q${i}` }])) };
    const debut = performance.now();
    const r = lot({ ...e, objets }, modifier("p", { materiau: "acier" }));
    expect(Object.values(r.etat.objets).filter((o) => o.classe === "piece-mecanique" && o.params.materiau === "acier")).toHaveLength(4001);
    expect(performance.now() - debut).toBeLessThan(2000);
  });

  it("4 000 pièces de même référence se copient ensemble : référence, révision et origine suivent, une seule relecture", () => {
    const e = base(piece("p", "s2", { reference: "B-1", revision: "A", provenance: { type: "conception" } }));
    const modele = e.objets["p"]!;
    const ids = Array.from({ length: 4000 }, (_, i) => `q${i}`);
    const plein = { ...e, objets: { ...e.objets, ...Object.fromEntries(ids.map((id) => [id, { ...modele, id }])) } };
    const debut = performance.now();
    const r = lot(plein, { type: "transformer.copier", params: { dx: 5, dy: 0 }, cibles: ids });
    const duree = performance.now() - debut;
    const pieces = Object.values(r.etat.objets).filter((o) => o.classe === "piece-mecanique");
    expect(pieces).toHaveLength(8001);
    expect(new Set(pieces.map((o) => JSON.stringify([o.params.reference, o.params.revision, o.params.provenance])))).toEqual(new Set(['["B-1","A",{"type":"conception"}]']));
    expect(duree).toBeLessThan(3000);
  });

  it("deux pièces créées ensemble sous une même référence : identiques, elles s'alignent ; différentes, la seconde est refusée", () => {
    const r = lot(base(), piece("p1", "s2", { reference: "B-1", revision: "A" }), piece("p2", "s2", { reference: "b-1" }));
    expect([P1(r.etat, "p1"), P1(r.etat, "p2")].map((x) => x.revision)).toEqual(["A", "A"]);
    expect(() => lot(base(), piece("p1", "s2", { reference: "B-1" }), piece("p2", "s1", { reference: "B-1" }))).toThrow(/déjà la référence/);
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

  const mecanique = (source: ModeleAtelier, cible: ModeleAtelier, zone?: { min: { x: number; y: number }; max: { x: number; y: number } }) => {
    const plan = planifierReprise(source, cible, { familles: ["mecanique"], origine: { projet: "p", nom: "Source", revision: 1 }, zone });
    const e = lot(cible, plan.commande!).etat;
    const nommee = <C extends "piece-mecanique" | "assemblage">(classe: C, nom: string) => Object.values(e.objets).find((o) => o.classe === classe && o.id.startsWith("reprise") && (o.params as { nom: string }).nom === nom) as Occurrence<C>;
    return { e, rapport: plan.rapport, nommee };
  };
  const catalogue = (id: string, designation: string): Commande => ({ type: "catalogue.importer", params: { id, nom: "Boulonnerie", csv: `designation;source;edition;page\n${designation};Fiche;2024;3` } });

  it("pièces, assemblage, liaison et catalogue repris ensemble se retrouvent dans l'autre projet", () => {
    const source = base(catalogue("cat", "M12"), assemblage("a", "Ventilation"), piece("p1", "s1", { assemblageId: "a", nom: "Carter", reference: "VEN-01", fixe: true }),
      piece("p2", "s2", { assemblageId: "a", nom: "Vis", provenance: { type: "catalogue", catalogueId: "cat", designation: "M12" } }), { type: "liaison.creer", params: { id: "l", type: "encastrement", a: "p1", b: "p2" } });
    const { e, nommee } = mecanique(source, base());
    const asm = nommee("assemblage", "Ventilation"), carter = nommee("piece-mecanique", "Carter"), vis = nommee("piece-mecanique", "Vis");
    expect([carter.params.assemblageId, vis.params.assemblageId]).toEqual([asm.id, asm.id]);
    expect(carter.params.reference).toBe("VEN-01");
    // La source de la géométrie n'est pas reprise : « s1 » est ici un autre objet.
    expect(carter.params.sourceId).toBeNull();
    const liaison = Object.values(e.objets).find((o) => o.classe === "liaison") as Occurrence<"liaison">;
    expect([liaison.params.a, liaison.params.b]).toEqual([carter.id, vis.id]);
    expect(e.definitions[(vis.params.provenance as { catalogueId: string }).catalogueId]?.nom).toBe("Boulonnerie");
    expect(Object.values(e.problemes)).toEqual([]);
  });

  it("une référence déjà prise et une désignation absente ne passent pas, et le rapport le dit", () => {
    const source = base(catalogue("cat", "M12"), piece("p1", "s1", { nom: "Carter", reference: "VEN-01", provenance: { type: "catalogue", catalogueId: "cat", designation: "M12" } }));
    const cible = base(catalogue("autre", "M8"), piece("p1", "s2", { nom: "Pale", reference: "ven-01" }));
    const { nommee, rapport } = mecanique(source, cible);
    expect(nommee("piece-mecanique", "Carter").params.reference).toBeNull();
    expect("provenance" in nommee("piece-mecanique", "Carter").params).toBe(false);
    expect(rapport.remarques).toContain("Pièce « Carter » : la référence VEN-01 est déjà celle de « Pale » dans ce projet, elle n'est pas reprise.");
    expect(rapport.remarques).toContain("Pièce « Carter » : « M12 » est introuvable dans le catalogue, origine non reprise.");
  });

  it("sans son assemblage, une pièce reste au même endroit ; une liaison sans ses deux pièces n'est pas reprise", () => {
    const source = base(assemblage("a", "Ventilation", { position: pt(10, 4), angle: { value: 90, unit: "deg" } }), piece("p1", "s1", { assemblageId: "a", nom: "Carter", fixe: true, pose: { x: 5, y: 0, z: 0, rx: 0, ry: 0, rz: 0 } }), piece("p2", "s2", { assemblageId: "a", nom: "Vis" }), { type: "liaison.creer", params: { id: "l", type: "parallele", a: "p1", b: "p2" } });
    // Le rectangle contient la pièce p1, pas l'origine de l'assemblage ni p2.
    const { nommee, rapport, e } = mecanique(source, base(), { min: pt(8, 8), max: pt(11, 12) });
    const carter = nommee("piece-mecanique", "Carter").params;
    expect(carter.assemblageId).toBeNull();
    expect([carter.pose.x, carter.pose.y, carter.pose.rz]).toEqual([10, 9, expect.closeTo(Math.PI / 2, 9)]);
    expect(carter.emprise).toEqual(P1(source, "p1").emprise);
    expect(rapport.nonRepris).toEqual([{ id: "l", motif: "une de ses deux pièces n'est pas reprise" }]);
    expect(Object.values(e.objets).some((o) => o.classe === "liaison")).toBe(false);
  });

  it("changer d'étage un assemblage emporte ses pièces et ses sous-assemblages, en une seule annulation", () => {
    const e = lot(arbre(), { type: "niveau.creer", params: { id: "n2", nom: "Étage", elevation: 3, hauteur: 3 } }).etat;
    const contenu = ["z", "y", "x", "w", "p1", "p2"].map((id) => e.objets[id]!);
    const r = lot(e, { type: "transformer.deplacer", params: { dx: 0, dy: 0, niveauCible: "n2" }, cibles: ["z"] });
    for (const o of contenu) {
      expect([o.id, r.etat.objets[o.id]!.niveauId]).toEqual([o.id, "n2"]);
      expect(r.etat.objets[o.id]!.params).toEqual(o.params); // mêmes places et mêmes numéros
      expect(r.effets.modifies).toContain(o.id);
    }
    for (const id of ["v", "u", "s1"]) expect(r.etat.objets[id]!.niveauId).toBe("n1");
    expect(lot(r.etat, r.inverse).etat.objets).toEqual(e.objets);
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
