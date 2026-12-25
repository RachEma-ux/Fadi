import { fail, nomSaisi, record } from "../noyau/validation.js";

/**
 * Déclaration d'**ouvrage** d'un volume fermé (IP-4a) : ce que la source (la Planche) déclare de l'objet, recopié tel
 * quel. Rien n'est déduit : ni la classe d'après le nom, ni un « estimé » d'après la forme.
 *
 * - `nom` : nom de l'objet à la source ;
 * - `classe` : classe IFC déclarée à la source ; `null` = classe non déclarée. Un palier est une `IfcSlab` de type prédéfini
 *   LANDING : il s'écrit `IfcSlab.LANDING`, pour n'être jamais compté avec les planchers ;
 * - `origineClasse` : `ifc` quand la source a lu cette classe dans un fichier IFC ; absent quand elle est déclarée à la main ;
 * - `type` : type écrit à la main à la source, non interprété (« Réservation proposée (estimé) » reste ce texte) ;
 *   `null` = aucun.
 *
 * Pur : ni React, ni DOM.
 */
export interface StudioOuvrage {
  nom: string;
  classe: string | null;
  origineClasse?: "ifc";
  type: string | null;
}

/** Bornes techniques (pas des valeurs métier). */
export const STUDIO_LIMITES_OUVRAGES = Object.freeze({ nom: 200, classe: 64, type: 200 } as const);

/** Classe « objet générique » : elle ne classe rien, ses objets n'ont donc jamais de total commun. */
export const STUDIO_CLASSE_NON_CLASSEE = "IfcBuildingElementProxy" as const;

/** Palier : la seule classe écrite avec son type prédéfini. */
export const STUDIO_CLASSE_PALIER = "IfcSlab.LANDING" as const;

const CLASSE = /^(?:Ifc[A-Z][A-Za-z0-9]*|IfcSlab\.LANDING)$/;

export function validerOuvrage(value: unknown, path: string): StudioOuvrage {
  const o = record(value, ["nom", "classe", "type"], path, ["origineClasse"]);
  const L = STUDIO_LIMITES_OUVRAGES;
  if (o.classe !== null && (typeof o.classe !== "string" || o.classe.length > L.classe || !CLASSE.test(o.classe))) fail(`${path}.classe`, "classe IFC déclarée (« Ifc… ») ou null attendue");
  if (Object.hasOwn(o, "origineClasse") && (o.origineClasse !== "ifc" || o.classe === null)) fail(`${path}.origineClasse`, "« ifc » attendu, avec une classe");
  return {
    nom: nomSaisi(o.nom, `${path}.nom`, L.nom), classe: o.classe as string | null, ...(o.origineClasse ? { origineClasse: "ifc" as const } : {}),
    type: o.type === null ? null : nomSaisi(o.type, `${path}.type`, L.type),
  };
}

export const SCHEMA_OUVRAGE = {
  type: "object", additionalProperties: false, required: ["nom", "classe", "type"],
  description: "ouvrage : volume fermé dont le nom, la classe et le type sont ceux déclarés à la source",
  properties: {
    nom: { type: "string", minLength: 1, maxLength: STUDIO_LIMITES_OUVRAGES.nom },
    classe: { type: ["string", "null"], maxLength: STUDIO_LIMITES_OUVRAGES.classe, pattern: CLASSE.source, description: "classe IFC déclarée ; null : non déclarée" },
    origineClasse: { const: "ifc", description: "classe lue par la source dans un fichier IFC ; absent : déclarée à la main" },
    type: { type: ["string", "null"], minLength: 1, maxLength: STUDIO_LIMITES_OUVRAGES.type, description: "type écrit à la main, non interprété ; null : aucun" },
  },
} as const;
