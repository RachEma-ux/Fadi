import { classeAnalyse, classesAnalyse, PALETTE_ANALYSE } from "@parcours/sandbox-planche-model";
import { describe, expect, it } from "vitest";
import { composerSuperposition, COULEUR_SANS_VALEUR, couleurSuperposition, type EntreeSuperposition, type PointAnalyse } from "./superpositions";

const revision = {};
const point = (valeur: number | null, plus: Partial<PointAnalyse> = {}): PointAnalyse => ({ position: { x: 0, y: 0, z: 0 }, normale: { x: 0, y: 0, z: 1 }, aire: 4, valeur, ...plus });
const entree = (valeurs: readonly (number | null)[], plus: Partial<EntreeSuperposition> = {}): EntreeSuperposition => ({
  revision, titre: "Essai", unite: "kWh/m²", source: "Jeu fictif", horsCalcul: ["conformité"], palette: PALETTE_ANALYSE, points: valeurs.map((v) => point(v)), ...plus,
});
const motif = (e: EntreeSuperposition | null, r: string | object = revision) => {
  const lu = composerSuperposition(e, r);
  return lu.etat === "non-evalue" ? lu.motif : null;
};
const evaluee = (e: EntreeSuperposition) => {
  const lu = composerSuperposition(e, revision);
  if (lu.etat !== "evalue") throw new Error(lu.motif);
  return lu.valeur;
};

describe("superpositions d'analyse", () => {
  it("colore les mêmes classes que le modèle de la Planche, bornes comprises", () => {
    const valeurs = [438, 525.6, 600, 613.2, 700.8, 788.4, 876];
    const attendu = classesAnalyse(valeurs)!;
    const s = evaluee(entree(valeurs));
    expect([s.min, s.max]).toEqual([438, 876]);
    expect([...s.classes.map((c) => c.de), s.classes.at(-1)!.a]).toEqual(attendu.bornes);
    expect(s.points.map((p) => p.couleur)).toEqual(valeurs.map((v) => PALETTE_ANALYSE[classeAnalyse(v, attendu.min, attendu.pas)]));
    expect(s.points[0]!.cote).toBe(2);
  });

  it("garde un point sans valeur hors de la plage : jamais zéro", () => {
    const s = evaluee(entree([10, null, 20]));
    expect([s.min, s.max, s.pointsSansValeur]).toEqual([10, 20, 1]);
    expect(s.points[1]!.couleur).toBe(COULEUR_SANS_VALEUR);
    expect(evaluee(entree([0, 5])).pointsSansValeur).toBe(0);
  });

  it("montre une valeur unique dans la première classe", () => {
    const s = evaluee(entree([3, 3]));
    expect([s.min, s.max]).toEqual([3, 3]);
    expect(couleurSuperposition(s, 3)).toBe(PALETTE_ANALYSE[0]);
  });

  it("suit la plage commune à deux cartes, et refuse une valeur qui en sort", () => {
    const plage = { min: 0, max: 10 };
    const s = evaluee(entree([4, 6], { plage }));
    expect([s.min, s.max, s.classes.length]).toEqual([0, 10, 5]);
    expect(s.points.map((p) => p.couleur)).toEqual([PALETTE_ANALYSE[2], PALETTE_ANALYSE[3]]);
    expect(motif(entree([4, 11], { plage }))).toBe("resultat-illisible");
  });

  it("montre une valeur à part hors des classes, distincte d'une valeur absente", () => {
    const aPart = { valeur: 0, texte: "Sans ombre ajoutée", couleur: "#e3e9e4" };
    const s = evaluee(entree([0, 2, null, 7], { aPart }));
    expect([s.min, s.max, s.pointsSansValeur, s.aPart?.texte]).toEqual([2, 7, 1, "Sans ombre ajoutée"]);
    expect(s.points.map((p) => p.couleur)).toEqual(["#e3e9e4", PALETTE_ANALYSE[0], COULEUR_SANS_VALEUR, PALETTE_ANALYSE[4]]);
    expect(evaluee(entree([2, 7], { aPart })).aPart).toBeNull();
    const rien = evaluee(entree([0, 0], { aPart }));
    expect([rien.classes, rien.aPart?.texte]).toEqual([[], "Sans ombre ajoutée"]);
    expect(motif(entree([null], { aPart }))).toBe("sans-valeur");
  });

  it("refuse avec son motif, sans rien supposer", () => {
    expect(motif(null)).toBe("resultat-absent");
    expect(motif(entree([1]), {})).toBe("revision-perimee");
    expect(motif(entree([1], { unite: " " }))).toBe("unite-absente");
    expect(motif(entree([1], { source: "" }))).toBe("source-absente");
    expect(motif(entree([1], { palette: [] }))).toBe("resultat-illisible");
    expect(motif(entree([1, Number.NaN]))).toBe("resultat-illisible");
    expect(motif(entree([Number.POSITIVE_INFINITY]))).toBe("resultat-illisible");
    expect(motif(entree([], { points: [point(1, { aire: 0 })] }))).toBe("resultat-illisible");
    expect(motif(entree([], { points: [point(1, { position: { x: Number.NaN, y: 0, z: 0 } })] }))).toBe("resultat-illisible");
    expect(motif(entree([null, null]))).toBe("sans-valeur");
    expect(motif(entree([]))).toBe("sans-valeur");
  });
});
