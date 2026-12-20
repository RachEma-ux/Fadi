import { lireDroits, type ArchiveVentScalaire, type BilanVentG12, type FicheVentVerifiee } from "@parcours/geodata-model";
import type { Executeur } from "./archive-fichiers.js";
import { motifsQualification, type VersionCitee } from "./champs.js";
import { CHEMIN_REGISTRE_SOURCES } from "./registre-sources.js";

const SOURCES = ["GL-GWA", "MA-DGM", "GL-ERA5"] as const;
const CLE_ATLAS = "gwa-mar-vent-100m";
const EMPREINTE_ATLAS = "63a89f590d489f0c13b9519929a4e515352080c62f7698c9884c63872a4e7866";
const CHEMIN_ATLAS = "donnees/gwa-mar-vent-100m.tif";
const BLOCAGE = { etat: "blocage qualifié", valeur: null } as const;

interface LigneRegistre {
  id: FicheVentVerifiee["id"];
  empreinte: string;
  niveau_preuve: string;
  produit: string;
  territoire: string;
  couverture: string;
  droits: unknown;
  limites: string;
}

interface LigneArchive {
  version_id: string;
  source_id: string;
  etat: string;
  qualification: string;
  espace_id: string | null;
  synthetique: boolean;
  droits: unknown;
  licence: string;
  empreinte: string | null;
  archive_retiree: boolean;
  empreinte_conforme: boolean;
  controle_conforme: boolean;
  produit: string | null;
  edition: string | null;
  periode: string | null;
  precision: string | null;
  couverture: string | null;
}

/** Lecture seule. Un registre attesté renseigne la documentation, pas la version ni le droit d'un produit dérivé. */
export async function bilanVentG12(ex: Executeur): Promise<BilanVentG12> {
  const { rows } = await ex.query<LigneRegistre>(`
    SELECT s.id, f.empreinte, s.niveau_preuve, s.jeu_ou_service AS produit, s.territoire_declare AS territoire,
      s.couverture_effective AS couverture, s.droits, s.limites
    FROM geodata_registre_sources s
    JOIN geodata_fichiers f ON f.empreinte = s.empreinte_registre
    WHERE s.id = ANY($1::text[]) AND s.retire_le IS NULL
      AND f.chemin = $2 AND f.role = 'registre' AND f.retire_le IS NULL
      AND encode(sha256(f.contenu), 'hex') = f.empreinte`, [SOURCES, CHEMIN_REGISTRE_SOURCES]);
  const fiches = new Map<FicheVentVerifiee["id"], FicheVentVerifiee>();
  for (const id of SOURCES) {
    const lignes = rows.filter(r => r.id === id && /^[0-9a-f]{64}$/.test(r.empreinte));
    if (lignes.length !== 1) continue;
    const r = lignes[0]!;
    fiches.set(id, { id, empreinteRegistre: r.empreinte, niveauPreuve: r.niveau_preuve,
      produitDocumente: r.produit, territoireDeclare: r.territoire, couvertureEffective: r.couverture,
      droitsDocumentaires: lireDroits(r.droits), limites: r.limites });
  }

  // Seule association explicite de cette tranche : la fiche scalaire livrée désigne cet artefact et cette empreinte.
  // Ni jointure par nom de fournisseur, ni variante/dernière édition choisie à la place de la série demandée.
  const { rows: archives } = await ex.query<LigneArchive>(`
    SELECT v.id AS version_id, v.source_id, v.etat, v.qualification, v.espace_id, v.synthetique, v.droits, v.licence, f.empreinte,
      f.retire_le IS NOT NULL AS archive_retiree,
      COALESCE(encode(sha256(f.contenu), 'hex') = f.empreinte AND f.empreinte = $3, false) AS empreinte_conforme,
      COALESCE(v.controles->>'ok' = 'true' AND v.controles->'empreinte'->>'calculee' = f.empreinte, false) AS controle_conforme,
      s.titre AS produit, v.libelle AS edition, v.periode, v.precision_donnees AS precision, s.couverture
    FROM geodata_sources s
    JOIN geodata_versions v ON v.source_id = s.id
    LEFT JOIN geodata_fichiers f ON f.source_cle = s.cle AND f.chemin = $2 AND f.role = 'donnees'
    WHERE s.cle = $1 AND s.espace_id IS NULL AND v.espace_id IS NULL`, [CLE_ATLAS, CHEMIN_ATLAS, EMPREINTE_ATLAS]);

  const candidats = archives.filter(a => a.empreinte === EMPREINTE_ATLAS && a.empreinte_conforme && a.controle_conforme && !a.archive_retiree);
  const scalaire = candidats.length === 1 ? preuveScalaire(candidats[0]!) : null;
  const descriptionIncomplete = candidats.length === 1 && !descriptionScalaire(candidats[0]!);
  const manqueScalaire = archives.length === 0 || archives.every(a => a.empreinte === null)
    ? "Version scalaire ou fichier d’archive absent"
    : archives.some(a => a.archive_retiree) ? "Archive de la vitesse moyenne retirée"
    : candidats.length === 0 ? "Empreinte de l’archive ou de la version scalaire divergente"
    : candidats.length > 1 ? "Version scalaire ambiguë : aucune substitution"
    : descriptionIncomplete ? "Produit, édition, période, précision ou couverture de la version scalaire non renseignés en base"
    : "Droits ou qualification SU-6b de la version scalaire non établis";
  const zones = (["MA-DGM", "GL-ERA5"] as const).map(id => {
    const preuve = fiches.get(id) ?? null;
    return {
      id, preuve,
      piecesManquantes: [
        ...(preuve ? [] : ["Fiche active du registre et archive à empreinte vérifiée"]),
        id === "MA-DGM" ? "Station ou réseau identifié, produit et édition datés avec version archivée" : "Édition exacte ERA5 (pas ERA5T par substitution), variables et version archivée",
        "Séries directionnelles et fréquences, période, hauteur, pas et continuité attestés",
        "Résolution pertinente, emprise et couverture effective à l’échelle de la rue",
        "Décisions par usage pour cette version directionnelle ; pas de transfert des droits documentaires",
        "Validation scientifique Q et seuils de la méthode",
      ],
    };
  });

  return {
    roseDesVents: {
      ...BLOCAGE,
      motif: "Une vitesse moyenne modélisée à 100 m ne fournit ni directions ni fréquences.",
      preuves: { registre: fiches.get("GL-GWA") ?? null, vitesseMoyenne: scalaire },
      piecesManquantes: [
        ...(fiches.has("GL-GWA") ? [] : ["Fiche active GL-GWA et archive du registre vérifiable"]),
        ...(scalaire ? [] : [manqueScalaire]),
        "Produit directionnel et édition datée avec distribution des directions et fréquences",
        "Période, hauteur, résolution et emprise utiles à la rose des vents",
        "Droits par usage du produit directionnel : la licence du raster scalaire n’y est pas transférée",
        "Validation scientifique Q de la rose",
      ],
    },
    zonesExposees: {
      ...BLOCAGE,
      motif: "Une station ponctuelle ou une réanalyse à 0,25° ne qualifie pas l’exposition d’une rue.",
      sources: zones,
      piecesManquantes: ["Séries directionnelles attribuées séparément ; qualification de la résolution, de l’emprise, des droits et validation Q"],
    },
    simulationLbmCfd: {
      ...BLOCAGE,
      motif: "Aucune simulation lancée : la vitesse moyenne ne remplace pas un champ instantané ni des conditions aux limites.",
      calculLance: false,
      piecesManquantes: ["Domaine validé", "Géométrie", "Rugosité", "Conditions aux limites", "Maillage", "Étalons", "Validation scientifique Q"],
    },
  };
}

/** Réutilise les refus de qualification de SU-6b, sans charger ni publier un champ. */
function preuveScalaire(r: LigneArchive): ArchiveVentScalaire | null {
  const v: VersionCitee = {
    id: r.version_id, sourceId: r.source_id, etat: r.etat, qualification: r.qualification,
    public: r.espace_id === null, synthetique: r.synthetique, droits: r.droits,
  };
  if (!r.empreinte) return null;
  const input = { datasetId: r.source_id, versionId: r.version_id, artifactId: r.empreinte, rightsDecisionIds: [] };
  if (!r.licence.trim() || motifsQualification({ resultat: { inputs: [input] } }, new Map([[r.version_id, v]])).length) return null;
  const description = descriptionScalaire(r);
  if (!description) return null;
  return {
    versionId: r.version_id, empreinte: r.empreinte, ...description,
    licenceDeclaree: r.licence, droitsDeCetteVersion: lireDroits(r.droits),
  };
}

/** Métadonnées lues en base pour la version scalaire ; une seule absente suffit à refuser la preuve (aucune valeur par défaut). */
function descriptionScalaire(r: LigneArchive) {
  const lu = (v: string | null) => (v && v.trim() ? v.trim() : null);
  const produit = lu(r.produit), edition = lu(r.edition), periode = lu(r.periode), precision = lu(r.precision), couverture = lu(r.couverture);
  return produit && edition && periode && precision && couverture ? { produit, edition, periode, precision, couverture } : null;
}
