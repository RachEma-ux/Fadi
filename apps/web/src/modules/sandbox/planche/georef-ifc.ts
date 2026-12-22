/**
 * IFC-GEO : géoréférencement de l'export IFC, tel que le panneau le dit. Le point de base déclaré dans la Planche prime ;
 * à défaut, il est tiré du site rattaché, et chaque empêchement a son motif (nord non évalué, projection impossible).
 */
import { pointDeBaseDepuisSite, pointsAProjeterSite, texteCoordonnee, type Emplacement, type PointDeBase } from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import type { projeterVersSysteme } from "./projections-client";

export type GeorefSite =
  | { readonly etat: "sans-site" | "calcul" | "nord-non-evalue" | "projection-impossible" }
  | { readonly etat: "pret"; readonly point: PointDeBase; readonly echelle: number };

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

export interface SiteGeoref {
  readonly nom: string;
  readonly systeme: string;
  readonly georef: GeorefSite;
  /** Le ±0,00 vient de l'altitude du site, pas de la Planche. */
  readonly altitudeDuSite: boolean;
}

/** Valeurs du géoréférencement, ou motif s'il est impossible. */
export function texteGeorefIfc(declare: PointDeBase | null, reference: number | null, site: SiteGeoref, separateur: "," | "."): { readonly possible: boolean; readonly texte: string } {
  const nombre = (x: number) => texteCoordonnee(x, separateur);
  if (declare) {
    if (reference === null) return { possible: false, texte: t("planche.ifc.georef.sans-reference") };
    return { possible: true, texte: t("planche.ifc.georef.valeurs", { systeme: declare.systeme, e: nombre(declare.e), n: nombre(declare.n), h: nombre(reference), rotation: String(declare.rotation).replace(".", separateur) }) };
  }
  const { nom, systeme, georef } = site;
  if (georef.etat === "sans-site") return { possible: false, texte: t("planche.ifc.georef.sans-point") };
  if (georef.etat === "calcul") return { possible: false, texte: t("planche.ifc.georef.site-calcul", { site: nom }) };
  if (georef.etat === "nord-non-evalue") return { possible: false, texte: t("planche.ifc.georef.site-sans-nord", { site: nom }) };
  if (georef.etat !== "pret") return { possible: false, texte: t("planche.ifc.georef.site-projection", { site: nom, systeme }) };
  if (reference === null) return { possible: false, texte: t("planche.ifc.georef.site-sans-altitude", { site: nom }) };
  const { point } = georef;
  const texte = t("planche.ifc.georef.site", { site: nom, systeme: point.systeme, e: nombre(point.e), n: nombre(point.n), h: nombre(reference), rotation: nombre(point.rotation) });
  return { possible: true, texte: site.altitudeDuSite ? `${texte} ${t("planche.ifc.georef.site-altitude")}` : texte };
}
