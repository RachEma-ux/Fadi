/**
 * Grilles raster déjà lues, communes aux tuiles, à la valeur en un point et au contexte d'un lieu. Une grille publiée est
 * figée en base : la relire et la décompresser à chaque demande n'apporte rien. La mémoire est bornée (au plus
 * `GRILLES_GARDEES` grilles, la moins récemment demandée part la première) et la décompression se fait hors du fil
 * principal. Aucun droit n'est décidé ici : l'appelant contrôle la couche à CHAQUE demande, avant de lire sa grille.
 */
import { promisify } from "node:util";
import { inflate } from "node:zlib";
import type { DescriptionRaster } from "@parcours/geodata-model";
import type { Executeur } from "./acces.js";
import { valeursDecompressees, type GrilleRaster } from "./raster.js";

export const GRILLES_GARDEES = 12;
export interface GrilleLue { readonly grille: GrilleRaster; readonly description: DescriptionRaster }

const decompresserHorsFil = promisify(inflate);
const lues = new Map<string, Promise<GrilleLue | null>>();

async function lire(ex: Executeur, coucheId: string): Promise<GrilleLue | null> {
  const [r] = (await ex.query<{ largeur: number; hauteur: number; ouest: number; sud: number; est: number; nord: number; nodata: number | null; valeurs: Buffer; description: DescriptionRaster }>(
    "SELECT largeur, hauteur, ouest, sud, est, nord, nodata, valeurs, description FROM geodata_rasters WHERE couche_id = $1", [coucheId])).rows;
  if (!r) return null;
  const valeurs = valeursDecompressees(await decompresserHorsFil(r.valeurs), r.largeur * r.hauteur);
  return { grille: { largeur: r.largeur, hauteur: r.hauteur, emprise: [r.ouest, r.sud, r.est, r.nord], nodata: r.nodata, valeurs }, description: r.description };
}

/** Grille d'une couche, ou `null` si elle n'en a pas. Des demandes simultanées partagent une seule lecture. */
export function grilleLue(ex: Executeur, coucheId: string): Promise<GrilleLue | null> {
  const deja = lues.get(coucheId);
  if (deja) {
    lues.delete(coucheId);
    lues.set(coucheId, deja);
    return deja;
  }
  const lecture = lire(ex, coucheId);
  lues.set(coucheId, lecture);
  if (lues.size > GRILLES_GARDEES) lues.delete(lues.keys().next().value!);
  // Un échec ou une grille absente n'est jamais gardé : la demande suivante relit la base.
  const oublier = () => { if (lues.get(coucheId) === lecture) lues.delete(coucheId); };
  lecture.then((g) => { if (!g) oublier(); }, oublier);
  return lecture;
}
