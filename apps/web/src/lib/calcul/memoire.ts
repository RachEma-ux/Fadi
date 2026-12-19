/**
 * Mémoire d'une promesse partagée (ADR-COMPUTE-01, lot B4) : module léger, sans dépendance, importable au chemin
 * d'ouverture. Le noyau manifold (`manifold.ts`) reste chargé à la demande par import dynamique (#761 × #770).
 *
 * Ni React ni DOM.
 */

/**
 * Mémorise une promesse tant qu'elle est en cours ou réussie ; après un rejet, la demande suivante recommence (un échec
 * transitoire du chargement, réseau par exemple, ne bloque pas les Planches pour toute la page — revue de Codex D, #770).
 */
export function memoriserSaufEchec<T>(lire: () => Promise<T> | null, ecrire: (p: Promise<T> | null) => void, creer: () => Promise<T>): Promise<T> {
  const existante = lire();
  if (existante) return existante;
  const p = creer();
  ecrire(p);
  p.catch(() => { if (lire() === p) ecrire(null); });
  return p;
}
