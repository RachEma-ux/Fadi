/**
 * Section Studio de l'archive de projet (R.1-02) : lecture des tables Studio d'un projet (études, variantes, révisions
 * immuables et leurs documents, commentaires, observations et leur journal, liens d'étapes du Parcours, site repris par une étude, publications,
 * leur journal et les fichiers figés de leurs paquets, exigences et contrôles, journal des ajustements du métré, droits
 * du projet, préférences d'outils des comptes du projet) et
 * réinsertion TELLE QUELLE dans un nouveau projet. La logique pure (manifeste, contrôle, réattribution, signature) est
 * dans `studio-archive-manifest.ts` et `archive-signature.ts`.
 *
 * Immuabilité : les révisions et les journaux sont INSÉRÉS (le déclencheur `studio_revisions_no_update` ne porte que
 * sur UPDATE et reste en place) ; aucune révision n'est recalculée ni réécrite, les empreintes de contenu sont celles
 * de l'archive. Identifiants conservés : si l'un d'eux existe déjà dans la base cible (archive réimportée dans sa base
 * d'origine, projet d'origine encore présent), la partie Studio n'est pas restaurée et une réserve le dit.
 *
 * Confiance (décision du développeur principal) : chaque export est signé (HMAC-SHA256 de l'empreinte globale du
 * manifeste, clé du serveur). À l'import, seule une signature vérifiée par une clé de CE serveur conserve les auteurs et
 * les approbations (comptes retrouvés par adresse). Signature absente, inconnue ou invalide : l'import reste permis mais
 * rien n'est cru — tout acteur devient le compte qui restaure, les adresses d'origine ne restent qu'en réserve
 * (« auteurs d'origine déclarés »), les publications approuvées ou diffusées reviennent « à relire » (travail en revue, diffusion retirée à la restauration : modèle E.4), droits et
 * préférences ne sont pas repris. Les contrôles d'intégrité (manifeste, empreintes) refusent toujours (422).
 */
import { sql } from "drizzle-orm";
import { validateStudioDocument, accord } from "@parcours/atelier-model";
import { newId } from "./ids.js";
import { archivedShareRole } from "./project-access.js";
import { grantShare } from "./project-access-db.js";
import type { Querier, Tx } from "./step-rows.js";
import { signManifestHash, verifyArchiveSignature, type ArchiveTrust } from "./archive-signature.js";
import type { ArchiveSigningKey } from "./archive-signature.js";
import { currentSigningKey, verificationKeys } from "./archive-signing-key.js";
import {
  STUDIO_ARCHIVE_SCHEMA, STUDIO_ARCHIVE_SCHEMA_VERSION, STUDIO_ARCHIVE_TABLES, STUDIO_IDENTITY_TABLES, STUDIO_TABLE_KEYS,
  buildStudioManifest, checkStudioArchive, distrustRequirementSets, distrustStudioPublications, emptyStudioTables, mapStudioAccounts, packageVolumeIds, remapStudioJsonAccounts, remapStudioRows, studioExportAccountIds,
  type StudioArchiveRow, type StudioArchiveSection, type StudioArchiveTable,
} from "./studio-archive-manifest.js";
import { contenuFichier } from "./stockage-objet/index.js";
import { sitesRepris } from "./studio-archive-sites.js";

/** Section Studio refusée à la relecture : la transaction d'import est annulée, rien n'est créé. */
export class StudioArchiveError extends Error {
  constructor(public readonly erreurs: string[]) {
    super(`Section Studio de l'archive refusée : ${erreurs.slice(0, 3).join(" ; ")}${erreurs.length > 3 ? ` (+ ${erreurs.length - 3})` : ""}`);
  }
}

async function rows(q: Querier, query: ReturnType<typeof sql>): Promise<StudioArchiveRow[]> {
  const res = await q.execute(query);
  return (res.rows as { row: StudioArchiveRow }[]).map((r) => r.row);
}
const table = (t: StudioArchiveTable) => sql.raw(`"${t}"`);

/** Lignes Studio du projet, telles que PostgreSQL les stocke (`to_jsonb`). */
export async function loadStudioTables(q: Querier, projectId: string, ownerId: string) {
  const tables = emptyStudioTables();
  tables.studio_studies = await rows(q, sql`SELECT to_jsonb(t) AS row FROM studio_studies t WHERE project_id = ${projectId} ORDER BY id`);
  const inStudies = sql`(SELECT id FROM studio_studies WHERE project_id = ${projectId})`;
  const inVariants = sql`(SELECT v.id FROM studio_variants v JOIN studio_studies s ON s.id = v.study_id WHERE s.project_id = ${projectId})`;
  tables.studio_variants = await rows(q, sql`SELECT to_jsonb(t) AS row FROM studio_variants t WHERE study_id IN ${inStudies} ORDER BY id`);
  tables.studio_revisions = await rows(q, sql`SELECT to_jsonb(t) AS row FROM studio_revisions t WHERE variant_id IN ${inVariants} ORDER BY id`);
  tables.studio_comments = await rows(q, sql`SELECT to_jsonb(t) AS row FROM studio_comments t WHERE variant_id IN ${inVariants} ORDER BY id`);
  tables.studio_observations = await rows(q, sql`SELECT to_jsonb(t) AS row FROM studio_observations t WHERE variant_id IN ${inVariants} ORDER BY comment_id`);
  tables.studio_observation_events = await rows(q, sql`SELECT to_jsonb(t) AS row FROM studio_observation_events t WHERE observation_id IN (SELECT comment_id FROM studio_observations WHERE variant_id IN ${inVariants}) ORDER BY id`);
  // Suivi des observations (E.2) : liens de domaines, tâches et leur journal, décisions.
  const inObservations = sql`(SELECT comment_id FROM studio_observations WHERE variant_id IN ${inVariants})`;
  tables.studio_observation_links = await rows(q, sql`SELECT to_jsonb(t) AS row FROM studio_observation_links t WHERE variant_id IN ${inVariants} ORDER BY id`);
  tables.studio_observation_tasks = await rows(q, sql`SELECT to_jsonb(t) AS row FROM studio_observation_tasks t WHERE observation_id IN ${inObservations} ORDER BY id`);
  tables.studio_observation_task_events = await rows(q, sql`SELECT to_jsonb(t) AS row FROM studio_observation_task_events t WHERE task_id IN (SELECT id FROM studio_observation_tasks WHERE observation_id IN ${inObservations}) ORDER BY id`);
  tables.studio_observation_decisions = await rows(q, sql`SELECT to_jsonb(t) AS row FROM studio_observation_decisions t WHERE observation_id IN ${inObservations} ORDER BY id`);
  tables.studio_study_steps = await rows(q, sql`SELECT to_jsonb(t) AS row FROM studio_study_steps t WHERE study_id IN ${inStudies} ORDER BY study_id, step_number`);
  tables.studio_etudes_sites = await rows(q, sql`SELECT to_jsonb(t) AS row FROM studio_etudes_sites t WHERE study_id IN ${inStudies} ORDER BY study_id`);
  tables.studio_requirement_sets = await rows(q, sql`SELECT to_jsonb(t) AS row FROM studio_requirement_sets t WHERE study_id IN ${inStudies} ORDER BY id`);
  tables.studio_requirement_checks = await rows(q, sql`SELECT to_jsonb(t) AS row FROM studio_requirement_checks t WHERE study_id IN ${inStudies} ORDER BY id`);
  tables.studio_quantity_adjustments = await rows(q, sql`SELECT to_jsonb(t) AS row FROM studio_quantity_adjustments t WHERE study_id IN ${inStudies} ORDER BY id`);
  tables.studio_sheets = await rows(q, sql`SELECT to_jsonb(t) AS row FROM studio_sheets t WHERE study_id IN ${inStudies} ORDER BY id`);
  tables.studio_dossiers = await rows(q, sql`SELECT to_jsonb(t) AS row FROM studio_dossiers t WHERE study_id IN ${inStudies} ORDER BY id`);
  tables.studio_publications = await rows(q, sql`SELECT to_jsonb(t) AS row FROM studio_publications t WHERE project_id = ${projectId} ORDER BY id`);
  tables.studio_publication_events = await rows(q, sql`SELECT to_jsonb(t) AS row FROM studio_publication_events t WHERE publication_id IN (SELECT id FROM studio_publications WHERE project_id = ${projectId}) ORDER BY id`);
  const volumeIds = packageVolumeIds(tables.studio_publications);
  tables.volumes = volumeIds.length ? await rows(q, sql`SELECT to_jsonb(t) AS row FROM volumes t WHERE id IN (${sql.join(volumeIds.map((id) => sql`${id}`), sql`, `)}) ORDER BY id`) : [];
  // BD-9.1 : l'archive reste autonome et au format d'avant — un volume rangé dans le stockage objet y est réintégré
  // (contenu en hexadécimal, comme `to_jsonb` l'écrit pour un bytea) et la clé d'objet, propre à ce serveur, n'est pas
  // exportée. À l'import, le volume revient en base ; la reprise le déplacera de nouveau.
  for (const r of tables.volumes) {
    const cle = r["objet_cle"];
    if (typeof cle === "string" && (r["content"] === null || r["content"] === undefined)) {
      const octets = await contenuFichier({ content: null, objetCle: cle }, { sha256: r["id"] as string, taille: r["size"] as number });
      r["content"] = `\\x${octets.toString("hex")}`;
    }
    delete r["objet_cle"];
  }
  tables.project_members = await rows(q, sql`SELECT to_jsonb(t) AS row FROM project_members t WHERE project_id = ${projectId} ORDER BY user_id`);
  // Préférences d'outils des comptes du projet (propriétaire et membres) : visibilité seulement, jamais un droit.
  const accountsOfProject = [ownerId, ...tables.project_members.map((m) => m["user_id"] as string)];
  tables.studio_tool_preferences = await rows(q, sql`SELECT to_jsonb(t) AS row FROM studio_tool_preferences t WHERE user_id IN (${sql.join(accountsOfProject.map((id) => sql`${id}`), sql`, `)}) ORDER BY user_id`);
  return tables;
}

/**
 * Audience (écart E1) : pour un exportateur hors de l'équipe (lecteur à qui l'export est accordé), les fils réservés à
 * l'équipe sortent de l'archive avec tout ce qui les suit — réponses, observation, passages, liens, tâches et leur
 * journal, décisions. L'archive reste cohérente (manifeste calculé après) : rien n'y renvoie à un fil absent.
 */
export function withoutTeamThreads(tables: ReturnType<typeof emptyStudioTables>): void {
  withoutThreads(tables, (audience) => audience === "equipe");
}

/**
 * Revue externe (phase 4) : les constats (audience `revue`) et leur suivi ne sortent jamais dans l'archive d'un projet —
 * ils appartiennent au paquet de revue, qui n'est pas archivé (son paquet et ses destinataires n'existeraient pas dans le
 * projet restauré). Retirés pour tout exportateur, équipe comprise.
 */
export function withoutReviewThreads(tables: ReturnType<typeof emptyStudioTables>): void {
  withoutThreads(tables, (audience) => audience === "revue");
}

function withoutThreads(tables: ReturnType<typeof emptyStudioTables>, hide: (audience: unknown) => boolean): void {
  const hidden = new Set(tables.studio_comments.filter((c) => hide(c["audience"]) || (c["parent_id"] && tables.studio_comments.some((r) => r["id"] === c["parent_id"] && hide(r["audience"])))).map((c) => c["id"] as string));
  if (!hidden.size) return;
  const kept = (column: string) => (row: StudioArchiveRow) => !hidden.has(row[column] as string);
  tables.studio_comments = tables.studio_comments.filter(kept("id"));
  tables.studio_observations = tables.studio_observations.filter(kept("comment_id"));
  tables.studio_observation_events = tables.studio_observation_events.filter(kept("observation_id"));
  tables.studio_observation_links = tables.studio_observation_links.filter(kept("observation_id"));
  tables.studio_observation_tasks = tables.studio_observation_tasks.filter(kept("observation_id"));
  const tasks = new Set(tables.studio_observation_tasks.map((t) => t["id"] as string));
  tables.studio_observation_task_events = tables.studio_observation_task_events.filter((e) => tasks.has(e["task_id"] as string));
  tables.studio_observation_decisions = tables.studio_observation_decisions.filter(kept("observation_id"));
}

/** Section Studio de l'archive, signée ; `null` quand le projet n'a ni donnée Studio ni membre (archives inchangées). */
export async function exportStudioArchive(q: Querier, project: { id: string; ownerId: string }, options: { teamThreads?: boolean; signingKey?: ArchiveSigningKey } = {}): Promise<StudioArchiveSection | null> {
  const tables = await loadStudioTables(q, project.id, project.ownerId);
  withoutReviewThreads(tables);
  if (options.teamThreads === false) withoutTeamThreads(tables);
  const meaningful = STUDIO_ARCHIVE_TABLES.some((t) => t !== "studio_tool_preferences" && tables[t].length > 0);
  if (!meaningful) return null;
  // Comptes des colonnes et des champs JSON (acceptations de référence partenaire) : chacun part avec son adresse.
  const ids = studioExportAccountIds(tables, project.ownerId);
  const found = await rows(q, sql`SELECT jsonb_build_object('id', id, 'email', email) AS row FROM users WHERE id IN (${sql.join(ids.map((id) => sql`${id}`), sql`, `)}) ORDER BY id`);
  const emails = new Map(found.map((r) => [r["id"] as string, r["email"] as string]));
  // Un compte supprimé depuis (cascade impossible : RESTRICT) n'arrive pas ici ; l'adresse vide le signalerait.
  const accounts = ids.map((id) => ({ id, email: emails.get(id) ?? "" }));
  const manifest = buildStudioManifest(tables, { sourceProjectId: project.id, ownerId: project.ownerId, accounts });
  return {
    schema: STUDIO_ARCHIVE_SCHEMA, schemaVersion: STUDIO_ARCHIVE_SCHEMA_VERSION, sourceProjectId: project.id, ownerId: project.ownerId,
    accounts, tables, manifest, signature: signManifestHash(options.signingKey ?? await currentSigningKey(q), manifest.hash),
  };
}

async function insertRows(tx: Tx, t: StudioArchiveTable, list: StudioArchiveRow[], conflict: "fail" | "ignore" = "fail") {
  if (!list.length) return;
  const json = JSON.stringify(list);
  const onConflict = conflict === "ignore" ? sql` ON CONFLICT DO NOTHING` : sql``;
  await tx.execute(sql`INSERT INTO ${table(t)} SELECT * FROM jsonb_populate_recordset(NULL::${table(t)}, ${json}::jsonb)${onConflict}`);
}

const TRUST_WARNING: Readonly<Record<Exclude<ArchiveTrust, "verifiee">, string>> = Object.freeze({
  absente: "Archive non signée : rien n'en est cru.",
  inconnue: "Archive signée par une clé inconnue de ce serveur : rien n'en est cru.",
  invalide: "Signature de l'archive invalide (contenu modifié après l'export) : rien n'en est cru.",
});

export interface StudioImportOutcome {
  warnings: string[];
  /** Confiance accordée à la section Studio (signature), `null` sans section. */
  trust: ArchiveTrust | null;
  /** Lignes Studio réinsérées (faux si collision d'identifiants ou section vide). */
  restored: boolean;
  /** Publications approuvées ou diffusées remises « à relire » (archive non vérifiée). */
  downgraded: number;
}

/**
 * Restaure la section Studio d'une archive dans le projet `projectId` (créé par le même import, propriété de
 * `importerId`). Refus (`StudioArchiveError`) si la section est altérée ; réserves si elle ne peut être reprise ou
 * n'est pas vérifiée.
 */
export async function importStudioArchive(tx: Tx, projectId: string, importerId: string, raw: unknown): Promise<StudioImportOutcome> {
  const checked = checkStudioArchive(raw);
  if (!checked.ok) throw new StudioArchiveError(checked.errors);
  const { section } = checked;
  // INV-010 : l'import réinsère les révisions en SQL brut, sans appliquer de commande ; chaque document de révision passe
  // donc ici la validation centrale du noyau (`validateStudioDocument`), comme tout document Studio relu. Un seul
  // document invalide refuse la section entière (422), avant toute écriture ; rien n'est corrigé.
  const invalides = section.tables.studio_revisions.flatMap((r) => {
    try { validateStudioDocument(r["document"]); return []; }
    catch (e) { return [`studio_revisions ${String(r["id"])} : document invalide (${e instanceof Error ? e.message : String(e)})`]; }
  });
  if (invalides.length) throw new StudioArchiveError(invalides);
  const warnings: string[] = [];
  const trust = verifyArchiveSignature(section.signature, section.manifest.hash, await verificationKeys(tx));
  const trusted = trust === "verifiee";

  let map: Map<string, string>;
  let reassigned: string[] = [];
  let targetEmails = new Map<string, string>();
  if (trusted) {
    const emails = [...new Set(section.accounts.map((a) => a.email.toLowerCase()).filter(Boolean))];
    const found = emails.length ? await rows(tx, sql`SELECT jsonb_build_object('id', id, 'email', lower(email)) AS row FROM users WHERE lower(email) IN (${sql.join(emails.map((e) => sql`${e}`), sql`, `)})`) : [];
    ({ map, reassigned } = mapStudioAccounts(section.accounts, new Map(found.map((r) => [r["email"] as string, r["id"] as string])), importerId));
    const targets = [...new Set([...map.values(), importerId])];
    const targetRows = await rows(tx, sql`SELECT jsonb_build_object('id', id, 'email', email) AS row FROM users WHERE id IN (${sql.join(targets.map((id) => sql`${id}`), sql`, `)})`);
    targetEmails = new Map(targetRows.map((r) => [r["id"] as string, r["email"] as string]));
  } else {
    // Rien n'est cru : tout acteur cité (auteur, approbateur, diffuseur, responsable) devient le compte qui restaure.
    map = new Map(section.accounts.map((a) => [a.id, importerId]));
  }
  const tables = Object.fromEntries(STUDIO_ARCHIVE_TABLES.map((t) => [t, remapStudioRows(t, section.tables[t], projectId, map)])) as Record<StudioArchiveTable, StudioArchiveRow[]>;

  // Identifiants globaux déjà présents : la base est celle d'origine (ou en a reçu une copie) — rien n'est écrasé.
  let collision = false;
  for (const t of STUDIO_IDENTITY_TABLES) {
    const key = STUDIO_TABLE_KEYS[t][0]!;
    const ids = tables[t].map((r) => r[key] as string);
    if (!ids.length) continue;
    const res = await tx.execute(sql`SELECT 1 FROM ${table(t)} WHERE ${sql.raw(`"${key}"`)} IN (${sql.join(ids.map((id) => sql`${id}`), sql`, `)}) LIMIT 1`);
    if (res.rows.length) { collision = true; break; }
  }
  const studioCount = tables.studio_studies.length;
  let restored = false;
  let downgraded = 0;
  if (!trusted) {
    warnings.push(TRUST_WARNING[trust]);
    warnings.push("Auteurs, approbations, acteurs des publications, responsables des observations, personnes chargées des tâches et auteurs des décisions attribués au compte qui restaure ; droits et préférences d'outils non repris.");
    const declared = [...new Set(section.accounts.map((a) => a.email).filter(Boolean))].sort();
    if (declared.length) warnings.push(`Auteurs d'origine déclarés (non vérifiés) : ${declared.join(", ")}.`);
  }
  if (collision) {
    warnings.push(`Données Studio non restaurées : leurs identifiants existent déjà dans cette base (projet d'origine présent) ; ${accord(studioCount, "étude reste", "études restent")} dans le projet d'origine.`);
  } else if (studioCount || tables.studio_publications.length) {
    let publications = tables.studio_publications;
    let extraEvents: StudioArchiveRow[] = [];
    let requirementSets = tables.studio_requirement_sets;
    let clearedAcceptances = 0;
    if (trusted) {
      // Comptes cités dans les champs JSON (STUDIO_JSON_ACCOUNT_FIELDS) : même correspondance que les colonnes. L'archive
      // a déjà été vérifiée telle qu'écrite (manifeste, empreintes, signature) : la réattribution vient après.
      // Seuls les comptes RETROUVÉS par leur adresse sont repris : une acceptation d'un compte absent de cette base est
      // retirée (jamais attribuée au compte qui restaure, qui n'a pas accepté).
      const reassignedIds = new Set(section.accounts.filter((a) => reassigned.includes(a.email || a.id)).map((a) => a.id));
      const found = new Map([...map].filter(([source]) => !reassignedIds.has(source)).map(([source, target]) => [source, { id: target, email: targetEmails.get(target) ?? "" }]));
      const j = remapStudioJsonAccounts(requirementSets, found);
      requirementSets = j.sets;
      if (j.cleared) {
        const emailOf = new Map(section.accounts.map((a) => [a.id, a.email]));
        const who = j.clearedAccounts.map((id) => emailOf.get(id) || id).join(", ");
        warnings.push(`Exigences : ${accord(j.cleared, "acceptation de référence partenaire non reprise", "acceptations de référence partenaire non reprises")} (acceptant absent de cette base : ${who}) : les références redeviennent « non acceptées » et doivent être acceptées à nouveau.`);
      }
    } else {
      const d = distrustStudioPublications(publications, tables.studio_variants, importerId, new Date().toISOString(), () => newId("studio_publication_event"));
      ({ publications, downgraded } = d);
      extraEvents = d.events;
      ({ sets: requirementSets, cleared: clearedAcceptances } = distrustRequirementSets(requirementSets));
    }
    for (const t of [
      "studio_studies", "studio_variants", "studio_revisions", "studio_comments", "studio_observations", "studio_observation_events",
      "studio_observation_links", "studio_observation_tasks", "studio_observation_task_events", "studio_observation_decisions", "studio_study_steps",
    ] as const) await insertRows(tx, t, tables[t]);
    // Site repris par une étude : la référence est recontrôlée comme à la reprise, avec les droits du compte qui restaure.
    const sites = await sitesRepris(tx, importerId, tables.studio_etudes_sites);
    await insertRows(tx, "studio_etudes_sites", sites.lignes);
    if (sites.ecartes) warnings.push(`${accord(sites.ecartes, "site d'étude non repris", "sites d'étude non repris")} : référence illisible, ou source GeoData absente de cette base ou fermée à votre compte. Reprenez le site depuis l'Analyse de sites.`);
    // Exigences (lot E.1) : versions insérées (append-only, déclencheur UPDATE intact), puis contrôles qui les citent.
    await insertRows(tx, "studio_requirement_sets", requirementSets);
    await insertRows(tx, "studio_requirement_checks", tables.studio_requirement_checks);
    // Ajustements du métré (E.3-05) : journal append-only inséré tel quel (déclencheur UPDATE intact) ; archive non
    // vérifiée : auteurs = compte qui restaure (colonne author_id, comme tout acteur), contenu inchangé.
    await insertRows(tx, "studio_quantity_adjustments", tables.studio_quantity_adjustments);
    if (!trusted && tables.studio_quantity_adjustments.length) warnings.push(`${accord(tables.studio_quantity_adjustments.length, "ajustement du métré repris, attribué", "ajustements du métré repris, attribués")} au compte qui restaure : valeurs, motifs, dates et révisions d'origine conservés.`);
    // Feuilles composées puis dossiers qui les citent (E.3-02 / E.3-03) : définitions et ordre conservés tels quels.
    await insertRows(tx, "studio_sheets", tables.studio_sheets);
    await insertRows(tx, "studio_dossiers", tables.studio_dossiers);
    if (clearedAcceptances) warnings.push(`${accord(clearedAcceptances, "acceptation de référence partenaire non reprise", "acceptations de référence partenaire non reprises")} : les références redeviennent « non acceptées » et doivent être acceptées à nouveau.`);
    // Volumes adressés par leur contenu : un volume déjà présent est le même fichier (même SHA-256).
    await insertRows(tx, "volumes", tables.volumes, "ignore");
    await insertRows(tx, "studio_publications", publications);
    await insertRows(tx, "studio_publication_events", [...tables.studio_publication_events, ...extraEvents]);
    restored = true;
    if (downgraded) warnings.push(`${accord(downgraded, "publication approuvée ou diffusée remise", "publications approuvées ou diffusées remises")} « à relire » (en revue, diffusion retirée à la restauration) : manifeste et paquet conservés et lisibles, nouvelle approbation exigée avant toute diffusion.`);
    if (reassigned.length) warnings.push(`Historique Studio : auteur technique réattribué au compte qui restaure pour ${accord(reassigned.length, "compte absent de cette base", "comptes absents de cette base")} (${reassigned.join(", ")}).`);
  }
  if (!trusted) return { warnings, trust, restored, downgraded };

  // Droits : membres retrouvés par leur adresse, rôle et date conservés ; le compte qui restaure est propriétaire.
  const reassignedIds = new Set(section.accounts.filter((a) => reassigned.includes(a.email || a.id)).map((a) => a.id));
  const retrouve = (row: StudioArchiveRow) => !reassignedIds.has(row["user_id"] as string);
  const members = remapStudioRows("project_members", section.tables.project_members.filter(retrouve), projectId, map)
    .filter((m) => m["user_id"] !== importerId && archivedShareRole(m["role"]));
  // Lot OP-PONT : `project_members` est une vue — chaque membre retrouvé reçoit son partage sur une participation (rôle
  // `acces`, export de l'archive, NULL antérieur à E2 = TRUE, invitant et date conservés) ; un partage existant n'est
  // jamais écrasé (comme l'ancien `ON CONFLICT DO NOTHING`).
  for (const m of members) {
    await grantShare(tx, {
      projectId, userId: m["user_id"] as string, role: archivedShareRole(m["role"])!, canExport: (m["can_export"] as boolean | null | undefined) ?? null,
      invitedBy: String(m["invited_by"] ?? ""), grantedAt: m["created_at"] ? new Date(m["created_at"] as string) : new Date(), grantedBy: null, mode: "if-absent",
    });
  }
  const lostMembers = section.tables.project_members.length - members.length;
  if (lostMembers > 0) warnings.push(`Droits : ${accord(lostMembers, "membre non repris", "membres non repris")} (compte absent de cette base ou compte qui restaure).`);
  const owner = section.accounts.find((a) => a.id === section.ownerId);
  if (owner && map.get(owner.id) !== importerId) warnings.push(`Droits : le propriétaire d'origine (${owner.email}) n'est pas propriétaire du projet restauré.`);
  // Préférences d'outils : reprises seulement pour un compte retrouvé qui n'en a pas (jamais écrasées).
  await insertRows(tx, "studio_tool_preferences", remapStudioRows("studio_tool_preferences", section.tables.studio_tool_preferences.filter(retrouve), projectId, map), "ignore");
  return { warnings, trust, restored, downgraded };
}
