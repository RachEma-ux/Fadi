/**
 * Exception à BD-7.4 : après une expiration **simple** de la session, ce qui n'est pas encore envoyé au serveur est mis de
 * côté sur l'appareil, pour ce compte, au lieu d'être effacé. Tout le reste s'efface comme à la déconnexion.
 *
 * 1. Seulement ce que le serveur n'a pas encore. 2. Seulement si le serveur a dit que la session **de ce compte** a simplement expiré
 * (`expiree` dans son 401), et rien n'est collecté avant ; toute autre fin, ou le moindre doute, efface aussi ce qui était de côté. 3. Rangé sous
 * l'identifiant du compte ; rien n'en est lu ni signalé avant que ce compte se reconnecte ; un autre compte l'efface.
 * 4. Sept jours au plus. 5. Au retour, l'écran dit ce qui a été retrouvé (`retourMiseDeCote`) ; l'envoi passe par les
 * chemins habituels (droits du moment, conflit montré, jamais d'écrasement). Un texte rendu, qui n'a pas d'autre place sur
 * l'appareil, y attend encore d'être enregistré, dans la même limite ; recharger la page ne le perd pas. 6. Jamais un contenu de session partagée, ni
 * d'un projet dont on n'est pas le propriétaire (sa position peut être masquée) : un rôle inconnu vaut non-propriétaire.
 *
 * Règle écrite : `docs/workstreams/base-donnees/PLAN.md`, BD-7.4.
 */
import type { QueryClient } from "@tanstack/react-query";
import { ApiError, apiRequest, type ParcoursFieldValue } from "./api";
import { cadrageRepris, cadragesNonEnregistres, ecouterCadrageEnregistre, lireCopieCadrages, rendreCadrages, type CadrageDeCote } from "./cadrage-studio05";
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
export const estVide = (c: ContenuDeCote): boolean => c.dessins === 0 && c.lots.length === 0 && c.champs.length === 0 && c.cadrages.length === 0;

/** Le serveur a dit que la session a simplement expiré : empreinte du compte de cette session ; `null` pour toute autre cause. */
export function compteExpire(err: unknown): string | null {
  const e = err instanceof ApiError && err.status === 401 && err.code === "authentication_required" ? (err.body as { expiree?: unknown } | null)?.expiree : null;
  return typeof e === "string" && e !== "" ? e : null;
}
/** SHA-256 de l'identifiant, comme le serveur l'écrit ; `null` si le navigateur ne sait pas la calculer : l'appareil est alors effacé. */
export async function empreinteCompte(compte: string): Promise<string | null> {
  try {
    return [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(compte)))].map((o) => o.toString(16).padStart(2, "0")).join("");
  } catch { return null; }
}

/** Dessins de la Planche pas encore envoyés ; déclaré par `main.tsx`, la Planche restant indépendante. */
export interface CollecteurPlanches {
  /** `tous` : aussi les dessins d'une session partagée, qu'une expiration ne garde pas. */
  collecter(tous?: boolean): Promise<{ readonly lignes: Readonly<Record<string, string>>; readonly dessins: number }>;
  /** Réunit les lignes rendues à celles déjà présentes : un dessin rendu l'emporte sur la ligne du même identifiant. */
  reunir(presentes: Readonly<Record<string, string>>, rendues: Readonly<Record<string, string>>): Readonly<Record<string, string>>;
  /** Identifiant et nom affiché de chaque dessin de ces lignes. */
  lister(lignes: Readonly<Record<string, string>>): readonly { readonly id: string; readonly nom: string }[];
}
let planches: (() => Promise<CollecteurPlanches>) | null = null;
export function declarerCollecteurPlanches(charger: () => Promise<CollecteurPlanches>): void { planches = charger; }
const collecteurPlanches = async (): Promise<CollecteurPlanches | null> => (planches ? await planches().catch(() => null) : null);
export const reunirPlanches = async (): Promise<CollecteurPlanches["reunir"] | null> => (await collecteurPlanches())?.reunir ?? null;

interface CachePersiste { clientState?: { queries?: { queryKey?: unknown[]; state?: { data?: unknown } }[]; mutations?: { mutationKey?: unknown[]; state?: { variables?: unknown } }[] } }

/** Projets dont le compte est le propriétaire, d'après la dernière réponse du serveur ; tout autre rôle, ou aucun, est exclu. */
function projetsPropres(donnees: readonly { cle: readonly unknown[]; data: unknown }[]): (projectId: string, sinon?: boolean) => boolean {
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
  // `sinon` : pour un projet que cet onglet n'a jamais lu ; un rôle connu l'emporte toujours.
  return (id, sinon = false) => (roles.has(id) ? roles.get(id) === "proprietaire" : sinon);
}

const texte = (v: ParcoursFieldValue | undefined): string => (v === null || v === undefined ? "" : String(v));
const cleChamp = (projectId: string, etape: number, champ: string): string => `etape:${projectId}:${etape}:${champ}`;

/** À n'appeler qu'une fois la cause connue. N'écrit rien sur l'appareil. Ce que cet onglet tient en mémoire et ce que le disque garde, du seul compte `compte`, pas encore envoyé ; `tous` : pour prévenir seulement, sans écarter ce qui ne peut pas être mis de côté. */
export async function collecter(queryClient: QueryClient, compte: string, tous = false): Promise<ContenuDeCote> {
  const champs = new Map<string, ChampDeCote>();
  // Lu avant toute attente : l'écran peut se fermer pendant la lecture du disque.
  const cadragesEnMemoire = cadragesNonEnregistres(compte);
  const donnees = queryClient.getQueryCache().getAll().map((q) => ({ cle: q.queryKey, data: q.state.data as unknown }));
  const envois: unknown[] = queryClient.getMutationCache().getAll()
    .filter((m) => m.options.mutationKey?.[0] === MUTATION_KEYS.stepPatch[0] && m.state.status !== "success").map((m) => m.state.variables);
  // Page rechargée : la file des saisies n'est encore que sur le disque.
  const memoire = saisiesNonEnvoyees();
  const cache = JSON.parse((await localStore.getValue(QUERY_CACHE_VERSION)) ?? "{}") as CachePersiste;
  const enMemoire = new Set(donnees.map((d) => JSON.stringify(d.cle)));
  for (const q of cache.clientState?.queries ?? []) if (q.queryKey && !enMemoire.has(JSON.stringify(q.queryKey))) donnees.push({ cle: q.queryKey, data: q.state?.data });
  if (envois.length === 0) envois.push(...(cache.clientState?.mutations ?? []).filter((m) => m.mutationKey?.[0] === MUTATION_KEYS.stepPatch[0]).map((m) => m.state?.variables));
  const propre = tous ? () => true : projetsPropres(donnees);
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
  // Page rechargée, Studio 05 pas encore rouvert : son cadrage n'est que sur le disque. Ce que l'onglet tient est plus récent.
  const copies = (await lireCopieCadrages(compte))?.cadrages ?? [];
  const cadrages = [...cadragesEnMemoire, ...copies.filter((x) => !cadragesEnMemoire.some((c) => c.etude === x.etude))];
  const lots = (await localStore.lotsNonEnvoyes(compte)).filter((l) => propre(l.projectId, l.proprietaire === true));
  const p = planches ? await (await planches()).collecter(tous) : { lignes: {}, dessins: 0 };
  return { planches: p.lignes, dessins: p.dessins, lots, champs: [...champs.values()], cadrages };
}

/** Collecte bornée : un échec ou un délai dépassé rend `null`, et l'appareil est effacé comme avant. */
export async function collecterOuRien(queryClient: QueryClient, compte: string, tous = false): Promise<ContenuDeCote | null> {
  let minuterie: ReturnType<typeof setTimeout> | undefined;
  const delai = new Promise<null>((r) => { minuterie = setTimeout(() => r(null), DELAI_COLLECTE_MS); });
  try { return await Promise.race([collecter(queryClient, compte, tous), delai]); }
  catch { return null; }
  finally { clearTimeout(minuterie); }
}

/** Une ligne de l'avis : un contenu à rouvrir. */
export interface LigneRetour {
  readonly cle: string;
  readonly genre: "dessin" | "atelier" | "parcours" | "cadrage";
  /** Dessin, projet ou étude ; `null` : étude jamais enregistrée. */
  readonly id: string | null;
  /** Nom saisi par la personne (dessin, étude) ; celui d'un projet vient du serveur, s'il est encore accessible. */
  readonly nom: string;
  readonly nombre: number;
  readonly etape?: number;
}
interface Rangee {
  readonly format: string; readonly compte: string; readonly empreinte: string; readonly misA: string; readonly contenu: ContenuDeCote;
  /** Déjà rendue à son compte : lignes de l'avis pas encore ouvertes ni fermées. */
  readonly lignes?: readonly LigneRetour[];
  /** Lignes dont le serveur n'a pas encore confirmé l'accès, avis fermé ou non : relues à chaque démarrage jusqu'à sa réponse. */
  readonly aVerifier?: readonly LigneRetour[];
}
const enLigne = (r: Rangee): KeyValueEntry => ({ key: PREFIXE_MISE_DE_COTE + r.compte, value: JSON.stringify(r), updatedAt: r.misA });
function lire(ligne: KeyValueEntry, maintenant: number): Rangee | null {
  try {
    const r = JSON.parse(ligne.value) as Rangee;
    const age = maintenant - Date.parse(r.misA);
    // Une date future (horloge reculée) ne prolonge rien.
    if (r.format !== FORMAT || ligne.key !== PREFIXE_MISE_DE_COTE + r.compte || !(age >= 0 && age < DUREE_MISE_DE_COTE_MS)) return null;
    return r;
  } catch { return null; }
}

/** Lignes de côté encore dans leur délai (démarrage de l'application) ; `empreinte` : du seul compte dont la session a expiré (écran de connexion). */
export const encoreValables = (lignes: readonly KeyValueEntry[], maintenant = Date.now(), empreinte?: string): KeyValueEntry[] => lignes.filter((l) => {
  const r = lire(l, maintenant);
  return r !== null && (empreinte === undefined || r.empreinte === empreinte);
});

/**
 * Ce que l'appareil garde après l'oubli : la seule rangée de `compte`. Deux onglets expirent ensemble : le second réunit
 * ce qu'il tient à ce que le premier a rangé ; le délai court depuis la première mise de côté.
 */
export function ranger(lignes: readonly KeyValueEntry[], { compte, empreinte }: { compte: string; empreinte: string }, contenu: ContenuDeCote | null, reunir: CollecteurPlanches["reunir"] | null, maintenant = Date.now()): KeyValueEntry[] {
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
  const rangee: Rangee = { format: FORMAT, compte, empreinte, misA, contenu: total };
  return [enLigne(rangee)];
}
/** Lignes de la Planche qui ne sont pas un dessin (index et suivi : `registre-planches.ts`, `brouillon.ts`). */
const HORS_DESSINS = new Set(["sandbox-planches-index", "sandbox-planche-brouillon:serveur"]);

/** Champ du Parcours : son projet et son étape, d'après sa clé. */
const CLE_CHAMP = /^etape:([^:]+):(\d+):./;
function lignesDe(c: ContenuDeCote, dessins: readonly { id: string; nom: string }[]): LigneRetour[] {
  const compter = <T>(l: readonly T[], cle: (x: T) => string) => [...l.reduce((m, x) => m.set(cle(x), (m.get(cle(x)) ?? 0) + 1), new Map<string, number>())];
  return [
    ...dessins.map(({ id, nom }) => ({ cle: `dessin:${id}`, genre: "dessin" as const, id, nom, nombre: 1 })),
    ...compter(c.lots, (l) => l.projectId).map(([id, nombre]) => ({ cle: `atelier:${id}`, genre: "atelier" as const, id, nom: "", nombre })),
    ...compter(c.champs, (x) => CLE_CHAMP.exec(x.cle)?.slice(1, 3).join(":") ?? "").filter(([k]) => k !== "").map(([k, nombre]) => {
      const [id, etape] = k.split(":") as [string, string];
      return { cle: `parcours:${k}`, genre: "parcours" as const, id, nom: "", nombre, etape: Number(etape) };
    }),
    ...c.cadrages.map((x) => ({ cle: `cadrage:${x.etude ?? ""}`, genre: "cadrage" as const, id: x.etude, nom: x.formulaire.nom, nombre: 1 })),
  ];
}

/** Accès confirmé par le serveur (et nom du projet), refusé, ou inconnu (serveur injoignable). */
export type Acces = { readonly etat: "ouvert"; readonly nom: string } | { readonly etat: "refuse" } | { readonly etat: "inconnu" };

/** Lecture qui dit si le compte a encore accès au contenu ; `null` : ce contenu n'est qu'à lui, sur cet appareil. */
const lecture = (l: LigneRetour): string | null =>
  l.genre === "dessin" || l.id === null ? null : l.genre === "cadrage" ? `/studio05/api/studies/${encodeURIComponent(l.id)}` : `/projects/${encodeURIComponent(l.id)}`;

async function lireAcces(l: LigneRetour): Promise<Acces> {
  const chemin = lecture(l);
  if (chemin === null) return { etat: "ouvert", nom: l.nom };
  try {
    const r = await apiRequest<{ name?: string; role?: string }>(chemin, { cache: "no-store" });
    if (l.genre === "cadrage") return { etat: "ouvert", nom: l.nom };
    // Un projet dont le compte n'est plus propriétaire peut avoir sa position masquée : même règle qu'à la mise de côté.
    return r.role === "proprietaire" ? { etat: "ouvert", nom: r.name ?? "" } : { etat: "refuse" };
  } catch (e) {
    return e instanceof ApiError && [403, 404, 410].includes(e.status) ? { etat: "refuse" } : { etat: "inconnu" };
  }
}

export interface Retour { /** Accès de chaque ligne, par clé ; absent : le serveur n'a pas encore répondu. */ readonly acces: Readonly<Record<string, Acces>>; readonly lignes: readonly LigneRetour[]; /** Date ISO après laquelle plus rien n'attend. */ readonly jusqua: string }
let retour: Retour | null = null;
/** Compte dont la rangée est tenue à jour ; `null` : aucune, ou appareil oublié. */
let tenue: string | null = null;
/** Lignes rendues à ce compte et pas encore confirmées par le serveur. */
let sansReponse: readonly LigneRetour[] = [];
let suivis: (() => void)[] = [];
const ecouteurs = new Set<() => void>();
const poser = (r: Retour | null): void => { retour = r && r.lignes.length ? r : null; for (const f of [...ecouteurs]) f(); };

/** Change la rangée du compte connecté ; vide, elle quitte l'appareil. */
async function modifier(f: (r: Rangee) => Rangee): Promise<void> {
  const compte = tenue;
  if (compte === null) return;
  await localStore.miseDeCoteRemplacer((lignes) => lignes.flatMap((l) => {
    const r = lire(l, Date.now());
    if (r?.compte !== compte) return r ? [l] : [];
    const n = f(r);
    return estVide(n.contenu) && !n.lignes?.length && !n.aVerifier?.length ? [] : [enLigne(n)];
  }));
}
const sansContenu = (r: Rangee, champ: (cle: string) => boolean, cadrage: (etude: string | null) => boolean): Rangee =>
  ({ ...r, contenu: { ...r.contenu, champs: r.contenu.champs.filter((c) => !champ(c.cle)), cadrages: r.contenu.cadrages.filter((c) => !cadrage(c.etude)) } });
ecouterCadrageEnregistre((etude) => { void modifier((r) => sansContenu(r, () => false, (e) => e === etude)); });

/** Ce que le retour du compte a rendu, à dire à l'écran jusqu'à ce que la personne l'ouvre ou ferme l'avis. */
export const retourMiseDeCote = {
  get: (): Retour | null => retour,
  subscribe: (f: () => void): (() => void) => { ecouteurs.add(f); return () => { ecouteurs.delete(f); }; },
  /** Appareil oublié : plus rien n'est tenu ni dit. */
  oublier: (): void => { tenue = null; sansReponse = []; for (const f of suivis) f(); suivis = []; poser(null); },
  /** Lignes ouvertes, ou avis fermé (`null` : toutes) : elles ne sont plus dites ; leur contenu attend toujours. */
  dite: async (cle: string | null): Promise<void> => {
    const reste = <L extends { cle: string }>(l: readonly L[]) => (cle === null ? [] : l.filter((x) => x.cle !== cle));
    if (retour) poser({ ...retour, lignes: reste(retour.lignes) });
    await modifier((r) => ({ ...r, lignes: reste(r.lignes ?? []) }));
  },
  /** Le serveur ne donne plus accès à ce contenu : il est effacé de l'appareil, sans avoir été montré. */
  effacer: async (l: LigneRetour): Promise<void> => {
    const champ = (cle: string) => l.genre === "parcours" && CLE_CHAMP.exec(cle)?.[1] === l.id;
    if (l.genre === "cadrage") cadrageRepris(l.id);
    if (l.genre === "atelier" && l.id) for (const lot of await localStore.lots(l.id)) await localStore.removeLot(l.id, lot.requestId);
    for (const s of saisiesNonEnvoyees()) if (champ(s.cle)) saisiePour(s.cle, s.base).abandonnerTexte();
    await modifier((r) => ({ ...sansContenu(r, champ, (e) => l.genre === "cadrage" && e === l.id), lignes: (r.lignes ?? []).filter((x) => x.cle !== l.cle), aVerifier: (r.aVerifier ?? []).filter((x) => x.cle !== l.cle) }));
  },
};

/**
 * Demande au serveur si ce qui a été rendu est encore accessible, une fois le compte affiché. Indépendant de l'écran :
 * fermer l'avis, ou recharger la page, n'évite pas l'effacement d'un contenu dont l'accès a été retiré.
 */
export async function verifierRetours(): Promise<void> {
  const compte = tenue;
  if (compte === null) return;
  const attendues = new Map([...(retour?.lignes ?? []), ...sansReponse].map((l) => [l.cle, l]));
  await Promise.all([...attendues.values()].map(async (l) => {
    const acces = await lireAcces(l);
    if (tenue !== compte) return;
    if (acces.etat !== "inconnu") sansReponse = sansReponse.filter((x) => x.cle !== l.cle);
    if (retour?.lignes.some((x) => x.cle === l.cle)) poser({ ...retour, acces: { ...retour.acces, [l.cle]: acces } });
    if (acces.etat === "refuse") await retourMiseDeCote.effacer(l).catch(() => undefined);
    else if (acces.etat === "ouvert") await modifier((r) => ({ ...r, aVerifier: (r.aVerifier ?? []).filter((x) => x.cle !== l.cle) }));
  }));
}

/**
 * `compte` vient de se connecter, ou revient sur la page : ce qui était de côté pour lui reprend sa place, comme s'il
 * n'avait pas quitté l'écran ; tout ce qui était de côté pour un autre compte, ou trop ancien, est effacé sans rien montrer.
 * Les textes (Parcours, Studio 05) attendent encore sur l'appareil que le serveur les ait.
 */
export async function rendreMiseDeCote(compte: string, maintenant = Date.now()): Promise<void> {
  // Le module de la Planche n'est demandé que si des dessins attendent ce compte : il ne pèse sur aucune autre ouverture.
  const cle = PREFIXE_MISE_DE_COTE + compte;
  const value = await localStore.getValue(cle);
  const attendent = value ? lire({ key: cle, value, updatedAt: "" }, maintenant)?.contenu.dessins : 0;
  const c = attendent ? await collecteurPlanches() : null;
  retourMiseDeCote.oublier();
  const rendue = await localStore.miseDeCotePrendre((rangees) => {
    const r = rangees.map((l) => lire(l, maintenant)).find((x) => x?.compte === compte);
    if (!r) return null;
    const lignes = r.lignes ?? lignesDe(r.contenu, c?.lister(r.contenu.planches) ?? []);
    const suite: Rangee = { ...r, lignes, aVerifier: r.aVerifier ?? lignes.filter((l) => lecture(l) !== null), contenu: { ...VIDE, champs: r.contenu.champs, cadrages: r.contenu.cadrages } };
    return { contenu: suite, reste: enLigne(suite), planches: r.contenu.planches, lots: r.contenu.lots, reunir: c?.reunir ?? null };
  });
  if (!rendue) return;
  tenue = compte;
  sansReponse = rendue.aVerifier ?? [];
  for (const { cle, base, saisie } of rendue.contenu.champs) {
    const s = saisiePour(cle, base);
    if (s.propre()) s.taper(saisie);
    const retirer = s.abonner(() => {
      if (!s.propre()) return;
      retirer();
      void modifier((r) => sansContenu(r, (k) => k === cle, () => false));
    });
    suivis.push(retirer);
  }
  rendreCadrages(rendue.contenu.cadrages);
  poser({ acces: {}, lignes: rendue.lignes ?? [], jusqua: new Date(Date.parse(rendue.misA) + DUREE_MISE_DE_COTE_MS).toISOString() });
}
