import { FORMAT_DIAGRAMME, type DefinitionDiagramme, type ResultatAnalytiqueDiagramme, type SourceDiagramme } from "./contrats-diagramme.js";
import { FORMAT_DEMANDE_DIAGRAMME } from "./contrat-diagramme-ce01.js";
import type { Composition } from "./composition.js";

/** B8. Découpage analytique d'un diagramme à sa zone : ce que la page envoie et ce que le serveur contrôle. */
export const METHODE_GDE = { id: "gde-intersection-laea", version: "2" } as const;
const CRS84: ReadonlySet<string> = new Set(["OGC:CRS84", "CRS84", "WGS 84 (CRS84)", "WGS 84 (CRS84, RFC 7946)"]);

/** Repère de calcul d'une source en longitude/latitude, ou `null` si son système n'est pas admis. L'origine du plan
 * local vaut (0,0,0) par définition de la transformation, sans créer une altitude au sol. */
export function spatialDecoupage(crs: string): SourceDiagramme["spatial"] | null {
  if (!CRS84.has(crs) && crs !== "EPSG:4326") return null;
  return { crsSource: crs === "EPSG:4326" ? crs : "OGC:CRS84", unite: "deg",
    ...(crs === "EPSG:4326" ? { transformationZone: { id: "axes-rfc7946", version: "1" } } : {}),
    vertical: { etat: "sans objet" }, repereLocal: { id: "laea-zone", origine: [0, 0, 0],
      axes: ["E", "N", "Z"], unite: "m", transformation: { id: "laea-wgs84-zone", version: "1" } } };
}

export interface EntreeDecoupage {
  readonly zone: { readonly id: string; readonly revision: number };
  /** Carte enregistrée dont les couches sont découpées. */
  readonly origine: { readonly id: string; readonly revision: number };
  readonly carte: Composition;
  readonly masque: DefinitionDiagramme["presentation"]["masque"];
  readonly sources: readonly { readonly coucheId: string; readonly versionId: string; readonly empreinte: string; readonly crs: string }[];
  /** Flèche admise pour une zone circulaire, en mètres ; 0 pour un contour. */
  readonly toleranceM: number;
}

/** Définition d'un calcul à demander, ou d'un diagramme découpé quand le résultat est fourni. */
export function definitionDecoupage(e: EntreeDecoupage, resultat?: ResultatAnalytiqueDiagramme): DefinitionDiagramme | null {
  const sources: SourceDiagramme[] = [];
  for (const { coucheId, versionId, empreinte, crs } of e.sources) {
    const spatial = spatialDecoupage(crs);
    if (!spatial) return null;
    sources.push({ coucheId, versionId, empreinte, analytique: true, spatial });
  }
  return {
    format: FORMAT_DIAGRAMME, id: resultat?.id ?? "decoupage-zone", revision: e.zone.revision, gabarit: { id: "superposition", version: "1" },
    demande: { format: FORMAT_DEMANDE_DIAGRAMME, zone: { zoneId: e.zone.id, revision: e.zone.revision, crsSource: "OGC:CRS84" },
      composition: { carteId: e.origine.id, revision: e.origine.revision }, methode: { ...METHODE_GDE } },
    sources, decoupage: { mode: "zone", tolerance: e.toleranceM, unite: "m" }, disponibilite: { etat: "disponible" },
    resultats: resultat ? [resultat] : [],
    presentation: { carte: e.carte, legende: [], masque: e.masque, projection: "orthographique", espacementM: 0, annotations: [] },
  };
}

/** Réponse du calcul. `coupes` : objets qui dépassent de la zone et dont seule une partie est gardée, par couche. */
export interface DecoupageRendu {
  readonly reference: ResultatAnalytiqueDiagramme;
  readonly resultat: {
    readonly aireZoneM2: number;
    readonly aireCouverteM2: number | null;
    readonly objets: readonly { readonly coucheId: string; readonly code: string; readonly contact: boolean }[];
  };
  readonly coupes: Readonly<Record<string, number>>;
}
