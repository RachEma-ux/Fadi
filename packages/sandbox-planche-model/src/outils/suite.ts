/**
 * Tracé en plusieurs points resté en cours quand on change d'outil (22.12.2026) — lecture pure de l'état des machines.
 *
 * Changer d'outil remettait l'état à zéro : les segments déjà posés d'un mur, d'un garde-corps ou d'une rampe étaient
 * perdus sans avertir. L'interface s'en sert pour garder le tracé pendant un outil de vue, le terminer comme Entrée quand
 * un autre outil est choisi, et montrer « Terminer » au doigt.
 */
import { ID_COTATION } from "./cotation.js";
import { ID_COURBE_BEZIER, ID_COURBE_POINTS } from "./courbe-libre.js";
import { ID_DALLE } from "./dalle.js";
import { ID_ESCALIER } from "./escalier.js";
import { ID_GARDE_CORPS } from "./garde-corps.js";
import { ID_MUR } from "./mur.js";
import { ID_RAMPE } from "./rampe.js";
import { ID_TOITURE } from "./toiture.js";
import { ID_TRACER_CABLES } from "./tracer-cables.js";

export interface SuiteOutil {
  /** Points ou étapes déjà donnés. */
  readonly points: number;
  /** Entrée pose dès maintenant ce qui est tracé. */
  readonly terminable: boolean;
}

/** Points à partir desquels Entrée pose le tracé, pour chaque outil dont l'état porte une liste `points`. */
const MINIMUM: Readonly<Record<string, number>> = { [ID_MUR]: 2, [ID_GARDE_CORPS]: 2, [ID_RAMPE]: 2, [ID_DALLE]: 3, [ID_TOITURE]: 3 };

/** Tracé en cours de l'outil `id` dans l'état `etat` ; `null` si rien n'est commencé. */
export function suiteEnCours(id: string, etat: unknown): SuiteOutil | null {
  if (typeof etat !== "object" || etat === null) return null;
  const e = etat as { readonly points?: unknown; readonly contour?: unknown; readonly mode?: unknown; readonly ancres?: unknown; readonly chaine?: unknown; readonly pied?: unknown; readonly depart?: unknown; readonly etape?: unknown };
  const suite = (points: number, terminable = false): SuiteOutil | null => (points > 0 ? { points, terminable } : null);
  const longueur = (v: unknown): number => (Array.isArray(v) ? v.length : 0);
  const minimum = MINIMUM[id];
  if (minimum !== undefined) {
    // Toiture : le contour fermé attend encore son côté d'égout ; les autres modes ne tracent pas.
    if (id === ID_TOITURE && e.contour) return suite(longueur(e.contour));
    return suite(longueur(e.points), longueur(e.points) >= minimum && (id !== ID_TOITURE || e.mode === undefined || e.mode === "toiture"));
  }
  if (id === ID_COURBE_BEZIER || id === ID_COURBE_POINTS) return suite(longueur(e.ancres), longueur(e.ancres) >= 2);
  if (id === ID_COTATION && longueur(e.chaine) > 0) return suite(longueur(e.chaine));
  if (id === ID_ESCALIER) return suite(e.pied ? 1 : 0);
  if (id === ID_TRACER_CABLES) return suite(e.depart ? 1 : 0);
  return typeof e.etape === "number" && e.etape > 1 ? suite(e.etape - 1) : null;
}

/**
 * État gardé pendant un outil de vue : les points restent, la visée d'avant est oubliée (la caméra a tourné) ; elle revient
 * au premier survol.
 */
export function sansVisee<E>(etat: E): E {
  if (typeof etat !== "object" || etat === null) return etat;
  const e = etat as Record<string, unknown>;
  return { ...e, ...("inference" in e ? { inference: null } : {}), ...(typeof e["rayon"] === "object" && e["rayon"] !== null && "tolerance" in e["rayon"] ? { rayon: null } : {}) } as E;
}
