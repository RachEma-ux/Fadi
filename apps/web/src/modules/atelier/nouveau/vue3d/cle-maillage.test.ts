import { CONTRAT_COMMANDES, appliquerLot, m, maillageObjet, modeleVide, pt, type Commande, type ModeleAtelier } from "@parcours/atelier-model";
import { describe, expect, it } from "vitest";
import { cleMaillage } from "./cle-maillage";

const faire = (e: ModeleAtelier, ...commands: Commande[]) => appliquerLot(e, { requestId: "r", baseRevision: 0, contract: CONTRAT_COMMANDES, label: "r", commands });
const cle = (e: ModeleAtelier) => cleMaillage(e, e.objets["w"]!, "n");
const forme = (e: ModeleAtelier) => JSON.stringify(maillageObjet(e, e.objets["w"]!)!.positions);

describe("clé du maillage d'un mur", () => {
  it.each(["porte", "fenetre", "ouverture"])("haut cintré d'une baie (%s) : pose, annulation et rétablissement refont le percement", (classe) => {
    const droit = faire(modeleVide(),
      { type: "niveau.creer", params: { id: "n0", nom: "Rez", elevation: 0, hauteur: 3 } },
      { type: "mur.tracer", params: { id: "w", niveauId: "n0", a: pt(0, 0), b: pt(6, 0), epaisseur: m(0.2), hauteur: m(3) } },
      { type: "ouverture.poser", params: { id: "o", classe, murHoteId: "w", position: 0.5, largeur: m(1), hauteur: m(2), ...(classe === "fenetre" ? { allege: m(0.5) } : {}) } }).etat;
    const pose = faire(droit, { type: "objet.modifier", params: { id: "o", params: { cintre: { type: "plein-cintre" } } } });
    const annule = faire(pose.etat, pose.inverse as Commande);
    const retabli = faire(annule.etat, annule.inverse as Commande);
    // Le mur lui-même n'a pas changé : seule la clé peut dire que son percement est à refaire.
    expect(pose.etat.objets["w"]).toBe(droit.objets["w"]);
    expect(forme(pose.etat)).not.toBe(forme(droit));
    expect(cle(pose.etat)).not.toBe(cle(droit));
    expect(cle(annule.etat)).toBe(cle(droit));
    expect(cle(retabli.etat)).toBe(cle(pose.etat));
    const ogive = faire(pose.etat, { type: "objet.modifier", params: { id: "o", params: { cintre: { type: "surbaisse", fleche: m(0.2) } } } }).etat;
    expect(cle(ogive)).not.toBe(cle(pose.etat));
  });
});
