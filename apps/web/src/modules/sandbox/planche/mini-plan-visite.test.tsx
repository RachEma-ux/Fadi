import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { DonneesPlanVisite, LocalPlan } from "@parcours/sandbox-planche-model";
import { MiniPlanVisite, portesNommees, type PorteVisible } from "./mini-plan-visite";

const local = (id: string, niveau: string): LocalPlan => ({ id, nom: `Pièce ${id}`, niveau, centre: { x: 2, y: 2 }, contours: [[{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 0, y: 4 }]] });
const donnees: DonneesPlanVisite = {
  niveaux: [{ id: "toit", nom: "R+1", rang: 1 }, { id: "rez", nom: "RDC", rang: 0 }],
  locaux: [local("A", "rez")], degagements: [], passages: [],
};
const visiteur = { niveau: "rez", x: 1, y: 1, direction: { x: 0, y: 1 } };
const porte = (nom: string, x: number, distance: number, y = 300): PorteVisible => ({ passage: `p-${nom}`, local: nom, nom, x, y, distance });

describe("Mini-plan de la visite", () => {
  it("s'ouvre réduit : la pièce du visiteur et sa flèche, un nom accessible sur chaque bouton", () => {
    const r = renderToStaticMarkup(<MiniPlanVisite donnees={donnees} visiteur={visiteur} local="A" acces={() => ({ aPied: true, direct: true })} onAller={() => {}} />);
    expect(r).toContain('data-visite-plan="reduit"');
    expect(r).toContain('data-visite-plan-piece="A" data-ici=""');
    expect(r).toContain("data-visite-plan-visiteur");
    expect(r).toContain('aria-label="Ouvrir le plan de la visite (P)"');
    expect(r).toContain('aria-label="Replier le plan"');
  });

  it("hors du dessin, la flèche reste au bord du cadre", () => {
    const fleche = (x: number) => /translate\(([\d.-]+) ([\d.-]+)\)[^>]*data-visite-plan-visiteur="(\w*)"/.exec(
      renderToStaticMarkup(<MiniPlanVisite donnees={donnees} visiteur={{ ...visiteur, x }} local={null} acces={() => ({ aPied: true, direct: true })} onAller={() => {}} />))!;
    expect(fleche(1)[3]).toBe("");
    const loin = fleche(60);
    expect(loin[3]).toBe("bord");
    for (const v of [loin[1], loin[2]]) expect(Number(v)).toBeGreaterThanOrEqual(16), expect(Number(v)).toBeLessThanOrEqual(112 - 16);
  });

  it("n'affiche rien sans pièce à visiter", () => {
    expect(renderToStaticMarkup(<MiniPlanVisite donnees={{ ...donnees, locaux: [] }} visiteur={visiteur} local={null} acces={() => ({ aPied: true, direct: true })} onAller={() => {}} />)).toBe("");
  });
});

describe("Noms posés sur les portes", () => {
  it("garde les plus proches, trois au plus au téléphone", () => {
    const portes = [porte("loin", 190, 9, 100), porte("près", 190, 1, 200), porte("milieu", 190, 4, 300), porte("moyen", 190, 6, 400)];
    expect(portesNommees(portes, 390, true).map((p) => p.nom)).toEqual(["près", "milieu", "moyen"]);
    expect(portesNommees(portes, 1280, false)).toHaveLength(4);
  });

  it("efface la plus lointaine de deux portes superposées et garde les noms entiers dans la zone", () => {
    expect(portesNommees([porte("derrière", 200, 8), porte("devant", 210, 2)], 390, true).map((p) => p.nom)).toEqual(["devant"]);
    const [bord] = portesNommees([porte("Bureau", -50, 2)], 390, true);
    expect(bord!.x).toBe(8 + (46 + 6 * 8) / 2);
  });
});
