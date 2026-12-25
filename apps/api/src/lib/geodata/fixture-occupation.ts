/**
 * Tuile d'occupation du sol synthétique — TEST SEULEMENT : 3° × 3°, 36 000 × 36 000 cellules, comme celles du producteur.
 * Toutes les tuiles internes (1 024 × 1 024) partagent les mêmes octets : le fichier fait quelques kilo-octets. Motif répété
 * de deux cellules : classe 10 dans les colonnes paires, 50 dans les colonnes impaires. Aucune donnée réelle.
 */
import { deflateSync } from "node:zlib";

const COTE = 36_000, INTERNE = 1024;

export function tuileOccupationSynthetique(ouest: number, nord: number, pas = 1 / 12_000): Buffer {
  const cellules = new Uint8Array(INTERNE * INTERNE);
  for (let i = 0; i < cellules.length; i++) cellules[i] = i % 2 ? 50 : 10;
  const bloc = deflateSync(cellules);
  const n = Math.ceil(COTE / INTERNE) ** 2;
  const entiers = (v: number[]) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeUInt32LE(x, i * 4)); return b; };
  const courts = (v: number[]) => { const b = Buffer.alloc(v.length * 2); v.forEach((x, i) => b.writeUInt16LE(x, i * 2)); return b; };
  const doubles = (v: number[]) => { const b = Buffer.alloc(v.length * 8); v.forEach((x, i) => b.writeDoubleLE(x, i * 8)); return b; };
  // [balise, type TIFF, nombre, octets] : 2 = texte, 3 = 16 bits, 4 = 32 bits, 12 = double.
  const champs = (debutBloc: number): [number, number, number, Buffer][] => [
    [256, 4, 1, entiers([COTE])], [257, 4, 1, entiers([COTE])], [258, 3, 1, courts([8])], [259, 3, 1, courts([8])], [262, 3, 1, courts([1])], [277, 3, 1, courts([1])],
    [322, 4, 1, entiers([INTERNE])], [323, 4, 1, entiers([INTERNE])], [324, 4, n, entiers(Array<number>(n).fill(debutBloc))], [325, 4, n, entiers(Array<number>(n).fill(bloc.length))],
    [339, 3, 1, courts([1])], [33550, 12, 3, doubles([pas, pas, 0])], [33922, 12, 6, doubles([0, 0, 0, ouest, nord, 0])],
    [34735, 3, 16, courts([1, 1, 0, 3, 1024, 0, 1, 2, 1025, 0, 1, 1, 2048, 0, 1, 4326])], [42113, 2, 2, Buffer.from("0\0")],
  ];
  const repertoire = 8, apres = repertoire + 2 + champs(0).length * 12 + 4;
  const externes = champs(0).reduce((t, [, , , o]) => t + (o.length > 4 ? o.length : 0), 0);
  const debutBloc = apres + externes;
  const sortie = Buffer.alloc(debutBloc + bloc.length);
  sortie.write("II"); sortie.writeUInt16LE(42, 2); sortie.writeUInt32LE(repertoire, 4);
  const c = champs(debutBloc);
  sortie.writeUInt16LE(c.length, repertoire);
  let ou = apres;
  c.forEach(([balise, type, nombre, octets], i) => {
    const p = repertoire + 2 + i * 12;
    sortie.writeUInt16LE(balise, p); sortie.writeUInt16LE(type, p + 2); sortie.writeUInt32LE(nombre, p + 4);
    if (octets.length <= 4) octets.copy(sortie, p + 8);
    else { sortie.writeUInt32LE(ou, p + 8); octets.copy(sortie, ou); ou += octets.length; }
  });
  bloc.copy(sortie, debutBloc);
  return sortie;
}
