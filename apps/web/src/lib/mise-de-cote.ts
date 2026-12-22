/**
 * Exception à BD-7.4 : après une expiration **simple** de la session, ce qui n'est pas encore envoyé au serveur est mis de
 * côté sur l'appareil, pour ce compte, au lieu d'être effacé. Tout le reste s'efface comme à la déconnexion.
 *
 * 1. Seulement ce que le serveur n'a pas encore. 2. Seulement si le serveur a dit que la session a simplement expiré
 * (`expiree` dans son 401) ; toute autre fin, ou le moindre doute, efface aussi ce qui était de côté. 3. Rangé sous
 * l'identifiant du compte ; rien n'en est lu ni signalé avant que ce compte se reconnecte ; un autre compte l'efface.
 * 4. Sept jours au plus. 5. Au retour, l'écran dit ce qui a été retrouvé (`retourMiseDeCote`) ; l'envoi passe par les
 * chemins habituels (droits du moment, conflit montré, jamais d'écrasement). 6. Jamais un contenu de session partagée, ni
 * d'un projet dont on n'est pas le propriétaire (sa position peut être masquée) : un rôle inconnu vaut non-propriétaire.
 *
 * Règle écrite : `docs/workstreams/base-donnees/PLAN.md`, BD-7.4.
 */
import type { QueryClient } from "@tanstack/react-query";
import { ApiError, type ParcoursFieldValue } from "./api";
import { cadragesNonEnregistres, rendreCadrages, type CadrageDeCote } from "./cadrage-studio05";
import { localStore, PREFIXE_MISE_DE_COTE, type KeyValueEntry, type LotEntry } from "./local-store";
import { MUTATION_KEYS, type StepPatchVars } from "./mutations";
import { QUERY_CACHE_VERSION } from "./query-persister";
import { saisiePour, saisiesNonEnvoyees } from "./saisie-gardee";

export const DUREE_MISE_DE_COTE_MS = 7 * 24 * 60 * 60 * 1000;
const FORMAT = "fadi-mise-de-cote/1";
/** Au-delà, la collecte est abandonnée et l'appareil est effacé : un écran expiré ne reste pas affiché. */
const DELAI_COLLECTE_MS = 5_000;

/** Un champ du Parcours : texte saisi, et valeur du serveur sur laquelle il se fonde. */
export interface ChampDeCote { readonly projectId: string; readonly cle: string; readonly saisie: string; readonly base: string }
export interface ContenuDeCote {
  /** Lignes de la table `keyValue` de la Planche (index, dessins, suivi du serveur), telles quelles. */
  readonly planches: Readonly<Record<string, string>>;
  readonly dessins: number;
  readonly lots: readonly LotEntry[];
  readonly champs: readonly ChampDeCote[];
  /** Études de Studio 05 (privées à leur compte) : les textes de « Cadrer » seulement, jamais leur site ni leur contexte. */
  readonly cadrages: readonly CadrageDeCote[];
}
const VIDE: ContenuDeCote = { planches: {}, dessins: 0, lots: [], champs: [], cadrages: [] };
const estVide = (c: ContenuDeCote): boolean => c.dessins === 0 && c.lots.length === 0 && c.champs.length === 0 && c.cadrages.length === 0;

/** Le serveur a-t-il dit que la session a simplement expiré ? */
export const estExpirationSimple = (err: unknown): boolean =>
  err instanceof ApiError && err.status === 401 && err.code === "authentication_required" && (err.body as { expiree?: unknown } | null)?.expiree === true;

/** Dessins de la Planche pas encore envoyés ; déclaré par `main.tsx`, la Planche restant indépendante. */
export interface CollecteurPlanches {
  collecter(): Promise<{ readonly lignes: Readonly<Record<string, string>>; readonly dessins: number }>;
  /** Réunit les lignes rendues à celles déjà présentes : un dessin rendu l'emporte sur la ligne du même identifiant. */
  reunir(presentes: Readonly<Record<string, string>>, rendues: Readonly<Record<string, string>>): Readonly<Record<string, string>>;
}
let planches: (() => Promise<CollecteurPlanches>) | null = null;
export function declarerCollecteurPlanches(charger: () => Promise<CollecteurPlanches>): void { planches = charger; }
export const reunirPlanches = async (): Promise<CollecteurPlanches["reunir"] | null> => (planches ? (await planches().catch(() => null))?.reunir ?? null : null);

interface CachePersiste { clientState?: { queries?: { queryKey?: unknown[]; state?: { data?: unknown } }[]; mutations?: { mutationKey?: unknown[]; state?: { variables?: unknown } }[] } }

/** Projets dont le compte est le propriétaire, d'après la dernière réponse du serveur ; tout autre rôle, ou aucun, est exclu. */
function projetsPropres(donnees: readonly { cle: readonly unknown[]; data: unknown }[]): (projectId: string) => boolean {
  const roles = new Map<string, unknown>();
  const noter = (p: unknown) => {
    const x = p as { id?: unknown; role?: unknown } | null | undefined;
    if (typeof x?.id !== "string") return;
    // Deux lectures en désaccord : la moins permissive l'emporte.
    roles.set(x.id, roles.has(x.id) && roles.get(x.id) !== x.role ? null : x.role);
  };
  for (const { cle, data } of donnees) {
    if (cle[0] === "projects" && cle.length === 1 && Array.isArray(data)) data.forEach(noter);
    if (cle[0] === "project" && cle.length === 2) noter(data);
  }
  return (id) => roles.get(id) === "proprietaire";
}

const texte = (v: ParcoursFieldValue | undefined): string => (v === null || v === undefined ? "" : String(v));
const cleChamp = (projectId: string, etape: number, champ: string): string => `etape:${projectId}:${etape}:${champ}`;

/** Ce que cet onglet tient en mémoire et ce que le disque garde, du seul compte `compte`, pas encore envoyé. */
export async function collecter(queryClient: QueryClient, compte: string): Promise<ContenuDeCote> {
  const champs = new Map<string, ChampDeCote>();
  // Lu avant toute attente : l'écran peut se fermer pendant la lecture du disque.
  const cadrages = cadragesNonEnregistres();
  const donnees = queryClient.getQueryCache().getAll().map((q) => ({ cle: q.queryKey, data: q.state.data as unknown }));
  const envois: unknown[] = queryClient.getMutationCache().getAll()
    .filter((m) => m.options.mutationKey?.[0] === MUTATION_KEYS.stepPatch[0] && m.state.status !== "success").map((m) => m.state.variables);
  // Page rechargée : la file des saisies n'est encore que sur le disque.
  const memoire = saisiesNonEnvoyees();
  const cache = JSON.parse((await localStore.getValue(QUERY_CACHE_VERSION)) ?? "{}") as CachePersiste;
  const enMemoire = new Set(donnees.map((d) => JSON.stringify(d.cle)));
  for (const q of cache.clientState?.queries ?? []) if (q.queryKey && !enMemoire.has(JSON.stringify(q.queryKey))) donnees.push({ cle: q.queryKey, data: q.state?.data });
  if (envois.length === 0) envois.push(...(cache.clientState?.mutations ?? []).filter((m) => m.mutationKey?.[0] === MUTATION_KEYS.stepPatch[0]).map((m) => m.state?.variables));
  const propre = projetsPropres(donnees);
  for (const v of envois as StepPatchVars[]) {
    if (!v || !propre(v.projectId)) continue;
    for (const [champ, valeur] of Object.entries(v.body.fields ?? {})) {
      const cle = cleChamp(v.projectId, v.stepNumber, champ);
      // Deux envois du même champ : le dernier texte, sur la valeur lue par le premier.
      champs.set(cle, { projectId: v.projectId, cle, saisie: texte(valeur), base: champs.get(cle)?.base ?? texte(v.body.baseline?.[champ]) });
    }
  }
  // La saisie à l'écran est plus récente que l'envoi en file.
  for (const s of memoire) {
    const projectId = /^etape:([^:]+):\d+:./.exec(s.cle)?.[1];
    if (projectId && propre(projectId) && typeof s.saisie === "string" && typeof s.base === "string") champs.set(s.cle, { projectId, cle: s.cle, saisie: s.saisie, base: s.base });
  }
  const lots = (await localStore.lotsNonEnvoyes(compte)).filter((l) => propre(l.projectId));
  const p = planches ? await (await planches()).collecter() : { lignes: {}, dessins: 0 };
  return { planches: p.lignes, dessins: p.dessins, lots, champs: [...champs.values()], cadrages };
}

/** Collecte bornée : un échec ou un délai dépassé rend `null`, et l'appareil est effacé comme avant. */
export async function collecterOuRien(queryClient: QueryClient, compte: string): Promise<ContenuDeCote | null> {
  let minuterie: ReturnType<typeof setTimeout> | undefined;
  const delai = new Promise<null>((r) => { minuterie = setTimeout(() => r(null), DELAI_COLLECTE_MS); });
  try { return await Promise.race([collecter(queryClient, compte), delai]); }
  catch { return null; }
  finally { clearTimeout(minuterie); }
}

interface Rangee { readonly format: string; readonly compte: string; readonly misA: string; readonly contenu: ContenuDeCote }
function lire(ligne: KeyValueEntry, maintenant: number): Rangee | null {
  try {
    const r = JSON.parse(ligne.value) as Rangee;
    const age = maintenant - Date.parse(r.misA);
    // Une date future (horloge reculée) ne prolonge rien.
    if (r.format !== FORMAT || ligne.key !== PREFIXE_MISE_DE_COTE + r.compte || !(age >= 0 && age < DUREE_MISE_DE_COTE_MS)) return null;
    return r;
  } catch { return null; }
}

/** Lignes de côté encore dans leur délai (démarrage de l'application, écran de connexion). */
export const encoreValables = (lignes: readonly KeyValueEntry[], maintenant = Date.now()): KeyValueEntry[] => lignes.filter((l) => lire(l, maintenant) !== null);

/**
 * Ce que l'appareil garde après l'oubli : la seule rangée de `compte`. Deux onglets expirent ensemble : le second réunit
 * ce qu'il tient à ce que le premier a rangé ; le délai court depuis la première mise de côté.
 */
export function ranger(lignes: readonly KeyValueEntry[], compte: string, contenu: ContenuDeCote | null, reunir: CollecteurPlanches["reunir"] | null, maintenant = Date.now()): KeyValueEntry[] {
  if (contenu === null) return [];
  const avant = lignes.map((l) => lire(l, maintenant)).find((r) => r?.compte === compte) ?? null;
  const a = avant?.contenu ?? VIDE;
  const planchesReunies = a.dessins && contenu.dessins && reunir ? reunir(a.planches, contenu.planches) : contenu.dessins ? contenu.planches : a.planches;
  const total: ContenuDeCote = {
    planches: planchesReunies,
    dessins: Object.keys(planchesReunies).filter((k) => !HORS_DESSINS.has(k)).length,
    lots: [...new Map([...a.lots, ...contenu.lots].map((l) => [l.id, l])).values()],
    champs: [...new Map([...a.champs, ...contenu.champs].map((c) => [c.cle, c])).values()],
    cadrages: [...new Map([...a.cadrages, ...contenu.cadrages].map((c) => [c.etude, c])).values()],
  };
  if (estVide(total)) return [];
  const misA = avant?.misA ?? new Date(maintenant).toISOString();
  const rangee: Rangee = { format: FORMAT, compte, misA, contenu: total };
  return [{ key: PREFIXE_MISE_DE_COTE + compte, value: JSON.stringify(rangee), updatedAt: misA }];
}
/** Lignes de la Planche qui ne sont pas un dessin (index et suivi : `registre-planches.ts`, `brouillon.ts`). */
const HORS_DESSINS = new Set(["sandbox-planches-index", "sandbox-planche-brouillon:serveur"]);

export interface Retrouve { readonly dessins: number; readonly modifications: number; readonly champs: number; readonly cadrages: number }
let retrouve: Retrouve | null = null;
const ecouteurs = new Set<() => void>();
/** Ce que le retour du compte a rendu, à dire à l'écran jusqu'à ce que la personne ferme l'avis. */
export const retourMiseDeCote = {
  get: (): Retrouve | null => retrouve,
  subscribe: (f: () => void): (() => void) => { ecouteurs.add(f); return () => { ecouteurs.delete(f); }; },
  poser: (r: Retrouve | null): void => { retrouve = r; for (const f of [...ecouteurs]) f(); },
};

/**
 * `compte` vient de se connecter : ce qui était de côté pour lui reprend sa place, comme s'il n'avait pas quitté l'écran ;
 * tout ce qui était de côté pour un autre compte, ou trop ancien, est effacé sans rien montrer.
 */
export async function rendreMiseDeCote(compte: string, maintenant = Date.now()): Promise<void> {
  const reunir = await reunirPlanches();
  const contenu = await localStore.miseDeCotePrendre((lignes) => {
    const r = lignes.map((l) => lire(l, maintenant)).find((x) => x?.compte === compte);
    return r ? { contenu: r.contenu, planches: r.contenu.planches, lots: r.contenu.lots, reunir } : null;
  });
  if (!contenu) return;
  for (const c of contenu.champs) {
    const s = saisiePour(c.cle, c.base);
    if (s.propre()) s.taper(c.saisie);
  }
  rendreCadrages(contenu.cadrages);
  retourMiseDeCote.poser({ dessins: contenu.dessins, modifications: contenu.lots.length, champs: contenu.champs.length, cadrages: contenu.cadrages.length });
}
