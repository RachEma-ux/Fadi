import { Router, type Response } from "express";
import { z } from "zod";
import {
  avecContextesGeoData,
  avecLimiteEmprise,
  CONTRAINTES_MAX,
  CRITERES_MAX,
  IntentionComparaisonSchema,
  etatLimiteEtude,
  lireConfigurationStudio05,
  RevisionEtudeSchema,
  sansEstimationRemplacee,
  SaisieLimiteEmpriseSchema,
  selectionDuContexteStudio05,
  SelectionContexteStudio05Schema,
  SiteContextSchema,
  type ApercuVariantes,
  type ConfigurationStudio05,
  type MotifUniteParcelle,
  type IntentionComparaison,
  type LimiteEmprise,
  type RevisionEtude,
  type SaisieLimiteEmprise,
  type SelectionContexteStudio05,
} from "@parcours/domain-model";
import { erreur, introuvable, requete, transaction, type Executeur } from "../lib/geodata/acces.js";
import {
  SceauComparaisonStudio05Schema,
  relireComparaisonStudio05,
  scellerComparaisonStudio05,
  type SceauComparaisonStudio05,
} from "../lib/studio05-comparaison.js";
import { couplesReferenceSite, verifierSources } from "../lib/studio05-reference.js";
import { lireApercuVariantes } from "../lib/studio05-apercu-variantes.js";
import { conserverContours } from "../lib/studio05-contours.js";
import { autoriteVariantesStudio05, zoneEtudeStudio05 } from "../lib/studio05-autorite-variantes.js";
import {
  contexteSansOriginePrivee, estimationRetiree05, estimationRevision05, motifContexteStudio05,
  nomsContexteStudio05, resoudreContexteStudio05, sansEstimation,
} from "../lib/studio05-contexte.js";
import { reglementsRemplaces } from "../lib/studio05-clauses.js";
import { composerLimite, decisionsLimiteEtude, fichierDuDocument, limiteDe, limiteServie, projetPermis05 } from "../lib/studio05-limite-emprise.js";
import { transmissionApprouvee05 } from "../lib/studio05-transmission-approuvee.js";
import { requireAuth } from "../middleware/require-auth.js";
import { scenariosEtudesStudio05 } from "./analyse-sites-scenarios.js";

export const studio05Router = Router();
studio05Router.use((_req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
});
studio05Router.use(requireAuth);
// ASP-L11 : reçus de scénarios Sandbox et Dessin d’une révision enregistrée (/:id/scenarios).
studio05Router.use(scenariosEtudesStudio05);

const autoriteVariantes = autoriteVariantesStudio05();
const schemaRevisionComparaison = "studio05-revision-comparaison/1";
const configuration = z.custom<ConfigurationStudio05>(value => {
  try {
    const brouillon = lireConfigurationStudio05(value);
    return !Object.hasOwn(brouillon, "comparaison") && !Object.hasOwn(brouillon, "schemaBrouillon");
  } catch {
    return false;
  }
});
const sources = z.array(RevisionEtudeSchema)
  .refine(refs => new Set(refs.map(ref => ref.id)).size === refs.length)
  .default([]);
const revisionPositive = z.int().positive().max(2147483647);
const selectionContexte = SelectionContexteStudio05Schema.nullable().optional();
const intentionComparaison = IntentionComparaisonSchema.nullable().optional();
/** Motif d'une comparaison trop longue à enregistrer, ou `null`. */
const comparaisonTropLongue = (intention: IntentionComparaison | null | undefined): string | null =>
  !intention || (intention.criteres.length <= CRITERES_MAX && intention.contraintes.length <= CONTRAINTES_MAX) ? null
    : `Une étude compare au plus ${CRITERES_MAX} critères et ${CONTRAINTES_MAX} contraintes.`;
const creation = z.strictObject({
  creationId: z.uuid(), configuration, sources, selectionContexte, comparaison: intentionComparaison,
});
const modification = z.strictObject({
  requestId: z.uuid(),
  expectedRevision: revisionPositive,
  configuration,
  sources,
  selectionContexte,
  comparaison: intentionComparaison,
  // X-229 : absente, la limite de la révision précédente est gardée ; `null`, elle est retirée.
  limiteEmprise: SaisieLimiteEmpriseSchema.nullable().optional(),
});
const revisionChemin = z.string().regex(/^[1-9]\d{0,9}$/)
  .transform(Number).pipe(revisionPositive);
const idValide = (id: string) => /^[1-9]\d{0,17}$/.test(id);

interface RevisionStockee {
  id: string;
  revision: number;
  configuration: unknown;
  sources: RevisionEtude[];
}

export interface ContenuRevision {
  configuration: ConfigurationStudio05;
  sources: readonly RevisionEtude[];
}

/** Configuration d'une révision enregistrée, scellée par une comparaison (ASP-L12) ou non : seule lecture à employer sur `studio05_etudes_versions`. */
export function lireConfigurationStockee(raw: unknown): {
  configuration: ConfigurationStudio05;
  comparaison: SceauComparaisonStudio05 | null;
} {
  if (typeof raw === "object" && raw !== null && "schema" in raw && raw.schema === schemaRevisionComparaison) {
    const { schema: _schema, schemaBrouillon, comparaison, ...brouillon } = raw as Record<string, unknown>;
    return {
      configuration: lireConfigurationStudio05({ ...brouillon, schema: schemaBrouillon }),
      comparaison: SceauComparaisonStudio05Schema.parse(comparaison),
    };
  }
  // Les anciens brouillons acceptaient des clés libres. Aucun champ de ce format n'atteste un sceau L12.
  const ancien = lireConfigurationStudio05(raw) as ConfigurationStudio05 & {
    comparaison?: unknown;
    schemaBrouillon?: unknown;
  };
  const { comparaison: _comparaison, schemaBrouillon: _schemaBrouillon, ...configuration } = ancien;
  return { configuration, comparaison: null };
}

function configurationSansContexte(configuration: ConfigurationStudio05): ConfigurationStudio05 {
  const { contexteSite: _contexte, ...reste } = configuration;
  return { ...reste, schema: "studio05-brouillon/1" };
}

const contexteHorsContrat = (configuration: ConfigurationStudio05) =>
  configuration.schema === "studio05-brouillon/1" && Object.hasOwn(configuration, "contexteSite");

export function selectionDeConfiguration(configuration: ConfigurationStudio05): SelectionContexteStudio05 | null {
  if (configuration.schema === "studio05-brouillon/1") return null;
  return selectionDuContexteStudio05(SiteContextSchema.parse(configuration.contexteSite));
}

async function contenuAvecContexte(
  ex: Executeur,
  utilisateur: string,
  contenu: ContenuRevision,
  selection: SelectionContexteStudio05 | null,
  retrait: boolean,
  usage: "consultation" | "stockage",
  /** Étude et révision que celle-ci remplace ; absente à la création. */
  base?: { etude: string; revision: number },
): Promise<ContenuRevision | null> {
  if (!selection) {
    return retrait || contenu.configuration.schema === "studio05-brouillon/2" || contexteHorsContrat(contenu.configuration)
      ? { configuration: configurationSansContexte(contenu.configuration), sources: contenu.sources }
      : contenu;
  }

  const resolu = await resoudreContexteStudio05(ex, utilisateur, selection, usage);
  if (!resolu) return null;
  const contexteSite = base && !selection.reprendreEstimation && resolu.perimetres.some(p => p.estimee)
    && await estimationRetiree05(ex, base.etude, base.revision, resolu.site.id) ? sansEstimation(resolu) : resolu;

  return {
    configuration: { ...contenu.configuration, schema: "studio05-brouillon/2", contexteSite },
    sources: contenu.sources,
  };
}

/**
 * Chaque déclaration et chaque couple de la référence de site doivent figurer dans les sources
 * de la révision avec la même empreinte : `verifierSources` les contrôle alors tous (stockage,
 * consultation, export).
 */
export function declarationsResolues(contenu: ContenuRevision): boolean {
  const empreintes = new Map(contenu.sources.map(source => [source.id, source.revision]));
  const site = couplesReferenceSite(contenu.configuration);
  return site !== null
    && contenu.configuration.references.every(ref => empreintes.get(ref.id) === ref.empreinte)
    && site.every(couple => empreintes.get(couple.id) === couple.revision);
}

async function ecrireRevision(
  ex: Executeur,
  utilisateur: string,
  id: string,
  revision: number,
  requestId: string,
  contenu: ContenuRevision,
  intention: IntentionComparaison | null,
): Promise<void> {
  const stockage = intention === null ? contenu.configuration : {
    ...contenu.configuration,
    schema: schemaRevisionComparaison,
    schemaBrouillon: contenu.configuration.schema,
    comparaison: await scellerComparaisonStudio05(ex, utilisateur, {
      etudeId: id, revision, configuration: contenu.configuration, sources: contenu.sources,
    }, intention, autoriteVariantes),
  };
  await ex.query(
    `INSERT INTO studio05_etudes_versions (etude_id, revision, requete_id, configuration, nombre_sources)
     VALUES ($1, $2, $3, $4::jsonb, $5)`,
    [id, revision, requestId, JSON.stringify(stockage), contenu.sources.length],
  );
  if (intention) {
    await conserverContours(ex, utilisateur, id,
      intention.variantes.map(({ scenario }) => ({ id: scenario.id, revision: Number(scenario.revision) })));
  }
  if (contenu.sources.length === 0) return;
  await ex.query(
    `INSERT INTO studio05_etudes_sources (etude_id, revision, position, version_id, empreinte)
     SELECT $1, $2, position, version_id, empreinte
       FROM unnest($3::text[], $4::text[]) WITH ORDINALITY AS s(version_id, empreinte, position)`,
    [id, revision, contenu.sources.map(ref => ref.id), contenu.sources.map(ref => ref.revision)],
  );
}

async function relireRequete(
  ex: Executeur,
  id: string,
  requestId: string,
  contenu: ContenuRevision,
  intention: IntentionComparaison | null,
): Promise<{ revision: number; identique: boolean } | undefined> {
  // Le rejeu compare les déclarations d'origine, sans recalculer la preuve déjà scellée.
  const [relecture] = await requete<{ revision: number; identique: boolean }>(`
    SELECT v.revision,
      (CASE WHEN v.configuration->>'schema' = $6
           THEN (v.configuration - 'comparaison' - 'schemaBrouillon')
                 || jsonb_build_object('schema', v.configuration->'schemaBrouillon')
           WHEN v.configuration->>'schema' = 'studio05-brouillon/1' THEN v.configuration - 'contexteSite' - 'comparaison' - 'schemaBrouillon'
           ELSE v.configuration - 'comparaison' - 'schemaBrouillon' END)::text = ($3::jsonb)::text
      AND (COALESCE((
        SELECT jsonb_agg(jsonb_build_object('id', s.version_id, 'revision', s.empreinte) ORDER BY s.position)
          FROM studio05_etudes_sources s WHERE s.etude_id = v.etude_id AND s.revision = v.revision
      ), '[]'::jsonb))::text = ($4::jsonb)::text
      AND (CASE WHEN v.configuration->>'schema' = $6
               THEN v.configuration->'comparaison'->'intention'
               ELSE 'null'::jsonb END)::text = ($5::jsonb)::text AS identique
      FROM studio05_etudes_versions v WHERE v.etude_id = $1 AND v.requete_id = $2`,
  [
    id, requestId, JSON.stringify(contenu.configuration), JSON.stringify(contenu.sources),
    JSON.stringify(intention), schemaRevisionComparaison,
  ], ex);
  return relecture;
}

type ResultatEcriture =
  | { statut: 200 | 201; id: string; revision: number }
  | { statut: 404 | 409 | 422; revision?: number; code?: "limit_document_unavailable" };

function sourceIndisponible(res: Response, motif?: MotifUniteParcelle): void {
  erreur(res, 422, "source_reference_unavailable", "Une référence de source n’est pas qualifiée pour cet usage.",
    motif ? { motif } : {});
}

function repondreEcriture(res: Response, resultat: ResultatEcriture): void {
  if ("id" in resultat) {
    res.status(resultat.statut).json({ id: resultat.id, revision: resultat.revision });
    return;
  }
  if (resultat.statut === 404) return introuvable(res);
  if (resultat.statut === 422 && resultat.code) {
    return erreur(res, 422, resultat.code, "Le document de la limite n’est pas un fichier que ce compte peut lire dans le projet de l’étude.");
  }
  if (resultat.statut === 422) return sourceIndisponible(res);
  erreur(res, 409, "revision_conflict", "La révision attendue ne correspond plus.",
    resultat.revision === undefined ? {} : { revision: resultat.revision });
}

studio05Router.get("/", async (req, res) => {
  const studies = await requete(`
    SELECT e.id, e.revision, v.configuration->'cadre'->>'nom' AS nom, v.enregistre_le
      FROM studio05_etudes e
      JOIN studio05_etudes_versions v ON v.etude_id = e.id AND v.revision = e.revision
     WHERE e.utilisateur_id = $1 AND NOT e.archivee
     ORDER BY e.id DESC`, [req.user!.id]);
  res.json({ studies });
});

studio05Router.post("/", async (req, res) => {
  const entree = creation.safeParse(req.body);
  if (!entree.success) return erreur(res, 400, "invalid_input", "Configuration d’étude invalide.");
  const tropLongue = comparaisonTropLongue(entree.data.comparaison);
  if (tropLongue) return erreur(res, 422, "comparison_too_large", tropLongue);
  const utilisateur = req.user!.id;
  // Une étude nouvelle n'est rattachée à aucun projet : elle ne porte pas de limite.
  const saisie = { ...entree.data, configuration: avecLimiteEmprise(entree.data.configuration, null) };
  const intention = saisie.comparaison ?? null;
  const resultat = await transaction<ResultatEcriture>(async ex => {
    if (!declarationsResolues(saisie) || !await verifierSources(ex, utilisateur, saisie.sources, "stockage")) {
      return { statut: 422 };
    }
    const contenu = await contenuAvecContexte(
      ex, utilisateur, saisie, saisie.selectionContexte ?? null, saisie.selectionContexte === null, "stockage",
    );
    if (!contenu) return { statut: 422 };

    const [nouvelle] = await requete<{ id: string }>(`
      INSERT INTO studio05_etudes (utilisateur_id, revision, creation_id)
      VALUES ($1, 1, $2) ON CONFLICT (utilisateur_id, creation_id) DO NOTHING RETURNING id`,
    [utilisateur, saisie.creationId], ex);
    if (nouvelle) {
      await ecrireRevision(ex, utilisateur, nouvelle.id, 1, saisie.creationId, contenu, intention);
      return { statut: 201, id: nouvelle.id, revision: 1 };
    }
    const [existante] = await requete<{ id: string }>(
      "SELECT id FROM studio05_etudes WHERE utilisateur_id = $1 AND creation_id = $2 AND NOT archivee",
      [utilisateur, saisie.creationId], ex,
    );
    if (!existante) return { statut: 409 };
    const precedente = await relireRequete(ex, existante.id, saisie.creationId, contenu, intention);
    return precedente?.identique ? { statut: 200, id: existante.id, revision: precedente.revision } : { statut: 409 };
  });
  repondreEcriture(res, resultat);
});

/**
 * T12-5b · jeux de contexte GeoData retenus par l'étude : le nom d'un jeu est privé à son propriétaire. À l'export, le
 * champ part entier (le fichier peut être transmis) ; en consultation, le nom d'un jeu absent de l'espace du lecteur est
 * retiré par le serveur (l'écran dit alors « Jeu de contexte non accessible »). Pur, testé sans base.
 */
export function occulterContextesGeoData(configuration: ConfigurationStudio05, lisibles: ReadonlySet<string> | null): ConfigurationStudio05 {
  if (!configuration.contextesGeoData) return configuration;
  if (lisibles === null) return avecContextesGeoData(configuration, []);
  return avecContextesGeoData(configuration, configuration.contextesGeoData.map(({ nom, ...j }) => (lisibles.has(j.jeuId) && nom !== undefined ? { ...j, nom } : j)));
}

/** Jeux retenus qui sont dans l'espace personnel du lecteur (sans créer d'espace). */
async function jeuxLisibles(ex: Executeur, utilisateur: string, configuration: ConfigurationStudio05): Promise<Set<string>> {
  const ids = (configuration.contextesGeoData ?? []).map(j => j.jeuId);
  if (!ids.length) return new Set();
  const lignes = await requete<{ id: string }>(`
    SELECT j.id FROM geodata_jeux_contexte j JOIN geodata_espaces e ON e.id = j.espace_id
     WHERE j.id = ANY($1::uuid[]) AND e.proprietaire_id = $2 AND e.type = 'personnel'`, [ids, utilisateur], ex);
  return new Set(lignes.map(l => l.id));
}

/** Même limite que celle que la demande avait déjà enregistrée : le document peut avoir quitté le projet depuis. */
const limiteRejouee = (enregistree: LimiteEmprise | null, s: SaisieLimiteEmprise): LimiteEmprise | null =>
  enregistree && enregistree.valeurM2 === s.valeurM2 && enregistree.reference === s.reference && enregistree.dateDocument === s.dateDocument ? enregistree : null;

/** Révision relue avec les droits courants du compte : contexte, sources et comparaison. `null` : la dernière. */
async function lireRevision(
  ex: Executeur, utilisateur: string, id: string, revision: number | null, usage: "consultation" | "export",
) {
  const [ligne] = await requete<RevisionStockee>(`
    SELECT e.id, v.revision, v.configuration,
      COALESCE((
        SELECT jsonb_agg(jsonb_build_object('id', s.version_id, 'revision', s.empreinte) ORDER BY s.position)
          FROM studio05_etudes_sources s WHERE s.etude_id = v.etude_id AND s.revision = v.revision
      ), '[]'::jsonb) AS sources
      FROM studio05_etudes e
      JOIN studio05_etudes_versions v ON v.etude_id = e.id AND v.revision = COALESCE($3::integer, e.revision)
     WHERE e.id = $1 AND e.utilisateur_id = $2 AND NOT e.archivee`,
  [id, utilisateur, revision], ex);
  if (!ligne) return { statut: 404 as const };
  let stockee: ReturnType<typeof lireConfigurationStockee>;
  try {
    stockee = lireConfigurationStockee(ligne.configuration);
  } catch {
    return { statut: 422 as const, code: "invalid_stored_configuration" as const };
  }
  let configuration = stockee.configuration;
  if (!declarationsResolues({ configuration, sources: ligne.sources })
    || !await verifierSources(ex, utilisateur, ligne.sources, usage)) {
    return { statut: 422 as const, code: "source_reference_unavailable" as const };
  }
  configuration = occulterContextesGeoData(configuration,
    usage === "export" ? null : await jeuxLisibles(ex, utilisateur, configuration));
  const horsContrat = contexteHorsContrat(configuration);
  const ancienContexte = horsContrat ? SiteContextSchema.safeParse(configuration.contexteSite) : null;
  const ancienneSelection = ancienContexte?.success
    ? SelectionContexteStudio05Schema.safeParse(selectionDuContexteStudio05(ancienContexte.data))
    : null;
  const selection = ancienneSelection?.success ? ancienneSelection.data : selectionDeConfiguration(configuration);
  const exportAvecZones = !!selection && usage === "export" && selection.zones.length > 0;
  // Les zones restent non exportables. La parcelle doit néanmoins pouvoir qualifier le refus.
  const contexteCourant = selection && await resoudreContexteStudio05(
    ex, utilisateur, exportAvecZones ? { ...selection, zones: [] } : selection, usage,
  );
  const qualificationParcelle = contexteCourant?.qualificationParcelle;
  const estimation = usage === "consultation" && selection ? await estimationRevision05(ex, utilisateur, ligne.id, ligne.revision) : null;
  if (horsContrat) {
    // Le /1 n'a pas scellé de contexte vérifié. Seule la relecture du site peut qualifier sa restitution.
    if (usage === "export") {
      return {
        statut: 422 as const, code: "source_reference_unavailable" as const,
        ...(qualificationParcelle ? { motif: qualificationParcelle.motif } : {}),
      };
    }
    configuration = contexteCourant && qualificationParcelle
      ? { ...configuration, schema: "studio05-brouillon/2" as const, contexteSite: contexteCourant }
      : configurationSansContexte(configuration);
  } else if (selection && !contexteCourant) {
    if (usage === "export") return { statut: 422 as const, code: "source_reference_unavailable" as const };
    const motifContexte = await motifContexteStudio05(ex, utilisateur, selection);
    return {
      statut: 200 as const,
      ligne: {
        ...ligne,
        configuration: configurationSansContexte(configuration),
        contexteIndisponible: true,
        ...(motifContexte ? { motifContexte } : {}),
        ...(estimation ? { estimation } : {}),
        ...(stockee.comparaison !== null
          ? { comparaison: { etat: "non_evaluee", motif: "droit_indisponible" } }
          : {}),
      },
    };
  }
  const archive = configuration.contexteSite;
  if (!horsContrat && qualificationParcelle && archive && configuration.schema === "studio05-brouillon/2") {
    const parcelles = archive.perimetres.filter(perimetre => perimetre.role === "parcelle-juridique");
    if (parcelles.length > 0) {
      if (usage === "export") {
        return { statut: 422 as const, code: "source_reference_unavailable" as const, motif: qualificationParcelle.motif };
      }
      const crsRetires = parcelles.flatMap(({ repere }) => repere.type === "cadastral" ? [repere.crs] : []);
      // La consultation retire les dérivations contredites de la copie retournée.
      configuration = { ...configuration, contexteSite: {
        ...archive,
        qualificationParcelle,
        perimetres: archive.perimetres.filter(perimetre => perimetre.role !== "parcelle-juridique"),
        transformations: archive.transformations.filter(({ depuis, vers }) => [depuis, vers].every(repere =>
          repere.type !== "cadastral" || !crsRetires.includes(repere.crs))),
      } };
    }
  }
  if (exportAvecZones) return { statut: 422 as const, code: "source_reference_unavailable" as const };
  const comparaison = stockee.comparaison && await relireComparaisonStudio05(ex, utilisateur, stockee.comparaison, usage, autoriteVariantes);
  // STU-297 : un classement fondé sur un règlement remplacé se consulte, marqué à revoir ; il ne s'exporte pas.
  const remplaces = comparaison && "format" in comparaison ? await reglementsRemplaces(ex, utilisateur, comparaison.intention) : [];
  const projectionComparaison = comparaison === null ? {}
    : usage === "export" && remplaces.length ? { comparaison: { etat: "non_evaluee", motif: "droit_indisponible" } }
    : { comparaison, ...(remplaces.length ? { reglementsRemplaces: remplaces } : {}) };
  // Revue G2 : l'export ne porte que la nature de l'origine d'un périmètre, jamais le site privé d'où il vient.
  // STU-671 : une révision d'avant la règle peut porter l'estimation à côté de la donnée réelle ; elle n'est plus lue.
  const contexteLu = configuration.contexteSite && sansEstimationRemplacee(configuration.contexteSite);
  const configurationLue = contexteLu
    ? { ...configuration, contexteSite: usage === "export" ? contexteSansOriginePrivee(contexteLu) : contexteLu }
    : configuration;
  // Consultation par le propriétaire : noms du site et des zones pour l'aperçu, hors configuration (jamais stockés).
  const nomsContexte = usage === "consultation" && configuration.contexteSite
    ? { nomsContexte: await nomsContexteStudio05(ex, utilisateur, SiteContextSchema.parse(configuration.contexteSite)) }
    : {};
  return { statut: 200 as const, ligne: { ...ligne, configuration: configurationLue, ...projectionComparaison, ...nomsContexte, ...(estimation ? { estimation } : {}) } };
}

async function lireEtude(
  res: Response,
  utilisateur: string,
  id: string,
  version: string | undefined,
  usage: "consultation" | "export",
): Promise<void> {
  if (!idValide(id)) return introuvable(res);
  const demandee = version === undefined ? null : revisionChemin.safeParse(version);
  if (demandee && !demandee.success) return introuvable(res);
  const revision = demandee?.success ? demandee.data : null;
  const lecture = await transaction(ex => lireRevision(ex, utilisateur, id, revision, usage));
  if (lecture.statut === 404) return introuvable(res);
  if (lecture.statut === 422) {
    if (lecture.code === "invalid_stored_configuration") {
      return erreur(res, 422, lecture.code, "Configuration d’étude enregistrée invalide.");
    }
    return sourceIndisponible(res, lecture.motif);
  }
  // Le nom du document de la limite suit le droit d'export du projet, relu ici.
  const { limiteEmprise } = lecture.ligne.configuration;
  const [e] = limiteEmprise ? await requete<{ projet_id: string | null }>("SELECT projet_id FROM studio05_etudes WHERE id = $1", [id]) : [];
  res.json({ ...lecture.ligne, configuration: await limiteServie(lecture.ligne.configuration, e?.projet_id ?? null, utilisateur) });
}

studio05Router.get("/:id", async (req, res) => {
  await lireEtude(res, req.user!.id, req.params.id, undefined, "consultation");
});
studio05Router.get("/:id/versions/:revision", async (req, res) => {
  await lireEtude(res, req.user!.id, req.params.id, req.params.revision, "consultation");
});
/**
 * Aperçu géométrique des variantes, avec les droits exacts de la comparaison. Réponse à part : ni la révision, ni son
 * export, ni une publication ne le portent.
 */
studio05Router.get("/:id/versions/:revision/apercu-variantes", async (req, res) => {
  const { id } = req.params;
  const revision = revisionChemin.safeParse(req.params.revision);
  if (!idValide(id) || !revision.success) return introuvable(res);
  const utilisateur = req.user!.id;
  const apercu = await transaction<ApercuVariantes | null>(async ex => {
    const lecture = await lireRevision(ex, utilisateur, id, revision.data, "consultation");
    if (lecture.statut === 404) return null;
    const comparaison = lecture.statut === 200 && "comparaison" in lecture.ligne ? lecture.ligne.comparaison : undefined;
    if (lecture.statut !== 200 || !comparaison || !("format" in comparaison)) return { etat: "indisponible" };
    return lireApercuVariantes(ex, utilisateur, id, zoneEtudeStudio05(lecture.ligne.configuration), comparaison.intention);
  });
  if (!apercu) return introuvable(res);
  res.json(apercu);
});
/**
 * X-229 · limite d'emprise au sol d'une révision : ce qu'elle déclare, son état et les fichiers du projet qui peuvent la
 * porter. Les fichiers ne sont nommés qu'à un compte qui peut les ouvrir (droit d'export du projet).
 */
studio05Router.get("/:id/versions/:revision/limite-emprise", async (req, res) => {
  const { id } = req.params;
  const revision = revisionChemin.safeParse(req.params.revision);
  if (!idValide(id) || !revision.success) return introuvable(res);
  const utilisateur = req.user!.id;
  const [e] = await requete<{ projet_id: string | null; limite: unknown }>(`
    SELECT e.projet_id, v.configuration->'limiteEmprise' AS limite
      FROM studio05_etudes e JOIN studio05_etudes_versions v ON v.etude_id = e.id AND v.revision = $3
     WHERE e.id = $1 AND e.utilisateur_id = $2 AND NOT e.archivee`, [id, utilisateur, revision.data]);
  if (!e) return introuvable(res);
  const limite = limiteDe(e.limite);
  const projet = e.projet_id;
  if (projet === null || !await projetPermis05(projet, utilisateur, "export")) {
    return res.json({ rattachee: projet !== null, lisible: false, fichiers: [], limite: null, etat: "vide", motif: null });
  }
  const fichiers = await requete<{ id: string; nom: string }>(
    "SELECT id, name AS nom FROM step_files WHERE project_id = $1 ORDER BY step_number, added_at, id", [projet]);
  const document = limite && await fichierDuDocument(projet, limite.document.empreinte);
  const etat = etatLimiteEtude(limite, limite ? await decisionsLimiteEtude(id) : [], document !== null);
  res.json({
    rattachee: true, lisible: true, fichiers,
    limite: limite && {
      valeurM2: limite.valeurM2, fichier: document?.id ?? null, documentNom: limite.document.nom,
      reference: limite.reference, dateDocument: limite.dateDocument,
    },
    etat: etat.etat, motif: "motif" in etat ? etat.motif : null,
  });
});
studio05Router.get("/:id/versions/:revision/export", async (req, res) => {
  await lireEtude(res, req.user!.id, req.params.id, req.params.revision, "export");
});

studio05Router.put("/:id", async (req, res) => {
  const { id } = req.params;
  if (!idValide(id)) return introuvable(res);
  const entree = modification.safeParse(req.body);
  if (!entree.success) return erreur(res, 400, "invalid_input", "Configuration ou révision d’étude invalide.");
  const tropLongue = comparaisonTropLongue(entree.data.comparaison);
  if (tropLongue) return erreur(res, 422, "comparison_too_large", tropLongue);
  const utilisateur = req.user!.id;
  const saisie = entree.data;
  const resultat = await transaction<ResultatEcriture>(async ex => {
    const [tete] = await requete<{ revision: number; projet_id: string | null }>(
      "SELECT revision, projet_id FROM studio05_etudes WHERE id = $1 AND utilisateur_id = $2 AND NOT archivee FOR UPDATE",
      [id, utilisateur], ex,
    );
    if (!tete) return { statut: 404 };
    if (!declarationsResolues(saisie)) return { statut: 422 };

    const [rejeu] = await requete<{ revision: number }>(
      "SELECT revision FROM studio05_etudes_versions WHERE etude_id = $1 AND requete_id = $2",
      [id, saisie.requestId], ex,
    );
    if (rejeu ? rejeu.revision !== saisie.expectedRevision + 1
      : tete.revision !== saisie.expectedRevision || tete.revision === 2147483647) {
      return { statut: 409, revision: tete.revision };
    }

    let selection = saisie.selectionContexte;
    let intention = saisie.comparaison;
    if (selection === undefined || intention === undefined) {
      const [depart] = await requete<{ configuration: unknown }>(
        "SELECT configuration FROM studio05_etudes_versions WHERE etude_id = $1 AND revision = $2",
        [id, saisie.expectedRevision], ex,
      );
      if (!depart) return { statut: 409, revision: tete.revision };
      try {
        const stockee = lireConfigurationStockee(depart.configuration);
        if (selection === undefined) selection = selectionDeConfiguration(stockee.configuration);
        if (intention === undefined) intention = stockee.comparaison?.intention ?? null;
      } catch {
        return { statut: 422 };
      }
    }

    // La limite n'est jamais prise dans la configuration reçue : seul le serveur nomme et reconnaît son document.
    let limite: LimiteEmprise | null = null;
    if (saisie.limiteEmprise !== null) {
      const [lue] = await requete<{ limite: unknown }>(
        "SELECT configuration->'limiteEmprise' AS limite FROM studio05_etudes_versions WHERE etude_id = $1 AND revision = $2",
        [id, rejeu ? rejeu.revision : tete.revision], ex);
      const enregistree = limiteDe(lue?.limite);
      limite = saisie.limiteEmprise === undefined ? enregistree
        : (rejeu ? limiteRejouee(enregistree, saisie.limiteEmprise) : null)
          ?? await composerLimite(ex, utilisateur, tete.projet_id, saisie.limiteEmprise);
      if (saisie.limiteEmprise && !limite) return { statut: 422, code: "limit_document_unavailable" };
    }

    const usage = rejeu ? "consultation" : "stockage";
    const contenu = await contenuAvecContexte(
      ex, utilisateur, { ...saisie, configuration: avecLimiteEmprise(saisie.configuration, limite) }, selection, saisie.selectionContexte === null, usage,
      { etude: id, revision: saisie.expectedRevision },
    );
    if (!contenu) return { statut: 422 };

    if (rejeu) {
      const precedente = await relireRequete(ex, id, saisie.requestId, contenu, intention);
      if (!precedente?.identique) return { statut: 409, revision: tete.revision };
    }
    if (!await verifierSources(ex, utilisateur, contenu.sources, usage)) return { statut: 422 };
    if (rejeu) return { statut: 200, id, revision: rejeu.revision };

    const revision = tete.revision + 1;
    await ecrireRevision(ex, utilisateur, id, revision, saisie.requestId, contenu, intention);
    await ex.query("UPDATE studio05_etudes SET revision = $2 WHERE id = $1", [id, revision]);
    return { statut: 200, id, revision };
  });
  repondreEcriture(res, resultat);
});

studio05Router.post("/:id/archive", async (req, res) => {
  const { id } = req.params;
  if (!idValide(id)) return introuvable(res);
  const entree = z.strictObject({ expectedRevision: revisionPositive }).safeParse(req.body);
  if (!entree.success) return erreur(res, 400, "invalid_input", "Révision d’étude invalide.");
  const utilisateur = req.user!.id;
  const resultat = await transaction(async ex => {
    const [tete] = await requete<{ revision: number; archivee: boolean }>(
      "SELECT revision, archivee FROM studio05_etudes WHERE id = $1 AND utilisateur_id = $2 FOR UPDATE",
      [id, utilisateur], ex,
    );
    if (!tete) return { statut: 404 as const };
    if (tete.revision !== entree.data.expectedRevision) return { statut: 409 as const, revision: tete.revision };
    // ASP-L14b2 : une étude dont une publication est transmise au Parcours (décision K5 approuvée) ne s'archive pas.
    if (!tete.archivee && await transmissionApprouvee05(ex, id)) return { statut: 422 as const };
    if (!tete.archivee) await ex.query("UPDATE studio05_etudes SET archivee = true WHERE id = $1", [id]);
    return { statut: 204 as const };
  });
  if (resultat.statut === 404) return introuvable(res);
  if (resultat.statut === 409) return repondreEcriture(res, resultat);
  if (resultat.statut === 422) {
    return erreur(res, 422, "transmission_approved", "Une publication de cette étude est transmise au Parcours : la décision doit être retirée avant l’archivage.");
  }
  res.sendStatus(204);
});
