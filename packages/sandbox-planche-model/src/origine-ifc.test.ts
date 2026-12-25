/** Origine IFC d'un objet : la remontée jusqu'au bâtiment, et son temps sur un fichier piégé. */
import { describe, expect, it } from "vitest";
import { origineIfcDe, type OrigineIfc } from "./origine-ifc.js";

type Entite = { id: number; type: string; args: number[][] };
/** `liens` : [contenant, contenus]. */
function origine(types: Record<number, string>, liens: readonly (readonly [number | readonly number[], readonly number[]])[]): (id: number) => OrigineIfc {
  const e = new Map<number, Entite>(Object.entries(types).map(([id, type]) => [Number(id), { id: Number(id), type, args: [] }]));
  liens.forEach(([p, c], i) => e.set(1e9 + i, { id: 1e9 + i, type: "IFCRELAGGREGATES", args: [[], [], [], [], [p].flat(), [...c]] }));
  return origineIfcDe(e, (a) => a ?? []);
}
const BAT = { 1: "IFCBUILDING", 2: "IFCBUILDINGSTOREY", 3: "IFCSITE" };

describe("origine IFC", () => {
  it("remonte tous les contenants, et ne dit « bâtiment » que si toutes les chaînes y mènent", () => {
    const o = origine({ ...BAT, 10: "IFCSTAIR", 11: "IFCSTAIRFLIGHT", 12: "IFCSLAB", 13: "IFCSLAB", 14: "IFCWALL", 15: "IFCELEMENTASSEMBLY" },
      [[2, [10, 15]], [10, [11]], [3, [12]], [10, [13]], [3, [13]], [15, [10]]]);
    expect(o(11)).toEqual({ classe: "IFCSTAIRFLIGHT", parents: ["IFCSTAIR", "IFCELEMENTASSEMBLY"], batiment: true });
    expect(o(12)).toEqual({ classe: "IFCSLAB", parents: ["IFCSITE"], batiment: false });
    expect(o(13).batiment).toBe(false);
    expect(new Set(o(13).parents)).toEqual(new Set(["IFCSTAIR", "IFCELEMENTASSEMBLY", "IFCSITE"]));
    expect(o(14)).toEqual({ classe: "IFCWALL", parents: [], batiment: false });
  });

  it("une boucle ne mène à aucun bâtiment, même si l'un des siens y est rangé ; l'ordre des lectures n'y change rien", () => {
    const types = { ...BAT, 10: "IFCSLAB", 11: "IFCROOF", 12: "IFCSTAIR", 13: "IFCWALL", 14: "IFCBEAM" };
    const liens = [[11, [10]], [12, [11]], [11, [12]], [2, [12]], [3, [12]], [13, [13]], [2, [14]]] as const;
    const lire = (ids: number[]) => { const o = origine(types, liens); return new Map(ids.map((i) => { const x = o(i); return [i, [new Set(x.parents), x.batiment]]; })); };
    const a = lire([10, 11, 12, 13, 14]), b = lire([14, 13, 12, 11, 10]);
    expect([...a].sort()).toEqual([...b].sort());
    expect(a.get(10)).toEqual([new Set(["IFCROOF", "IFCSTAIR", "IFCSITE"]), false]);
    expect(a.get(13)).toEqual([new Set(["IFCWALL"]), false]);
    expect(a.get(14)).toEqual([new Set(), true]);
  });

  it("fichiers piégés : le temps suit la taille du fichier, l'objet reste à vérifier", () => {
    const N = 100_000, types: Record<number, string> = { ...BAT };
    // Cent mille ensembles imbriqués, un objet dans chacun ; le dernier est rangé dans l'étage.
    for (let i = 0; i < N; i++) { types[10 + i] = "IFCELEMENTASSEMBLY"; types[10 + N + i] = "IFCWALL"; }
    const suite = Array.from({ length: N }, (_, i) => [i + 1 < N ? 11 + i : 2, [10 + i]] as const), murs = Array.from({ length: N }, (_, i) => [10 + i, [10 + N + i]] as const);
    const o = origine(types, [...suite, ...murs]), t = performance.now();
    for (let i = 0; i < N; i++) expect(o(10 + N + i).batiment || i).toBe(true);
    expect(performance.now() - t).toBeLessThan(5_000);

    // Une liste de contenants dans une relation, et des centaines de classes différentes.
    const ids = Array.from({ length: 20_000 }, (_, i) => 10 + i);
    expect(origine({ ...BAT, ...Object.fromEntries(ids.map((i) => [i, "IFCSLAB"])) }, [[ids, ids]])(10).batiment).toBe(false);
    const classes = Object.fromEntries(ids.map((i) => [i, `IFCX${i}`]));
    const x = origine({ ...BAT, ...classes }, ids.map((i) => [i + 1 < 10 + ids.length ? i + 1 : 2, [i]] as const))(10);
    expect([x.batiment, x.parents.length]).toEqual([false, 64]);
  }, 20_000);
});
