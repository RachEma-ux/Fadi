import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { traduireTexteInterface } from "../../../lib/i18n";
import { phraseConnue } from "../../sandbox/planche/phrases-planche";
import { t } from "../nouveau/messages";
import { phraseAction, phraseJournal, type LigneJournal } from "./phrase-action";

describe("phrase-action : l'historique dit ce qui a été fait", () => {
  beforeAll(() => traduireTexteInterface("", "en"));

  it.each<[label: string, type: string, fr: string, en: string]>([
    ["Mur 4,2 m", "mur.tracer", "Mur posé : 4,2 m", "Wall placed: 4.2 m"],
    ["Poteau", "poteau.creer", "Poteau posé", "Column placed"],
    ["Toiture", "toiture.creer", "Toiture posée", "Roof placed"],
    ["Toiture bipente 30°", "toiture.creer", "Toiture posée : deux pans, 30°", "Roof placed: double slope, 30°"],
    ["Toiture : Épaisseur", "objet.modifier", "Toiture modifiée : Épaisseur", "Roof edited: Thickness"],
    ["Mur : Hauteur", "objet.modifier", "Mur modifié : Hauteur", "Wall edited: Height"],
    ["Porte sur m-1", "ouverture.poser", "Porte posée sur m-1", "Door placed on m-1"],
    ["Ligne de construction à 12,5°", "esquisse.construction", "Ligne de construction tracée à 12,5°", "Construction line drawn at 12.5°"],
    ["Niveau R+1", "niveau.creer", "Niveau R+1 créé", "Level R+1 created"],
    ["Niveau R+1", "niveau.modifier", "Niveau R+1 modifié", "Level R+1 edited"],
    ["Échelle × 1,5", "transformer.echelle", "Mise à l'échelle × 1,5", "Scaled × 1.5"],
    ["Échelle Nord", "echelle.creer", "Échelle posée : Nord", "Ladder placed: Nord"],
    ["Pièce Bride", "pieceMecanique.creer", "Pièce mécanique créée : Bride", "Mechanical part created: Bride"],
    ["Déplacer 1 objet (0,5 m)", "transformer.deplacer", "1 objet déplacé (0,5 m)", "1 object moved (0.5 m)"],
    ["Copier 3 objets vers « R+1 »", "transformer.copier", "3 objets copiés vers « R+1 »", "3 objects copied to “R+1”"],
    ["Aligner (copie)", "transformer.aligner", "Sélection alignée (copie)", "Selection aligned (copy)"],
    ["Décaler 0,5 m (intérieur, angles arrondis)", "transformer.decaler", "Objet décalé de 0,5 m (intérieur, angles arrondis)", "Object offset by 0.5 m (inside, rounded corners)"],
    ["Réseau sur trajectoire (pas 1,5 m, orientées)", "transformer.repeter", "Copies réparties sur une trajectoire (pas 1,5 m, orientées)", "Copies arrayed along a path (spacing 1.5 m, oriented)"],
    ["Supprimer le calque Murs", "calque.supprimer", "Calque Murs supprimé", "Layer Murs deleted"],
    ["Mettre à jour la vue 3D « Cour »", "vue3d.enregistrer", "Vue 3D « Cour » mise à jour", "3D view “Cour” updated"],
    ["Masquer Murs", "calque.modifier", "Calque Murs masqué", "Layer Murs hidden"],
    ["Annotation etat-de-surface", "annotationFabrication.creer", "État de surface posé", "Surface finish placed"],
    ["Pivot Bras / Socle", "liaison.creer", "Liaison créée : Pivot Bras / Socle", "Created: Revolute joint Bras / Socle"],
    ["Pivot : angle 12,5", "liaison.piloter", "Liaison pilotée : Pivot, angle 12,5", "Driven: Revolute joint, angle 12.5"],
    ["Modifier une toiture", "planche.operation", "Toiture modifiée", "Roof edited"],
    ["Rectangle", "planche.operation", "Rectangle tracé", "Rectangle drawn"],
    ["Annulé : Rectangle.", "planche.operation", "Annulé : Rectangle tracé", "Undone: Rectangle drawn"],
    ["d-1 même base que d-2", "pose.ajouter", "d-1 calé sur la base de d-2", "d-1 set to the base of d-2"],
  ])("%s (%s)", (label, type, fr, en) => {
    expect(phraseAction(label, [{ type }], "fr")).toBe(fr);
    expect(phraseAction(label, [{ type }], "en")).toBe(en);
  });

  it("garde un nom déjà en phrase, un nom inconnu, et un nom ambigu sans sa commande", () => {
    for (const l of ["Cote modifiée", "Vue supprimée : Plan", "Calque Murs monté", "Script « Murs » v2", "Masquer Murs", "Niveau R+1", ""]) expect(phraseAction(l, [], "fr")).toBe(l);
    expect(phraseAction("Cote ajoutée à la vue Plan", [], "fr")).toBe("Cote ajoutée à la vue Plan");
    expect(phraseAction("Script « Murs » v2", [], "en")).toBe("Script “Murs” v2");
  });

  it("la Planche de l'Atelier : chaque nom d'opération a sa phrase", () => {
    const source = readFileSync(new URL("../nouveau/planche/Planche.tsx", import.meta.url), "utf8");
    const cles = [...source.matchAll(/\b(?:operer\(|enregistrer\(histRef\.current, r\.modele, )t\("([^"]+)"/g)].map((m) => m[1] as Parameters<typeof t>[0]);
    expect(cles.length).toBeGreaterThan(30);
    expect(cles.map((k) => t(k)).filter((n) => phraseConnue(n, "fr") === null || phraseConnue(n, "en") === null)).toEqual([]);
  });

  it("ne traduit pas un nom saisi", () => {
    expect(phraseAction("Plafond Mur", [], "en")).toBe("Ceiling placed: Mur");
    expect(phraseAction("Supprimer le niveau « Toiture »", [], "en")).toBe("Level “Toiture” deleted");
  });

  it("journal : une annulation porte la phrase de l'action annulée", () => {
    const journal: LigneJournal[] = [
      { id: "1", kind: "commande", label: "Niveau R+1", inverseOf: null, types: ["niveau.creer"] },
      { id: "2", kind: "annulation", label: "Annuler : Niveau R+1", inverseOf: "1", types: ["niveau.supprimer"] },
      { id: "3", kind: "retablissement", label: "Rétablir : Annuler : Niveau R+1", inverseOf: "2", types: ["niveau.creer"] },
    ];
    expect(journal.map((j) => phraseJournal(j, journal, "fr"))).toEqual(["Niveau R+1 créé", "Niveau R+1 créé", "Niveau R+1 créé"]);
    expect(phraseAction("Annuler : Poteau", [], "en")).toBe("Undone: Column placed");
    expect(phraseAction("Fusion « Variante B » : Poteau", [], "en")).toBe("Merge “Variante B”: Column placed");
  });
});
