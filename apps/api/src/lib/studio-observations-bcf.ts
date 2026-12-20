/**
 * Échange BCF 2.1 minimal des observations Studio (IF-010, E.6-04 ; lot PUB). Règles pures : `@parcours/atelier-model`
 * (`studio/echanges/bcf-observations.ts`).
 *
 *   - Export (`read`) : les observations lisibles par l'acteur (audience respectée) en `.bcfzip` ; Guid de sujet dérivé
 *     de l'identité interne, jamais l'identité interne elle-même.
 *   - Import (`write` : propriétaire ou éditeur ; l'importateur devient responsable des sujets créés, à réattribuer) :
 *     chaque sujet NOUVEAU dans son contexte (projet BCF déclaré, sinon empreinte du fichier) devient une observation
 *     distincte (note d'origine = titre et description, catégorie / gravité reprises seulement si elles appartiennent au
 *     vocabulaire décidé, sinon « non évaluée »), avec la référence BCF (Guid, contexte, fichier, date). Un sujet déjà
 *     importé dans le même contexte est reconnu sans rien réécrire ; un même Guid venu d'un autre contexte ne touche à
 *     aucune observation existante ; un sujet absent ne clôt rien ; un objet cité inconnu reste une référence.
 * Pièces justificatives : téléchargées par leur empreinte (`GET …/observations/:id/pieces/:sha256`), droit `read`.
 */
import { createHash } from "node:crypto";
import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import {
  guidStable, studioContexteBcf, studioExporterBcf, studioGuidBcf, studioLireBcf, studioPlanImportBcf, studioSujetsBcf, studioResoudreLienBcf, studioIfcProduitsBcf, validateStudioDocument, type StudioObservationPourBcf, type StudioPlanImportBcf,
} from "@parcours/atelier-model";
import { db } from "../db/client.js";
import { studioComments, studioObservations, studioRevisions, studioVariants, users, volumes, type StudioObservationCategorie, type StudioObservationGravite } from "../db/schema.js";
import { newId } from "./ids.js";
import { roleAllows } from "./owned-project.js";
import { StudioRequestError, studioArchivedRefusal, studioIdentifierSchema, type StudioScope } from "./studio-commands.js";
import { assignable, audienceFilter, constaterDans, hashOf, insertObservationRows, lockedVariant, notFound, observationViews, scopedVariant, type Lecteur } from "./studio-commentaires.js";
import { OBSERVATION_CATEGORIES, OBSERVATION_GRAVITES } from "./studio-observations.js";
import { inflateBcfBorne } from "./studio-bcf-inflate.js";
import { contenuVolume } from "./stockage-objet/index.js";

export const studioBcfImportSchema = z.object({
  /** Fichier `.bcfzip` encodé en base64 (8 Mo au plus une fois décodé). */
  fichierBase64: z.string().min(1).max(11_200_000),
  requestId: studioIdentifierSchema.optional(),
}).strict();

const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

/** `.bcfzip` des observations de la variante lisibles par l'acteur. */
export async function exporterObservationsBcf(scope: StudioScope, actorId: string): Promise<{ body: Buffer; fileName: string; sujets: number }> {
  const variant = await scopedVariant(scope, actorId, "read");
  const lecteur: Lecteur = { actorId, role: variant.access.role, archived: variant.archived !== null || variant.studyArchived !== null, constater: constaterDans(variant.access, scope.studyId, variant.id) };
  const vues = await observationViews(variant.id, null, lecteur);
  const ids = [...vues.keys()];
  const notes = ids.length ? await db.select({ id: studioComments.id, body: studioComments.body, objectIds: studioComments.objectIds, revisionId: studioComments.revisionId, createdAt: studioComments.createdAt, email: users.email })
    .from(studioComments).leftJoin(users, eq(users.id, studioComments.authorId)).where(inArray(studioComments.id, ids)).orderBy(asc(studioComments.createdAt), asc(studioComments.id)) : [];
  const revisions = [...new Set(notes.flatMap(n => n.revisionId && vues.get(n.id)?.bcfRefs.some(r => r.liaison?.version === 1) ? [n.revisionId] : []))];
  const lignes = revisions.length ? await db.select({ id: studioRevisions.id, document: studioRevisions.document })
    .from(studioRevisions).where(and(eq(studioRevisions.variantId, variant.id), inArray(studioRevisions.id, revisions))) : [];
  const index = new Map(lignes.map(r => [r.id, produitsStudioBcf(scope, r.id, r.document)]));
  // GUID natifs réservés d'abord (dérivés de l'identité interne) : un retour BCF qui reprend le GUID d'une observation
  // native exporte sous son propre GUID dérivé ; son GUID d'origine reste dans sa référence d'import (rejeu reconnu).
  const guids = new Set<string>(notes.map((n) => studioGuidBcf(vues.get(n.id)!.issueId)));
  const obs: StudioObservationPourBcf[] = notes.map((n) => {
    const v = vues.get(n.id)!;
    const body = n.body ?? "";
    const origine = v.bcfRefs.find(r => r.liaison?.version === 1);
    const liaison = origine?.liaison;
    const produits = n.revisionId ? index.get(n.revisionId) : undefined;
    const compos = (n.objectIds ?? []).flatMap(id => { const g = produits?.get(id); return g ? [g] : []; });
    const guidOrigine = origine && !guids.has(origine.guid) ? origine.guid : undefined;
    if (guidOrigine) guids.add(guidOrigine);
    // Les GUID IFC reçus et non résolus sont réécrits tels quels (sans valoir liaison native ni provenance) :
    // l'outil d'origine retrouve sa sélection ; les identités résolues viennent de la révision.
    // Même règle que le résolveur : un GUID porté par plusieurs produits est ambigu, donc non résolu, et reste réécrit.
    const occurrences = new Map<string, number>();
    for (const g of produits && liaison && !liaison.motif ? produits.values() : []) occurrences.set(g, (occurrences.get(g) ?? 0) + 1);
    const connus = new Set([...occurrences].flatMap(([g, k]) => (k === 1 ? [g] : [])));
    const recus = liaison ? liaison.vue.composants.filter(g => !connus.has(g)) : [];
    const vue = liaison ? { ...liaison.vue, composants: [...new Set([...(produits && !liaison.motif ? compos : []), ...recus])] } : undefined;
    return {
      issueId: v.issueId, ...(guidOrigine ? { guidOrigine } : {}), ...(vue ? { vue } : {}),
      // Preuve déjà vérifiée : liée au GUID réellement exporté (d'origine, ou dérivé en cas de collision avec une
      // observation native), sans toucher au GUID d'origine gardé dans la référence d'import (revue Codex C #829).
      ...(origine && vue && produits && n.revisionId && liaison?.provenance && !liaison.motif
        ? { provenance: { ...liaison.provenance, sujet: guidOrigine ?? studioGuidBcf(v.issueId), vue: vue.guid, source: sourceStudioBcf(scope, n.revisionId) } } : {}),
      titre: body.split("\n")[0]!.slice(0, 200) || v.issueId, description: body, statut: v.statut, categorie: v.categorie, gravite: v.gravite,
      creeLe: n.createdAt.toISOString(), auteur: n.email ?? v.authorId, responsable: v.responsableEmail || v.responsableId, objets: n.objectIds ?? [],
      journal: v.journal.map((e) => ({ seq: e.seq, action: e.action, at: e.at, acteur: e.actorEmail || e.actorId, note: e.note })),
    };
  });
  const body = Buffer.from(studioExporterBcf(studioSujetsBcf(obs), { id: scope.projectId, nom: variant.access.name }));
  return { body, fileName: `observations-${variant.id.slice(-8)}.bcfzip`, sujets: obs.length };
}

const sourceStudioBcf = (scope: StudioScope, revision: string) =>
  ({ flux: "studio", projet: scope.projectId, etude: scope.studyId, variante: scope.variantId, revision } as const);
function produitsStudioBcf(scope: StudioScope, revision: string, document: unknown) {
  return studioIfcProduitsBcf(validateStudioDocument(document), {
    studyName: scope.studyId, variantName: scope.variantId, revisionId: revision, timestamp: "1970-01-01T00:00:00",
    key: `${scope.studyId}|${scope.variantId}`,
  });
}

export interface ResultatImportBcf extends Omit<StudioPlanImportBcf, "nouveaux"> {
  crees: { guid: string; observationId: string; issueId: string }[];
  avertissements: string[];
  version: string | null;
}

/** Import d'un `.bcfzip` dans la variante : création des seuls sujets nouveaux dans leur contexte. */
export async function importerObservationsBcf(scope: StudioScope, actorId: string, input: z.infer<typeof studioBcfImportSchema>): Promise<ResultatImportBcf> {
  const octets = new Uint8Array(Buffer.from(input.fichierBase64, "base64"));
  if (octets.byteLength === 0 || octets.byteLength > 8 * 1024 * 1024) throw new StudioRequestError(400, { error: "invalid_input", code: "bcf_taille", message: "Fichier BCF vide ou de plus de 8 Mo." });
  let lecture: Awaited<ReturnType<typeof studioLireBcf>>;
  // Entrées DEFLATE (méthode 8) décompressées par `node:zlib`, bornées par entrée et par archive.
  try { lecture = await studioLireBcf(octets, inflateBcfBorne()); }
  catch (e) { throw new StudioRequestError(400, { error: "invalid_input", code: "bcf_illisible", message: e instanceof Error ? e.message : "Fichier BCF illisible." }); }
  const fichierSha256 = sha(octets);
  const contexte = studioContexteBcf(lecture.projetId, fichierSha256);
  return db.transaction(async (tx) => {
    const variant = await lockedVariant(tx, scope, actorId, "write");
    if (variant.lecteur.archived) studioArchivedRefusal();
    if (!roleAllows(variant.access.role, "write")) throw new StudioRequestError(403, { error: "forbidden", message: "Importer des observations exige le droit d'écriture (propriétaire ou éditeur)." });
    const responsable = await assignable(tx, variant.access, actorId);
    // Références BCF existantes de la variante (toutes audiences : la reconnaissance ne dépend pas de qui importe).
    const lignes = await tx.select({ commentId: studioObservations.commentId, issueId: studioObservations.issueId, refs: studioObservations.bcfRefs }).from(studioObservations).where(eq(studioObservations.variantId, variant.id));
    // Identités exportées par Fadi (GUID dérivé + point de vue de notre export, contexte de notre propre ZIP) : la
    // réimportation de notre ZIP reconnaît l'observation existante, sans création ; elles priment sur une référence
    // d'import au même GUID. Un retour externe qui reprend le GUID mais pas notre point de vue reste attribué à
    // l'extérieur (revue Codex C #829, #825 7883739008).
    const notreContexte = studioContexteBcf(guidStable(`fadi-studio-projet|${scope.projectId}`), fichierSha256);
    const vuesLues = new Map(lecture.sujets.map((s) => [s.guid, s.vue?.guid ?? null]));
    // Couple réellement exporté, même règle de collision que l'export : le GUID d'origine (H) quand aucun GUID dérivé
    // ne le réserve, sinon le GUID dérivé (D) ; toujours avec le point de vue de la référence d'origine. La référence
    // d'origine reste telle quelle ; seule notre identité (notre contexte) est ajoutée (revue Codex C #825 7884061356).
    // Attribution déterministe à usage unique, dans l'ordre de l'export (date puis identifiant de la note) : H va à la
    // première observation qui le porte, les suivantes sortent sous leur GUID dérivé (deux contextes tiers au même H/V).
    let natives: { issueId: string; guid: string; contexte: string }[] = [];
    if (contexte === notreContexte && lignes.length) {
      // Même tri SQL que l'export (date en microsecondes puis identifiant, collation de la base), jamais de retri JS :
      // Date.getTime() perd les microsecondes (revue Codex C #825 7884679523).
      const rang = new Map((await tx.select({ id: studioComments.id }).from(studioComments)
        .where(inArray(studioComments.id, lignes.map((o) => o.commentId))).orderBy(asc(studioComments.createdAt), asc(studioComments.id))).map((c, i) => [c.id, i]));
      const position = (id: string) => rang.get(id) ?? Number.POSITIVE_INFINITY;
      const ordre = [...lignes].sort((a, b) => position(a.commentId) - position(b.commentId));
      const reserves = new Set(lignes.map((o) => studioGuidBcf(o.issueId)));
      natives = ordre.flatMap((o) => {
        const origine = (o.refs ?? []).find((r) => r.liaison?.version === 1);
        const vue = origine?.liaison?.vue.guid ?? null;
        const libre = origine && !reserves.has(origine.guid) ? origine.guid : undefined;
        if (libre) reserves.add(libre);
        const guid = libre ?? studioGuidBcf(o.issueId);
        return vuesLues.has(guid) && vuesLues.get(guid) === vue ? [{ issueId: o.issueId, guid, contexte }] : [];
      });
    }
    const existantes = [...lignes.flatMap((o) => (o.refs ?? []).map((r) => ({ issueId: o.issueId, guid: r.guid, contexte: r.contexte }))), ...natives];
    // Objets connus : ceux de la révision de tête (un objet cité absent reste une référence, jamais une clôture).
    const connus = new Set<string>();
    const [tete] = await tx.select({ revisionId: studioRevisions.id, document: studioRevisions.document }).from(studioRevisions)
      .innerJoin(studioVariants, and(eq(studioVariants.id, studioRevisions.variantId), eq(studioVariants.headRevisionId, studioRevisions.id)))
      .where(eq(studioRevisions.variantId, variant.id)).limit(1);
    if (tete) { const d = validateStudioDocument(tete.document); for (const o of d.objects) connus.add(o.id); for (const a of d.architecture ?? []) connus.add(a.id); }
    const plan = studioPlanImportBcf(lecture, contexte, existantes, connus);
    const avertissements = [...lecture.avertissements];
    const cible = tete ? sourceStudioBcf(scope, tete.revisionId) : null;
    const correspond = (s: typeof plan.nouveaux[number]) => {
      const p = s.provenance?.source;
      return cible && p?.flux === "studio" && p.projet === cible.projet && p.etude === cible.etude && p.variante === cible.variante && p.revision === cible.revision;
    };
    const produits = tete && plan.nouveaux.some(correspond) ? produitsStudioBcf(scope, tete.revisionId, tete.document) : new Map<string, string>();
    const crees: ResultatImportBcf["crees"] = [];
    const maintenant = new Date().toISOString();
    for (const s of plan.nouveaux) {
      const id = newId("studio_comment");
      const body = [s.titre, s.description].filter(Boolean).join("\n").slice(0, 4000) || s.guid;
      const lien = studioResoudreLienBcf(s, cible, produits);
      if (lien.motif === "revision_differente") avertissements.push(`${s.guid} : révision différente ; lien non résolu.`);
      if (lien.inconnus.length && !lien.motif) {
        const ligne = plan.objetsInconnus.find(x => x.guid === s.guid);
        if (ligne) ligne.objets = [...new Set([...ligne.objets, ...lien.inconnus])];
        else plan.objetsInconnus.push({ guid: s.guid, objets: lien.inconnus });
      }
      await tx.insert(studioComments).values({ id, variantId: variant.id, revisionId: lien.revisionId, objectIds: lien.objectIds, parentId: null, authorId: actorId, body, audience: "equipe", payloadHash: hashOf({ action: "bcf", guid: s.guid, contexte }) });
      const categorie = (OBSERVATION_CATEGORIES as readonly string[]).includes(s.type ?? "") ? s.type as StudioObservationCategorie : undefined;
      const gravite = (OBSERVATION_GRAVITES as readonly string[]).includes(s.priorite ?? "") ? s.priorite as StudioObservationGravite : undefined;
      const note = `Importée de BCF (sujet ${s.guid}, contexte ${contexte})${s.objets.length ? ` ; objets cités : ${s.objets.join(", ")}` : ""}`.slice(0, 2000);
      await insertObservationRows(tx, {
        commentId: id, variantId: variant.id, responsableId: responsable, input: { note, ...(categorie ? { categorie } : {}), ...(gravite ? { gravite } : {}) }, actorId,
        hash: hashOf({ action: "bcf", guid: s.guid, contexte }), bcfRefs: [{ guid: s.guid, contexte, fichierSha256, importeLe: maintenant, ...(s.vue ? { liaison: { version: 1, vue: s.vue,
          ...(s.provenance ? { provenance: s.provenance } : {}), inconnus: lien.inconnus, ...(lien.motif ? { motif: lien.motif } : {}) } } : {}) }],
      });
      const [o] = await tx.select({ issueId: studioObservations.issueId }).from(studioObservations).where(eq(studioObservations.commentId, id)).limit(1);
      crees.push({ guid: s.guid, observationId: id, issueId: o!.issueId });
    }
    const { nouveaux: _n, ...reste } = plan;
    return { ...reste, crees, avertissements, version: lecture.version };
  });
}

/** Pièce justificative d'une observation lisible par l'acteur, vérifiée contre son empreinte. */
export async function lirePieceObservation(scope: StudioScope, actorId: string, observationId: string, sha256: string): Promise<{ body: Buffer; mime: string; name: string; sha256: string }> {
  const variant = await scopedVariant(scope, actorId, "read");
  const [o] = await db.select({ pieces: studioObservations.pieces }).from(studioObservations).innerJoin(studioComments, eq(studioComments.id, studioObservations.commentId))
    .where(and(eq(studioObservations.variantId, variant.id), eq(studioObservations.commentId, observationId), audienceFilter(variant.access.role))).limit(1);
  const piece = o?.pieces?.find((p) => p.sha256 === sha256);
  if (!piece) return notFound();
  const [v] = await db.select().from(volumes).where(eq(volumes.id, piece.sha256)).limit(1);
  const contenu = await contenuVolume(v);
  if (!contenu || sha(contenu) !== piece.sha256) throw new Error("studio_observation_piece_corrupt");
  return { body: Buffer.from(contenu), mime: piece.mime, name: piece.name, sha256: piece.sha256 };
}
