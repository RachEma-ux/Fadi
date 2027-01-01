import {
  formatNombre, libelleDistance, libelleSurface, lireDefinitionDiagramme, verifierUsage,
  type Composition, type CoucheComposee, type DefinitionDiagramme,
} from "@parcours/geodata-model";
import { ErreurGeoData, type CarteRecue, type CoucheRecue, type ZoneRecue } from "../client";
import { spatial } from "./preparer-vue-3d";
import { cercleDeZone } from "./zone-cercle";

/**
 * Découpage analytique d'une zone (GDE-L02), demandé depuis Études : ce qui se découpe, la demande envoyée et le résumé
 * par couche. Le serveur garde seul le verdict sur les droits, la zone et le calcul.
 */

export const RACCOURCI_DECOUPAGE = "Alt+Y", LIBELLE_DECOUPAGE = "Découper la zone d'étude";

/** Couche laissée de côté : la carte se découpe sans elle. */
export type MotifEcart = "masque" | "raster" | "filtre" | "droits" | "vide";
/** Couche que le serveur refuse avec toute la carte, même laissée de côté : il faut la retirer d'abord. */
export type MotifBlocage = "inconnue" | "version" | "repere";
/** Couches que la carte dit disponibles et dont la fiche n'est pas encore lue : à lire avant de juger, jamais « indisponibles ». */
export const couchesALire = (carte: Pick<CarteRecue, "composition" | "disponibilite">, couches: ReadonlyMap<string, CoucheRecue>): string[] =>
  carte.composition.couches.map((k) => k.coucheId).filter((id) => !couches.has(id) && carte.disponibilite[id]?.etat === "disponible");
export interface CoucheDuDecoupage { readonly coucheId: string; readonly ecart: MotifEcart | null; readonly blocage: MotifBlocage | null }

function blocage(k: CoucheComposee, c: CoucheRecue | undefined): MotifBlocage | null {
  if (!c) return "inconnue";
  if (c.version.id !== k.versionId) return "version";
  return spatial(c.version.crsSource) ? null : "repere";
}

function ecart(k: CoucheComposee, c: CoucheRecue): MotifEcart | null {
  if (c.typeGeometrie === "raster") return "raster";
  if (!k.visible) return "masque";
  // Le serveur lit la version entière : une couche filtrée à l'écran donnerait un autre chiffre que la carte.
  if (k.filtre) return "filtre";
  if (!verifierUsage(c.version.droits, "stockage").ok || !verifierUsage(c.version.droits, "telechargement").ok) return "droits";
  return c.nombreObjets > 0 ? null : "vide";
}

/** Dans l'ordre de l'écran, du dessus vers le dessous ; une couche écartée est nommée, jamais retirée en silence. */
export function couchesDuDecoupage(carte: Composition, couches: ReadonlyMap<string, CoucheRecue>): CoucheDuDecoupage[] {
  return [...carte.couches].reverse().map(k => {
    const c = couches.get(k.coucheId), bloque = blocage(k, c);
    return { coucheId: k.coucheId, blocage: bloque, ecart: bloque || !c ? null : ecart(k, c) };
  });
}

/** Demande de découpage ; `null` si aucune couche ne se découpe ou si l'une d'elles bloque le calcul. */
export function demandeDecoupageZone(zone: Pick<ZoneRecue, "id" | "revision" | "provenanceDetail">, carte: Composition,
  couches: ReadonlyMap<string, CoucheRecue>, reference: { id: string; revision: number }): DefinitionDiagramme | null {
  const etats = new Map(couchesDuDecoupage(carte, couches).map(c => [c.coucheId, c]));
  if ([...etats.values()].some(c => c.blocage) || [...etats.values()].every(c => c.ecart)) return null;
  return lireDefinitionDiagramme({
    format: "geospatial-diagram/1", id: "decoupage", revision: 1, gabarit: { id: "plan", version: "1" },
    demande: { format: "geospatial-diagram-reference/1", zone: { zoneId: zone.id, revision: zone.revision, crsSource: "OGC:CRS84" },
      composition: { carteId: reference.id, revision: reference.revision }, methode: { id: "gde-intersection-laea", version: "2" } },
    sources: carte.couches.map(k => {
      const { version } = couches.get(k.coucheId)!;
      return { coucheId: k.coucheId, versionId: k.versionId, empreinte: version.empreinte,
        analytique: !etats.get(k.coucheId)!.ecart, spatial: spatial(version.crsSource) };
    }),
    decoupage: { mode: "zone", tolerance: cercleDeZone(zone)?.toleranceM ?? 0, unite: "m" }, disponibilite: { etat: "disponible" }, resultats: [],
    presentation: { carte, legende: [], masque: null, projection: "orthographique", espacementM: 0, annotations: [] },
  });
}

export interface ResultatDecoupage {
  readonly aireZoneM2: number;
  /** `null` : aucune géométrie de surface dans les couches découpées, non évaluée. */
  readonly aireCouverteM2: number | null;
  readonly cercle: { readonly segments: number; readonly flecheM: number } | null;
  readonly methode: { readonly id: string; readonly version: string };
  readonly sources: readonly { readonly coucheId: string; readonly type: string; readonly licence: string; readonly attribution: string }[];
  readonly objetsNonExamines?: number;
  readonly objets: readonly { readonly coucheId: string; readonly contact: boolean; readonly aireM2: number | null; readonly longueurM: number | null }[];
}
/** `null` : la couche n'a rien de cette nature, « sans objet » ; zéro reste un vrai zéro. */
export interface LigneDecoupage { readonly coucheId: string; readonly objets: number; readonly aireM2: number | null; readonly longueurM: number | null }

/** Un objet qui touche seulement le bord n'est pas dans la zone : il est compté à part. */
export function resumerDecoupage(r: ResultatDecoupage, ordre: readonly string[]): { lignes: LigneDecoupage[]; contacts: number; part: number | null } {
  const lignes = ordre.flatMap(coucheId => {
    const source = r.sources.find(s => s.coucheId === coucheId);
    if (!source) return [];
    const objets = r.objets.filter(o => o.coucheId === coucheId && !o.contact);
    const total = (valeurs: (number | null)[], nature: string) => {
      const lues = valeurs.filter(v => v !== null);
      return lues.length || source.type === nature ? lues.reduce((s, v) => s + v, 0) : null;
    };
    return [{ coucheId, objets: objets.length, aireM2: total(objets.map(o => o.aireM2), "polygone"), longueurM: total(objets.map(o => o.longueurM), "ligne") }];
  });
  return { lignes, contacts: r.objets.filter(o => o.contact).length,
    part: r.aireCouverteM2 === null || !(r.aireZoneM2 > 0) ? null : r.aireCouverteM2 / r.aireZoneM2 };
}

/** Une valeur trop petite pour l'arrondi le dit : elle ne s'affiche jamais comme un zéro. */
export const surfaceLue = (m2: number) => m2 > 0 && m2 < 0.5 ? "moins de 1 m²" : libelleSurface(m2);
export const longueurLue = (m: number) => m > 0 && m < 0.5 ? "moins de 1 m" : libelleDistance(m);
export const partLue = (part: number) => part > 0 && part < 0.0005 ? "moins de 0,1 %" : `${formatNombre(part * 100, 1)} %`;

export type EchecDecoupage = "delai" | "budget" | "geometrie" | "indisponible" | "conflit" | "reseau" | "refus" | "panne";
export function echecDecoupage(e: unknown): EchecDecoupage {
  if (!(e instanceof ErreurGeoData)) return "panne";
  if (e.statut === 0) return "reseau";
  if (e.code === "delai") return "delai";
  if (e.statut === 422) return e.corps["motif"] === "budget" || e.corps["motif"] === "geometrie" ? e.corps["motif"] : "refus";
  if (e.statut === 404) return "indisponible";
  return e.statut === 409 ? "conflit" : "panne";
}
