import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import type { Executeur } from "./acces.js";

vi.mock("../../db/client.js", () => ({ pool: { query: vi.fn() } }));
import { comparateurAdmis, definitionContrainteVariante, lirePartCertaine, partAccordee, partCertaine, sqlBordVariante, type BordVariante } from "./contrainte-variante.js";

const ECART = 1.8e-7;
const bord = (b: Partial<BordVariante> = {}): BordVariante => ({ refuses: 0, distance: 0, contenue: false, distanceBord: 0, ...b });

describe("seuil-emprise-couche-sur-variante/1", () => {
  it("établit 0 % au-delà de l'arrondi des sommets, jamais au contact ni juste au-dessous", () => {
    expect(partCertaine(bord({ distance: null, distanceBord: null }))).toBe(0);
    expect(partCertaine(bord({ distance: 1.81e-7 }))).toBe(0);
    expect(partCertaine(bord({ distance: ECART }))).toBeNull();
    expect(partCertaine(bord({ distance: 1.79e-7 }))).toBeNull();
    expect(partCertaine(bord({ distance: 0 }))).toBeNull();
  });
  it("établit 100 % seulement pour une variante contenue, à distance du bord", () => {
    expect(partCertaine(bord({ contenue: true, distanceBord: 1.81e-7 }))).toBe(100);
    expect(partCertaine(bord({ contenue: true, distanceBord: 1.79e-7 }))).toBeNull();
    expect(partCertaine(bord({ contenue: true, distanceBord: 0 }))).toBeNull();
    expect(partCertaine(bord({ distanceBord: 1 }))).toBeNull();
  });
  it("n'établit rien près d'un objet non mesurable, ni sans lecture", () => {
    expect(partCertaine(bord({ refuses: 1, distance: null }))).toBeNull();
    expect(partCertaine(undefined)).toBeNull();
  });
  it("ne lit la géométrie qu'à portée de 0 % ou de 100 %, et exige l'accord de la mesure", async () => {
    const query = vi.fn();
    const lire = (valeur: number, lu: BordVariante) => {
      query.mockReset().mockResolvedValue({ rows: [lu] });
      return lirePartCertaine({ query } as unknown as Executeur, "e", { id: "v", revision: 2 }, "c", { valeur, precision: 0.02 });
    };
    const loin = bord({ distance: null }), dedans = bord({ contenue: true, distanceBord: 1 });
    expect(await lire(30, loin)).toBeNull();
    expect(query).not.toHaveBeenCalled();
    expect(await lire(0, loin)).toBe(0);
    expect(query).toHaveBeenCalledWith(sqlBordVariante, ["e", "v", 2, "c"]);
    expect(await lire(99.99, dedans)).toBe(100);
    expect(await lire(100, loin)).toBeNull();
  });
  it("n'accepte que les comparateurs de sa définition, et une part de 0 ou 100 accordée à la mesure", () => {
    expect(["<", "<=", "=", ">=", ">"].filter(comparateurAdmis)).toEqual(["<=", ">="]);
    expect([[0, 0.02], [100, 99.98], [0, 0.03], [100, 99.97], [50, 50]].map(([part, valeur]) => partAccordee(part!, { valeur: valeur!, precision: 0.02 })))
      .toEqual([true, true, false, false, false]);
  });
  it("écrit dans sa définition l'écart que le calcul emploie", () => {
    const d = definitionContrainteVariante;
    expect(d.conditions).toContain("3,6e-7 degré");
    expect(d.contact).toContain("1,8e-7 degré");
    expect(d.ecartBordDegres).toBe(ECART);
    for (const texte of [d.recouvrementNul, d.recouvrementTotal]) expect(texte).toContain("1,8e-7 degré");
    expect(sqlBordVariante).toContain(`ST_Expand(v.g, ${2 * ECART})`);
    // Quatre bornes exactes en plus de l'index : `&&` seul verrait des objets plus lointains que ne le dit la définition.
    expect(sqlBordVariante.match(new RegExp(`[+-] ${2 * ECART}\\b`, "g"))).toHaveLength(4);
  });
  it("garde la définition admise telle quelle : la modifier demande une révision 2 et une nouvelle décision", () => {
    // Décision : docs/workstreams/studio05/ASP-L12/ADMISSION.md.
    expect(createHash("sha256").update(JSON.stringify(definitionContrainteVariante)).digest("hex")).toBe("b979175bd182b9ee7fe90ae684b9c500cf041e25669338245694f559ce788f84");
  });
});
