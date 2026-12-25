/**
 * Jeu de contexte lu par un membre avec qui il est partagé : côté du carré, couches publiques, plafonds et filtres.
 *
 * Le centre n'est ni lu ni rendu : le jeu dit quoi prendre autour d'un lieu, jamais lequel. Une valeur de filtre peut
 * nommer un lieu (une rue, une commune) : elle n'est rendue que si elle appartient à la liste fermée de la balise d'une
 * couche OpenStreetMap ; ailleurs, seul leur nombre est donné. `building` n'a pas de liste dans Fadi : nombre seul. Une couche privée est seulement comptée.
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

const VALEURS_MONTREES: Readonly<Record<"highway" | "building", readonly string[]>> = { highway: HIGHWAY_LUS, building: [] };

export function composerJeuMembre(couches: readonly CoucheDeJeu[], publiques: readonly CouchePublique[]): JeuMembre {
  const parCle = new Map(publiques.map((c) => [`${c.id}|${c.version}`, c]));
  const lues: CoucheJeuMembre[] = [], catalogue: { couche: CoucheDeJeu; publique: CouchePublique }[] = [];
  for (const c of couches) {
    const osm = coucheOsmDeId(c.couche), source = osm && COUCHES_OSM_EMPRISE[osm].versionId === c.version ? COUCHES_OSM_EMPRISE[osm] : null;
    const publique = parCle.get(`${c.couche}|${c.version}`);
    if (!source && !publique) continue;
    const communes = !!source && c.filtre?.propriete === source.balise && c.filtre.valeurs.every((v) => VALEURS_MONTREES[source.balise].includes(v));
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
