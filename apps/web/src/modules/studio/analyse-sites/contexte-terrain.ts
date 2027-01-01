import { polygonArea, type Point2 } from "@parcours/core-geometry";
import {
  validerGeometrieSite,
  type PointProfil,
  type ProduitTerrain,
  type Profil,
  type ReferenceVerticale,
} from "@parcours/geodata-model";
import type { SiteOuvert } from "../../../lib/sites/client";

export const rolesZones = ["zone-etude", "contexte", "comparaison"] as const;
export type RoleZone = typeof rolesZones[number];

export interface ZoneGeoData {
  id: string;
  revision: number;
  /** Révision du dernier changement de contour ; absente d'un serveur plus ancien. */
  revisionContour?: number;
  nom: string;
  nature: "zone" | "annotation";
  etat: "active" | "archivee";
  crs: string;
  provenance: string;
  provenanceDetail: string | null;
  avertissement: string;
  geometrie: { type: string; coordinates: unknown };
  aireM2: number | null;
}

export function lireZone(zone: ZoneGeoData, role: RoleZone) {
  if (zone.nature !== "zone" || zone.etat !== "active" || zone.crs !== "EPSG:4326") return null;
  const validation = validerGeometrieSite({ ...zone.geometrie, repere: "geographic" }, "selection");
  if (!validation.ok || validation.geometrie.type === "Point") return null;
  return {
    id: zone.id,
    revision: zone.revision,
    nom: zone.nom,
    role,
    crs: zone.crs,
    provenance: zone.provenance,
    provenanceDetail: zone.provenanceDetail,
    avertissement: zone.avertissement,
    geometrie: validation.geometrie,
    aireEllipsoidaleM2: zone.aireM2,
  };
}

export function surfacesParcelle(site: Pick<SiteOuvert, "id" | "revision" | "parcelle" | "position">) {
  const parcelle = site.parcelle;
  if (!parcelle) return null;
  const origine = parcelle.vertices[0];
  // Sites établit cette position en convertissant tous les sommets du contour avec son CRS déclaré.
  const qualifiee = site.position?.hypothese === false && parcelle.units === "m" && parcelle.crs.trim().length > 0;
  let mesureeM2: number | null = null;
  if (qualifiee && origine && parcelle.vertices.length >= 3) {
    const contour = parcelle.vertices.map(([x, y]): Point2 => [x - origine[0], y - origine[1]]);
    const aire = polygonArea(contour);
    if (Number.isFinite(aire) && aire > 0) mesureeM2 = aire;
  }
  return {
    id: site.id, revision: site.revision, crs: parcelle.crs, unite: parcelle.units,
    source: parcelle.sourceFile, referenceM2: parcelle.officialArea, mesureeM2, qualifiee,
  };
}

export interface Transect {
  ligne: readonly [Point2, Point2];
  pas: number;
}

export function lireTransect(donnees: FormData): Transect | null {
  const nombre = (champ: string) => {
    const brut = donnees.get(champ);
    return typeof brut === "string" && brut.trim() !== "" ? Number(brut) : NaN;
  };
  const lonA = nombre("lonA"), latA = nombre("latA"), lonB = nombre("lonB"), latB = nombre("latB");
  const pas = nombre("pas");
  if (![lonA, latA, lonB, latB, pas].every(Number.isFinite) || Math.abs(lonA) > 180 || Math.abs(lonB) > 180 ||
      Math.abs(latA) > 90 || Math.abs(latB) > 90 || pas < 0.05 || pas > 10_000 ||
      (lonA === lonB && latA === latB)) return null;
  return { ligne: [[lonA, latA], [lonB, latB]], pas };
}

interface SourceProfilTerrain {
  versionId: string;
  titre: string;
  produit: ProduitTerrain;
  attribution: string;
  etiquette?: string;
  pas: { metres: number };
  referenceVerticale: ReferenceVerticale;
}

export interface ProfilTerrainRecu extends Pick<Profil, "transitions" | "lacunes"> {
  points: readonly (Omit<PointProfil, "x" | "y"> & { lon: number; lat: number })[];
  sources: readonly SourceProfilTerrain[];
  referencesEcartees: readonly string[];
  chainage: string;
}

function memeDatum(a?: ReferenceVerticale, b?: ReferenceVerticale): boolean {
  if (a?.statut !== "declaree" || b?.statut !== "declaree") return false;
  if (a.code || b.code) return Boolean(a.code) && a.code === b.code;
  return Boolean(a.libelle) && a.libelle === b.libelle;
}

export function qualifierProfilTerrain(profil: ProfilTerrainRecu) {
  const sourcesMnt = new Map(profil.sources.filter(source => source.produit === "MNT")
    .map(source => [source.versionId, source] as const));
  const points = profil.points.map(point => {
    const version = point.source === null ? null : sourcesMnt.get(point.source) ?? null;
    const altitude = version && point.altitude !== null && Number.isFinite(point.altitude) ? point.altitude : null;
    return { ...point, version, altitude };
  });
  return {
    ...profil,
    points: points.map((point, index) => {
      const precedent = points[index - 1];
      if (!precedent || point.altitude === null || precedent.altitude === null ||
          !memeDatum(precedent.version?.referenceVerticale, point.version?.referenceVerticale)) {
        return { ...point, pente: null };
      }
      const longueur = point.chainage - precedent.chainage;
      const pente = longueur > 0 && Number.isFinite(longueur)
        ? 100 * ((point.altitude - precedent.altitude) / longueur) : null;
      return { ...point, pente: pente !== null && Number.isFinite(pente) ? pente : null };
    }),
  };
}
