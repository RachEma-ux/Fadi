/**
 * Cas 4, lot C1, étape 6 « Dessiner à plusieurs » (D1-F19-034, option 11a) : intégrer l'opération d'un participant
 * quand d'autres opérations ont été enregistrées avant elle par le serveur. Logique pure, sans réseau.
 *
 * Une opération est un `DeltaPlanche` calculé sur le modèle que son auteur avait sous les yeux (`base`). Le serveur les
 * enregistre dans l'ordre d'arrivée ; une opération qui arrive après d'autres est **reportée** sur le modèle courant :
 * - les identifiants qu'elle a créés (numéros pris à partir de `base.prochainId`) sont renumérotés après ceux des
 *   opérations déjà enregistrées, dans les clés comme dans les références ;
 * - si elle touche une entrée qu'une de ces opérations a déjà changée (même table, même clé, ou une même section
 *   d'un seul tenant), elle est **refusée**, avec les entrées en cause : rien n'est fusionné en silence ;
 * - les réglages du dessin (`reglages`) se comparent réglage par réglage : l'opération n'apporte que ceux qu'elle a
 *   changés, posés sur les réglages courants. Le bloc voyage et s'enregistre toujours entier (les sessions déjà
 *   ouvertes et les opérations déjà enregistrées se relisent sans conversion) ;
 * - si le modèle obtenu n'est plus lisible (référence vers une entrée effacée entre-temps), elle est refusée aussi.
 *
 * Annuler sa propre opération passe par le même report : l'opération inverse (calculée par `differencePlanche`) est
 * reportée sur ce qui a été enregistré depuis, et refusée si quelqu'un a changé entre-temps ce qu'elle remet.
 */
import { REGLAGES_DEFAUT, type ReglagesPlanche } from "./annotations.js";
import { appliquerDeltaPlanche, lireModelePlanche, serialisationStable, type DeltaPlanche } from "./delta.js";
import type { Modele } from "./geometrie-libre.js";

export type RefusReport = "conflit" | "illisible";

export type ResultatReport =
  | { readonly ok: true; readonly delta: DeltaPlanche; readonly modele: Modele }
  | { readonly ok: false; readonly motif: RefusReport; readonly entrees: readonly string[] };

const ID = /^([a-z]+)(\d+)$/;
/** Sections d'un seul tenant : deux changements de la même se contredisent, effacement compris. */
const REGLAGES_UNIQUES = ["repere", "reglages", "enveloppe", "planDeVol", "parcoursVisite", "presentation", "exigencesBim", "schemasParametriques", "zonesThermiques", "classementMetre"] as const;
/** Réglages qui rassemblent des entrées indépendantes : comparés entrée par entrée. */
const REGLAGES_PAR_ENTREE: ReadonlySet<string> = new Set<keyof ReglagesPlanche>(["stylesCote", "parametres", "balisesReservees", "ficheProjet", "donneesExtensions"]);

/** Un réglage changé ; `entree` : l'entrée d'un réglage de `REGLAGES_PAR_ENTREE` ; `valeur` absente = retiré. */
interface ReglageChange { readonly cle: string; readonly entree?: string; readonly valeur?: unknown }
type Bloc = Readonly<Record<string, unknown>>;

const reglagesDe = (m: Modele): Bloc => (m.annotations?.reglages ?? REGLAGES_DEFAUT) as unknown as Bloc;
const lire = (b: Bloc, cle: string): unknown => (Object.hasOwn(b, cle) ? b[cle] : undefined);
const changees = (a: Bloc, b: Bloc) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => serialisationStable(lire(a, k)) !== serialisationStable(lire(b, k)));
const change = (cle: string, valeur: unknown, entree?: string): ReglageChange => ({ cle, ...(entree === undefined ? {} : { entree }), ...(valeur === undefined ? {} : { valeur }) });

/** Réglages que l'opération `d`, faite sur `avant`, change vraiment ; `null` = elle ne porte pas de réglages. */
function reglagesChanges(avant: Modele, d: DeltaPlanche): readonly ReglageChange[] | null {
  const recus = d.annotations?.reglages;
  if (recus === undefined) return null;
  const a = reglagesDe(avant), b = (recus ?? REGLAGES_DEFAUT) as unknown as Bloc;
  return changees(a, b).flatMap((cle) => {
    if (!REGLAGES_PAR_ENTREE.has(cle)) return [change(cle, lire(b, cle))];
    const [x, y] = [(lire(a, cle) ?? {}) as Bloc, (lire(b, cle) ?? {}) as Bloc];
    return changees(x, y).map((entree) => change(cle, lire(y, entree), entree));
  });
}

/** Les réglages de `m` avec ces seuls changements ; un groupe d'entrées devenu vide disparaît. */
function avecReglages(m: Modele, changements: readonly ReglageChange[]): ReglagesPlanche {
  const r: Record<string, unknown> = { ...reglagesDe(m) };
  const poser = (o: Record<string, unknown>, k: string, v: unknown) => { if (v === undefined) delete o[k]; else o[k] = v; };
  for (const c of changements) {
    if (c.entree === undefined) { poser(r, c.cle, c.valeur); continue; }
    const groupe: Record<string, unknown> = { ...(r[c.cle] as Bloc | undefined) };
    poser(groupe, c.entree, c.valeur);
    poser(r, c.cle, Object.keys(groupe).length ? groupe : undefined);
  }
  return r as unknown as ReglagesPlanche;
}

/** `entreesTouchees`, réglage par réglage : `changements` est ce que l'opération change dans les réglages. */
function entreesPrecises(d: DeltaPlanche, changements: readonly ReglageChange[] | null): Set<string> {
  const s = entreesTouchees(d);
  if (changements) {
    s.delete("annotations.reglages");
    for (const c of changements) s.add(`annotations.reglages:${c.cle}${c.entree === undefined ? "" : `.${c.entree}`}`);
  }
  return s;
}

/** Entrées touchées par un delta : « table:clé » (racine, définitions, annotations) et les sections d'un seul tenant. */
export function entreesTouchees(d: DeltaPlanche): Set<string> {
  const s = new Set<string>();
  for (const [table, t] of Object.entries(d.racine ?? {})) for (const k of Object.keys(t ?? {})) s.add(`racine.${table}:${k}`);
  for (const k of Object.keys(d.definitions ?? {})) s.add(`definitions:${k}`);
  for (const [table, t] of Object.entries(d.annotations ?? {})) {
    if ((REGLAGES_UNIQUES as readonly string[]).includes(table)) s.add(`annotations.${table}`);
    else for (const k of Object.keys((t as object | null) ?? {})) s.add(`annotations.${table}:${k}`);
  }
  return s;
}

/** Renumérote, partout dans une valeur (clés et chaînes), les identifiants de numéro dans [de, a[ décalés de `decalage`. */
function renumeroter(v: unknown, de: number, a: number, decalage: number): unknown {
  const id = (x: string): string => {
    const m = ID.exec(x);
    if (!m) return x;
    const n = Number(m[2]);
    return n >= de && n < a ? `${m[1]}${n + decalage}` : x;
  };
  if (typeof v === "string") return id(v);
  if (Array.isArray(v)) return v.map((x) => renumeroter(x, de, a, decalage));
  if (v && typeof v === "object") {
    const r: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) r[id(k)] = renumeroter(x, de, a, decalage);
    return r;
  }
  return v;
}

/**
 * Reporte l'opération `propre`, calculée sur `base`, après les opérations `enregistrees` (dans leur ordre), et rend
 * l'opération reportée avec le modèle obtenu ; sinon le motif du refus et les entrées en cause.
 */
export function reporterOperation(base: Modele, enregistrees: readonly DeltaPlanche[], propre: DeltaPlanche): ResultatReport {
  let courant = base;
  const touchees = new Set<string>();
  for (const d of enregistrees) {
    for (const e of entreesPrecises(d, reglagesChanges(courant, d))) touchees.add(e);
    courant = appliquerDeltaPlanche(courant, d);
  }
  let delta = propre;
  let changements = reglagesChanges(base, propre);
  const decalage = courant.prochainId - base.prochainId;
  const finPropre = propre.prochainId ?? base.prochainId;
  if (decalage > 0 && finPropre > base.prochainId) {
    delta = renumeroter(propre, base.prochainId, finPropre, decalage) as DeltaPlanche;
    delta = { ...delta, prochainId: finPropre + decalage };
    changements = renumeroter(changements, base.prochainId, finPropre, decalage) as typeof changements;
  }
  const conflits = [...entreesPrecises(delta, changements)].filter((e) => touchees.has(e)).sort();
  if (conflits.length) return { ok: false, motif: "conflit", entrees: conflits };
  // D'autres ont changé des réglages : ceux de l'opération se posent sur les leurs.
  if (changements && (delta !== propre || serialisationStable(reglagesDe(base)) !== serialisationStable(reglagesDe(courant)))) {
    const reglages = avecReglages(courant, changements);
    // Le style de cote choisi par l'un vient d'être retiré par l'autre : contradiction, pas deux réglages indépendants.
    const orphelin = (r: ReglagesPlanche) => r.styleCote !== undefined && !r.stylesCote?.[r.styleCote];
    if (orphelin(reglages) && !orphelin(reglagesDe(courant) as unknown as ReglagesPlanche)) return { ok: false, motif: "conflit", entrees: ["annotations.reglages:styleCote"] };
    delta = { ...delta, annotations: { ...delta.annotations, reglages } };
  }
  if (delta.prochainId !== undefined && delta.prochainId < courant.prochainId) delta = { ...delta, prochainId: courant.prochainId };
  const modele = appliquerDeltaPlanche(courant, delta);
  if (!lireModelePlanche(JSON.parse(JSON.stringify(modele)))) return { ok: false, motif: "illisible", entrees: [] };
  return { ok: true, delta, modele };
}

/**
 * Renumérote un modèle local comme le serveur a renuméroté une de ses opérations (codex, PR #578) : les identifiants
 * de numéro au moins `de` sont décalés de `decalage`, et `prochainId` aussi. Sert aux opérations encore en file, faites
 * sur le modèle local après une création que le serveur a renumérotée.
 */
export function renumeroterModele(m: Modele, de: number, decalage: number): Modele {
  if (decalage === 0) return m;
  const r = renumeroter(m, de, Number.POSITIVE_INFINITY, decalage) as Modele;
  return { ...r, prochainId: m.prochainId >= de ? m.prochainId + decalage : m.prochainId };
}

/**
 * Opérations annulées d'une session : une annulation (`annule` = numéro visé) n'agit que si elle n'est pas elle-même
 * annulée ; annuler une annulation rétablit. Lues du plus récent au plus ancien.
 */
export function operationsAnnulees(ops: readonly { readonly seq: number; readonly annule: number | null }[]): Set<number> {
  const r = new Set<number>();
  const triees = [...ops].sort((a, b) => b.seq - a.seq);
  for (const o of triees) if (o.annule !== null && !r.has(o.seq)) r.add(o.annule);
  return r;
}
