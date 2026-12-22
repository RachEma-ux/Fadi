import { LANGUE_INTERFACE, type Langue } from "../messages";
import { afficherOperation, NomOperation } from "./operations-langue";
import { phraseConnue } from "../../../lib/i18n/phrases-planche";

/** Changement d'une cote dans Info entité ; « Cote » seul est l'opération de l'outil qui en pose une. */
export const MODIFIER_COTE = new NomOperation("Modifier la cote");

/** Ce que l'écran montre d'une opération enregistrée : sa phrase d'action, sinon son nom dans la langue de l'écran. */
export const phraseOperation = (nom: string, langue: Langue = LANGUE_INTERFACE): string => (nom ? phraseConnue(nom, langue) ?? afficherOperation(nom, langue) : nom);
