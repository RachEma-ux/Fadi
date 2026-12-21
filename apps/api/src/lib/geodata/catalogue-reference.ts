import { createHash } from "node:crypto";
import { etatsCatalogue, type FamilleCatalogue } from "@parcours/geodata-model";
import type { Executeur } from "./acces.js";

// Référence L09.0 contrôlée par scripts/validation/gde-l09-0-sources.test.mjs.
// Acquisition indépendante de l'inventaire des fichiers de référence courants.
const empreinte = "afd92abf189c38eb7b3a3757dc4e481a13d4dc187954d0a78237fe9f441e84c3";
const chemin = "acquisitions/gde/" + empreinte + ".tsv";
export class ArchiveCatalogueInvalide extends Error {}

export function decoderCatalogue(contenu: Buffer) {
  if (createHash("sha256").update(contenu).digest("hex") !== empreinte) throw new ArchiveCatalogueInvalide();
  const [entete, ...lignes] = contenu.toString("utf8").trimEnd().split("\n");
  if (entete !== "domaine\tfamille\tdot\tetat\tproducteur\tpreuve_fichier\tpreuve_test\traccord\tcondition_activation" ||
      lignes.length !== 36) throw new ArchiveCatalogueInvalide();
  const noms = new Set<string>();
  const familles: FamilleCatalogue[] = lignes.map(ligne => {
    const champs = ligne.split("\t");
    const [domaine, famille, , code, , , , , condition] = champs;
    const etat = etatsCatalogue.find(e => e === code);
    if (champs.length !== 9 || !domaine || !famille || !etat || !condition || noms.has(famille)) throw new ArchiveCatalogueInvalide();
    noms.add(famille);
    return { domaine, famille, etat, condition };
  });
  return { empreinte, familles };
}

export async function lireArchiveCatalogue(db: Executeur) {
  const { rows: [archive] } = await db.query(`SELECT contenu FROM geodata_fichiers
    WHERE chemin=$1 AND empreinte=$2 AND role='reference' AND retire_le IS NULL AND taille=octet_length(contenu)`,
    [chemin, empreinte]);
  if (!Buffer.isBuffer(archive?.contenu)) throw new ArchiveCatalogueInvalide();
  return decoderCatalogue(archive.contenu);
}

export async function archiverCatalogue(db: Executeur, contenu: Buffer) {
  decoderCatalogue(contenu);
  await db.query(`INSERT INTO geodata_fichiers (chemin,role,type_media,taille,empreinte,contenu)
    VALUES ($1,'reference','text/tab-separated-values',$2,$3,$4) ON CONFLICT (chemin) DO NOTHING`,
    [chemin, contenu.length, empreinte, contenu]);
  return lireArchiveCatalogue(db);
}
