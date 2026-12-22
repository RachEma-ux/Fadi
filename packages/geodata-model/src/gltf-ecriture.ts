/**
 * Écriture glTF du diagramme GeoData : couleur linéaire, matrice Z vers le haut → Y vers le haut, empaquetage GLB.
 * Mêmes formules que l'export glTF du Studio et de la Planche ; écrites ici parce que GeoData n'importe aucun autre
 * module (règle d'indépendance, `geodata-independance.test.ts`).
 */

/** Couleur sRGB « #rrggbb » → composantes linéaires [0, 1] (`baseColorFactor`), arrondies au millionième. */
export function couleurLineaire(hex: string): [number, number, number] {
  const c = (i: number) => {
    const v = parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16) / 255;
    const l = v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    return Math.round(l * 1e6) / 1e6;
  };
  return [c(0), c(1), c(2)];
}

/** Repère Z vers le haut → repère glTF (Y vers le haut), matrice 4×4 rangée par lignes. */
export const MATRICE_Z_HAUT_VERS_GLTF: readonly number[] = (() => {
  // x reste x ; la ligne y lit z ; la ligne z lit −y ; dernière ligne homogène.
  const lignes: readonly (readonly number[])[] = [[1, 0, 0, 0], [0, 0, 1, 0], [0, -1, 0, 0], [0, 0, 0, 1]];
  return lignes.flat();
})();

/** GLB 2.0 : en-tête, morceau JSON complété d'espaces, morceau binaire complété de zéros (alignement sur 4 octets). */
export function empaqueterGlbDiagramme(json: Record<string, unknown>, morceaux: readonly Uint8Array[], longueurBin: number): Uint8Array {
  const texte = new TextEncoder().encode(JSON.stringify(json));
  const jsonLong = Math.ceil(texte.byteLength / 4) * 4;
  const binLong = longueurBin > 0 ? Math.ceil(longueurBin / 4) * 4 : 0;
  const total = 12 + 8 + jsonLong + (binLong > 0 ? 8 + binLong : 0);
  const sortie = new Uint8Array(total);
  const dv = new DataView(sortie.buffer);
  dv.setUint32(0, 0x46546c67, true); // « glTF »
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, jsonLong, true);
  dv.setUint32(16, 0x4e4f534a, true); // « JSON »
  sortie.set(texte, 20);
  sortie.fill(0x20, 20 + texte.byteLength, 20 + jsonLong);
  if (binLong > 0) {
    let o = 20 + jsonLong;
    dv.setUint32(o, binLong, true);
    dv.setUint32(o + 4, 0x004e4942, true); // « BIN »
    o += 8;
    for (const m of morceaux) {
      sortie.set(m, o);
      o += m.byteLength;
    }
  }
  return sortie;
}
