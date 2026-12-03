/**
 * F19, lot 2 « Historique d'un objet, rétablir cet objet seul » (D11-F18-068, point 73 validé le 30.11.2026 ; maquettes
 * `analyses/familles/F19-Collaboration/maquettes/f19-lot2a-historique.png` et `f19-lot2b-refus-session.png`). Partie
 * pure : les lignes de la section « Historique de cet objet » d'Info entité, le plus récent d'abord, à partir de ce que
 * la Planche connaît déjà — rien n'est gardé en plus :
 *  - hors session, les pas de cette séance (historique Annuler / Rétablir, auteur « Vous », sans date) ;
 *  - en session de dessin, les opérations enregistrées de la session (auteur, date ; les siennes comprises) ;
 *  - les jalons des Versions (nom, date).
 * Chaque ligne garde l'état du dessin après le changement (`etat`), source de « Rétablir cet état ». Au-delà du plus
 * ancien jalon où l'objet figure déjà, l'état est « non disponible » : jamais reconstruit.
 */
import { changementObjet, memeEtatObjet, type AspectDifference, type Id, type Modele } from "@parcours/sandbox-planche-model";

export type SourceHistorique = "seance" | "session" | "jalon";

export interface LigneHistorique {
  readonly cle: string;
  readonly source: SourceHistorique;
  /** Auteur (séance : `null` = « Vous » ; session : nom du participant, `moi` = la personne ici) ; jalon : `null`. */
  readonly auteur: string | null;
  readonly auteurId: string | null;
  readonly moi: boolean;
  /** Libellé de l'opération, ou nom du jalon. */
  readonly operation: string;
  /** Date ISO (session, jalon) ; `null` = cette séance. */
  readonly quand: string | null;
  /** Ce qui a changé : `"ajoute"`, `"present"` (plus ancien état connu, sans comparaison possible) ou les aspects. */
  readonly changement: "ajoute" | "present" | readonly AspectDifference[];
  /** Dessin après le changement. */
  readonly etat: Modele;
  /** L'objet y est dans le même état qu'à présent : pas de bouton « Rétablir cet état ». */
  readonly actuel: boolean;
}

export interface OperationHistorique {
  readonly seq: number;
  readonly auteurId: string;
  readonly auteur: string;
  readonly libelle: string;
  readonly creeLe?: string;
}

export interface SourcesHistorique {
  readonly present: Modele;
  /** Pas de cette séance, du plus ancien au présent compris (hors session). */
  readonly seance?: readonly { readonly modele: Modele; readonly operation: string | null }[];
  /** Session de dessin : `etats[n]` = dessin après l'opération n (0 = départ), opérations dans l'ordre. */
  readonly session?: { readonly etats: readonly Modele[]; readonly operations: readonly OperationHistorique[]; readonly moi: string | null } | null;
  /** Jalons dont le contenu est lisible, dans n'importe quel ordre. */
  readonly jalons: readonly { readonly id: string; readonly nom: string; readonly date: string; readonly modele: Modele }[];
}

export interface HistoriqueObjet {
  readonly lignes: readonly LigneHistorique[];
  /** Date du plus ancien jalon quand l'objet y figure déjà (au-delà : « non disponible ») ; `""` = aucun jalon. */
  readonly nonDisponibleAvant: string | null;
}

const change = (c: ReturnType<typeof changementObjet>): c is "ajoute" | readonly AspectDifference[] => c !== null && (c === "ajoute" || c.length > 0);

export function historiqueObjet(id: Id, s: SourcesHistorique): HistoriqueObjet {
  const lignes: LigneHistorique[] = [];
  const pousser = (l: Omit<LigneHistorique, "actuel">) => lignes.push({ ...l, actuel: memeEtatObjet(l.etat, s.present, id) });
  if (s.session) {
    const { etats, operations, moi } = s.session;
    for (let k = operations.length - 1; k >= 0; k--) {
      const o = operations[k]!;
      const avant = etats[o.seq - 1];
      const apres = etats[o.seq];
      if (!avant || !apres) continue;
      const c = changementObjet(avant, apres, id);
      if (change(c)) pousser({ cle: `session-${o.seq}`, source: "session", auteur: o.auteur, auteurId: o.auteurId, moi: o.auteurId === moi, operation: o.libelle, quand: o.creeLe ?? null, changement: c, etat: apres });
    }
  } else if (s.seance) {
    for (let k = s.seance.length - 1; k >= 1; k--) {
      const apres = s.seance[k]!;
      const c = changementObjet(s.seance[k - 1]!.modele, apres.modele, id);
      if (change(c)) pousser({ cle: `seance-${k}`, source: "seance", auteur: null, auteurId: null, moi: true, operation: apres.operation ?? "", quand: null, changement: c, etat: apres.modele });
    }
  }
  const jalons = [...s.jalons].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  let nonDisponibleAvant: string | null = jalons.length ? null : "";
  for (let k = 0; k < jalons.length; k++) {
    const j = jalons[k]!;
    const plusAncien = jalons[k + 1];
    if (!j.modele.racine.occurrences[id]) continue;
    const base = { cle: `jalon-${j.id}`, source: "jalon" as const, auteur: null, auteurId: null, moi: false, operation: j.nom, quand: j.date, etat: j.modele };
    if (!plusAncien) {
      // Plus ancien jalon, l'objet y est déjà : son origine n'est pas connue.
      pousser({ ...base, changement: "present" });
      nonDisponibleAvant = j.date;
      break;
    }
    const c = changementObjet(plusAncien.modele, j.modele, id);
    if (change(c)) pousser({ ...base, changement: c });
    if (c === "ajoute") break;
  }
  return { lignes, nonDisponibleAvant };
}
