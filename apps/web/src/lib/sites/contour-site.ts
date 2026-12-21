/**
 * Ce que le module apporte au site commun du menu « Sites » (P.118 bis, 21 décembre 2026) : position déclarée, nord,
 * altitude, nom du lieu et, pour GeoData, le contour du site privé actif (KML / KMZ importé, tracé ou zone choisie).
 *
 * Le contour arrive en WGS 84 : il devient la **zone indicative** du site, jamais sa parcelle cadastrale (un KMZ ne porte
 * ni repère cadastral ni surface officielle). Rien n'est inventé : un point, plusieurs polygones ou un anneau au-delà de
 * la borne d'une zone ne donnent aucun contour (le contour déjà enregistré reste) ; un trou intérieur est écarté. Pur.
 */
import type { ContenuSite, ObservationsSite, ZoneIndicative } from "@parcours/domain-model";

/** Ce que le module sait du lieu (champs absents = rien d'écrit). */
export interface EtatModuleSite {
  readonly observations?: Partial<Pick<ObservationsSite, "geographic" | "nord" | "altitudeReference">>;
  readonly lieu?: string;
  /** Contour du site privé actif (GeoData), déjà converti en zone indicative ; `null` ou absent = rien d'écrit. */
  readonly zone?: ZoneIndicative | null;
}

type Position = readonly [number, number] | readonly number[];

/** Site privé GeoData, réduit à ce que le contour demande (types structurels : GeoData ne lit pas le modèle du domaine). */
export interface ContourSitePrive {
  readonly origine: "kml" | "dessin" | "selection" | "emplacement";
  readonly geometrie:
    | { readonly type: "Polygon"; readonly coordinates: readonly (readonly Position[])[] }
    | { readonly type: "MultiPolygon"; readonly coordinates: readonly (readonly (readonly Position[])[])[] }
    | { readonly type: "Point"; readonly coordinates: Position };
}

/** Borne d'un anneau de zone indicative (`validerZone`) : au-delà, le site ne s'enregistrerait pas. */
const SOMMETS_MAX = 2000;

const PROVENANCE: Record<ContourSitePrive["origine"], ZoneIndicative["provenance"] | null> = {
  kml: "import",
  dessin: "dessin",
  // Zone d'étude GeoData reprise comme site : contour importé d'une autre géométrie.
  selection: "import",
  emplacement: null,
};

/** Zone indicative tirée du site privé : l'anneau extérieur d'un seul polygone ; sinon `null`. */
export function zoneDepuisSitePrive(site: ContourSitePrive | null): ZoneIndicative | null {
  if (!site) return null;
  const provenance = PROVENANCE[site.origine];
  const g = site.geometrie;
  const anneau = g.type === "Polygon" ? g.coordinates[0] : g.type === "MultiPolygon" && g.coordinates.length === 1 ? g.coordinates[0]?.[0] : undefined;
  if (!provenance || !anneau || anneau.length < 3 || anneau.length > SOMMETS_MAX) return null;
  const pts = anneau.map((p): [number, number] => [Number(p[0]), Number(p[1])]);
  if (!pts.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) <= 180 && Math.abs(y) <= 90)) return null;
  return { anneau: pts, provenance };
}

/** Contenu du site complété par ce que le module sait ; ce qu'il ne sait pas garde la valeur enregistrée. */
export function fusionnerEtatModule(c: ContenuSite, etat: EtatModuleSite): ContenuSite {
  const o = etat.observations ?? {};
  return {
    ...c,
    fiche: { ...c.fiche, ...(etat.lieu !== undefined && !c.fiche.lieu ? { lieu: etat.lieu } : {}) },
    observations: {
      ...c.observations,
      ...(o.geographic !== undefined ? { geographic: o.geographic } : {}),
      ...(o.nord !== undefined ? { nord: o.nord } : {}),
      ...(o.altitudeReference !== undefined ? { altitudeReference: o.altitudeReference } : {}),
    },
    ...(etat.zone ? { zone: etat.zone } : {}),
  };
}
