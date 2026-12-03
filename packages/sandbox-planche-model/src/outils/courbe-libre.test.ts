/** Outils « Courbe de Bézier » et « Courbe par points » (F03, lot 1) : gestes, fin, fermeture, segments, téléphone. */
import { describe, expect, it } from "vitest";
import { MSG_COURBE_CROISEE } from "../courbes-libres.js";
import type { EvenementOutil } from "./machine.js";
import { MAINTIEN_POINT_LISSE_MS, machineCourbeBezier, machineCourbePoints } from "./courbe-libre.js";
import { TOLERANCE, clic, courbes, echap, faces, partie, rayonV, saisie, survol, touche } from "./essais-formes.js";

const ecran = (x: number, y: number) => ({ x: x * 100, y: y * 100 });
const appui = (x: number, y: number): EvenementOutil => ({ genre: "appui", rayon: rayonV(x, y), tolerance: TOLERANCE, ecran: ecran(x, y) });
const glisser = (x: number, y: number, toucherDepuis?: number): EvenementOutil => ({ genre: "glisser", rayon: rayonV(x, y), tolerance: TOLERANCE, ecran: ecran(x, y), ...(toucherDepuis !== undefined ? { toucherDepuis } : {}) });
const relache = (x: number, y: number): EvenementOutil => ({ genre: "relache", rayon: rayonV(x, y), tolerance: TOLERANCE, ecran: ecran(x, y) });
/** Clic à la souris, tel que la vue l'émet : appui, relâcher, clic. */
const clicComplet = (x: number, y: number, double = false) => [appui(x, y), relache(x, y), clic(x, y, double)];
/** Appui-glisser : point lisse en (x, y), poignée de sortie en (px, py). */
const lisse = (x: number, y: number, px: number, py: number) => [appui(x, y), glisser(px, py), relache(px, py), clic(px, py)];

describe("outil Courbe de Bézier", () => {
  it("clics d'angle et un point lisse tiré ; Entrée termine : une courbe libre, un pas", () => {
    const p = partie(machineCourbeBezier).jouer(...clicComplet(0, 0), ...lisse(3, 2, 4, 2.5), ...clicComplet(6, 0), touche("Entree"));
    expect(p.operations).toEqual(["Courbe de Bézier"]);
    const [k] = courbes(p.modele);
    expect(k!.genre).toBe("libre");
    expect(k!.aretes).toHaveLength(48);
    expect(k!.controle?.type).toBe("bezier");
    const ancres = k!.controle?.type === "bezier" ? k!.controle.ancres : [];
    expect(ancres).toHaveLength(3);
    expect(ancres[1]!.sortie).toEqual({ x: 4, y: 2.5, z: 0 });
    expect(ancres[1]!.entree).toEqual({ x: 2, y: 1.5, z: 0 });
    expect(ancres[0]!.sortie).toBeUndefined();
    expect(faces(p.modele)).toHaveLength(0);
  });

  it("Entrée au champ Mesures sans rien changer (« 48s ») termine la courbe", () => {
    const p = partie(machineCourbeBezier).jouer(...clicComplet(0, 0), ...clicComplet(2, 1));
    expect(p.vue().mesures?.valeur).toBe("48s");
    p.jouer(saisie("48s"));
    expect(p.operations).toEqual(["Courbe de Bézier"]);
  });

  it("double-clic termine ; Retour arrière retire le dernier point ; Échap abandonne", () => {
    const p = partie(machineCourbeBezier).jouer(...clicComplet(0, 0), ...clicComplet(2, 1), ...clicComplet(9, 9), touche("Suppr"), ...clicComplet(4, 0), clic(4, 0, true));
    const [k] = courbes(p.modele);
    expect(k!.controle?.type === "bezier" && k!.controle.ancres.map((a) => a.point.x)).toEqual([0, 2, 4]);
    const q = partie(machineCourbeBezier).jouer(...clicComplet(0, 0), ...clicComplet(2, 1), echap, touche("Entree"));
    expect(q.operations).toEqual([]);
  });

  it("un clic sur le premier point ferme : courbe plane, elle reçoit sa face", () => {
    const p = partie(machineCourbeBezier).jouer(...clicComplet(0, 0), ...lisse(4, 0, 5, 1), ...clicComplet(4, 3), ...clicComplet(0, 0));
    expect(p.operations).toEqual(["Courbe de Bézier"]);
    expect(courbes(p.modele)[0]!.controle?.fermee).toBe(true);
    expect(faces(p.modele)).toHaveLength(1);
  });

  it("segments « 24s » pendant le tracé, ou juste après : la dernière courbe est retracée, son pas remplacé", () => {
    const p = partie(machineCourbeBezier).jouer(saisie("24s"), ...clicComplet(0, 0), ...lisse(3, 2, 4, 2.5), touche("Entree"));
    expect(courbes(p.modele)[0]!.aretes).toHaveLength(24);
    p.jouer(saisie("12s"));
    expect(p.operations).toEqual(["Courbe de Bézier (corrigé)"]);
    expect(courbes(p.modele)).toHaveLength(1);
    expect(courbes(p.modele)[0]!.aretes).toHaveLength(12);
    expect(p.vue().mesures?.libelle).toBe("Segments");
    expect(p.vue().mesures?.valeur).toBe("12s");
  });

  it("au doigt : glisser sans garder déplace le point ; garder puis glisser tire un point lisse", () => {
    const vite = partie(machineCourbeBezier).jouer(survol(0, 0), appui(0, 0), glisser(1, 1, 80), survol(1, 1), relache(1, 1), clic(1, 1));
    expect(vite.etat.ancres).toEqual([{ point: { x: 1, y: 1, z: 0 } }]);
    const garde = partie(machineCourbeBezier).jouer(survol(0, 0), appui(0, 0), glisser(1, 1, MAINTIEN_POINT_LISSE_MS + 10), relache(1, 1), clic(1, 1));
    expect(garde.etat.ancres[0]!.sortie).toEqual({ x: 1, y: 1, z: 0 });
  });

  it("boutons du téléphone : « ↶ Point », « Fermer », « Terminer » (option trace), disponibles selon le nombre de points", () => {
    const p = partie(machineCourbeBezier).jouer(...clicComplet(0, 0));
    const dispo = () => Object.fromEntries((p.vue().options ?? []).find((o) => o.id === "trace")!.valeurs.map((v) => [v.id, v.disponible]));
    expect(dispo()).toEqual({ retirer: true, fermer: false, terminer: false });
    p.jouer(...clicComplet(4, 0), ...clicComplet(4, 3));
    expect(dispo()).toEqual({ retirer: true, fermer: true, terminer: true });
    const t = machineCourbeBezier.configurer!(p.etat, "trace", "fermer", p.ctx());
    expect(t.operation).toBe("Courbe de Bézier");
    expect(t.modele && Object.keys(t.modele.racine.faces)).toHaveLength(1);
  });
});

describe("outil Courbe par points", () => {
  it("la courbe passe par chaque point cliqué ; fermée, elle reçoit sa face", () => {
    const p = partie(machineCourbePoints).jouer(clic(0, 0), clic(2, -1), clic(4, 0), clic(4, 3), clic(1, 3), clic(0, 0));
    expect(p.operations).toEqual(["Courbe par points"]);
    const [k] = courbes(p.modele);
    expect(k!.controle).toMatchObject({ type: "points", fermee: true });
    expect(faces(p.modele)).toHaveLength(1);
  });

  it("une courbe qui se croise est refusée avec son motif, le tracé est gardé", () => {
    const p = partie(machineCourbePoints).jouer(clic(0, 0), clic(4, 4), clic(4, 0), clic(0, 4), touche("Entree"), touche("Entree", "relachee"), survol(1, 1));
    expect(p.operations).toEqual([]);
    expect(p.vue().erreur).toContain(MSG_COURBE_CROISEE);
    expect(p.etat.ancres).toHaveLength(4);
  });

  it("aperçu : courbe tracée, pointillé jusqu'au curseur, longueur et nombre de points", () => {
    const p = partie(machineCourbePoints).jouer(clic(0, 0), clic(3, 0), survol(6, 0));
    const v = p.vue();
    expect(v.apercu.lignes.length).toBeGreaterThan(0);
    expect(v.apercu.pointilles).toHaveLength(1);
    expect(v.apercu.etiquettes?.[0]?.texte).toBe("Longueur 3.00 m · 2 points");
  });
});
