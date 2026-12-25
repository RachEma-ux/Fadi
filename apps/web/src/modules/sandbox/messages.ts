/**
 * Catalogue de messages de la couche d'ergonomie (D-161, D-163) : libellés de la disposition Canevas, des panneaux
 * et du menu principal, en français (langue source) et en anglais. Le reste de l'interface est traduit à
 * l'affichage par le dictionnaire `lib/i18n/en.json`. Pur.
 */
import { LANGUE, type Langue } from "../../lib/i18n";
import { EN_TOITURE_V8, FR_TOITURE_V8 } from "./messages/toiture";
import { FR_1 } from "./messages/fr-1";
import { FR_2 } from "./messages/fr-2";
import { FR_3 } from "./messages/fr-3";
import { FR_4 } from "./messages/fr-4";
import { EN_1 } from "./messages/en-1";
import { EN_2 } from "./messages/en-2";
import { EN_3 } from "./messages/en-3";
import { EN_4 } from "./messages/en-4";

export type { Langue };
export const LANGUE_INTERFACE: Langue = LANGUE;

// Catalogue découpé par fragments (messages/) ; l'ordre des clés est celui de l'ancien fichier unique.
const FR = {
  ...FR_TOITURE_V8,
  ...FR_1,
  ...FR_2,
  ...FR_3,
  ...FR_4,
} as const;

export type CleMessage = keyof typeof FR;

const EN_BRUT = {
  ...EN_TOITURE_V8,
  ...EN_1,
  ...EN_2,
  ...EN_3,
  ...EN_4,
};

// Garde de type : aucune clé anglaise hors du catalogue source (le littéral unique le vérifiait d'office).
type ClesEnExcedentaires = Exclude<keyof typeof EN_BRUT, CleMessage>;
const aucuneCleExcedentaire: [ClesEnExcedentaires] extends [never] ? true : never = true;
void aucuneCleExcedentaire;

const EN: Record<CleMessage, string> = EN_BRUT;

export const CATALOGUE: Record<Langue, Record<CleMessage, string>> = { fr: FR, en: EN };

/** Message du catalogue, avec remplacement des paramètres `{nom}` ; une clé sans paramètre fourni reste visible. */
export function t(cle: CleMessage, params: Record<string, string> = {}, langue: Langue = LANGUE_INTERFACE): string {
  return CATALOGUE[langue][cle].replace(/\{(\w+)\}/g, (m, k: string) => params[k] ?? m);
}
