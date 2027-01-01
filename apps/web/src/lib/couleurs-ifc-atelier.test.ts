import { appliquerLot, CONTRAT_COMMANDES, exporterIfc, modeleVide as atelierVide } from "@parcours/atelier-model";
import * as posee from "@parcours/planche-model";
import { importerIfcStructure, lireIfcStructure, modeleVide } from "@parcours/sandbox-planche-model";
import { describe, expect, it } from "vitest";

/** X-401 puis X-402 : une Planche peinte, posée dans l'Atelier et exportée, revient avec ses matières. */
describe("couleurs d'une Planche posée, de l'export de l'Atelier à l'import de la Planche", () => {
  it("nom, couleur et transparence de la matière de l'objet et de la face peinte", () => {
    const plan = posee.ajouterRectangle(posee.modeleVide(), { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }).modele;
    const boite = posee.pousserTirer(plan, Object.keys(plan.racine.faces)[0]!, 1).modele;
    const groupe = posee.modifierAnnotations(posee.grouper(boite, Object.keys(boite.racine.faces)).modele, (a) => {
      a.materiaux["m1"] = { id: "m1", nom: "Enduit ocre", couleur: "#cc9933" };
      a.materiaux["m2"] = { id: "m2", nom: "Vitrage « été »", couleur: "#99ccff", opacite: 0.25 } as never;
    }).modele;
    const objet = Object.values(groupe.racine.occurrences)[0]!;
    const face = Object.keys(groupe.definitions[objet.definition]!.contenu.faces)[0]!;
    const peint = posee.peindreFaces(posee.peindreOccurrences(groupe, [objet.id], "m1").modele, [face], "m2", { dans: objet.id }).modele;
    const etat = appliquerLot(atelierVide(), { requestId: "t", baseRevision: 0, contract: CONTRAT_COMMANDES, label: "t", commands: [{ type: "planche.creer", params: { id: "pl", nom: "Volume", modele: JSON.parse(JSON.stringify(peint)) } }] }).etat;
    const { contenu } = exporterIfc(etat, { projet: { id: "p", nom: "Essai", code: "E" }, revision: 1, horodatage: "2026-12-25T18:00:00" });

    const lecture = lireIfcStructure(contenu);
    expect(lecture.couleurs).toMatchObject({ objets: 1, perdues: 0, enTrop: 0 });
    const { modele, peints } = importerIfcStructure(modeleVide(), lecture, { niveaux: false, trame: false, georef: false, couleurs: true }, "atelier.ifc");
    expect(peints).toBe(1);
    const materiaux = modele.annotations!.materiaux;
    expect(Object.values(materiaux).map(({ id: _id, ...x }) => x).sort((a, b) => (a.nom < b.nom ? -1 : 1))).toEqual([{ nom: "Enduit ocre", couleur: "#cc9933" }, { nom: "Vitrage « été »", couleur: "#99ccff", opacite: 0.25 }]);
    const recu = Object.values(modele.racine.occurrences)[0]!;
    const rectos = Object.values(modele.definitions[recu.definition]!.contenu.faces).map((f) => materiaux[(f.materiauRecto ?? recu.materiau)!]!.nom);
    expect(rectos.filter((n) => n === "Vitrage « été »")).toHaveLength(1);
    expect(rectos.filter((n) => n === "Enduit ocre")).toHaveLength(5);
  });
});
