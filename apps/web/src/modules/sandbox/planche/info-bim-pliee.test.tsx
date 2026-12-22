import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { lireModelePlanche } from "@parcours/sandbox-planche-model";
import { PanneauInfoEntite, type ActionsInfoEntite, type NomExtension } from "./panneaux-objets";

const vide = () => ({ sommets: {}, aretes: {}, faces: {}, courbes: {}, occurrences: {} });
const pose = (id: string, definition: string) => ({ id, definition, transformation: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] });
const definition = (id: string, x: object = {}) => ({ id, nom: id, genre: "composant", contenu: vide(), ...x });
function rendu(selection: string[], definitions: Record<string, object>, props: { nomExtension?: NomExtension } = {}) {
  const occurrences = Object.fromEntries(Object.keys(definitions).map((d, i) => [`o${i + 1}`, pose(`o${i + 1}`, d)]));
  const modele = lireModelePlanche({ racine: { ...vide(), occurrences }, definitions, prochainId: 50 });
  if (!modele) throw Error("fixture");
  const actions = { classerIfc: () => undefined, classerPlusieursIfc: () => undefined } as unknown as ActionsInfoEntite;
  return renderToStaticMarkup(<PanneauInfoEntite modele={modele} selection={selection} dans={undefined} lecture={false} separateur="," actions={actions} {...props} />);
}
/** Résumé d'une section, sans balises. */
const resume = (html: string, nom: string) =>
  new RegExp(`data-section-pliable="${nom}"[\\s\\S]*?planche-section-resume">([\\s\\S]*?)</summary>`).exec(html)?.[1]?.replace(/<[^>]+>/g, "");

describe("Info entité : rubrique BIM pliée", () => {
  it("BIM, Propriétés et Données attachées sont des sections de la Planche, pliées, chacune avec son résumé", () => {
    const html = rendu(["o1"], { d1: definition("d1", { classeIfc: { classe: "IfcColumn" } }) });
    expect([...html.matchAll(/data-section-pliable="([^"]+)"/g)].map((x) => x[1])).toEqual(["bim", "bim-proprietes", "bim-donnees"]);
    expect(html).not.toMatch(/<details[^>]* open/);
    expect(html.match(/<details/g)).toHaveLength(html.match(/<details class="planche-section-pliable"/g)!.length);
    expect(resume(html, "bim")).toBe("Poteau (IfcColumn)");
    expect(resume(html, "bim-proprietes")).toBe("aucune");
    expect(resume(html, "bim-donnees")).toBe("aucune");
  });

  it("le résumé BIM dit la pièce, les codes et le nombre de propriétés", () => {
    const html = rendu(["o1"], { d1: definition("d1", {
      classeIfc: { classe: "IfcSlab", predefini: "LANDING" },
      classifications: [{ table: "Table", edition: "2026", source: "Essai", code: "B 2.1", libelle: "Essai" }],
      proprietesIfc: [{ nom: "Essai", proprietes: [{ nom: "Repere", genre: "texte", valeur: "A" }, { nom: "Hauteur", genre: "longueur", valeur: null }] }],
    }) });
    expect(resume(html, "bim")).toBe("Palier (IfcSlab, LANDING) · B 2.1 · 2 propriété(s)");
    expect(resume(rendu(["o1"], { d1: definition("d1") }), "bim")).toBe("Générique (IfcBuildingElementProxy)");
  });

  it("la rubrique BIM a son propre terme pour un lecteur d'écran", () => {
    expect(rendu(["o1"], { d1: definition("d1") })).toMatch(/<dt class="sr-only">BIM<\/dt><dd [^>]*data-planche-info-bim=/);
  });

  it("données attachées : le nom de l'extension, ou « non installée » avec son identifiant", () => {
    const d = { d1: definition("d1", { donnees: { "exemple-suivi": { lot: "A" } } }) };
    expect(resume(rendu(["o1"], d, { nomExtension: () => "Suivi de chantier" }), "bim-donnees")).toBe("1 jeu(x) : Suivi de chantier (1)");
    expect(resume(rendu(["o1"], d, { nomExtension: () => null }), "bim-donnees")).toBe("1 jeu(x) : extension non installée « exemple-suivi » (1)");
  });

  it("plusieurs objets : la classe commune, sinon « Multiple »", () => {
    const colonne = { classeIfc: { classe: "IfcColumn" } };
    expect(resume(rendu(["o1", "o2"], { d1: definition("d1", colonne), d2: definition("d2", colonne) }), "bim")).toBe("Poteau (IfcColumn)");
    expect(resume(rendu(["o1", "o2"], { d1: definition("d1", colonne), d2: definition("d2") }), "bim")).toBe("Multiple");
  });
});
