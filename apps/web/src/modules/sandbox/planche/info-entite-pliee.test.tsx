import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { lireModelePlanche } from "@parcours/sandbox-planche-model";
import { tn } from "../messages";
import { PanneauInfoEntite, type ActionsInfoEntite, type NomExtension } from "./panneaux-objets";

const vide = () => ({ sommets: {}, aretes: {}, faces: {}, courbes: {}, occurrences: {} });
const pose = (id: string, definition: string) => ({ id, definition, transformation: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] });
const definition = (id: string, x: object = {}) => ({ id, nom: id, genre: "composant", contenu: vide(), ...x });
function rendu(selection: string[], definitions: Record<string, object>, objet: object = {}, props: { nomExtension?: NomExtension } = {}, annotations?: object) {
  const occurrences = Object.fromEntries(Object.keys(definitions).map((d, i) => [`o${i + 1}`, { ...pose(`o${i + 1}`, d), ...objet }]));
  const modele = lireModelePlanche({ racine: { ...vide(), occurrences }, definitions, prochainId: 50, ...(annotations ? { annotations } : {}) });
  if (!modele) throw Error("fixture");
  const actions = { classerIfc: () => undefined, classerPlusieursIfc: () => undefined } as unknown as ActionsInfoEntite;
  return renderToStaticMarkup(<PanneauInfoEntite modele={modele} selection={selection} dans={undefined} lecture={false} separateur="," actions={actions} {...props} />);
}
/** Résumé d'une section, sans balises. */
const resume = (html: string, nom: string) =>
  new RegExp(`data-section-pliable="${nom}"[\\s\\S]*?planche-section-resume">([\\s\\S]*?)</summary>`).exec(html)?.[1]?.replace(/<[^>]+>/g, "");

describe("Info entité : sections pliées", () => {
  it("BIM, Propriétés et Données attachées sont des sections de la Planche, pliées, chacune avec son résumé", () => {
    const html = rendu(["o1"], { d1: definition("d1", { classeIfc: { classe: "IfcColumn" } }) });
    expect([...html.matchAll(/data-section-pliable="([^"]+)"/g)].map((x) => x[1])).toEqual(["position", "niveau", "bim", "bim-proprietes", "bim-donnees", "affichage"]);
    expect(html).not.toMatch(/<details[^>]* open/);
    expect(html.match(/<details/g)).toHaveLength(html.match(/<details class="planche-section-pliable"/g)!.length);
    expect(resume(html, "bim")).toBe("Poteau (IfcColumn)");
    expect(resume(html, "bim-proprietes")).toBe("Aucune");
    expect(resume(html, "bim-donnees")).toBe("Aucune");
  });

  it("le résumé BIM dit la pièce, les codes et le nombre de propriétés", () => {
    const html = rendu(["o1"], { d1: definition("d1", {
      classeIfc: { classe: "IfcSlab", predefini: "LANDING" },
      classifications: [{ table: "Table", edition: "2026", source: "Essai", code: "B 2.1", libelle: "Essai" }],
      proprietesIfc: [{ nom: "Essai", proprietes: [{ nom: "Repere", genre: "texte", valeur: "A" }, { nom: "Hauteur", genre: "longueur", valeur: null }] }],
    }) });
    expect(resume(html, "bim")).toBe("Palier (IfcSlab, LANDING) · B 2.1 · 2 propriétés");
    expect(resume(rendu(["o1"], { d1: definition("d1") }), "bim")).toBe("Générique (IfcBuildingElementProxy)");
  });

  it("un nom de niveau saisi n'est jamais traduit dans un résumé", () => {
    const html = rendu(["o1"], { d1: definition("d1") }, { niveau: "n1" }, {}, { guides: {}, cotes: {}, textes: {}, plansDeCoupe: {}, materiaux: {}, balises: {}, niveaux: { n1: { id: "n1", nom: "Toiture", altitude: 0, hauteur: 3 } } });
    expect(html).toContain('<span class="est-abregeable" translate="no">Toiture</span>');
    expect(resume(html, "niveau")).toMatch(/^Toiture/);
  });

  it("chaque rubrique a son propre terme pour un lecteur d'écran", () => {
    const html = rendu(["o1"], { d1: definition("d1") });
    expect(html).toMatch(/<dt class="sr-only">BIM<\/dt><dd [^>]*data-planche-info-bim=/);
    expect(html.match(/<dt class="sr-only">/g)).toHaveLength(html.match(/planche-info-section"/g)!.length);
  });

  it("données attachées : le nom de l'extension, ou « non installée » avec son identifiant", () => {
    const d = { d1: definition("d1", { donnees: { "exemple-suivi": { lot: "A" } } }) };
    expect(resume(rendu(["o1"], d, {}, { nomExtension: () => "Suivi de chantier" }), "bim-donnees")).toBe("1 jeu : Suivi de chantier (1)");
    expect(resume(rendu(["o1"], d, {}, { nomExtension: () => null }), "bim-donnees")).toBe("1 jeu : extension non installée « exemple-suivi » (1)");
  });

  it("Position et Affichage disent l'essentiel pliés ; un nom vide se lit « Sans nom », jamais l'identifiant", () => {
    const html = rendu(["o1"], { d1: definition("d1") });
    expect(resume(html, "position")).toBe("X 0 · Y 0 · Z 0 (m)");
    expect(resume(html, "niveau")).toMatch(/^Sans niveau/);
    expect(resume(html, "affichage")).toBe("Visible");
    expect(html).toContain('placeholder="Sans nom"');
    expect(html).not.toContain('placeholder="o1"');
  });

  it("Affichage dit « Verrouillé » et « Masqué »", () => {
    expect(resume(rendu(["o1"], { d1: definition("d1") }, { verrouille: true }), "affichage")).toBe("Verrouillé");
    expect(resume(rendu(["o1"], { d1: definition("d1") }, { verrouille: true, masquee: true }), "affichage")).toBe("Verrouillé, Masqué");
  });

  it("plusieurs objets : la classe commune, sinon toutes, au-delà de deux leur nombre", () => {
    const colonne = { classeIfc: { classe: "IfcColumn" } };
    expect(resume(rendu(["o1", "o2"], { d1: definition("d1", colonne), d2: definition("d2", colonne) }), "bim")).toBe("Poteau (IfcColumn)");
    expect(resume(rendu(["o1", "o2"], { d1: definition("d1", colonne), d2: definition("d2") }), "bim")).toBe("Poteau (IfcColumn) : 1 · Générique (IfcBuildingElementProxy) : 1");
    const trois = rendu(["o1", "o2", "o3"], { d1: definition("d1", colonne), d2: definition("d2"), d3: definition("d3", { classeIfc: { classe: "IfcBeam" } }) });
    expect(resume(trois, "bim")).toBe("3 classes différentes");
  });

  it("les nombres s'accordent, zéro compris", () => {
    expect([0, 1, 2].map((n) => tn("planche.info.resume.baies", n, {}, "fr"))).toEqual(["0 baie", "1 baie", "2 baies"]);
    expect([0, 1, 2].map((n) => tn("planche.bim.nombre-proprietes", n, {}, "en"))).toEqual(["0 properties", "1 property", "2 properties"]);
  });
});
