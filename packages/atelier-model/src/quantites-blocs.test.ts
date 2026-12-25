import { describe, expect, it } from "vitest";
import { modeleAMetrer } from "./quantites-blocs.js";
import { CONTRAT_COMMANDES, appliquerLot, type Commande } from "./commandes/index.js";
import { csvTableau, genererTableau, rapportQuantitesHtml } from "./documents/tableaux.js";
import { csvQuantites } from "./echanges/plan.js";
import { modeleVide, type ModeleAtelier } from "./modele.js";
import { maillageObjet } from "./projection/maillage.js";
import { quantites } from "./quantites.js";
import { m, pt } from "./unites.js";

const deg = (value: number) => ({ value, unit: "deg" as const });
const lot = (etat: ModeleAtelier, commands: Commande[], id = "r") => appliquerLot(etat, { requestId: id, baseRevision: 0, contract: CONTRAT_COMMANDES, label: id, commands }).etat;

const carre = [pt(0, 0), pt(4, 0), pt(4, 3), pt(0, 3)];
const trou = [pt(1, 1), pt(2, 1), pt(2, 2), pt(1, 2)];

/** Un mur percé d'une porte et d'une fenêtre, une dalle trouée et un poteau, entrés dans le bloc « Module ». */
const module_ = (): ModeleAtelier =>
  lot(modeleVide(), [
    { type: "niveau.creer", params: { id: "n", nom: "RdC", elevation: 0, hauteur: 3 } },
    { type: "niveau.creer", params: { id: "n1", nom: "R+1", elevation: 3, hauteur: 3 } },
    { type: "mur.tracer", params: { id: "w", niveauId: "n", a: pt(0, 0), b: pt(4, 0), epaisseur: m(0.2), hauteur: m(3) } },
    { type: "ouverture.poser", params: { id: "p", classe: "porte", murHoteId: "w", position: 0.25, largeur: m(1), hauteur: m(2) } },
    { type: "ouverture.poser", params: { id: "f", classe: "fenetre", murHoteId: "w", position: 0.75, largeur: m(1), hauteur: m(1), allege: m(1) } },
    { type: "objet.creer", params: { id: "d", classe: "dalle", niveauId: "n", params: { contour: carre, trous: [trou], epaisseur: m(0.2), sens: "bas" } } },
    { type: "objet.creer", params: { id: "c", classe: "poteau", niveauId: "n", params: { point: pt(3, 2), formeId: "rectangle", largeur: m(0.3), profondeur: m(0.4), hauteur: m(3) } } },
    { type: "bloc.definir", params: { id: "module", nom: "Module", cibles: ["w", "d", "c"], pointDeBase: pt(0, 0), remplacer: true } },
  ]);

const placer = (etat: ModeleAtelier, id: string, params: Record<string, unknown> = {}, definitionId = "module") =>
  lot(etat, [{ type: "bloc.placer", params: { id, definitionId, niveauId: "n", position: pt(10, 5), ...params } }], id);

/** Sommets d'un maillage, sans doublon, au dixième de millimètre. */
const sommets = (etat: ModeleAtelier, ids: readonly string[]): string[] => {
  const vus = new Set<string>();
  for (const id of ids) {
    const p = maillageObjet(etat, etat.objets[id]!)?.positions ?? [];
    for (let i = 0; i < p.length; i += 3) vus.add([p[i]!, p[i + 1]!, p[i + 2]!].map((v) => (Math.round(v * 1e4) / 1e4 + 0).toFixed(4)).join(" "));
  }
  return [...vus].sort();
};

describe("métrés : contenu des blocs (X-073)", () => {
  it("compte les murs, ouvertures, dalles et poteaux d'un bloc comme s'il était décomposé", () => {
    const e = module_();
    const occ = Object.values(e.objets).find((o) => o.classe === "bloc-occurrence")!;
    const q = quantites(e);
    expect(q.totaux).toMatchObject({ murs: 1, longueurMurs: 4, portes: 1, fenetres: 1, dalles: 1, aireDalles: 11, poteaux: 1 });
    expect(q.blocsNonEvalues).toBeUndefined();
    const decompose = lot(e, [{ type: "transformer.decomposer", params: {}, cibles: [occ.id] }], "d");
    expect(quantites(decompose)).toEqual(q);
  });

  it("compte chaque occurrence, à son échelle, sur son niveau ; rotation et miroir ne changent rien", () => {
    let e = placer(module_(), "o2", { angle: deg(30), miroir: true });
    e = placer(e, "o3", { echelle: 2, niveauId: "n1" });
    const [rdc, r1] = quantites(e).niveaux;
    expect(rdc).toMatchObject({ murs: { nombre: 2, longueurAxe: 8, surfaceAxeHauteur: 24 }, dalles: { nombre: 2, aireBrute: 24, aireNette: 22 }, poteaux: 2 });
    // Échelle 2 : longueur × 2, aires × 4 ; la hauteur du mur est gardée, comme en 3D.
    expect(r1).toMatchObject({ murs: { nombre: 1, longueurAxe: 8, surfaceAxeHauteur: 24 }, dalles: { nombre: 1, aireBrute: 48, aireNette: 44 }, poteaux: 1, ouvertures: { portes: 1, fenetres: 1 } });
  });

  it("compte un bloc imbriqué autant de fois qu'il est placé", () => {
    let e = placer(module_(), "o2");
    const occ = Object.values(e.objets).filter((o) => o.classe === "bloc-occurrence").map((o) => o.id);
    e = lot(e, [{ type: "bloc.definir", params: { id: "paire", nom: "Paire", cibles: occ, pointDeBase: pt(0, 0), remplacer: true } }], "paire");
    e = placer(e, "p2", { echelle: 0.5 }, "paire");
    expect(quantites(e).totaux).toMatchObject({ murs: 4, longueurMurs: 12, portes: 4, fenetres: 4, dalles: 4, aireDalles: 27.5, poteaux: 4 });
  });

  it("mesure les mêmes objets que la 3D : les sommets dessinés sont ceux des objets comptés", () => {
    for (const params of [{}, { echelle: 1.5, angle: deg(20) }, { echelle: 0.5, miroir: true, angle: deg(70) }]) {
      const e = placer(module_(), "o2", params);
      const { modele, blocs } = modeleAMetrer(e);
      const comptes = sommets(modele, [...blocs.keys()].filter((id) => id.startsWith("o2:")));
      expect(comptes.length).toBeGreaterThan(20);
      expect(comptes).toEqual(sommets(e, ["o2"]));
    }
  });

  it("tableaux : une ligne par objet placé, le bloc nommé, et le même total que la synthèse", () => {
    const e = placer(module_(), "o2", { echelle: 2 });
    const murs = genererTableau(e, "murs");
    expect(murs.lignes.map((l) => [l[2], l[4], l[7]])).toEqual([["bloc « Module »", 4, 9], ["bloc « Module »", 8, 21]]);
    expect(murs.total!.slice(1, 5)).toEqual(["2 mur(s)", null, null, 12]);
    expect(genererTableau(e, "portes").lignes).toHaveLength(2);
    expect(genererTableau(e, "structure").lignes.map((l) => l[9])).toEqual([0.36, 2.88]); // section × 4, hauteur × 2
    const synthese = genererTableau(e, "synthese");
    expect(synthese.total).toEqual(["Total", null, 0, 0, 2, 12, 0, 2, 2, 55, 2, 0]);
    expect(synthese.sousSections![0]!.lignes).toHaveLength(4); // une dalle et son trou par occurrence
  });

  it("dit ce qui ne se compte pas : bloc sans définition, valeurs « non évaluées », jamais zéro ni silence", () => {
    const e = placer(module_(), "o2");
    const casse: ModeleAtelier = { ...e, objets: { ...e.objets, o2: { ...e.objets["o2"]!, definitionId: "perdu" } as ModeleAtelier["objets"][string] } };
    const q = quantites(casse);
    expect(q.totaux.murs).toBe(1);
    expect(q.blocsNonEvalues).toEqual([{ occurrenceId: "o2", niveauId: "n", nom: "perdu", motif: "définition absente" }]);
    for (const type of ["synthese", "murs", "portes", "fenetres", "structure"] as const) {
      const t = genererTableau(casse, type);
      const l = t.lignes[t.lignes.length - 1]!;
      expect(l[0]).toBe("bloc « perdu » (o2, RdC)\u00a0: définition absente");
      expect(l.slice(1).every((v) => v === null)).toBe(true);
      expect(l).toHaveLength(t.colonnes.length);
      expect(t.total![0]).toBe("Total partiel, 1 bloc non évalué");
      expect(csvTableau(t)).toContain('"Total partiel, 1 bloc non évalué"');
      expect(genererTableau(e, type).total![0]).toBe("Total");
    }
    expect(csvTableau(genererTableau(casse, "synthese"))).toContain("non évaluée");
    expect(csvQuantites(casse)).toContain('"bloc";"o2";;"perdu : définition absente";"Non évalué"');
    expect(csvQuantites(casse)).toContain("0 escaliers · compte partiel, 1 bloc non évalué");
    expect(csvQuantites(e)).not.toContain("partiel");
    const rapport = rapportQuantitesHtml(casse, { nom: "Essai", code: "E" }, 1);
    expect(rapport).toContain("définition absente");
    expect(rapport.match(/<td>Total partiel, 1 bloc non évalué<\/td>/g)).toHaveLength(4); // synthèse, murs, portes, fenêtres
  });

  it("total partiel : compte les blocs, pas les raisons", () => {
    const e = placer(placer(module_(), "o2"), "o3");
    const contenu = [{ classe: "bloc-occurrence", params: { position: pt(0, 0), angle: deg(0), echelle: 1 }, definitionId: "perdu" }, { classe: "dalle", params: {} }];
    const casse: ModeleAtelier = { ...e, definitions: { ...e.definitions, module: { ...e.definitions["module"]!, params: { ...e.definitions["module"]!.params, contenu } } } };
    expect(modeleAMetrer(casse).nonEvalues).toHaveLength(6);
    expect(genererTableau(casse, "synthese").total![0]).toBe("Total partiel, 3 blocs non évalués");
  });

  it("un mur nommé d'un nombre n'est pas remplacé par une ouverture de même rang", () => {
    const e = lot(modeleVide(), [
      { type: "niveau.creer", params: { id: "n", nom: "RdC", elevation: 0, hauteur: 3 } },
      { type: "mur.tracer", params: { id: "w1", niveauId: "n", a: pt(0, 0), b: pt(4, 0), epaisseur: m(0.2), hauteur: m(3) } },
      { type: "ouverture.poser", params: { id: "p", classe: "porte", murHoteId: "w1", position: 0.5, largeur: m(1), hauteur: m(2) } },
      { type: "mur.tracer", params: { id: "2", niveauId: "n", a: pt(0, 5), b: pt(4, 5), epaisseur: m(0.2), hauteur: m(3) } },
      { type: "mur.tracer", params: { id: "1", niveauId: "n", a: pt(0, 9), b: pt(4, 9), epaisseur: m(0.2), hauteur: m(3) } },
      { type: "bloc.definir", params: { id: "b", nom: "B", cibles: ["w1", "2", "1"], pointDeBase: pt(0, 0), remplacer: true } },
    ]);
    expect(quantites(e).totaux).toMatchObject({ murs: 3, longueurMurs: 12, portes: 1 });
  });

  it("dit un contenu inattendu ou incomplet au lieu de le taire", () => {
    const e = module_();
    const avec = (contenu: unknown[]): string[] => {
      const def = e.definitions["module"]!;
      return modeleAMetrer({ ...e, definitions: { ...e.definitions, module: { ...def, params: { ...def.params, contenu } } } as ModeleAtelier["definitions"] }).nonEvalues.map((b) => b.motif);
    };
    expect(avec([{ classe: "escalier", params: {} }])).toEqual(["élément « escalier » non compté"]);
    expect(avec([{ classe: "solide", params: {} }])).toEqual(["solide sans contour"]);
    const mur = { classe: "mur", cle: "w", params: { a: pt(0, 0), b: pt(1, 0), epaisseur: m(0.2), hauteur: m(3) } };
    expect(avec([mur, mur])).toEqual(["deux murs ont le même identifiant"]);
    expect(avec([{ classe: "esquisse", params: { type: "ligne", points: [pt(0, 0), pt(1, 0)] } }])).toEqual([]);
  });

  it("un bloc de dessin seul ne change ni les métrés ni le modèle", () => {
    let e = lot(modeleVide(), [
      { type: "niveau.creer", params: { id: "n", nom: "RdC", elevation: 0, hauteur: 3 } },
      { type: "esquisse.ligne", params: { id: "e", niveauId: "n", points: [pt(0, 0), pt(1, 0)] } },
    ]);
    e = lot(e, [{ type: "bloc.definir", params: { id: "b", nom: "B", cibles: ["e"], pointDeBase: pt(0, 0), remplacer: true } }], "b");
    expect(modeleAMetrer(e)).toMatchObject({ nonEvalues: [] });
    expect(modeleAMetrer(e).modele).toBe(e);
  });
});
