/** Classes dont la fiche se modifie par sections (O62). */
import type { Classe } from "@parcours/atelier-model";
import { MODIFICATIONS_BOIS } from "./bois";
import type { Modification } from "./modele";
import { MODIFICATIONS_RESEAUX } from "./reseaux";
import { MODIFICATIONS_STRUCTURE } from "./structure";
import { MODIFICATIONS_TERRAIN } from "./terrain";
import { MODIFICATIONS_TOLERIE } from "./tolerie";

export const MODIFICATIONS: Partial<Record<Classe, Modification>> = { ...MODIFICATIONS_STRUCTURE, ...MODIFICATIONS_BOIS, ...MODIFICATIONS_TOLERIE, ...MODIFICATIONS_RESEAUX, ...MODIFICATIONS_TERRAIN } as unknown as Partial<Record<Classe, Modification>>;
