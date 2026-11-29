/** Outil Panneau (F08, lot 0) : trois clics, cotes tapées, épaisseur de la matière active, Tab, retrait. */
import { describe, expect, it } from "vitest";
import { boiteOccurrence, modeleVide, modifierAnnotations } from "../geometrie-libre.js";
import { panneauDeOccurrence } from "../panneaux-bois.js";
import { CONSIGNE_PANNEAU_1, CONSIGNE_PANNEAU_3, ERREUR_PANNEAU_EPAISSEUR, ERREUR_PANNEAU_ORIGINE, MACHINE_PANNEAU, type EtatPanneau } from "./panneau.js";
import { clic, partie, saisie, survol, touche } from "./essais-formes.js";

const avec = () => partie<EtatPanneau>(MACHINE_PANNEAU, modeleVide());
const seul = (p: ReturnType<typeof avec>) => Object.values(p.modele.racine.occurrences)[0]!;

describe("outil Panneau", () => {
  it("épaisseur tapée, puis trois clics : un pas « Panneau », le panneau sélectionné, l'outil reste prêt", () => {
    const p = avec();
    expect(p.vue().consigne).toBe(CONSIGNE_PANNEAU_1);
    p.jouer(saisie("0.019"), clic(0, 0), clic(0.8, 0));
    expect(p.vue().consigne).toBe(CONSIGNE_PANNEAU_3);
    p.jouer(survol(0.8, 0.4));
    expect(p.vue().apercu.faces.length).toBe(6);
    p.jouer(clic(0.8, 0.4));
    expect(p.operations).toEqual(["Panneau"]);
    const o = seul(p);
    const pn = panneauDeOccurrence(p.modele, o.id)!.panneau;
    expect(pn.longueur).toBeCloseTo(0.8, 6);
    expect(pn.largeur).toBeCloseTo(0.4, 6);
    expect(pn.epaisseur).toBeCloseTo(0.019, 9);
    expect(p.etat.etape).toBe(1);
    expect(p.etat.epaisseur).toBeCloseTo(0.019, 9);
  });

  it("sans épaisseur ni matière déclarée : refus nommé, rien n'est posé", () => {
    const p = avec().jouer(clic(0, 0), clic(1, 0), clic(1, 0.5));
    expect(p.operations).toEqual([]);
    expect(p.etat.erreur).toBe(ERREUR_PANNEAU_EPAISSEUR);
  });

  it("épaisseur de la matière active quand rien n'est tapé", () => {
    const p = avec();
    p.modele = modifierAnnotations(p.modele, (a) => {
      a.materiaux["mat1"] = { id: "mat1", nom: "Contreplaqué", couleur: "#c8a070", epaisseur: 0.018, source: "Fiche fabricant" };
    }).modele;
    const base = p.ctx;
    p.ctx = () => ({ ...base(), materiauCourant: "mat1" });
    p.jouer(clic(0, 0), clic(1, 0), clic(1, 0.5));
    expect(p.operations).toEqual(["Panneau"]);
    expect(panneauDeOccurrence(p.modele, seul(p).id)!.panneau.epaisseur).toBeCloseTo(0.018, 9);
  });

  it("« longueur ; largeur ; épaisseur » tapé après l'origine ; Tab inverse le côté ; retrait", () => {
    const p = avec();
    p.jouer(saisie("3 m , 9"));
    expect(p.etat.erreur).toBe(ERREUR_PANNEAU_ORIGINE);
    p.jouer(saisie("retrait 0.005"), touche("Tab"), clic(0, 0), survol(1, 0), saisie("0.6,0.3,0.016"));
    expect(p.operations).toEqual(["Panneau"]);
    const o = seul(p);
    const pn = panneauDeOccurrence(p.modele, o.id)!.panneau;
    expect(pn.longueur).toBeCloseTo(0.59, 9);
    expect(pn.largeur).toBeCloseTo(0.29, 9);
    const b = boiteOccurrence(p.modele, o.id)!;
    expect(b.max.z).toBeCloseTo(0, 9);
    expect(b.min.z).toBeCloseTo(-0.016, 9);
  });

  it("Échap revient à l'origine sans rien poser", () => {
    const p = avec().jouer(saisie("0.019"), clic(0, 0), clic(1, 0), { genre: "echap" });
    expect(p.etat.etape).toBe(1);
    expect(p.operations).toEqual([]);
  });
});
