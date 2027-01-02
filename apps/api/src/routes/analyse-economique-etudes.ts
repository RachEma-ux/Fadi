/**
 * ECO-L01 à ECO-L03 (Studio 06) : études économiques du compte connecté, autonomes ou rattachées à un projet.
 *
 * Le document est contrôlé par le contrat `studio06.etude-economique/1`. Le serveur fixe le
 * responsable (le compte). Chaque révision est immuable (migration 0103). Rattachement (ECO-L08b-2, migration
 * 0114, décision de Roch du 21.12.2026 : chaque projet a sa propre étude économique) : une étude se rattache une
 * fois à un projet que le compte peut modifier, et n'en change plus ; aucun projet n'est créé. Les droits du projet
 * sont relus à chaque geste : sans lecture du projet, l'étude rattachée est introuvable (404). ECO-L08b-4 : le droit
 * d'écriture est relu dans la transaction qui écrit ; une étude dont une publication est transmise au Parcours
 * (décision K5 approuvée) ne s'archive pas (422 transmission_approved) ; la suppression du projet efface ses études
 * (migration 0115).
 *
 * Sources (ECO-L02, migration 0104) : les sources de l'étude sont des versions du registre GeoData,
 * scellées par leur empreinte. Leur droit de stockage est relu à chaque enregistrement, leur droit de
 * consultation à chaque ouverture ; une source devenue indisponible reste listée avec son motif. Les
 * scénarios et leurs postes (ECO-L03) sont enregistrés avec l'étude ; une valeur observée ne peut renvoyer qu'à
 * une source de l'étude ; un programme n'est pas encore lisible et reste refusé.
 *
 *   GET  /donnees-retenues → { donnees } : données retenues dans GeoData, avec leur référence versionnée.
 *   GET  /:id/mesures-recues → { recues } : mesures envoyées par Studio 05 (QA-29), publication et droits relus.
 *   GET  /population?q= → { jeux, unites, tronque } : population légale des unités nommées, à reprendre dans une étude (PLA-151).
 *   GET  /indicateurs-source → { couches, unites } : couches à indicateurs d'une version, unités trouvées par nom ou code.
 *   GET  /indicateurs-source/valeurs → { indicateurs } : valeurs d'une unité, avec leur motif quand elles manquent (STU-369).
 *
 * QA-29 : un poste peut porter la quantité d'une mesure reçue de Studio 05. À l'enregistrement, toute reprise nouvelle
 * est relue dans la publication figée : lien, valeur, unité et droits ; une valeur envoyée par le navigateur qui n'est
 * pas celle de la publication est refusée. Une reprise déjà enregistrée garde sa valeur si sa source est retirée.
 */
import { drizzle } from "drizzle-orm/node-postgres";
import { Router, type Response } from "express";
import type { PoolClient } from "pg";
import { z } from "zod";
import { controlerSensibilites, lireEtudeEconomique, type EtudeEconomique } from "@parcours/domain-model";
import { erreur, introuvable, requete, transaction, type Executeur } from "../lib/geodata/acces.js";
import { chercherPopulation, jeuxPopulation } from "../lib/geodata/demographie-publication.js";
import { indicateursDifferents, lireIndicateursUnite, lireUnitesSource } from "../lib/studio06-indicateurs.js";
import { donneesRetenues, lireSourcesEtude, type SourceEtudeLue } from "../lib/studio06-sources.js";
import { MESSAGES_MESURE, mesuresRecues, refusFormeMesure, refusMesures } from "../lib/studio05-mesures-recues.js";
import { accessAllows, loadProjectAccess, type ProjectNeed } from "../lib/owned-project.js";
import { identiteDeProjet } from "../lib/position-projet.js";
import { requireAuth } from "../middleware/require-auth.js";
import * as schemaDb from "../db/schema.js";

export const studio06Router = Router();
studio06Router.use((_req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
});
studio06Router.use(requireAuth);

const revisionPositive = z.int().positive().max(2147483647);
const creation = z.strictObject({ creationId: z.uuid(), etude: z.unknown() });
const modification = z.strictObject({ requestId: z.uuid(), expectedRevision: revisionPositive, etude: z.unknown() });
const revisionChemin = z.string().regex(/^[1-9]\d{0,9}$/).transform(Number).pipe(revisionPositive);
const idValide = (id: string) => /^[1-9]\d{0,17}$/.test(id);

type Valeur = EtudeEconomique["scenarios"][number]["hypotheses"][number]["valeur"];
const valeursDe = (p: EtudeEconomique["scenarios"][number]["postes"][number]): Valeur[] =>
  p.valorisation.mode === "unitaire" ? [p.valorisation.quantite, p.valorisation.prixUnitaire] : [p.valorisation.montant];

/** Vrai si un scénario renvoie à un programme : aucun programme n'est encore lisible (ECO-L03). */
export function contientProgramme(etude: EtudeEconomique): boolean {
  return etude.scenarios.some((s) => s.programme !== null);
}

/**
 * Vrai si une valeur renvoie à une source qui n'est pas une source de l'étude (même version, même empreinte) :
 * seules les sources de l'onglet Données, dont les droits sont relus, peuvent fonder une valeur observée.
 */
export function valeurHorsSources(etude: EtudeEconomique): boolean {
  const connues = new Set(etude.sources.map((s) => `${s.id}\u0000${s.revision}`));
  const hors = (v: Valeur) => "source" in v && v.source !== undefined && !connues.has(`${v.source.id}\u0000${v.source.revision}`);
  return etude.scenarios.some((s) => s.hypotheses.some((h) => hors(h.valeur)) || s.postes.some((p) => valeursDe(p).some(hors)))
    || valeursDiagnostic(etude).some(hors);
}

/** Valeurs du diagnostic territorial (ECO-L05) : indicateurs et taux des étapes de demande. */
const valeursDiagnostic = (etude: EtudeEconomique): Valeur[] =>
  etude.diagnostic ? [...etude.diagnostic.indicateurs.map((i) => i.valeur), ...etude.diagnostic.demandes.flatMap((d) => d.etapes.map((e) => e.taux))] : [];

/** L'auteur d'une hypothèse est le compte connecté, jamais une valeur reçue. */
function avecAuteur(v: Valeur, utilisateur: string): Valeur {
  return v.etat === "hypothese" ? { ...v, auteur: utilisateur } : v;
}

type Lecture = { ok: true; etude: EtudeEconomique } | {
  ok: false; statut: 400 | 422; code: string; message: string; detail?: Record<string, unknown>;
};

function lireDocument(brut: unknown, utilisateur: string): Lecture {
  const lu = lireEtudeEconomique(brut);
  if (!lu.ok) return { ok: false, statut: 400, code: "invalid_input", message: "Étude économique invalide." };
  if (lu.problemes.length > 0) {
    // Postes, scénarios ou sources en double, renvois inconnus ou circulaires : les codes disent lequel.
    return {
      ok: false, statut: 422, code: "inconsistent_study", message: "L’étude se contredit.",
      detail: { problemes: lu.problemes.map((p) => (p.code === "diagnostic" ? `diagnostic:${p.detail.code}` : p.code)) },
    };
  }
  if (contientProgramme(lu.etude)) {
    return { ok: false, statut: 422, code: "source_not_connected", message: "Aucun programme n’est encore lisible par l’analyse économique." };
  }
  // ECO-L04b : le raccordement des métrés de la Planche (K2) est réservé au maître d'ouvrage ; les quantités se
  // ressaisissent. Un poste lié à un métré, quelle qu'en soit l'origine (planche ou atelier), est refusé.
  if (lu.etude.scenarios.some((s) => s.postes.some((p) => p.metre !== undefined))) {
    return { ok: false, statut: 422, code: "metre_origin_not_connected", message: "Le raccordement des métrés de la Planche n’est pas encore ouvert." };
  }
  const lien = refusFormeMesure(lu.etude);
  if (lien) return { ok: false, statut: 422, code: lien, message: MESSAGES_MESURE[lien] };
  if (valeurHorsSources(lu.etude)) {
    return { ok: false, statut: 422, code: "source_not_in_study", message: "Une valeur renvoie à une source qui n’est pas une source de l’étude." };
  }
  // Une plage de sensibilité refusée (valeur actuelle hors bornes, bornes inversées, poste inconnu) n'est pas enregistrée.
  const refus = controlerSensibilites(lu.etude);
  if (refus.length > 0) {
    return { ok: false, statut: 422, code: "sensitivity_refused", message: "Une plage de sensibilité est refusée.", detail: { refus } };
  }
  // Le responsable et l'auteur des hypothèses, des taux, des plages et du diagnostic sont le compte connecté, jamais une valeur reçue.
  const scenarios = lu.etude.scenarios.map((s) => ({
    ...s,
    ...(s.actualisation ? { actualisation: { ...s.actualisation, auteur: utilisateur } } : {}),
    hypotheses: s.hypotheses.map((h) => ({ ...h, valeur: avecAuteur(h.valeur, utilisateur) })),
    postes: s.postes.map((p) => ({
      ...p,
      valorisation: p.valorisation.mode === "unitaire"
        ? { ...p.valorisation, quantite: avecAuteur(p.valorisation.quantite, utilisateur), prixUnitaire: avecAuteur(p.valorisation.prixUnitaire, utilisateur) }
        : { ...p.valorisation, montant: avecAuteur(p.valorisation.montant, utilisateur) },
    })),
  }));
  const sensibilites = lu.etude.sensibilites?.map((p) => ({ ...p, auteur: utilisateur }));
  const d = lu.etude.diagnostic;
  const diagnostic = d && {
    ...d,
    indicateurs: d.indicateurs.map((i) => ({ ...i, valeur: avecAuteur(i.valeur, utilisateur) })),
    agregations: d.agregations.map((a) => (a.transformation ? { ...a, transformation: { ...a.transformation, auteur: utilisateur } } : a)),
    demandes: d.demandes.map((dem) => ({ ...dem, etapes: dem.etapes.map((e) => ({ ...e, taux: avecAuteur(e.taux, utilisateur) })) })),
  };
  return {
    ok: true,
    etude: { ...lu.etude, responsable: utilisateur, scenarios, ...(sensibilites ? { sensibilites } : {}), ...(diagnostic ? { diagnostic } : {}) },
  };
}

function refuser(res: Response, l: Extract<Lecture, { ok: false }>): void {
  erreur(res, l.statut, l.code, l.message, l.detail);
}

/**
 * Droit du compte sur le projet d'une étude rattachée ; une étude autonome n'en demande aucun. Avec `client`, le droit
 * est relu dans la transaction de l'appelant (ECO-L08b-4) : un droit retiré entre le contrôle d'entrée et l'écriture
 * n'est plus ignoré.
 */
export async function projetPermis(projet: string | null, utilisateur: string, besoin: ProjectNeed, client?: PoolClient): Promise<boolean> {
  if (projet === null) return true;
  const acces = await loadProjectAccess(projet, utilisateur, client ? drizzle(client, { schema: schemaDb }) : undefined);
  return acces !== null && accessAllows(acces, besoin);
}

/** Droits d'un compte sur plusieurs projets, chaque projet lu une seule fois (liste des études, ECO-L08b-4). */
export async function projetsPermis(projets: readonly (string | null)[], utilisateur: string, besoin: ProjectNeed): Promise<Map<string | null, boolean>> {
  const permis = new Map<string | null, boolean>([[null, true]]);
  for (const projet of new Set(projets)) if (!permis.has(projet)) permis.set(projet, await projetPermis(projet, utilisateur, besoin));
  return permis;
}

/** Une décision K5 approuvée porte-t-elle sur une publication de l'étude ? (archivage refusé, ECO-L08b-4) */
export async function transmissionApprouvee(ex: Executeur, etude: string): Promise<boolean> {
  const [l] = await requete(`
    SELECT 1 FROM studio06_decisions_k5 d JOIN studio06_publications p ON p.id = d.publication_id
     WHERE p.etude_id = $1 AND d.etat = 'approuvee' LIMIT 1`, [etude], ex);
  return l !== undefined;
}

const projetDe = (etude: EtudeEconomique): string | null => (etude.rattachement.type === "projet" ? etude.rattachement.projectId : null);

function refuserProjet(res: Response): void {
  erreur(res, 422, "project_not_accessible", "Le projet de rattachement n’est pas modifiable par ce compte.");
}

studio06Router.get("/", async (req, res) => {
  const lignes = await requete<{ id: string; revision: number; question: string; enregistre_le: string; projet_id: string | null }>(`
    SELECT e.id, e.revision, v.document->>'question' AS question, v.enregistre_le, e.projet_id
      FROM studio06_etudes e
      JOIN studio06_etudes_versions v ON v.etude_id = e.id AND v.revision = e.revision
     WHERE e.utilisateur_id = $1 AND NOT e.archivee
     ORDER BY v.enregistre_le DESC, e.id DESC`, [req.user!.id]);
  const permis = await projetsPermis(lignes.map((l) => l.projet_id), req.user!.id, "read");
  const etudes = [];
  for (const { projet_id, ...e } of lignes) if (permis.get(projet_id)) etudes.push({ ...e, projet: projet_id });
  res.json({ etudes });
});

studio06Router.get("/donnees-retenues", async (req, res) => {
  res.json({ donnees: await donneesRetenues(req.user!.id) });
});

// PLA-151 : mêmes jeux et mêmes refus que GeoData ; rien n'est repris dans une étude sans un geste de son auteur.
studio06Router.get("/population", async (req, res) => {
  const texte = typeof req.query["q"] === "string" ? req.query["q"].trim() : "";
  if (texte.length < 2 || texte.length > 80) return erreur(res, 400, "invalid_input", "Recherche de 2 à 80 caractères attendue.");
  res.json(await transaction(async (ex) => {
    const jeux = await jeuxPopulation(ex);
    return { jeux, ...(await chercherPopulation(ex, jeux, texte)) };
  }, "lecture-coherente"));
});

const versionLue = { version: z.string().min(1).max(200), empreinte: z.string().min(1).max(200) };
const lectureUnites = z.strictObject({ ...versionLue, couche: z.string().min(1).max(200).optional(), recherche: z.string().trim().max(120).default("") });
const lectureValeurs = z.strictObject({ ...versionLue, couche: z.string().min(1).max(200), code: z.string().min(1).max(200) });

/** Lit une version sous les deux droits qu'une valeur reprise demande : le calcul, puis le stockage dans l'étude. */
async function lireSousDroits<T>(res: Response, utilisateur: string, source: { id: string; revision: string }, lire: (ex: Executeur) => Promise<T | null>): Promise<void> {
  const r = await transaction(async (ex): Promise<Indisponibles | { lecture: T | null }> => {
    const refus = indisponibles(await sourcesLues(ex, utilisateur, [source], [source]));
    return refus ?? { lecture: await lire(ex) };
  });
  if ("sources" in r) return refuserSources(res, r);
  if (r.lecture === null) return introuvable(res);
  res.json(r.lecture);
}

studio06Router.get("/indicateurs-source", async (req, res) => {
  const q = lectureUnites.safeParse(req.query);
  if (!q.success) return erreur(res, 400, "invalid_input", "Lecture GeoData invalide.");
  const { version, empreinte, couche, recherche } = q.data;
  await lireSousDroits(res, req.user!.id, { id: version, revision: empreinte }, (ex) => lireUnitesSource(ex, version, couche, recherche));
});

studio06Router.get("/indicateurs-source/valeurs", async (req, res) => {
  const q = lectureValeurs.safeParse(req.query);
  if (!q.success) return erreur(res, 400, "invalid_input", "Lecture GeoData invalide.");
  const { version, empreinte, couche, code } = q.data;
  await lireSousDroits(res, req.user!.id, { id: version, revision: empreinte }, (ex) => lireIndicateursUnite(ex, version, couche, code));
});

/** Écrit les lignes de sources d'une révision, au rang du document (scellement vérifié au COMMIT). */
async function ecrireSources(ex: Executeur, id: string, revision: number, etude: EtudeEconomique): Promise<void> {
  if (etude.sources.length === 0) return;
  await ex.query(
    `INSERT INTO studio06_etudes_sources (etude_id, revision, position, version_id, empreinte)
     SELECT $1, $2, position, version_id, empreinte
       FROM unnest($3::text[], $4::text[]) WITH ORDINALITY AS s(version_id, empreinte, position)`,
    [id, revision, etude.sources.map((s) => s.id), etude.sources.map((s) => s.revision)],
  );
}

/** Sources lues pour le stockage, puis pour le calcul quand un indicateur en est repris (STU-369). */
async function sourcesLues(ex: Executeur, utilisateur: string, sources: EtudeEconomique["sources"], reprises: EtudeEconomique["sources"]): Promise<SourceEtudeLue[]> {
  const stockage = await lireSourcesEtude(ex, utilisateur, sources, "stockage");
  if (reprises.length === 0) return stockage;
  const calcul = new Map((await lireSourcesEtude(ex, utilisateur, reprises, "calcul")).map((s) => [s.id, s]));
  return stockage.map((s) => (s.disponible ? calcul.get(s.id) ?? s : s));
}

/** Refus d'une révision par ses sources : l'une n'est pas disponible, ou une valeur reprise de GeoData n'est pas la sienne. */
async function refusSources(ex: Executeur, utilisateur: string, etude: EtudeEconomique): Promise<Indisponibles | Differents | null> {
  const reprises = (etude.diagnostic?.indicateurs ?? []).flatMap((i) => (i.geodata && i.valeur.etat === "observee" ? [i.valeur.source.id] : []));
  const refus = indisponibles(await sourcesLues(ex, utilisateur, etude.sources, etude.sources.filter((s) => reprises.includes(s.id))));
  if (refus) return refus;
  const indicateurs = etude.diagnostic ? await indicateursDifferents(ex, etude.diagnostic) : [];
  return indicateurs.length ? { statut: 422, indicateurs } : null;
}

type Differents = { statut: 422; indicateurs: string[] };
type Indisponibles = { statut: 422; sources: SourceEtudeLue[] };
const indisponibles = (lues: SourceEtudeLue[]): Indisponibles | null => {
  const refusees = lues.filter((s) => !s.disponible);
  return refusees.length ? { statut: 422, sources: refusees } : null;
};
function refuserSources(res: Response, r: Indisponibles | Differents): void {
  if ("indicateurs" in r) {
    return erreur(res, 422, "indicator_differs_from_source", "Un indicateur repris de GeoData ne correspond pas à sa source. Retirez-le, puis lisez-le de nouveau.", { indicateurs: r.indicateurs });
  }
  erreur(res, 422, "source_reference_unavailable", "Une source de l’étude n’est pas disponible pour l’enregistrement.", {
    sources: r.sources.map((s) => ({ id: s.id, motif: s.motif, usage: s.usage })),
  });
}

studio06Router.post("/", async (req, res) => {
  const entree = creation.safeParse(req.body);
  if (!entree.success) return erreur(res, 400, "invalid_input", "Étude économique invalide.");
  const utilisateur = req.user!.id;
  const lu = lireDocument(entree.data.etude, utilisateur);
  if (!lu.ok) return refuser(res, lu);
  const projet = projetDe(lu.etude);
  if (!(await projetPermis(projet, utilisateur, "write"))) return refuserProjet(res);
  const document = JSON.stringify(lu.etude);
  const { creationId } = entree.data;
  const resultat = await transaction(async ex => {
    // Droit d'écriture sur le projet relu dans la transaction (ECO-L08b-4).
    if (!(await projetPermis(projet, utilisateur, "write", ex))) return { statut: "projet" as const };
    const refus = await refusSources(ex, utilisateur, lu.etude);
    if (refus) return refus;
    const mesure = await refusMesures(ex, utilisateur, null, lu.etude, []);
    if (mesure) return { statut: "mesure" as const, code: mesure };
    const [nouvelle] = await requete<{ id: string }>(`
      INSERT INTO studio06_etudes (utilisateur_id, revision, creation_id, projet_id)
      VALUES ($1, 1, $2, $3) ON CONFLICT (utilisateur_id, creation_id) DO NOTHING RETURNING id`,
    [utilisateur, creationId, projet], ex);
    if (nouvelle) {
      await ex.query(
        "INSERT INTO studio06_etudes_versions (etude_id, revision, requete_id, document) VALUES ($1, 1, $2, $3::jsonb)",
        [nouvelle.id, creationId, document],
      );
      await ecrireSources(ex, nouvelle.id, 1, lu.etude);
      return { statut: 201 as const, id: nouvelle.id, revision: 1 };
    }
    // Rejeu de la même création : même réponse si le document est identique. Sinon (saisie changée après une réponse
    // perdue), le conflit rend l'étude déjà créée et sa révision actuelle, pour qu'aucune seconde étude ne naisse ; la
    // recherche est faite dans les études du compte seul : un autre compte n'apprend rien.
    const [rejeu] = await requete<{ id: string; revision: number; tete: number; identique: boolean }>(`
      SELECT e.id, v.revision, e.revision AS tete, v.document = $3::jsonb AS identique
        FROM studio06_etudes e JOIN studio06_etudes_versions v ON v.etude_id = e.id AND v.requete_id = $2
       WHERE e.utilisateur_id = $1 AND e.creation_id = $2 AND NOT e.archivee`,
    [utilisateur, creationId, document], ex);
    if (rejeu?.identique) return { statut: 200 as const, id: rejeu.id, revision: rejeu.revision };
    return rejeu ? { statut: 409 as const, etude: { id: rejeu.id, revision: rejeu.tete } } : { statut: 409 as const, etude: null };
  });
  if (resultat.statut === "projet") return refuserProjet(res);
  if (resultat.statut === "mesure") return erreur(res, 422, resultat.code, MESSAGES_MESURE[resultat.code]);
  if (resultat.statut === 422) return refuserSources(res, resultat);
  if (resultat.statut === 409) {
    return erreur(res, 409, "revision_conflict", "Cette création a déjà été utilisée.", resultat.etude ?? undefined);
  }
  res.status(resultat.statut).json({ id: resultat.id, revision: resultat.revision });
});

async function lireRevision(res: Response, utilisateur: string, id: string, version: string | undefined): Promise<void> {
  if (!idValide(id)) return introuvable(res);
  const demandee = version === undefined ? null : revisionChemin.safeParse(version);
  if (demandee && !demandee.success) return introuvable(res);
  const [ligne] = await requete<{
    id: string; revision: number; tete: number; document: unknown; enregistre_le: string; projet_id: string | null;
    projet_code: string | null; projet_nom: string | null;
  }>(`
    SELECT e.id, v.revision, e.revision AS tete, v.document, v.enregistre_le, e.projet_id, p.code AS projet_code, p.name AS projet_nom
      FROM studio06_etudes e
      JOIN studio06_etudes_versions v ON v.etude_id = e.id AND v.revision = COALESCE($3::integer, e.revision)
      LEFT JOIN projects p ON p.id = e.projet_id
     WHERE e.id = $1 AND e.utilisateur_id = $2 AND NOT e.archivee`,
  [id, utilisateur, demandee?.success ? demandee.data : null]);
  if (!ligne || !(await projetPermis(ligne.projet_id, utilisateur, "read"))) return introuvable(res);
  const lu = lireEtudeEconomique(ligne.document);
  if (!lu.ok) return erreur(res, 422, "invalid_stored_study", "Étude économique enregistrée invalide.");
  // `reprise_de` : révision dont celle-ci reprend le contenu (« Repartir de cette révision »), sinon null.
  const revisions = await requete<{ revision: number; enregistre_le: string; reprise_de: number | null }>(
    "SELECT revision, enregistre_le, reprise_de FROM studio06_etudes_versions WHERE etude_id = $1 ORDER BY revision DESC",
    [ligne.id],
  );
  // Droits relus à l'ouverture : une source indisponible reste listée avec son motif, l'étude s'ouvre.
  const sources = await transaction((ex) => lireSourcesEtude(ex, utilisateur, lu.etude.sources, "consultation"));
  res.json({
    id: ligne.id, revision: ligne.revision, tete: ligne.tete, enregistreLe: ligne.enregistre_le, etude: lu.etude, revisions, sources,
    // L08c : projet de rattachement (code et nom) relu sous les droits ci-dessus, pour l'afficher sans lire /projects.
    projet: ligne.projet_id === null ? null : await identiteDeProjet(utilisateur, { id: ligne.projet_id, code: ligne.projet_code, nom: ligne.projet_nom }),
  });
}

studio06Router.get("/:id", async (req, res) => {
  await lireRevision(res, req.user!.id, req.params.id, undefined);
});
studio06Router.get("/:id/versions/:revision", async (req, res) => {
  await lireRevision(res, req.user!.id, req.params.id, req.params.revision);
});

studio06Router.get("/:id/mesures-recues", async (req, res) => {
  const { id } = req.params;
  if (!idValide(id)) return introuvable(res);
  const utilisateur = req.user!.id;
  const [e] = await requete<{ projet_id: string | null }>(
    "SELECT projet_id FROM studio06_etudes WHERE id = $1 AND utilisateur_id = $2 AND NOT archivee", [id, utilisateur]);
  if (!e || !(await projetPermis(e.projet_id, utilisateur, "read"))) return introuvable(res);
  res.json({ recues: await transaction((ex) => mesuresRecues(ex, utilisateur, id)) });
});

studio06Router.put("/:id", async (req, res) => {
  const { id } = req.params;
  if (!idValide(id)) return introuvable(res);
  const entree = modification.safeParse(req.body);
  if (!entree.success) return erreur(res, 400, "invalid_input", "Étude ou révision invalide.");
  const utilisateur = req.user!.id;
  const lu = lireDocument(entree.data.etude, utilisateur);
  if (!lu.ok) return refuser(res, lu);
  const projet = projetDe(lu.etude);
  const [actuel] = await requete<{ projet_id: string | null }>(
    "SELECT projet_id FROM studio06_etudes WHERE id = $1 AND utilisateur_id = $2 AND NOT archivee", [id, utilisateur]);
  if (!actuel || !(await projetPermis(actuel.projet_id, utilisateur, "write"))) {
    // Étude rattachée dont le projet n'est plus lisible : introuvable ; seulement lisible : modification refusée.
    if (!actuel || !(await projetPermis(actuel.projet_id, utilisateur, "read"))) return introuvable(res);
    return refuserProjet(res);
  }
  if (actuel.projet_id !== null && projet !== actuel.projet_id) {
    return erreur(res, 422, "attachment_immutable", "Une étude rattachée à un projet le reste.");
  }
  if (!(await projetPermis(projet, utilisateur, "write"))) return refuserProjet(res);
  const document = JSON.stringify(lu.etude);
  const { requestId, expectedRevision } = entree.data;
  const resultat = await transaction(async ex => {
    const [tete] = await requete<{ revision: number; projet_id: string | null }>(
      "SELECT revision, projet_id FROM studio06_etudes WHERE id = $1 AND utilisateur_id = $2 AND NOT archivee FOR UPDATE",
      [id, utilisateur], ex,
    );
    if (!tete) return { statut: 404 as const };
    // Rattachement relu sous verrou : une requête concurrente a pu rattacher l'étude entre-temps.
    if (tete.projet_id !== null && tete.projet_id !== projet) return { statut: 409 as const, revision: tete.revision };
    // Droit d'écriture relu dans la transaction (ECO-L08b-4).
    if (!(await projetPermis(projet, utilisateur, "write", ex))) return { statut: "projet" as const };
    const [rejeu] = await requete<{ revision: number; identique: boolean }>(
      "SELECT revision, document = $3::jsonb AS identique FROM studio06_etudes_versions WHERE etude_id = $1 AND requete_id = $2",
      [id, requestId, document], ex,
    );
    if (rejeu) {
      return rejeu.identique && rejeu.revision === expectedRevision + 1
        ? { statut: 200 as const, revision: rejeu.revision }
        : { statut: 409 as const, revision: tete.revision };
    }
    if (tete.revision !== expectedRevision || tete.revision === 2147483647) return { statut: 409 as const, revision: tete.revision };
    const refus = await refusSources(ex, utilisateur, lu.etude);
    if (refus) return refus;
    const [enregistree] = await requete<{ document: unknown }>(
      "SELECT document FROM studio06_etudes_versions WHERE etude_id = $1 AND revision = $2", [id, tete.revision], ex);
    const mesure = await refusMesures(ex, utilisateur, id, lu.etude, enregistree ? [enregistree.document] : []);
    if (mesure) return { statut: "mesure" as const, code: mesure };
    const revision = tete.revision + 1;
    if (tete.projet_id === null && projet !== null) await ex.query("UPDATE studio06_etudes SET projet_id = $2 WHERE id = $1", [id, projet]);
    await ex.query(
      "INSERT INTO studio06_etudes_versions (etude_id, revision, requete_id, document) VALUES ($1, $2, $3, $4::jsonb)",
      [id, revision, requestId, document],
    );
    await ecrireSources(ex, id, revision, lu.etude);
    await ex.query("UPDATE studio06_etudes SET revision = $2 WHERE id = $1", [id, revision]);
    return { statut: 200 as const, revision };
  });
  if (resultat.statut === 404) return introuvable(res);
  if (resultat.statut === "projet") return refuserProjet(res);
  if (resultat.statut === "mesure") return erreur(res, 422, resultat.code, MESSAGES_MESURE[resultat.code]);
  if (resultat.statut === 422) return refuserSources(res, resultat);
  if (resultat.statut === 409) {
    return erreur(res, 409, "revision_conflict", "La révision attendue ne correspond plus.", { revision: resultat.revision });
  }
  res.json({ id, revision: resultat.revision });
});

/**
 * Studio 06 · révisions : « Repartir de cette révision ». Crée la révision N+1 avec le contenu de la révision
 * choisie ; aucune révision n'est modifiée. Le rattachement actuel est gardé (une étude rattachée le reste), et le
 * document passe par les mêmes contrôles qu'un enregistrement : une ancienne révision qui ne les passe plus est
 * refusée avec son motif, jamais corrigée. Rejeu idempotent par `requestId`.
 */
const reprise = z.strictObject({ requestId: z.uuid(), expectedRevision: revisionPositive });
studio06Router.post("/:id/versions/:revision/repartir", async (req, res) => {
  const { id } = req.params;
  if (!idValide(id)) return introuvable(res);
  const choisie = revisionChemin.safeParse(req.params.revision);
  if (!choisie.success) return introuvable(res);
  const entree = reprise.safeParse(req.body);
  if (!entree.success) return erreur(res, 400, "invalid_input", "Révision invalide.");
  const utilisateur = req.user!.id;
  const [actuel] = await requete<{ projet_id: string | null }>(
    "SELECT projet_id FROM studio06_etudes WHERE id = $1 AND utilisateur_id = $2 AND NOT archivee", [id, utilisateur]);
  if (!actuel || !(await projetPermis(actuel.projet_id, utilisateur, "write"))) {
    if (!actuel || !(await projetPermis(actuel.projet_id, utilisateur, "read"))) return introuvable(res);
    return refuserProjet(res);
  }
  const { requestId, expectedRevision } = entree.data;
  const r = choisie.data;
  const resultat = await transaction(async ex => {
    const [tete] = await requete<{ revision: number; projet_id: string | null }>(
      "SELECT revision, projet_id FROM studio06_etudes WHERE id = $1 AND utilisateur_id = $2 AND NOT archivee FOR UPDATE",
      [id, utilisateur], ex,
    );
    if (!tete) return { statut: 404 as const };
    if (!(await projetPermis(tete.projet_id, utilisateur, "write", ex))) return { statut: "projet" as const };
    const [rejeu] = await requete<{ revision: number; reprise_de: number | null }>(
      "SELECT revision, reprise_de FROM studio06_etudes_versions WHERE etude_id = $1 AND requete_id = $2", [id, requestId], ex);
    if (rejeu) {
      return rejeu.reprise_de === r && rejeu.revision === expectedRevision + 1
        ? { statut: 200 as const, revision: rejeu.revision }
        : { statut: 409 as const, revision: tete.revision };
    }
    if (tete.revision !== expectedRevision || tete.revision === 2147483647) return { statut: 409 as const, revision: tete.revision };
    if (r > tete.revision) return { statut: 404 as const };
    if (r === tete.revision) return { statut: "actuelle" as const };
    const [source] = await requete<{ document: Record<string, unknown> }>(
      "SELECT document FROM studio06_etudes_versions WHERE etude_id = $1 AND revision = $2", [id, r], ex);
    if (!source) return { statut: 404 as const };
    // Le rattachement est celui d'aujourd'hui : une révision autonome reprise dans une étude rattachée le devient.
    const rattachement = tete.projet_id === null ? { type: "autonome" } : { type: "projet", projectId: tete.projet_id };
    const lu = lireDocument({ ...source.document, rattachement }, utilisateur);
    if (!lu.ok) return { statut: "refus" as const, lu };
    const refus = await refusSources(ex, utilisateur, lu.etude);
    if (refus) return refus;
    // Les mesures de Studio 05 citées par la révision choisie ont été vérifiées quand elle a été enregistrée.
    const revision = tete.revision + 1;
    await ex.query(
      "INSERT INTO studio06_etudes_versions (etude_id, revision, requete_id, document, reprise_de) VALUES ($1, $2, $3, $4::jsonb, $5)",
      [id, revision, requestId, JSON.stringify(lu.etude), r],
    );
    await ecrireSources(ex, id, revision, lu.etude);
    await ex.query("UPDATE studio06_etudes SET revision = $2 WHERE id = $1", [id, revision]);
    return { statut: 200 as const, revision };
  });
  if (resultat.statut === 404) return introuvable(res);
  if (resultat.statut === "projet") return refuserProjet(res);
  if (resultat.statut === "refus") return refuser(res, resultat.lu);
  if (resultat.statut === "actuelle") return erreur(res, 422, "revision_is_current", "Cette révision est déjà la révision actuelle.");
  if (resultat.statut === 422) return refuserSources(res, resultat);
  if (resultat.statut === 409) {
    return erreur(res, 409, "revision_conflict", "La révision attendue ne correspond plus.", { revision: resultat.revision });
  }
  res.json({ id, revision: resultat.revision, repriseDe: r });
});

studio06Router.post("/:id/archive", async (req, res) => {
  const { id } = req.params;
  if (!idValide(id)) return introuvable(res);
  const entree = z.strictObject({ expectedRevision: revisionPositive }).safeParse(req.body);
  if (!entree.success) return erreur(res, 400, "invalid_input", "Révision d’étude invalide.");
  const resultat = await transaction(async ex => {
    const [tete] = await requete<{ revision: number; archivee: boolean; projet_id: string | null }>(
      "SELECT revision, archivee, projet_id FROM studio06_etudes WHERE id = $1 AND utilisateur_id = $2 FOR UPDATE",
      [id, req.user!.id], ex,
    );
    if (!tete || !(await projetPermis(tete.projet_id, req.user!.id, "read", ex))) return { statut: 404 as const };
    if (tete.revision !== entree.data.expectedRevision) return { statut: 409 as const, revision: tete.revision };
    // ECO-L08b-4 : une étude dont une publication est transmise au Parcours (décision K5 approuvée) ne s'archive pas ;
    // la transmission serait retirée en silence. Refus explicite : la décision doit d'abord être retirée.
    if (!tete.archivee && await transmissionApprouvee(ex, id)) return { statut: 422 as const };
    if (!tete.archivee) await ex.query("UPDATE studio06_etudes SET archivee = true WHERE id = $1", [id]);
    return { statut: 204 as const };
  });
  if (resultat.statut === 404) return introuvable(res);
  if (resultat.statut === 422) {
    return erreur(res, 422, "transmission_approved", "Une publication de cette étude est transmise au Parcours : la décision doit être retirée avant l’archivage.");
  }
  if (resultat.statut === 409) {
    return erreur(res, 409, "revision_conflict", "La révision attendue ne correspond plus.", { revision: resultat.revision });
  }
  res.sendStatus(204);
});
