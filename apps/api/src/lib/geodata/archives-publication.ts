import { z } from "zod";
import type { Executeur } from "./archive-fichiers.js";

const pieceArchive = z.strictObject({
  fichier: z.string().regex(/^(?:provisoires\/)?donnees\/[A-Za-z0-9._/-]+$/).max(200)
    .refine(chemin => !chemin.includes("..") && chemin.split("/").every(segment => segment && segment !== ".")),
  empreinte: z.string().regex(/^[0-9a-f]{64}$/),
});

const inventaireArchive = z.record(z.string(), pieceArchive).refine(inventaire => {
  const chemins = Object.values(inventaire).map(piece => piece.fichier);
  return chemins.length > 0 && new Set(chemins).size === chemins.length;
});

export function lireArchivesDeclarees(declaration: unknown) {
  const r = inventaireArchive.safeParse(declaration);
  if (!r.success) throw new Error("Inventaire des pièces source invalide.");
  return r.data;
}

/** Le GeoJSON empreinté désigne le manifeste auquel la fiche associe ses originaux. */
export function verifierAncrageManifeste(geojson: unknown, archives: z.infer<typeof inventaireArchive> | undefined) {
  const provenance = (geojson as { provenanceGeoData?: { manifesteSha256?: unknown } } | null)?.provenanceGeoData;
  const sha = provenance?.manifesteSha256;
  const attendue = archives?.["manifesteNormalise"]?.empreinte;
  if (sha === undefined && attendue === undefined) return;
  if (typeof sha !== "string" || sha !== attendue) {
    throw new Error("L’empreinte du manifeste du GeoJSON diffère de l’inventaire déclaré.");
  }
}

/** Relire les preuves de la version préparée et verrouiller les pièces jusqu'à la publication. */
export async function motifArchivesPublication(ex: Executeur, controles: unknown): Promise<string | null> {
  if (!controles || typeof controles !== "object" || !Object.hasOwn(controles, "archives")) return null;
  const r = inventaireArchive.safeParse((controles as { archives: unknown }).archives);
  if (!r.success) return "Inventaire des pièces source invalide.";

  const pieces = Object.values(r.data);
  const { rows } = await ex.query<{ chemin: string; empreinte: string; calculee: string }>(
    `SELECT chemin, empreinte, encode(sha256(contenu), 'hex') AS calculee
     FROM geodata_fichiers WHERE chemin = ANY($1::text[]) AND retire_le IS NULL
     ORDER BY chemin FOR SHARE`,
    [pieces.map(piece => piece.fichier)],
  );
  const archives = new Map(rows.map(archive => [archive.chemin, archive]));
  for (const piece of pieces) {
    const archive = archives.get(piece.fichier);
    if (!archive) return `Pièce source absente ou retirée de l’archive (${piece.fichier}).`;
    if (archive.empreinte !== piece.empreinte || archive.calculee !== piece.empreinte) {
      return `Empreinte de la pièce source différente de l’inventaire (${piece.fichier}).`;
    }
  }
  return null;
}
