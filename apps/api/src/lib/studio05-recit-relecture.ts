/**
 * ASP-L14b2 (Studio 05) : relecture des références du récit (ASP-L13a) avant le gel d'une publication.
 *
 * Le récit ne cite que ce qui est enregistré. Chaque carte citable est relue pour le compte de l'auteur de l'étude,
 * dans son espace GeoData personnel (les diagrammes et les zones y sont privés, règle D1) :
 * - diagramme : relecture complète de GeoData (`relireReference`, même chemin que POST /geodata/diagrammes/relecture :
 *   révision publiée, empreinte, zone, droits des couches, feuille, preuve), hors de la transaction de publication
 *   car elle peut demander un calcul ;
 * - situation : la zone existe, active, à la révision citée ;
 * - résultat (ASP-L14b3) : relecture forte d'ASP-L15c (propriété, révision de zone, version et droits de la couche,
 *   puis recalcul PostGIS qui doit reproduire les valeurs enregistrées), hors de la transaction de publication.
 * Puis, dans la transaction qui fige, une confirmation sous verrou partagé (sans calcul) : la révision du diagramme
 * est toujours publiée avec la même empreinte et la même zone courante, la zone citée est toujours à sa révision ;
 * le résultat et sa représentation existent toujours, leur zone est à sa révision et la couche à la même version.
 * `resultat_non_enregistre` ne reste que pour un résultat absent ou qui ne se relit plus ; une zone ou une version
 * changée et une preuve altérée gardent le motif de la relecture.
 * Une carte indisponible refuse la publication : rien n'est cité sans avoir été relu, rien n'est retiré en silence.
 */
import type { CarteRecit } from "@parcours/domain-model";
import { lireDroits, verifierUsage } from "@parcours/geodata-model";
import { espacePersonnel, requete, transaction, type Executeur } from "./geodata/acces.js";
import { referenceDe, type MotifRelecture } from "./geodata/reference-diagramme.js";
import { relireReference, transactionDiagramme, type Portee } from "../routes/geodata/diagrammes.js";
import { coucheConsultable } from "../routes/geodata/consultation.js";
import {
  lignesResultats05, relireResultat05, type LigneRelue, type MotifRelectureResultat,
} from "../routes/analyse-sites-resultats.js";

export type MotifRecitIndisponible = MotifRelecture | "zone_absente" | "zone_divergente" | "resultat_non_enregistre";
export interface CarteIndisponible { readonly carte: string; readonly genre: CarteRecit["reference"]["genre"]; readonly motif: MotifRecitIndisponible }

type ReferenceResultat = Extract<CarteRecit["reference"], { genre: "resultat" }>;
const estResultat = (r: CarteRecit["reference"]): r is ReferenceResultat => r.genre === "resultat";

/** Motif du récit pour une relecture de résultat : un résultat absent ou qui ne se relit plus n'est pas enregistré. */
function motifResultat(m: MotifRelectureResultat): MotifRecitIndisponible {
  return m === "absent" || m === "indisponible" ? "resultat_non_enregistre" : m;
}

/** La ligne citée par la carte : révision « 1 » seulement (une nouvelle mesure est un nouveau résultat). */
const ligneDe = (lignes: ReadonlyMap<string, LigneRelue>, r: ReferenceResultat) =>
  r.resultat.revision === "1" ? lignes.get(r.resultat.id) : undefined;

/**
 * Relecture complète de chaque carte, pour le compte de l'auteur de l'étude `etude` ; renvoie les cartes
 * indisponibles (vide si tout se relit). Les résultats sont relus en mode fort, dans une lecture cohérente.
 */
export async function relireRecit05(auteur: string, etude: string, cartes: readonly CarteRecit[]): Promise<CarteIndisponible[]> {
  if (cartes.length === 0) return [];
  const espace = await espacePersonnel(auteur);
  const portee: Portee = { espaceId: espace.id, auteur };
  const references = cartes.map((c) => c.reference).filter(estResultat);
  const resultats = new Map<string, MotifRecitIndisponible | null>();
  if (references.length > 0) {
    await transaction(async (ex) => {
      const lignes = new Map((await lignesResultats05(ex, etude, auteur, references.map((r) => r.resultat.id))).map((l) => [l.id, l]));
      for (const r of references) {
        const lu = await relireResultat05(ex, auteur, espace.id, ligneDe(lignes, r), r.representation, true);
        resultats.set(cleResultat(r), lu.etat === "disponible" ? null : motifResultat(lu.motif));
      }
    }, "lecture-coherente");
  }
  const refus: CarteIndisponible[] = [];
  for (const carte of cartes) {
    const r = carte.reference;
    const motif: MotifRecitIndisponible | null = r.genre === "diagramme"
      ? await transactionDiagramme(portee, async (db, p) => {
        const lu = await relireReference(db, p, r.diagramme);
        return lu.etat === "disponible" ? null : lu.motif;
      })
      : r.genre === "situation" ? await motifZone(undefined, espace.id, r.zone, false)
      : resultats.get(cleResultat(r)) ?? null;
    if (motif) refus.push({ carte: carte.id, genre: r.genre, motif });
  }
  return refus;
}

const cleResultat = (r: ReferenceResultat) =>
  `${r.resultat.id}@${r.resultat.revision}/${r.representation.id}@${r.representation.revision}`;

/**
 * Confirmation d'une carte « résultat » dans la transaction qui fige : la ligne et sa représentation existent
 * (résultat verrouillé FOR SHARE, ce qui retient aussi la cascade de ses représentations), la zone est à sa révision
 * (FOR SHARE), la couche pointe toujours la même version (FOR SHARE) et l'usage de calcul reste permis. Sans calcul :
 * la version et la révision de zone sont figées, la relecture forte qui vient d'être faite vaut pour elles.
 */
async function confirmerResultat(ex: Executeur, espaceId: string, ligne: LigneRelue | undefined, r: ReferenceResultat):
  Promise<MotifRecitIndisponible | null> {
  const representation = ligne?.representations.find((p) =>
    p.representation.id === r.representation.id && p.representation.revision === r.representation.revision);
  if (!ligne || !representation) return "resultat_non_enregistre";
  const zone = await motifZone(ex, espaceId, { id: ligne.zone_id, revision: ligne.zone_revision }, true);
  if (zone) return zone === "zone_absente" ? "resultat_non_enregistre" : zone;
  await requete("SELECT 1 FROM geodata_couches WHERE id = $1 FOR SHARE", [ligne.couche_id], ex);
  const couche = await coucheConsultable(espaceId, ligne.couche_id, ex);
  if (!couche) return "resultat_non_enregistre";
  if (couche["version_id"] !== ligne.version_id || couche["empreinte"] !== ligne.empreinte) return "empreinte_divergente";
  const droits = lireDroits(couche["droits"]);
  return verifierUsage(droits, "consultation").ok && verifierUsage(droits, "calcul").ok ? null : "resultat_non_enregistre";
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
export async function confirmerRecit05(ex: Executeur, auteur: string, etude: string, cartes: readonly CarteRecit[]):
  Promise<CarteIndisponible[]> {
  if (cartes.length === 0) return [];
  const [espace] = await requete<{ id: string }>(
    "SELECT id FROM geodata_espaces WHERE proprietaire_id = $1 AND type = 'personnel'", [auteur], ex);
  const references = cartes.map((c) => c.reference).filter(estResultat);
  const lignes = new Map(references.length === 0 ? [] :
    (await lignesResultats05(ex, etude, auteur, references.map((r) => r.resultat.id), true)).map((l) => [l.id, l]));
  const refus: CarteIndisponible[] = [];
  for (const carte of cartes) {
    const r = carte.reference;
    let motif: MotifRecitIndisponible | null;
    if (!espace) motif = r.genre === "situation" ? "zone_absente" : r.genre === "diagramme" ? "absent" : "resultat_non_enregistre";
    else if (r.genre === "situation") motif = await motifZone(ex, espace.id, r.zone, true);
    else if (r.genre === "resultat") motif = await confirmerResultat(ex, espace.id, ligneDe(lignes, r), r);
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
