/**
 * Cas 4, lot C1, étape 6 « Dessiner à plusieurs » (D1-F19-034, option 11a) : intégrer l'opération d'un participant
 * quand d'autres opérations ont été enregistrées avant elle par le serveur. Logique pure, sans réseau.
 *
 * Une opération est un `DeltaPlanche` calculé sur le modèle que son auteur avait sous les yeux (`base`). Le serveur les
 * enregistre dans l'ordre d'arrivée ; une opération qui arrive après d'autres est **reportée** sur le modèle courant :
 * - les identifiants qu'elle a créés (numéros pris à partir de `base.prochainId`) sont renumérotés après ceux des
 *   opérations déjà enregistrées, dans les clés comme dans les références ;
 * - si elle touche une entrée qu'une de ces opérations a déjà changée (même table, même clé, ou un même réglage
 *   unique), elle est **refusée**, avec les entrées en cause : rien n'est fusionné en silence ;
 * - si le modèle obtenu n'est plus lisible (référence vers une entrée effacée entre-temps), elle est refusée aussi.
 *
 * Annuler sa propre opération passe par le même report : l'opération inverse (calculée par `differencePlanche`) est
 * reportée sur ce qui a été enregistré depuis, et refusée si quelqu'un a changé entre-temps ce qu'elle remet.
 */
import { appliquerDeltaPlanche, lireModelePlanche, type DeltaPlanche } from "./delta.js";
import type { Modele } from "./geometrie-libre.js";

export type RefusReport = "conflit" | "illisible";

export type ResultatReport =
  | { readonly ok: true; readonly delta: DeltaPlanche; readonly modele: Modele }
  | { readonly ok: false; readonly motif: RefusReport; readonly entrees: readonly string[] };

const ID = /^([a-z]+)(\d+)$/;
const REGLAGES_UNIQUES = ["repere", "reglages", "enveloppe", "planDeVol", "presentation"] as const;

/** Entrées touchées par un delta : « table:clé » (racine, définitions, annotations) et les réglages uniques. */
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
  return renommer(v, (x) => numeroSuivi(x, [{ de, a, decalage }]) ?? x);
}

/** Numéros [de, a[ décalés de `decalage` ; `null` : créations refusées, sans numéro enregistré. */
export interface PlageRenumerotee {
  readonly de: number;
  readonly a: number;
  readonly decalage: number | null;
}

/** Identifiant après renumérotation ; `null` si sa création a été refusée. */
export function numeroSuivi(id: string, plages: readonly PlageRenumerotee[]): string | null {
  const m = ID.exec(id);
  if (!m) return id;
  const n = Number(m[2]);
  const p = plages.find((x) => n >= x.de && n < x.a);
  if (!p) return id;
  return p.decalage === null ? null : `${m[1]}${n + p.decalage}`;
}

function renommer(v: unknown, id: (x: string) => string): unknown {
  if (typeof v === "string") return id(v);
  if (Array.isArray(v)) return v.map((x) => renommer(x, id));
  if (v && typeof v === "object") {
    const r: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) r[id(k)] = renommer(x, id);
    return r;
  }
  return v;
}

/** Un modèle de l'écran sous les numéros enregistrés par le serveur : toutes les plages en une fois. */
export function renumeroterPlages(m: Modele, plages: readonly PlageRenumerotee[]): Modele {
  const r = renommer(m, (x) => numeroSuivi(x, plages) ?? x) as Modele;
  return { ...r, prochainId: Math.max(m.prochainId, ...plages.map((p) => (Number.isFinite(p.a) ? p.a + (p.decalage ?? 0) : 0))) };
}

/**
 * Reporte l'opération `propre`, calculée sur `base`, après les opérations `enregistrees` (dans leur ordre), et rend
 * l'opération reportée avec le modèle obtenu ; sinon le motif du refus et les entrées en cause.
 */
export function reporterOperation(base: Modele, enregistrees: readonly DeltaPlanche[], propre: DeltaPlanche): ResultatReport {
  let courant = base;
  const touchees = new Set<string>();
  for (const d of enregistrees) {
    courant = appliquerDeltaPlanche(courant, d);
    for (const e of entreesTouchees(d)) touchees.add(e);
  }
  let delta = propre;
  const decalage = courant.prochainId - base.prochainId;
  const finPropre = propre.prochainId ?? base.prochainId;
  if (decalage > 0 && finPropre > base.prochainId) {
    delta = renumeroter(propre, base.prochainId, finPropre, decalage) as DeltaPlanche;
    delta = { ...delta, prochainId: finPropre + decalage };
  }
  const conflits = [...entreesTouchees(delta)].filter((e) => touchees.has(e)).sort();
  if (conflits.length) return { ok: false, motif: "conflit", entrees: conflits };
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
