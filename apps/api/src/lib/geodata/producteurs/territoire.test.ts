import { describe, expect, it, vi } from "vitest";
import type { Lecture } from "./contrat.js";
import { analysesDeLaZone } from "./index.js";

vi.mock("../../../db/client.js", () => ({ pool: {} }));
const grilles = vi.hoisted(() => ({ lue: vi.fn() }));
vi.mock("../grilles-lues.js", () => ({ grilleLue: grilles.lue }));
import { compterClasses, MANQUE_MAJORITAIRE, motifPeuDeCellules, motifPetite, MOTIFS_OCCUPATION, occupationSol } from "./territoire.js";

// Grille fictive 4 × 2 sur [0, 0, 4, 2] : pas de 1°, deux classes (10, 20) et une cellule sans donnée (-1).
const grille = { largeur: 4, hauteur: 2, emprise: [0, 0, 4, 2] as const, nodata: -1, valeurs: Float32Array.of(10, 10, 20, -1, 10, 20, 20, 20) };
const carre = (o: number, s: number, e: number, n: number) => [[o, s], [e, s], [e, n], [o, n], [o, s]] as [number, number][];
const zone = (anneaux: [number, number][][]) => ({ id: "z", revision: 2, anneaux, geo: JSON.stringify({ type: "Polygon", coordinates: anneaux }) });
const edition = { version: "wc", couche: "c", nom: "Occupation du sol fictive", edition: "Édition fictive", publiee_le: "2026-12-01T00:00:00Z",
  empreinte: "a".repeat(64), periode: "2099", licence: "Licence fictive", attribution: "Attribution fictive",
  classes: [{ valeur: 10, libelle: "Classe A" }, { valeur: 20, libelle: "Classe B" }] };
const lecture = (z: ReturnType<typeof zone>, editions: unknown[] = [edition], part: number | null = 1) => ({
  stockage: null, zone: z,
  ex: { query: vi.fn(async (sql: string) => ({ rows: sql.includes("ST_MakeEnvelope") ? [{ part }] : sql.includes("ST_Distance") ? [{ m: 111319.49 }] : editions })) },
}) as unknown as Lecture;

describe("parts des classes de l'occupation du sol dans la zone (E17)", () => {
  it("compte les centres de cellules dans le contour, trous compris, et refuse une zone au-delà du budget", () => {
    expect(compterClasses(grille, [carre(0, 0, 4, 2)])).toEqual({ cellulesZone: 8, parClasse: new Map([[10, 3], [20, 4]]) });
    // Un trou qui couvre la cellule centrée en (1,5 ; 1,5) l'exclut.
    expect(compterClasses(grille, [carre(0, 1, 4, 2), carre(1.2, 1.2, 1.8, 1.8)])).toEqual({ cellulesZone: 3, parClasse: new Map([[10, 1], [20, 1]]) });
    expect(compterClasses(grille, [carre(1.1, 0.1, 1.4, 0.4)])?.cellulesZone).toBe(0);
    expect(compterClasses(grille, [carre(0, 0, 4, 2)], 7)).toBeNull();
  });

  it("compte un contour de 400 000 sommets comme le même contour simple", () => {
    const cote = 100_000, dense: [number, number][] = [];
    for (const [a, b] of [[[0, 0], [4, 0]], [[4, 0], [4, 2]], [[4, 2], [0, 2]], [[0, 2], [0, 0]]] as const)
      for (let i = 0; i < cote; i++) dense.push([a[0] + ((b[0] - a[0]) * i) / cote, a[1] + ((b[1] - a[1]) * i) / cote]);
    dense.push([0, 0]);
    expect(compterClasses(grille, [dense])).toEqual(compterClasses(grille, [carre(0, 0, 4, 2)]));
  });

  it("rend la part de chaque classe nommée par la légende publiée, le compte de cellules, la part couverte et le pas", async () => {
    // Grille 6 × 5 sur [0, 0, 6, 5] : 12 cellules A, 17 cellules B, une sans donnée ; 29 cellules au-dessus du seuil.
    const large = { largeur: 6, hauteur: 5, emprise: [0, 0, 6, 5] as const, nodata: -1, valeurs: Float32Array.from({ length: 30 }, (_, i) => (i < 12 ? 10 : i < 29 ? 20 : -1)) };
    grilles.lue.mockResolvedValue({ grille: large, description: {} });
    const [r] = await analysesDeLaZone(lecture(zone([carre(0, 0, 6, 5)]), [{ ...edition, precision: "grille de 0,01°, rééchantillonnage classe majoritaire (mode)" }], 1), [occupationSol]);
    expect(r).toMatchObject({ analyse: "occupation du sol", mention: "non réglementaire", methode: { id: "worldcover-parts-zone", version: "1" },
      portee: { genre: "zone", id: "z", revision: 2 } });
    const parts = r!.rubriques.map((x) => [x.id, x.lieu ?? null, typeof x.valeur === "number" ? Math.round(x.valeur * 100) / 100 : x.valeur]);
    expect(parts).toEqual([["part-classe", "Classe B", 58.62], ["part-classe", "Classe A", 41.38], ["cellules-comptees", null, 29], ["part-couverte", null, 96.67],
      ["pas-de-la-grille", null, 3600], ["pas-de-la-grille-metres", null, 111319.49]]);
    expect(r!.rubriques[0]!.sources[0]).toMatchObject({ nom: "Occupation du sol fictive", edition: "Édition fictive", publieeLe: "2026-12-01T00:00:00.000Z" });
    expect(r!.rubriques[0]!.manques).toEqual([MANQUE_MAJORITAIRE]);
  });

  it("sous le seuil, aucune part : le nombre de cellules est dit, jusqu'à une seule cellule", async () => {
    grilles.lue.mockResolvedValue({ grille, description: {} });
    const sept = await occupationSol.lire(lecture(zone([carre(0, 0, 4, 2)]), [edition], 1));
    expect(sept.rubriques.filter((x) => x.id === "part-classe")).toEqual([expect.objectContaining({ etat: "non évalué", motif: motifPeuDeCellules(7) })]);
    expect(sept.rubriques.find((x) => x.id === "cellules-comptees")?.valeur).toBe(7);
    expect(sept.rubriques[0]!.manques).toEqual([]);
    const une = await occupationSol.lire(lecture(zone([carre(1.1, 0.1, 1.9, 0.9)]), [edition], 1));
    expect(une.rubriques[0]!.motif).toBe("Trop peu de cellules pour une part : 1 cellule comptée, il en faut au moins 25.");
    expect(une.rubriques.find((x) => x.id === "cellules-comptees")?.valeur).toBe(1);
    expect(une.rubriques.find((x) => x.id === "part-couverte")?.valeur).toBe(100);
  });

  it("ferme la fiche avec son motif : aucune édition, plusieurs, hors emprise, zone trop petite, légende ambiguë", async () => {
    grilles.lue.mockResolvedValue({ grille, description: {} });
    const motif = async (l: Lecture) => (await occupationSol.lire(l)).rubriques[0]!.motif;
    expect(await motif(lecture(zone([carre(0, 0, 4, 2)]), []))).toBe(MOTIFS_OCCUPATION.aucune);
    expect(await motif(lecture(zone([carre(0, 0, 4, 2)]), [edition, { ...edition, version: "wc2" }]))).toBe(MOTIFS_OCCUPATION.plusieurs);
    expect(await motif(lecture(zone([carre(10, 10, 11, 11)]), [edition], 0))).toBe(MOTIFS_OCCUPATION.hors);
    expect(await motif(lecture(zone([carre(1.1, 0.1, 1.4, 0.4)]), [edition], 1))).toBe(motifPetite(3600, 111319.49));
    expect(await motif(lecture(zone([carre(0, 0, 4, 2)]), [{ ...edition, classes: [{ valeur: 10, libelle: "Classe A" }] }]))).toBe(MOTIFS_OCCUPATION.legende);
    expect(motifPetite(3600, 111319.49)).toMatch(/\(3\u202f600″, environ 111\u202f319 m\)/);
    const fermee = await occupationSol.lire(lecture(zone([carre(0, 0, 4, 2)]), []));
    expect(fermee).toMatchObject({ mention: "non réglementaire", methode: null, portee: null });
    expect(fermee.rubriques[0]).toMatchObject({ etat: "non évalué", valeur: null });
  });
});
