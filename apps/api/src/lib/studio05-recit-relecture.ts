/**
 * ASP-L14b2 (Studio 05) : relecture des références du récit (ASP-L13a) avant le gel d'une publication.
 *
 * Le récit ne cite que ce qui est enregistré. Chaque carte citable est relue pour le compte de l'auteur de l'étude,
 * dans son espace GeoData personnel (les diagrammes et les zones y sont privés, règle D1) :
 * - diagramme : relecture complète de GeoData (`relireReference`, même chemin que POST /geodata/diagrammes/relecture :
 *   révision publiée, empreinte, zone, droits des couches, feuille, preuve), hors de la transaction de publication
 *   car elle peut demander un calcul ;
 * - situation : la zone existe, active, à la révision citée ;
 * - résultat : aucun résultat de calcul Studio 05 n'est enregistré, la référence ne se relit donc pas.
 * Puis, dans la transaction qui fige, une confirmation sous verrou partagé (sans calcul) : la révision du diagramme
 * est toujours publiée avec la même empreinte et la même zone courante, la zone citée est toujours à sa révision.
 * Une carte indisponible refuse la publication : rien n'est cité sans avoir été relu, rien n'est retiré en silence.
 */
import type { CarteRecit } from "@parcours/domain-model";
import { espacePersonnel, requete, type Executeur } from "./geodata/acces.js";
import { referenceDe, type MotifRelecture } from "./geodata/reference-diagramme.js";
import { relireReference, transactionDiagramme, type Portee } from "../routes/geodata/diagrammes.js";

export type MotifRecitIndisponible = MotifRelecture | "zone_absente" | "zone_divergente" | "resultat_non_enregistre";
export interface CarteIndisponible { readonly carte: string; readonly genre: CarteRecit["reference"]["genre"]; readonly motif: MotifRecitIndisponible }

/** Relecture complète de chaque carte, pour le compte de l'auteur ; renvoie les cartes indisponibles (vide si tout se relit). */
export async function relireRecit05(auteur: string, cartes: readonly CarteRecit[]): Promise<CarteIndisponible[]> {
  if (cartes.length === 0) return [];
  const espace = await espacePersonnel(auteur);
  const portee: Portee = { espaceId: espace.id, auteur };
  const refus: CarteIndisponible[] = [];
  for (const carte of cartes) {
    const r = carte.reference;
    const motif: MotifRecitIndisponible | null = r.genre === "diagramme"
      ? await transactionDiagramme(portee, async (db, p) => {
        const lu = await relireReference(db, p, r.diagramme);
        return lu.etat === "disponible" ? null : lu.motif;
      })
      : r.genre === "situation" ? await motifZone(undefined, espace.id, r.zone, false)
      : "resultat_non_enregistre";
    if (motif) refus.push({ carte: carte.id, genre: r.genre, motif });
  }
  return refus;
}

async function motifZone(ex: Executeur | undefined, espaceId: string, zone: { id: string; revision: number }, verrou: boolean):
  Promise<MotifRecitIndisponible | null> {
  const [z] = await requete<{ revision: number }>(`SELECT revision FROM geodata_zones WHERE id = $1 AND espace_id = $2
    AND nature = 'zone' AND etat = 'active'${verrou ? " FOR SHARE" : ""}`, [zone.id, espaceId], ex);
  if (!z) return "zone_absente";
  return z.revision === zone.revision ? null : "zone_divergente";
}

/**
 * Confirmation sous verrou partagé, dans la transaction qui fige la publication : ce que la relecture complète a lu
 * n'a pas changé depuis. Lecture seule, sans calcul ni création d'espace.
 */
export async function confirmerRecit05(ex: Executeur, auteur: string, cartes: readonly CarteRecit[]): Promise<CarteIndisponible[]> {
  if (cartes.length === 0) return [];
  const [espace] = await requete<{ id: string }>(
    "SELECT id FROM geodata_espaces WHERE proprietaire_id = $1 AND type = 'personnel'", [auteur], ex);
  const refus: CarteIndisponible[] = [];
  for (const carte of cartes) {
    const r = carte.reference;
    let motif: MotifRecitIndisponible | null;
    if (!espace) motif = r.genre === "situation" ? "zone_absente" : r.genre === "diagramme" ? "absent" : "resultat_non_enregistre";
    else if (r.genre === "situation") motif = await motifZone(ex, espace.id, r.zone, true);
    else if (r.genre === "resultat") motif = "resultat_non_enregistre";
    else {
      const ref = r.diagramme;
      const [d] = await requete<{ etat: string; definition: unknown }>(`SELECT etat, definition FROM geodata_diagrammes
        WHERE espace_id = $1 AND auteur_id = $2 AND id = $3 AND revision = $4 FOR SHARE`, [espace.id, auteur, ref.id, ref.revision], ex);
      const lue = d ? referenceDe(d.definition, ref.id, ref.revision) : null;
      motif = !d ? "absent" : d.etat !== "publie" ? "non_publie" : !lue ? "preuve_alteree"
        : lue.empreinte !== ref.empreinte ? "empreinte_divergente"
        : lue.zone.id !== ref.zone.id || lue.zone.revision !== ref.zone.revision ? "zone_divergente"
        : await motifZone(ex, espace.id, ref.zone, true) === null ? null : "actualisation_requise";
    }
    if (motif) refus.push({ carte: carte.id, genre: r.genre, motif });
  }
  return refus;
}
