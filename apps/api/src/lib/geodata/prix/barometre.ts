/** G24. Lecture interne d'un baromètre publié. Les effectifs portent sur des annonces.
 * Aucun accès aux annonces individuelles, aucune déduction de valeur fiscale. */
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { lireDroits, type CorrespondancesFeenway, type Usage } from "@parcours/geodata-model";
import type { Executeur } from "../archive-fichiers.js";
import { lireCorrespondancesFeenway } from "../correspondances.js";
import { empreinteAttendue } from "../empreinte-fiche.js";
import { lirePrixPublies, rattacherAgregats, type LignePrixPublie, type ObjetVille } from "./agregats.js";
import { qualifierPrix, refusPrix, type PreuvePrix } from "./qualification.js";

interface Edition extends PreuvePrix {
  version: string;
  empreinte: string;
  droits: unknown;
  annexe: Buffer;
  objets: ObjetVille[];
  lignes: LignePrixPublie[];
}

const cleBarometre = "feenway-barometre";
const bloquer = (motif: string) => ({ etat: "bloque" as const, motif, valeur: null });

/** Les droits de la version ET du registre sont nécessaires à chaque usage.
 * Le CSV archivé fait foi pour les chiffres et leur précision d'affichage. */
export function verifierBarometre(e: Edition, usage: Usage, correspondances: CorrespondancesFeenway | null) {
  if (e.cle !== cleBarometre || e.statut !== "active") return bloquer("source");
  const q = qualifierPrix(e, "agregat-publie");
  if (!q.ok) return bloquer(q.motif);
  const usages: Usage[] = ["consultation", "stockage", "calcul", usage];
  const droits = lireDroits(e.droits);
  if (refusPrix(q, usages) || usages.some(u => droits[u] !== "autorise")) return bloquer("droits");
  try {
    const fiche = JSON.parse(e.fiche!.toString("utf8"));
    const v = fiche.version;
    const sha = createHash("sha256").update(e.annexe).digest("hex");
    if (!v.tableau || v.annexes?.prixPublies?.empreinte !== sha || empreinteAttendue(fiche) !== e.empreinte)
      return bloquer("edition");
    // Correspondances FeenWay lues en base (CPT-329) : absentes, rien n'est deviné.
    if (!correspondances) return bloquer("correspondances");
    const lecture = lirePrixPublies(e.annexe.toString("utf8"), v.libelle, correspondances);
    if (lecture.erreurs.length || !lecture.agregats.length) return bloquer("annexe");
    const lignes = rattacherAgregats(lecture.agregats, e.objets);
    if (!isDeepStrictEqual(lignes, e.lignes)) return bloquer("ecart-archive");
    return {
      etat: "qualifie" as const, nature: "prix affichés" as const, produit: "agregat-publie" as const,
      source: e.cle, version: e.version, empreinte: e.empreinte, empreinteAnnexe: sha,
      attribution: q.attribution, licence: q.licence, revueAvant: q.revueAvant, lignes,
    };
  } catch {
    return bloquer("archive-invalide");
  }
}

/** Un seul instantané pour la revue à Zurich, les archives, la version et les montants.
 * Les montants numeric transitent en texte pour préserver les centimes. */
export async function lireBarometre(ex: Executeur, version: string, usage: Usage) {
  const { rows } = await ex.query<Edition>(`
    SELECT p.cle, p.statut, p.produit, p.fiche_geodata, p.empreinte_registre, r.contenu AS registre,
      f.contenu AS fiche, a.contenu AS annexe, v.id AS version, v.empreinte, v.droits,
      to_char(statement_timestamp() AT TIME ZONE 'Europe/Zurich', 'YYYY-MM-DD') AS jour,
      (SELECT jsonb_agg(jsonb_build_object('code', o.code, 'villeSource', o.proprietes->>'ville_source'))
        FROM geodata_couches c JOIN geodata_objets o ON o.couche_id = c.id WHERE c.version_id = v.id) AS objets,
      (SELECT jsonb_agg(jsonb_build_object(
        'ordre', b.ordre, 'editeur', b.editeur, 'ville', b.ville, 'niveauGeo', b.niveau_geo,
        'libelleGeo', b.libelle_geo, 'codeRattache', b.code_rattache, 'etatRattachement', b.etat_rattachement,
        'typeBien', b.type_bien, 'typeBienOriginal', b.type_bien_original, 'transaction', b.transaction,
        'nombreAnnonces', b.nombre_annonces, 'prixMedian', b.prix_median::text,
        'prixMedianApproximatif', b.prix_median_approximatif, 'prixMedianTexte', b.prix_median_texte,
        'prixM2', b.prix_m2::text, 'prixM2Approximatif', b.prix_m2_approximatif, 'prixM2Texte', b.prix_m2_texte,
        'unite', b.unite, 'uniteM2', b.unite_m2, 'tendance90j', b.tendance_90j,
        'periodeDebut', b.periode_debut, 'periodeFin', b.periode_fin, 'periode', b.periode,
        'sourceUrl', b.source_url, 'licence', b.licence) ORDER BY b.ordre)
        FROM geodata_prix_agregats_publies b WHERE b.version_id = v.id) AS lignes
    FROM geodata_prix_sources p
    JOIN geodata_sources s ON s.cle = p.fiche_geodata AND s.espace_id IS NULL
    JOIN geodata_versions v ON v.source_id = s.id AND v.espace_id IS NULL
    JOIN geodata_fichiers r ON r.chemin = p.fichier_chemin AND r.role = 'prix'
      AND r.retire_le IS NULL AND r.empreinte = p.empreinte_registre
    JOIN geodata_fichiers f ON f.chemin = p.fiche_geodata || '.json' AND f.role = 'fiche'
      AND f.retire_le IS NULL AND f.empreinte = encode(sha256(f.contenu),'hex')
    JOIN geodata_fichiers a ON a.chemin = v.controles->'prixPublies'->>'fichier' AND a.role = 'donnees'
      AND a.retire_le IS NULL AND a.empreinte = v.controles->'prixPublies'->>'empreinte'
    WHERE p.cle = $1 AND v.id = $2 AND v.etat = 'publiee' AND v.qualification = 'qualifiee'
      AND NOT v.synthetique AND v.controles->>'ok' = 'true' AND p.couche = 'annonces'
      AND p.licence IS NOT NULL AND p.statut = 'active'
      AND (statement_timestamp() AT TIME ZONE 'Europe/Zurich')::date >= p.revue_le
      AND (statement_timestamp() AT TIME ZONE 'Europe/Zurich')::date < p.revue_avant`,
    [cleBarometre, version]);
  return rows.length === 1 ? verifierBarometre(rows[0]!, usage, await lireCorrespondancesFeenway(ex)) : bloquer("version-indisponible");
}

/** Les sources fiscales, les indices et les flux amont gardent leur statut propre.
 * La prochaine action du registre indique la pièce ou la décision encore attendue. */
export async function blocagesEconomiques(ex: Executeur) {
  return (await ex.query<{
    cle: string; produit: string; statut: string; motif: string | null; prochaine_action: string | null;
  }>(`SELECT cle, produit, statut, motif, prochaine_action FROM geodata_prix_sources
      WHERE cle <> $1 OR statut <> 'active' ORDER BY cle`, [cleBarometre])).rows;
}

/** B5 : vue servie à l'écran — le verdict et ses preuves, sans les montants (la consultation des lignes a sa route). */
export function vueVerificationBarometre(v: ReturnType<typeof verifierBarometre>, edition: { libelle: string; publieeLe: string | null } | null) {
  if (v.etat !== "qualifie") return { etat: "bloque" as const, motif: v.motif, edition };
  return {
    etat: "qualifie" as const, source: v.source, version: v.version, edition, empreinte: v.empreinte, empreinteAnnexe: v.empreinteAnnexe,
    attribution: v.attribution, licence: v.licence, revueAvant: v.revueAvant, lignes: v.lignes.length,
  };
}
