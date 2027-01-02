/**
 * Terrain du site (cas 4, lot C3, étape 1) : lecture des services de terrain publiés par GeoData, sur la session du compte,
 * sans import du module GeoData (adresses écrites en toutes lettres) et sans rien y modifier.
 * - `POST /geodata/api/terrain/profil` : un profil par rang de la grille (points WGS 84, altitude ou `null`, source) ;
 * - `POST /geodata/api/terrain/point` : altitude au point pointé hors du terrain chargé (la position ne part pas dans l'adresse).
 */
import type { PointTerrainLu, ProduitTerrainSite, SourceTerrainLue } from "@parcours/sandbox-planche-model";

export const ADRESSE_TERRAIN_GEODATA = "/geodata/api/terrain";

/**
 * Erreur d'un appel : `code` lisible par l'interface (réseau, compte, fermé, trop grand, demande, conflit, serveur). Un
 * 409 garde son corps (`corps`) : motif et état recompté par GeoData (jeu de contexte, T12-6).
 */
export type CodeErreurTerrain = "reseau" | "compte" | "ferme" | "trop-grand" | "demande" | "conflit" | "serveur" | "droits";
export class ErreurTerrainGeoData extends Error {
  constructor(readonly code: CodeErreurTerrain, readonly corps: unknown = null) {
    super(`Terrain GeoData : ${code}`);
  }
}

export async function appel(adresse: string, init?: RequestInit): Promise<unknown> {
  let r: Response;
  try {
    r = await fetch(adresse, { credentials: "include", ...init, headers: { Accept: "application/json", ...(init?.body ? { "Content-Type": "application/json" } : {}) } });
  } catch {
    throw new ErreurTerrainGeoData("reseau");
  }
  if (r.status === 401) throw new ErreurTerrainGeoData("compte");
  // Usage refusé par GeoData pour la version (export, téléchargement…) : refus de droits, pas une panne.
  if (r.status === 403) throw new ErreurTerrainGeoData("droits");
  if (r.status === 404 || r.status === 503) throw new ErreurTerrainGeoData("ferme");
  if (r.status === 413) throw new ErreurTerrainGeoData("trop-grand");
  if (r.status === 400) throw new ErreurTerrainGeoData("demande");
  if (r.status === 409) throw new ErreurTerrainGeoData("conflit", await r.json().catch(() => null));
  if (!r.ok) throw new ErreurTerrainGeoData("serveur");
  return r.json();
}

const nombre = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Profil relu : seuls les champs attendus sont gardés ; un point illisible devient une lacune. */
export function lireProfilTerrain(v: unknown): { readonly points: readonly PointTerrainLu[]; readonly sources: readonly SourceTerrainLue[] } {
  const r = (typeof v === "object" && v !== null ? v : {}) as { points?: unknown; sources?: unknown };
  const points = (Array.isArray(r.points) ? r.points : []).flatMap((p): PointTerrainLu[] => {
    const q = (typeof p === "object" && p !== null ? p : {}) as Record<string, unknown>;
    const lon = nombre(q["lon"]);
    const lat = nombre(q["lat"]);
    if (lon === null || lat === null) return [];
    return [{ lon, lat, altitude: nombre(q["altitude"]), source: typeof q["source"] === "string" ? q["source"] : null, interpolee: q["interpolee"] === true }];
  });
  const sources = (Array.isArray(r.sources) ? r.sources : []).filter((s): s is SourceTerrainLue => typeof s === "object" && s !== null && typeof (s as { versionId?: unknown }).versionId === "string");
  return { points, sources };
}

interface VersionProfilTerrain { versionId: string; empreinte: string }
interface ControleProfil {
  versionDuProfil(jeu: { versionId: string; empreinte?: string | null }): VersionProfilTerrain;
  verifierRecuProfil(reponse: unknown, version: VersionProfilTerrain, produit: string): void;
}

export function relireTerrainK1(demande: unknown, signal: AbortSignal) {
  return appel(`${ADRESSE_TERRAIN_GEODATA}/k1`, { method: "POST", signal, cache: "no-store", body: JSON.stringify(demande) });
}

/** G21-b : contours d'une couche du contexte K1, à l'emprise du site, relus avec leurs six usages. */
export function relireContoursK1(demande: unknown, signal: AbortSignal) {
  return appel(`${ADRESSE_TERRAIN_GEODATA}/k1/contours`, { method: "POST", signal, cache: "no-store", body: JSON.stringify(demande) });
}

/** Un profil de GeoData entre deux points WGS 84, au pas demandé. */
export async function lireProfil(controleProfil: ControleProfil, ligne: readonly (readonly [number, number])[], pas: number, produit: ProduitTerrainSite, version: VersionProfilTerrain | null, signal: AbortSignal): Promise<ReturnType<typeof lireProfilTerrain>> {
  const lecture = await appel(`${ADRESSE_TERRAIN_GEODATA}/profil`, { method: "POST", signal, cache: "no-store", body: JSON.stringify({ ligne, pas, produit, ...version }) });
  if (version) controleProfil.verifierRecuProfil(lecture, version, produit);
  return lireProfilTerrain(lecture);
}

/**
 * Tous les rangs d'une grille, quatre requêtes à la fois ; `progression` reçoit le nombre de rangs lus. Une version locale
 * empreinte est imposée à chaque rang et son reçu vérifié ; sans elle (fond mondial lu à la demande), la lecture reste celle
 * de GeoData, avec ses sources, sans reçu.
 */
export async function lireRangs(controleProfil: ControleProfil, lignes: readonly (readonly (readonly [number, number])[])[], pas: number, produit: ProduitTerrainSite, progression?: (n: number) => void, versionAffichee?: string): Promise<{ readonly rangs: (readonly PointTerrainLu[])[]; readonly sources: readonly SourceTerrainLue[] }> {
  const coins = lignes.flat();
  const x = coins.map(p => p[0]), y = coins.map(p => p[1]);
  const zone = { produit, ouest: Math.min(...x), est: Math.max(...x), sud: Math.min(...y), nord: Math.max(...y) };
  const { jeux } = await appel(`${ADRESSE_TERRAIN_GEODATA}/jeux`, { method: "POST", cache: "no-store", body: JSON.stringify(zone) }) as {
    jeux: { versionId: string; empreinte?: string | null; pas: { metres: number } }[] };
  const jeu = jeux.filter(j => j.empreinte && (!versionAffichee || j.versionId === versionAffichee)).sort((a,b) => a.pas.metres-b.pas.metres || a.versionId.localeCompare(b.versionId))[0];
  const version = jeu ? controleProfil.versionDuProfil(jeu) : null;
  const rangs: (readonly PointTerrainLu[])[] = new Array(lignes.length);
  const sources = new Map<string, SourceTerrainLue>();
  const controle = new AbortController();
  let suivant = 0;
  let lus = 0;
  const ouvrier = async () => {
    while (!controle.signal.aborted && suivant < lignes.length) {
      const i = suivant++;
      const p = await lireProfil(controleProfil, lignes[i]!, pas, produit, version, controle.signal);
      rangs[i] = p.points;
      for (const s of p.sources) sources.set(s.versionId, s);
      progression?.(++lus);
    }
  };
  try {
    await Promise.all(Array.from({ length: Math.min(4, lignes.length) }, ouvrier));
  } catch (erreur) {
    controle.abort();
    throw erreur;
  }
  return { rangs, sources: [...sources.values()] };
}

/** Altitude de GeoData au point (WGS 84), avec sa source ; `altitude: null` hors couverture (jamais estimée). */
export async function lireAltitudeGeoData(lon: number, lat: number, produit: ProduitTerrainSite): Promise<{ readonly altitude: number | null; readonly source: SourceTerrainLue | null; readonly motif: string | null }> {
  const r = (await appel(`${ADRESSE_TERRAIN_GEODATA}/point`, { method: "POST", cache: "no-store", body: JSON.stringify({ lon, lat, produit }) })) as Record<string, unknown>;
  const s = r["source"];
  return { altitude: nombre(r["altitude"]), source: typeof s === "object" && s !== null && typeof (s as { versionId?: unknown }).versionId === "string" ? (s as SourceTerrainLue) : null, motif: typeof r["motif"] === "string" ? r["motif"] : null };
}
