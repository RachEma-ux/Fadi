import { describe, expect, it } from "vitest";
import { appliquerLot, CONTRAT_COMMANDES } from "../../commandes/index.js";
import type { Commande } from "../../commandes/base.js";
import { modeleVide, type ModeleAtelier, type Occurrence } from "../../modele.js";
import { deplacementSuiviFamille, etatPieceFamille, piecesDeFamille } from "./index.js";
import { dimensionsDeFamille, facteurVersMetre } from "./familles.js";

const pt = (x: number, y: number) => ({ x, y, frame: "local" as const, unit: "m" as const });
const m = (value: number) => ({ value, unit: "m" as const });
let n = 0;
const lot = (etat: ModeleAtelier, commands: Commande[]) => appliquerLot(etat, { requestId: `pf-${++n}`, baseRevision: 0, contract: CONTRAT_COMMANDES, label: "lot", commands });
const piece = (e: ModeleAtelier, id: string) => e.objets[id] as Occurrence<"piece-mecanique">;
const etendue = (e: ModeleAtelier, id: string, axe: 0 | 1 | 2) => {
  const v = piece(e, id).params.maillage.positions.filter((_, i) => i % 3 === axe);
  return Math.round((Math.max(...v) - Math.min(...v)) * 1e6) / 1e6;
};
// Famille SYNTHÉTIQUE de recette (valeurs fictives) : a en mm, b = a * 2, tailles M6 / M8.
const FAMILLE = { id: "f1", nom: "Équerre de recette", parametres: { a: { expression: "10", unite: "mm" }, b: { expression: "a * 2", unite: "mm" }, n: { expression: "3", unite: null } }, configurations: { M6: { a: 100 }, M8: { a: 150 } }, active: "M6" };

function base(): ModeleAtelier {
  return lot(modeleVide(), [
    { type: "niveau.creer", params: { id: "n1", nom: "RDC", elevation: 0, hauteur: 3 } },
    { type: "ontologie.activer", params: { nom: "mechanical" } },
    { type: "poteau.creer", params: { id: "po", niveauId: "n1", point: pt(2, 1), formeId: "rectangle", largeur: m(0.2), profondeur: m(0.3), hauteur: m(1), angle: { value: 0, unit: "deg" } } },
    { type: "famille.definir", params: FAMILLE },
  ]).etat;
}
const poser = (e: ModeleAtelier, liens: Record<string, string | null>, id = "p1", sourceId = "po") =>
  lot(e, [{ type: "pieceMecanique.creer", params: { id, sourceId, famille: { id: "f1", liens } } }]).etat;

describe("pièce posée depuis une famille (suite d'O61)", () => {
  it("unités : mm, cm, m seulement ; une dimension non positive est refusée avec son motif", () => {
    expect([facteurVersMetre("mm"), facteurVersMetre("cm"), facteurVersMetre("m"), facteurVersMetre(null), facteurVersMetre("kg")]).toEqual([0.001, 0.01, 1, null, null]);
    expect(dimensionsDeFamille(FAMILLE as never, { largeur: "a", hauteur: "b" })).toEqual({ largeur: 0.1, hauteur: 0.2 });
    expect(() => dimensionsDeFamille(FAMILLE as never, { largeur: "n" })).toThrow(/pas d'unité de longueur/);
    expect(() => dimensionsDeFamille({ ...FAMILLE, configurations: { Z: { a: 0 } }, active: "Z" } as never, { largeur: "a" })).toThrow(/doit être positive/);
    expect(() => dimensionsDeFamille(FAMILLE as never, { largeur: "x" })).toThrow(/absent de la famille/);
  });

  it("pose : dimensions liées prises dans la taille active, les autres gardent celles du poteau ; source intacte", () => {
    const e = poser(base(), { largeur: "a", hauteur: "b" });
    const p = piece(e, "p1");
    expect(p.params.famille).toEqual({ id: "f1", liens: { largeur: "a", hauteur: "b" }, taille: "M6", versionFamille: 1, valeurs: { largeur: 0.1, hauteur: 0.2 } });
    expect([etendue(e, "p1", 0), etendue(e, "p1", 1), etendue(e, "p1", 2)]).toEqual([0.1, 0.3, 0.2]);
    expect((e.objets["po"] as Occurrence<"poteau">).params.largeur.value).toBe(0.2);
    expect(piecesDeFamille(e, "f1").map((x) => x.id)).toEqual(["p1"]);
    expect(Object.values(e.problemes).filter((pb) => pb.type === "famille")).toEqual([]);
  });

  it("refus nommés : source autre qu'un poteau, aucun lien, paramètre sans unité de longueur, famille inconnue", () => {
    const e = lot(base(), [{ type: "solideExact.creer", params: { id: "so", niveauId: "n1", nom: "Cube", brep: "QlJFUA==", moteur: "occt-wasm", versionMoteur: "5.6.1", empreinteBrep: "0123456789abcdef", maillage: { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1], indices: [0, 2, 1, 0, 1, 3, 1, 2, 3, 0, 3, 2] }, volume: 1 / 6, aire: 1, faces: 4, operation: { type: "extrusion", sources: [], libelle: "Cube" } } }]).etat;
    expect(() => poser(e, { largeur: "a" }, "p2", "so")).toThrow(/depuis un poteau : ses dimensions sont nommées/);
    expect(() => poser(e, {})).toThrow(/au moins une dimension/);
    expect(() => poser(e, { largeur: "n" })).toThrow(/pas d'unité de longueur/);
    expect(() => lot(e, [{ type: "pieceMecanique.creer", params: { id: "p3", sourceId: "po", famille: { id: "inconnue", liens: { largeur: "a" } } } }])).toThrow(/famille inconnue/);
    expect(() => poser(e, { epaisseurProfil: "a" })).toThrow(/pas de profil à parois/);
  });

  it("taille active changée : la pièce est en retard (problème), ne bouge pas ; elle suit après confirmation, en une étape", () => {
    const e1 = poser(base(), { largeur: "a", hauteur: "b" });
    const e2 = lot(e1, [{ type: "famille.configurer", params: { id: "f1", active: "M8" } }]).etat;
    expect(etatPieceFamille(e2, piece(e2, "p1")).etat).toBe("en-retard");
    expect(etendue(e2, "p1", 0)).toBe(0.1);
    expect(Object.values(e2.problemes).filter((pb) => pb.type === "famille").map((pb) => [pb.objetId, pb.message])).toEqual([["p1", "Poteau : en retard sur la taille active de sa famille"].map((x, i) => (i === 1 ? expect.stringContaining("en retard") : x))]);
    const r = lot(e2, [{ type: "pieceMecanique.suivreFamille", params: { ids: ["p1"] } }]);
    expect(r.effets.modifies).toContain("p1");
    expect([etendue(r.etat, "p1", 0), etendue(r.etat, "p1", 2)]).toEqual([0.15, 0.3]);
    expect(piece(r.etat, "p1").params.famille).toMatchObject({ taille: "M8", versionFamille: 2, valeurs: { largeur: 0.15, hauteur: 0.3 } });
    expect(Object.values(r.etat.problemes).filter((pb) => pb.type === "famille")).toEqual([]);
    // Retour à M6 sans suivre : de nouveau en retard.
    expect(etatPieceFamille(lot(r.etat, [{ type: "famille.configurer", params: { id: "f1", active: "M6" } }]).etat, piece(r.etat, "p1")).etat).toBe("en-retard");
  });

  it("une pièce qui ne peut pas suivre garde sa géométrie et son motif ; les autres suivent ; seules les suivies sont comptées", () => {
    let e = poser(base(), { largeur: "a" }, "p1");
    e = poser(e, { largeur: "a" }, "p2");
    // p2 perd sa source (identifiant disparu) : elle ne peut pas suivre.
    e = { ...e, objets: { ...e.objets, p2: { ...piece(e, "p2"), params: { ...piece(e, "p2").params, sourceId: "disparu" } } } };
    e = lot(e, [{ type: "famille.configurer", params: { id: "f1", active: "M8" } }]).etat;
    const r = lot(e, [{ type: "pieceMecanique.suivreFamille", params: { ids: ["p1", "p2"] } }]);
    expect(r.effets.modifies.filter((id) => id === "p1" || id === "p2")).toEqual(["p1"]);
    expect(etendue(r.etat, "p1", 0)).toBe(0.15);
    expect(etendue(r.etat, "p2", 0)).toBe(0.1);
  });

  it("famille disparue ou paramètre lié retiré : pièce gardée telle quelle, problème avec le motif", () => {
    const e1 = poser(base(), { largeur: "a" });
    const e2 = lot(e1, [{ type: "famille.definir", params: { ...FAMILLE, parametres: { b: { expression: "20", unite: "mm" } }, configurations: {}, active: null } }]).etat;
    const pb = Object.values(e2.problemes).find((x) => x.type === "famille" && x.objetId === "p1");
    expect(pb?.message).toMatch(/ne peut pas suivre sa famille \(largeur : paramètre « a » absent de la famille\)/);
    expect(etendue(e2, "p1", 0)).toBe(0.1);
    const r = lot(e2, [{ type: "pieceMecanique.suivreFamille", params: { ids: ["p1"] } }]);
    expect(r.effets.modifies).not.toContain("p1");
  });

  it("modèle enregistré avant ce lot (pièce sans champ famille) : relu tel quel, aucun problème « famille »", () => {
    const e = lot(base(), [{ type: "pieceMecanique.creer", params: { id: "ancienne", sourceId: "po" } }]).etat;
    const relu = JSON.parse(JSON.stringify(e)) as ModeleAtelier;
    expect(piece(relu, "ancienne").params.famille).toBeUndefined();
    const r = lot(relu, [{ type: "famille.configurer", params: { id: "f1", active: "M8" } }]);
    expect(Object.values(r.etat.problemes).filter((x) => x.type === "famille")).toEqual([]);
    expect(etatPieceFamille(r.etat, piece(r.etat, "ancienne")).etat).toBe("a-jour");
  });
});

describe("pièce de famille : copie, version restaurée, échanges (précision 3 du visa)", () => {
  it("copie et JSON relu (version enregistrée puis restaurée) : le lien suit ; IFC : géométrie écrite, lien non porté et dit", async () => {
    const { exporterIfc } = await import("../../echanges/ifc.js");
    const { exporterBibliotheque, modeleDepuisBibliotheque } = await import("../../echanges/bibliotheque.js");
    const e = poser(base(), { largeur: "a" });
    const c = lot(e, [{ type: "transformer.copier", params: { dx: 1, dy: 0 }, cibles: ["p1"] }]);
    const copie = Object.values(c.etat.objets).find((o) => o.classe === "piece-mecanique" && o.id !== "p1") as Occurrence<"piece-mecanique">;
    expect(copie.params.famille).toEqual(piece(e, "p1").params.famille);
    expect(piecesDeFamille(c.etat, "f1")).toHaveLength(2);
    const restaure = JSON.parse(JSON.stringify(e)) as ModeleAtelier;
    expect(piece(restaure, "p1").params.famille).toEqual(piece(e, "p1").params.famille);
    expect(etatPieceFamille(restaure, piece(restaure, "p1")).etat).toBe("a-jour");
    const ifc = exporterIfc(e, { projet: { id: "proj", nom: "Recette", code: "R" }, revision: 1, horodatage: "2026-12-25T00:00:00Z" });
    expect(ifc.rapport.remarques.some((r) => /1 pièce\(s\) de famille .* lien avec la famille non porté par l'IFC/.test(r))).toBe(true);
    // Bibliothèque : la famille (définition) fait l'aller-retour, ses tailles comprises.
    const relue = modeleDepuisBibliotheque(JSON.stringify(exporterBibliotheque(e, "Recette"))).modele;
    expect(relue.definitions["f1"]?.params).toEqual(e.definitions["f1"]?.params);
  });

  it("relecture du 25.12 : poteau déplacé de 10 m puis taille changée → le déplacement est connu avant la mise à jour ; le lien n'est pas modifiable à la main", () => {
    let e = poser(base(), { largeur: "a" });
    e = lot(e, [{ type: "objet.modifier", params: { id: "po", params: { point: pt(12, 1) } } }]).etat;
    // Le poteau a bougé, la taille non : la pièce reste à jour et ne bouge pas.
    expect(etatPieceFamille(e, piece(e, "p1")).etat).toBe("a-jour");
    e = lot(e, [{ type: "famille.definir", params: { ...FAMILLE, active: "M8" } }]).etat;
    expect(etatPieceFamille(e, piece(e, "p1")).etat).toBe("en-retard");
    expect(deplacementSuiviFamille(e, piece(e, "p1"))).toBeCloseTo(10, 6);
    // Refuser (ne rien envoyer) ne change rien ; confirmer déplace la pièce de la distance annoncée.
    const avant = piece(e, "p1").params.maillage.positions;
    const r = lot(e, [{ type: "pieceMecanique.suivreFamille", params: { ids: ["p1"] } }]);
    const apres = r.etat;
    // Annuler après confirmation rend exactement l'état d'avant (pièce, lien, problèmes).
    const annule = lot(apres, [r.inverse]).etat;
    expect(annule.objets).toEqual(e.objets);
    expect(annule.problemes).toEqual(e.problemes);
    const dx = (Math.max(...piece(apres, "p1").params.maillage.positions.filter((_, i) => i % 3 === 0)) - Math.max(...avant.filter((_, i) => i % 3 === 0)));
    expect(Math.abs(dx - 10)).toBeLessThan(0.1);
    expect(deplacementSuiviFamille(apres, piece(apres, "p1"))).toBe(0);
    for (const type of ["pieceMecanique.modifier", "objet.modifier"]) {
      expect(() => lot(e, [{ type, params: { id: "p1", params: { famille: { ...piece(e, "p1").params.famille!, versionFamille: 99 } } } }])).toThrow(/lien de famille non modifiables/);
    }
  });
});
