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
export type MotifNonRendu = "fond-image" | "aucun-calque";
export interface RenduColorgram2D { readonly peintures: readonly PeintureCalque[]; readonly nonRendus: readonly { readonly role: Role; readonly motif: MotifNonRendu }[] }

/** Calques natifs de la carte GeoData peints par chaque rôle (aucun calque pour les rôles du fond cartographique). */
export const CALQUES_COLORGRAM_2D: Readonly<Record<Role, readonly { readonly calque: string; readonly propriete: string }[]>> = Object.freeze({
  ground: [{ calque: "gd-fond-neutre", propriete: "background-color" }],
  vegetation: [],
  roads: [],
  buildings: [],
  studyBoundary: [
    { calque: "gd-zones-remplissage", propriete: "fill-color" },
    { calque: "gd-zones-contour", propriete: "line-color" },
    { calque: "gd-zones-points", propriete: "circle-color" },
  ],
});

export function renduColorgram2D(applique: PaletteV1, fond: "neutre" | "image"): RenduColorgram2D {
  // Palette d'origine (jamais modifiée, ou « Couleurs natives ») : la carte garde son apparence native, rien n'est peint.
  if (estPaletteOrigine(applique)) return { peintures: [], nonRendus: [] };
  const style = resolvePalette(applique);
  const peintures: PeintureCalque[] = [];
  const nonRendus: { role: Role; motif: MotifNonRendu }[] = [];
  for (const role of COLORGRAM_ROLES) {
    if (applique.bindings[role] === null) continue;
    const calques = CALQUES_COLORGRAM_2D[role];
    // Le sol est le fond neutre : sous un fond image, il n'est plus visible.
    if (!calques.length || (role === "ground" && fond === "image")) {
      nonRendus.push({ role, motif: fond === "image" ? "fond-image" : "aucun-calque" });
      if (!calques.length) continue;
    }
    for (const c of calques) peintures.push({ ...c, valeur: style.roles[role] });
  }
  return { peintures, nonRendus };
}

/**
 * Rôles que la carte 2D ne peut pas montrer, au format du panneau (`unavailable`) : sous un fond image, les couleurs du
 * fournisseur sont protégées (sol compris) ; sur le fond neutre, végétation, voirie et bâtiments n'ont aucun calque.
 */
export function rolesIndisponibles2D(fond: "neutre" | "image"): Partial<Record<Role, "PROTECTED" | "UNSUPPORTED">> {
  const r: Partial<Record<Role, "PROTECTED" | "UNSUPPORTED">> = {};
  for (const role of COLORGRAM_ROLES) {
    if (fond === "image" && role !== "studyBoundary") r[role] = "PROTECTED";
    else if (!CALQUES_COLORGRAM_2D[role].length) r[role] = "UNSUPPORTED";
  }
  return r;
}

/** Palette d'origine (jamais modifiée, ou « Couleurs natives ») : rien n'est peint ni appliqué. */
export function estPaletteOrigine(p: PaletteV1): boolean {
  const o = originalColorgramPalette();
  return p.mood === o.mood && p.colors.length === o.colors.length
    && p.colors.every((c, i) => c.id === o.colors[i]!.id && c.hex.toLowerCase() === o.colors[i]!.hex.toLowerCase())
    && COLORGRAM_ROLES.every((r) => p.bindings[r] === o.bindings[r]);
}
