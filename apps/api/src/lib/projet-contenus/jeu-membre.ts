/**
 * Jeu de contexte lu par un membre avec qui il est partagé : côté du carré, couches publiques, plafonds et filtres.
 *
 * Le centre n'est ni lu ni rendu : le jeu dit quoi prendre autour d'un lieu, jamais lequel. Une valeur de filtre peut
 * nommer un lieu (une rue, une commune) : elle n'est rendue que si elle appartient à la liste fermée de la balise d'une
 * couche OpenStreetMap. Seule la voirie (`highway`) en a une dans Fadi : ailleurs, le nombre seul. Une couche privée est seulement comptée.
 */
import { COUCHES_OSM_EMPRISE, coucheOsmDeId, ecrireAdresseVue, HIGHWAY_LUS } from "@parcours/geodata-model";
import { EMPRISE_SIGNALEE_KM, etendueKm, type CarteMembre } from "./carte-membre.js";
import type { CoucheDeJeu, CouchePublique } from "./depot.js";

export interface CoucheJeuMembre {
  readonly titre: string;
  readonly plafond: number;
  /** `valeurs` vide avec `nombre` > 0 : filtrée, sans dire sur quoi. */
  readonly filtre: { readonly propriete: string; readonly valeurs: readonly string[]; readonly nombre: number } | null;
}
export interface JeuMembre {
  readonly couches: readonly CoucheJeuMembre[];
  readonly privees: number;
  readonly situees: CarteMembre["situees"];
  /** Fragment de l'adresse `/geodata` pour les couches du catalogue ; `null` : aucune. */
  readonly fragment: string | null;
}

const VALEURS_MONTREES: ReadonlyMap<string, readonly string[]> = new Map([["highway", HIGHWAY_LUS]]);

export function composerJeuMembre(couches: readonly CoucheDeJeu[], publiques: readonly CouchePublique[]): JeuMembre {
  const parCle = new Map(publiques.map((c) => [`${c.id}|${c.version}`, c]));
  const lues: CoucheJeuMembre[] = [], catalogue: { couche: CoucheDeJeu; publique: CouchePublique }[] = [];
  for (const c of couches) {
    const osm = coucheOsmDeId(c.couche), source = osm && COUCHES_OSM_EMPRISE[osm].versionId === c.version ? COUCHES_OSM_EMPRISE[osm] : null;
    const publique = parCle.get(`${c.couche}|${c.version}`);
    if (!source && !publique) continue;
    const liste = source && c.filtre && source.balises.includes(c.filtre.propriete) ? VALEURS_MONTREES.get(c.filtre.propriete) : undefined;
    const communes = !!liste && !!c.filtre?.valeurs.every((v) => liste.includes(v));
    lues.push({ titre: source?.titre ?? publique!.titre, plafond: Number(c.plafond),
      filtre: c.filtre && { propriete: c.filtre.propriete, valeurs: communes ? c.filtre.valeurs : [], nombre: c.filtre.valeurs.length } });
    if (publique) catalogue.push({ couche: c, publique });
  }
  return {
    couches: lues, privees: couches.length - lues.length,
    situees: catalogue.map(({ publique }) => ({ titre: publique.titre, km: etendueKm(publique) })).filter((c) => c.km === null || c.km < EMPRISE_SIGNALEE_KM),
    fragment: catalogue.length
      ? ecrireAdresseVue({ camera: null, carteId: null, indicateur: null, couches: catalogue.map(({ couche }) => ({ coucheId: couche.couche, versionId: couche.version, visible: true, regrouper: false })) })
      : null,
  };
}
