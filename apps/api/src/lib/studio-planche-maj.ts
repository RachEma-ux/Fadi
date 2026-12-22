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
import { gunzipSync, gzipSync } from "node:zlib";
import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { applyStudioCommands, newStudioDocument, studioMettreAJourDepuisPlanche, validateStudioDocument, type StudioCommand, type StudioDocument, type StudioMiseAJour, type StudioSourceExterne } from "@parcours/atelier-model";
import { IDENTIFIANT_PLANCHE, lireModelePlanche } from "@parcours/sandbox-planche-model";
import { db, pool } from "../db/client.js";
import { studioRevisions } from "../db/schema.js";
import { compterObjets, CONVERTISSEUR_PLANCHE, convertirPlanche, GENRES_COMMANDES, type ElementsAVerifier } from "./planche-vers-studio.js";
import { accessAllows, EXPORT_DE_LA_SOURCE, loadProjectAccess } from "./owned-project.js";
import type { Querier } from "./step-rows.js";
import { ecrireRevisionFusionStudio, notFound, readStudioContext, studioIdentifierSchema, StudioRequestError, type StudioFusionEcrite } from "./studio-commands.js";
import { empreinteCorps, grapheEtude } from "./studio-fusion.js";

const portee = { projectId: studioIdentifierSchema, studyId: studioIdentifierSchema, variantId: studioIdentifierSchema };
const prendre = z.array(z.string().min(1).max(600)).max(2000).default([]);
const porteeSchema = z.object(portee).strict();
/** Import interrompu : copier aussi les éléments à vérifier, case jamais cochée d'office. */
const aVerifier = z.boolean().default(false);
const apercuSchema = z.object({ ...portee, prendre, aVerifier }).strict();
const appliquerSchema = z.object({ ...portee, prendre, aVerifier, requestId: studioIdentifierSchema, baseRevisionId: studioIdentifierSchema, empreinte: z.string().regex(/^[0-9a-f]{64}$/) }).strict();
function lire<T>(schema: z.ZodType<T>, corps: unknown): T {
  const r = schema.safeParse(corps);
  if (!r.success) throw new StudioRequestError(400, { error: "invalid_input", details: r.error.flatten() });
  return r.data;
}

const sha256 = (texte: string): string => createHash("sha256").update(texte).digest("hex");
/** Fin des identifiants Studio d'une copie : stable d'un import à l'autre, sans recopier l'identifiant de la Planche. */
export const marquePlanche = (id: string): string => `pl-${sha256(id).slice(0, 8)}`;

interface PlancheLue { id: string; nom: string; version: number; modifie_le: Date; modele: unknown }
async function lirePlanche(id: string, compte: string): Promise<PlancheLue> {
  if (!IDENTIFIANT_PLANCHE.test(id)) return notFound();
  const l = (await pool.query<PlancheLue>("SELECT id, nom, version, modifie_le, modele FROM sandbox_planches WHERE proprietaire_id = $1 AND id = $2", [compte, id])).rows[0];
  return l ?? notFound();
}
/** Lignes « Source » de cette Planche : une seule, sauf dans une variante écrite avant le refus de la seconde, ou après une fusion de variantes. */
const sourcesDe = (doc: StudioDocument, plancheId: string): StudioSourceExterne[] => (doc.sources ?? []).filter((s) => s.format === "planche" && s.planche?.id === plancheId);

const compresser = (l: readonly StudioCommand[]): string => gzipSync(JSON.stringify(l)).toString("base64");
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

const composer = (commandes: readonly StudioCommand[]): StudioDocument => {
  let doc = newStudioDocument("planche");
  for (let i = 0; i < commandes.length; i += 500) doc = applyStudioCommands(doc, commandes.slice(i, i + 500));
  return doc;
};

export interface PlancheAMettreAJour { id: string; nom: string; version: number; enregistreeLe: string; interrompu?: true }
/** Planches du compte plus récentes que leur copie dans la variante, ou dont l'import a été interrompu. Un autre membre du projet reçoit une liste vide. */
export async function planchesAMettreAJour(compte: string, requete: unknown): Promise<PlancheAMettreAJour[]> {
  const scope = lire(porteeSchema, requete), lu = await readStudioContext(db, scope, compte);
  if (!lu.canWrite) return [];
  const doc = lu.revision.document, marques = marquesDe(doc);
  if (!marques.size && !(doc.sources ?? []).some((s) => s.format === "planche")) return [];
  const { rows } = await pool.query<Omit<PlancheLue, "modele">>("SELECT id, nom, version, modifie_le FROM sandbox_planches WHERE proprietaire_id = $1", [compte]);
  const out: PlancheAMettreAJour[] = [];
  for (const l of rows) {
    const s = sourcesDe(doc, l.id), fiche = { id: l.id, nom: l.nom, version: l.version, enregistreeLe: l.modifie_le.toISOString() };
    if (!s.length) { if (marques.has(marquePlanche(l.id)) && (await copieInterrompue(db, lu.study.id, lu.revision.id, l.id)).length) out.push({ ...fiche, interrompu: true as const }); continue; }
    // Inscrite deux fois : proposée même sans version plus récente, car la mise à jour n'en garde qu'une.
    if ((s.length > 1 || l.version > s[0]!.planche!.version) && await copieDOrigine(db, lu.study.id, lu.revision.id, s)) out.push(fiche);
  }
  return out;
}

interface Aujourdhui { planche: PlancheLue; commandes: StudioCommand[]; aVerifier: ElementAVerifier[]; ordre: StudioCommand[]; noms: Record<string, string>; empreinteSource: string }
async function plancheConvertie(id: string, compte: string): Promise<Aujourdhui> {
  const planche = await lirePlanche(id, compte), modele = lireModelePlanche(planche.modele);
  const r = modele ? convertirPlanche(modele, marquePlanche(planche.id)) : ({ statut: "refuse", motif: "illisible" } as const);
  if (r.statut === "refuse") throw new StudioRequestError(409, { error: "planche_refusee", motif: r.motif });
  return { planche, commandes: r.commandes, aVerifier: r.aVerifier?.elements ?? [], ordre: r.aVerifier?.commandes ?? [], noms: r.noms, empreinteSource: sha256(JSON.stringify(planche.modele)) };
}

type ElementAVerifier = ElementsAVerifier["elements"][number];
const parametres = (c: StudioCommand) => c.params as { id?: string; target?: { id?: string }; layerId?: string; niveauId?: string; visibleLayers?: string[] };
/**
 * Planche d'aujourd'hui telle que cette variante la suit. Un élément à vérifier (dessin qui a contenu un site importé)
 * déjà copié reste suivi, avec le niveau ou le calque dont il se sert ; un autre reste dans la Planche, et il est compté.
 * `tous` : la personne termine un import interrompu et a coché « Copier aussi », les autres entrent donc avec le reste.
 */
function suivie(p: Aujourdhui, copie: readonly StudioCommand[], tous = false): { commandes: StudioCommand[]; objets: number; nonCopies: { nombre: number; volumes: number }; manquants: { nombre: number; volumes: number; noms: string[] } } {
  const copies = new Set(copie.map((c) => parametres(c).id)), a = (e: ElementAVerifier, ids: ReadonlySet<string | undefined>) => e.commandes.some((c) => ids.has(parametres(c).target?.id ?? parametres(c).id));
  const copiees = p.aVerifier.filter((e) => a(e, copies)), servis = new Set(copiees.flatMap((e) => e.commandes.flatMap((c) => [parametres(c).layerId, parametres(c).niveauId])));
  const suivis = p.aVerifier.filter((e) => copiees.includes(e) || a(e, servis)), manquants = p.aVerifier.filter((e) => e.compte && !suivis.includes(e));
  const gardees = tous ? p.aVerifier : suivis, reste = tous ? [] : manquants;
  const compte = (l: readonly ElementAVerifier[]) => ({ nombre: l.length, volumes: l.filter((e) => e.commandes.some((c) => c.toolId === "studio.subdivision.creer")).length });
  const retenues = new Set(gardees.flatMap((e) => e.commandes)), commandes = [...p.commandes, ...p.ordre.filter((c) => retenues.has(c))];
  // Une scène suivie ne cite que les calques qui sont dans la variante.
  const calques = new Set(["default", ...commandes.flatMap((c) => (c.toolId === "studio.calque.creer" ? [parametres(c).id!] : []))]);
  return {
    commandes: commandes.map((c) => (c.toolId === "studio.scene.creer" ? { ...c, params: { ...c.params, visibleLayers: parametres(c).visibleLayers!.filter((x) => calques.has(x)) } } as StudioCommand : c)),
    objets: compterObjets(commandes), nonCopies: compte(reste), manquants: { ...compte(manquants), noms: manquants.flatMap((e) => (e.nom ? [e.nom] : [])) },
  };
}

async function comparer(q: Querier, p: Aujourdhui, studyId: string, tete: string, cible: StudioDocument, choix: readonly string[], tous: boolean): Promise<{ source: StudioSourceExterne | null; sources: StudioSourceExterne[]; maj: StudioMiseAJour } & ReturnType<typeof suivie>> {
  const sources = sourcesDe(cible, p.planche.id), origine = sources.length ? await copieDOrigine(q, studyId, tete, sources) : null, source = origine?.source ?? null;
  if (sources.length && !origine) throw new StudioRequestError(409, { error: "copie_introuvable" });
  const copie = origine?.copie ?? await copieInterrompue(q, studyId, tete, p.planche.id);
  if (!copie.length) throw new StudioRequestError(409, { error: "planche_absente" });
  try { const s = suivie(p, copie, tous && !source); return { ...s, source, sources, maj: studioMettreAJourDepuisPlanche(composer(copie), composer(s.commandes), cible, choix, p.noms) }; }
  catch { throw new StudioRequestError(422, { error: "mise_a_jour_invalide" }); }
}

/**
 * Ces routes répondent hors de celles du projet, donc hors de leur garde : aperçu et application demandent le même droit
 * d'export, avant de comparer ou d'écrire.
 */
async function exigerExport(projet: string, compte: string): Promise<void> {
  const acces = await loadProjectAccess(projet, compte);
  if (!acces) return notFound();
  if (!accessAllows(acces, "export")) throw new StudioRequestError(403, { error: EXPORT_DE_LA_SOURCE.erreur, message: "Une mise à jour depuis la Planche compare le contenu du projet : elle demande le droit d’export." });
}

/** Aperçu : ce qui suivra la Planche, ce qui reste comme dans Studio, ce qui est à trancher. Rien n'est écrit. */
export async function apercuMajPlanche(plancheId: string, compte: string, corps: unknown) {
  const { prendre: choix, aVerifier: tous, ...scope } = lire(apercuSchema, corps), p = await plancheConvertie(plancheId, compte);
  const lu = await readStudioContext(db, scope, compte);
  await exigerExport(scope.projectId, compte);
  const { source, sources, nonCopies, manquants, maj: { document: _document, ...maj } } = await comparer(db, p, lu.study.id, lu.revision.id, lu.revision.document, choix, tous);
  return {
    planche: { id: p.planche.id, nom: p.planche.nom, version: p.planche.version, enregistreeLe: p.planche.modifie_le.toISOString() }, copieLe: source?.recuLe ?? null,
    baseRevisionId: lu.revision.id, canWrite: lu.canWrite, convertisseurChange: !!source && source.planche!.convertisseur !== CONVERTISSEUR_PLANCHE, sourceEnDouble: sources.length > 1, nonCopies,
    ...(!source && manquants.nombre ? { aVerifier: manquants } : {}), ...maj,
  };
}

/** Ce que l'écran attend : la nouvelle version se relit par la route du projet, le document n'est pas rendu ici. */
type MajAppliquee = Pick<StudioFusionEcrite, "replayed" | "fusion"> & { revision: { id: string } };

/** Application de l'aperçu accepté : une révision ; refus si la variante ou la Planche a changé depuis (409). */
export async function appliquerMajPlanche(plancheId: string, compte: string, corps: unknown): Promise<MajAppliquee> {
  const { prendre: choix, aVerifier: tous, requestId, baseRevisionId, empreinte, ...scope } = lire(appliquerSchema, corps);
  // Convertie avant la transaction : le verrou du projet n'attend pas la conversion ; l'empreinte garde l'accord.
  const p = await plancheConvertie(plancheId, compte);
  await exigerExport(scope.projectId, compte);
  const payloadHash = empreinteCorps({ operation: "planche", plancheId, ...scope, prendre: choix, aVerifier: tous, requestId, baseRevisionId, empreinte });
  const ecrite = await ecrireRevisionFusionStudio(scope, compte, requestId, payloadHash, async (t, tete) => {
    if (baseRevisionId !== tete.revisionId) throw new StudioRequestError(409, { error: "stale_revision", headRevisionId: tete.revisionId, baseRevisionId });
    const { source, sources, maj, commandes, objets } = await comparer(t, p, scope.studyId, tete.revisionId, tete.document, choix, tous);
    if (maj.empreinte !== empreinte) throw new StudioRequestError(409, { error: "apercu_perime" });
    const nouvelle: StudioSourceExterne = {
      ...(source ?? { id: randomUUID(), type: "source", format: "planche", auteur: null, uniteLue: "m", uniteRetenue: "m", facteur: 1, repereSource: null, transformation: "identite", restrictions: null }),
      nomFichier: p.planche.nom.trim() || source?.nomFichier || "Planche sans titre", versionFormat: CONVERTISSEUR_PLANCHE, empreinteSha256: p.empreinteSource, recuLe: new Date().toISOString(), objets,
      planche: { id: p.planche.id, version: p.planche.version, enregistreeLe: p.planche.modifie_le.toISOString(), convertisseur: CONVERTISSEUR_PLANCHE },
    };
    // Une Planche inscrite deux fois ne garde que la ligne redatée.
    const enTrop = new Set(sources.filter((s) => s.id !== source?.id).map((s) => s.id)), gardees = (maj.document.sources ?? []).filter((s) => !enTrop.has(s.id));
    return {
      document: validateStudioDocument({ ...maj.document, sources: source ? gardees.map((s) => (s.id === source.id ? nouvelle : s)) : [...gardees, nouvelle] }), source: "variant-merge",
      fusion: { type: "planche", plancheId: p.planche.id, version: p.planche.version, empreinteSource: p.empreinteSource, convertisseur: CONVERTISSEUR_PLANCHE, prendre: choix, desaccords: maj.desaccords.length, empreinte: maj.empreinte, copie: compresser(commandes) },
    };
  });
  return { replayed: ecrite.replayed, revision: { id: ecrite.revision.id }, fusion: ecrite.fusion };
}
