import { fail, finite, identifier, record } from "../noyau/validation.js";
import { id as schemaId, positive } from "../registre/schemas-base.js";

const EXEMPLE_P118 = "p118-exemple-complet";
/** Longueurs admises des textes repris de la source. */
export const LIMITES_LOCAL_SOURCE = Object.freeze({ code: 64, nom: 512, notes: 4096 });

/**
 * Espace déclaré par le programme de P.118 : son étage, son code, son nom et ce que la source en dit. Le contour de la
 * source n'est pas repris (repère distinct du plan, non déclaré) : aucune aire n'est mesurée ni dessinée ici.
 */
export interface StudioLocalSource {
  id: string;
  /** Identifiant du niveau natif contenant l'espace dans floorDesign. */
  niveauId: string;
  code: string;
  nom: string;
  provenance: {
    exampleId: typeof EXEMPLE_P118;
    /** Aire déclarée par le programme (m²), jamais mesurée ; null si la source n'en donne pas. */
    aireDeclaree: number | null;
    categorie: string | null;
    notes: string | null;
  };
}

function texte(value: unknown, max: number, path: string): string {
  if (typeof value !== "string" || !value.trim() || value.length > max) fail(path, `texte non vide de ${max} caractères au plus attendu`);
  return value;
}
const texteOuNul = (value: unknown, max: number, path: string): string | null => (value === null ? null : texte(value, max, path));

export function validerLocalSource(value: unknown, path: string): StudioLocalSource {
  const local = record(value, ["id", "niveauId", "code", "nom", "provenance"], path);
  const cheminSource = `${path}.provenance`;
  const source = record(local.provenance, ["exampleId", "aireDeclaree", "categorie", "notes"], cheminSource);
  if (source.exampleId !== EXEMPLE_P118) fail(`${cheminSource}.exampleId`, "source P.118 attendue");
  const aireDeclaree = source.aireDeclaree === null ? null : finite(source.aireDeclaree, `${cheminSource}.aireDeclaree`);
  if (aireDeclaree !== null && aireDeclaree <= 0) fail(`${cheminSource}.aireDeclaree`, "aire strictement positive attendue");
  return {
    id: identifier(local.id, `${path}.id`),
    niveauId: identifier(local.niveauId, `${path}.niveauId`),
    code: texte(local.code, LIMITES_LOCAL_SOURCE.code, `${path}.code`),
    nom: texte(local.nom, LIMITES_LOCAL_SOURCE.nom, `${path}.nom`),
    provenance: {
      exampleId: source.exampleId,
      aireDeclaree,
      categorie: texteOuNul(source.categorie, LIMITES_LOCAL_SOURCE.nom, `${cheminSource}.categorie`),
      notes: texteOuNul(source.notes, LIMITES_LOCAL_SOURCE.notes, `${cheminSource}.notes`),
    },
  };
}

const identifiant = { ...schemaId, maxLength: 128 };
const chaine = (maxLength: number) => ({ type: "string", minLength: 1, maxLength }) as const;
const ouNul = <T>(schema: T) => ({ anyOf: [schema, { type: "null" }] }) as const;

export const SCHEMA_LOCAL_SOURCE = {
  type: "object", additionalProperties: false, required: ["id", "niveauId", "code", "nom", "provenance"],
  properties: {
    id: identifiant, niveauId: identifiant, code: chaine(LIMITES_LOCAL_SOURCE.code), nom: chaine(LIMITES_LOCAL_SOURCE.nom),
    provenance: {
      type: "object", additionalProperties: false, required: ["exampleId", "aireDeclaree", "categorie", "notes"],
      properties: {
        exampleId: { const: EXEMPLE_P118 }, aireDeclaree: ouNul(positive),
        categorie: ouNul(chaine(LIMITES_LOCAL_SOURCE.nom)), notes: ouNul(chaine(LIMITES_LOCAL_SOURCE.notes)),
      },
    },
  },
} as const;
