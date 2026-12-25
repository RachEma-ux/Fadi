/**
 * SRC-173 (SRC-4e, SD-2 a) : lien attesté entre une version de couche et une version de relief.
 *
 * Un lien s'écrit et se retire seulement par le geste motivé d'un responsable de publication ; rien n'est déduit d'un titre,
 * d'un code ni d'une emprise. À chaque lecture, l'état courant des deux versions décide s'il est ouvert : une version
 * retirée ou remplacée, un droit perdu ou un fichier différent le ferme, avec son motif, sans qu'aucun geste soit requis.
 */
import type { PoolClient } from "pg";
import { lireDroits, motifLienFerme, type LienRelief } from "@parcours/geodata-model";
import { journal, requete, VERSION_CONSULTABLE, type Executeur } from "./acces.js";
import { empreinteAltitude, ServiceRefuse, sourcePubliee } from "./terrain/services.js";

const sqlLiens = () => `
  SELECT DISTINCT ON (l.version_id) l.version_id, l.terrain_version_id, l.empreinte, l.retire_le IS NOT NULL AS lien_retire, l.motif_retrait,
         v.etat = 'publiee' AS couche_publiee, ${VERSION_CONSULTABLE("v", "$2")} AS couche_consultable, v.motif_retrait AS couche_motif,
         t.etat AS relief_etat, t.produit, t.declaration->>'titre' AS titre, t.declaration->'droits' AS relief_droits,
         t.declaration->'acquisition'->>'methode' = 'distant' AS distant,
         (SELECT CASE WHEN count(*) = 1 THEN min(f.empreinte) END FROM geodata_terrain_fichiers f
           WHERE f.terrain_version_id = t.id AND f.role = 'derive' AND f.nature = 'altitude') AS empreinte_courante,
         (SELECT e.motif FROM geodata_terrain_evenements e WHERE e.terrain_version_id = t.id AND e.vers = 'retire' ORDER BY e.id DESC LIMIT 1) AS relief_motif,
         ST_XMin(c.geom) AS ouest, ST_YMin(c.geom) AS sud, ST_XMax(c.geom) AS est, ST_YMax(c.geom) AS nord
    FROM geodata_versions_reliefs l
    JOIN geodata_versions v ON v.id = l.version_id
    JOIN geodata_terrain_versions t ON t.id = l.terrain_version_id
    LEFT JOIN geodata_terrain_couvertures c ON c.terrain_version_id = t.id
   WHERE l.version_id = ANY($1)
   ORDER BY l.version_id, l.id DESC`;

/** Dernier lien de chaque version, évalué maintenant. Une version sans lien est absente du résultat. */
export async function liensReliefs(versions: readonly string[], espaceId: string | null, ex?: Executeur): Promise<Map<string, LienRelief>> {
  if (!versions.length) return new Map();
  return new Map((await requete(sqlLiens(), [[...new Set(versions)], espaceId], ex)).map((l) => {
    const motif = motifLienFerme({
      retire: l["lien_retire"] === true, empreinteLiee: String(l["empreinte"]),
      couche: { publiee: l["couche_publiee"] === true, consultable: l["couche_consultable"] === true },
      relief: {
        etat: String(l["relief_etat"]), droits: lireDroits(l["relief_droits"]), distant: l["distant"] === true,
        empreinteCourante: typeof l["empreinte_courante"] === "string" && l["ouest"] !== null ? l["empreinte_courante"] : null,
      },
    });
    const titre = String(l["titre"]), nommable = lireDroits(l["relief_droits"]).consultation === "autorise";
    const motifs: Partial<Record<string, unknown>> = { "lien-retire": l["motif_retrait"], "couche-retiree": l["couche_motif"], "relief-retire": l["relief_motif"] };
    const lien: LienRelief = motif
      ? { etat: "ferme", motif, motifRetrait: typeof motifs[motif] === "string" ? (motifs[motif] as string) : null, titre: nommable ? titre : null }
      : { etat: "ouvert", versionId: String(l["terrain_version_id"]), empreinte: String(l["empreinte"]), produit: l["produit"] === "MNS" ? "MNS" : "MNT", titre,
        emprise: [Number(l["ouest"]), Number(l["sud"]), Number(l["est"]), Number(l["nord"])] };
    return [String(l["version_id"]), lien];
  }));
}

/** Verrou de la version commune publiée : deux gestes simultanés sur la même version se suivent. */
async function verrouiller(c: PoolClient, versionId: string): Promise<void> {
  const [v] = await requete("SELECT etat FROM geodata_versions WHERE id = $1 AND espace_id IS NULL FOR UPDATE", [versionId], c);
  if (!v) throw new ServiceRefuse(404, "not_found", "Ressource introuvable.");
  if (v["etat"] !== "publiee") throw new ServiceRefuse(409, "version_non_publiee", "Seule une version publiée se relie à un relief.");
}

const retirer = (c: PoolClient, versionId: string, acteur: string, motif: string) => requete(
  "UPDATE geodata_versions_reliefs SET retire_le = now(), retire_par = $2, motif_retrait = $3 WHERE version_id = $1 AND retire_le IS NULL RETURNING terrain_version_id",
  [versionId, acteur, motif], c);

/** Relie une version à un relief publié, local et autorisé au calcul. Un lien en vigueur est retiré, avec le même motif. */
export async function relierRelief(c: PoolClient, versionId: string, terrainVersionId: string, acteur: string, motif: string): Promise<{ remplace: string | null }> {
  await verrouiller(c, versionId);
  const s = await sourcePubliee(c, terrainVersionId);
  if (s.droits.calcul !== "autorise") throw new ServiceRefuse(409, "relief_sans_droit", "Le calcul n’est pas autorisé pour ce relief.");
  const empreinte = await empreinteAltitude(c, s);
  if (!empreinte) throw new ServiceRefuse(409, "relief_sans_fichier", "Ce relief n’a pas de fichier d’altitude local et attesté.");
  const [ancien] = await retirer(c, versionId, acteur, motif);
  await requete("INSERT INTO geodata_versions_reliefs (version_id, terrain_version_id, empreinte, motif, relie_par) VALUES ($1, $2, $3, $4, $5)",
    [versionId, terrainVersionId, empreinte, motif, acteur], c);
  const remplace = ancien ? String(ancien["terrain_version_id"]) : null;
  await journal(acteur, "version.relief_relie", versionId, "succes", { relief: terrainVersionId, remplace, motif }, c);
  return { remplace };
}

export async function delierRelief(c: PoolClient, versionId: string, acteur: string, motif: string): Promise<void> {
  const [v] = await requete("SELECT id FROM geodata_versions WHERE id = $1 AND espace_id IS NULL FOR UPDATE", [versionId], c);
  const [ancien] = v ? await retirer(c, versionId, acteur, motif) : [];
  if (!ancien) throw new ServiceRefuse(404, "not_found", "Ressource introuvable.");
  await journal(acteur, "version.relief_delie", versionId, "succes", { relief: ancien["terrain_version_id"], motif }, c);
}
