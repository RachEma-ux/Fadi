/** Outil Baie (cas 4, lot C1, étape 2) : pose sous le curseur, distance tapée, main par Ctrl, refus nommés. */
import { describe, expect, it } from "vitest";
import { modeleVide } from "../geometrie-libre.js";
import { mursDuModele, poserMurs } from "../murs.js";
import { v3 } from "../vecteur.js";
import { ERREUR_BAIE_PARAMETRES, ERREUR_BAIE_SANS_MUR, MOTIFS_ERREUR_BAIE, machineBaie, type EtatBaie } from "./baie.js";
import { clic, partie, saisie, survol } from "./essais-formes.js";

const mur = () => {
  const r = poserMurs(modeleVide(), [[v3(0, 0, 0), v3(4, 0, 0)]], { epaisseur: 0.2, hauteur: 2.5, reference: "axe" });
  if (!r.ok) throw new Error("mur");
  return r.modele;
};
const avecParametres = (largeur = 1, genre: "fenetre" | "porte" = "fenetre") => {
  const p = partie<EtatBaie>(machineBaie, mur());
  const base = p.ctx;
  p.ctx = () => ({ ...base(), parametresBaie: { genre, largeur, hauteur: 1.35, allege: 0.95, vantaux: 2 } });
  return p;
};
const baies = (p: { modele: Parameters<typeof mursDuModele>[0] }) => mursDuModele(p.modele)[0]!.baies ?? [];

describe("outil Baie", () => {
  it("survol : baie centrée sous le curseur, cotes aux deux bouts ; clic : posée en un pas", () => {
    const p = avecParametres().jouer(survol(2, 0.05));
    expect(p.etat.cible).toMatchObject({ distance: 1.5, avant: 1.5, apres: 1.5, cote: "gauche" });
    expect(p.vue().apercu.etiquettes?.map((e) => e.texte)).toEqual(["1.50 m", "1.50 m"]);
    p.jouer(clic(2, 0.05));
    expect(p.operations).toEqual(["Baie"]);
    expect(baies(p)).toEqual([expect.objectContaining({ id: "F1", distance: 1.5, largeur: 1, cote: "gauche", main: "gauche" })]);
  });

  it("distance tapée : depuis le bout le plus proche", () => {
    const p = avecParametres().jouer(survol(3.5, -0.05), saisie("0.4"));
    expect(baies(p)[0]).toMatchObject({ distance: 4 - 0.4 - 1, cote: "droite" });
  });

  it("Ctrl seul : main droite", () => {
    const p = avecParametres();
    p.etat = machineBaie.modificateurSeul!(p.etat, "Ctrl", p.ctx()).etat;
    p.jouer(survol(1, 0), clic(1, 0));
    expect(baies(p)[0]!.main).toBe("droite");
  });

  it("mur masqué : jamais visé, rien n'est posé", () => {
    const p = avecParametres();
    const m = p.modele;
    const o = mursDuModele(m)[0]!.occurrence;
    p.modele = { ...m, racine: { ...m.racine, occurrences: { ...m.racine.occurrences, [o]: { ...m.racine.occurrences[o]!, masquee: true } } } };
    p.jouer(survol(2, 0.05), clic(2, 0.05));
    expect(p.etat.cible).toBeNull();
    expect(baies(p)).toHaveLength(0);
  });

  it("refus : hors d'un mur, sans paramètres, chevauchement", () => {
    expect(avecParametres().jouer(survol(2, 3), clic(2, 3)).etat.erreur).toBe(ERREUR_BAIE_SANS_MUR);
    expect(partie<EtatBaie>(machineBaie, mur()).jouer(clic(2, 0)).etat.erreur).toBe(ERREUR_BAIE_PARAMETRES);
    const p = avecParametres().jouer(survol(2, 0), clic(2, 0), survol(2.2, 0), clic(2.2, 0));
    expect(p.etat.erreur).toBe(MOTIFS_ERREUR_BAIE.chevauchement);
    expect(baies(p)).toHaveLength(1);
  });
});
