/**
 * Ce que le module apporte au site commun du menu « Sites » (P.118 bis, 21 décembre 2026) : position déclarée, nord,
 * altitude, nom du lieu et, pour GeoData, le contour du site privé actif (KML / KMZ importé, tracé ou zone choisie).
 *
 * Le contour arrive en WGS 84 : il devient la **zone indicative** du site, jamais sa parcelle cadastrale (un KMZ ne porte
 * ni repère cadastral ni surface officielle). Rien n'est inventé : un point, plusieurs polygones ou un anneau au-delà de
 * la borne d'une zone ne donnent aucun contour (le contour déjà enregistré reste). Pur.
 *
 * Revue G2 (21 décembre 2026) : les trous du contour sont gardés (la surface en tient compte) ; s'ils dépassent la borne
 * de la zone ou sont invalides, la zone le dit (`trousNonPortes`) et sa surface reste non évaluée. La zone garde aussi
 * sa source : nature du site privé (KML, tracé, sélection), son identifiant et sa révision.
 */
import { positionsAnneauFerme, positionsZoneFermee, SOMMETS_ZONE_MAX, type ContenuSite, type ObservationsSite, type ZoneIndicative } from "@parcours/domain-model";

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
  /** Identifiant et révision du site privé (rendus par l'API GeoData) : la source de la zone. */
  readonly id?: string;
  readonly revision?: number;
  readonly origine: "kml" | "dessin" | "selection" | "emplacement";
  readonly geometrie:
    | { readonly type: "Polygon"; readonly coordinates: readonly (readonly Position[])[] }
    | { readonly type: "MultiPolygon"; readonly coordinates: readonly (readonly (readonly Position[])[])[] }
    | { readonly type: "Point"; readonly coordinates: Position };
}

/** Borne d'une zone indicative (`validerZone`) : au-delà, le site ne s'enregistrerait pas. */
const SOMMETS_MAX = SOMMETS_ZONE_MAX;

const PROVENANCE: Record<ContourSitePrive["origine"], ZoneIndicative["provenance"] | null> = {
  kml: "import",
  dessin: "dessin",
  // Zone d'étude GeoData reprise comme site : contour importé d'une autre géométrie.
  selection: "import",
  emplacement: null,
};

const enPoints = (a: readonly Position[]) => a.map((p): [number, number] => [Number(p[0]), Number(p[1])]);
const anneauValide = (pts: readonly (readonly [number, number])[]) =>
  pts.length >= 3 && positionsAnneauFerme(pts) <= SOMMETS_MAX && pts.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) <= 180 && Math.abs(y) <= 90);

/** Zone indicative tirée du site privé : un seul polygone, ses trous compris, et sa source ; sinon `null`. */
export function zoneDepuisSitePrive(site: ContourSitePrive | null): ZoneIndicative | null {
  if (!site) return null;
  const provenance = PROVENANCE[site.origine];
  const g = site.geometrie;
  const anneaux = g.type === "Polygon" ? g.coordinates : g.type === "MultiPolygon" && g.coordinates.length === 1 ? g.coordinates[0] : undefined;
  if (!provenance || !anneaux?.[0]) return null;
  const pts = enPoints(anneaux[0]);
  if (!anneauValide(pts)) return null;
  // Trous : gardés tant que la zone peut les porter ; sinon écartés, et la zone le dit (surface non évaluée).
  const trous = anneaux.slice(1).map(enPoints);
  const portes = trous.every(anneauValide) && positionsZoneFermee(pts, trous) <= SOMMETS_MAX;
  const source = site.origine === "emplacement" ? null : {
    genre: site.origine,
    ...(typeof site.id === "string" && Number.isInteger(site.revision) ? { id: site.id, revision: site.revision! } : {}),
  };
  return {
    anneau: pts,
    ...(trous.length && portes ? { trous } : {}),
    ...(trous.length && !portes ? { trousNonPortes: true as const } : {}),
    provenance,
    ...(source ? { source } : {}),
  };
}

/** Contenu du site complété par ce que le module sait ; ce qu'il ne sait pas garde la valeur enregistrée. */
export function fusionnerEtatModule<C extends Pick<ContenuSite, "fiche" | "observations" | "zone">>(c: C, etat: EtatModuleSite): C {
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
