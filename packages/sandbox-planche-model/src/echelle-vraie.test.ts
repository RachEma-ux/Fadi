/** Échelle vraie, lot D1c (C2, volet D : D7-F11-125) : étalonnage par carte ID-1, réglet lu en cm papier et m réels. */
import { describe, expect, it } from "vitest";
import { ajouterFenetre, composerFeuille, creerFeuille } from "./feuilles.js";
import { ajouterRectangle, modeleVide } from "./geometrie-libre.js";
import { CARTE_ID1, PX_PAR_MM_CSS, estEtalonnage, etalonnageDepuisCarte, fenetreSousPoint, graduationsReglet, lectureMetres } from "./echelle-vraie.js";
import { v3 } from "./vecteur.js";

const L = { projet: "Projet", phase: "Phase", titre: "Titre", date: "Date", numero: "N°", indice: "Indice", echelles: "Échelles", vueDessus: "Vue de dessus" };

describe("Échelle vraie", () => {
  it("étalonnage : px CSS par mm depuis la largeur du cadre ajusté à la carte ; bornes et forme contrôlées", () => {
    expect(etalonnageDepuisCarte(CARTE_ID1.largeur * PX_PAR_MM_CSS, "2026-11-30")).toEqual({ pxParMm: 3.78, date: "2026-11-30" });
    expect(etalonnageDepuisCarte(400, "2026-11-30")?.pxParMm).toBe(4.673);
    expect(etalonnageDepuisCarte(20, "2026-11-30")).toBeNull();
    expect(etalonnageDepuisCarte(5000, "2026-11-30")).toBeNull();
    expect(estEtalonnage({ pxParMm: 3.78, date: "30.11.2026" })).toBe(false);
    expect(estEtalonnage({ pxParMm: 3.78, date: "2026-11-30", autre: 1 })).toBe(false);
  });

  it("réglet : 100 mm gradués au mm, lecture en cm papier et, sous une fenêtre, en m réels", () => {
    const g = graduationsReglet(100);
    expect(g).toHaveLength(101);
    expect(g.filter((x) => x.genre === "cm")).toHaveLength(11);
    expect(g.filter((x) => x.cm !== undefined).map((x) => [x.cm, x.metres])).toEqual([[0, 0], [2, 2], [4, 4], [6, 6], [8, 8], [10, 10]]);
    expect(graduationsReglet(null).some((x) => x.metres !== undefined)).toBe(false);
    expect(lectureMetres(37, 50)).toBe(1.85);
  });

  it("fenêtre sous le point : la fenêtre non vide qui le contient, sinon rien", () => {
    const m0 = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele;
    const f = creerFeuille(m0, { numero: "A101", nom: "Plan" });
    if (!f.ok) throw new Error("feuille");
    const w = ajouterFenetre(f.modele, f.id, { scene: null, echelle: 100, coupe: "aucune", x: 40, y: 30 });
    if (!w.ok) throw new Error("fenêtre");
    const c = composerFeuille(w.modele, w.modele.annotations!.feuilles![f.id]!, L);
    const z = c.fenetres[0]!;
    expect(fenetreSousPoint(c, z.x + z.largeur / 2, z.y + z.hauteur / 2)?.echelle).toBe(100);
    expect(fenetreSousPoint(c, 5, 5)).toBeNull();
  });
});
