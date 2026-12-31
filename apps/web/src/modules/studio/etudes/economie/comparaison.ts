/**
 * ECO-L06 : onglet Comparer, logique d'affichage. Pur : ni React ni DOM.
 *
 * La comparaison et l'évaluation aux bornes sont celles du contrat (`comparerScenarios`, `evaluerSensibilite`) :
 * rien n'est recalculé ici. Une plage est saisie par l'utilisateur, justifiée ; aucune borne n'est proposée.
 */
import {
  valeurVisee, type EtudeEconomique, type OrigineEcart, type RefusSensibilite, type ScenarioEconomique, type Sensibilite,
  type ValeurEconomique, type ValeurNumerique, type ValeurSensible,
} from "@parcours/domain-model";
import { nombreHypothese } from "../scenario-economique";
import { gabarit } from "./gabarit";
import { memeUnite, uniteAffichee } from "@parcours/domain-model";
import { modeleInterface } from "../../../../lib/i18n";
import { MESSAGES_COMPARER as M, TEXTES_CHIFFRES_STUDIO06 } from "./messages";

type Langue = keyof typeof TEXTES_CHIFFRES_STUDIO06;
type Cible = Pick<Sensibilite, "scenario" | "poste" | "valeur">;

export const cleSensibilite = (s: Cible) => JSON.stringify([s.scenario, s.poste, s.valeur]);

export interface ValeurVariable extends Cible {
  readonly cle: string;
  readonly libelle: string;
  /** Valeur actuelle, `null` si elle n'est pas un nombre (une plage enregistrée y reste alors visible et refusée). */
  readonly actuelle: number | null;
  /** Unité actuelle de la valeur, `null` si elle n'est pas un nombre. */
  readonly unite: string | null;
}

/** Valeurs numériques des postes, et valeurs qui portent déjà une plage, dans l'ordre des scénarios et des postes. */
export function valeursVariables(scenarios: readonly ScenarioEconomique[], sensibilites: readonly Sensibilite[]): ValeurVariable[] {
  const avecPlage = new Set(sensibilites.map(cleSensibilite));
  const liste: ValeurVariable[] = [];
  for (const s of scenarios) {
    for (const p of s.postes) {
      const v = p.valorisation;
      const paires: [ValeurSensible, ValeurEconomique][] =
        v.mode === "unitaire" ? [["quantite", v.quantite], ["prixUnitaire", v.prixUnitaire]] : [["montant", v.montant]];
      for (const [valeur, x] of paires) {
        const cible = { scenario: s.id, poste: p.id, valeur };
        const actuelle = valeurNumerique(x);
        if (actuelle === null && !avecPlage.has(cleSensibilite(cible))) continue;
        liste.push({ ...cible, cle: cleSensibilite(cible), libelle: p.libelle, actuelle, unite: "unite" in x ? x.unite : null });
      }
    }
  }
  return liste;
}

const valeurNumerique = (v: ValeurEconomique): number | null => ("valeur" in v ? v.valeur : null);

/** Plages dont la valeur visée n'existe plus (poste ou scénario retiré, mode de valorisation changé). */
export function sansPlagesOrphelines(scenarios: readonly ScenarioEconomique[], sensibilites: readonly Sensibilite[]): Sensibilite[] {
  const etude = { scenarios } as Pick<EtudeEconomique, "scenarios"> as EtudeEconomique;
  return sensibilites.filter((s) => valeurVisee(etude, s) !== null);
}

export interface SaisiePlage { readonly basse: string; readonly haute: string; readonly justification: string }
export const plageVide = (): SaisiePlage => ({ basse: "", haute: "", justification: "" });

export function saisieDePlage(s: Sensibilite | undefined, format: (n: number) => string = String): SaisiePlage {
  return s ? { basse: format(s.basse), haute: format(s.haute), justification: s.justification } : plageVide();
}

export type LecturePlage =
  | { etat: "vide" }
  | { etat: "incomplete"; motif: string }
  | { etat: "saisie"; plage: Sensibilite };

/** Plage du document depuis la saisie ; l'auteur est fixé par le serveur (compte connecté). */
export function plageDeSaisie(s: SaisiePlage, cible: Cible & { readonly unite: string | null }): LecturePlage {
  if (!s.basse.trim() && !s.haute.trim() && !s.justification.trim()) return { etat: "vide" };
  const basse = nombreHypothese(s.basse);
  const haute = nombreHypothese(s.haute);
  if (basse === null || haute === null) return { etat: "incomplete", motif: M.motifBornes };
  if (!s.justification.trim()) return { etat: "incomplete", motif: M.motifJustification };
  return {
    etat: "saisie",
    // Sans unité actuelle (valeur non numérique), la plage garde un marqueur que le contrôle refuse.
    plage: { scenario: cible.scenario, poste: cible.poste, valeur: cible.valeur, unite: cible.unite ?? "-", basse, haute, justification: s.justification.trim(), auteur: "compte-connecte" },
  };
}

/** Remplace la plage d'une valeur (ou la retire si `plage` est nulle), sans toucher les autres. */
export function avecPlage(liste: readonly Sensibilite[], cible: Cible, plage: Sensibilite | null): Sensibilite[] {
  const cle = cleSensibilite(cible);
  const reste = liste.filter((s) => cleSensibilite(s) !== cle);
  return plage ? [...reste, plage] : reste;
}


/** Motif d'un refus ; celui qui porte un nombre est rendu dans la langue (hors traduction). */
export function motifRefus(r: RefusSensibilite, langue: Langue, format: (n: number) => string): { texte: string; chiffre: boolean } {
  switch (r.code) {
    case "hors-bornes": return { texte: gabarit(TEXTES_CHIFFRES_STUDIO06[langue].horsBornes, format(r.actuelle)), chiffre: true };
    case "bornes-inversees": return { texte: M.motifInversees, chiffre: false };
    case "valeur-non-numerique": return { texte: M.motifNonNumerique, chiffre: false };
    case "plage-en-double": return { texte: M.motifDouble, chiffre: false };
    // Revue G1 (suite #881) : les unités saisies (« Dalle 1,2 ») ne repassent pas par le traducteur du DOM.
    case "unite-differente": return { texte: gabarit(modeleInterface(M.motifUnite, langue), uniteAffichee(r.declaree), uniteAffichee(r.actuelle)), chiffre: true };
    case "scenario-inconnu": case "poste-inconnu": return { texte: M.motifPosteInconnu, chiffre: false };
  }
}

export function libelleValeur(v: ValeurVariable, nomScenario: string, langue: Langue): string {
  const T = TEXTES_CHIFFRES_STUDIO06[langue];
  const t = v.valeur === "quantite" ? T.optionQuantite : v.valeur === "prixUnitaire" ? T.optionPrixUnitaire : T.optionMontant;
  return gabarit(t, v.libelle, nomScenario);
}

/** Origine d'un écart en texte ; celle qui porte des valeurs est rendue dans la langue (hors traduction). */
export function origineAffichee(o: OrigineEcart, langue: Langue, format: (n: number) => string): { texte: string; chiffre: boolean } {
  const valeur = (v: ValeurNumerique) => `${format(v.valeur)} ${uniteAffichee(v.unite)}`;
  // Même unité des deux côtés : elle n'est écrite qu'une fois (« de 1 200 à 1 080 m² »).
  const de = (x: ValeurNumerique, y: ValeurNumerique) => (memeUnite(x.unite, y.unite) ? format(x.valeur) : valeur(x));
  const T = TEXTES_CHIFFRES_STUDIO06[langue];
  switch (o.code) {
    case "quantite": return { texte: gabarit(T.quantite, de(o.de, o.a), valeur(o.a)), chiffre: true };
    case "prix-unitaire": return { texte: gabarit(T.prixUnitaire, de(o.de, o.a), valeur(o.a)), chiffre: true };
    case "montant": return { texte: gabarit(T.montant, de(o.de, o.a), valeur(o.a)), chiffre: true };
    case "present-reference-seulement": return { texte: M.presentReference, chiffre: false };
    case "present-compare-seulement": return { texte: M.presentCompare, chiffre: false };
    case "non-evalue-des-deux-cotes": return { texte: M.manquantDeuxCotes, chiffre: false };
    case "non-evalue-reference": return { texte: M.nonEvalueReference, chiffre: false };
    case "non-evalue-compare": return { texte: M.nonEvalueCompare, chiffre: false };
    case "categorie-differente": return { texte: M.categorieDifferente, chiffre: false };
    case "couverture-differente": return { texte: M.couvertureDifferente, chiffre: false };
    case "mode-different": return { texte: M.modeDifferent, chiffre: false };
    case "calendrier": return { texte: M.calendrierDifferent, chiffre: false };
  }
}

/** Écart de couverture : « +1 poste valorisé », ou « non comparable ». */
export function ecartCouverture(n: number | null): string {
  if (n === null) return M.nonComparable;
  const signe = n > 0 ? `+${n}` : String(n);
  return (Math.abs(n) > 1 ? M.ecartCouvertureN : M.ecartCouvertureUn).replace("{0}", signe);
}
