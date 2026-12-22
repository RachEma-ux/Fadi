import { motifVidesDalle } from "./architecture/structure.js";
import { studioPolylinePath, studioRingSimple, studioSignedArea } from "./courbes.js";
import type { StudioDocument, StudioPolyline } from "./document-2d.js";
import { STUDIO_DEFAULT_LAYER_ID, STUDIO_LIMITS } from "./noyau/limites.js";
import type { StudioLocal } from "./objets/local.js";

/**
 * Locaux venus de la Planche. Depuis IP-4b, un local est une polyligne fermée qui porte sa déclaration (`local`,
 * `objets/local.ts`). Avant, l'import le posait comme un contour fermé, plat, avec son nom écrit au centre, sur le calque
 * « Locaux … » du niveau : ce contour reste reconnu, à l'identifiant que l'import lui donne ou à son calque.
 *
 * Un local est une surface de vie, jamais un ouvrage : il a son propre total et n'entre dans aucun total du bâti. Un
 * contour auquel une hauteur a été donnée dans Studio (extrusion) est devenu un volume : il est compté comme tel. Pur.
 */
const CONTOUR = /^l\d+-pl-[0-9a-f]{8}$/, CALQUE = /^locaux-.+-pl-[0-9a-f]{8}$/, MARQUE = /-pl-[0-9a-f]{8}$/;

export function studioLocalImporte(o: { readonly id?: unknown; readonly type?: unknown; readonly closed?: unknown; readonly extrusion?: unknown; readonly layerId?: unknown; readonly local?: unknown }): boolean {
  if (o.type !== "polyline" || o.closed !== true || o.extrusion) return false;
  return !!o.local || (typeof o.id === "string" && CONTOUR.test(o.id)) || (typeof o.layerId === "string" && CALQUE.test(o.layerId));
}

/** Nom d'un local : « 01 Séjour », celui de sa déclaration ou du texte posé avec un contour ancien ; null s'il n'en a plus. */
export function studioNomLocalImporte(doc: Pick<StudioDocument, "objects" | "annotations">, id: string): string | null {
  const o = doc.objects.find((x) => x.id === id);
  if (o?.type === "polyline" && o.local) return nomLocal(o.local);
  const texte = id.replace(MARQUE, (fin) => `-nom${fin}`);
  const a = texte === id ? undefined : doc.annotations?.find((x) => x.id === texte);
  return a?.type === "text" && a.content.trim() ? a.content.trim() : null;
}
export const nomLocal = (l: Pick<StudioLocal, "numero" | "nom">): string => `${l.numero.trim()} ${l.nom.trim()}`;

/**
 * Surface d'un local (m²) : aire du contour moins celle des vides. `null` quand elle n'est pas définie : contour qui se
 * croise ou trop long à contrôler, vide sorti du contour après une modification dans Studio, ou recouvrant un autre vide.
 */
export function studioSurfaceLocal(o: Pick<StudioPolyline, "points" | "closed" | "bulges" | "local">): number | null {
  const contour = studioPolylinePath(o), vides = o.local?.vides ?? [];
  if (contour.length > STUDIO_LIMITS.extrudedRing || !studioRingSimple(contour) || vides.some((v) => !studioRingSimple(v)) || motifVidesDalle(contour, vides)) return null;
  // Contour droit : aire exacte des sommets ; un renflement est compté sur son tracé, comme à l'écran.
  return Math.abs(studioSignedArea(contour)) - vides.reduce((s, v) => s + Math.abs(studioSignedArea(v)), 0);
}

/** Écart de surface au-delà duquel un local n'est plus celui de la source : un millième de m² (affichage au centième). */
export const STUDIO_ECART_SURFACE_LOCAL = 1e-3;

/** Un local du document, mesuré. `ecart` : surface de Studio moins celle de la Planche ; null si l'une manque. */
export interface StudioLocalMesure extends Omit<StudioLocal, "vides" | "base"> {
  objetId: string;
  calqueId: string;
  niveauId: string | null;
  vides: number;
  surface: number | null;
  ecart: number | null;
  volume: number | null;
}
/** Locaux déclarés du document, par niveau (cote croissante, sans niveau en dernier) puis par numéro. */
export function studioLocauxMesures(doc: Pick<StudioDocument, "objects" | "niveaux">): StudioLocalMesure[] {
  const rang = new Map([...(doc.niveaux ?? [])].sort((a, b) => a.cote - b.cote).map((n, i) => [n.id, i]));
  const sortie: StudioLocalMesure[] = [];
  for (const o of doc.objects) {
    if (o.type !== "polyline" || !o.local || !studioLocalImporte(o)) continue;
    const { vides, base: _base, ...l } = o.local, surface = studioSurfaceLocal(o);
    const ecart = surface === null || l.surfaceSource === null ? null : surface - l.surfaceSource;
    sortie.push({
      ...l, objetId: o.id, calqueId: o.layerId ?? STUDIO_DEFAULT_LAYER_ID, niveauId: o.niveauId ?? null, vides: vides.length, surface,
      ecart: ecart !== null && Math.abs(ecart) <= STUDIO_ECART_SURFACE_LOCAL ? 0 : ecart, volume: surface === null || l.hauteur === null ? null : surface * l.hauteur,
    });
  }
  const place = (l: StudioLocalMesure) => (l.niveauId === null ? Infinity : rang.get(l.niveauId) ?? Infinity);
  return sortie.sort((a, b) => (place(a) === place(b) ? a.numero.localeCompare(b.numero, "fr", { numeric: true }) || (a.objetId < b.objetId ? -1 : 1) : place(a) < place(b) ? -1 : 1));
}

/** Étages dont les locaux se voient (calques visibles) : au-delà d'un, leurs noms se superposeraient en plan. */
export function studioEtagesDesLocaux(doc: Pick<StudioDocument, "objects" | "layers">): Set<string> {
  const masques = new Set((doc.layers ?? []).filter((l) => !l.visible).map((l) => l.id));
  return new Set(doc.objects.flatMap((o) => (o.type === "polyline" && o.local && o.niveauId && !masques.has(o.layerId ?? STUDIO_DEFAULT_LAYER_ID) ? [o.niveauId] : [])));
}
