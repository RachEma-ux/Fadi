import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Projet et compte de la requête en cours, posés à l'entrée des routes `/projects/:projectId` (`position-projet.ts`) et lus
 * par `loadProjectAccess` : le contenu d'un autre projet ne s'y lit qu'avec le droit d'export sur cet autre projet.
 */
export const requeteDeProjet = new AsyncLocalStorage<{ readonly projet: string; readonly compte: string }>();
