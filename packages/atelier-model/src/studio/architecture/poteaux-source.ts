import type { StudioPoint } from "../noyau/types.js";
import { fail, finite, identifier, point, record } from "../noyau/validation.js";
import { id as schemaId, point as schemaPoint, positive } from "../registre/schemas-base.js";

const EXEMPLE_P118 = "p118-exemple-complet";

/** Implantation reprise du niveau natif de P.118, dans le repère métrique local du document. */
export interface StudioPoteauSource {
  id: string;
  /** Identifiant du niveau natif contenant la colonne dans floorDesign. */
  niveauId: string;
  position: StudioPoint;
  provenance: {
    exampleId: typeof EXEMPLE_P118;
    /** Dimensions indicatives du jeu natif (m). */
    width: number | null;
    depth: number | null;
    /** Hauteur déclarée dans l'esquisse (m), réservée à la provenance. */
    height: number | null;
  };
}

function dimensionDeclaree(value: unknown, path: string): number | null {
  if (value === null) return null;
  const dimension = finite(value, path);
  if (dimension <= 0) fail(path, "dimension strictement positive attendue");
  return dimension;
}

export function validerPoteauSource(value: unknown, path: string): StudioPoteauSource {
  const poteau = record(value, ["id", "niveauId", "position", "provenance"], path);
  const cheminSource = `${path}.provenance`;
  const source = record(poteau.provenance, ["exampleId", "width", "depth", "height"], cheminSource);
  if (source.exampleId !== EXEMPLE_P118) fail(`${cheminSource}.exampleId`, "source P.118 attendue");
  return {
    id: identifier(poteau.id, `${path}.id`),
    niveauId: identifier(poteau.niveauId, `${path}.niveauId`),
    position: point(poteau.position, `${path}.position`),
    provenance: {
      exampleId: source.exampleId,
      width: dimensionDeclaree(source.width, `${cheminSource}.width`),
      depth: dimensionDeclaree(source.depth, `${cheminSource}.depth`),
      height: dimensionDeclaree(source.height, `${cheminSource}.height`),
    },
  };
}

const dimension = { anyOf: [positive, { type: "null" }] } as const;
const identifiant = { ...schemaId, maxLength: 128 };

export const SCHEMA_POTEAU_SOURCE = {
  type: "object", additionalProperties: false, required: ["id", "niveauId", "position", "provenance"],
  properties: {
    id: identifiant, niveauId: identifiant, position: schemaPoint,
    provenance: {
      type: "object", additionalProperties: false, required: ["exampleId", "width", "depth", "height"],
      properties: { exampleId: { const: EXEMPLE_P118 }, width: dimension, depth: dimension, height: dimension },
    },
  },
} as const;
