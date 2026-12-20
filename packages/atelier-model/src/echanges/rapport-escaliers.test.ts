import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { verifierModele } from "../archive.js";
import { appliquerLot, CONTRAT_COMMANDES, type Commande } from "../commandes/index.js";
import { importerModeleNatif, type JeuNatif } from "../import/natif.js";
import { modeleVide, objetsDeClasse, type ModeleAtelier } from "../modele.js";
import { lireStep } from "../studio/import-ifc/step.js";
import { m, pt } from "../unites.js";
import { exporterIfc, guidIfc } from "./ifc.js";
import { indexerArriveesEscaliers, lireEtatEscalierIfc, MOTIFS_ESCALIER } from "./rapport-escaliers.js";

const choix = { projet: { id: "q05-test", nom: "Témoin synthétique", code: "Q05" }, revision: 1, horodatage: "2026-12-20T00:00:00Z" };
const appliquer = (etat: ModeleAtelier, requestId: string, commands: Commande[]) =>
  appliquerLot(etat, { requestId, baseRevision: 0, contract: CONTRAT_COMMANDES, label: requestId, commands });

function temoinNatif() {
  return appliquer(modeleVide(), "q05-test", [
    { type: "niveau.creer", params: { id: "bas", nom: "Bas", elevation: 0, hauteur: 3 } },
    { type: "niveau.creer", params: { id: "haut", nom: "Haut", elevation: 3, hauteur: 3 } },
    { type: "escalier.volees", params: { niveauId: "bas", points: [pt(0, 0), pt(4, 0), pt(4, 3)], largeur: m(1),
      hauteurAFranchir: m(3), contremarches: 18, epaisseurPalier: m(0.2), niveauArriveeId: "haut" } },
  ]).etat;
}

describe("Q05 · états de représentation et liaisons d’escalier dans le rapport IFC", () => {
  it("une volée créée nativement conserve son occurrence et ses liens exacts à la relecture, sans créer d’IfcStairFlight", () => {
    const etat = temoinNatif();
    const avant = JSON.stringify(etat);
    const relu = verifierModele(JSON.parse(avant));
    expect(relu.ok).toBe(true);
    if (!relu.ok) return;
    const { rapport, contenu } = exporterIfc(relu.modele, choix);
    const lignes = rapport.escaliers ?? [];
    expect(lignes.length).toBe(2);
    const produits = [...lireStep(contenu).entites.values()];
    expect(produits.some((p) => p.type === "IFCSTAIRFLIGHT")).toBe(false);
    for (const o of objetsDeClasse(etat, "escalier")) {
      const l = lignes.find((x) => x.occurrenceId === o.id);
      expect(l).toMatchObject({ groupeDeclare: o.params.groupe, groupeNatif: { etat: "atteste", id: o.groupeId },
        volee: { etat: "atteste", id: o.id }, depart: { etat: "atteste", id: "bas" },
        arrivee: { etat: "atteste", id: "haut" }, corps: "produit", motif: null });
      const p = produits.find((x) => x.type === "IFCSTAIR" && x.attrs[0]?.t === "str"
        && x.attrs[0].v === guidIfc(`${choix.projet.id}|${o.id}`));
      expect(p?.attrs[6]?.t).toBe("ref");
    }
    expect(JSON.stringify(etat) === avant).toBe(true);
  });

  it("motif du corps et état des liens restent distincts ; aucune réidentification de la volée copiée ou de l’arrivée ambiguë", () => {
    const etat = temoinNatif();
    const o = objetsDeClasse(etat, "escalier")[0]!;
    etat.relations["l-a"] = { id: "l-a", kind: "relie", sourceId: o.id, targetId: "haut", params: {} };
    etat.relations["l-b"] = { id: "l-b", kind: "relie", sourceId: o.id, targetId: "bas", params: {} };
    const liens = indexerArriveesEscaliers(etat);
    expect(lireEtatEscalierIfc(etat, o, false, liens)).toMatchObject({
      corps: "sans-corps", motif: "representation-non-produite-technique", arrivee: { etat: "NE", motif: "reference-divergente" },
    });
    const copie = { ...o, id: "copie", params: { ...o.params, niveauArriveeId: "inconnu", largeur: m(0) } };
    expect(lireEtatEscalierIfc(etat, copie, false, liens)).toMatchObject({
      motif: "geometrie-non-evaluee", volee: { etat: "NE", motif: "reference-divergente" },
      arrivee: { etat: "NE", motif: "reference-inconnue" },
    });
    const perime = { ...o, groupeId: "groupe-inconnu", params: { ...o.params, referencePlanSeulement: true } };
    expect(lireEtatEscalierIfc(etat, perime, false, liens)).toMatchObject({
      motif: "reference-plan-sans-corps", groupeNatif: { etat: "NE", motif: "reference-inconnue" }, volee: { etat: "NE" },
    });
  });

  it("P.118 : cinq références de plan déclarées, sans corps ni identité de volée inventée", () => {
    const jeu = JSON.parse(readFileSync(new URL("../../../../apps/api/src/data/examples/p118-native-model.json", import.meta.url), "utf8")) as JeuNatif;
    const etat = importerModeleNatif(jeu).modele;
    const instantane = JSON.stringify(etat);
    const resultat = exporterIfc(etat, choix);
    const lignes = resultat.rapport.escaliers ?? [];
    const references = lignes.filter((l) => l.motif === "reference-plan-sans-corps");
    expect(lignes.length).toBe(32);
    expect(lignes.filter((l) => l.corps === "produit").length).toBe(27);
    expect(references.length).toBe(5);
    expect(references.every((l) => l.corps === "sans-corps" && !!l.groupeDeclare && l.volee.etat === "NE")).toBe(true);
    expect(references.filter((l) => l.arrivee.etat === "atteste").length).toBe(3);
    expect(references.filter((l) => l.arrivee.etat === "NE").length).toBe(2);
    const tab = resultat.rapport.classes.find((l) => l.classe === "escalier" && l.representation === "—");
    expect(tab?.remarques).toEqual([MOTIFS_ESCALIER["reference-plan-sans-corps"]]);
    expect(JSON.stringify(etat) === instantane).toBe(true);
  });
});
