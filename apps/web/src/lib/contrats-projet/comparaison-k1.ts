import type { RepereK1 } from "./contrat-geodata-k1";

/** Repère déclaré par le dessin ouvert. `null` : non déclaré, jamais remplacé par une valeur par défaut. */
export interface RepereDessinK1 {
  readonly longitude: number;
  readonly latitude: number;
  /** Nord vrai horaire depuis +Y (degrés). */
  readonly nord: number | null;
  /** Altitude du ±0,00 (m). */
  readonly zero: number | null;
  readonly systemeVertical: string | null;
}

export type ManqueK1 = "emplacement" | "nord" | "zero" | "systeme-vertical";
export type EcartK1 =
  | { readonly nature: "emplacement" | "nord" | "zero"; readonly ecart: number }
  | { readonly nature: "systeme-vertical" };
export type ComparaisonK1 =
  | { readonly etat: "conforme" }
  | { readonly etat: "site-non-compare"; readonly manques: readonly ManqueK1[] }
  | { readonly etat: "site-different"; readonly ecarts: readonly EcartK1[] };

/**
 * Tolérances de saisie, jamais des précisions de levé : une position recopiée à cinq décimales s'écarte de moins d'un
 * mètre ; le nord et le ±0,00 se saisissent au centième.
 */
export const TOLERANCES_K1 = Object.freeze({ emplacementM: 1, nordDeg: 0.01, zeroM: 0.01 });
const ARRONDI = 1e-9;
const RAYON_TERRE_M = 6_371_008.8;
const RAD = Math.PI / 180;
const normaliser = (s: string) => s.toUpperCase().replace(/[\s_\-.]+/g, "");

/** Distance sur la sphère (m), exacte aussi pour deux points très proches ou de part et d'autre du méridien 180. */
function distance(a: { longitude: number; latitude: number }, b: { lon: number; lat: number }): number {
  const h = Math.sin((b.lat - a.latitude) * RAD / 2) ** 2
    + Math.cos(a.latitude * RAD) * Math.cos(b.lat * RAD) * Math.sin((b.lon - a.longitude) * RAD / 2) ** 2;
  return 2 * RAYON_TERRE_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Noms admis d'une même référence : code seul, libellé seul, ou « libellé (code) » tel que la Planche l'affiche. */
function memeSysteme(saisi: string, noms: readonly string[]): boolean {
  const s = normaliser(saisi), admis = noms.map(normaliser);
  return admis.includes(s) || admis.some(libelle => admis.some(code => code !== libelle && s === `${libelle}(${code})`));
}

/**
 * Le document décrit-il le site du dessin ? Un écart l'emporte sur une valeur manquante. Le ±0,00 et le système vertical
 * ne se comparent que si le document porte un relief ; `nomsVerticaux` : code et libellé de la même référence.
 */
export function comparerSiteK1(repere: RepereK1, dessin: RepereDessinK1 | null, relief: { readonly nomsVerticaux: readonly string[] } | null): ComparaisonK1 {
  if (!dessin) return { etat: "site-non-compare", manques: ["emplacement"] };
  const ecarts: EcartK1[] = [], manques: ManqueK1[] = [];
  const d = distance(dessin, repere.origine);
  if (!(d <= TOLERANCES_K1.emplacementM + ARRONDI)) ecarts.push({ nature: "emplacement", ecart: d });
  if (dessin.nord === null) manques.push("nord");
  else {
    const tour = Math.abs(dessin.nord - repere.nord) % 360, angle = Math.min(tour, 360 - tour);
    if (!(angle <= TOLERANCES_K1.nordDeg + ARRONDI)) ecarts.push({ nature: "nord", ecart: angle });
  }
  if (relief) {
    if (dessin.zero === null || repere.zero === null) manques.push("zero");
    else {
      const ecart = Math.abs(dessin.zero - repere.zero);
      if (!(ecart <= TOLERANCES_K1.zeroM + ARRONDI)) ecarts.push({ nature: "zero", ecart });
    }
    if (!dessin.systemeVertical?.trim()) manques.push("systeme-vertical");
    else if (!memeSysteme(dessin.systemeVertical, relief.nomsVerticaux)) ecarts.push({ nature: "systeme-vertical" });
  }
  return ecarts.length ? { etat: "site-different", ecarts } : manques.length ? { etat: "site-non-compare", manques } : { etat: "conforme" };
}
