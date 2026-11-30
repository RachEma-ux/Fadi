/**
 * F19, lot 4 « Réserver un groupe, un composant ou une balise en session » (D11-F18-047 ; point 79 validé le 30.11.2026,
 * maquettes `analyses/familles/F19-Collaboration/maquettes/f19-lot4a-reserve-chez-un-autre.png`, `f19-lot4b-hote.png`).
 * Partie pure, partagée par le serveur (jugement d'une opération) et la Planche (cadre, disponibilité) :
 * - un **objet** réservé (groupe ou composant de la racine) : son occurrence et sa définition (définitions imbriquées
 *   comprises), donc toutes les occurrences d'un composant ;
 * - une **balise** réservée : la balise elle-même et les objets, faces et arêtes de la racine qui la portent dans le
 *   dessin sur lequel l'opération s'applique (point C), sommets de ces faces et arêtes compris ;
 * - une opération qui touche une entrée réservée par un autre participant est refusée ; celui qui a réservé change
 *   librement (point D). Le dessin ne garde rien : les réservations vivent dans la session.
 */
import { entreesTouchees } from "./dessin-a-plusieurs.js";
import type { DeltaPlanche } from "./delta.js";
import type { Id, Modele } from "./geometrie-libre.js";

export type GenreReservation = "objet" | "balise";

export interface ReservationSession {
  readonly genre: GenreReservation;
  readonly cible: string;
  readonly auteurId: string;
  /** Date ISO de la réservation. */
  readonly depuis: string;
}

/** Définitions d'une définition, imbriquées comprises. */
function definitionsDe(m: Modele, def: Id, vues = new Set<Id>()): Set<Id> {
  if (vues.has(def) || !m.definitions[def]) return vues;
  vues.add(def);
  for (const o of Object.values(m.definitions[def]!.contenu.occurrences)) definitionsDe(m, o.definition, vues);
  return vues;
}

/** Entrées du dessin (« table:clé », comme `entreesTouchees`) couvertes par une réservation. */
export function entreesReservees(m: Modele, r: Pick<ReservationSession, "genre" | "cible">): Set<string> {
  const s = new Set<string>();
  const objet = (id: Id) => {
    const o = m.racine.occurrences[id];
    if (!o) return;
    s.add(`racine.occurrences:${id}`);
    for (const d of definitionsDe(m, o.definition)) s.add(`definitions:${d}`);
  };
  if (r.genre === "objet") {
    objet(r.cible);
    if (!s.size) s.add(`racine.occurrences:${r.cible}`);
    return s;
  }
  s.add(`annotations.balises:${r.cible}`);
  for (const o of Object.values(m.racine.occurrences)) if (o.balise === r.cible) objet(o.id);
  // Faces et arêtes de la racine qui portent la balise, avec leurs sommets : déplacer la géométrie ne change que les
  // sommets (revue Codex de #638).
  for (const f of Object.values(m.racine.faces)) {
    if (f.balise !== r.cible) continue;
    s.add(`racine.faces:${f.id}`);
    for (const b of [f.exterieur, ...f.trous]) for (const v of b) s.add(`racine.sommets:${v}`);
  }
  for (const a of Object.values(m.racine.aretes)) {
    if (a.balise !== r.cible) continue;
    s.add(`racine.aretes:${a.id}`);
    s.add(`racine.sommets:${a.a}`);
    s.add(`racine.sommets:${a.b}`);
  }
  return s;
}

/** Une réservation est-elle valable sur ce dessin (objet de la racine, balise existante) ? */
export const cibleReservable = (m: Modele, genre: GenreReservation, cible: string): boolean =>
  genre === "objet" ? m.racine.occurrences[cible] !== undefined : m.annotations?.balises[cible] !== undefined;

/**
 * Réservation d'un autre participant que touche l'opération `delta` appliquée sur `modele` (le dessin enregistré avant
 * elle) ; `null` si l'opération passe.
 */
export function reservationTouchee(modele: Modele, delta: DeltaPlanche, reservations: readonly ReservationSession[], auteurId: string): ReservationSession | null {
  const autres = reservations.filter((r) => r.auteurId !== auteurId);
  if (!autres.length) return null;
  const touchees = entreesTouchees(delta);
  for (const r of autres) for (const e of entreesReservees(modele, r)) if (touchees.has(e)) return r;
  return null;
}

/** Objets de la racine couverts par les réservations (cadre dans la vue) : occurrence → réservation. */
export function objetsReserves(m: Modele, reservations: readonly ReservationSession[]): Map<Id, ReservationSession> {
  const r = new Map<Id, ReservationSession>();
  for (const x of reservations) {
    if (x.genre === "objet") {
      if (m.racine.occurrences[x.cible]) r.set(x.cible, x);
      continue;
    }
    for (const o of Object.values(m.racine.occurrences)) if (o.balise === x.cible && !r.has(o.id)) r.set(o.id, x);
  }
  return r;
}
