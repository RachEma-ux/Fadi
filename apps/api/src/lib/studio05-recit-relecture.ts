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
import type { CarteRecit, ContexteSiteStudio05, ResultatReluSite, RevisionEtude } from "@parcours/domain-model";
import { lireDefinitionDiagramme, lireDroits, verifierUsage } from "@parcours/geodata-model";
import { droitsCouchePlan } from "./geodata/controle-couche-plan.js";
import { declarationsOpposables } from "./geodata/pieces-reperes.js";
import { sourcesProvisoiresAdmises } from "./geodata/provisoires.js";
import { espacePersonnel, requete, transaction, type Executeur } from "./geodata/acces.js";
import { referenceDe, type MotifRelecture } from "./geodata/reference-diagramme.js";
import { memeContour } from "./geodata/zone-contour.js";
import { motifValeursNonPubliables, type MotifValeursNonPubliables, type RetenusRevision05 } from "./studio05-valeurs-publiables.js";
import { relireReference, transactionDiagramme, type Portee } from "../routes/geodata/diagrammes.js";
import { coucheConsultable } from "../routes/geodata/consultation.js";
import {
  lignesResultats05, relireResultat05, type LigneRelue, type MotifRelectureResultat,
} from "../routes/analyse-sites-resultats.js";

export type MotifRecitIndisponible = MotifRelecture | "zone_absente" | "zone_divergente" | "resultat_non_enregistre" | "autre_zone" | MotifValeursNonPubliables;
export interface CarteIndisponible {
  readonly carte: string; readonly genre: CarteRecit["reference"]["genre"]; readonly motif: MotifRecitIndisponible;
  /** Titre de la couche mesurée, pour que l'auteur sache laquelle est refusée ; jamais dans le rapport. */
  readonly couche?: string;
}

const zoneRetenue = (contexte: ContexteSiteStudio05 | null | undefined) =>
  contexte?.perimetres.find((p) => p.role === "zone-etude" && p.estimee !== true)?.geometrie;

/**
 * G7-020 : diagrammes cités qui portent sur une autre zone, ou une autre révision de zone, que la zone d'étude retenue.
 * Sans zone GeoData retenue (contexte absent, ou contour estimé du site, qui n'est pas une zone), rien n'est comparable.
 */
export function diagrammesHorsZone(cartes: readonly CarteRecit[], contexte: ContexteSiteStudio05 | null | undefined): CarteIndisponible[] {
  const zone = zoneRetenue(contexte);
  if (!zone) return [];
  return cartes.flatMap(({ id, reference: r }): CarteIndisponible[] => r.genre !== "diagramme" ? []
    : r.diagramme.zone.id !== zone.id ? [{ carte: id, genre: r.genre, motif: "autre_zone" }]
    // Même zone, autre révision : elle a changé, ce n'est pas « une autre zone ».
    : String(r.diagramme.zone.revision) !== zone.revision ? [{ carte: id, genre: r.genre, motif: "zone_divergente" }] : []);
}

/**
 * Même contrôle, au regard de la zone courante (migration 0183) : l'étude et le diagramme peuvent citer deux révisions de la
 * zone, avant et après un renommage, tant que toutes deux portent son contour actuel. La zone n'est lue que dans ce cas.
 */
export async function diagrammesHorsContour(ex: Executeur | undefined, auteur: string, cartes: readonly CarteRecit[], contexte: ContexteSiteStudio05 | null | undefined):
  Promise<CarteIndisponible[]> {
  const refus = diagrammesHorsZone(cartes, contexte), zone = zoneRetenue(contexte);
  if (!zone || !refus.some(({ motif }) => motif === "zone_divergente")) return refus;
  const [z] = await requete<{ revision: number; revision_geometrie: number | null }>(`SELECT z.revision, z.revision_geometrie
    FROM geodata_zones z JOIN geodata_espaces e ON e.id = z.espace_id
    WHERE z.id = $1 AND e.proprietaire_id = $2 AND e.type = 'personnel' AND z.nature = 'zone' AND z.etat = 'active'`, [zone.id, auteur], ex);
  if (!z || !memeContour(z, Number(zone.revision))) return refus;
  const citees = new Map(cartes.flatMap(({ id, reference: r }) => r.genre === "diagramme" ? [[id, r.diagramme.zone.revision] as const] : []));
  return refus.filter(({ carte, motif }) => motif !== "zone_divergente" || !memeContour(z, citees.get(carte)!));
}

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
  const [z] = await requete<{ revision: number; revision_geometrie: number | null }>(`SELECT revision, revision_geometrie FROM geodata_zones WHERE id = $1 AND espace_id = $2
    AND nature = 'zone' AND etat = 'active'${verrou ? " FOR SHARE" : ""}`, [zone.id, espaceId], ex);
  if (!z) return "zone_absente";
  // Migration 0183 : seul un changement de contour depuis la révision citée la rend divergente (un renommage, non).
  return memeContour(z, zone.revision) ? null : "zone_divergente";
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
    else motif = await motifDiagrammeConfirme(ex, espace.id, auteur, r.diagramme, true);
    if (motif) refus.push({ carte: carte.id, genre: r.genre, motif });
  }
  return refus;
}

/**
 * Résultats cités, par identifiant, pour les figer avec le rapport (ASP-L16-7), et cartes dont les valeurs ne se publient
 * pas. À lire dans la transaction qui fige : `exportPermis` pose un verrou partagé sur la version de la couche, et
 * `confirmerRecit05` confirme ensuite chaque ligne. Une carte sans ligne est laissée à cette confirmation.
 */
export async function resultatsCites05(ex: Executeur, auteur: string, etude: string, cartes: readonly CarteRecit[], retenus: RetenusRevision05,
  exportPermis: (source: RevisionEtude) => Promise<boolean>): Promise<{ resultats: Map<string, ResultatReluSite>; refus: CarteIndisponible[] }> {
  const citees = cartes.flatMap((c) => estResultat(c.reference) ? [{ carte: c.id, resultat: c.reference.resultat.id }] : []);
  const lignes = new Map((await lignesResultats05(ex, etude, auteur, citees.map((c) => c.resultat))).map((l) => [l.id, l]));
  const couches = new Map((lignes.size === 0 ? [] : await requete<{ id: string; titre: string; version_id: string; periode: string | null }>(`
    SELECT c.id, c.titre, c.version_id, v.periode FROM geodata_couches c JOIN geodata_versions v ON v.id = c.version_id
     WHERE c.id = ANY($1::text[])`, [[...lignes.values()].map((l) => l.couche_id)], ex)).map((c) => [c.id, c]));
  const resultats = new Map<string, ResultatReluSite>();
  const refus: CarteIndisponible[] = [];
  for (const { carte, resultat } of citees) {
    const ligne = lignes.get(resultat);
    if (!ligne) continue;
    const couche = couches.get(ligne.couche_id);
    const motif = motifValeursNonPubliables(ligne, retenus, await exportPermis({ id: ligne.version_id, revision: ligne.empreinte }));
    if (motif) refus.push({ carte, genre: "resultat", motif, ...(couche ? { couche: couche.titre } : {}) });
    const periode = couche?.version_id === ligne.version_id ? couche.periode?.trim() || null : null;
    resultats.set(resultat, { resultat: ligne.resultat, mesureLe: new Date(ligne.enregistre_le).toISOString(), periode });
  }
  return { resultats, refus };
}

type ReferenceDiagrammeCitee = Extract<CarteRecit["reference"], { genre: "diagramme" }>["diagramme"];

/**
 * Vérification légère d'un diagramme cité, sans calcul : révision publiée de l'auteur, même empreinte, même zone, et
 * zone de même contour depuis cette révision (un renommage ne l'invalide pas, R1-063). `verrou` pose un verrou partagé
 * (transaction d'écriture seulement).
 */
async function motifDiagrammeConfirme(ex: Executeur, espaceId: string, auteur: string, ref: ReferenceDiagrammeCitee, verrou: boolean):
  Promise<MotifRecitIndisponible | null> {
  const [d] = await requete<{ etat: string; definition: unknown }>(`SELECT etat, definition FROM geodata_diagrammes
    WHERE espace_id = $1 AND auteur_id = $2 AND id = $3 AND revision = $4${verrou ? " FOR SHARE" : ""}`, [espaceId, auteur, ref.id, ref.revision], ex);
  const lue = d ? referenceDe(d.definition, ref.id, ref.revision) : null;
  return !d ? "absent" : d.etat !== "publie" ? "non_publie" : !lue ? "preuve_alteree"
    : lue.empreinte !== ref.empreinte ? "empreinte_divergente"
    : lue.zone.id !== ref.zone.id || lue.zone.revision !== ref.zone.revision ? "zone_divergente"
    : await motifZone(ex, espaceId, ref.zone, verrou) !== null ? "actualisation_requise"
    : await couchesDiagrammeLisibles(ex, espaceId, d.definition) && await reperesOpposables(ex, d.definition, verrou) ? null : "indisponible";
}

/**
 * Couches du diagramme (visibles ou masquées), par simple lecture sans calcul ni verrou : même version qu'au gel,
 * version publiée, consultable par l'espace (commune autorisée et qualifiée, ou privée de l'espace), hors registre
 * des prix, provenance et licence renseignées, et droits du plan (consultation, stockage, tuiles) toujours accordés.
 * Même règle que la relecture complète de GeoData (`preuves`), sans la preuve ni la feuille, qui demandent un calcul.
 */
async function couchesDiagrammeLisibles(ex: Executeur, espaceId: string, definition: unknown): Promise<boolean> {
  const carte = lireDefinitionDiagramme(definition)?.presentation.carte;
  if (!carte) return false;
  if (carte.couches.length === 0) return true;
  const lignes = await requete<{ id: string; version_id: string; proprietes_exposees: string[] | null; type_geometrie: string;
    droits: unknown; attribution: string | null; licence: string | null; indicateurs: string[] }>(`
    SELECT c.id, c.version_id, c.proprietes_exposees, c.type_geometrie, v.droits, v.attribution, v.licence,
           ARRAY(SELECT i.id FROM geodata_indicateurs i WHERE i.couche_id = c.id) AS indicateurs
      FROM geodata_couches c JOIN geodata_versions v ON c.version_id = v.id JOIN geodata_sources s ON s.id = v.source_id
     WHERE c.id = ANY($2::text[]) AND v.etat = 'publiee'
       AND (v.espace_id = $1 OR (v.espace_id IS NULL AND v.droits->>'consultation' = 'autorise'
         AND ($3::boolean OR v.qualification = 'qualifiee')))
       AND NOT EXISTS (SELECT 1 FROM geodata_prix_sources p WHERE s.espace_id IS NULL AND p.fiche_geodata = s.cle)`,
  [espaceId, carte.couches.map((k) => k.coucheId), sourcesProvisoiresAdmises()], ex);
  return carte.couches.every((k) => {
    const r = lignes.find((l) => l.id === k.coucheId && l.version_id === k.versionId);
    return !!r && !!r.attribution?.trim() && !!r.licence?.trim() && droitsCouchePlan(k, r) !== null;
  });
}

/**
 * Repères du diagramme (GDE-L08) : chaque preuve chiffrée est encore déclarée par sa version, avec le même statut et la même
 * méthode, et sa pièce justificative n'est pas retirée. Simple lecture ; `verrou` retient les pièces pendant le gel, pour
 * qu'un retrait survenu depuis la relecture complète soit vu ou attende la fin du gel.
 */
async function reperesOpposables(ex: Executeur, definition: unknown, verrou: boolean): Promise<boolean> {
  const reperes = (lireDefinitionDiagramme(definition)?.presentation.annotations ?? []).flatMap((a) =>
    "repere" in a && a.repere.preuve && a.repere.preuve.statut !== "illustratif" ? [{ version: a.repere.versionId, preuve: a.repere.preuve }] : []);
  if (reperes.length === 0) return true;
  const opposables = await declarationsOpposables(ex, reperes.map((r) => r.version), verrou);
  return reperes.every(({ version, preuve }) => {
    const d = opposables.get(version)?.get(preuve.indicateurId);
    return d?.statut === preuve.statut && d.versionMethode === preuve.versionMethode;
  });
}

/**
 * GDE-L12c (QA-28) : les diagrammes cités par une publication figée se relisent-ils encore pour son auteur ?
 * Vérification légère, sans verrou ni calcul, à chaque lecture du contenu K5 et du Portfolio. Une publication sans
 * diagramme cité est lisible sans requête.
 */
export async function diagrammesCitesLisibles(ex: Executeur, auteur: string, cartes: readonly CarteRecit[]): Promise<boolean> {
  const diagrammes = cartes.flatMap((c) => c.reference.genre === "diagramme" ? [c.reference.diagramme] : []);
  if (diagrammes.length === 0) return true;
  const [espace] = await requete<{ id: string }>(
    "SELECT id FROM geodata_espaces WHERE proprietaire_id = $1 AND type = 'personnel'", [auteur], ex);
  if (!espace) return false;
  for (const ref of diagrammes) if (await motifDiagrammeConfirme(ex, espace.id, auteur, ref, false) !== null) return false;
  return true;
}

