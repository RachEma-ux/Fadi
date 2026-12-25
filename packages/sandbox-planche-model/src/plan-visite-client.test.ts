import { describe, expect, it } from "vitest";
import { donneesPlanClient } from "./plan-visite-client.js";
import { orientationDominante, planDuNiveau } from "./plan-visite.js";
import { PAS } from "./sol-visite.js";
import { ouvrirMarcheClient, type SolVisiteClient, type VisiteClient } from "./visite-client.js";

const suites = (valeurs: readonly number[]): number[] => {
  const s: number[] = [];
  for (const v of valeurs) if (s.at(-2) === v) s[s.length - 1]!++; else s.push(v, 1);
  return s;
};
const sol = (niveau: string, altitude: number, nx: number, ny: number, valeur: (i: number, j: number) => number): SolVisiteClient =>
  ({ niveau, altitude, x0: 0, y0: 0, nx, ny, suites: suites(Array.from({ length: nx * ny }, (_, k) => valeur(k % nx, Math.floor(k / nx)))) });
/** Bord encombré de deux cellules, comme la distance gardée aux murs. */
const bord = (i: number, j: number, nx: number, ny: number) => i < 2 || j < 2 || i >= nx - 2 || j >= ny - 2;

// Rez : deux pièces de 4 × 5 m, cloison de 20 cm percée d'un passage au milieu. Étage : une pièce, une seule montée.
// Une pièce du rez est murée : aucune montée, aucun passage.
const NX = 82, NY = 50;
const rez = sol("rez", 0, NX, NY, (i, j) => {
  if (bord(i, j, NX, NY)) return 1;
  if (i > 60 && i < 65) return 1;
  if (i >= 65) return 5;
  if (i >= 38 && i < 42 && Math.abs(j - 25) > 4) return 1;
  return i < 40 ? 3 : 4;
});
const etage = sol("etage", 3, NX, NY, (i, j) => (bord(i, j, NX, NY) ? 1 : 6));
const visite: VisiteClient = {
  hauteurOeil: 1.6, niveaux: [{ id: "etage", nom: "Étage" }, { id: "rez", nom: "Rez" }],
  locaux: [{ nom: "Entrée" }, { nom: "Séjour" }, { nom: "Murée" }, { nom: "Chambre" }],
  sols: [rez, etage], montees: [{ de: 0, vers: 1, chemin: [{ x: 5.05, y: 1.05, z: 0 }, { x: 5.05, y: 3.05, z: 3 }] }],
  depart: { sol: 0, point: { x: 1.05, y: 2.55, z: 0 } },
};

describe("plan des étages dans la visite du client", () => {
  const plan = donneesPlanClient(visite), marche = ouvrirMarcheClient(visite)!;

  it("rend chaque pièce jusqu'à ses murs, sans recouvrir la voisine ; étages rangés par altitude ; aucune porte devinée", () => {
    const entree = plan.locaux.find((l) => l.nom === "Entrée")!;
    const xs = entree.contours.flat().map((p) => p.x), ys = entree.contours.flat().map((p) => p.y);
    expect([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)].map((n) => Number(n.toFixed(2)) + 0)).toEqual([0, 4, 0, 5]);
    expect([...plan.niveaux].sort((a, b) => a.rang - b.rang).map((n) => n.nom)).toEqual(["Rez", "Étage"]);
    expect(planDuNiveau(plan, "rez")!.passages).toEqual([{ id: "montee:0", genre: "escalier", point: { x: 5.05, y: 1.05 }, depuis: "1", vers: "3", versNiveau: "etage" }]);
  });

  it("le centre d'une pièce est un point où le visiteur se tient", () => {
    for (const l of plan.locaux) {
      const place = marche.entrer(Number(l.id), l.centre)!;
      expect(marche.local(place)).toBe(Number(l.id));
      expect(place.point.x).toBeCloseTo(l.centre.x);
    }
  });

  it("rejoint à pied la pièce voisine et l'étage ; une pièce murée ne se rejoint pas, mais on y arrive directement", () => {
    const vers = (nom: string) => { const l = plan.locaux.find((x) => x.nom === nom)!; return marche.entrer(Number(l.id), l.centre)!; };
    const voisine = marche.rejoindre(marche.depart, vers("Séjour"))!;
    expect(marche.nomLocal(voisine.arrivee)).toBe("Séjour");
    expect(voisine.points.every((p) => p.z === 0)).toBe(true);
    const haut = marche.rejoindre(marche.depart, vers("Chambre"))!;
    expect(haut.points[0]).toEqual(marche.depart.point);
    const pied = haut.points.findIndex((p) => p.z === 3) - 1;
    expect([haut.points[pied]!.x, haut.points[pied]!.y]).toEqual([expect.closeTo(5.05), expect.closeTo(1.05)]);
    expect(haut.points[pied + 1]).toEqual({ x: 5.05, y: 3.05, z: 3 });
    expect(marche.nomNiveau(haut.arrivee)).toBe("Étage");
    expect(marche.nomNiveau(marche.rejoindre(haut.arrivee, vers("Entrée"))!.arrivee)).toBe("Rez");
    expect(marche.rejoindre(marche.depart, vers("Murée"))).toBeNull();
    expect(marche.nomLocal(vers("Murée"))).toBe("Murée");
  });

  it("un bâtiment de biais garde des murs droits : le plan le redresse", () => {
    const a = Math.PI / 6, n = 120;
    const biais = sol("rez", 0, n, n, (i, j) => {
      const x = (i + 0.5 - n / 2) * PAS, y = (j + 0.5 - n / 2) * PAS;
      return Math.abs(x * Math.cos(a) + y * Math.sin(a)) < 4 && Math.abs(y * Math.cos(a) - x * Math.sin(a)) < 3 ? 3 : 0;
    });
    const p = donneesPlanClient({ ...visite, locaux: [{ nom: "Seule" }], sols: [biais], montees: [] });
    expect(p.locaux[0]!.contours.flat().length).toBeLessThan(12);
    expect(orientationDominante(p)).toBeCloseTo(a, 1);
  });
});
