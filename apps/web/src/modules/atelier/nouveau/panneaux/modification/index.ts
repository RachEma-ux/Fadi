/** Classes dont la fiche se modifie par sections (O62). */
import type { Classe } from "@parcours/atelier-model";
import { MODIFICATIONS_BOIS } from "./bois";
import type { Modification } from "./modele";
import { MODIFICATIONS_STRUCTURE } from "./structure";

export const MODIFICATIONS: Partial<Record<Classe, Modification>> = { ...MODIFICATIONS_STRUCTURE, ...MODIFICATIONS_BOIS } as unknown as Partial<Record<Classe, Modification>>;
