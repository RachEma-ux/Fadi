import { describe, expect, it, vi } from "vitest";
import type { Lecture } from "./contrat.js";
import { analysesDeLaZone } from "./index.js";

vi.mock("../../../db/client.js", () => ({ pool: {} }));
const grilles = vi.hoisted(() => ({ lue: vi.fn() }));
vi.mock("../grilles-lues.js", () => ({ grilleLue: grilles.lue }));
import { compterClasses, MOTIFS_OCCUPATION, occupationSol } from "./territoire.js";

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

  it("rend la part de chaque classe nommée par la légende publiée, la part couverte et le pas, sous la porte commune", async () => {
    grilles.lue.mockResolvedValue({ grille, description: {} });
    const [r] = await analysesDeLaZone(lecture(zone([carre(0, 0, 4, 2)]), [edition], 1), [occupationSol]);
    expect(r).toMatchObject({ analyse: "occupation du sol", mention: "non réglementaire", methode: { id: "worldcover-parts-zone", version: "1" },
      portee: { genre: "zone", id: "z", revision: 2 } });
    const parts = r!.rubriques.map((x) => [x.id, x.lieu ?? null, typeof x.valeur === "number" ? Math.round(x.valeur * 100) / 100 : x.valeur]);
    expect(parts).toEqual([["part-classe", "Classe B", 57.14], ["part-classe", "Classe A", 42.86], ["part-couverte", null, 87.5], ["pas-de-la-grille", null, 3600], ["pas-de-la-grille-metres", null, 111319.49]]);
    expect(r!.rubriques[0]!.sources[0]).toMatchObject({ nom: "Occupation du sol fictive", edition: "Édition fictive", publieeLe: "2026-12-01T00:00:00.000Z" });
  });

  it("ferme la fiche avec son motif : aucune édition, plusieurs, hors emprise, zone trop petite, légende ambiguë", async () => {
    grilles.lue.mockResolvedValue({ grille, description: {} });
    const motif = async (l: Lecture) => (await occupationSol.lire(l)).rubriques[0]!.motif;
    expect(await motif(lecture(zone([carre(0, 0, 4, 2)]), []))).toBe(MOTIFS_OCCUPATION.aucune);
    expect(await motif(lecture(zone([carre(0, 0, 4, 2)]), [edition, { ...edition, version: "wc2" }]))).toBe(MOTIFS_OCCUPATION.plusieurs);
    expect(await motif(lecture(zone([carre(10, 10, 11, 11)]), [edition], 0))).toBe(MOTIFS_OCCUPATION.hors);
    expect(await motif(lecture(zone([carre(1.1, 0.1, 1.4, 0.4)]), [edition], 1))).toBe(MOTIFS_OCCUPATION.petite);
    expect(await motif(lecture(zone([carre(0, 0, 4, 2)]), [{ ...edition, classes: [{ valeur: 10, libelle: "Classe A" }] }]))).toBe(MOTIFS_OCCUPATION.legende);
    const fermee = await occupationSol.lire(lecture(zone([carre(0, 0, 4, 2)]), []));
    expect(fermee).toMatchObject({ mention: "non réglementaire", methode: null, portee: null });
    expect(fermee.rubriques[0]).toMatchObject({ etat: "non évalué", valeur: null });
  });
});
