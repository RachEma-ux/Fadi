/**
 * Contexte du site depuis l'emplacement (F09.9, voirie seule ; plan visé le 21.12.2026).
 * Pur : ni React, ni DOM, ni réseau.
 *
 * Les axes de voirie d'une couche GeoData publiée sont lus autour de l'Emplacement (rectangle centré, côté saisi), en
 * WGS 84, puis passent dans le repère du dessin par la conversion **explicite** de `terrain-site` (`versDessin` : plan
 * tangent à l'Emplacement, nord vrai). Ils sont posés au sol (z = 0) comme des arêtes, sans face : un axe n'a aucune
 * largeur supposée, une boucle d'axes ne devient pas une surface.
 *
 * Le bâti n'est pas lu par cette commande : il reste « non évalué (non lu par cette commande) », aucun volume ni hauteur
 * par défaut. Le chargement par fichier (extension Contexte) n'est pas touché.
 */
import type { Emplacement } from "./emplacement.js";
import { type Id, type Modele, ajouterSegments, definirDonneesOccurrence, effacerEntites, grouperVide, verrouillerOccurrences } from "./geometrie-libre.js";
import { depuisDessin, versDessin } from "./terrain-site.js";
import type { Vec3 } from "./vecteur.js";

/** Clé des données posées sur le groupe du contexte (`occurrence.donnees`). */
export const CLE_CONTEXTE_SITE = "contexte-site";

/**
 * Côté maximal de l'emprise, en m, et étendue maximale de son emprise WGS 84 en degrés (celle de la route GeoData) :
 * écarts déclarés, tenue de la lecture, pas des règles métier. Selon la latitude et le nord, un côté admis peut donner
 * une emprise trop étendue en degrés : elle est alors refusée ici, avant toute lecture.
 */
export const COTE_MAX_CONTEXTE_SITE = 1000;
export const ETENDUE_MAX_DEGRES_CONTEXTE_SITE = 0.02;

/** Côté saisi admis (fini, positif, au plus `COTE_MAX_CONTEXTE_SITE`). */
export const coteContexteValide = (cote: number): boolean => Number.isFinite(cote) && cote > 0 && cote <= COTE_MAX_CONTEXTE_SITE;

/** Emprise WGS 84 [ouest, sud, est, nord]. */
export type EmpriseWgs84 = readonly [number, number, number, number];

/** Objet relu de GeoData (géométrie GeoJSON en WGS 84). */
export interface ObjetContexteLu {
  readonly code: string;
  readonly nom: string | null;
  readonly geometrie: unknown;
}

/** Réponse relue de la lecture GeoData des objets d'une emprise. */
export interface ContexteLu {
  readonly coucheId: string;
  readonly versionId: string;
  readonly titre: string | null;
  readonly source: string | null;
  readonly libelle: string | null;
  readonly licence: string | null;
  readonly attribution: string | null;
  readonly emprise: EmpriseWgs84;
  readonly objets: readonly ObjetContexteLu[];
}

/** Provenance gardée sur le groupe posé. */
export interface InfoContexteSite {
  readonly coucheId: string;
  readonly versionId: string;
  readonly titre: string | null;
  readonly source: string | null;
  readonly libelle: string | null;
  readonly licence: string | null;
  readonly attribution: string | null;
  readonly emprise: EmpriseWgs84;
  /** Côté du rectangle demandé autour de l'Emplacement, en m. */
  readonly cote: number;
  /** Axes posés (objets linéaires lus). */
  readonly axes: number;
  /** Objets lus qui ne sont pas des lignes : comptés, jamais posés. */
  readonly ignores: number;
  /** Largeur des voies : jamais supposée. */
  readonly largeur: "non-evaluee";
  /** Bâti : non lu par cette commande. */
  readonly bati: { readonly etat: "non-evalue"; readonly motif: "non-lu" };
}

/**
 * Emprise WGS 84 du carré de côté `cote` (m) centré sur l'Emplacement, axes du dessin : la plus petite emprise qui
 * contient ses quatre coins (le dessin peut être tourné du nord). `null` si le côté est invalide ou si l'emprise dépasse
 * `ETENDUE_MAX_DEGRES_CONTEXTE_SITE` en longitude ou en latitude.
 */
export function empriseAutour(e: Emplacement, cote: number): EmpriseWgs84 | null {
  if (!coteContexteValide(cote)) return null;
  const d = cote / 2;
  const coins = [[-d, -d], [d, -d], [d, d], [-d, d]].map(([x, y]) => depuisDessin(e, x!, y!));
  const lons = coins.map((c) => c[0]);
  const lats = coins.map((c) => c[1]);
  const b: EmpriseWgs84 = [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
  return b[2] - b[0] > ETENDUE_MAX_DEGRES_CONTEXTE_SITE || b[3] - b[1] > ETENDUE_MAX_DEGRES_CONTEXTE_SITE ? null : b;
}

const position = (v: unknown): readonly [number, number] | null =>
  Array.isArray(v) && typeof v[0] === "number" && typeof v[1] === "number" && Number.isFinite(v[0]) && Number.isFinite(v[1]) ? [v[0], v[1]] : null;

/** Lignes d'une géométrie GeoJSON : LineString et MultiLineString seulement ; sinon `null`. */
function lignesDe(g: unknown): (readonly (readonly [number, number])[])[] | null {
  const r = (typeof g === "object" && g !== null ? g : {}) as { type?: unknown; coordinates?: unknown };
  const ligne = (c: unknown) => (Array.isArray(c) ? c.map(position) : []);
  const valide = (l: (readonly [number, number] | null)[]): l is (readonly [number, number])[] => l.length >= 2 && l.every((p) => p !== null);
  if (r.type === "LineString") { const l = ligne(r.coordinates); return valide(l) ? [l] : null; }
  if (r.type === "MultiLineString" && Array.isArray(r.coordinates)) {
    const ls = r.coordinates.map(ligne);
    return ls.length > 0 && ls.every(valide) ? (ls as (readonly [number, number])[][]) : null;
  }
  return null;
}

/**
 * Segments au sol (repère du dessin) des axes lus. Chaque sommet passe par `versDessin` ; un objet qui n'est pas une
 * ligne (ou une ligne illisible) est compté dans `ignores`, jamais converti ni deviné.
 */
export function axesDuContexte(e: Emplacement, objets: readonly ObjetContexteLu[]): { readonly segments: readonly (readonly [Vec3, Vec3])[]; readonly axes: number; readonly ignores: number } {
  const segments: [Vec3, Vec3][] = [];
  let axes = 0;
  let ignores = 0;
  for (const o of objets) {
    const lignes = lignesDe(o.geometrie);
    if (!lignes) { ignores++; continue; }
    axes++;
    for (const l of lignes) {
      const p = l.map(([lon, lat]): Vec3 => ({ ...versDessin(e, lon, lat), z: 0 }));
      for (let i = 0; i + 1 < p.length; i++) segments.push([p[i]!, p[i + 1]!]);
    }
  }
  return { segments, axes, ignores };
}

/** Le groupe du contexte chargé depuis l'emplacement (racine), s'il existe. */
export function contexteSiteDe(m: Modele): { readonly occurrence: Id; readonly info: InfoContexteSite } | null {
  for (const o of Object.values(m.racine.occurrences)) {
    const d = o.donnees?.[CLE_CONTEXTE_SITE] as unknown as InfoContexteSite | undefined;
    if (d && typeof d === "object" && typeof d.versionId === "string") return { occurrence: o.id, info: d };
  }
  return null;
}

export type ErreurContexteSite = "vide";

/**
 * Pose la voirie lue (sans historique ; l'appelant en fait un seul pas) : groupe verrouillé `nom`, arêtes au sol sans
 * face, avec sa provenance. Un contexte déjà chargé depuis l'emplacement est remplacé ; rien d'autre n'est touché.
 * Aucun axe dans l'emprise : refus `vide`, le modèle reste tel quel.
 */
export function poserContexteSite(m: Modele, e: Emplacement, lu: ContexteLu, cote: number, nom: string):
  { readonly ok: true; readonly modele: Modele; readonly occurrence: Id; readonly info: InfoContexteSite; readonly remplace: boolean } | { readonly ok: false; readonly erreur: ErreurContexteSite } {
  const { segments, axes, ignores } = axesDuContexte(e, lu.objets);
  if (axes === 0) return { ok: false, erreur: "vide" };
  let modele = m;
  const avant = contexteSiteDe(m);
  if (avant) {
    modele = verrouillerOccurrences(modele, [avant.occurrence], false).modele;
    modele = effacerEntites(modele, [avant.occurrence]).modele;
  }
  const g = grouperVide(modele, { nom });
  modele = ajouterSegments(g.modele, segments, { dans: g.occurrence, sansFaces: true }).modele;
  const info: InfoContexteSite = {
    coucheId: lu.coucheId, versionId: lu.versionId, titre: lu.titre, source: lu.source, libelle: lu.libelle, licence: lu.licence,
    attribution: lu.attribution, emprise: lu.emprise, cote, axes, ignores, largeur: "non-evaluee",
    bati: { etat: "non-evalue", motif: "non-lu" },
  };
  modele = definirDonneesOccurrence(modele, g.occurrence, { [CLE_CONTEXTE_SITE]: info as unknown as Readonly<Record<string, unknown>> }).modele;
  modele = verrouillerOccurrences(modele, [g.occurrence], true).modele;
  return { ok: true, modele, occurrence: g.occurrence, info, remplace: avant !== null };
}
