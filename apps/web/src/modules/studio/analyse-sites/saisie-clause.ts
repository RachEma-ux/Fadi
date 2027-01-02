import {
  idClause, MOTIF_AVIS_MAX, type AvisClause, type AvisSigne, type ComparaisonEvaluee, type ControleClause, type IntentionComparaison,
  type RevisionEtude,
} from "@parcours/domain-model";
import type { Constat } from "./contraintes-client";

type Contrainte = IntentionComparaison["contraintes"][number];
type ContrainteLue = ComparaisonEvaluee["variantes"][number]["contraintes"][number];

/** Avis en cours de saisie. Vide tant que la personne n'a rien choisi : rien n'est proposé. */
export type AvisSaisi = Omit<AvisClause, "avis"> & { avis: "" | AvisClause["avis"] };

/** Clause d'un règlement telle qu'elle est saisie. La définition exacte de la clause est celle de la ligne. */
export interface LigneClause {
  couche: string;
  version: string;
  date: string;
  code: string;
  avis: readonly AvisSaisi[];
}

export type ErreursClause = Partial<Record<"couche" | "date" | "clause" | "motif", true>>;

export const clauseVide = (date: string): LigneClause => ({ couche: "", version: "", date, code: "", avis: [] });

const memeReference = (a: RevisionEtude, b: RevisionEtude | undefined) => a.id === b?.id && a.revision === b.revision;

/** Clause choisie dans une lecture GeoData, ou `undefined` si la lecture ne donne pas son empreinte. */
export function definitionDeClause(couche: string, { code, empreinte }: Pick<Constat, "code" | "empreinte">): RevisionEtude | undefined {
  return empreinte ? { id: idClause({ couche, code }), revision: empreinte } : undefined;
}

export const ouvrirClause = ({ couche, version, code, date, avis }: ControleClause): LigneClause => ({ couche, version, date, code, avis });

/** Avis d'une variante, s'il a été donné pour cette clause et cette révision ; sinon il est à revoir. */
export function avisDe(
  clause: LigneClause, definition: RevisionEtude | undefined, scenario: RevisionEtude,
): { avis: AvisSaisi; aRevoir: boolean } | null {
  const avis = clause.avis.find(a => a.scenario.id === scenario.id);
  return avis ? { avis, aRevoir: !memeReference(avis.scenario, scenario) || !memeReference(avis.definition, definition) } : null;
}

/** Remplace l'avis d'une variante par celui que la personne vient de saisir, pour la clause et la révision affichées. */
export function saisirAvis(clause: LigneClause, avis: AvisSaisi): LigneClause {
  return { ...clause, avis: [...clause.avis.filter(a => a.scenario.id !== avis.scenario.id), ...(avis.avis ? [avis] : [])] };
}

export const motifManquant = (avis: AvisSaisi): boolean => !avis.motif.trim();

export function controlerClause(clause: LigneClause, definition: RevisionEtude | undefined): ErreursClause {
  return {
    ...(clause.couche ? {} : { couche: true }),
    ...(clause.date ? {} : { date: true }),
    ...(definition ? {} : { clause: true }),
    ...(clause.avis.some(motifManquant) ? { motif: true } : {}),
  };
}

export function contrainteDeClause(id: string, definition: RevisionEtude | undefined, clause: LigneClause): Contrainte | null {
  if (!definition || Object.keys(controlerClause(clause, definition)).length) return null;
  const { couche, version, code, date } = clause;
  const avis = clause.avis.flatMap(({ scenario, definition: jugee, avis: rendu, motif }) =>
    rendu ? [{ scenario, definition: jugee, avis: rendu, motif: motif.trim().slice(0, MOTIF_AVIS_MAX) }] : []);
  return { id, definition, controle: { type: "clause", couche, version, code, date, avis } };
}

/** L'avis d'une variante retirée de la comparaison ne s'enregistre pas. */
export function pourVariantes(contrainte: Contrainte, variantes: readonly { scenario: RevisionEtude }[]): Contrainte {
  const { controle } = contrainte;
  if (controle.type !== "clause") return contrainte;
  return { ...contrainte, controle: { ...controle, avis: controle.avis.filter(a => variantes.some(v => v.scenario.id === a.scenario.id)) } };
}

/** Contrôle lu dans la révision enregistrée pour une variante, tant que la saisie n'a rien changé qui le concerne. */
export function controleValable(
  controle: ContrainteLue | undefined, enregistree: Contrainte | undefined, clause: LigneClause, definition: RevisionEtude | undefined,
  scenario: RevisionEtude,
): ContrainteLue | null {
  if (!controle || enregistree?.controle.type !== "clause" || !memeReference(enregistree.definition, definition)
    || enregistree.controle.date !== clause.date) return null;
  const avant = enregistree.controle.avis.find(a => a.scenario.id === scenario.id);
  const maintenant = clause.avis.find(a => a.scenario.id === scenario.id);
  return avant?.avis === maintenant?.avis && avant?.motif === maintenant?.motif?.trim()
    && avant?.definition.revision === maintenant?.definition.revision && avant?.scenario.revision === maintenant?.scenario.revision ? controle : null;
}

/** Auteur et date que le serveur a gardés pour cet avis, s'il est enregistré. */
export function signatureDe(avis: AvisSaisi, controle: ContrainteLue | undefined): AvisSigne | null {
  const signe = controle && "avis" in controle ? controle.avis : undefined;
  return signe && signe.avis === avis.avis && signe.motif === avis.motif && memeReference(signe.scenario, avis.scenario)
    && memeReference(signe.definition, avis.definition) ? signe : null;
}

/** Une conclusion fondée sur un avis ne vaut plus dès que la clause ou la variante a changé ; elle reste lisible dans son sceau. */
export const avisPerime = (etat: string | null, change: boolean): boolean => change && (etat === "satisfaite" || etat === "echouee");
