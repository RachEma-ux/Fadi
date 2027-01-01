/**
 * Colorgram CG-E — adaptateur de rendu 2D (#692) : traduit le style appliqué en peintures de calques de la carte GeoData.
 *
 * Pur (ni MapLibre, ni DOM) : rend une liste de peintures et la liste des rôles **non rendus** avec leur motif, que
 * l'interface affiche. Seuls les rôles affectés à une couleur de la palette sont peints ; un rôle sans affectation garde
 * l'apparence native de la carte. Aucun calque du fournisseur de fond n'est recoloré (un fond image garde ses couleurs).
 */
import { originalColorgramPalette } from "./palette.js";
import { resolvePalette } from "./resolveur.js";
import { COLORGRAM_ROLES, type Hex, type PaletteV1, type Role } from "./types.js";

export interface PeintureCalque { readonly calque: string; readonly propriete: string; readonly valeur: Hex }
export type MotifNonRendu = "fond-image" | "aucun-calque" | "sans-objet";
export interface RenduColorgram2D { readonly peintures: readonly PeintureCalque[]; readonly nonRendus: readonly { readonly role: Role; readonly motif: MotifNonRendu }[] }

/** Calques natifs de la carte GeoData peints par chaque rôle (aucun calque pour les rôles du fond cartographique). */
export const CALQUES_COLORGRAM_2D: Readonly<Record<Role, readonly { readonly calque: string; readonly propriete: string }[]>> = Object.freeze({
  ground: [{ calque: "gd-fond-neutre", propriete: "background-color" }],
  // GWS-556 : contexte OpenStreetMap lu à l'emprise ; les tirets (classe non évaluée, cours intermittent) sont gardés.
  vegetation: [{ calque: "gd-osm-vegetation", propriete: "fill-color" }],
  water: [
    { calque: "gd-osm-eau", propriete: "fill-color" },
    { calque: "gd-osm-eau-cours", propriete: "line-color" },
    { calque: "gd-osm-eau-intermittente", propriete: "line-color" },
  ],
  roads: [
    { calque: "gd-osm-voirie", propriete: "line-color" },
    { calque: "gd-osm-voirie-non-evaluee", propriete: "line-color" },
  ],
  buildings: [{ calque: "gd-osm-bati", propriete: "fill-color" }],
  studyBoundary: [
    { calque: "gd-zones-remplissage", propriete: "fill-color" },
    { calque: "gd-zones-contour", propriete: "line-color" },
    { calque: "gd-zones-points", propriete: "circle-color" },
  ],
});

/** Rôles dont la carte montre au moins un objet ; le sol n'y figure pas (il ne dépend que du fond). */
export type RolesPresents2D = ReadonlySet<Role>;

export function renduColorgram2D(applique: PaletteV1, fond: "neutre" | "image", presents: RolesPresents2D): RenduColorgram2D {
  // Palette d'origine (jamais modifiée, ou « Couleurs natives ») : la carte garde son apparence native, rien n'est peint.
  if (estPaletteOrigine(applique)) return { peintures: [], nonRendus: [] };
  const style = resolvePalette(applique);
  const indisponibles = rolesIndisponibles2D(fond, presents);
  const peintures: PeintureCalque[] = [];
  const nonRendus: { role: Role; motif: MotifNonRendu }[] = [];
  for (const role of COLORGRAM_ROLES) {
    if (applique.bindings[role] === null) continue;
    const calques = CALQUES_COLORGRAM_2D[role];
    const indisponible = indisponibles[role];
    if (indisponible) {
      nonRendus.push({ role, motif: MOTIFS_2D[indisponible] });
      continue;
    }
    for (const c of calques) peintures.push({ ...c, valeur: style.roles[role] });
  }
  return { peintures, nonRendus };
}

/**
 * Couleur de chaque rôle réellement peint (rien pour les couleurs natives) : lue par la légende de la carte et par
 * l'image exportée, pour qu'elles disent exactement ce que la carte montre.
 */
export function couleursPeintes2D(applique: PaletteV1, fond: "neutre" | "image", presents: RolesPresents2D): Partial<Record<Role, Hex>> {
  if (estPaletteOrigine(applique)) return {};
  const style = resolvePalette(applique), indisponibles = rolesIndisponibles2D(fond, presents);
  const r: Partial<Record<Role, Hex>> = {};
  for (const role of COLORGRAM_ROLES) if (applique.bindings[role] !== null && !indisponibles[role]) r[role] = style.roles[role];
  return r;
}

/**
 * Rôles que la carte 2D ne peut pas montrer, au format du panneau (`unavailable`) : sous un fond image, les couleurs du
 * fournisseur sont protégées (sol compris), sauf là où la carte dessine ses propres objets ; un rôle sans calque n'est
 * pas pris en charge ; un rôle dont aucun objet n'est affiché (aucune zone active, par exemple) n'a pas de géométrie.
 */
export function rolesIndisponibles2D(fond: "neutre" | "image", presents: RolesPresents2D): Partial<Record<Role, IndisponibiliteRole2D>> {
  const r: Partial<Record<Role, IndisponibiliteRole2D>> = {};
  for (const role of COLORGRAM_ROLES) {
    if (role === "ground") { if (fond === "image") r[role] = "PROTECTED"; continue; }
    if (CALQUES_COLORGRAM_2D[role].length && presents.has(role)) continue;
    r[role] = fond === "image" && role !== "studyBoundary" ? "PROTECTED" : CALQUES_COLORGRAM_2D[role].length ? "NO_GEOMETRY" : "UNSUPPORTED";
  }
  return r;
}
export type IndisponibiliteRole2D = "PROTECTED" | "UNSUPPORTED" | "NO_GEOMETRY";
const MOTIFS_2D: Readonly<Record<IndisponibiliteRole2D, MotifNonRendu>> = { PROTECTED: "fond-image", UNSUPPORTED: "aucun-calque", NO_GEOMETRY: "sans-objet" };

/** Palette d'origine (jamais modifiée, ou « Couleurs natives ») : rien n'est peint ni appliqué. */
export function estPaletteOrigine(p: PaletteV1): boolean {
  const o = originalColorgramPalette();
  // L'origine d'avant le rôle Eau (cinq couleurs, eau non affectée) reste une palette d'origine.
  const avantEau = { ...o, colors: o.colors.filter((c) => c.id !== o.bindings.water), bindings: { ...o.bindings, water: null } };
  return memeRendu(p, o) || memeRendu(p, avantEau);
}

function memeRendu(p: PaletteV1, o: PaletteV1): boolean {
  return p.mood === o.mood && p.colors.length === o.colors.length
    && p.colors.every((c, i) => c.id === o.colors[i]!.id && c.hex.toLowerCase() === o.colors[i]!.hex.toLowerCase())
    && COLORGRAM_ROLES.every((r) => p.bindings[r] === o.bindings[r]);
}
