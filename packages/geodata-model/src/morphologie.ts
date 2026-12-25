/**
 * Plein et vide, et morphologie du bâti dans une zone (PLA-477, PLA-478). Méthodes déclarées, versionnées et pures : le
 * serveur mesure les surfaces et les contacts, ce module en tire les valeurs ou dit pourquoi il n'y en a pas.
 * Règle commune : un endroit sans bâtiment n'est « vide » que si la source déclare l'avoir couvert.
 */

/** Tolérance de contact et longueur commune minimale (m), plus petite cour retenue (m²), objets et paires
 * de voisins lus au plus, taille du plan rendu (caractères). */
export const PARAMETRES_BATI = { toleranceContactM: 0.05, contactMinimalM: 0.5, courMinimaleM2: 1, objetsMax: 10_000, voisinsMax: 100_000, planMax: 300_000 } as const;

export const definitionPleinVide = {
  id: "bati-plein-vide", version: "1",
  plein: "aire de l'union des bâtiments découpés par la zone ; une superposition compte une fois, un trou de bâtiment n'est pas du plein",
  vide: "aire de la partie de la zone couverte par la source, moins le plein qui s'y trouve",
  cour: `trou de l'union des bâtiments, entièrement dans la zone et dans la partie couverte, d'au moins ${PARAMETRES_BATI.courMinimaleM2} m², sans les bâtiments qui s'y trouvent ; elle est comprise dans le vide`,
  contact: "deux bâtiments qui se touchent forment un seul plein, sans trait compté deux fois",
  couverture: "emprise déclarée à la publication ; sans déclaration, le vide et les parts sont non évalués",
  repere: "aires en EPSG:6933 (projection équivalente)",
} as const;

export const definitionMorphologie = {
  id: "bati-morphologie", version: "1",
  batiment: "un objet de la source dont une partie est dans la zone, compté et mesuré en entier",
  contact: `deux bâtiments sont accolés s'ils se superposent ou s'ils partagent au moins ${PARAMETRES_BATI.contactMinimalM} m de contour, à ${PARAMETRES_BATI.toleranceContactM} m près ; un angle commun ne suffit pas`,
  ensemble: "bâtiments reliés de proche en proche par un contact ; un bâtiment isolé est un ensemble ; sa surface est la somme des emprises de ses bâtiments",
  limite: "un contact avec un bâtiment situé entièrement hors de la zone n'est pas compté",
  repere: "aires en EPSG:6933 ; longueurs dans une projection centrée sur la zone",
} as const;

export interface AiresBati {
  /** Aires en m². `couverte` et `pleinCouvert` valent `null` si la source ne déclare pas son emprise. */
  readonly zone: number;
  readonly plein: number;
  readonly couverte: number | null;
  readonly pleinCouvert: number | null;
  readonly cours: readonly number[];
}
export interface PleinVide {
  readonly pleinM2: number;
  readonly partCouverte: number | null;
  readonly videM2: number | null;
  readonly partPleine: number | null;
  readonly partVide: number | null;
  readonly cours: number | null;
  readonly coursM2: number | null;
}

/** Part en pour cent ; une couverture entière à l'arrondi des sommets près vaut 100, une lacune réelle jamais. */
const pourcent = (a: number, b: number) => (a >= b * (1 - 1e-6) ? 100 : (100 * a) / b);

/** `null` si les aires se contredisent : aucune valeur n'est ramenée de force dans ses bornes. */
export function mesurerPleinVide(a: AiresBati): PleinVide | null {
  const tolerance = Math.max(1e-6, a.zone * 1e-9);
  const dans = (v: number, max: number) => Number.isFinite(v) && v >= 0 && v <= max + tolerance;
  if (!(a.zone > 0) || !Number.isFinite(a.zone) || !dans(a.plein, a.zone)) return null;
  const rien = { partCouverte: null, videM2: null, partPleine: null, partVide: null, cours: null, coursM2: null };
  if (a.couverte === null || a.pleinCouvert === null) return { pleinM2: a.plein, ...rien };
  if (!dans(a.couverte, a.zone) || !dans(a.pleinCouvert, Math.min(a.plein, a.couverte))) return null;
  // Zone hors de l'emprise déclarée : rien n'est su de son vide.
  if (a.couverte <= tolerance) return { pleinM2: a.plein, ...rien, partCouverte: 0 };
  const videM2 = Math.max(0, a.couverte - a.pleinCouvert);
  const cours = a.cours.filter((c) => c >= PARAMETRES_BATI.courMinimaleM2);
  const coursM2 = cours.reduce((s, c) => s + c, 0);
  if (!dans(coursM2, videM2)) return null;
  const partPleine = Math.min(100, (100 * a.pleinCouvert) / a.couverte);
  return { pleinM2: a.plein, partCouverte: pourcent(a.couverte, a.zone), videM2, partPleine, partVide: 100 - partPleine, cours: cours.length, coursM2 };
}

export interface Morphologie {
  readonly batiments: number;
  readonly ensembles: number;
  readonly accoles: number;
  readonly empriseMedianeM2: number;
  readonly plusGrandEnsembleM2: number;
}

/**
 * Ensembles de bâtiments accolés de proche en proche. `aires` : emprise entière de chaque bâtiment ; `contacts` : paires
 * de rangs. `null` sans bâtiment ou si une entrée est illisible.
 */
export function mesurerMorphologie(aires: readonly number[], contacts: readonly (readonly [number, number])[]): Morphologie | null {
  if (!aires.length || !aires.every((a) => Number.isFinite(a) && a > 0)) return null;
  const parent = aires.map((_, i) => i);
  const racine = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!;
    return i;
  };
  for (const [a, b] of contacts) {
    if (parent[a] === undefined || parent[b] === undefined) return null;
    parent[racine(a)] = racine(b);
  }
  const ensembles = new Map<number, { n: number; aire: number }>();
  aires.forEach((aire, i) => {
    const e = ensembles.get(racine(i));
    ensembles.set(racine(i), { n: (e?.n ?? 0) + 1, aire: (e?.aire ?? 0) + aire });
  });
  const groupes = [...ensembles.values()];
  const triees = [...aires].sort((x, y) => x - y), m = triees.length >> 1;
  return {
    batiments: aires.length, ensembles: groupes.length,
    accoles: groupes.reduce((s, e) => s + (e.n > 1 ? e.n : 0), 0),
    empriseMedianeM2: triees.length % 2 ? triees[m]! : (triees[m - 1]! + triees[m]!) / 2,
    plusGrandEnsembleM2: groupes.reduce((s, e) => Math.max(s, e.aire), 0),
  };
}
