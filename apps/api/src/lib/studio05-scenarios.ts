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

export const MOTIFS_ECART = ["longueur_nulle", "sommet_absent", "type_non_pris_en_charge", "geometrie_invalide"] as const;
export type MotifEcart = typeof MOTIFS_ECART[number];
/** Objets d'une source hors de ses segments pris en charge : leur nombre, et le nom des premiers qui en ont un. */
export interface EcartScenario { readonly motif: MotifEcart; readonly nombre: number; readonly exemples: readonly string[] }
export interface LectureScenario {
  /** Faux quand le document entier ne se lit pas : rien n'est alors ni repris, ni écarté. */
  readonly lisible: boolean;
  readonly segments: readonly SegmentScenario[];
  readonly ecarts: readonly EcartScenario[];
}
const NOMS_MAX = 5;

/** Un segment de longueur nulle n'est pas un segment : il est écarté, comme par la contrainte de la base. */
const distincts = (s: SegmentScenario) => s.debut.x !== s.fin.x || s.debut.y !== s.fin.y || s.debut.z !== s.fin.z;

type Lu = SegmentScenario | { readonly nom?: unknown; readonly motif: MotifEcart };

const nomLisible = id.trim();

function lectureDe(lus: readonly Lu[]): LectureScenario {
  const segments: SegmentScenario[] = [];
  const ecartes = new Map<MotifEcart, { nombre: number; readonly exemples: string[] }>();
  for (const lu of lus) {
    const motif = "motif" in lu ? lu.motif : distincts(lu) ? null : "longueur_nulle";
    if (motif === null) { segments.push(lu as SegmentScenario); continue; }
    let ecart = ecartes.get(motif);
    if (!ecart) ecartes.set(motif, ecart = { nombre: 0, exemples: [] });
    ecart.nombre++;
    if (ecart.exemples.length === NOMS_MAX || !("nom" in lu)) continue;
    const nom = nomLisible.safeParse(lu.nom);
    if (nom.success) ecart.exemples.push(nom.data);
  }
  return { lisible: true, segments, ecarts: MOTIFS_ECART.flatMap(motif => {
    const ecart = ecartes.get(motif);
    return ecart ? [{ motif, ...ecart }] : [];
  }) };
}

const champ = (objet: unknown, nom: string): unknown =>
  typeof objet === "object" && objet !== null ? (objet as Record<string, unknown>)[nom] : undefined;

/** Lit une source : ses segments pris en charge, et ce qui en est écarté avec son motif. Rien n'est corrigé. */
export function lireSourceScenario(producteur: ProducteurScenario, document: unknown): LectureScenario {
  const illisible: LectureScenario = { lisible: false, segments: [], ecarts: [] };
  if (producteur === "01") {
    const source = dessin.safeParse(document);
    if (!source.success) return illisible;
    return lectureDe(source.data.objects.map((objet): Lu => {
      const segment = ligne.safeParse(objet);
      if (!segment.success) {
        return { nom: champ(objet, "nom"), motif: champ(objet, "type") === "line" ? "geometrie_invalide" : "type_non_pris_en_charge" };
      }
      const { id: ident, start, end } = segment.data;
      const segment01: SegmentScenario = { id: ident, repere: "local-2d", unite: "m", debut: { x: start.x, y: start.y }, fin: { x: end.x, y: end.y } };
      return distincts(segment01) ? segment01 : { nom: champ(objet, "nom"), motif: "longueur_nulle" };
    }));
  }
  const source = planche.safeParse(document);
  if (!source.success) return illisible;
  const { aretes, sommets } = source.data.racine;
  return lectureDe(Object.entries(aretes).map(([cle, a]): Lu => {
    const debut = Object.hasOwn(sommets, a.a) ? sommets[a.a] : undefined;
    const fin = Object.hasOwn(sommets, a.b) ? sommets[a.b] : undefined;
    if (a.id !== cle || !debut || !fin || debut.id !== a.a || fin.id !== a.b) return { motif: "sommet_absent" };
    const p = (v: { x: number; y: number; z: number }) => ({ x: v.x, y: v.y, z: v.z });
    return { id: a.id, repere: "local-3d", unite: "m", debut: p(debut.position), fin: p(fin.position) };
  }));
}

export const segmentsScenario = (producteur: ProducteurScenario, document: unknown): readonly SegmentScenario[] =>
  lireSourceScenario(producteur, document).segments;
