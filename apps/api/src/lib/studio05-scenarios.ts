// Studio 05, ASP-L11 : projection des segments physiques d'une source Sandbox (00) ou Dessin et modélisation (01).
// Seuls les segments sont lus, dans le repère et l'unité natifs de la source ; caméras, calques, couleurs et visibilité
// ne sont pas des entrées. Aucune transformation vers le repère du site : elle exige un adaptateur qualifié.
import { z } from "zod";

const id = z.string().min(1).max(200);
const fini = z.number().refine(Number.isFinite);
const xy = z.object({ x: fini, y: fini });
const xyz = xy.extend({ z: fini });
const dessin = z.object({
  schemaVersion: z.literal("studio-document/1"), units: z.literal("m"), frame: z.literal("local-2d"),
  objects: z.array(z.unknown()),
});
const ligne = z.object({ id, type: z.literal("line"), start: xy, end: xy });
const planche = z.object({ racine: z.object({
  aretes: z.record(z.string(), z.object({ id, a: id, b: id })),
  sommets: z.record(z.string(), z.object({ id, position: xyz })),
}) });

export const producteurScenario = z.enum(["00", "01"]);
export type ProducteurScenario = z.infer<typeof producteurScenario>;

export interface SegmentScenario {
  readonly id: string;
  readonly repere: "local-2d" | "local-3d";
  readonly unite: "m";
  readonly debut: { readonly x: number; readonly y: number; readonly z?: number };
  readonly fin: { readonly x: number; readonly y: number; readonly z?: number };
}

/** Un segment de longueur nulle n'est pas un segment : il est écarté, comme par la contrainte de la base. */
const distincts = (s: SegmentScenario) => s.debut.x !== s.fin.x || s.debut.y !== s.fin.y || s.debut.z !== s.fin.z;

export function segmentsScenario(producteur: ProducteurScenario, document: unknown): SegmentScenario[] {
  if (producteur === "01") {
    const source = dessin.safeParse(document);
    if (!source.success) return [];
    return source.data.objects.flatMap(objet => {
      const segment = ligne.safeParse(objet);
      if (!segment.success) return [];
      const { id: ident, start, end } = segment.data;
      return [{ id: ident, repere: "local-2d" as const, unite: "m" as const, debut: { x: start.x, y: start.y }, fin: { x: end.x, y: end.y } }];
    }).filter(distincts);
  }
  const source = planche.safeParse(document);
  if (!source.success) return [];
  const { aretes, sommets } = source.data.racine;
  return Object.entries(aretes).flatMap(([cle, a]) => {
    const debut = Object.hasOwn(sommets, a.a) ? sommets[a.a] : undefined;
    const fin = Object.hasOwn(sommets, a.b) ? sommets[a.b] : undefined;
    if (a.id !== cle || !debut || !fin || debut.id !== a.a || fin.id !== a.b) return [];
    const p = (v: { x: number; y: number; z: number }) => ({ x: v.x, y: v.y, z: v.z });
    return [{ id: a.id, repere: "local-3d" as const, unite: "m" as const, debut: p(debut.position), fin: p(fin.position) }];
  }).filter(distincts);
}
