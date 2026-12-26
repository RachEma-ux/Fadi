/** Outil Dalle (cas 4, lot C1, étape 4a) : contour tracé, Entrée, trémie par Maj, depuis un mur fermé, depuis une face. */
import { describe, expect, it } from "vitest";
import { dallesDuModele, poserDalle, surfaceDalle } from "../dalles.js";
import { ajouterRectangle, boiteOccurrence, modeleVide, type Modele } from "../geometrie-libre.js";
import { poserMurs } from "../murs.js";
import { v3 } from "../vecteur.js";
import { ERREUR_DALLE_AMBIGUE, ERREUR_DALLE_PARAMETRES, ERREUR_DALLE_SANS_DALLE, ERREUR_DALLE_SANS_MUR, MOTIFS_CONTOUR_MURS, machineDalle, type EtatDalle } from "./dalle.js";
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

  it("trémie : la dalle hôte est celle dont le dessus est à l'altitude du contour (étages superposés)", () => {
    const carre = (z: number) => [v3(0, 0, z), v3(6, 0, z), v3(6, 5, z), v3(0, 5, z)];
    const bas = poserDalle(modeleVide(), carre(0), [], P, null);
    if (!bas.ok) throw new Error("bas");
    const haut = poserDalle(bas.modele, carre(3), [], P, null);
    if (!haut.ok) throw new Error("haut");
    const p = avec(haut.modele);
    p.etat = machineDalle.modificateurSeul!(p.etat, "Maj", p.ctx()).etat;
    rect(p, 1, 1, 1, 1).jouer(touche("Entree"));
    // Le contour est tracé sur le dessus visé (dalle du haut, posée la seconde) : elle seule est percée.
    expect(p.operations).toEqual(["Trémie"]);
    expect(p.modele.annotations!.dalles![haut.id]!.tremies).toHaveLength(1);
    expect(p.modele.annotations!.dalles![bas.id]!.tremies).toHaveLength(0);
    // Deux dalles au même dessus, superposées : refus nommé.
    const seule = poserDalle(modeleVide(), carre(0), [], P, null);
    if (!seule.ok) throw new Error("seule");
    const double = poserDalle(seule.modele, carre(0), [], P, null);
    if (!double.ok) throw new Error("double");
    const q = avec(double.modele);
    q.etat = machineDalle.modificateurSeul!(q.etat, "Maj", q.ctx()).etat;
    rect(q, 1, 1, 1, 1).jouer(touche("Entree"));
    expect(q.etat.erreur).toBe(ERREUR_DALLE_AMBIGUE);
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

  it("murs séparés (F2-021), moteur pas encore chargé : message clair, rien n'est posé", () => {
    const r = poserMurs(modeleVide(), [[v3(0, 0, 0), v3(5, 0, 0)], [v3(5, 0, 0), v3(5, 4, 0)], [v3(5, 4, 0), v3(0, 4, 0)], [v3(0, 4, 0), v3(0, 0, 0)]], { epaisseur: 0.2, hauteur: 2.5, reference: "axe" });
    if (!r.ok) throw new Error("murs");
    const p = avec(r.modele);
    p.etat = machineDalle.configurer!(p.etat, "contour", "murs", p.ctx()).etat;
    p.jouer(clic(2, 2));
    expect(p.etat.erreur).toBe(MOTIFS_CONTOUR_MURS.moteur);
    expect(p.operations).toEqual([]);
    expect(p.modele).toBe(r.modele);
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
