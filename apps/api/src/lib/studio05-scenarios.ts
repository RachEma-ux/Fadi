import { z } from "zod";

const id = z.string().min(1).max(200);
const xy = z.object({ x: z.number(), y: z.number() });
const xyz = xy.extend({ z: z.number() });
const dessin = z.object({
  schemaVersion: z.literal("studio-document/1"), units: z.literal("m"), frame: z.literal("local-2d"),
  objects: z.array(z.unknown()),
});
const ligne = z.object({ id, type: z.literal("line"), start: xy, end: xy });
const racine = z.object({ racine: z.object({
  aretes: z.record(id, z.object({ id, a: id, b: id })),
  sommets: z.record(id, z.object({ id, position: xyz })),
}) });
export const producteurScenario = z.enum(["00", "01"]);
export type ProducteurScenario = z.infer<typeof producteurScenario>;

/** Projection explicite des segments physiques dans le repère natif. Les caméras, calques et palettes ne sont pas des entrées. */
export function segmentsScenario(producteur: ProducteurScenario, document: unknown) {
  if (producteur === "01") {
    const source = dessin.safeParse(document);
    if (!source.success) return [];
    return source.data.objects.flatMap(objet => {
      const segment = ligne.safeParse(objet);
      if (!segment.success) return [];
      const { id, start, end } = segment.data;
      return [{ id, repere: "local-2d", unite: "m", debut: start, fin: end }];
    });
  }
  const source = racine.safeParse(document);
  if (!source.success) return [];
  const { aretes, sommets } = source.data.racine;
  return Object.entries(aretes).flatMap(([cle, a]) => {
    const debut = Object.hasOwn(sommets, a.a) && sommets[a.a];
    const fin = Object.hasOwn(sommets, a.b) && sommets[a.b];
    if (a.id !== cle || !debut || !fin || debut.id !== a.a || fin.id !== a.b) return [];
    return [{ id: a.id, repere: "local-3d", unite: "m", debut: debut.position, fin: fin.position }];
  });
}
