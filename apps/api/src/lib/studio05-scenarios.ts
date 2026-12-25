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
const extremites = z.object({ start: xy, end: xy });
const contenu = z.object({ aretes: z.record(z.string(), z.unknown()), sommets: z.record(z.string(), z.unknown()) });
const planche = z.object({ racine: contenu, definitions: z.record(z.string(), z.unknown()).optional() });
const arete = z.object({ id, a: id, b: id });
const sommet = z.object({ id, position: xyz });

export const producteurScenario = z.enum(["00", "01"]);
export type ProducteurScenario = z.infer<typeof producteurScenario>;

export interface SegmentScenario {
  readonly id: string;
  readonly repere: "local-2d" | "local-3d";
  readonly unite: "m";
  readonly debut: { readonly x: number; readonly y: number; readonly z?: number };
  readonly fin: { readonly x: number; readonly y: number; readonly z?: number };
}

/** Pourquoi un élément de la source n'est pas proposé : liste fermée, dite telle quelle à l'écran. */
export type MotifEcart = "source-non-lisible" | "autre-geometrie" | "dans-un-groupe" | "coordonnees-illisibles" | "extremite-absente" | "longueur-nulle";
/** `exemples` : premiers identifiants, pour retrouver l'élément dans sa source ; `nombre` : le compte entier. */
export interface EcartScenario { readonly motif: MotifEcart; readonly nombre: number; readonly exemples: readonly string[] }
export interface LectureSegments { readonly segments: readonly SegmentScenario[]; readonly ecartes: readonly EcartScenario[] }

const EXEMPLES_MAX = 5;
/** Un segment de longueur nulle n'est pas un segment : il est écarté, comme par la contrainte de la base. */
const distincts = (s: SegmentScenario) => s.debut.x !== s.fin.x || s.debut.y !== s.fin.y || s.debut.z !== s.fin.z;
const identifiant = (x: unknown): string | null => {
  const r = z.object({ id }).safeParse(x);
  return r.success ? r.data.id : null;
};

/** Segments proposés, et tout le reste compté par motif : rien n'est écarté sans être dit. */
export function lireSegmentsScenario(producteur: ProducteurScenario, document: unknown): LectureSegments {
  const segments: SegmentScenario[] = [];
  const ecarts = new Map<MotifEcart, { nombre: number; exemples: string[] }>();
  const ecarter = (motif: MotifEcart, ident: string | null, nombre = 1) => {
    const e = ecarts.get(motif) ?? { nombre: 0, exemples: [] };
    e.nombre += nombre;
    if (ident && e.exemples.length < EXEMPLES_MAX) e.exemples.push(ident);
    ecarts.set(motif, e);
  };
  const proposer = (s: SegmentScenario) => { if (distincts(s)) segments.push(s); else ecarter("longueur-nulle", s.id); };
  const rendre = (): LectureSegments => ({ segments, ecartes: [...ecarts].map(([motif, e]) => ({ motif, ...e })) });

  if (producteur === "01") {
    const source = dessin.safeParse(document);
    if (!source.success) { ecarter("source-non-lisible", null); return rendre(); }
    for (const objet of source.data.objects) {
      const ident = identifiant(objet);
      if ((objet as { type?: unknown } | null)?.type !== "line") { ecarter("autre-geometrie", ident); continue; }
      const e = extremites.safeParse(objet);
      if (!ident || !e.success) { ecarter("coordonnees-illisibles", ident); continue; }
      const { start, end } = e.data;
      proposer({ id: ident, repere: "local-2d", unite: "m", debut: { x: start.x, y: start.y }, fin: { x: end.x, y: end.y } });
    }
    return rendre();
  }
  const source = planche.safeParse(document);
  if (!source.success) { ecarter("source-non-lisible", null); return rendre(); }
  const { aretes, sommets } = source.data.racine;
  const p = (v: { x: number; y: number; z: number }) => ({ x: v.x, y: v.y, z: v.z });
  for (const [cle, brute] of Object.entries(aretes)) {
    const a = arete.safeParse(brute);
    if (!a.success || a.data.id !== cle) { ecarter("coordonnees-illisibles", cle); continue; }
    if (!Object.hasOwn(sommets, a.data.a) || !Object.hasOwn(sommets, a.data.b)) { ecarter("extremite-absente", cle); continue; }
    const debut = sommet.safeParse(sommets[a.data.a]), fin = sommet.safeParse(sommets[a.data.b]);
    if (!debut.success || !fin.success || debut.data.id !== a.data.a || fin.data.id !== a.data.b) { ecarter("coordonnees-illisibles", cle); continue; }
    proposer({ id: cle, repere: "local-3d", unite: "m", debut: p(debut.data.position), fin: p(fin.data.position) });
  }
  // Une arête rangée dans un groupe est dans le repère de ce groupe : elle est comptée, jamais convertie en silence.
  for (const definition of Object.values(source.data.definitions ?? {})) {
    const c = z.object({ contenu: z.object({ aretes: z.record(z.string(), z.unknown()) }) }).safeParse(definition);
    const n = c.success ? Object.keys(c.data.contenu.aretes).length : 0;
    if (n) ecarter("dans-un-groupe", null, n);
  }
  return rendre();
}

export const segmentsScenario = (producteur: ProducteurScenario, document: unknown): readonly SegmentScenario[] => lireSegmentsScenario(producteur, document).segments;
