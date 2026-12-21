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

const manifesteOsm = z.object({
  format: z.literal("geodata-osm-contexte/2"),
  sourceRegistre: z.literal("GL-OSM"),
  archives: inventaireArchive,
  sommesFournisseur: pieceArchive,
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
  return sha;
}

function motifInventaireManifeste(
  contenu: Buffer | null | undefined,
  ancrage: z.infer<typeof pieceArchive>,
  declaration: z.infer<typeof inventaireArchive>,
): string | null {
  if (!contenu) return "Manifeste normalisé illisible.";
  let document: unknown;
  try {
    document = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(contenu));
  } catch {
    return "Manifeste normalisé illisible.";
  }
  const resultat = manifesteOsm.safeParse(document);
  if (!resultat.success) return "Inventaire du manifeste normalisé invalide.";

  const { archives, sommesFournisseur } = resultat.data;
  if (Object.hasOwn(archives, "manifesteNormalise") || Object.hasOwn(archives, "inventaireFournisseur")) {
    return "Inventaire du manifeste normalisé invalide.";
  }
  const attendues = { ...archives, inventaireFournisseur: sommesFournisseur, manifesteNormalise: ancrage };
  if (!inventaireArchive.safeParse(attendues).success) return "Inventaire du manifeste normalisé invalide.";

  for (const [role, attendue] of Object.entries(attendues)) {
    const declaree = Object.hasOwn(declaration, role) ? declaration[role] : undefined;
    if (!declaree) return `Inventaire des pièces source incomplet : rôle absent du dossier (${role}).`;
    if (declaree.fichier !== attendue.fichier || declaree.empreinte !== attendue.empreinte) {
      return `Pièce source différente de celle du manifeste (${role}).`;
    }
  }
  if (Object.keys(declaration).length !== Object.keys(attendues).length) {
    return "Inventaire des pièces source différent de celui du manifeste : rôle supplémentaire.";
  }
  return null;
}

/** Relire les preuves de la version préparée et verrouiller les pièces jusqu'à la publication. */
export async function motifArchivesPublication(ex: Executeur, controles: unknown): Promise<string | null> {
  if (!controles || typeof controles !== "object") return null;
  const { archives: declaration, manifesteSha256 } = controles as { archives?: unknown; manifesteSha256?: unknown };
  if (!Object.hasOwn(controles, "archives") && manifesteSha256 === undefined) return null;
  const r = inventaireArchive.safeParse(declaration);
  if (manifesteSha256 !== undefined && (!r.success || r.data["manifesteNormalise"]?.empreinte !== manifesteSha256)) {
    return "Pièce manifeste normalisé absente ou différente de l’empreinte attestée.";
  }
  if (!r.success) return "Inventaire des pièces source invalide.";

  const pieces = Object.values(r.data);
  const manifeste = r.data["manifesteNormalise"];
  const { rows } = await ex.query<{ chemin: string; empreinte: string; calculee: string; manifeste: Buffer | null }>(
    `SELECT chemin, empreinte, encode(sha256(contenu), 'hex') AS calculee,
            CASE WHEN chemin = $2 THEN contenu END AS manifeste
     FROM geodata_fichiers WHERE chemin = ANY($1::text[]) AND retire_le IS NULL
     ORDER BY chemin FOR SHARE`,
    [pieces.map(piece => piece.fichier), manifeste?.fichier ?? null],
  );
  const archives = new Map(rows.map(archive => [archive.chemin, archive]));
  for (const piece of pieces) {
    const archive = archives.get(piece.fichier);
    if (!archive) return `Pièce source absente ou retirée de l’archive (${piece.fichier}).`;
    if (archive.empreinte !== piece.empreinte || archive.calculee !== piece.empreinte) {
      return `Empreinte de la pièce source différente de l’inventaire (${piece.fichier}).`;
    }
  }
  if (!manifeste) return null;
  // La préparation a lié son empreinte au GeoJSON ; comparer l'inventaire à ces octets archivés.
  return motifInventaireManifeste(archives.get(manifeste.fichier)?.manifeste, manifeste, r.data);
}
