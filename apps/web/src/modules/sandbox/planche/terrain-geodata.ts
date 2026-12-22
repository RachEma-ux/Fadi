/**
 * Terrain du site (cas 4, lot C3, étape 1) : lecture des services de terrain publiés par GeoData, sur la session du compte,
 * sans import du module GeoData (adresses écrites en toutes lettres) et sans rien y modifier.
 * - `POST /geodata/api/terrain/profil` : un profil par rang de la grille (points WGS 84, altitude ou `null`, source) ;
 * - `GET /geodata/api/terrain/point` : altitude au point pointé hors du terrain chargé.
 */
import type { PointTerrainLu, ProduitTerrainSite, SourceTerrainLue } from "@parcours/sandbox-planche-model";

export const ADRESSE_TERRAIN_GEODATA = "/geodata/api/terrain";

/**
 * Erreur d'un appel : `code` lisible par l'interface (réseau, compte, fermé, trop grand, demande, conflit, serveur). Un
 * 409 garde son corps (`corps`) : motif et état recompté par GeoData (jeu de contexte, T12-6).
 */
export type CodeErreurTerrain = "reseau" | "compte" | "ferme" | "trop-grand" | "demande" | "conflit" | "serveur";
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

/** Un profil de GeoData entre deux points WGS 84, au pas demandé. */
export async function lireProfil(ligne: readonly (readonly [number, number])[], pas: number, produit: ProduitTerrainSite): Promise<ReturnType<typeof lireProfilTerrain>> {
  return lireProfilTerrain(await appel(`${ADRESSE_TERRAIN_GEODATA}/profil`, { method: "POST", body: JSON.stringify({ ligne, pas, produit }) }));
}

/** Tous les rangs d'une grille, quatre requêtes à la fois ; `progression` reçoit le nombre de rangs lus. */
export async function lireRangs(lignes: readonly (readonly (readonly [number, number])[])[], pas: number, produit: ProduitTerrainSite, progression?: (n: number) => void): Promise<{ readonly rangs: (readonly PointTerrainLu[])[]; readonly sources: readonly SourceTerrainLue[] }> {
  const rangs: (readonly PointTerrainLu[])[] = new Array(lignes.length);
  const sources = new Map<string, SourceTerrainLue>();
  let suivant = 0;
  let lus = 0;
  const ouvrier = async () => {
    while (suivant < lignes.length) {
      const i = suivant++;
      const p = await lireProfil(lignes[i]!, pas, produit);
      rangs[i] = p.points;
      for (const s of p.sources) sources.set(s.versionId, s);
      progression?.(++lus);
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, lignes.length) }, ouvrier));
  return { rangs, sources: [...sources.values()] };
}

/** Altitude de GeoData au point (WGS 84), avec sa source ; `altitude: null` hors couverture (jamais estimée). */
export async function lireAltitudeGeoData(lon: number, lat: number, produit: ProduitTerrainSite): Promise<{ readonly altitude: number | null; readonly source: SourceTerrainLue | null; readonly motif: string | null }> {
  const r = (await appel(`${ADRESSE_TERRAIN_GEODATA}/point?lon=${encodeURIComponent(String(lon))}&lat=${encodeURIComponent(String(lat))}&produit=${produit}`)) as Record<string, unknown>;
  const s = r["source"];
  return { altitude: nombre(r["altitude"]), source: typeof s === "object" && s !== null && typeof (s as { versionId?: unknown }).versionId === "string" ? (s as SourceTerrainLue) : null, motif: typeof r["motif"] === "string" ? r["motif"] : null };
}
