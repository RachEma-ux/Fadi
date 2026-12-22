/**
 * IFC-GEO : géoréférencement de l'export IFC, tel que le panneau le dit. Le point de base déclaré dans la Planche prime ;
 * à défaut, il est tiré du site rattaché, et chaque empêchement a son motif (nord non évalué, projection impossible).
 */
import { modifierAnnotations, pointDeBaseDepuisSite, pointsAProjeterSite, desaccordVertical, systemeVerticalPlanche, texteAltitudeZero, texteCoordonnee, type AltitudeZero, type EmpechementSiteIfc, type Emplacement, type GeoreferencementIfc, type Modele, type PointDeBase, type QualiteAltitude, type StatutValeur, SYSTEME_VERTICAL_MAX } from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import type { EtatZero } from "./historique";
import type { projeterVersSysteme } from "./projections-client";

export type GeorefSite =
  | { readonly etat: "sans-site" | "calcul" | "nord-non-evalue" | "projection-impossible" | "position-non-transmise" }
  | { readonly etat: "pret"; readonly point: PointDeBase; readonly echelle: number };

/**
 * Nord réellement évalué : différent du 0° par défaut, ou accompagné d'un statut, ou déclaré à 0° par le site rattaché.
 * Un 0° sans statut ne se distingue pas du défaut : il reste « non évalué ».
 */
export const nordEstEvalue = (e: Emplacement | null, nordDuSite: { readonly valeur: number } | null | undefined): boolean =>
  e !== null && (e.nord !== 0 || e.nordStatut !== undefined || nordDuSite?.valeur === 0);

/** Invité d'une session : sans point de base dans le dessin partagé, la position n'est pas transmise ; l'export le dit. */
export const georefEnSession = (g: GeorefSite, invite: boolean): GeorefSite => (invite && g.etat === "sans-site" ? { etat: "position-non-transmise" } : g);

const EMPECHEMENTS: Partial<Record<GeorefSite["etat"], EmpechementSiteIfc>> = { calcul: "georef-calcul", "nord-non-evalue": "nord-non-evalue", "projection-impossible": "projection-impossible", "position-non-transmise": "position-non-transmise" };
/** Option du contrôle avant émission : ce qui empêche de tirer la position du site. */
export const empechementDuSite = (g: GeorefSite): { readonly empechementSite?: EmpechementSiteIfc } => {
  const empechementSite = EMPECHEMENTS[g.etat];
  return empechementSite ? { empechementSite } : {};
};

/** Géoréférencement tiré du site ; aucune erreur n'est tue, elle devient un état que l'interface montre. */
export async function georefDuSite(e: Emplacement | null, nordEvalue: boolean, systeme: string, projeter: typeof projeterVersSysteme): Promise<GeorefSite> {
  if (!e || !systeme) return { etat: "sans-site" };
  if (!nordEvalue) return { etat: "nord-non-evalue" };
  try {
    const r = await projeter(systeme, null, pointsAProjeterSite(e));
    const p = pointDeBaseDepuisSite(e, nordEvalue, systeme, r.points);
    return p ? { etat: "pret", ...p } : { etat: "projection-impossible" };
  } catch {
    return { etat: "projection-impossible" };
  }
}

/** Hauteur, système vertical et statut, dits ensemble ; ce qui manque est dit. */
const texteHauteur = (h: number, vertical: string, statut: StatutValeur | null, separateur: "," | "."): string =>
  `${texteAltitudeZero(h, separateur).replace(/ (?=m$)/, "\u00a0")} (${vertical || t("planche.l5.zero.sans-systeme")}, ${t(`planche.statut-valeur.altitude.${statut ?? "non-precise"}`)})`;
export const texteHauteurIfc = (g: GeoreferencementIfc, separateur: "," | "."): string =>
  g.h === null ? (g.hSansUnite === undefined ? t("planche.l5.zero.non-declare") : t("planche.ifc.import.h-sans-unite", { valeur: String(g.hSansUnite).replace(".", separateur) })) : texteHauteur(g.h, g.systemeVertical.trim(), g.statutAltitude, separateur);

/**
 * Point de base posé par un import : son système vertical qualifie l'altitude du fichier, pas une autre. Le ±0,00 du projet
 * encore vide reprend altitude, système et statut du fichier ensemble ; déclaré (ou figé par une session), il est gardé et
 * le point s'aligne sur son système. `ecarte` : le fichier disait autre chose, à annoncer.
 */
export function reprendreZeroIfc(m: Modele, g: GeoreferencementIfc, zero: EtatZero, fige: boolean): { readonly modele: Modele; readonly zero: (EtatZero & { readonly altitudeQualite: QualiteAltitude }) | null; readonly ecarte: boolean } {
  const duFichier = g.systemeVertical.trim().slice(0, SYSTEME_VERTICAL_MAX);
  const repris = !fige && zero.altitudeRef === null && g.h !== null ? { altitudeRef: g.h, altitudeQualite: { systemeVertical: duFichier, statut: g.statutAltitude } } : null;
  const vertical = (repris ?? zero).altitudeQualite?.systemeVertical ?? "";
  const modele = modifierAnnotations(m, (a) => {
    const { systemeVertical: _duFichier, ...point } = a.reglages!.pointDeBase!;
    a.reglages = { ...a.reglages!, pointDeBase: { ...point, ...(vertical ? { systemeVertical: vertical } : {}) } };
  }).modele;
  return { modele, zero: repris, ecarte: !repris && g.h !== null && (g.h !== zero.altitudeRef || duFichier !== vertical) };
}

export interface SiteGeoref {
  readonly nom: string;
  readonly systeme: string;
  readonly georef: GeorefSite;
  /** Statut du nord de l'emplacement ; `null` = non précisé. */
  readonly statutNord: StatutValeur | null;
}

/** Valeurs du géoréférencement, ou motif s'il est impossible. */
export function texteGeorefIfc(declare: PointDeBase | null, altitude: AltitudeZero, site: SiteGeoref, separateur: "," | "."): { readonly possible: boolean; readonly texte: string } {
  const non = (texte: string) => ({ possible: false, texte });
  const nombre = (x: number) => texteCoordonnee(x, separateur);
  const { nom, systeme, georef } = site;
  if (!declare) {
    if (georef.etat === "sans-site") return non(t("planche.ifc.georef.sans-point"));
    if (georef.etat === "position-non-transmise") return non(t("planche.ifc.controle.position-non-transmise"));
    if (georef.etat === "calcul") return non(t("planche.ifc.georef.site-calcul", { site: nom }));
    if (georef.etat === "nord-non-evalue") return non(t("planche.ifc.georef.site-sans-nord", { site: nom }));
    if (georef.etat !== "pret") return non(t("planche.ifc.georef.site-projection", { site: nom, systeme }));
  }
  const vertical = systemeVerticalPlanche(altitude, declare);
  const desaccord = desaccordVertical(altitude, declare);
  if (altitude.h === null) return non(declare ? t("planche.ifc.georef.sans-reference") : t("planche.ifc.georef.site-sans-altitude", { site: nom }));
  if (desaccord) return non(t("planche.ifc.georef.vertical-desaccord", desaccord));
  if (!vertical) return non(t("planche.ifc.georef.sans-vertical"));
  const h = texteHauteur(altitude.h, vertical, altitude.statut, separateur);
  const angle = (x: number, statut: StatutValeur | null) => `${String(Math.round(x * 1000) / 1000).replace(".", separateur)}° (${t(`planche.statut-valeur.nord.${statut ?? "non-precise"}`)})`;
  if (declare) return { possible: true, texte: t("planche.ifc.georef.valeurs", { systeme: declare.systeme, e: nombre(declare.e), n: nombre(declare.n), h, rotation: angle(declare.rotation, declare.rotationStatut ?? null) }) };
  const { point } = georef as Extract<GeorefSite, { etat: "pret" }>;
  const texte = t("planche.ifc.georef.site", { site: nom, systeme: point.systeme, e: nombre(point.e), n: nombre(point.n), h, rotation: angle(point.rotation, site.statutNord) });
  return { possible: true, texte: altitude.source === "site" ? `${texte} ${t("planche.ifc.georef.site-altitude")}` : texte };
}
