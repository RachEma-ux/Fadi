import { Router, type Response } from "express";
import { z } from "zod";
import {
  lireConfigurationStudio05,
  RevisionEtudeSchema,
  selectionDuContexteStudio05,
  SelectionContexteStudio05Schema,
  SiteContextSchema,
  type ConfigurationStudio05,
  type MotifUniteParcelle,
  type RevisionEtude,
  type SelectionContexteStudio05,
} from "@parcours/domain-model";
import { lireDroits, lireReferenceSiteCompatible, verifierUsage, type Usage } from "@parcours/geodata-model";
import { erreur, introuvable, requete, transaction, type Executeur } from "../lib/geodata/acces.js";
import { sourcesProvisoiresAdmises } from "../lib/geodata/provisoires.js";
import { resoudreContexteStudio05 } from "../lib/studio05-contexte.js";
import { requireAuth } from "../middleware/require-auth.js";

export const studio05Router = Router();
studio05Router.use((_req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
});
studio05Router.use(requireAuth);

const configuration = z.custom<ConfigurationStudio05>(value => {
  try {
    lireConfigurationStudio05(value);
    return true;
  } catch {
    return false;
  }
});
const sources = z.array(RevisionEtudeSchema)
  .refine(refs => new Set(refs.map(ref => ref.id)).size === refs.length)
  .default([]);
const revisionPositive = z.int().positive().max(2147483647);
const selectionContexte = SelectionContexteStudio05Schema.nullable().optional();
const creation = z.strictObject({ creationId: z.uuid(), configuration, sources, selectionContexte });
const modification = z.strictObject({
  requestId: z.uuid(),
  expectedRevision: revisionPositive,
  configuration,
  sources,
  selectionContexte,
});
const revisionChemin = z.string().regex(/^[1-9]\d{0,9}$/)
  .transform(Number).pipe(revisionPositive);
const idValide = (id: string) => /^[1-9]\d{0,17}$/.test(id);

interface RevisionStockee {
  id: string;
  revision: number;
  configuration: ConfigurationStudio05;
  sources: RevisionEtude[];
}

interface ContenuRevision {
  configuration: ConfigurationStudio05;
  sources: readonly RevisionEtude[];
}

function configurationSansContexte(configuration: ConfigurationStudio05): ConfigurationStudio05 {
  const { contexteSite: _contexte, ...reste } = configuration;
  return { ...reste, schema: "studio05-brouillon/1" };
}

const contexteHorsContrat = (configuration: ConfigurationStudio05) =>
  configuration.schema === "studio05-brouillon/1" && Object.hasOwn(configuration, "contexteSite");

function selectionDeConfiguration(configuration: ConfigurationStudio05): SelectionContexteStudio05 | null {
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
): Promise<ContenuRevision | null> {
  if (!selection) {
    return retrait || contenu.configuration.schema === "studio05-brouillon/2" || contexteHorsContrat(contenu.configuration)
      ? { configuration: configurationSansContexte(contenu.configuration), sources: contenu.sources }
      : contenu;
  }

  const contexteSite = await resoudreContexteStudio05(ex, utilisateur, selection, usage);
  if (!contexteSite) return null;

  return {
    configuration: { ...contenu.configuration, schema: "studio05-brouillon/2", contexteSite },
    sources: contenu.sources,
  };
}

/**
 * Couples (version, empreinte) lus par la référence de site reprise dans la configuration :
 * lectures du registre et, en /2, sources des périmètres. `null` si la structure est invalide.
 */
function couplesReferenceSite(configuration: ConfigurationStudio05): RevisionEtude[] | null {
  const brut = (configuration as ConfigurationStudio05 & { referenceSite?: unknown }).referenceSite;
  if (brut === undefined) return [];
  try {
    const reference = lireReferenceSiteCompatible(brut);
    const lecture = reference.format === "geodata.reference-site/1" ? reference : reference.lecture;
    const couples = lecture.lectures.map(lue => ({ id: lue.versionId, revision: lue.empreinteVersion }));
    if (reference.format === "geodata.reference-site/2") {
      couples.push(...reference.perimetres.map(perimetre => RevisionEtudeSchema.parse(perimetre.source)));
    }
    return couples;
  } catch {
    return null;
  }
}

/**
 * Chaque déclaration et chaque couple de la référence de site doivent figurer dans les sources
 * de la révision avec la même empreinte : `verifierSources` les contrôle alors tous (stockage,
 * consultation, export).
 */
function declarationsResolues(contenu: ContenuRevision): boolean {
  const empreintes = new Map(contenu.sources.map(source => [source.id, source.revision]));
  const site = couplesReferenceSite(contenu.configuration);
  return site !== null
    && contenu.configuration.references.every(ref => empreintes.get(ref.id) === ref.empreinte)
    && site.every(couple => empreintes.get(couple.id) === couple.revision);
}

/**
 * Les identifiants sont ceux des versions du registre GeoData et leur révision est
 * l'empreinte reçue. La lecture reprend l'autorité du registre sans écrire de source.
 */
async function verifierSources(
  ex: Executeur,
  utilisateur: string,
  references: readonly RevisionEtude[],
  usage: Usage,
): Promise<boolean> {
  if (references.length === 0) return true;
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
            AND p.statut NOT IN ('active', 'autorisee')
       )
     ORDER BY v.id
     FOR SHARE OF v`, [references.map(ref => ref.id), utilisateur, sourcesProvisoiresAdmises()], ex);
  const parId = new Map(versions.map(version => [version.id, version]));
  return references.every(ref => {
    const version = parId.get(ref.id);
    return version !== undefined && version.empreinte === ref.revision
      && verifierUsage(lireDroits(version.droits), usage).ok;
  });
}

async function ecrireRevision(
  ex: Executeur,
  id: string,
  revision: number,
  requestId: string,
  contenu: ContenuRevision,
): Promise<void> {
  await ex.query(
    `INSERT INTO studio05_etudes_versions (etude_id, revision, requete_id, configuration, nombre_sources)
     VALUES ($1, $2, $3, $4::jsonb, $5)`,
    [id, revision, requestId, JSON.stringify(contenu.configuration), contenu.sources.length],
  );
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
): Promise<{ revision: number; identique: boolean } | undefined> {
  const [relecture] = await requete<{ revision: number; identique: boolean }>(`
    SELECT v.revision,
      (CASE v.configuration->>'schema'
        WHEN 'studio05-brouillon/1' THEN v.configuration - 'contexteSite'
        ELSE v.configuration
      END) = $3::jsonb
      AND COALESCE((
        SELECT jsonb_agg(jsonb_build_object('id', s.version_id, 'revision', s.empreinte) ORDER BY s.position)
          FROM studio05_etudes_sources s WHERE s.etude_id = v.etude_id AND s.revision = v.revision
      ), '[]'::jsonb) = $4::jsonb AS identique
      FROM studio05_etudes_versions v WHERE v.etude_id = $1 AND v.requete_id = $2`,
  [id, requestId, JSON.stringify(contenu.configuration), JSON.stringify(contenu.sources)], ex);
  return relecture;
}

type ResultatEcriture =
  | { statut: 200 | 201; id: string; revision: number }
  | { statut: 404 | 409 | 422; revision?: number };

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
  const utilisateur = req.user!.id;
  const saisie = entree.data;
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
      await ecrireRevision(ex, nouvelle.id, 1, saisie.creationId, contenu);
      return { statut: 201, id: nouvelle.id, revision: 1 };
    }
    const [existante] = await requete<{ id: string }>(
      "SELECT id FROM studio05_etudes WHERE utilisateur_id = $1 AND creation_id = $2 AND NOT archivee",
      [utilisateur, saisie.creationId], ex,
    );
    if (!existante) return { statut: 409 };
    const precedente = await relireRequete(ex, existante.id, saisie.creationId, contenu);
    return precedente?.identique ? { statut: 200, id: existante.id, revision: precedente.revision } : { statut: 409 };
  });
  repondreEcriture(res, resultat);
});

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
  const lecture = await transaction(async ex => {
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
    try {
      lireConfigurationStudio05(ligne.configuration);
    } catch {
      return { statut: 422 as const, code: "invalid_stored_configuration" as const };
    }
    if (!declarationsResolues(ligne) || !await verifierSources(ex, utilisateur, ligne.sources, usage)) {
      return { statut: 422 as const, code: "source_reference_unavailable" as const };
    }
    const horsContrat = contexteHorsContrat(ligne.configuration);
    const ancienContexte = horsContrat ? SiteContextSchema.safeParse(ligne.configuration.contexteSite) : null;
    const ancienneSelection = ancienContexte?.success
      ? SelectionContexteStudio05Schema.safeParse(selectionDuContexteStudio05(ancienContexte.data))
      : null;
    const selection = ancienneSelection?.success
      ? ancienneSelection.data
      : selectionDeConfiguration(ligne.configuration);
    const exportAvecZones = selection && usage === "export" && selection.zones.length > 0;
    // Les zones restent non exportables. La parcelle doit néanmoins pouvoir qualifier le refus.
    const contexteCourant = selection && await resoudreContexteStudio05(
      ex, utilisateur, exportAvecZones ? { ...selection, zones: [] } : selection, usage,
    );
    const qualificationParcelle = contexteCourant?.qualificationParcelle;
    if (horsContrat) {
      // Le /1 n'a pas scellé de contexte vérifié. Seule la relecture du site peut qualifier sa restitution.
      if (usage === "export") {
        return {
          statut: 422 as const, code: "source_reference_unavailable" as const,
          ...(qualificationParcelle ? { motif: qualificationParcelle.motif } : {}),
        };
      }
      const configuration = contexteCourant && qualificationParcelle
        ? { ...ligne.configuration, schema: "studio05-brouillon/2" as const, contexteSite: contexteCourant }
        : configurationSansContexte(ligne.configuration);
      return { statut: 200 as const, ligne: { ...ligne, configuration } };
    }
    if (selection && !contexteCourant) {
      if (usage === "export") return { statut: 422 as const, code: "source_reference_unavailable" as const };
      return {
        statut: 200 as const,
        ligne: {
          ...ligne,
          configuration: configurationSansContexte(ligne.configuration),
          contexteIndisponible: true,
        },
      };
    }
    const archive = ligne.configuration.contexteSite;
    if (qualificationParcelle && archive && ligne.configuration.schema === "studio05-brouillon/2") {
      const parcelles = archive.perimetres.filter(perimetre => perimetre.role === "parcelle-juridique");
      if (parcelles.length > 0) {
        if (usage === "export") {
          return { statut: 422 as const, code: "source_reference_unavailable" as const, motif: qualificationParcelle.motif };
        }
        const crsRetires = parcelles.flatMap(({ repere }) => repere.type === "cadastral" ? [repere.crs] : []);
        // La consultation retire les dérivations contredites de la copie retournée.
        const contexteSite = {
          ...archive,
          qualificationParcelle,
          perimetres: archive.perimetres.filter(perimetre => perimetre.role !== "parcelle-juridique"),
          transformations: archive.transformations.filter(({ depuis, vers }) => [depuis, vers].every(repere =>
            repere.type !== "cadastral" || !crsRetires.includes(repere.crs))),
        };
        return { statut: 200 as const, ligne: { ...ligne, configuration: { ...ligne.configuration, contexteSite } } };
      }
    }
    if (exportAvecZones) return { statut: 422 as const, code: "source_reference_unavailable" as const };
    return { statut: 200 as const, ligne };
  });
  if (lecture.statut === 404) return introuvable(res);
  if (lecture.statut === 422) {
    if (lecture.code === "invalid_stored_configuration") {
      return erreur(res, 422, lecture.code, "Configuration d’étude enregistrée invalide.");
    }
    return sourceIndisponible(res, lecture.motif);
  }
  res.json(lecture.ligne);
}

studio05Router.get("/:id", async (req, res) => {
  await lireEtude(res, req.user!.id, req.params.id, undefined, "consultation");
});
studio05Router.get("/:id/versions/:revision", async (req, res) => {
  await lireEtude(res, req.user!.id, req.params.id, req.params.revision, "consultation");
});
studio05Router.get("/:id/versions/:revision/export", async (req, res) => {
  await lireEtude(res, req.user!.id, req.params.id, req.params.revision, "export");
});

studio05Router.put("/:id", async (req, res) => {
  const { id } = req.params;
  if (!idValide(id)) return introuvable(res);
  const entree = modification.safeParse(req.body);
  if (!entree.success) return erreur(res, 400, "invalid_input", "Configuration ou révision d’étude invalide.");
  const utilisateur = req.user!.id;
  const saisie = entree.data;
  const resultat = await transaction<ResultatEcriture>(async ex => {
    const [tete] = await requete<{ revision: number }>(
      "SELECT revision FROM studio05_etudes WHERE id = $1 AND utilisateur_id = $2 AND NOT archivee FOR UPDATE",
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
    if (selection === undefined) {
      const [depart] = await requete<{ configuration: ConfigurationStudio05 }>(
        "SELECT configuration FROM studio05_etudes_versions WHERE etude_id = $1 AND revision = $2",
        [id, saisie.expectedRevision], ex,
      );
      if (!depart) return { statut: 409, revision: tete.revision };
      try {
        selection = selectionDeConfiguration(lireConfigurationStudio05(depart.configuration));
      } catch {
        return { statut: 422 };
      }
    }

    const usage = rejeu ? "consultation" : "stockage";
    const contenu = await contenuAvecContexte(
      ex, utilisateur, saisie, selection, saisie.selectionContexte === null, usage,
    );
    if (!contenu) return { statut: 422 };

    if (rejeu) {
      const precedente = await relireRequete(ex, id, saisie.requestId, contenu);
      if (!precedente?.identique) return { statut: 409, revision: tete.revision };
    }
    if (!await verifierSources(ex, utilisateur, contenu.sources, usage)) return { statut: 422 };
    if (rejeu) return { statut: 200, id, revision: rejeu.revision };

    const revision = tete.revision + 1;
    await ecrireRevision(ex, id, revision, saisie.requestId, contenu);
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
    if (!tete.archivee) await ex.query("UPDATE studio05_etudes SET archivee = true WHERE id = $1", [id]);
    return { statut: 204 as const };
  });
  if (resultat.statut === 404) return introuvable(res);
  if (resultat.statut === 409) return repondreEcriture(res, resultat);
  res.sendStatus(204);
});
