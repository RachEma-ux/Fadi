/**
 * Abords de la présentation publiée (X-360, plan « Fadi face à Unreal », lot 10 ; maquette visée le 25.12.2026) : le
 * terrain chargé depuis GeoData et les bâtiments voisins, montés en volume, autour du bâtiment. Pur : ni DOM ni Three.js.
 *
 * - Terrain : le groupe posé par `poserTerrainSite`, gardé ou retiré tel quel.
 * - Voisins : un volume par bâtiment dont la hauteur est lue dans la source (`height` en mètres) et dont l'emprise a été
 *   gardée à la pose du contexte (`BatimentContexte.anneaux`) ; sans hauteur, l'emprise reste au sol (une face, aucune
 *   hauteur supposée). Un contexte posé avant X-360 n'a pas d'emprise gardée : il est compté « à recharger ».
 * - Crédits : couche, licence et attribution de chaque source utilisée, telles que la source les déclare ; une valeur
 *   absente reste `null`, que l'écran dit « non déclarée » (rien de supposé).
 *
 * Les volumes ne sont composés que dans une copie du modèle, pour la scène : la Planche n'est pas modifiée. Le groupe
 * composé porte la marque du site : comme le terrain, il est reconnu comme objet situé.
 */
import type { Modele } from "./geometrie-libre.js";
import { ajouterSegments, definirDonneesOccurrence, effacerEntites, grouperVide, verrouillerOccurrences } from "./geometrie-libre.js";
import { contexteSiteDe, type BatimentContexte } from "./contexte-site.js";
import { terrainSiteDe } from "./terrain-site.js";
import type { Vec3 } from "./vecteur.js";

export interface CreditAbord {
  readonly role: "terrain" | "bati";
  readonly titre: string | null;
  readonly licence: string | null;
  readonly attribution: string | null;
}

export interface ChoixAbords {
  readonly terrain: boolean;
  readonly voisins: boolean;
}

export interface EtatAbords {
  /** Terrain chargé depuis GeoData : nombre de triangles, ou `null` sans terrain. */
  readonly terrain: { readonly triangles: number } | null;
  /** Bâti lu : en volume (hauteur lue), au sol (hauteur non évaluée), à recharger (posé avant X-360). `null` sans bâti. */
  readonly voisins: { readonly enVolume: number; readonly auSol: number; readonly aRecharger: number } | null;
  readonly credits: readonly CreditAbord[];
}

/** Clé de la marque posée sur le groupe des volumes composés (reconnue comme objet du site, `estMarqueSite`). */
const MARQUE_VOLUMES = "site";

const texte = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);

function batimentsLus(m: Modele): readonly BatimentContexte[] {
  const c = contexteSiteDe(m);
  return c && c.info.bati.etat === "evalue" ? c.info.bati.batiments : [];
}

/** Ce que la Planche porte comme abords, et leurs crédits. Pur, testé. */
export function etatAbords(m: Modele): EtatAbords {
  const t = terrainSiteDe(m);
  const c = contexteSiteDe(m);
  const credits: CreditAbord[] = [];
  if (t) {
    const vus = new Set<string>();
    for (const s of t.info.sources) {
      if (vus.has(s.versionId)) continue;
      vus.add(s.versionId);
      credits.push({ role: "terrain", titre: texte(s.titre), licence: texte(s.licence), attribution: texte(s.attribution) });
    }
  }
  const bati = c && c.info.bati.etat === "evalue" ? c.info.bati : null;
  if (bati) credits.push({ role: "bati", titre: texte(bati.titre), licence: texte(bati.licence), attribution: texte(bati.attribution) });
  const batiments = batimentsLus(m);
  return {
    terrain: t ? { triangles: t.info.triangles } : null,
    voisins: bati ? {
      enVolume: batiments.filter((b) => b.anneaux && b.hauteur.etat === "evaluee").length,
      auSol: batiments.filter((b) => b.anneaux && b.hauteur.etat !== "evaluee").length,
      aRecharger: batiments.filter((b) => !b.anneaux).length,
    } : null,
    credits,
  };
}

/** La Planche porte un terrain ou des voisins, choisis ou non. */
export const porteDesAbords = (e: EtatAbords | null): boolean => e !== null && (e.terrain !== null || e.voisins !== null);

/** Crédits des abords retenus par le choix (rien pour un abord non montré). */
export function creditsChoisis(e: EtatAbords, choix: ChoixAbords): readonly CreditAbord[] {
  return e.credits.filter((c) => (c.role === "terrain" ? choix.terrain && e.terrain !== null : choix.voisins && (e.voisins?.enVolume ?? 0) + (e.voisins?.auSol ?? 0) > 0));
}

/** Segments d'un volume (contour bas, contour haut, arêtes verticales) ou d'une emprise au sol. */
function segmentsBatiment(b: BatimentContexte): (readonly [Vec3, Vec3])[] {
  const s: (readonly [Vec3, Vec3])[] = [];
  const h = b.hauteur.etat === "evaluee" ? b.hauteur.metres : null;
  for (const a of b.anneaux ?? []) {
    const bas = a.map((p): Vec3 => ({ x: p.x, y: p.y, z: 0 }));
    for (let i = 0; i < bas.length; i++) s.push([bas[i]!, bas[(i + 1) % bas.length]!]);
    if (h === null) continue;
    const haut = bas.map((p): Vec3 => ({ ...p, z: h }));
    for (let i = 0; i < haut.length; i++) s.push([haut[i]!, haut[(i + 1) % haut.length]!], [bas[i]!, haut[i]!]);
  }
  return s;
}

/**
 * Copie du modèle pour la scène : terrain gardé ou retiré, volumes des voisins ajoutés ou non. Le modèle reçu n'est pas
 * modifié (les opérations rendent un nouveau modèle).
 */
export function modeleAvecAbords(m: Modele, choix: ChoixAbords): Modele {
  let r = m;
  const t = terrainSiteDe(r);
  if (t && !choix.terrain) {
    r = verrouillerOccurrences(r, [t.occurrence], false).modele;
    r = effacerEntites(r, [t.occurrence]).modele;
  }
  if (!choix.voisins) return r;
  const batiments = batimentsLus(r).filter((b) => b.anneaux?.length);
  if (!batiments.length) return r;
  // Un groupe par bâtiment : les faces d'un volume ne se soudent pas à celles du voisin mitoyen.
  const groupe = grouperVide(r, { nom: "Bâtiments voisins" });
  r = groupe.modele;
  for (const b of batiments) {
    const g = grouperVide(r, { dans: groupe.occurrence, nom: b.code });
    r = ajouterSegments(g.modele, segmentsBatiment(b), { dans: g.occurrence }).modele;
    r = definirDonneesOccurrence(r, g.occurrence, { [MARQUE_VOLUMES]: { abords: "voisin" } }, { dans: groupe.occurrence }).modele;
  }
  r = definirDonneesOccurrence(r, groupe.occurrence, { [MARQUE_VOLUMES]: { abords: "voisins" } }).modele;
  return verrouillerOccurrences(r, [groupe.occurrence], true).modele;
}
