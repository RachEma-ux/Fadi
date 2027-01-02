/**
 * Lecture à la demande des versions de terrain « distantes » (fond mondial, TER-09, Issue #381) par l'API : chaque COG
 * distant (adresse unique ou dalle 1° × 1°) est ouvert par geotiff à travers le service `terrain-distant` (cache local,
 * liste fermée, budget), **dans l'emprise demandée seulement**. Mêmes calculs et mêmes métadonnées que pour une version
 * locale : altitude au point (bilinéaire, sinon la cellule), profil, statistiques dans le polygone réel, tuiles
 * d'altitude / pente / ombrage (aperçus pour l'affichage seulement), courbes calculées sur la grille numérique.
 *
 * Toute source distante est en EPSG:4326 (contrôlé par la fiche) : les coordonnées natives sont la longitude et la
 * latitude WGS 84 ; aucune reprojection à la demande. Hors couverture → null (« indisponible ») ; service ou origine
 * injoignable, budget atteint, source modifiée → `ErreurDistante` ; délai dépassé → `ServiceRefuse` 503 « chargement ».
 */
import { fromCustomClient, type GeoTIFF } from "geotiff";
import {
  couleurBande, couleurContinue, type BandesAltitude, courbesDeNiveau, dallesEmprise, empriseDalle, EQUIDISTANCES, espacementMetrique, LIMITES_FOND_MONDIAL, latitudeMercator, memeSource, nomDalle, ombrage,
  couleurOrientation, orientation, PALETTE_ALTITUDE, PALETTE_PENTE, pente, sansValeur, statistiquesZone, verifierEquidistance, zoomMinimalTuiles, type AcquisitionDistante, type EpinglageDistant, type StatistiquesZone,
} from "@parcours/geodata-model";
import { controlerAvantLecture, sortieRefusee } from "../confidentialite.js";
import { sqlIntersection } from "../intersection-sql.js";
import { adresseServiceDistant, ClientServiceDistant, ErreurDistante, TAILLE_BLOC } from "./distant.js";
import { georef, lireFenetreTuilee, ServiceRefuse, valeursDansTiff, type Executeur, type SourceTerrain } from "./services.js";
import { equidistanceExigeeVersion } from "./traitement.js";

export { ErreurDistante };

/** Attend `p` au plus `ms` ; au-delà, « chargement » (503) — la lecture continue et remplit le cache. */
export async function avecDelai<T>(p: Promise<T>, ms: number): Promise<T> {
  let minuterie: NodeJS.Timeout | undefined;
  const delai = new Promise<never>((_, rejeter) => {
    minuterie = setTimeout(() => rejeter(new ServiceRefuse(503, "chargement", "Lecture de la source distante en cours : réessayer dans un instant.")), ms);
  });
  try { return await Promise.race([p, delai]); } finally { clearTimeout(minuterie); }
}

const acq = (s: SourceTerrain): AcquisitionDistante => {
  if (!s.distant) throw new Error("Version locale : aucune lecture distante.");
  return s.distant;
};

// ——— Épinglage par version (traçabilité : une version publiée ne change jamais de contenu en silence) ———

const epingles = new Map<string, EpinglageDistant>();
async function epingler(ex: Executeur, versionId: string, url: string, dalle: string | null, e: EpinglageDistant): Promise<void> {
  const k = `${versionId}|${url}`;
  const vu = epingles.get(k);
  const refus = () => new ErreurDistante("source-modifiee", "La source distante a changé depuis sa première lecture pour cette version (ETag, date ou taille) : valeurs refusées, aucune substitution. Une nouvelle version de catalogue est requise.");
  if (vu) { if (!memeSource(vu, e)) throw refus(); return; }
  await ex.query(
    `INSERT INTO geodata_terrain_sources_distantes (terrain_version_id, url, dalle, etag, last_modified, taille) VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (terrain_version_id, url) DO NOTHING`, [versionId, url, dalle, e.etag, e.lastModified, e.taille]);
  const [r] = (await ex.query<{ etag: string | null; last_modified: string | null; taille: string }>(
    "SELECT etag, last_modified, taille FROM geodata_terrain_sources_distantes WHERE terrain_version_id = $1 AND url = $2", [versionId, url])).rows;
  const pin: EpinglageDistant = { etag: r?.etag ?? null, lastModified: r?.last_modified ?? null, taille: Number(r?.taille ?? -1) };
  if (!memeSource(pin, e)) throw refus();
  epingles.set(k, pin);
}

// ——— Ouverture des COG distants ———

interface Ouvert { readonly tiff: GeoTIFF | null; readonly client: ClientServiceDistant | null; readonly le: number }
const ouverts = new Map<string, Promise<Ouvert>>();
const HORS_COUVERTURE_MS = 3_600_000;

/** Oublie les COG distants ouverts (publication, retour arrière, tests). */
export function oublierDistants(): void {
  ouverts.clear();
  epingles.clear();
}

/**
 * geotiff garde les promesses des blocs demandés par tous les lecteurs d'un même fichier. Chacune est écoutée dès son
 * envoi, pour qu'un échec du service ne reste jamais sans destinataire ; le lecteur reçoit toujours son erreur.
 */
function ecouterLesBlocs(tiff: GeoTIFF): GeoTIFF {
  const source = tiff.source as unknown as { blockRequests: Map<number, Promise<void>>; fetchBlocks(signal?: AbortSignal): void };
  const envoyer = source.fetchBlocks.bind(source);
  source.fetchBlocks = (signal) => {
    envoyer(signal);
    for (const p of source.blockRequests.values()) p.catch(() => undefined);
  };
  return tiff;
}

async function ouvrir(ex: Executeur, s: SourceTerrain, dalle: string | null): Promise<Ouvert> {
  const k = `${s.id}|${dalle ?? "-"}`;
  const deja = ouverts.get(k);
  if (deja) {
    const o = await deja.catch(() => null);
    if (o && (o.tiff || Date.now() - o.le < HORS_COUVERTURE_MS)) return o;
    ouverts.delete(k);
  }
  const base = adresseServiceDistant();
  if (!base) throw new ErreurDistante("indisponible", "Lecture distante non configurée sur ce serveur (service terrain-distant absent) : fond mondial indisponible.");
  if (ouverts.size >= 48) ouverts.delete(ouverts.keys().next().value!);
  const client = new ClientServiceDistant(base, s.cle, dalle, (url, e) => epingler(ex, s.id, url, dalle, e));
  const p = (async (): Promise<Ouvert> => {
    try {
      return { tiff: ecouterLesBlocs(await fromCustomClient(client, { blockSize: TAILLE_BLOC, cacheSize: 64 } as Parameters<typeof fromCustomClient>[1])), client, le: Date.now() };
    } catch (e) {
      const err = client.derniereErreur ?? (e instanceof ErreurDistante ? e : null);
      if (err?.etat === "hors-couverture") return { tiff: null, client: null, le: Date.now() };
      throw err ?? new ErreurDistante("indisponible", `En-tête distant illisible (${(e as Error).message}).`);
    }
  })();
  ouverts.set(k, p);
  p.catch(() => ouverts.delete(k));
  return p;
}

/** Exécute une lecture geotiff sur un COG distant ; null hors couverture ; l'état réel du refus est relu sur le client. */
async function surDalle<T>(ex: Executeur, s: SourceTerrain, dalle: string | null, f: (t: GeoTIFF) => Promise<T>): Promise<T | null> {
  // Contrôles de la requête, faits avant toute ouverture et toute lecture par geotiff.
  const refus = sortieRefusee("terrain-distant");
  if (refus) throw new ErreurDistante("refuse", refus);
  await controlerAvantLecture();
  const o = await ouvrir(ex, s, dalle);
  if (!o.tiff || !o.client) return null;
  const echecsAvant = o.client.echecs;
  try {
    return await f(o.tiff);
  } catch (e) {
    if (e instanceof ServiceRefuse) throw e;
    // Seul un échec survenu pendant cette lecture l'explique ; une autre lecture du même fichier ne l'efface pas.
    const err = o.client.echecs > echecsAvant ? o.client.derniereErreur : null;
    if (err?.etat === "hors-couverture") return null;
    throw err ?? (e instanceof ErreurDistante ? e : new ErreurDistante("indisponible", `Lecture distante en échec (${(e as Error).message}).`));
  }
}

/** Dalles (ou `[null]`) d'une source pour une emprise ; refus motivé au-delà du budget d'une requête. */
function dalles(s: SourceTerrain, emprise: readonly [number, number, number, number], max: number = LIMITES_FOND_MONDIAL.dallesParRequete): (string | null)[] {
  try { return dallesEmprise(acq(s), emprise, max); } catch (e) { throw new ServiceRefuse(413, "trop_grand", (e as Error).message); }
}

const empriseDe = (s: SourceTerrain, dalle: string | null): [number, number, number, number] =>
  dalle === null ? [acq(s).emprise.ouest, acq(s).emprise.sud, acq(s).emprise.est, acq(s).emprise.nord] : empriseDalle(dalle);

// ——— Point et profil ———

/** Valeurs aux points (lon, lat) : bilinéaire si possible, sinon la cellule ; null hors couverture ou NoData. */
export async function valeursDistantes(ex: Executeur, s: SourceTerrain, pts: readonly (readonly [number, number])[]): Promise<({ valeur: number; methode: "bilineaire" | "cellule" } | null)[]> {
  const a = acq(s);
  const groupes = new Map<string, number[]>();
  pts.forEach(([x, y], i) => {
    if (x < a.emprise.ouest || x > a.emprise.est || y < a.emprise.sud || y > a.emprise.nord) return;
    const d = a.dalles === null ? "-" : nomDalle(Math.min(x, 179.999999), Math.min(y, 89.999999));
    groupes.set(d, [...(groupes.get(d) ?? []), i]);
  });
  if (groupes.size > LIMITES_FOND_MONDIAL.dallesParRequete * 4) throw new ServiceRefuse(413, "trop_grand", `Ligne sur ${groupes.size} dalles distantes : au-delà de ${LIMITES_FOND_MONDIAL.dallesParRequete * 4}.`);
  const sortie: ({ valeur: number; methode: "bilineaire" | "cellule" } | null)[] = pts.map(() => null);
  for (const [d, indices] of groupes) {
    const r = await surDalle(ex, s, d === "-" ? null : d, (t) => valeursDansTiff(t, s.nodata, indices.map((i) => pts[i]!), `${s.id}|${d}`));
    if (r) indices.forEach((i, k) => { sortie[i] = r[k] ?? null; });
  }
  return sortie;
}

// ——— Statistiques dans le polygone réel ———

export async function statistiquesDistantes(ex: Executeur, s: SourceTerrain, anneaux: readonly (readonly (readonly [number, number])[])[]): Promise<{ statistiques: StatistiquesZone; surfaceValideM2: number }> {
  const tous = anneaux.flat();
  const e: [number, number, number, number] = [Math.min(...tous.map((p) => p[0])), Math.min(...tous.map((p) => p[1])), Math.max(...tous.map((p) => p[0])), Math.max(...tous.map((p) => p[1]))];
  let zone = 0, n = 0, somme = 0, somme2 = 0, min = Infinity, max = -Infinity, cellules = 0, surfaceValideM2 = 0;
  for (const d of dalles(s, e)) {
    const r = await surDalle(ex, s, d, async (t) => {
      const g = await georef(t, 0);
      const [o, sd, es, nd] = empriseDe(s, d);
      const [x0, y0, x1, y1] = [Math.max(e[0], o), Math.max(e[1], sd), Math.min(e[2], es), Math.min(e[3], nd)];
      if (!(x1 > x0 && y1 > y0)) return null;
      const c0 = Math.floor((x0 - g.ox) / g.rx), c1 = Math.ceil((x1 - g.ox) / g.rx), l0 = Math.floor((y1 - g.oy) / g.ry), l1 = Math.ceil((y0 - g.oy) / g.ry);
      cellules += Math.max(0, c1 - c0) * Math.max(0, l1 - l0);
      if (cellules > LIMITES_FOND_MONDIAL.cellulesStatistiques) throw new ServiceRefuse(413, "trop_grand", `Zone de plus de ${LIMITES_FOND_MONDIAL.cellulesStatistiques} cellules lues à la demande : réduire la zone.`);
      const f = await lireFenetreTuilee(t, `${s.id}|${d ?? "-"}`, 0, c0, l0, c1, l1, LIMITES_FOND_MONDIAL.cellulesStatistiques);
      if (!f) return null;
      const ea = espacementMetrique((y0 + y1) / 2, Math.abs(g.rx), Math.abs(g.ry));
      const pix = anneaux.map((a) => a.map(([x, y]) => [(x - g.ox) / g.rx - f.c0, (y - g.oy) / g.ry - f.l0] as [number, number]));
      // Une cellule appartient à la dalle qui la contient : la fenêtre ne dépasse jamais l'emprise de la dalle.
      const st = statistiquesZone({ largeur: f.largeur, hauteur: f.hauteur, valeurs: f.valeurs, nodata: s.nodata }, pix);
      // Chaque dalle a son pas et sa latitude : la surface s'additionne dalle par dalle (X-219).
      surfaceValideM2 += st.cellulesValides * ea.pasX * ea.pasY;
      return st;
    });
    if (!r) continue;
    zone += r.cellulesZone;
    if (!r.cellulesValides || r.moyenne === null) continue;
    n += r.cellulesValides;
    somme += r.moyenne * r.cellulesValides;
    somme2 += r.cellulesValides * ((r.ecartType ?? 0) ** 2 + r.moyenne ** 2);
    min = Math.min(min, r.min!);
    max = Math.max(max, r.max!);
  }
  if (!n) return { statistiques: { cellulesZone: zone, cellulesValides: 0, min: null, max: null, moyenne: null, ecartType: null }, surfaceValideM2 };
  const moyenne = somme / n;
  return { statistiques: { cellulesZone: zone, cellulesValides: n, min, max, moyenne, ecartType: Math.sqrt(Math.max(0, somme2 / n - moyenne * moyenne)) }, surfaceValideM2 };
}

// ——— Plage de la légende verrouillée ———

/** Plage de la version : plus petit aperçu de l'adresse unique ; null pour une source en dalles (jamais lue en entier). */
export async function plageDistante(ex: Executeur, s: SourceTerrain): Promise<[number, number] | null> {
  if (acq(s).dalles !== null) return null;
  return surDalle(ex, s, null, async (t) => {
    const nb = await t.getImageCount();
    const image = await t.getImage(nb - 1);
    if (image.getWidth() * image.getHeight() > 4_000_000) return null;
    const [v] = (await image.readRasters({ samples: [0] })) as unknown as [ArrayLike<number>];
    let min = Infinity, mx = -Infinity;
    for (let i = 0; i < v.length; i++) { const x = v[i]!; if (sansValeur(x, s.nodata)) continue; if (x < min) min = x; if (x > mx) mx = x; }
    return Number.isFinite(min) ? ([min, mx] as [number, number]) : null;
  });
}

// ——— Tuiles d'image ———

/**
 * Grille d'une fenêtre lon / lat avec son pas métrique à la latitude **réelle de chaque ligne** de la fenêtre (jamais
 * celle de l'emprise de la source : pour GEDTM30, l'emprise est centrée sur 10° N et fausserait pente et ombrage ailleurs).
 */
export function grilleMetrique(f: { readonly oy: number; readonly ry: number; readonly rx: number; readonly l0: number; readonly largeur: number; readonly hauteur: number; readonly valeurs: ArrayLike<number> }, nodata: number | null) {
  const latLigne = (l: number) => f.oy + (f.l0 + l + 0.5) * f.ry;
  const pasY = espacementMetrique(latLigne(f.hauteur / 2), Math.abs(f.rx), Math.abs(f.ry)).pasY;
  return { largeur: f.largeur, hauteur: f.hauteur, valeurs: f.valeurs, nodata, pasX: (l: number) => espacementMetrique(latLigne(l), Math.abs(f.rx), Math.abs(f.ry)).pasX, pasY };
}

interface FenetreDalle { readonly ox: number; readonly oy: number; readonly rx: number; readonly ry: number; readonly c0: number; readonly l0: number; readonly largeur: number; readonly hauteur: number; readonly valeurs: ArrayLike<number>; readonly borne: readonly [number, number, number, number] }

/** Fenêtres des dalles qui recoupent une emprise, au niveau d'aperçu le plus grossier dont le pas reste ≤ `pasDeg`. */
async function fenetres(ex: Executeur, s: SourceTerrain, e: readonly [number, number, number, number], pasDeg: number | null, marge: number, max: number): Promise<FenetreDalle[]> {
  const sortie: FenetreDalle[] = [];
  for (const d of dalles(s, e, max)) {
    const r = await surDalle(ex, s, d, async (t) => {
      const nb = await t.getImageCount();
      let niveau = 0;
      if (pasDeg !== null) for (let i = 1; i < nb; i++) { const gi = await georef(t, i); if (Math.abs(gi.rx) <= pasDeg) niveau = i; }
      const g = await georef(t, niveau);
      const borne = empriseDe(s, d);
      const [x0, y0, x1, y1] = [Math.max(e[0], borne[0]), Math.max(e[1], borne[1]), Math.min(e[2], borne[2]), Math.min(e[3], borne[3])];
      if (!(x1 > x0 && y1 > y0)) return null;
      const f = await lireFenetreTuilee(t, `${s.id}|${d ?? "-"}`, niveau, Math.floor((x0 - g.ox) / g.rx) - marge, Math.floor((y1 - g.oy) / g.ry) - marge, Math.ceil((x1 - g.ox) / g.rx) + marge, Math.ceil((y0 - g.oy) / g.ry) + marge, 16_000_000);
      return f ? { ox: g.ox, oy: g.oy, rx: g.rx, ry: g.ry, c0: f.c0, l0: f.l0, largeur: f.largeur, hauteur: f.hauteur, valeurs: f.valeurs, borne } : null;
    });
    if (r) sortie.push(r);
  }
  return sortie;
}

/**
 * Tuile 256 × 256 (Web Mercator) d'une version distante, en RGBA : null sous le zoom minimal (rien n'est lu). Les valeurs
 * viennent de la grille numérique (ou de ses aperçus pour l'affichage) ; pente et ombrage calculés sur la fenêtre lue.
 */
export async function tuileDistante(ex: Executeur, s: SourceTerrain, style: "altitude" | "pente" | "orientation" | "ombrage", z: number, _x: number, y: number, lonLat: (px: number, py: number) => [number, number], plage: [number, number], penteMin: number | null = null, bandes: BandesAltitude | null = null): Promise<Uint8Array | null> {
  if (z < zoomMinimalTuiles(acq(s))) return null;
  const [o, n] = lonLat(0, 0);
  const [e, sud] = lonLat(256, 256);
  const pasDeg = (e - o) / 256;
  const liste = await fenetres(ex, s, [o, sud, e, n], pasDeg, 2, 9);
  const valeurs = liste.map((f) => {
    if (style === "altitude") return f.valeurs;
    const g = grilleMetrique(f, s.nodata);
    return style === "pente" ? pente(g) : style === "orientation" ? orientation(g, penteMin) : ombrage(g);
  });
  const rgba = new Uint8Array(256 * 256 * 4);
  const ty = (py: number) => latitudeMercator((y + (py + 0.5) / 256) / 2 ** z);
  for (let py = 0; py < 256; py++) {
    const lat = ty(py);
    for (let qx = 0; qx < 256; qx++) {
      const lon = o + ((qx + 0.5) / 256) * (e - o);
      const i = liste.findIndex((f) => lon >= f.borne[0] && lon < f.borne[2] && lat >= f.borne[1] && lat < f.borne[3]);
      if (i < 0) continue;
      const f = liste[i]!;
      const cc = Math.floor((lon - f.ox) / f.rx) - f.c0, ll = Math.floor((lat - f.oy) / f.ry) - f.l0;
      if (cc < 0 || ll < 0 || cc >= f.largeur || ll >= f.hauteur) continue;
      const val = valeurs[i]![ll * f.largeur + cc]!;
      if (sansValeur(val, style === "altitude" ? s.nodata : null)) continue;
      const k = (py * 256 + qx) * 4;
      if (style === "ombrage") { const gris = 1 + Math.round(val * 254); rgba[k] = rgba[k + 1] = rgba[k + 2] = gris; rgba[k + 3] = 255; }
      else if (style === "orientation") rgba.set(couleurOrientation(val), k);
      else rgba.set(bandes ? couleurBande(val, bandes) : couleurContinue(val, plage[0], plage[1], style === "altitude" ? PALETTE_ALTITUDE : PALETTE_PENTE), k);
    }
  }
  return rgba;
}

// ——— Courbes de niveau à la demande ———

/** Équidistance admise pour une version distante : jamais sous le seuil (TER-D17), parmi les équidistances usuelles. */
export async function equidistanceDistante(ex: Executeur, s: SourceTerrain, demandee: number | null): Promise<number> {
  const exigee = await equidistanceExigeeVersion(ex as import("pg").PoolClient, s.id);
  const e = demandee ?? exigee;
  const v = verifierEquidistance(e, exigee);
  if (!v.ok) throw new ServiceRefuse(422, "equidistance_refusee", v.message);
  if (!(EQUIDISTANCES as readonly number[]).includes(e)) throw new ServiceRefuse(422, "equidistance_indisponible", `Équidistance ${e} m non proposée (${EQUIDISTANCES.filter((x) => x >= exigee).join(", ")} m).`);
  return e;
}

/** Équidistances proposées pour une version distante (calculées à la demande), à partir du seuil exigé. */
export const equidistancesDistantes = (exigee: number) => EQUIDISTANCES.filter((e) => e >= exigee);

type Grille = Omit<FenetreDalle, "borne">;

/** Cellules d'une grille réunie, au plus : au-delà, les dalles restent séparées. */
const CELLULES_REUNIES = 16_000_000;

/**
 * Réunit les fenêtres de dalles voisines qui partagent la même grille (même pas, cellules alignées) : les valeurs sont
 * recopiées, jamais rééchantillonnées ; ce qu'aucune dalle ne donne reste sans valeur. Des dalles de pas différents
 * (Copernicus élargit ses cellules vers les pôles) gardent chacune leur grille.
 */
export function reunirFenetres(liste: readonly Grille[]): Grille[] {
  const groupes: Grille[][] = [];
  const decalage = (a: Grille, b: Grille): [number, number] => [(b.ox - a.ox) / a.rx, (b.oy - a.oy) / a.ry];
  const proche = (v: number, w: number) => Math.abs(v - w) < 1e-3;
  for (const f of liste) {
    const g = groupes.find(([a]) => {
      const [dc, dl] = decalage(a!, f);
      // Le pas se compare sur la fenêtre entière : son écart, cellule après cellule, doit rester négligeable.
      return proche((f.rx / a!.rx) * (f.c0 + f.largeur), f.c0 + f.largeur) && proche((f.ry / a!.ry) * (f.l0 + f.hauteur), f.l0 + f.hauteur) && proche(dc, Math.round(dc)) && proche(dl, Math.round(dl));
    });
    if (g) g.push(f); else groupes.push([f]);
  }
  return groupes.flatMap((g) => {
    const [a] = g as [Grille];
    if (g.length === 1) return [a];
    const places = g.map((f) => { const [dc, dl] = decalage(a, f); return { f, c: Math.round(dc) + f.c0, l: Math.round(dl) + f.l0 }; });
    const c0 = Math.min(...places.map((p) => p.c)), l0 = Math.min(...places.map((p) => p.l));
    const largeur = Math.max(...places.map((p) => p.c + p.f.largeur)) - c0, hauteur = Math.max(...places.map((p) => p.l + p.f.hauteur)) - l0;
    if (largeur * hauteur > CELLULES_REUNIES) return g;
    const valeurs = new Float32Array(largeur * hauteur).fill(NaN);
    for (const { f, c, l } of places) for (let i = 0; i < f.hauteur; i++) for (let j = 0; j < f.largeur; j++) valeurs[(l - l0 + i) * largeur + (c - c0 + j)] = f.valeurs[i * f.largeur + j]!;
    return [{ ox: a.ox, oy: a.oy, rx: a.rx, ry: a.ry, c0, l0, largeur, hauteur, valeurs }];
  });
}

/**
 * Courbes d'une tuile (lon, lat), calculées sur la grille numérique **native** ; aucune sous le zoom minimal des courbes.
 * Les dalles voisines de même grille sont réunies avant le calcul : une courbe les traverse d'une seule ligne (GWS-449).
 * Elle s'interrompt toujours aux NoData, à une dalle absente et entre deux dalles de pas différents.
 */
export async function courbesDistantes(ex: Executeur, s: SourceTerrain, z: number, emprise: readonly [number, number, number, number], equidistance: number): Promise<{ altitude: number; maitresse: boolean; lignes: [number, number][][] }[]> {
  return z < LIMITES_FOND_MONDIAL.zoomMinCourbes ? [] : courbesEmprise(ex, s, emprise, equidistance, LIMITES_FOND_MONDIAL.dallesParRequete);
}

async function courbesEmprise(ex: Executeur, s: SourceTerrain, emprise: readonly [number, number, number, number], equidistance: number, max: number): Promise<{ altitude: number; maitresse: boolean; lignes: [number, number][][] }[]> {
  const sortie: { altitude: number; maitresse: boolean; lignes: [number, number][][] }[] = [];
  // Deux cellules de plus autour de la vue : une limite de dalle juste au bord appelle aussi la dalle voisine.
  const { valeur, unite } = s.pasDeclare, a = acq(s).emprise;
  const marge = 2 * (unite === "arcsec" ? valeur / 3600 : unite === "deg" ? valeur : valeur / 111_000);
  const large = [Math.max(a.ouest, emprise[0] - marge), Math.max(a.sud, emprise[1] - marge), Math.min(a.est, emprise[2] + marge), Math.min(a.nord, emprise[3] + marge)] as const;
  if (!(large[2] > large[0] && large[3] > large[1])) return [];
  for (const f of reunirFenetres(await fenetres(ex, s, large, null, 2, max))) {
    for (const k of courbesDeNiveau({ largeur: f.largeur, hauteur: f.hauteur, valeurs: f.valeurs, nodata: s.nodata, pasX: 1, pasY: 1 }, equidistance, 5)) {
      sortie.push({ altitude: k.altitude, maitresse: k.maitresse, lignes: k.lignes.map((l) => l.map(([c, li]) => [f.ox + (f.c0 + c) * f.rx, f.oy + (f.l0 + li) * f.ry] as [number, number])) });
    }
  }
  return sortie;
}

/**
 * Plage d'altitude d'une emprise (légende adaptée à la vue, TER-09) : min et max lus sur l'aperçu dont le pas reste
 * proche de celui d'un écran (≈ 512 cellules de large) ; portée « vue courante », pour la couleur seulement (jamais une
 * statistique de la zone). null si aucune valeur.
 */
export async function plageDistanteEmprise(ex: Executeur, s: SourceTerrain, e: readonly [number, number, number, number]): Promise<[number, number] | null> {
  let min = Infinity, max = -Infinity;
  for (const f of await fenetres(ex, s, e, (e[2] - e[0]) / 512, 0, 9)) {
    for (let i = 0; i < f.valeurs.length; i++) { const v = f.valeurs[i]!; if (sansValeur(v, s.nodata)) continue; if (v < min) min = v; if (v > max) max = v; }
  }
  return Number.isFinite(min) ? [min, max] : null;
}

// ——— Export d'une zone (GWS-448) ———

/** Dalles lues par un export, au plus : autant que pour une tuile de carte. */
const DALLES_EXPORT = 9;

/** Refuse dès la demande une emprise qui toucherait trop de dalles. */
export function verifierDallesExport(s: SourceTerrain, emprise: readonly [number, number, number, number]): void {
  dalles(s, emprise, DALLES_EXPORT);
}

export interface GrilleExport { readonly ouest: number; readonly nord: number; readonly pasX: number; readonly pasY: number; readonly largeur: number; readonly hauteur: number; readonly valeurs: Float32Array; readonly nodata: number }

/**
 * Cellules natives d'une emprise, réunies en une seule grille. Une cellule que la source ne donne pas porte le NoData de la
 * fiche, ou `NaN` si elle n'en déclare aucun : jamais zéro. `null` si aucune cellule n'a de valeur.
 */
export async function grilleExportDistante(ex: Executeur, s: SourceTerrain, emprise: readonly [number, number, number, number]): Promise<GrilleExport | null> {
  const grilles = reunirFenetres(await fenetres(ex, s, emprise, null, 0, DALLES_EXPORT)).filter((g) => {
    for (let i = 0; i < g.valeurs.length; i++) if (!sansValeur(g.valeurs[i]!, s.nodata)) return true;
    return false;
  });
  const [g] = grilles;
  if (!g) return null;
  if (grilles.length > 1) throw new ServiceRefuse(422, "pas_differents", "Dalles de pas différents : une seule grille est impossible sans rééchantillonner.");
  const nodata = s.nodata ?? NaN;
  return {
    ouest: g.ox + g.c0 * g.rx, nord: g.oy + g.l0 * g.ry, pasX: g.rx, pasY: -g.ry, largeur: g.largeur, hauteur: g.hauteur, nodata,
    valeurs: Float32Array.from(g.valeurs, (v) => (sansValeur(v, s.nodata) ? nodata : v)),
  };
}

/** Courbes d'une emprise, coupées à elle par PostGIS et données dans `srid` ; l'équidistance est déjà contrôlée. */
export async function courbesExportDistantes(ex: Executeur, s: SourceTerrain, emprise: readonly [number, number, number, number], equidistance: number, srid: number): Promise<{ altitude: number; maitresse: boolean; lignes: [number, number][][] }[]> {
  const courbes = await courbesEmprise(ex, s, emprise, equidistance, DALLES_EXPORT);
  if (!courbes.length) return [];
  const { rows } = await ex.query<{ altitude: number; maitresse: boolean; geom: string }>(
    `SELECT altitude, maitresse, ST_AsGeoJSON(ST_Transform(g, $6::int), 9) AS geom FROM (
       SELECT (f->>'a')::float8 AS altitude, (f->>'m')::boolean AS maitresse,
              ST_CollectionExtract(${sqlIntersection("c.geom", "ST_MakeEnvelope($2, $3, $4, $5, 4326)")}, 2) AS g
         FROM jsonb_array_elements($1::jsonb) f CROSS JOIN LATERAL (SELECT ST_SetSRID(ST_GeomFromGeoJSON(f->>'g'), 4326) AS geom) c) x WHERE NOT ST_IsEmpty(g) ORDER BY altitude`,
    [JSON.stringify(courbes.map((k) => ({ a: k.altitude, m: k.maitresse, g: { type: "MultiLineString", coordinates: k.lignes } }))), ...emprise, srid]);
  return rows.map((l) => {
    const g = JSON.parse(l.geom) as { type: string; coordinates: unknown };
    return { altitude: l.altitude, maitresse: l.maitresse, lignes: (g.type === "LineString" ? [g.coordinates] : g.coordinates) as [number, number][][] };
  });
}
