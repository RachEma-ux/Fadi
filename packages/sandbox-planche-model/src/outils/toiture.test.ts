/** Outil Toiture (cas 4, lot C1, étape 4b) : plate posée au contour fermé ; en pente, côté d'égout cliqué ou le plus long. */
import { describe, expect, it } from "vitest";
import { altitudeFaitage, toituresDuModele } from "../toitures.js";
import { modeleVide, type Modele } from "../geometrie-libre.js";
import { poserMurs } from "../murs.js";
import { v3 } from "../vecteur.js";
import { ERREUR_TOITURE_PARAMETRES, ERREUR_TOITURE_SANS_MUR, machineToiture, type EtatToiture } from "./toiture.js";
import { clic, partie, saisie, survol, touche } from "./essais-formes.js";

type P = { type: "plate" | "monopente" | "deux-pans"; pente: number | null; epaisseur: number; decalage: number };
const avec = (params: P, m: Modele = modeleVide()) => {
  const p = partie<EtatToiture>(machineToiture, m);
  const base = p.ctx;
  p.ctx = () => ({ ...base(), parametresToiture: params });
  return p;
};
const PLATE: P = { type: "plate", pente: null, epaisseur: 0.3, decalage: 0 };
const DEUX: P = { type: "deux-pans", pente: 35, epaisseur: 0.3, decalage: 0 };
const rect = (p: ReturnType<typeof avec>, l: number, h: number) => p.jouer(clic(0, 0), clic(l, 0), clic(l, h), clic(0, h));

describe("outil Toiture", () => {
  it("plate : posée dès le contour fermé par Entrée, un pas « Toiture »", () => {
    const p = rect(avec(PLATE), 10, 8).jouer(touche("Entree"));
    expect(p.operations).toEqual(["Toiture"]);
    expect(toituresDuModele(p.modele)[0]!.type).toBe("plate");
  });

  it("deux pans : Entrée prend le côté le plus long ; faîtage parallèle", () => {
    const p = rect(avec(DEUX), 10, 8).jouer(touche("Entree"));
    expect(p.operations).toEqual([]);
    expect(p.etat.contour).toHaveLength(4);
    p.jouer(touche("Entree"));
    expect(p.operations).toEqual(["Toiture"]);
    const [t] = toituresDuModele(p.modele);
    expect(t!.egout).toBe(0);
    expect(altitudeFaitage(t!)).toBeCloseTo(0.3 + 4 * Math.tan((35 * Math.PI) / 180), 9);
  });

  it("deux pans : un clic près d'un côté le choisit comme égout ; longueur tapée pour le contour", () => {
    const p = avec(DEUX).jouer(clic(0, 0), survol(1, 0), saisie("10"), clic(10, 8), clic(0, 8), clic(0, 0));
    expect(p.etat.contour).toHaveLength(4);
    p.jouer(survol(10.1, 4), clic(10.1, 4));
    const [t] = toituresDuModele(p.modele);
    expect(t!.egout).toBe(1);
    expect(altitudeFaitage(t!)).toBeCloseTo(0.3 + 5 * Math.tan((35 * Math.PI) / 180), 9);
  });

  it("contour depuis les murs ; refus sans mur, sans paramètres ; Échap vide", () => {
    const r = poserMurs(modeleVide(), [[v3(0, 0, 0), v3(5, 0, 0), v3(5, 4, 0), v3(0, 4, 0), v3(0, 0, 0)]], { epaisseur: 0.2, hauteur: 2.5, reference: "axe" });
    if (!r.ok) throw new Error("mur");
    const p = avec(PLATE, r.modele);
    p.etat = machineToiture.configurer!(p.etat, "contour", "murs", p.ctx()).etat;
    p.jouer(clic(2, 2));
    expect(p.operations).toEqual(["Toiture"]);
    p.jouer(clic(20, 20));
    expect(p.etat.erreur).toBe(ERREUR_TOITURE_SANS_MUR);
    const q = partie<EtatToiture>(machineToiture, modeleVide()).jouer(clic(0, 0));
    expect(q.etat.erreur).toBe(ERREUR_TOITURE_PARAMETRES);
    const s = avec(DEUX).jouer(clic(0, 0), clic(1, 0), { genre: "echap" });
    expect(s.etat.points).toHaveLength(0);
  });
});
