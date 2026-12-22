import type { StudioDocument } from "./document-2d.js";

/**
 * Locaux venus de la Planche : l'import les pose comme un contour fermé, plat, avec son nom écrit au centre, sur le
 * calque « Locaux … » du niveau. Un local est une surface de vie, jamais un ouvrage : il a son propre total et n'entre
 * dans aucun total du bâti. Reconnu à l'identifiant que l'import lui donne, ou à son calque pour un contour copié
 * ensuite. Un contour auquel une hauteur a été donnée dans Studio est devenu un volume : il est compté comme tel. Pur.
 */
const CONTOUR = /^l\d+-pl-[0-9a-f]{8}$/, CALQUE = /^locaux-.+-pl-[0-9a-f]{8}$/, MARQUE = /-pl-[0-9a-f]{8}$/;

export function studioLocalImporte(o: { readonly id?: unknown; readonly type?: unknown; readonly closed?: unknown; readonly extrusion?: unknown; readonly layerId?: unknown }): boolean {
  if (o.type !== "polyline" || o.closed !== true || o.extrusion) return false;
  return (typeof o.id === "string" && CONTOUR.test(o.id)) || (typeof o.layerId === "string" && CALQUE.test(o.layerId));
}

/** Nom d'un local importé : le texte posé avec lui, ou null s'il a été retiré ou vidé. */
export function studioNomLocalImporte(doc: Pick<StudioDocument, "annotations">, id: string): string | null {
  const texte = id.replace(MARQUE, (fin) => `-nom${fin}`);
  const a = texte === id ? undefined : doc.annotations?.find((x) => x.id === texte);
  return a?.type === "text" && a.content.trim() ? a.content.trim() : null;
}
