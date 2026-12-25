/**
 * « Mettre à jour » une variante Studio depuis sa Planche (lot IP-2). La copie d'origine est l'ancêtre d'une fusion à
 * trois voies avec la Planche d'aujourd'hui et la variante (`studioMettreAJourDepuisPlanche`, modèle pur) ; ce qui a été
 * changé dans Studio reste, un désaccord garde Studio sauf choix explicite.
 *
 *  - la copie d'origine se relit dans l'historique : commandes de l'import, juste avant la ligne « Source », ou copie
 *    gardée par la dernière mise à jour (colonne `fusion`). L'histoire se remonte aussi dans la variante d'origine ;
 *  - l'ancêtre suivant est la Planche convertie ce jour-là, jamais le résultat de la fusion : un désaccord où Studio a
 *    été gardé ne revient que si la Planche change encore ;
 *  - un import interrompu (ses premiers lots écrits, sans ligne « Source ») se termine de même : son ancêtre est ce que
 *    l'histoire en garde, ce qui manque s'ajoute, et la ligne « Source » est posée avec la révision qui termine ;
 *  - propriétaire de la Planche seulement (404 sinon) ; droit de modifier la variante exigé pour écrire ; aucune position
 *    dans la réponse, l'historique ni les messages (`lib/planche-vers-studio.ts`).
 *
 * L'écriture passe par `ecrireRevisionFusionStudio` (verrous, rejeu, journal, quota) : une révision `variant-merge`, que
 * « Annuler la dernière fusion » retire.
 */
import { createHash, randomUUID } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { applyStudioCommands, studioAnglesPerfectibles, validateStudioDocument, type StudioCommand, type StudioDocument, type StudioSourceExterne } from "@parcours/atelier-model";
import { IDENTIFIANT_PLANCHE } from "@parcours/sandbox-planche-model";
import { db, pool } from "../db/client.js";
import { studioRevisions, studioVariants } from "../db/schema.js";
import { calculerPlanche } from "./planche-a-part.js";
import type { FusionPlanche } from "./planche-calculs.js";
import { CONVERTISSEUR_PLANCHE, GENRES_COMMANDES } from "./planche-vers-studio.js";
import type { Querier } from "./step-rows.js";
import { loadProjectAccess, projectAccessRefusal } from "./owned-project.js";
import { assertAccess, createStudioVariant, ecrireRevisionFusionStudio, notFound, readStudioContext, studioIdentifierSchema, StudioRequestError, type StudioEcritureFusion, type StudioFusionEcrite } from "./studio-commands.js";
import { empreinteCorps, grapheEtude } from "./studio-fusion.js";
import { refusSaisie } from "./refus-saisie.js";

const portee = { projectId: studioIdentifierSchema, studyId: studioIdentifierSchema, variantId: studioIdentifierSchema };
const prendre = z.array(z.string().min(1).max(600)).max(2000).default([]);
const porteeSchema = z.object(portee).strict();
type PorteeMaj = z.infer<typeof porteeSchema>;
const copiesSchema = z.object({ projectId: studioIdentifierSchema }).strict();
/** Import interrompu : copier aussi les éléments à vérifier, case jamais cochée d'office. */
const aVerifier = z.boolean().default(false);
const apercuSchema = z.object({ ...portee, prendre, aVerifier }).strict();
/** Nom de la variante qui reçoit la mise à jour ; absent, la variante comparée la reçoit. */
const nouvelleVariante = z.string().trim().min(1).max(160).optional();
const appliquerSchema = z.object({ ...portee, nouvelleVariante, prendre, aVerifier, requestId: studioIdentifierSchema, baseRevisionId: studioIdentifierSchema, empreinte: z.string().regex(/^[0-9a-f]{64}$/) }).strict();
function lire<T>(schema: z.ZodType<T>, corps: unknown): T {
  const r = schema.safeParse(corps);
  if (!r.success) throw new StudioRequestError(400, refusSaisie(r.error));
  return r.data;
}

const sha256 = (texte: string): string => createHash("sha256").update(texte).digest("hex");
/** Fin des identifiants Studio d'une copie : stable d'un import à l'autre, sans recopier l'identifiant de la Planche. */
export const marquePlanche = (id: string): string => `pl-${sha256(id).slice(0, 8)}`;

interface PlancheLue { id: string; nom: string; version: number; modifie_le: Date; /** Texte JSON, lu par le calcul seulement. */ modele: string }
async function lirePlanche(id: string, compte: string): Promise<PlancheLue> {
  if (!IDENTIFIANT_PLANCHE.test(id)) return notFound();
  const l = (await pool.query<PlancheLue>("SELECT id, nom, version, modifie_le, modele::text AS modele FROM sandbox_planches WHERE proprietaire_id = $1 AND id = $2", [compte, id])).rows[0];
  return l ?? notFound();
}
/** Lignes « Source » de cette Planche : une seule, sauf dans une variante écrite avant le refus de la seconde, ou après une fusion de variantes. */
const sourcesDe = (doc: StudioDocument, plancheId: string): StudioSourceExterne[] => (doc.sources ?? []).filter((s) => s.format === "planche" && s.planche?.id === plancheId);

const decompresser = (copie: string): StudioCommand[] => JSON.parse(gunzipSync(Buffer.from(copie, "base64")).toString("utf8")) as StudioCommand[];
const PAR_LECTURE = 25;

/**
 * Dernière copie que décrit une ligne « Source » de la Planche, relue dans l'histoire de la variante ; null : introuvable.
 * Une ligne posée sans objet avant elle ne décrit aucune copie : la recherche continue plus haut.
 */
async function copieDOrigine(q: Querier, studyId: string, tete: string, sources: readonly StudioSourceExterne[]): Promise<{ source: StudioSourceExterne; copie: StudioCommand[] } | null> {
  const plancheId = sources[0]!.planche!.id, fin = `-${marquePlanche(plancheId)}`;
  const parents = new Map((await grapheEtude(q, studyId)).noeuds.map((n) => [n.id, n.parents]));
  const file = [tete], vus = new Set(file);
  /** L'import tient sur plusieurs lots : ses commandes se reconnaissent à la fin de leur identifiant. */
  const remonter = async (depart: string, avant: StudioCommand[]): Promise<StudioCommand[]> => {
    const out: StudioCommand[] = [];
    for (let id: string | undefined = depart, lot = avant; ;) {
      let i = lot.length;
      while (i > 0 && String((lot[i - 1]!.params as { id?: unknown }).id).endsWith(fin)) i--;
      out.unshift(...lot.slice(i));
      id = parents.get(id)?.[0];
      if (i > 0 || id === undefined) return out;
      const [parent] = await q.select({ envelope: studioRevisions.envelope }).from(studioRevisions).where(eq(studioRevisions.id, id)).limit(1);
      lot = [...(parent?.envelope?.commands ?? [])];
      if (!lot.length) return out;
    }
  };
  while (file.length) {
    const lot = file.splice(0, PAR_LECTURE);
    const lignes = new Map((await q.select({ id: studioRevisions.id, envelope: studioRevisions.envelope, fusion: studioRevisions.fusion }).from(studioRevisions).where(inArray(studioRevisions.id, lot))).map((l) => [l.id, l]));
    for (const id of lot) {
      const l = lignes.get(id), f = l?.fusion;
      const deFusion = f?.type === "planche" && f.plancheId === plancheId ? sources.find((s) => s.empreinteSha256 === f.empreinteSource) : undefined;
      if (f?.type === "planche" && deFusion) return { source: deFusion, copie: decompresser(f.copie) };
      const commandes = [...(l?.envelope?.commands ?? [])];
      let source: StudioSourceExterne | undefined;
      const n = commandes.findIndex((c) => { const p = c.params as Partial<StudioSourceExterne>; return c.toolId === "studio.source.declarer" && p.planche?.id === plancheId && !!(source = sources.find((s) => s.empreinteSha256 === p.empreinteSha256)); });
      if (n >= 0) { const copie = await remonter(id, commandes.slice(0, n)); if (copie.length) return { source: source!, copie }; }
      for (const p of parents.get(id) ?? []) if (!vus.has(p)) { vus.add(p); file.push(p); }
    }
  }
  return null;
}

/** Marques des Planches dont des objets sont dans le document. */
const marquesDe = (doc: StudioDocument): Set<string> => new Set([...JSON.stringify(doc).matchAll(/-(pl-[0-9a-f]{8})"/g)].map((m) => m[1]!));

const idDe = (c: StudioCommand): string => String((c.params as { id?: unknown }).id);
const idsDuDocument = (doc: StudioDocument): Set<string> => new Set([...JSON.stringify(doc).matchAll(/"id":"([^"]+)"/g)].map((m) => m[1]!));
/** Références d'une commande à d'autres objets de la même copie. */
const referencesDe = (c: StudioCommand, fin: string): string[] => {
  const p = c.params as { layerId?: string; niveauId?: string; hostId?: string; target?: { id?: string }; visibleLayers?: string[] };
  return [p.layerId, p.niveauId, p.hostId, p.target?.id, ...(p.visibleLayers ?? [])].filter((x): x is string => typeof x === "string" && x.endsWith(fin));
};
/** De la copie d'un import précédent, ce qui était encore dans la variante quand l'import a repris, avec ce dont chaque objet se sert. */
function encoreLa(copie: readonly StudioCommand[], la: ReadonlySet<string>, fin: string): StudioCommand[] {
  const gardes = new Set<string>();
  return copie.filter((c) => { const id = idDe(c), garde = la.has(id) && referencesDe(c, fin).every((r) => gardes.has(r)); if (garde) gardes.add(id); return garde; });
}
/**
 * Import resté sans ligne « Source » : la dernière copie de cette Planche avant la tête. Un identifiant qui revient est
 * une retouche faite dans Studio, plus la copie ; s'il n'était plus dans la variante, il a été supprimé puis importé de
 * nouveau : la copie recommence là, avec ce que la variante gardait de la précédente. Vide : rien de cette Planche.
 */
async function copieInterrompue(q: Querier, studyId: string, tete: string, plancheId: string): Promise<StudioCommand[]> {
  const fin = `-${marquePlanche(plancheId)}`, parents = new Map((await grapheEtude(q, studyId)).noeuds.map((n) => [n.id, n.parents]));
  const chaine: string[] = [];
  for (let id: string | undefined = tete; id !== undefined; id = parents.get(id)?.[0]) chaine.unshift(id);
  let copie: StudioCommand[] = [], vus = new Set<string>();
  for (let i = 0; i < chaine.length; i += PAR_LECTURE) {
    const lot = chaine.slice(i, i + PAR_LECTURE);
    const lignes = new Map((await q.select({ id: studioRevisions.id, envelope: studioRevisions.envelope }).from(studioRevisions).where(inArray(studioRevisions.id, lot))).map((l) => [l.id, l.envelope]));
    for (const id of lot) {
      const commandes = lignes.get(id)?.commands ?? [];
      // Variante juste avant une commande, refaite seulement si un identifiant déjà copié revient dans ce lot.
      let etat: StudioDocument | undefined, ids = new Set<string>(), fait = 0;
      for (const [k, c] of commandes.entries()) {
        const cible = idDe(c);
        if (!cible.endsWith(fin) || !(c.toolId in GENRES_COMMANDES)) continue;
        if (vus.has(cible)) {
          const suite = commandes.slice(fait, k);
          if (!etat || suite.some((x) => !(x.toolId in GENRES_COMMANDES))) {
            etat ??= (await q.select({ document: studioRevisions.document }).from(studioRevisions).where(eq(studioRevisions.id, parents.get(id)![0]!)).limit(1))[0]!.document;
            if (suite.length) etat = applyStudioCommands(etat, suite);
            fait = k; ids = idsDuDocument(etat);
          } else for (const x of suite) ids.add(idDe(x));
          if (ids.has(cible)) continue;
          copie = encoreLa(copie, ids, fin);
          vus = new Set(copie.map(idDe));
        }
        vus.add(cible); copie.push(c);
      }
    }
  }
  return copie;
}

/** Premier convertisseur : il finissait droit les bouts des murs. */
const CONVERTISSEUR_BOUTS_DROITS = "planche-studio/1";
/**
 * Copie à jour de sa Planche, que la conversion d'aujourd'hui dessinerait mieux : seuls ses angles de murs l'ont fait
 * changer. Un import interrompu n'a pas de ligne « Source » qui dise son convertisseur : ses angles seuls le disent.
 */
const aAmeliorer = (doc: StudioDocument, plancheId: string, convertisseur = CONVERTISSEUR_BOUTS_DROITS): boolean => {
  const fin = `-${marquePlanche(plancheId)}`;
  return convertisseur === CONVERTISSEUR_BOUTS_DROITS && studioAnglesPerfectibles(doc, (id) => id.endsWith(fin));
};

export interface PlancheAMettreAJour { id: string; nom: string; version: number; enregistreeLe: string; interrompu?: true }
/**
 * L'histoire d'une révision ne change jamais : ce qu'elle dit de la copie d'une Planche se garde, au lieu d'être relu à
 * chaque retour dans l'onglet. Oui ou non seulement, borné, propre à ce serveur ; droits et versions sont relus chaque fois.
 */
const COPIES_LUES_MAX = 2_000;
const copiesLues = new Map<string, boolean>();
async function copieLisible(revisionId: string, plancheId: string, chercher: () => Promise<boolean>): Promise<boolean> {
  const cle = `${revisionId} ${plancheId}`, connue = copiesLues.get(cle);
  if (connue !== undefined) return connue;
  const lue = await chercher();
  if (copiesLues.size >= COPIES_LUES_MAX) copiesLues.delete(copiesLues.keys().next().value!);
  copiesLues.set(cle, lue);
  return lue;
}

/** Planches du compte plus récentes que leur copie dans la variante, que Fadi convertit mieux depuis, ou dont l'import a été interrompu. Un autre membre du projet reçoit une liste vide. */
export async function planchesAMettreAJour(compte: string, requete: unknown): Promise<PlancheAMettreAJour[]> {
  const scope = lire(porteeSchema, requete), lu = await readStudioContext(db, scope, compte);
  if (!lu.canWrite) return [];
  const doc = lu.revision.document, marques = marquesDe(doc);
  if (!marques.size && !(doc.sources ?? []).some((s) => s.format === "planche")) return [];
  const { rows } = await pool.query<Omit<PlancheLue, "modele">>("SELECT id, nom, version, modifie_le FROM sandbox_planches WHERE proprietaire_id = $1", [compte]);
  const out: PlancheAMettreAJour[] = [];
  for (const l of rows) {
    const s = sourcesDe(doc, l.id), fiche = { id: l.id, nom: l.nom, version: l.version, enregistreeLe: l.modifie_le.toISOString() };
    if (!s.length) { if (marques.has(marquePlanche(l.id)) && await copieLisible(lu.revision.id, l.id, async () => (await copieInterrompue(db, lu.study.id, lu.revision.id, l.id)).length > 0)) out.push({ ...fiche, interrompu: true as const }); continue; }
    // Inscrite deux fois : proposée même sans version plus récente, car la mise à jour n'en garde qu'une.
    if ((s.length > 1 || l.version > s[0]!.planche!.version || aAmeliorer(doc, l.id, s[0]!.planche!.convertisseur)) && await copieLisible(lu.revision.id, l.id, async () => await copieDOrigine(db, lu.study.id, lu.revision.id, s) !== null)) out.push(fiche);
  }
  return out;
}

export interface CopieDePlanche { etude: { id: string; nom: string; varianteInitialeId: string }; variante: { id: string; nom: string }; copieLe: string | null; etat: "a-jour" | "ancienne" | "a-ameliorer" | "interrompue" | "independante" }
interface LigneCopie { revision_id: string; etude_id: string; etude: string; initiale: string; variante_id: string; variante: string; sources: { recuLe: string; planche: { version: number; convertisseur: string } }[]; independante: boolean }
/**
 * Variantes d'un projet qui portent déjà cette Planche, la plus récemment modifiée d'abord (IP-3b). La base n'extrait que
 * les lignes « Source » de la Planche, jamais le document ; un import interrompu n'en a pas et se reconnaît à la marque de
 * ses calques ou de ses niveaux, posés en premier. Seules les variantes que le compte peut modifier sont rendues, même
 * pendant qu'un autre compte tient le projet : l'écriture le dira. Dans une copie indépendante, la copie de la Planche a
 * reçu de nouvelles identités : elle ne se compare plus, sauf importée de nouveau depuis (sa ligne « Source » est autre).
 * Seul le document d'une copie à jour, faite par l'ancien convertisseur, est lu : ses angles disent s'il y a à améliorer.
 */
export async function copiesDePlanche(plancheId: string, compte: string, requete: unknown): Promise<CopieDePlanche[]> {
  const { projectId } = lire(copiesSchema, requete);
  if (!IDENTIFIANT_PLANCHE.test(plancheId)) return notFound();
  const planche = (await pool.query<{ version: number }>("SELECT version FROM sandbox_planches WHERE proprietaire_id = $1 AND id = $2", [compte, plancheId])).rows[0];
  if (!planche) return notFound();
  const acces = assertAccess(await loadProjectAccess(projectId, compte), compte, "read");
  const { rows } = await pool.query<LigneCopie>(
    `SELECT e.id AS etude_id, e.name AS etude, e.initial_variant_id AS initiale, v.id AS variante_id, v.name AS variante, r.id AS revision_id, c.sources, coalesce(i.independante, false) AS independante
       FROM studio_studies e JOIN studio_variants v ON v.study_id = e.id JOIN studio_revisions r ON r.id = v.head_revision_id
       CROSS JOIN LATERAL (SELECT jsonb_path_query_array(r.document, '$.sources[*] ? (@.format == "planche" && @.planche.id == $id)', jsonb_build_object('id', $2::text)) AS sources) c
       LEFT JOIN LATERAL (
         WITH RECURSIVE lignee AS (
           SELECT v.id, v.derived_from_variant_id AS origine, v.derivation_mode AS mode
           UNION SELECT p.id, p.derived_from_variant_id, p.derivation_mode FROM lignee l JOIN studio_variants p ON p.id = l.origine WHERE l.mode IS DISTINCT FROM 'copie')
         SELECT CASE WHEN jsonb_array_length(c.sources) > 0 THEN EXISTS (
                  SELECT 1 FROM jsonb_array_elements(c.sources) s, jsonb_path_query(d.document, '$.sources[*]') a WHERE a->>'id' = s->>'id' AND a->>'empreinteSha256' = s->>'empreinteSha256')
                ELSE jsonb_path_exists(d.document, $4::jsonpath) END AS independante
           FROM lignee l JOIN studio_revisions d ON d.variant_id = l.id AND d.parent_revision_id IS NULL WHERE l.mode = 'copie') i ON true
      WHERE e.project_id = $1 AND e.archived_at IS NULL AND v.archived_at IS NULL
        AND (jsonb_array_length(c.sources) > 0 OR jsonb_path_exists(r.document, $3::jsonpath) OR jsonb_path_exists(r.document, $4::jsonpath))
      ORDER BY r.created_at DESC, v.id`,
    [projectId, plancheId, ...["niveaux", "layers"].map((l) => `$.${l}[*].id ? (@ like_regex "-${marquePlanche(plancheId)}$")`)]);
  const copies = rows.filter((l) => [null, 423].includes(projectAccessRefusal(acces, compte, "modify", { studyId: l.etude_id, variantIds: [l.variante_id] })?.status ?? null)).map((l) => {
    const s = l.sources[0];
    return {
      etude: { id: l.etude_id, nom: l.etude, varianteInitialeId: l.initiale }, variante: { id: l.variante_id, nom: l.variante }, copieLe: s?.recuLe ?? null,
      revision: l.revision_id, convertisseur: s?.planche.convertisseur,
      etat: l.independante ? "independante" as const : !s ? "interrompue" as const : l.sources.length === 1 && s.planche.version >= planche.version ? "a-jour" as const : "ancienne" as const,
    };
  });
  const out: CopieDePlanche[] = [];
  for (const { revision, convertisseur, ...c } of copies) {
    const lue = c.etat === "a-jour" && convertisseur === CONVERTISSEUR_BOUTS_DROITS ? (await db.select({ document: studioRevisions.document }).from(studioRevisions).where(eq(studioRevisions.id, revision)).limit(1))[0] : undefined;
    out.push(lue && aAmeliorer(lue.document, plancheId, convertisseur!) ? { ...c, etat: "a-ameliorer" } : c);
  }
  return out;
}

type Etape = { source: StudioSourceExterne | null; sources: StudioSourceExterne[]; fusion: FusionPlanche };
/** Compare la Planche d'aujourd'hui à la variante, hors du serveur principal quand elle est grande. */
async function comparer(planche: PlancheLue, compte: string, studyId: string, tete: string, cible: StudioDocument, prendre: readonly string[], tous: boolean, o: { ecrire: boolean; signal?: AbortSignal | undefined }): Promise<Etape> {
  const sources = sourcesDe(cible, planche.id), origine = sources.length ? await copieDOrigine(db, studyId, tete, sources) : null, source = origine?.source ?? null;
  if (sources.length && !origine) throw new StudioRequestError(409, { error: "copie_introuvable" });
  const copie = origine?.copie ?? await copieInterrompue(db, studyId, tete, planche.id);
  if (!copie.length) throw new StudioRequestError(409, { error: "planche_absente" });
  const r = await calculerPlanche({ genre: "fusionner", modele: planche.modele, marque: marquePlanche(planche.id), copie, cible, prendre, tous: tous && !source, ecrire: o.ecrire }, compte, o.signal);
  if (r.statut === "occupe") throw new StudioRequestError(429, { error: "planche_occupee" });
  if (r.statut === "refuse") throw new StudioRequestError(409, { error: "planche_refusee", motif: r.motif });
  if (r.statut === "invalide") throw new StudioRequestError(422, { error: "mise_a_jour_invalide" });
  return { source, sources, fusion: r };
}

/** Aperçu : ce qui suivra la Planche, ce qui reste comme dans Studio, ce qui est à trancher. Rien n'est écrit. */
export async function apercuMajPlanche(plancheId: string, compte: string, corps: unknown, signal?: AbortSignal) {
  const { prendre: choix, aVerifier: tous, ...scope } = lire(apercuSchema, corps), planche = await lirePlanche(plancheId, compte);
  const lu = await readStudioContext(db, scope, compte);
  const { source, sources, fusion: { nonCopies, manquants, maj } } = await comparer(planche, compte, lu.study.id, lu.revision.id, lu.revision.document, choix, tous, { ecrire: false, signal });
  return {
    planche: { id: planche.id, nom: planche.nom, version: planche.version, enregistreeLe: planche.modifie_le.toISOString() }, copieLe: source?.recuLe ?? null,
    baseRevisionId: lu.revision.id, canWrite: lu.canWrite, memeVersion: !!source && planche.version <= source.planche!.version, convertisseurChange: source ? source.planche!.convertisseur !== CONVERTISSEUR_PLANCHE : aAmeliorer(lu.revision.document, planche.id), sourceEnDouble: sources.length > 1, nonCopies,
    ...(!source && manquants.nombre ? { aVerifier: manquants } : {}), ...maj,
  };
}

/** Application de l'aperçu accepté : une révision ; refus si la variante ou la Planche a changé depuis (409). */
export async function appliquerMajPlanche(plancheId: string, compte: string, corps: unknown): Promise<StudioFusionEcrite> {
  const { prendre: choix, aVerifier: tous, requestId, baseRevisionId, empreinte, nouvelleVariante: nom, ...scope } = lire(appliquerSchema, corps);
  if (nom !== undefined) return appliquerDansNouvelleVariante(plancheId, compte, { ...scope, prendre: choix, aVerifier: tous, requestId, baseRevisionId, empreinte, nom });
  // Comparée avant la transaction, sur la révision acceptée : le verrou du projet n'attend pas ce calcul. Une révision
  // déjà remplacée ne se compare pas ; un envoi répété retrouve sa réponse, tout autre est refusé sous le verrou.
  const planche = await lirePlanche(plancheId, compte), lu = await readStudioContext(db, scope, compte);
  const etape = lu.revision.id === baseRevisionId ? await comparer(planche, compte, lu.study.id, lu.revision.id, lu.revision.document, choix, tous, { ecrire: true }) : null;
  const payloadHash = empreinteCorps({ operation: "planche", plancheId, ...scope, prendre: choix, aVerifier: tous, requestId, baseRevisionId, empreinte });
  return ecrireRevisionFusionStudio(scope, compte, requestId, payloadHash, async (_t, tete) => {
    if (baseRevisionId !== tete.revisionId || !etape) throw new StudioRequestError(409, { error: "stale_revision", headRevisionId: tete.revisionId, baseRevisionId });
    return ecritureMaj(planche, etape, empreinte, choix);
  });
}

/**
 * Même mise à jour, reçue par une variante dérivée : celle d'origine ne change pas. La comparaison acceptée est refaite sur
 * sa révision et contrôlée avant toute écriture ; la dérivation refuse, sous le verrou, une origine modifiée depuis. Coupée
 * entre les deux écritures, la même demande retrouve la variante déjà créée et la termine.
 */
async function appliquerDansNouvelleVariante(plancheId: string, compte: string, o: PorteeMaj & { prendre: string[]; aVerifier: boolean; requestId: string; baseRevisionId: string; empreinte: string; nom: string }): Promise<StudioFusionEcrite> {
  const { projectId, studyId, variantId, prendre: choix, baseRevisionId, empreinte, requestId, nom } = o;
  const planche = await lirePlanche(plancheId, compte), lu = await readStudioContext(db, { projectId, studyId, variantId }, compte, baseRevisionId);
  if (lu.archived) throw new StudioRequestError(409, { error: "archived" });
  const etape = await comparer(planche, compte, studyId, baseRevisionId, lu.revision.document, choix, o.aVerifier, { ecrire: true });
  const demande = `${sha256(requestId).slice(0, 32)}-variante`;
  // Demande déjà servie, puis Planche changée : l'écriture ci-dessous rend sa réponse au lieu d'un refus.
  const servie = (await db.select({ id: studioVariants.id }).from(studioVariants).where(and(eq(studioVariants.studyId, studyId), eq(studioVariants.creationRequestId, demande))).limit(1)).length > 0;
  if (etape.fusion.maj.empreinte !== empreinte && !servie) throw new StudioRequestError(409, { error: "apercu_perime" });
  const derivee = await createStudioVariant(projectId, studyId, compte, nom, demande, { variantId, revisionId: baseRevisionId, siTete: true });
  return ecrireRevisionFusionStudio({ projectId, studyId, variantId: derivee.variant.id }, compte, requestId, empreinteCorps({ operation: "planche-variante", plancheId, ...o }), async (_t, tete) => {
    if (tete.revisionId !== derivee.revision.id) throw new StudioRequestError(409, { error: "stale_revision", headRevisionId: tete.revisionId, baseRevisionId: derivee.revision.id });
    // Coupée après la dérivation, puis Planche changée : la variante existe, l'écran y ouvre la comparaison du jour.
    if (etape.fusion.maj.empreinte !== empreinte) throw new StudioRequestError(409, { error: "variante_sans_maj", variantId: derivee.variant.id });
    return ecritureMaj(planche, etape, empreinte, choix);
  });
}

/** Révision qu'écrit une mise à jour acceptée : document fusionné, ligne « Source » redatée, copie de référence suivante. */
function ecritureMaj(planche: PlancheLue, { source, sources, fusion: { maj, objets, empreinteSource, ecriture } }: Etape, empreinte: string, choix: string[]): StudioEcritureFusion {
  if (maj.empreinte !== empreinte) throw new StudioRequestError(409, { error: "apercu_perime" });
  const nouvelle: StudioSourceExterne = {
    ...(source ?? { id: randomUUID(), type: "source", format: "planche", auteur: null, uniteLue: "m", uniteRetenue: "m", facteur: 1, repereSource: null, transformation: "identite", restrictions: null }),
    nomFichier: planche.nom.trim() || source?.nomFichier || "Planche sans titre", versionFormat: CONVERTISSEUR_PLANCHE, empreinteSha256: empreinteSource, recuLe: new Date().toISOString(), objets,
    planche: { id: planche.id, version: planche.version, enregistreeLe: planche.modifie_le.toISOString(), convertisseur: CONVERTISSEUR_PLANCHE },
  };
  // Une Planche inscrite deux fois ne garde que la ligne redatée.
  const { document, copie } = ecriture!, enTrop = new Set(sources.filter((s) => s.id !== source?.id).map((s) => s.id)), gardees = (document.sources ?? []).filter((s) => !enTrop.has(s.id));
  return {
    document: validateStudioDocument({ ...document, sources: source ? gardees.map((s) => (s.id === source.id ? nouvelle : s)) : [...gardees, nouvelle] }), source: "variant-merge",
    fusion: { type: "planche", plancheId: planche.id, version: planche.version, empreinteSource, convertisseur: CONVERTISSEUR_PLANCHE, prendre: choix, desaccords: maj.desaccords.length, empreinte: maj.empreinte, copie },
  };
}
