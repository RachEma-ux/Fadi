/** Outil Dalle (cas 4, lot C1, étape 4a) : contour tracé, Entrée, trémie par Maj, depuis un mur fermé, depuis une face. */
import { describe, expect, it } from "vitest";
import { dallesDuModele, surfaceDalle } from "../dalles.js";
import { ajouterRectangle, boiteOccurrence, modeleVide, type Modele } from "../geometrie-libre.js";
import { poserMurs } from "../murs.js";
import { v3 } from "../vecteur.js";
import { ERREUR_DALLE_PARAMETRES, ERREUR_DALLE_SANS_DALLE, ERREUR_DALLE_SANS_MUR, machineDalle, type EtatDalle } from "./dalle.js";
import { clic, partie, saisie, survol, touche } from "./essais-formes.js";

const P = { epaisseur: 0.2, usage: "plancher" as const, decalage: 0 };
const avec = (m: Modele = modeleVide()) => {
  const p = partie<EtatDalle>(machineDalle, m);
  const base = p.ctx;
  p.ctx = () => ({ ...base(), parametresDalle: P });
  return p;
};
const rect = (p: ReturnType<typeof avec>, x: number, y: number, l: number, h: number) => p.jouer(clic(x, y), clic(x + l, y), clic(x + l, y + h), clic(x, y + h));

describe("outil Dalle", () => {
  it("contour tracé fermé par Entrée : un pas « Dalle », épaisseur vers le bas", () => {
    const p = rect(avec(), 0, 0, 4, 3).jouer(touche("Entree"));
    expect(p.operations).toEqual(["Dalle"]);
    const [d] = dallesDuModele(p.modele);
    expect(surfaceDalle(d!)).toBeCloseTo(12, 9);
    expect(boiteOccurrence(p.modele, d!.occurrence)!.min.z).toBeCloseTo(-0.2, 9);
  });

  it("clic sur le premier point ferme ; longueur tapée dans la direction du curseur", () => {
    const p = avec().jouer(clic(0, 0), survol(1, 0), saisie("5"), clic(5, 2), clic(0, 2), clic(0, 0));
    expect(p.operations).toEqual(["Dalle"]);
    expect(surfaceDalle(dallesDuModele(p.modele)[0]!)).toBeCloseTo(10, 9);
  });

  it("Maj seul : la boucle suivante est une trémie de la dalle qui la contient (un pas « Trémie »)", () => {
    const p = rect(avec(), 0, 0, 6, 5).jouer(touche("Entree"));
    p.etat = machineDalle.modificateurSeul!(p.etat, "Maj", p.ctx()).etat;
    rect(p, 1, 1, 1, 1).jouer(touche("Entree"));
    expect(p.operations).toEqual(["Dalle", "Trémie"]);
    expect(surfaceDalle(dallesDuModele(p.modele)[0]!)).toBeCloseTo(29, 9);
    // Hors de toute dalle : refusée.
    rect(p, 10, 10, 1, 1).jouer(touche("Entree"));
    expect(p.etat.erreur).toBe(ERREUR_DALLE_SANS_DALLE);
  });

  it("contour depuis les murs : nu intérieur du mur fermé", () => {
    const r = poserMurs(modeleVide(), [[v3(0, 0, 0), v3(5, 0, 0), v3(5, 4, 0), v3(0, 4, 0), v3(0, 0, 0)]], { epaisseur: 0.2, hauteur: 2.5, reference: "axe" });
    if (!r.ok) throw new Error("mur");
    const p = avec(r.modele);
    p.etat = machineDalle.configurer!(p.etat, "contour", "murs", p.ctx()).etat;
    p.jouer(clic(2, 2));
    expect(p.operations).toEqual(["Dalle"]);
    expect(surfaceDalle(dallesDuModele(p.modele)[0]!)).toBeCloseTo(4.8 * 3.8, 6);
    p.jouer(clic(20, 20));
    expect(p.etat.erreur).toBe(ERREUR_DALLE_SANS_MUR);
  });

  it("contour depuis une face horizontale", () => {
    const m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(3, 0, 0), v3(0, 2, 0)).modele;
    const p = avec(m);
    p.etat = machineDalle.configurer!(p.etat, "contour", "face", p.ctx()).etat;
    p.jouer(survol(1, 1), clic(1, 1));
    expect(p.operations).toEqual(["Dalle"]);
    expect(surfaceDalle(dallesDuModele(p.modele)[0]!)).toBeCloseTo(6, 9);
  });

  it("sans paramètres valables : refus nommé, rien de posé ; Échap vide le contour", () => {
    const p = partie<EtatDalle>(machineDalle, modeleVide()).jouer(clic(0, 0));
    expect(p.etat.erreur).toBe(ERREUR_DALLE_PARAMETRES);
    const q = avec().jouer(clic(0, 0), clic(1, 0), { genre: "echap" });
    expect(q.etat.points).toHaveLength(0);
  });
});
