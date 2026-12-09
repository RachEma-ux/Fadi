/**
 * Registre universel des sources (programme « Source universelle », SU-1) : lecture SQL des tables `geodata_registre_*`
 * chargées par la chaîne d'import (D-GD-29 : l'interface n'a aucune donnée, elle lit l'API). Aucun appel à un
 * fournisseur, aucune publication, aucun plan ni travail créé.
 *
 *   GET /registre-sources?domaine=A&famille=A01&sous-famille=A01.01&niveau-preuve=D&texte=…  (filtres facultatifs)
 *   GET /registre-sources/:id/diagnostic?usage=…&modalite=…&portee=…&a-la-demande=oui|non
 *
 * Le diagnostic évalue la porte d'acquisition (geodata-model) sur les conditions **réelles connues** de la source, lues
 * en base (activation, connecteur, couverture, droits) ; il n'exécute rien (`execution: false`).
 */
import { Router } from "express";
import {
  LIBELLES_USAGES, MODALITES_DISPONIBILITE, USAGES, conditionsDeSource, diagnostiquerAcquisition, droitsRequis, estModalite, estPortee,
  libelleMotif, lireDroits, lireFiltresRegistre, lireFiltresSelectionSource, modalitesCandidates, porteeCandidate,
  selectionnerReferencesSource, type FormeAcquisition, type ModaliteDisponibilite, type Usage,
} from "@parcours/geodata-model";
import { pool } from "../../db/client.js";
import { erreur, requete, type Executeur } from "../../lib/geodata/acces.js";
import {
  compterRecouvrementsRegistre, lireGenerationRegroupements, lireMetierRegroupements, lireNaturesRegroupements,
  lireReferencesRegroupements, lireReferentielsRegroupements, MOTIF_MATRICE_NON_DISPONIBLE, type GenerationRegroupements,
} from "../../lib/geodata/registre-regroupements.js";
import {
  SQL_DERNIER_CHARGEMENT, SQL_DOMAINES, SQL_FAMILLES, SQL_NIVEAUX_PREUVE, SQL_SOURCE, SQL_SOUS_FAMILLES, requeteSources,
} from "../../lib/geodata/registre-sources.js";

export const registreSourcesRouter = Router();

registreSourcesRouter.get("/registre-sources", async (req, res) => {
  const filtres = lireFiltresRegistre(req.query as Record<string, unknown>);
  if (!filtres.ok) { erreur(res, 400, "filtre_invalide", "Filtre du registre invalide.", { champs: [filtres.champ] }); return; }
  const [chargement] = await requete<{ empreinte: string; schema: string; date_registre: string | null; statut_registre: string | null; taxonomie_reference: string | null; comptages: unknown; charge_le: Date }>(SQL_DERNIER_CHARGEMENT);
  // Registre absent de la base : l'interface le dit, elle n'a aucune donnée de repli.
  if (!chargement) { res.json({ registre: null }); return; }
  const { sql, valeurs } = requeteSources(filtres.filtres);
  const [niveauxPreuve, domaines, familles, sousFamilles, sources] = await Promise.all([
    requete(SQL_NIVEAUX_PREUVE), requete(SQL_DOMAINES), requete(SQL_FAMILLES), requete(SQL_SOUS_FAMILLES),
    requete<Record<string, unknown> & { droits: unknown }>(sql, valeurs),
  ]);
  const [total] = await requete<{ n: string }>("SELECT count(*) AS n FROM geodata_registre_sources WHERE retire_le IS NULL");
  res.json({
    registre: {
      schema: chargement.schema, date: chargement.date_registre, statut: chargement.statut_registre, taxonomieReference: chargement.taxonomie_reference,
      empreinte: chargement.empreinte, chargeLe: chargement.charge_le, comptages: chargement.comptages,
      niveauxPreuve, domaines, familles, sousFamilles,
      total: Number(total?.n ?? 0),
      sources: sources.map((s) => ({ ...s, droits: lireDroits(s.droits) })),
    },
  });
});

registreSourcesRouter.get("/registre-sources/:id/diagnostic", async (req, res) => {
  const id = req.params.id;
  if (!/^[A-Za-z0-9._-]{1,120}$/.test(id)) { erreur(res, 404, "source_absente", "Source inconnue."); return; }
  const q = req.query as Record<string, unknown>;
  const usage = q["usage"] ?? "consultation";
  if (typeof usage !== "string" || !(USAGES as readonly string[]).includes(usage)) { erreur(res, 400, "parametre_invalide", "Usage inconnu.", { champs: ["usage"] }); return; }
  if (q["modalite"] !== undefined && !estModalite(q["modalite"])) { erreur(res, 400, "parametre_invalide", "Modalité inconnue.", { champs: ["modalite"] }); return; }
  if (q["portee"] !== undefined && !estPortee(q["portee"])) { erreur(res, 400, "parametre_invalide", "Portée inconnue.", { champs: ["portee"] }); return; }
  const demande = q["a-la-demande"];
  if (demande !== undefined && demande !== "oui" && demande !== "non") { erreur(res, 400, "parametre_invalide", "Valeur « à la demande » invalide.", { champs: ["a-la-demande"] }); return; }
  const [s] = await requete<{ id: string; autorisation_exploitation: boolean; verification_connecteur: string; couverture_effective: string; stockage_effectif: string; droits: unknown; politique_candidate: string[] }>(SQL_SOURCE, [id]);
  if (!s) { erreur(res, 404, "source_absente", "Source inconnue."); return; }
  const droits = lireDroits(s.droits);
  const conditions = conditionsDeSource({ autorisationExploitation: s.autorisation_exploitation, verificationConnecteur: s.verification_connecteur, couvertureEffective: s.couverture_effective, droits });
  // Modalités évaluées : celle demandée, sinon les modalités candidates du registre, sinon les trois (aucune n'est devinée).
  const candidates = modalitesCandidates(s.politique_candidate);
  const modalites: readonly ModaliteDisponibilite[] = q["modalite"] ? [q["modalite"] as ModaliteDisponibilite] : candidates.length ? candidates : MODALITES_DISPONIBILITE;
  const portee = (q["portee"] as FormeAcquisition["portee"] | undefined) ?? porteeCandidate(s.politique_candidate) ?? "commune";
  const evaluations = modalites.map((modalite) => {
    const forme: FormeAcquisition = { usage: usage as Usage, modalite, aLaDemande: demande === "oui", portee, divulgationAutorisee: false, usageCommercial: false };
    const motifs = diagnostiquerAcquisition(conditions, forme);
    return { modalite, portee, aLaDemande: forme.aLaDemande, admissible: motifs.length === 0, droitsRequis: droitsRequis(forme), motifs, libelles: motifs.map((m) => libelleMotif(m, LIBELLES_USAGES)) };
  });
  res.json({
    source: s.id,
    conditions: {
      autorisationExploitation: s.autorisation_exploitation, verificationConnecteur: s.verification_connecteur, couvertureEffective: s.couverture_effective,
      stockageEffectif: s.stockage_effectif, qualite: "non évaluée", versionQualifiee: null, droits,
    },
    evaluations,
    // Budget et durée de cache appartiennent à un plan : un diagnostic n'en a pas, ils ne sont pas évalués ici.
    planEvalue: false,
    execution: false,
  });
});

/** Les facettes et leur génération sont lues dans le même instantané. */
async function lireRegroupements<T extends object>(
  lecture: (client: Executeur, generation: GenerationRegroupements) => Promise<T>,
) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ, READ ONLY");
    const generation = await lireGenerationRegroupements(client);
    if (!generation) {
      await client.query("COMMIT");
      return { regroupements: null, motif: "regroupements_non_charges" };
    }

    const donnees = await lecture(client, generation);
    await client.query("COMMIT");
    return {
      regroupements: {
        revision: generation.empreinte,
        registreRevision: generation.registreEmpreinte,
        chargeLe: generation.chargeLe,
      },
      ...donnees,
    };
  } catch (e) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw e;
  } finally {
    client.release();
  }
}

registreSourcesRouter.get("/registre/projections", async (_req, res) => {
  res.json(await lireRegroupements(async (client, generation) => ({
    metier: await lireMetierRegroupements(client, generation),
    references: (await lireReferencesRegroupements(client, generation)).map(({ id, natures }) => ({ id, natures })),
    natures: await lireNaturesRegroupements(client, generation),
    referentiels: await lireReferentielsRegroupements(client, generation),
  })));
});

registreSourcesRouter.get("/registre/natures", async (_req, res) => {
  res.json(await lireRegroupements(async (client, generation) => ({
    natures: await lireNaturesRegroupements(client, generation),
  })));
});

registreSourcesRouter.get("/registre/metier", async (_req, res) => {
  res.json(await lireRegroupements(lireMetierRegroupements));
});

registreSourcesRouter.get("/registre/referentiels", async (_req, res) => {
  res.json(await lireRegroupements(async (client, generation) => ({
    referentiels: await lireReferentielsRegroupements(client, generation),
  })));
});

registreSourcesRouter.get("/registre/selection", async (req, res) => {
  const lecture = lireFiltresSelectionSource(req.query as Record<string, unknown>);
  if (!lecture.ok) {
    erreur(res, 400, "filtre_invalide", "Filtre de sélection Source invalide.", { champs: [lecture.champ] });
    return;
  }
  const debut = performance.now();
  const resultat = await lireRegroupements(async (client, generation) => ({
    ...selectionnerReferencesSource(await lireReferencesRegroupements(client, generation), lecture.filtres),
    metier: generation.metierDisponible ? { statut: generation.statutMetier } : {
      statut: null, motif: MOTIF_MATRICE_NON_DISPONIBLE,
    },
    pairesRecouvrement: await compterRecouvrementsRegistre(client),
    territoireFiltre: lecture.filtres.territoire === null ? null : {
      libelle: lecture.filtres.territoire, portee: "déclaré",
    },
  }));
  res.setHeader("Server-Timing", `geodata-selection;dur=${(performance.now() - debut).toFixed(2)}`);
  res.json(resultat);
});
