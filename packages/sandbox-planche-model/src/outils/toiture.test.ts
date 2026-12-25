/** Outil Toiture (cas 4, lot C1, étape 4b) : plate posée au contour fermé ; en pente, côté d'égout cliqué ou le plus long. */
import { describe, expect, it } from "vitest";
import { altitudeFaitage, poserToiture, toituresDuModele, type ParametresToiture } from "../toitures.js";
import { modeleVide, type Modele } from "../geometrie-libre.js";
import { mursDuModele, poserMurs } from "../murs.js";
import { v3 } from "../vecteur.js";
import { ERREUR_TOITURE_PARAMETRES, ERREUR_TOITURE_SANS_MUR, machineToiture, type EtatToiture } from "./toiture.js";
import { clic, partie, saisie, survol, touche } from "./essais-formes.js";

type P = ParametresToiture;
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

  it("aperçu explicite : la plate ne s'écrit ni à la fermeture ni au choix du côté", () => {
    const p = avec(PLATE);
    const ctx = p.ctx;
    p.ctx = () => ({ ...ctx(), apercuToitureExplicite: true });
    rect(p, 10, 8).jouer(touche("Entree"), clic(10, 2));
    expect(p.operations).toEqual([]);
    const apercu = machineToiture.vue(p.etat, p.ctx());
    expect(apercu.toiture).toMatchObject({ pret: true, altitudeEgout: 0, altitudeFaitage: 0.3 });
    expect(apercu.apercu.faces.length).toBeGreaterThan(0);
    const t = machineToiture.configurer!(p.etat, "valider", "", p.ctx());
    expect(t.operation).toBe("Toiture");
    expect(toituresDuModele(t.modele!)).toHaveLength(1);
  });

  it("l’égout désigné reste fixé pendant le déplacement vers le bouton Valider", () => {
    const p = avec(DEUX);
    const ctx = p.ctx;
    p.ctx = () => ({ ...ctx(), apercuToitureExplicite: true });
    rect(p, 10, 8).jouer(touche("Entree"), clic(10, 4), survol(4, 0));
    expect(p.etat.cote).toBe(1);
    const r = machineToiture.configurer!(p.etat, "valider", "", p.ctx());
    expect(toituresDuModele(r.modele!)[0]!.egout).toBe(1);
  });

  it("refuse un arrêt de murs demandé sans mur choisi, sans mutation", () => {
    const p = avec(DEUX);
    const ctx = p.ctx;
    p.ctx = () => ({ ...ctx(), apercuToitureExplicite: true, ajusterMurContourToiture: true });
    rect(p, 10, 8).jouer(touche("Entree"));
    expect(machineToiture.vue(p.etat, p.ctx()).toiture).toMatchObject({ pret: false, refus: "mur-absent" });
    expect(machineToiture.configurer!(p.etat, "valider", "", p.ctx()).modele).toBeUndefined();
  });

  it("mode Lucarne : saisie XY sur le toit choisi, aperçu seul puis un seul changement natif", () => {
    const t = poserToiture(modeleVide(), [v3(0, 0, 0), v3(10, 0, 0), v3(10, 8, 0), v3(0, 8, 0)], DEUX, null, 0);
    if (!t.ok) throw new Error("toiture");
    const p = avec(DEUX, t.modele);
    const ctx = p.ctx;
    p.ctx = () => ({
      ...ctx(), selection: [toituresDuModele(t.modele)[0]!.occurrence],
      parametresLucarne: { type: "jacobine", centre: { x: 5, y: 2 }, centreInvalide: false, largeur: 1, profondeur: 1.2, hauteur: 0.8, pan: null },
    });
    p.etat = machineToiture.configurer!(p.etat, "mode", "lucarne", p.ctx()).etat;
    const vue = machineToiture.vue(p.etat, p.ctx());
    expect(vue.toiture).toMatchObject({ mode: "lucarne", cible: t.id, pret: true });
    expect(vue.apercu.faces.length).toBeGreaterThan(0);
    expect(p.modele.annotations?.toitures?.[t.id]?.lucarnes ?? []).toHaveLength(0);
    const r = machineToiture.configurer!(p.etat, "valider", "", p.ctx());
    expect(r.operation).toBe("Lucarne");
    expect(r.modele!.annotations?.toitures?.[t.id]?.lucarnes).toHaveLength(1);
    expect(machineToiture.configurer!(p.etat, "valider", "", { ...p.ctx(), lecture: true }).modele).toBeUndefined();
  });

  it("(X-213) un clic refusé retire l'aperçu d'avant : Entrée ne pose rien", () => {
    const t = poserToiture(modeleVide(), [v3(0, 0, 0), v3(10, 0, 0), v3(10, 8, 0), v3(0, 8, 0)], DEUX, null, 0);
    if (!t.ok) throw new Error("toiture");
    const p = avec(DEUX, t.modele);
    const ctx = p.ctx;
    p.ctx = () => ({ ...ctx(), parametresLucarne: { type: "jacobine", centre: null, centreInvalide: false, largeur: 1, profondeur: 1.2, hauteur: 0.8, pan: null } });
    p.etat = machineToiture.configurer!(p.etat, "mode", "lucarne", p.ctx()).etat;
    p.jouer(clic(5, 2));
    expect(machineToiture.vue(p.etat, p.ctx()).toiture).toMatchObject({ pret: true, panPointe: 0 });
    p.jouer(clic(50, 50));
    const vue = machineToiture.vue(p.etat, p.ctx());
    expect(vue.toiture).toMatchObject({ pret: false, refus: "pan", panPointe: null });
    expect(vue.apercu.faces).toEqual([]);
    p.jouer(touche("Entree"));
    expect(p.operations).toEqual([]);
    p.jouer(clic(5, 2), touche("Entree"));
    expect(p.operations).toEqual(["Lucarne"]);
  });

  it("source Murs : deux boucles superposées sont ambiguës tant qu’un mur n’est pas désigné", () => {
    const boucle = (z: number) => [v3(0, 0, z), v3(5, 0, z), v3(5, 4, z), v3(0, 4, z), v3(0, 0, z)];
    const murs = poserMurs(modeleVide(), [boucle(0), boucle(3)], { epaisseur: 0.20, hauteur: 2.50, reference: "axe" });
    if (!murs.ok) throw new Error("murs");
    const p = avec(DEUX, murs.modele);
    const ctx = p.ctx;
    p.ctx = () => ({ ...ctx(), apercuToitureExplicite: true });
    p.etat = machineToiture.configurer!(p.etat, "contour", "murs", p.ctx()).etat;
    p.jouer(clic(2, 2));
    expect(p.operations).toEqual([]);
    expect(machineToiture.vue(p.etat, p.ctx()).toiture).toMatchObject({ pret: false, refus: "mur-ambigu" });
    p.ctx = () => ({ ...ctx(), apercuToitureExplicite: true, selection: [mursDuModele(murs.modele)[0]!.occurrence] });
    p.jouer(clic(2, 2));
    expect(machineToiture.vue(p.etat, p.ctx()).toiture).toMatchObject({ pret: true, refus: null });
    expect(p.operations).toEqual([]);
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
