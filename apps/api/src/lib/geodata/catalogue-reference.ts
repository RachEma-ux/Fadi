import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { tableCatalogueUrls } from "../../runtime-paths.js";
import { etatsCatalogue, type FamilleCatalogue } from "@parcours/geodata-model";
import type { Executeur } from "./acces.js";

// Référence L09.0 contrôlée par scripts/validation/gde-l09-0-sources.test.mjs.
// Acquisition indépendante de l'inventaire des fichiers de référence courants.
const empreinte = "f0c2494fbf0b59579eb9af488e43e382fb97ef58f62eab34119937de9714ff8a";
const cheminDe = (e: string) => "acquisitions/gde/" + e + ".tsv";
/** Éditions reconnues, de la plus récente à la plus ancienne. Une base qui n'a pas encore reçu la dernière garde la précédente. */
const EDITIONS: readonly string[] = [empreinte, "c56cce245836dea5cb8246e8ff2c68492d71c006663906bb0b91bcab9bdc3b78", "afd92abf189c38eb7b3a3757dc4e481a13d4dc187954d0a78237fe9f441e84c3"];
export class ArchiveCatalogueInvalide extends Error {}
class TableCatalogueAbsente extends Error {}

export function decoderCatalogue(contenu: Buffer) {
  const empreinte = createHash("sha256").update(contenu).digest("hex");
  if (!EDITIONS.includes(empreinte)) throw new ArchiveCatalogueInvalide();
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
    WHERE chemin = ANY($1::text[]) AND chemin = 'acquisitions/gde/' || empreinte || '.tsv'
      AND role='reference' AND retire_le IS NULL AND taille=octet_length(contenu)
    ORDER BY array_position($1::text[], chemin) LIMIT 1`, [EDITIONS.map(cheminDe)]);
  if (!Buffer.isBuffer(archive?.contenu)) throw new ArchiveCatalogueInvalide();
  return decoderCatalogue(archive.contenu);
}

export async function archiverCatalogue(db: Executeur, contenu: Buffer) {
  if (decoderCatalogue(contenu).empreinte !== empreinte) throw new ArchiveCatalogueInvalide();
  await db.query(`INSERT INTO geodata_fichiers (chemin,role,type_media,taille,empreinte,contenu)
    VALUES ($1,'reference','text/tab-separated-values',$2,$3,$4) ON CONFLICT (chemin) DO NOTHING`,
    [cheminDe(empreinte), contenu.length, empreinte, contenu]);
  return lireArchiveCatalogue(db);
}

/** Édition livrée avec l'application, chargée par la migration : sans elle, l'écran du catalogue reste fermé. Idempotent. */
export async function chargerCatalogueLivre(db: Executeur) {
  const table = tableCatalogueUrls().find(u => existsSync(u));
  if (!table) throw new TableCatalogueAbsente();
  return archiverCatalogue(db, readFileSync(table));
}

/** Ligne du journal de migration. Une table absente de la livraison, ou une édition retirée ou altérée en base, ferme l'écran sans arrêter la mise en service. */
export async function bilanCatalogueLivre(db: Executeur): Promise<string> {
  try {
    const { empreinte: e, familles } = await chargerCatalogueLivre(db);
    return `Catalogue thématique GeoData : ${familles.length} familles, édition ${e.slice(0, 12)}.`;
  } catch (e) {
    if (e instanceof ArchiveCatalogueInvalide) return "Catalogue thématique GeoData : édition retirée ou altérée en base, écran fermé.";
    if (e instanceof TableCatalogueAbsente) return "Catalogue thématique GeoData : table absente de la livraison, écran fermé.";
    throw e;
  }
}
