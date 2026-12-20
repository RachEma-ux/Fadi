import { lireDroits, verifierUsage } from "@parcours/geodata-model";
import type { Executeur } from "./archive-fichiers.js";
import { USAGES_EXIGES_CHAMP } from "./champs.js";
import { CHEMIN_REGISTRE_SOURCES } from "./registre-sources.js";

export interface BesoinScientifique {
  id: string | null;
  produit: string;
  edition: string;
  resolution: string;
  couverture: string;
  validation: string;
}

interface Fiche {
  id: string;
  produit: string;
  statut: string;
  couverture: string;
  limites: string;
  empreinte: string;
  droits: unknown;
}

interface Edition {
  cle: string;
  version: string;
  edition: string;
  periode: string;
  resolution: string;
  couverture: string;
  licence: string;
  attribution: string;
  empreinte: string;
  droits: unknown;
}

const usages = [...USAGES_EXIGES_CHAMP, "stockage"] as const;

/** Pièces documentaires uniquement. Ni la fiche du registre ni les droits d'une
 * édition voisine ne qualifient le produit scientifique demandé. Aucun pixel lu. */
export async function dossierScientifique(ex: Executeur, ids: (string | null)[], cle: string, version: string | null) {
  const fiches = await ex.query<Fiche>(`
    SELECT s.id, s.jeu_ou_service AS produit, s.statut, s.couverture_effective AS couverture,
      s.limites, s.droits, f.empreinte
    FROM geodata_registre_sources s JOIN geodata_fichiers f ON f.empreinte = s.empreinte_registre
    WHERE s.id = ANY($1::text[]) AND s.retire_le IS NULL AND f.chemin = $2
      AND f.role = 'registre' AND f.retire_le IS NULL AND encode(sha256(f.contenu), 'hex') = f.empreinte`,
  [ids.filter(id => id !== null), CHEMIN_REGISTRE_SOURCES]);
  const registre = new Map(fiches.rows.map(f => [f.id, { ...f, droits: lireDroits(f.droits) }]));
  const { rows } = await ex.query<Edition>(`
    SELECT s.cle, v.id AS version, v.libelle AS edition, v.periode, v.precision_donnees AS resolution,
      s.couverture, v.licence, v.attribution, v.droits, f.empreinte
    FROM geodata_sources s JOIN geodata_versions v ON v.source_id = s.id
    JOIN geodata_fichiers f ON f.source_cle = s.cle AND f.empreinte = v.controles->'empreinte'->>'calculee'
    WHERE s.cle = $1 AND v.id = $2 AND s.espace_id IS NULL AND v.espace_id IS NULL
      AND v.etat = 'publiee' AND v.qualification = 'qualifiee' AND NOT v.synthetique
      AND v.controles->>'ok' = 'true' AND f.role = 'donnees' AND f.retire_le IS NULL
      AND encode(sha256(f.contenu), 'hex') = f.empreinte
      AND btrim(v.licence) <> '' AND btrim(v.attribution) <> '' AND btrim(v.periode) <> ''
      AND btrim(v.precision_donnees) <> '' AND btrim(s.couverture) <> ''`, [cle, version]);
  const candidate = rows.length === 1 ? rows[0] : undefined;
  const droits = lireDroits(candidate?.droits);
  const edition = candidate && usages.every(u => verifierUsage(droits, u).ok) ? { ...candidate, droits } : null;
  return { registre, edition };
}

export function bloquerSortie(
  dossier: Awaited<ReturnType<typeof dossierScientifique>>, motif: string, besoins: readonly BesoinScientifique[],
) {
  const produits = besoins.map(({ id, ...pieces }) => {
    const fiche = id === null ? null : dossier.registre.get(id) ?? null;
    return {
      id, fiche,
      manquants: {
        ...pieces,
        registre: fiche ? null : "Fiche active et archive du registre vérifiée",
        droits: usages.map(usage => ({
          usage, indicationRegistre: fiche?.droits[usage] ?? "inconnu",
          piece: "Décision pour cet usage sur le produit et l’édition demandés",
        })),
      },
    };
  });
  return { etat: "blocage qualifié", valeur: null, motif, produits } as const;
}
