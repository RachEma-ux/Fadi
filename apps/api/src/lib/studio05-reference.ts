/**
 * Référence de site GeoData des études studio05 : couples (version, empreinte) qu'elle lit et contrôle des sources au
 * registre. Partagé par les routes studio05 (`routes/analyse-sites-etudes.ts`) et par la reprise de la référence dans
 * une étude Studio du projet (`lib/studio-etude-site.ts`) : le même contrôle s'applique aux deux.
 */
import { RevisionEtudeSchema, type ConfigurationStudio05, type RevisionEtude } from "@parcours/domain-model";
import { FORMAT_REFERENCE_SITE_ETUDE, lireDroits, lireReferenceSiteCompatible, verifierUsage, type Usage } from "@parcours/geodata-model";
import { requete, SOURCE_PRIX_SERVIE, type Executeur } from "./geodata/acces.js";
import { sourcesProvisoiresAdmises } from "./geodata/provisoires.js";

/**
 * Couples (version, empreinte) lus par la référence de site reprise dans la configuration :
 * lectures du registre et, en /2, sources des périmètres. `null` si la structure est invalide.
 */
export function couplesReferenceSite(configuration: ConfigurationStudio05): RevisionEtude[] | null {
  const brut = (configuration as ConfigurationStudio05 & { referenceSite?: unknown }).referenceSite;
  return brut === undefined ? [] : couplesDeReference(brut);
}

/** Les mêmes couples, pour une référence de site brute ; `null` si elle est illisible. */
export function couplesDeReference(brut: unknown): RevisionEtude[] | null {
  try {
    const reference = lireReferenceSiteCompatible(brut);
    const lecture = reference.format === "geodata.reference-site/1" ? reference : reference.lecture;
    const couples = lecture.lectures.map(lue => ({ id: lue.versionId, revision: lue.empreinteVersion }));
    if (reference.format === FORMAT_REFERENCE_SITE_ETUDE) {
      couples.push(...reference.perimetres.map(perimetre => RevisionEtudeSchema.parse(perimetre.source)));
    }
    return couples;
  } catch {
    return null;
  }
}

/**
 * Les identifiants sont ceux des versions du registre GeoData et leur révision est
 * l'empreinte reçue. La lecture reprend l'autorité du registre sans écrire de source.
 */
export async function verifierSources(
  ex: Executeur,
  utilisateur: string,
  references: readonly RevisionEtude[],
  usage: Usage,
): Promise<boolean> {
  if (references.length === 0) return true;
  // Verrou de partage seulement en écriture : le Portfolio relit les droits K5 en transaction READ ONLY (ASP-L14d),
  // où FOR SHARE est interdit.
  const [mode] = await requete<{ lecture: string }>("SELECT current_setting('transaction_read_only') AS lecture", [], ex);
  const verrou = mode?.lecture === "on" ? "" : "\n     FOR SHARE OF v";
  const versions = await requete<{ id: string; empreinte: string; droits: unknown }>(`
    SELECT v.id, v.empreinte, v.droits
      FROM geodata_versions v
     WHERE v.id = ANY($1::text[]) AND v.etat = 'publiee'
       AND (
         (v.espace_id IS NULL AND v.droits->>'consultation' = 'autorise'
           AND ($3::boolean OR v.qualification = 'qualifiee'))
         OR EXISTS (
           SELECT 1 FROM geodata_espaces e
            WHERE e.id = v.espace_id AND e.type = 'personnel' AND e.proprietaire_id = $2
         )
       )
       AND NOT EXISTS (
         SELECT 1 FROM geodata_sources s
           JOIN geodata_prix_sources p ON p.fiche_geodata = s.cle
          WHERE s.id = v.source_id AND s.espace_id IS NULL
            AND NOT ${SOURCE_PRIX_SERVIE("p")}
       )
     ORDER BY v.id${verrou}`, [references.map(ref => ref.id), utilisateur, sourcesProvisoiresAdmises()], ex);
  const parId = new Map(versions.map(version => [version.id, version]));
  return references.every(ref => {
    const version = parId.get(ref.id);
    return version !== undefined && version.empreinte === ref.revision
      && verifierUsage(lireDroits(version.droits), usage).ok;
  });
}

/** Étude studio05 dont la référence de site peut être reprise : tête de l'étude, référence brute (non validée). */
export interface EtudeStudio05Reprenable {
  id: string;
  nom: string | null;
  revision: number;
  referenceSite: unknown;
}

const ETUDES_REPRENABLES = `
  SELECT e.id::text AS id, e.revision, v.configuration->'cadre'->>'nom' AS nom, v.configuration->'referenceSite' AS "referenceSite"
    FROM studio05_etudes e
    JOIN studio05_etudes_versions v ON v.etude_id = e.id AND v.revision = e.revision
   WHERE e.utilisateur_id = $1 AND e.projet_id = $2 AND NOT e.archivee AND v.configuration ? 'referenceSite'`;

/** Études studio05 de l'utilisateur, non archivées, rattachées au projet et dont la tête porte une référence de site. */
export async function etudesStudio05Reprenables(ex: Executeur, utilisateur: string, projectId: string): Promise<EtudeStudio05Reprenable[]> {
  return requete<EtudeStudio05Reprenable>(`${ETUDES_REPRENABLES} ORDER BY e.id DESC`, [utilisateur, projectId], ex);
}

/** La même, pour une étude donnée ; sa tête est verrouillée en partage jusqu'à la fin de la transaction. */
export async function etudeStudio05Reprenable(ex: Executeur, utilisateur: string, projectId: string, etudeId: string): Promise<EtudeStudio05Reprenable | null> {
  if (!/^[1-9]\d{0,17}$/.test(etudeId)) return null;
  const [etude] = await requete<EtudeStudio05Reprenable>(`${ETUDES_REPRENABLES} AND e.id = $3 FOR SHARE OF e`, [utilisateur, projectId, etudeId], ex);
  return etude ?? null;
}
