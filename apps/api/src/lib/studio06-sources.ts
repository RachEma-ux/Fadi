/**
 * ECO-L02 (Studio 06) : sources d'une étude économique, lues dans le registre GeoData.
 *
 * Une source de l'étude est une version publiée du registre, nommée par son identifiant et son empreinte
 * (`{ id, revision }` du contrat `studio06.etude-economique/1`). Les droits d'usage ne sont jamais copiés dans
 * l'étude : ils sont relus ici, à l'enregistrement (stockage) et à l'ouverture (consultation). Les données
 * proposées sont celles que l'utilisateur a retenues dans l'onglet Source de GeoData ; seules les couches
 * versionnées peuvent servir (une source documentaire n'a pas de version publiée).
 */
import { lireDroits, verifierUsage, type DroitsVersion, type Usage } from "@parcours/geodata-model";
import type { SourceEconomique } from "@parcours/domain-model";
import { USAGES_TRANSMISSION } from "./decision-transmission.js";
import { requete, VERSION_CONSULTABLE, type Executeur } from "./geodata/acces.js";
import { lireRetenues, type EtatRetenue, type MotifRetenue } from "./geodata/source-retenues.js";
import { attributionAvecMentions } from "./geodata/mentions-licence.js";

/** Motif, en code, pour lequel une source n'est pas disponible ; l'interface en donne le libellé. */
export type MotifSourceEtude = "introuvable" | "version_retiree" | "empreinte_differente" | "consultation_refusee" | "usage_refuse";

export interface SourceEtudeLue {
  readonly id: string;
  readonly revision: string;
  readonly titre: string | null;
  readonly fournisseur: string | null;
  readonly version: string | null;
  readonly periode: string | null;
  readonly licence: string | null;
  readonly attribution: string | null;
  readonly droits: DroitsVersion | null;
  readonly disponible: boolean;
  readonly motif: MotifSourceEtude | null;
  /** Usage refusé ou non qualifié qui rend la source indisponible pour le geste demandé. */
  readonly usage: Usage | null;
}

const texte = (x: unknown) => (typeof x === "string" && x.trim() ? x : null);

/**
 * État de chaque source pour l'usage demandé, dans l'ordre reçu. Une version hors de la portée de l'espace
 * personnel n'est pas décrite (aucune fuite d'un autre espace) : elle est « introuvable ».
 */
export async function lireSourcesEtude(
  ex: Executeur,
  utilisateur: string,
  sources: readonly SourceEconomique[],
  usage: Usage,
): Promise<SourceEtudeLue[]> {
  if (sources.length === 0) return [];
  // Verrou de partage en écriture seulement : le Portfolio relit les droits en transaction READ ONLY, où FOR SHARE est
  // interdit ; pour la même raison, l'espace personnel est lu, jamais créé ici.
  const [mode] = await requete<{ lecture: string }>("SELECT current_setting('transaction_read_only') AS lecture", [], ex);
  const lignes = await requete<Record<string, unknown>>(`
    SELECT v.id, v.empreinte, v.libelle, v.periode, v.licence, v.attribution, v.droits, v.etat,
           s.producteur, c.titre,
           (v.espace_id IS NULL OR v.espace_id IS NOT DISTINCT FROM e.id) AS dans_portee,
           ${VERSION_CONSULTABLE("v", "e.id")} AS consultable
      FROM geodata_versions v
      JOIN geodata_sources s ON s.id = v.source_id
      LEFT JOIN geodata_espaces e ON e.proprietaire_id = $1 AND e.type = 'personnel'
      LEFT JOIN LATERAL (SELECT titre FROM geodata_couches WHERE version_id = v.id ORDER BY id LIMIT 1) c ON true
     WHERE v.id = ANY($2::text[])
     ORDER BY v.id${mode?.lecture === "on" ? "" : "\n     FOR SHARE OF v"}`, [utilisateur, sources.map((s) => s.id)], ex);
  const parId = new Map(lignes.map((l) => [String(l["id"]), l]));
  return sources.map((source): SourceEtudeLue => {
    const vide = {
      id: source.id, revision: source.revision, titre: source.titre ?? null, fournisseur: null, version: null, periode: null,
      licence: null, attribution: null, droits: null,
    };
    const l = parId.get(source.id);
    if (!l || !l["dans_portee"]) return { ...vide, disponible: false, motif: "introuvable", usage: null };
    const droits = lireDroits(l["droits"]);
    const lue = {
      ...vide, titre: texte(l["titre"]) ?? source.titre ?? null, fournisseur: texte(l["producteur"]), version: texte(l["libelle"]),
      periode: texte(l["periode"]), licence: texte(l["licence"]), attribution: attributionAvecMentions(texte(l["attribution"])), droits,
    };
    if (String(l["empreinte"]) !== source.revision) return { ...lue, disponible: false, motif: "empreinte_differente", usage: null };
    if (l["etat"] !== "publiee") return { ...lue, disponible: false, motif: "version_retiree", usage: null };
    if (!l["consultable"]) return { ...lue, disponible: false, motif: "consultation_refusee", usage: "consultation" };
    if (!verifierUsage(droits, usage).ok) return { ...lue, disponible: false, motif: "usage_refuse", usage };
    return { ...lue, disponible: true, motif: null, usage: null };
  });
}

/** Sources qui interdisent la transmission, avec leur motif ; vide si toutes la permettent. */
export async function sourcesNonTransmissibles(ex: Executeur, demandeur: string, sources: readonly SourceEconomique[]): Promise<SourceEtudeLue[]> {
  for (const usage of USAGES_TRANSMISSION) {
    const refusees = (await lireSourcesEtude(ex, demandeur, sources, usage)).filter((s) => !s.disponible);
    if (refusees.length) return refusees;
  }
  return [];
}

export interface DonneeRetenue {
  readonly cle: string;
  readonly titre: string | null;
  readonly fournisseur: string | null;
  readonly version: string | null;
  readonly periode: string | null;
  readonly licence: string | null;
  readonly attribution: string | null;
  readonly droits: DroitsVersion | null;
  readonly etat: EtatRetenue;
  readonly motif: MotifRetenue | null;
  /** Référence à reprendre dans l'étude ; absente quand la donnée ne peut pas servir de source. */
  readonly source: { readonly id: string; readonly revision: string } | null;
}

/** Données retenues dans GeoData, avec la référence versionnée qu'une étude peut reprendre. */
export async function donneesRetenues(utilisateur: string, ex?: Executeur): Promise<DonneeRetenue[]> {
  const { retenues } = await lireRetenues(utilisateur, ex);
  const versions = retenues.flatMap((r) =>
    r.reference.type === "couche" && (r.etat === "consultable" || r.etat === "obsolete") ? [r.reference.versionId] : []);
  const lues = new Map((versions.length ? await requete<{ id: string; empreinte: string; licence: unknown; attribution: unknown }>(
    "SELECT id, empreinte, licence, attribution FROM geodata_versions WHERE id = ANY($1::text[])", [versions], ex) : [])
    .map((v) => [v.id, v]));
  return retenues.map((r) => {
    const versionId = r.reference.type === "couche" ? r.reference.versionId : null;
    const lue = versionId === null ? undefined : lues.get(versionId);
    return {
      cle: r.cle, titre: r.titre, fournisseur: r.fournisseur, version: r.version, periode: r.periode,
      licence: lue ? texte(lue.licence) : null, attribution: lue ? attributionAvecMentions(texte(lue.attribution)) : null, droits: r.droits,
      etat: r.etat, motif: r.motif,
      source: versionId !== null && lue !== undefined ? { id: versionId, revision: lue.empreinte } : null,
    };
  });
}
