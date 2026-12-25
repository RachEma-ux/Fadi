/** Lot L13 — coupe par profil avec le vrai moteur manifold-3d (Node, WASM) : volume V − V∩, métadonnées gardées. */
import { describe, expect, it } from "vitest";
import { PLACEMENT_DEFAUT, contexte, couperParProfil, estSolide, modeleVide, peindreFaces, piecesLiees, poserPiece, volume, type SectionProfil } from "@parcours/sandbox-planche-model";
import { chargerBooleens } from "./booleens-manifold";

const v3 = (x: number, y: number, z: number) => ({ x, y, z });
/** Section carrée d'essai (donnée du test). */
const carre = (c: number): SectionProfil => ({ exterieur: [{ y: -c / 2, z: -c / 2 }, { y: c / 2, z: -c / 2 }, { y: c / 2, z: c / 2 }, { y: -c / 2, z: c / 2 }], trous: [] });
const OPT = { designation: "Carré d'essai", source: { genre: "saisie" } as const };

describe("Coupe par profil (L13, manifold-3d)", () => {
  it("poteau 0,2 × 0,2 × 3 coupé par une poutre 0,1 × 0,1 qui le traverse : V − V∩ (± 1e-6), poutre gardée, métadonnées gardées", async () => {
    const booleens = await chargerBooleens();
    const poteau = poserPiece(modeleVide(), { a: v3(0, 0, 0), b: v3(0, 0, 3) }, carre(0.2), PLACEMENT_DEFAUT, OPT);
    const poutre = poserPiece(poteau.modele, { a: v3(-1, 0, 2), b: v3(1, 0, 2) }, carre(0.1), PLACEMENT_DEFAUT, OPT);
    const V = volume(poutre.modele, poteau.occurrence)!;
    const inter = 0.2 * 0.1 * 0.1; // la poutre traverse le poteau sur sa largeur
    const t0 = performance.now();
    const r = couperParProfil(poutre.modele, poteau.occurrence, poutre.occurrence, booleens);
    console.log(`⏱ coupe par profil (manifold-3d, Node) : ${Math.round(performance.now() - t0)} ms`);
    expect(estSolide(r.modele, poteau.occurrence)).toBe(true);
    expect(volume(r.modele, poteau.occurrence)!).toBeCloseTo(V - inter, 6);
    expect(volume(r.modele, poutre.occurrence)!).toBeCloseTo(2 * 0.01, 9);
    const d = r.modele.definitions[contexte(r.modele).occurrences[poteau.occurrence]!.definition]!;
    expect(d.piece?.designation).toBe("Carré d'essai");
    expect(d.piece?.coupesProfil).toBe(1);
    expect(Object.keys(piecesLiees(r.modele))).toHaveLength(0);
  });

  it("X-387 : les faces peintes de la pièce coupée gardent leur matière, percées ou entamées ; les parois de la coupe n'en ont pas", async () => {
    const booleens = await chargerBooleens();
    for (const O of [v3(0, 0, 0), v3(2600123.25, 1200456.75, 432.1)]) for (const y of [0, 0.1]) {
      const poteau = poserPiece(modeleVide(), { a: O, b: v3(O.x, O.y, O.z + 3) }, carre(0.2), PLACEMENT_DEFAUT, OPT);
      const poutre = poserPiece(poteau.modele, { a: v3(O.x - 1, O.y + y, O.z + 1.5), b: v3(O.x + 1, O.y + y, O.z + 1.5) }, carre(0.1), PLACEMENT_DEFAUT, OPT);
      const avant = Object.values(contexte(poutre.modele, poteau.occurrence).faces);
      const peint = avant.reduce((m, f, i) => peindreFaces(m, [f.id], `m${i}`, { dans: poteau.occurrence }).modele, poutre.modele);
      const r = couperParProfil(peint, poteau.occurrence, poutre.occurrence, booleens);
      expect(estSolide(r.modele, poteau.occurrence)).toBe(true);
      const faces = Object.values(contexte(r.modele, poteau.occurrence).faces);
      const attendue = (n: { x: number; y: number; z: number }) => `m${avant.findIndex((f) => f.normale.x * n.x + f.normale.y * n.y + f.normale.z * n.z > 0.999)}`;
      const peintes = faces.filter((f) => f.materiauRecto);
      expect(peintes.map((f) => f.materiauRecto)).toEqual(peintes.map((f) => attendue(f.normale)));
      expect(new Set(peintes.map((f) => f.materiauRecto)).size).toBe(6);
      // Traversée au milieu : quatre parois. En rive : trois, et la face de rive est coupée en deux morceaux peints.
      expect([peintes.length, faces.length - peintes.length]).toEqual(y === 0 ? [6, 4] : [7, 3]);
    }
  });

  it("pièces qui ne se recouvrent pas : refus nommé ; sans moteur : refus nommé", async () => {
    const booleens = await chargerBooleens();
    const a = poserPiece(modeleVide(), { a: v3(0, 0, 0), b: v3(1, 0, 0) }, carre(0.1), PLACEMENT_DEFAUT, OPT);
    const b = poserPiece(a.modele, { a: v3(0, 5, 0), b: v3(1, 5, 0) }, carre(0.1), PLACEMENT_DEFAUT, OPT);
    expect(() => couperParProfil(b.modele, a.occurrence, b.occurrence, booleens)).toThrow(/ne se recouvrent pas/);
    expect(() => couperParProfil(b.modele, a.occurrence, b.occurrence, undefined)).toThrow(/moteur booléen/);
  });
});
