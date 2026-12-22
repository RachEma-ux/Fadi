// États des sections pliées de Cadrer et Livrer (relecture du 22.12.2026) : une section repliée ne tait jamais un
// échec ni une saisie qui ne partirait pas. Logique pure, sans React, essayée par etats-sections.test.ts.
import { MESSAGES_LIVRER as M, MESSAGES_PERSISTANCE as P } from "./messages";
import { remplir } from "./messages-recit";

/** Études : le résumé dit le même état que la ligne d'état du panneau (refus, opération en cours, conflit compris). */
export function statutEtudes(message: string | null, occupe: boolean, statutBrouillon: string): string {
  return message ?? (occupe ? P.operation : statutBrouillon);
}

/** Études : tout message du panneau est un échec ou un conflit à lire ; il ouvre la section. */
export function ouvrirEtudes(message: string | null): boolean {
  return message !== null;
}

/** Projet : un refus du rattachement ou une liste des projets illisible ouvre la section et se lit dans son résumé. */
export function erreurProjet(zoneRefusee: string | undefined, etatProjets: string): string | null {
  if (zoneRefusee === "projet") return M.resumeRefus;
  if (etatProjets === "erreur") return M.erreurProjets;
  return null;
}

/** Limites : une limite écrite mais pas ajoutée ne part pas avec la publication ; on le dit, on ne l'ajoute pas. */
export function limiteEnAttente(saisie: string): boolean {
  return saisie.trim() !== "";
}

export function resumeLimites(ajoutees: number, saisie: string): string {
  if (limiteEnAttente(saisie)) return M.limiteSaisieAAjouter;
  return ajoutees === 0 ? M.aucuneLimiteAjoutee : ajoutees === 1 ? M.uneLimiteAjoutee
    : remplir(M.limitesAjoutees, ajoutees.toLocaleString("fr-FR"));
}
