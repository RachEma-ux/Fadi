/**
 * SRC-166 : ce que le lien attesté d'une donnée retenue permet d'ouvrir en 3D et en profil. Une donnée ouvre un relief
 * seulement si elle est consultable, reliée, et si les deux emprises se rencontrent ; chaque refus porte son motif. Rien
 * n'est déduit d'un titre ni d'un type de géométrie : l'emprise sert à lire moins, jamais à relier.
 */
import type { EmpriseWgs84, LienRelief } from "@parcours/geodata-model";
import type { CoucheRecue, RetenueSourceRecue } from "../../client";
import { PHRASES_LIEN_FERME } from "../../liens-reliefs";
import { motifsModeTroisD } from "./messages";
import { cleCoucheRetenue } from "./presentation-retenues";

export type LiensRetenues = ReadonlyMap<string, LienRelief>;
export interface SurfaceOuvrable {
  readonly cle: string;
  /** Titre de la donnée retenue. */
  readonly titre: string;
  readonly lien: Extract<LienRelief, { etat: "ouvert" }>;
  readonly emprise: EmpriseWgs84;
}
export interface SurfacesSource {
  readonly ouvertes: readonly SurfaceOuvrable[];
  readonly refusees: readonly { readonly cle: string; readonly titre: string; readonly motif: string }[];
}
type CoucheSurface = Pick<CoucheRecue, "id"> & { readonly titre?: string; readonly emprise?: CoucheRecue["emprise"]; readonly version: { readonly id: string } };

/** Liens des retenues lues, par couple couche et version. */
export function liensDesRetenues(retenues: readonly Pick<RetenueSourceRecue, "reference" | "relief">[]): LiensRetenues {
  return new Map(retenues.flatMap(({ reference: r, relief }) => r.type === "couche" && relief ? [[cleCoucheRetenue(r.coucheId, r.versionId), relief] as const] : []));
}

function rectangle(e: CoucheRecue["emprise"] | undefined): EmpriseWgs84 | null {
  const points = e?.coordinates.flat() ?? [];
  const x = points.map((p) => p[0]!), y = points.map((p) => p[1]!);
  const r = [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)] as const;
  return points.length && r.every(Number.isFinite) ? r : null;
}

export function surfacesSource(consultables: readonly CoucheSurface[], liens: LiensRetenues): SurfacesSource {
  const ouvertes: SurfaceOuvrable[] = [], refusees: SurfacesSource["refusees"][number][] = [];
  for (const c of consultables) {
    const cle = cleCoucheRetenue(c.id, c.version.id), titre = c.titre ?? c.id;
    const lien = liens.get(cle);
    const refuser = (motif: string) => { refusees.push({ cle, titre, motif }); };
    if (!lien) { refuser(motifsModeTroisD.surfaceNonQualifiee); continue; }
    if (lien.etat === "ferme") { refuser(PHRASES_LIEN_FERME[lien.motif]); continue; }
    const r = rectangle(c.emprise);
    if (!r) { refuser(motifsModeTroisD.empriseInconnue); continue; }
    const emprise = [Math.max(r[0], lien.emprise[0]), Math.max(r[1], lien.emprise[1]), Math.min(r[2], lien.emprise[2]), Math.min(r[3], lien.emprise[3])] as const;
    if (emprise[0] >= emprise[2] || emprise[1] >= emprise[3]) { refuser(motifsModeTroisD.horsRelief); continue; }
    ouvertes.push({ cle, titre, lien, emprise });
  }
  return { ouvertes, refusees };
}

/** Motif montré quand aucune donnée n'ouvre de relief : un lien fermé s'explique avant une donnée jamais reliée. */
export function motifSansSurface({ refusees }: SurfacesSource): string {
  return (refusees.find((r) => r.motif !== motifsModeTroisD.surfaceNonQualifiee) ?? refusees[0])?.motif ?? motifsModeTroisD.aucuneRetenueConsultable;
}
