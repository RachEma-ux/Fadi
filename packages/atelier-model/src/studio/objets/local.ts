import { STUDIO_LIMITS } from "../noyau/limites.js";
import type { StudioPoint } from "../noyau/types.js";
import { array, fail, finite, nomSaisi, point, record, same } from "../noyau/validation.js";
import { point as pointSchema } from "../registre/schemas-base.js";

/**
 * Déclaration de **local** d'une polyligne fermée et plate (IP-4b) : ce que la source (la Planche) dit de la pièce,
 * recopié tel quel. Le contour est celui de la polyligne ; Studio en calcule la surface, vides déduits, et la compare à
 * celle de la source. Rien n'est déduit : ni un usage d'après le nom, ni une hauteur absente.
 *
 * - `numero`, `nom`, `usage` : écrits à la source ; `usage` `null` = non déclaré ;
 * - `vides` : contours percés (poteau, gaine, trémie), dans le plan du local ;
 * - `base` : cote du sol du local (m, repère `local-3d`) ;
 * - `surfaceSource` : surface mesurée par la source (m²) ; `null` = non évaluée ;
 * - `hauteur` (m) et `origineHauteur` : `declaree` (saisie au local) ou `mesuree` (mesurée par la source, sous la dalle) ;
 *   `null` tous les deux = non évaluée.
 *
 * Pur : ni React, ni DOM.
 */
export interface StudioLocal {
  numero: string;
  nom: string;
  usage: string | null;
  vides: StudioPoint[][];
  base: number;
  surfaceSource: number | null;
  hauteur: number | null;
  origineHauteur: "declaree" | "mesuree" | null;
}

/** Bornes techniques (pas des valeurs métier). */
export const STUDIO_LIMITES_LOCAUX = Object.freeze({ numero: 64, nom: 200, usage: 200, vides: 64 } as const);

const positif = (v: unknown, path: string): number | null => {
  if (v === null) return null;
  const x = finite(v, path);
  if (x <= 0) fail(path, "valeur strictement positive ou null attendue");
  return x;
};

export function validerLocal(value: unknown, path: string): StudioLocal {
  const o = record(value, ["numero", "nom", "usage", "vides", "base", "surfaceSource", "hauteur", "origineHauteur"], path), L = STUDIO_LIMITES_LOCAUX;
  const brut = array(o.vides, `${path}.vides`);
  if (brut.length > L.vides) fail(`${path}.vides`, `${L.vides} vides au plus (borne technique)`);
  const vides = brut.map((v, i) => {
    const p = `${path}.vides[${i}]`, anneau = array(v, p).map((q, k) => point(q, `${p}[${k}]`));
    if (anneau.length < 3 || anneau.length > STUDIO_LIMITS.extrudedRing) fail(p, `vide de 3 à ${STUDIO_LIMITS.extrudedRing} sommets attendu`);
    if (anneau.some((q, k) => same(q, anneau[(k + 1) % anneau.length]!))) fail(p, "sommets consécutifs confondus");
    return anneau;
  });
  const hauteur = positif(o.hauteur, `${path}.hauteur`), origine = o.origineHauteur;
  if (hauteur === null ? origine !== null : origine !== "declaree" && origine !== "mesuree") fail(`${path}.origineHauteur`, "« declaree » ou « mesuree » avec une hauteur, null sans elle");
  const base = finite(o.base, `${path}.base`);
  return {
    numero: nomSaisi(o.numero, `${path}.numero`, L.numero), nom: nomSaisi(o.nom, `${path}.nom`, L.nom), usage: o.usage === null ? null : nomSaisi(o.usage, `${path}.usage`, L.usage),
    vides, base: Object.is(base, -0) ? 0 : base, surfaceSource: positif(o.surfaceSource, `${path}.surfaceSource`), hauteur, origineHauteur: origine as StudioLocal["origineHauteur"],
  };
}

/** Local transformé dans le plan : ses vides suivent son contour ; agrandi ou réduit, la surface de la source ne vaut plus. */
export function transformerLocal(l: StudioLocal, t: (p: StudioPoint) => StudioPoint): StudioLocal {
  return { ...l, vides: l.vides.map((v) => v.map(t)) };
}

const nombreOuNull = { type: ["number", "null"], exclusiveMinimum: 0 } as const;
export const SCHEMA_LOCAL = {
  type: "object", additionalProperties: false, required: ["numero", "nom", "usage", "vides", "base", "surfaceSource", "hauteur", "origineHauteur"],
  description: "local : pièce déclarée à la source ; polyligne fermée, sans extrusion",
  properties: {
    numero: { type: "string", minLength: 1, maxLength: STUDIO_LIMITES_LOCAUX.numero }, nom: { type: "string", minLength: 1, maxLength: STUDIO_LIMITES_LOCAUX.nom },
    usage: { type: ["string", "null"], minLength: 1, maxLength: STUDIO_LIMITES_LOCAUX.usage, description: "usage déclaré ; null : non déclaré" },
    vides: { type: "array", maxItems: STUDIO_LIMITES_LOCAUX.vides, items: { type: "array", minItems: 3, maxItems: STUDIO_LIMITS.extrudedRing, items: pointSchema } },
    base: { type: "number", description: "cote du sol (m)" }, surfaceSource: { ...nombreOuNull, description: "surface mesurée par la source (m²) ; null : non évaluée" },
    hauteur: { ...nombreOuNull, description: "hauteur (m) ; null : non évaluée" }, origineHauteur: { enum: ["declaree", "mesuree", null] },
  },
} as const;
