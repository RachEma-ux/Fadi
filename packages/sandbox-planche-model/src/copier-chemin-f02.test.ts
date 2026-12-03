/**
 * F02, lot 3 « Copier le long d'un chemin » (point 76, 30 novembre 2026) : chemin d'une arête ou d'un contour, par pas,
 * par nombre, ajustée, orientation selon le chemin ou fixe, géométrie libre copiée en groupes, refus motivés.
 */
import { describe, expect, it } from "vitest";
import {
  ERREUR_CHEMIN_NOMBRE,
  ERREUR_CHEMIN_PAS,
  ERREUR_CHEMIN_SELECTION,
  abscissesCopies,
  baseParDefaut,
  cheminDepuisArete,
  cheminDepuisFace,
  copierLeLongDuChemin,
  longueurChemin,
} from "./copier-chemin-f02.js";
import { type Modele, ajouterRectangle, ajouterSegments, contexte, grouper, matriceMonde } from "./geometrie-libre.js";
import { boite, clicVers, echap, partie, saisie, touche } from "./outils/essais-modification.js";
import { machineCopierChemin } from "./outils/copier-chemin.js";
import { entreeOutil } from "./registre-sandbox.js";
import { type Vec3, v3 } from "./vecteur.js";

/** Poteau 0,2 × 0,2 × 0,9 groupé, centré sur (0 ; 0), et chemin en L : (0;0) → (4;0) → (4;3). */
function scene(): { m: Modele; poteau: string; arete: string } {
  const b = boite(0.2, 0.2, 0.9);
  const g = grouper(b, [...Object.keys(b.racine.faces), ...Object.keys(b.racine.aretes)]);
  let m = g.modele;
  // Le poteau est posé de 0 à 0,2 : on décale le chemin pour que le centre bas (0,1 ; 0,1) soit sur son départ.
  m = ajouterSegments(m, [[v3(0.1, 0.1, 0), v3(4.1, 0.1, 0)], [v3(4.1, 0.1, 0), v3(4.1, 3.1, 0)]]).modele;
  const c = contexte(m);
  const arete = Object.values(c.aretes).find((a) => Math.abs(c.sommets[a.a]!.position.y - 0.1) < 1e-9 && Math.abs(c.sommets[a.b]!.position.y - 0.1) < 1e-9)!.id;
  return { m, poteau: g.occurrence, arete };
}
const origines = (m: Modele, sauf: string): Vec3[] =>
  Object.keys(contexte(m).occurrences)
    .filter((id) => id !== sauf)
    .map((id) => {
      const M = matriceMonde(m, id)!;
      return v3(M[3]!, M[7]!, M[11]!);
    });

describe("F02 lot 3 : chemins", () => {
  it("arête : sa chaîne continue est prise ; face : son contour fermé", () => {
    const { m, arete } = scene();
    const ch = cheminDepuisArete(m, arete);
    expect(ch.ferme).toBe(false);
    expect(ch.aretes).toBe(2);
    expect(longueurChemin(ch)).toBeCloseTo(7, 12);
    const r = ajouterRectangle(m, v3(10, 0, 0), v3(4, 0, 0), v3(0, 2, 0)).modele;
    const f = Object.keys(contexte(r).faces).find((id) => !contexte(m).faces[id])!;
    const cf = cheminDepuisFace(r, f);
    expect(cf.ferme).toBe(true);
    expect(longueurChemin(cf)).toBeCloseTo(12, 12);
  });
  it("répartitions : par pas, par nombre (ouvert et fermé), ajustée ; refus nommés", () => {
    expect(abscissesCopies(7, false, "pas", 1.2).abscisses).toHaveLength(5);
    expect(abscissesCopies(12, true, "nombre", 8).abscisses.map((s) => +s.toFixed(6))).toEqual([1.5, 3, 4.5, 6, 7.5, 9, 10.5]);
    expect(abscissesCopies(7, false, "nombre", 8).entraxe).toBeCloseTo(1, 12);
    const a = abscissesCopies(8.54, false, "ajuste", 2.5);
    expect(a.abscisses).toHaveLength(4);
    expect(a.entraxe).toBeCloseTo(2.135, 12);
    expect(() => abscissesCopies(8.54, false, "pas", 12)).toThrow(ERREUR_CHEMIN_PAS(12, 8.54));
    expect(ERREUR_CHEMIN_PAS(12, 8.54)).toBe("Le pas (12,00 m) dépasse la longueur du chemin (8,54 m) : tapez un pas plus court.");
    expect(() => abscissesCopies(7, false, "nombre", 1)).toThrow(ERREUR_CHEMIN_NOMBRE);
  });
});

describe("F02 lot 3 : copier", () => {
  it("par pas, orientation selon le chemin : copies posées sur le chemin, tournées après le coude ; un pas", () => {
    const { m, poteau, arete } = scene();
    const base = baseParDefaut(m, [poteau])!;
    expect(base.x).toBeCloseTo(0.1, 12);
    const r = copierLeLongDuChemin(m, [poteau], cheminDepuisArete(m, arete), { repartition: "pas", valeur: 2, orientation: "chemin", base });
    expect(r.extra.copies).toBe(3);
    expect(r.extra.reste).toBeCloseTo(1, 12);
    // Copies : même définition que l'original.
    const c = contexte(r.modele);
    for (const id of r.extra.crees) expect(c.occurrences[id]!.definition).toBe(c.occurrences[poteau]!.definition);
    // La copie à 6 m est après le coude : tournée d'un quart de tour (centre bas sur (4,1 ; 2,1)).
    const b6 = baseParDefaut(r.modele, [r.extra.crees[2]!])!;
    expect(b6.x).toBeCloseTo(4.1, 9);
    expect(b6.y).toBeCloseTo(2.1, 9);
    const M = matriceMonde(r.modele, r.extra.crees[2]!)!;
    expect(M[0]).toBeCloseTo(0, 9);
    expect(M[4]).toBeCloseTo(1, 9);
  });
  it("orientation fixe : aucune copie ne tourne", () => {
    const { m, poteau, arete } = scene();
    const base = baseParDefaut(m, [poteau])!;
    const r = copierLeLongDuChemin(m, [poteau], cheminDepuisArete(m, arete), { repartition: "ajuste", valeur: 2.5, orientation: "fixe", base });
    expect(r.extra.copies).toBe(3);
    for (const id of r.extra.crees) expect(matriceMonde(r.modele, id)![0]).toBeCloseTo(1, 12);
    expect(origines(r.modele, poteau)).toHaveLength(3);
  });
  it("chemin fermé, par nombre : la dernière copie ne revient pas sur l'original", () => {
    const { m, poteau } = scene();
    const r0 = ajouterRectangle(m, v3(0.1, 0.1, 0), v3(3, 0, 0), v3(0, 3, 0)).modele;
    const f = Object.keys(contexte(r0).faces).find((id) => !contexte(m).faces[id])!;
    const base = baseParDefaut(r0, [poteau])!;
    const r = copierLeLongDuChemin(r0, [poteau], cheminDepuisFace(r0, f), { repartition: "nombre", valeur: 4, orientation: "fixe", base });
    expect(r.extra.copies).toBe(3);
    const pts = r.extra.crees.map((id) => baseParDefaut(r.modele, [id])!);
    for (const p of pts) expect(Math.hypot(p.x - 0.1, p.y - 0.1)).toBeGreaterThan(1);
  });
  it("géométrie libre : chaque copie est un groupe, l'original reste libre", () => {
    const b = boite(0.2, 0.2, 0.9);
    const ids = [...Object.keys(b.racine.faces), ...Object.keys(b.racine.aretes)];
    const m = ajouterSegments(b, [[v3(0.1, 0.1, 0), v3(5.1, 0.1, 0)]]).modele;
    const c = contexte(m);
    const arete = Object.keys(c.aretes).find((id) => !ids.includes(id))!;
    const base = baseParDefaut(m, ids)!;
    const r = copierLeLongDuChemin(m, ids, cheminDepuisArete(m, arete), { repartition: "nombre", valeur: 3, orientation: "chemin", base });
    const cr = contexte(r.modele);
    expect(r.extra.crees).toHaveLength(2);
    expect(Object.keys(cr.occurrences)).toHaveLength(2);
    expect(Object.keys(cr.faces)).toHaveLength(Object.keys(c.faces).length);
    // La sélection retrouve la géométrie de l'original (nouveaux identifiants après l'éclatement).
    expect(r.extra.selection.filter((id) => cr.faces[id])).toHaveLength(Object.keys(cr.faces).length);
  });
  it("sans objet sélectionné : refus nommé", () => {
    const { m, arete } = scene();
    expect(() => copierLeLongDuChemin(m, [], cheminDepuisArete(m, arete), { repartition: "pas", valeur: 1, orientation: "fixe", base: v3(0, 0, 0) })).toThrow(ERREUR_CHEMIN_SELECTION);
  });
});

describe("F02 lot 3 : outil", () => {
  it("Maj+Q, C ; clic sur l'arête du chemin, pas tapé : aperçu, puis un pas « Copier le long d'un chemin »", () => {
    expect(entreeOutil("copier-chemin").raccourci).toBe("Ctrl+Maj+Espace, Maj+Q, C");
    expect(entreeOutil("copier-chemin").pictogramme).toMatchObject({ source: "fadi", nom: "copier-chemin" });
    const { m, poteau } = scene();
    const sans = partie(machineCopierChemin, m, [], ",");
    expect(sans.vue().consigne).toBe("Copier le long d'un chemin : sélectionnez d'abord les objets à copier.");
    const p = partie(machineCopierChemin, m, [poteau], ",");
    expect(p.vue().consigne).toBe("Copier le long d'un chemin : cliquez une arête du chemin (sa chaîne continue) ou une face (son contour).");
    p.jouer(clicVers(v3(2, 0.1, 0)));
    expect(p.vue().copierChemin).toMatchObject({ cheminChoisi: true, aretes: 2, ferme: false, longueur: expect.closeTo(7, 9) });
    expect(p.vue().consigne).toBe("Copier le long d'un chemin : tapez un pas.");
    p.configurer("valeur", "2");
    const v = p.vue();
    expect(v.copierChemin).toMatchObject({ copies: 3, reste: expect.closeTo(1, 9), pret: true });
    expect(v.consigne).toBe("Copier le long d'un chemin : 3 copies au pas de 2,00 m sur 7,00 m (reste 1,00 m). Tapez un pas ; Entrée : appliquer.");
    expect(v.apercu.pointilles?.length).toBeGreaterThan(10);
    p.jouer(touche("Entree"));
    expect(p.operations).toEqual(["Copier le long d'un chemin"]);
    expect(Object.keys(contexte(p.modele).occurrences)).toHaveLength(4);
  });
  it("par nombre au panneau, saisie Mesures appliquée ; Échap rechoisit le chemin puis quitte", () => {
    const { m, poteau } = scene();
    const p = partie(machineCopierChemin, m, [poteau], ",");
    p.configurer("repartition", "nombre");
    p.jouer(clicVers(v3(2, 0.1, 0)));
    expect(p.vue().mesures?.libelle).toBe("Nombre");
    p.jouer(saisie("1"));
    expect(p.vue().erreur).toBe(ERREUR_CHEMIN_NOMBRE);
    p.jouer(saisie("8"));
    expect(p.operations).toEqual(["Copier le long d'un chemin"]);
    expect(Object.keys(contexte(p.modele).occurrences)).toHaveLength(8);
    p.jouer(clicVers(v3(2, 0.1, 0)), echap);
    expect(p.vue().copierChemin?.cheminChoisi).toBe(false);
    expect(machineCopierChemin.traiter(p.etat, echap, p.ctx()).outilPrecedent).toBe(true);
  });
});
