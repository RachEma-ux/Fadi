import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Disponibilite, restreindreCellule } from "./Disponibilite";

const comptes = { publie: 0, verifie: 0, declare: 1, candidat: 0, aucun: 0 };
const cellule = (code: string, nom: string, ref: string) => ({
  code, famille: "C01", nom, etat: "declare", sources: { publie: 0, verifie: 0, declare: 1, candidat: 0 },
  entrees: [{ type: "registre", ref, etat: "declare", motif: "declare", justification: null }],
});
const matrice = {
  territoire: { nom: "Témoin" }, totaux: comptes, sources: {}, publications: {},
  domaines: [{ code: "C", nom: "Milieux", comptes, familles: [{ code: "C01", nom: "Topographie", comptes,
    cellules: [cellule("C01.01", "Altitude", "s1"), cellule("C01.02", "Relief de surface", "s2")] }] }],
};
const rendre = (props: { sources: ReadonlySet<string> | null; restriction?: ReadonlySet<string> | null; recherche: string }) =>
  renderToStaticMarkup(createElement(Disponibilite, {
    lecture: { etat: { etat: "pret", r: { matrice, correspondances: null } }, relancer: () => {} } as never,
    onEmprises: () => {}, visible: true, domaine: "", famille: "", sous: "", sources: props.sources,
    restriction: props.restriction, rechercheTaxonomie: props.recherche, projections: null, erreurProjections: false,
    relancerProjections: () => {}, regroupement: "domaine", nature: "", onOuvrir: () => {},
  }));

describe("Disponibilité et axes croisés", () => {
  it("la recherche de taxonomie élargit l'ensemble de recherche", () => {
    expect(rendre({ sources: new Set(["s1"]), recherche: "relief" })).toContain('data-gd-dispo-sous-famille="C01.02"');
  });

  it("la recherche de taxonomie ne lève jamais la restriction des axes", () => {
    const texte = rendre({ sources: new Set(["s1"]), restriction: new Set(["s1"]), recherche: "relief" });
    expect(texte).toContain('data-gd-dispo-sous-famille="C01.01"');
    expect(texte).not.toContain('data-gd-dispo-sous-famille="C01.02"');
  });

  it("une cellule mixte n'ouvre que les références retenues par les axes", () => {
    const mixte = { ...cellule("C01.01", "Altitude", "s1"), entrees: [
      { type: "registre", ref: "s1", etat: "declare", motif: "declare", justification: null },
      { type: "registre", ref: "s2", etat: "declare", motif: "declare", justification: null },
      { type: "publication", ref: "v1", etat: "publie", motif: "publie", justification: null },
    ] } as never;
    expect(restreindreCellule(mixte, new Set(["s1"])).entrees.map((e) => e.ref)).toEqual(["s1", "v1"]);
    expect(restreindreCellule(mixte, null).entrees).toHaveLength(3);
  });
});
