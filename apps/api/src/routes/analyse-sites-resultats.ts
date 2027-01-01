import { createHash, randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import {
  entreesCanoniques, EntreesRatioSchema, MAX_CARTES_RECIT, mesureDuResultat, representationDuResultat,
  resultatDepuisRatio, RevisionEtudeSchema, type RepresentationEtude, type ResultatEtude,
} from "@parcours/domain-model";
import { lireDroits, verifierUsage } from "@parcours/geodata-model";
import { erreur, introuvable, requete, transaction, type Executeur } from "../lib/geodata/acces.js";
import { definitionRatioSpatial } from "../lib/geodata/ratio-spatial.js";
import { requireAuth } from "../middleware/require-auth.js";
import { coucheConsultable } from "./geodata/consultation.js";
import { calculerRatioSpatial } from "./geodata/ratio-spatial.js";
import { memeContour } from "../lib/geodata/zone-contour.js";

/**
 * ASP-L15b : résultats Studio 05 versionnés. Le client désigne des entrées (révision de zone, version
 * exacte de couche) ; le serveur recalcule la mesure L05 et écrit une ligne figée. Aucune valeur n'est
 * reçue du client. Une nouvelle mesure crée un nouveau résultat (révision « 1 »).
 */
export const studio05ResultatsRouter = Router();
studio05ResultatsRouter.use((_req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
});
studio05ResultatsRouter.use(requireAuth);

const revisionPositive = z.int().positive().max(2147483647);
export const revisionChemin = z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(revisionPositive);
export const idValide = (id: string) => /^[1-9]\d{0,17}$/.test(id);
const texteAffichage = z.string().trim().min(1).max(80);
const demandeEnregistrement = z.strictObject({
  requeteId: z.uuid(),
  ...EntreesRatioSchema.shape,
  vue: texteAffichage,
  mode: texteAffichage.optional(),
});

const SERIALISATION_IMPOSSIBLE = "40001";

/** Limites déclarées par la définition L05, recopiées sans ajout. */
export const LIMITES_RATIO = [
  definitionRatioSpatial.usage, definitionRatioSpatial.exclusions,
  definitionRatioSpatial.territoire, definitionRatioSpatial.periode,
];

export const empreinteEntrees = (canonique: string) => createHash("sha256").update(canonique).digest("hex");

interface LigneResultat {
  id: string;
  revision: number;
  requete_id: string;
  empreinte_entrees: string;
  resultat: ResultatEtude;
  representation: RepresentationEtude | null;
}

const SELECT_RESULTAT = `
  SELECT r.id, r.revision, r.requete_id, r.empreinte_entrees, r.resultat,
    (SELECT p.representation FROM studio05_representations p WHERE p.resultat_id = r.id
      ORDER BY p.enregistre_le, p.id LIMIT 1) AS representation
    FROM studio05_resultats r`;

interface RevisionDuCompte { tete: number; configuration: unknown }

/**
 * La révision demandée de l'étude du compte, avec la révision courante. L'étude est verrouillée en partage :
 * un enregistrement concurrent de l'étude fait échouer la transaction (40001), rejouée une fois.
 */
export async function etudeDuCompte(ex: Executeur, id: string, utilisateur: string, revision: number): Promise<RevisionDuCompte | null> {
  const [ligne] = await requete<RevisionDuCompte>(`
    SELECT e.revision AS tete, v.configuration FROM studio05_etudes e
      JOIN studio05_etudes_versions v ON v.etude_id = e.id AND v.revision = $3
     WHERE e.id = $1 AND e.utilisateur_id = $2 AND NOT e.archivee
       FOR SHARE OF e`, [id, utilisateur, revision], ex);
  return ligne ?? null;
}

/** Périmètres d'une révision d'étude, tels qu'enregistrés ; vide si elle n'a pas de contexte de site. */
export function perimetresRetenus(configuration: unknown): { role?: unknown; geometrie?: { id?: unknown; revision?: unknown } }[] {
  const perimetres = (configuration as { contexteSite?: { perimetres?: unknown } } | null)?.contexteSite?.perimetres;
  return Array.isArray(perimetres) ? perimetres.filter(p => typeof p === "object" && p !== null) : [];
}

/** Zones retenues par la révision (zone d'étude, contexte, comparaison) ; la parcelle juridique n'est pas une zone. */
function zoneRetenue(configuration: unknown, zone: { id: string; revision: number }): boolean {
  return perimetresRetenus(configuration).some(p =>
    p.role !== "parcelle-juridique" && p.geometrie?.id === zone.id && p.geometrie.revision === String(zone.revision));
}

/**
 * Deux envois concurrents (double clic, nouvel essai) : en REPEATABLE READ, le second INSERT lève 40001 sur la
 * ligne en conflit. Un seul nouvel essai suffit : il voit la ligne et rend le même résultat (revue L15, P2-1).
 * Le code SQL peut être masqué par la couche d'accès (la garde DB-3 rend toute erreur sous un code neutre) : le
 * nouvel essai est aussi tenté quand la requête a été enregistrée entre-temps par l'envoi concurrent, et seulement alors.
 */
export async function avecNouvelEssai<T>(enregistrer: () => Promise<T>, etude: string, requeteId: string): Promise<T> {
  try {
    return await enregistrer();
  } catch (e) {
    if ((e as { code?: unknown })?.code !== SERIALISATION_IMPOSSIBLE) {
      const [concurrent] = await requete(
        "SELECT 1 FROM studio05_resultats WHERE etude_id = $1 AND requete_id = $2", [etude, requeteId]).catch(() => []);
      if (!concurrent) throw e;
    }
    return enregistrer();
  }
}

type Enregistrement =
  | { statut: 200 | 201; ligne: Pick<LigneResultat, "resultat" | "representation"> }
  | { statut: 404 }
  | { statut: 403 | 409 | 422; code: string; motif: string };

studio05ResultatsRouter.post("/:id/versions/:revision/resultats", async (req, res) => {
  const { id } = req.params;
  const revision = revisionChemin.safeParse(req.params.revision);
  if (!idValide(id) || !revision.success) return introuvable(res);
  const entree = demandeEnregistrement.safeParse(req.body);
  if (!entree.success) return erreur(res, 400, "invalid_input", "Périmètre, couche et révisions obligatoires.");
  const { requeteId, zone, couche, vue, mode } = entree.data;
  const utilisateur = req.user!.id;
  const empreinte = empreinteEntrees(entreesCanoniques({ zone, couche }));

  const enregistrer = () => transaction<Enregistrement>(async ex => {
    const etude = await etudeDuCompte(ex, id, utilisateur, revision.data);
    if (!etude) return { statut: 404 };

    const [rejeu] = await requete<LigneResultat>(
      `${SELECT_RESULTAT} WHERE r.etude_id = $1 AND r.requete_id = $2`, [id, requeteId], ex);
    if (rejeu) {
      return rejeu.revision === revision.data && rejeu.empreinte_entrees === empreinte
        ? { statut: 200, ligne: rejeu }
        : { statut: 409, code: "request_conflict", motif: "Cette requête a déjà enregistré une autre mesure." };
    }
    // Revue L15, P3-5 et P3-4 : une mesure s'enregistre dans la révision courante, sur une zone qu'elle retient.
    if (etude.tete !== revision.data) {
      return { statut: 409, code: "revision_conflict", motif: "Seule la révision courante de l’étude reçoit une mesure." };
    }
    if (!zoneRetenue(etude.configuration, zone)) {
      return { statut: 409, code: "zone_outside_study", motif: "Cette zone n’est pas retenue dans cette révision de l’étude." };
    }

    const calcul = await calculerRatioSpatial(ex, utilisateur, {
      zoneId: zone.id, revisionZone: zone.revision, coucheId: couche.id, versionId: couche.version, empreinte: couche.empreinte,
    });
    if (calcul.statut === 404) return { statut: 404 };
    if (calcul.statut === 403) return { statut: 403, code: "usage_refuse", motif: calcul.motif };
    if (calcul.statut === 409) return { statut: 409, code: "revision_conflict", motif: calcul.motif };
    if (calcul.statut === 422) return { statut: 422, code: "source_incompatible", motif: calcul.motif };
    const mesure = calcul.valeur.resultat;
    if (mesure.etat !== "mesure") {
      return { statut: 409, code: "result_unavailable", motif: "La mesure n’est pas disponible pour ces entrées." };
    }

    const resultat = resultatDepuisRatio({
      resultatId: randomUUID(), etude: { id, revision: String(revision.data) }, executionId: requeteId,
      empreinteEntrees: empreinte, entrees: { zone, couche }, mesure, limites: LIMITES_RATIO,
    });
    const representation = representationDuResultat(resultat, randomUUID(), vue, mode);
    const [ecrit] = await requete<{ id: string }>(`
      INSERT INTO studio05_resultats (id, etude_id, revision, requete_id, methode, zone_id, zone_revision,
        couche_id, version_id, empreinte, empreinte_entrees, resultat)
      VALUES ($1, $2, $3, $4, 'emprise-couche-sur-perimetre/1', $5, $6, $7, $8, $9, $10, $11::jsonb)
      ON CONFLICT DO NOTHING RETURNING id`,
    [resultat.resultat.id, id, revision.data, requeteId, zone.id, zone.revision, couche.id, couche.version,
      couche.empreinte, empreinte, JSON.stringify(resultat)], ex);
    if (!ecrit) {
      // Mêmes entrées déjà mesurées dans cette révision d'étude : c'est le même résultat.
      const [existant] = await requete<LigneResultat>(
        `${SELECT_RESULTAT} WHERE r.etude_id = $1 AND r.revision = $2 AND r.empreinte_entrees = $3`,
        [id, revision.data, empreinte], ex);
      return existant
        ? { statut: 200, ligne: existant }
        : { statut: 409, code: "request_conflict", motif: "Cette requête a déjà enregistré une autre mesure." };
    }
    await ex.query(
      `INSERT INTO studio05_representations (id, resultat_id, representation) VALUES ($1, $2, $3::jsonb)`,
      [representation.representation.id, resultat.resultat.id, JSON.stringify(representation)]);
    return { statut: 201, ligne: { resultat, representation } };
  }, "ecriture-repetable");
  const sortie = await avecNouvelEssai(enregistrer, id, requeteId);
  if (sortie.statut === 404) return introuvable(res);
  if ("ligne" in sortie) {
    return void res.status(sortie.statut).json({ resultat: sortie.ligne.resultat, representation: sortie.ligne.representation });
  }
  erreur(res, sortie.statut, sortie.code, sortie.motif);
});

/** La ligne figée telle qu'enregistrée, pour l'audit et l'export ; la relecture est une route distincte. */
studio05ResultatsRouter.get("/:id/resultats/:resultatId", async (req, res) => {
  const { id, resultatId } = req.params;
  if (!idValide(id) || !z.uuid().safeParse(resultatId).success) return introuvable(res);
  const [ligne] = await requete<LigneResultat>(`${SELECT_RESULTAT}
      JOIN studio05_etudes e ON e.id = r.etude_id
     WHERE r.etude_id = $1 AND r.id = $2 AND e.utilisateur_id = $3 AND NOT e.archivee`,
  [id, resultatId, req.user!.id]);
  if (!ligne) return introuvable(res);
  res.json({ resultat: ligne.resultat, representation: ligne.representation, revisionEtude: ligne.revision });
});

/**
 * ASP-L15c : relecture des cartes « résultat » d'un récit, sur le patron de POST /diagrammes/relecture.
 * Légère (ouverture du récit) : propriété, révision de zone, version et droits de la couche.
 * Forte (publication) : la même chose, puis le recalcul PostGIS doit reproduire les valeurs enregistrées.
 */
export const MOTIFS_RELECTURE_RESULTAT = [
  "absent", "zone_divergente", "empreinte_divergente", "indisponible", "preuve_alteree",
] as const;
export type MotifRelectureResultat = typeof MOTIFS_RELECTURE_RESULTAT[number];
/** Faits de provenance relus avec la carte, pour l'affichage seulement (ASP-L15d). */
export interface ProvenanceResultat {
  zone: { id: string; revision: number };
  couche: { id: string; version: string; empreinte: string };
  sourceId: string | null;
}
export type LectureResultat =
  | { etat: "disponible"; resultat: ResultatEtude; representation: RepresentationEtude; enregistreLe: string; provenance: ProvenanceResultat }
  | { etat: "indisponible"; motif: MotifRelectureResultat };

const demandeRelecture = z.strictObject({
  cartes: z.array(z.strictObject({ resultat: RevisionEtudeSchema, representation: RevisionEtudeSchema }))
    .min(1).max(MAX_CARTES_RECIT),
  mode: z.enum(["legere", "forte"]).default("legere"),
});

export interface LigneRelue {
  id: string; zone_id: string; zone_revision: number; couche_id: string; version_id: string; empreinte: string;
  resultat: ResultatEtude; representations: RepresentationEtude[]; enregistre_le: Date | string;
}

/**
 * Lignes de résultat d'une étude du compte (non archivée), avec leurs représentations ; partagée par la relecture
 * du récit et par la publication (ASP-L14b3). `verrou` pose FOR SHARE sur les résultats lus.
 */
export async function lignesResultats05(
  ex: Executeur, etude: string, utilisateur: string, identifiants: readonly string[], verrou = false,
): Promise<LigneRelue[]> {
  const uuid = z.uuid();
  const ids = [...new Set(identifiants.filter(x => uuid.safeParse(x).success))];
  if (ids.length === 0) return [];
  return requete<LigneRelue>(`
    SELECT r.id, r.zone_id, r.zone_revision, r.couche_id, r.version_id, r.empreinte, r.resultat, r.enregistre_le,
      COALESCE((SELECT jsonb_agg(p.representation ORDER BY p.enregistre_le, p.id)
        FROM studio05_representations p WHERE p.resultat_id = r.id), '[]'::jsonb) AS representations
      FROM studio05_resultats r JOIN studio05_etudes e ON e.id = r.etude_id
     WHERE r.etude_id = $1 AND r.id = ANY($2::uuid[]) AND e.utilisateur_id = $3 AND NOT e.archivee
     ${verrou ? "FOR SHARE OF r" : ""}`, [etude, ids, utilisateur], ex);
}

/** Tolérance de la définition L05 : relative au dénominateur, comme qualifierRatio (revue L15, P3-1). */
const toleranceM2 = (denominateur: number) =>
  Math.max(definitionRatioSpatial.toleranceM2, denominateur * Number.EPSILON * 16);

/** Relecture d'une carte « résultat » ; exportée pour la publication (ASP-L14b3), qui la fait en mode fort. */
export async function relireResultat05(
  ex: Executeur, utilisateur: string, espace: string | null, ligne: LigneRelue | undefined,
  representationDemandee: { id: string; revision: string }, forte: boolean,
): Promise<LectureResultat> {
  const representation = ligne?.representations.find(p =>
    p.representation.id === representationDemandee.id && p.representation.revision === representationDemandee.revision);
  if (!ligne || !representation) return { etat: "indisponible", motif: "absent" };
  if (!espace) return { etat: "indisponible", motif: "indisponible" };

  const [zone] = await requete<{ revision: number; revision_geometrie: number | null }>(
    "SELECT revision, revision_geometrie FROM geodata_zones WHERE id = $1 AND espace_id = $2 AND nature = 'zone' AND etat = 'active'",
    [ligne.zone_id, espace], ex);
  if (!zone) return { etat: "indisponible", motif: "indisponible" };
  // Migration 0183 : une zone seulement renommée garde le contour mesuré.
  if (!memeContour(zone, ligne.zone_revision)) return { etat: "indisponible", motif: "zone_divergente" };

  const couche = await coucheConsultable(espace, ligne.couche_id, ex);
  if (!couche) return { etat: "indisponible", motif: "indisponible" };
  if (couche["version_id"] !== ligne.version_id || couche["empreinte"] !== ligne.empreinte) {
    return { etat: "indisponible", motif: "empreinte_divergente" };
  }
  const droits = lireDroits(couche["droits"]);
  if (!verifierUsage(droits, "consultation").ok || !verifierUsage(droits, "calcul").ok) {
    return { etat: "indisponible", motif: "indisponible" };
  }

  if (forte) {
    const enregistree = mesureDuResultat(ligne.resultat);
    const calcul = await calculerRatioSpatial(ex, utilisateur, {
      zoneId: ligne.zone_id, revisionZone: zone.revision, coucheId: ligne.couche_id,
      versionId: ligne.version_id, empreinte: ligne.empreinte,
    });
    if (calcul.statut !== 200) return { etat: "indisponible", motif: "indisponible" };
    const refaite = calcul.valeur.resultat;
    if (!enregistree || refaite.etat !== "mesure"
      || Math.abs(refaite.denominateurM2 - enregistree.denominateurM2) > toleranceM2(enregistree.denominateurM2)
      || Math.abs(refaite.numerateurM2 - enregistree.numerateurM2) > toleranceM2(enregistree.denominateurM2)
      || Math.abs(refaite.pourcentage - enregistree.pourcentage)
        > 100 * toleranceM2(enregistree.denominateurM2) / enregistree.denominateurM2) {
      return { etat: "indisponible", motif: "preuve_alteree" };
    }
  }
  return {
    etat: "disponible", resultat: ligne.resultat, representation,
    enregistreLe: new Date(ligne.enregistre_le).toISOString(),
    provenance: {
      zone: { id: ligne.zone_id, revision: ligne.zone_revision },
      couche: { id: ligne.couche_id, version: ligne.version_id, empreinte: ligne.empreinte },
      sourceId: typeof couche["source_id"] === "string" ? couche["source_id"] : null,
    },
  };
}

studio05ResultatsRouter.post("/:id/resultats/relecture", async (req, res) => {
  const { id } = req.params;
  if (!idValide(id)) return introuvable(res);
  const entree = demandeRelecture.safeParse(req.body);
  if (!entree.success) return erreur(res, 400, "invalid_input", "Cartes de résultat invalides.");
  const { cartes, mode } = entree.data;
  const utilisateur = req.user!.id;

  const lectures = await transaction(async ex => {
    const lignes = await lignesResultats05(ex, id, utilisateur, cartes.map(c => c.resultat.id));
    const parId = new Map(lignes.map(l => [l.id, l]));
    const [espace] = await requete<{ id: string }>(
      "SELECT id FROM geodata_espaces WHERE proprietaire_id = $1 AND type = 'personnel' AND etat = 'actif'",
      [utilisateur], ex);
    const sortie: LectureResultat[] = [];
    for (const carte of cartes) {
      const ligne = carte.resultat.revision === "1" ? parId.get(carte.resultat.id) : undefined;
      sortie.push(await relireResultat05(ex, utilisateur, espace?.id ?? null, ligne, carte.representation, mode === "forte"));
    }
    return sortie;
  }, "lecture-coherente");
  res.json({ lectures });
});
