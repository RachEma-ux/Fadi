/** Borne des coordonnées (DA-01-01) : saisie, résultat d'une transformation, import, et objets déjà hors borne. */
import { describe, expect, it } from "vitest";
import { BORNE_COORDONNEE } from "./bornes.js";
import { CONTRAT_COMMANDES, appliquerLot, type Commande } from "./commandes/index.js";
import { commandesImportDxf } from "./echanges/import-dxf.js";
import { modeleVide, type ModeleAtelier } from "./modele.js";
import { m, pt } from "./unites.js";

let n = 0;
const lot = (etat: ModeleAtelier, ...commands: Commande[]) => appliquerLot(etat, { requestId: `b${++n}`, baseRevision: 0, contract: CONTRAT_COMMANDES, label: "essai", commands });
const mur = (id: string, x: number): Commande => ({ type: "mur.tracer", params: { id, niveauId: "rdc", a: pt(x, 0), b: pt(x - 4, 0), epaisseur: m(0.2), hauteur: m(3) } });
const depart = lot(modeleVide(), { type: "niveau.creer", params: { id: "rdc", nom: "RDC", elevation: 0, hauteur: 3 } }, mur("m1", 4)).etat;
const refus = /valeur hors borne \(-?\d+ m, pour 10000000 m au plus/;

describe("borne des coordonnées", () => {
  it("la borne est admise, un mètre de plus est refusé, des deux côtés de l'origine", () => {
    expect(lot(depart, mur("m2", BORNE_COORDONNEE)).etat.objets["m2"]).toBeDefined();
    expect(() => lot(depart, mur("m2", BORNE_COORDONNEE + 1))).toThrow(refus);
    expect(() => lot(depart, mur("m2", -BORNE_COORDONNEE))).toThrow(refus); // l'autre bout est 4 m plus loin
  });

  it("le refus nomme l'objet et la commande, et laisse le modèle intact", () => {
    const avant = JSON.stringify(depart);
    expect(() => lot(depart, mur("m2", 8), mur("m3", 1e12))).toThrow(/^commands\[1\]\.\S+ : m3 : valeur hors borne/);
    expect(JSON.stringify(depart)).toBe(avant);
  });

  it("une longueur, un rayon et chaque point d'une liste sont bornés", () => {
    expect(() => lot(depart, { type: "esquisse.cercle", params: { id: "c", niveauId: "rdc", points: [], centre: pt(0, 0), rayon: m(1e8) } })).toThrow(refus);
    expect(() => lot(depart, { type: "esquisse.polyligne", params: { id: "p", niveauId: "rdc", points: [pt(0, 0), pt(1, 1), pt(2, 1e8)], ferme: false } })).toThrow(refus);
    expect(() => lot(depart, { type: "objet.modifier", params: { id: "m1", params: { hauteur: m(1e8) } } })).toThrow(refus);
  });

  it("un déplacement dont le résultat sort de la borne est refusé", () => {
    const loin = lot(depart, mur("m2", BORNE_COORDONNEE - 10)).etat;
    const deplacer = (d: number): Commande => ({ type: "transformer.deplacer", params: { dx: d, dy: 0 }, cibles: ["m2"] });
    expect(lot(loin, deplacer(5)).effets.modifies).toContain("m2");
    expect(() => lot(loin, deplacer(50))).toThrow(refus);
  });

  it("un objet déjà hors borne reste modifiable, supprimable, et l'annulation passe", () => {
    const ancien = JSON.parse(JSON.stringify(depart)) as ModeleAtelier;
    (ancien.objets["m1"]!.params as { b: { x: number } }).b.x = 5e7;
    const r = lot(ancien, { type: "objet.modifier", params: { id: "m1", params: { epaisseur: m(0.3) } } });
    expect(lot(r.etat, r.inverse).etat).toEqual(ancien);
    const s = lot(ancien, { type: "objet.supprimer", params: { id: "m1" } });
    expect(s.effets.supprimes).toEqual(["m1"]);
    expect(lot(s.etat, s.inverse).etat).toEqual(ancien);
  });

  it("import DXF : une entité égarée est laissée de côté et comptée, le reste du fichier entre", () => {
    const ligne = (x: number) => `0\nLINE\n8\n0\n10\n${x}\n20\n0\n11\n${x + 1}\n21\n1\n`;
    const texte = `0\nSECTION\n2\nHEADER\n9\n$INSUNITS\n70\n6\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n${ligne(0)}${ligne(1e20)}${ligne(3)}0\nENDSEC\n0\nEOF\n`;
    const r = commandesImportDxf(depart, texte, { niveauId: "rdc", repere: "local", uniteSiAbsente: "m", source: "plan.dxf" });
    expect(r.rapport.entites).toEqual([{ type: "LINE", lues: 3, importees: 2, remarque: "à plus de 10000 km de l'origine : non importé" }]);
    const apres = r.lots.reduce((e, l) => lot(e, ...l.commands).etat, depart);
    expect(Object.values(apres.objets).filter((o) => o.classe.startsWith("esquisse"))).toHaveLength(2);
  });

  it("import DXF : une hachure ou une cote dont une partie est égarée compte comme importée en partie", () => {
    const contour = (x: number) => `92\n2\n72\n0\n73\n1\n93\n3\n10\n${x}\n20\n0\n10\n${x + 4}\n20\n0\n10\n${x}\n20\n4\n97\n0\n`;
    const hachure = (...xs: number[]) => `0\nHATCH\n8\n0\n2\nANSI31\n70\n0\n91\n${xs.length}\n${xs.map(contour).join("")}75\n0\n`;
    const cote = (x: number) => `0\nDIMENSION\n8\n0\n70\n70\n10\n0\n20\n0\n13\n1\n23\n1\n14\n${x}\n24\n2\n`;
    const importer = (corps: string) => commandesImportDxf(depart, `0\nSECTION\n2\nHEADER\n9\n$INSUNITS\n70\n6\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n${corps}0\nENDSEC\n0\nEOF\n`, { niveauId: "rdc", repere: "local", uniteSiAbsente: "m", source: "plan.dxf" });
    const poses = (r: ReturnType<typeof importer>, type: string) => r.lots.flatMap((l) => l.commands).filter((c) => c.type === type).length;
    const partie = importer(hachure(0, 1e9));
    expect(poses(partie, "esquisse.hachure")).toBe(1);
    expect(partie.rapport.entites).toEqual([{ type: "HATCH", lues: 1, importees: 1, remarque: "en partie à plus de 10000 km de l'origine : seul le reste est importé" }]);
    // Tout est loin : rien n'entre, et le compte de l'entité précédente ne déborde pas sur la suivante.
    const suite = importer(hachure(0) + hachure(1e9, 2e9));
    expect(poses(suite, "esquisse.hachure")).toBe(1);
    expect(suite.rapport.entites[0]).toMatchObject({ lues: 2, importees: 1 });
    expect(suite.rapport.entites[0]!.remarque).toContain("à plus de 10000 km de l'origine : non importé");
    expect(suite.rapport.entites[0]!.remarque).not.toContain("en partie");
    expect(importer(cote(1e9)).rapport.entites).toEqual([{ type: "DIMENSION", lues: 1, importees: 0, remarque: "à plus de 10000 km de l'origine : non importé" }]);
  });
});
