/**
 * Origine distante simulée — TEST SEULEMENT (TER-09) : dalles 1° × 1° synthétiques servies par plages HTTP à travers un
 * transport de test (aucun réseau). Ne représentent aucun site ; jamais livrées ni lues hors des tests.
 *
 *  - N47E008 (environs de Lucerne, hors Benslimane) : 120 × 120 cellules de 30″, plan z = 400 + colonne + 2 × ligne (m) ;
 *  - N47E009 : z = 900 partout ; toute autre dalle : absente (404, comme l'océan chez Copernicus).
 */
import { validerDeclarationTerrain, type AcquisitionDistante, type DeclarationTerrain } from "@parcours/geodata-model";
import type { Transport } from "./distant.js";
import { ficheSynthetique, octetsFixture } from "./fixtures-synthetiques.js";

export const HOTE_TEST = "dalles.exemple.test";
export const MODELE_TEST = `https://${HOTE_TEST}/DEM_{lat}_{lon}/DEM_{lat}_{lon}.tif`;
export const ACQ_TEST: AcquisitionDistante = {
  methode: "distant", hote: HOTE_TEST, modele: MODELE_TEST, dalles: "1deg", dalleReference: "N47E008",
  emprise: { ouest: -180, sud: -90, est: 180, nord: 90 }, conditions: { texte: "Fixture de test, aucune condition réelle", source: "fixture de test" },
};

/** Fiche synthétique d'un fond mondial en dalles (MNT par défaut). */
export function ficheDistanteTest(surcharge: Record<string, unknown> = {}): DeclarationTerrain {
  const r = validerDeclarationTerrain(ficheSynthetique({
    cle: "test-fond-mondial", niveau: "mondial", acquisition: ACQ_TEST, crsHorizontal: "EPSG:4326", pasNatif: { valeur: 30, unite: "arcsec" }, nodata: -9999,
    fichier: { nom: "DEM.tif", format: "GeoTIFF" }, ...surcharge,
  }));
  if (!r.ok) throw new Error(r.erreurs.join("; "));
  return r.declaration;
}

export const PAS_TEST = 1 / 120;
const dalle = (lon: number, lat: number, valeur: (c: number, l: number) => number) =>
  octetsFixture({ geographique: true, largeur: 120, hauteur: 120, pas: PAS_TEST, origine: [lon, lat + 1], valeur, nodata: -9999 });
export const urlTest = (d: string) => MODELE_TEST.replaceAll("{lat}", d.slice(0, 3)).replaceAll("{lon}", d.slice(3));

/**
 * GeoTIFF Float32 tuilé, non compressé, 1024 × 1024 en 16 tuiles de 256 × 256 sur la dalle N46E008, comme un vrai COG :
 * la tuile `t` vaut 100 + t partout et tient à cheval sur les blocs `t` et `t + 1` du cache.
 */
export function octetsTuiles(): Buffer {
  const cote = 1024, tuile = 256, nb = 16, octetsTuile = 4 * tuile * tuile, tete = 1024;
  const b = Buffer.alloc(tete + nb * octetsTuile);
  const suite = (pas: number, v: readonly number[], ecrire: (x: Buffer, v: number, o: number) => void) => { const x = Buffer.alloc(pas * v.length); v.forEach((n, k) => ecrire(x, n, pas * k)); return x; };
  const doubles = (v: readonly number[]) => suite(8, v, (x, n, o) => x.writeDoubleLE(n, o));
  const longs = (v: readonly number[]) => suite(4, v, (x, n, o) => x.writeUInt32LE(n, o));
  const courts = (v: readonly number[]) => suite(2, v, (x, n, o) => x.writeUInt16LE(n, o));
  const rang = Array.from({ length: nb }, (_, t) => t);
  // [étiquette, type, nombre, valeur ou données]
  const champs: readonly (readonly [number, number, number, number | Buffer])[] = [
    [256, 4, 1, cote], [257, 4, 1, cote], [258, 3, 1, 32], [259, 3, 1, 1], [262, 3, 1, 1], [277, 3, 1, 1], [284, 3, 1, 1], [322, 4, 1, tuile], [323, 4, 1, tuile],
    [324, 4, nb, longs(rang.map((t) => tete + t * octetsTuile))], [325, 4, nb, longs(rang.map(() => octetsTuile))], [339, 3, 1, 3],
    [33550, 12, 3, doubles([1 / cote, 1 / cote, 0])], [33922, 12, 6, doubles([0, 0, 0, 8, 47, 0])],
    [34735, 3, 16, courts([1, 1, 0, 3, 1024, 0, 1, 2, 1025, 0, 1, 1, 2048, 0, 1, 4326])], [42113, 2, 6, Buffer.from("-9999\0")],
  ];
  b.write("II", 0); b.writeUInt16LE(42, 2); b.writeUInt32LE(8, 4); b.writeUInt16LE(champs.length, 8);
  let fin = 8 + 2 + 12 * champs.length + 4;
  champs.forEach(([etiquette, type, n, v], k) => {
    const o = 10 + 12 * k;
    b.writeUInt16LE(etiquette, o); b.writeUInt16LE(type, o + 2); b.writeUInt32LE(n, o + 4);
    if (typeof v === "number") { b.writeUInt32LE(v, o + 8); return; }
    b.writeUInt32LE(fin, o + 8); v.copy(b, fin); fin += v.length;
  });
  for (const t of rang) for (let k = 0; k < tuile * tuile; k++) b.writeFloatLE(100 + t, tete + t * octetsTuile + 4 * k);
  return b;
}
/** Centre de la tuile `t` de {@link octetsTuiles}, en longitude et latitude. */
export const centreTuile = (t: number): [number, number] => [8 + ((t % 4) * 256 + 128.5) / 1024, 47 - (Math.floor(t / 4) * 256 + 128.5) / 1024];

export type ModeOrigine = "normal" | "panne" | "redirection" | "ignore-plage" | "lent";

/** Origine simulée : dalles, mode de panne, compteur de requêtes. */
export function origineTest() {
  const fichiers = new Map<string, { octets: Buffer; etag: string }>([
    [urlTest("N47E008"), { octets: dalle(8, 47, (c, l) => 400 + c + 2 * l), etag: "\"a1\"" }],
    [urlTest("N47E009"), { octets: dalle(9, 47, () => 900), etag: "\"b1\"" }],
    // Dalle de plusieurs blocs du cache (≈ 1,4 Mo) : lectures concurrentes qui se recouvrent.
    [urlTest("N46E008"), { octets: octetsFixture({ geographique: true, largeur: 600, hauteur: 600, pas: 1 / 600, origine: [8, 47], valeur: (c, l) => 300 + c + l, nodata: -9999 }), etag: "\"c1\"" }],
  ]);
  const etat = { mode: "normal" as ModeOrigine, requetes: 0 };
  const transport: Transport = async (url, init) => {
    etat.requetes++;
    if (etat.mode === "panne") return new Response("erreur", { status: 500 });
    if (etat.mode === "lent") await new Promise((res, rej) => { const t = setTimeout(res, 5000); init.signal.addEventListener("abort", () => { clearTimeout(t); rej(Object.assign(new Error("délai"), { name: "TimeoutError" })); }); });
    if (etat.mode === "redirection") return new Response(null, { status: 302, headers: { location: "https://ailleurs.exemple.test/x.tif" } });
    const f = fichiers.get(url);
    if (!f) return new Response("NoSuchKey", { status: 404 });
    if (etat.mode === "ignore-plage") return new Response(f.octets, { status: 200, headers: { "content-length": String(f.octets.length), etag: f.etag } });
    const [, a, b] = /^bytes=(\d+)-(\d+)$/.exec(init.headers["Range"]!)!.map(Number) as [number, number, number];
    const fin = Math.min(b, f.octets.length - 1);
    return new Response(f.octets.subarray(a, fin + 1), { status: 206, headers: { "content-range": `bytes ${a}-${fin}/${f.octets.length}`, etag: f.etag, "last-modified": "Mon, 09 May 2022 14:26:37 GMT" } });
  };
  return { fichiers, etat, transport };
}
