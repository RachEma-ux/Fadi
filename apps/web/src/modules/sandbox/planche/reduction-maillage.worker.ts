/// <reference lib="webworker" />
/**
 * Travailleur « Réduire le maillage » (cas 4, lot C1, suite point 4 : D3-F15b-001) : calcule l'aperçu de la réduction
 * d'un contenu hors du fil principal. Rien n'est posé ici : le fil principal pose l'aperçu rendu, en un seul pas.
 */
import { calculerRecalculVolume, type IssueRecalculVolume, type TravailRecalculVolume, apercuReductionContenu, type Contexte, type OptionsReduction, type ResultatApercuReduction } from "@parcours/sandbox-planche-model";

export interface DemandeReduction {
  readonly contenu: Contexte;
  readonly nom: string;
  readonly options: OptionsReduction;
  readonly occurrences: number;
  /** Plus grand agrandissement de la définition dans le dessin (écart comparé dans le dessin). */
  readonly echelle: number;
}

export interface ReponseReduction {
  readonly resultat: ResultatApercuReduction;
  readonly ms: number;
}

export type DemandeTravailleurMaillage=DemandeReduction|
  {readonly genre:"volume"; readonly travail:TravailRecalculVolume};
export type ReponseTravailleurMaillage=ReponseReduction|
  {readonly genre:"volume";readonly resultat:IssueRecalculVolume;readonly ms:number}|
  {readonly genre:"erreur-volume";readonly message:string};

self.onmessage = async (e:MessageEvent<DemandeTravailleurMaillage>) => {
  const t0 = performance.now();
  const d=e.data;
  if ("genre" in d) {
    try {
      const {chargerBooleens}=await import("./booleens-manifold");
      const moteur=await chargerBooleens(), debut=performance.now();
      const resultat=calculerRecalculVolume(d.travail,moteur);
      (self as unknown as Worker).postMessage({genre:"volume",resultat,ms:performance.now()-debut} satisfies ReponseTravailleurMaillage);
    } catch(err){
      (self as unknown as Worker).postMessage({genre:"erreur-volume",message:err instanceof Error?err.message:String(err)} satisfies ReponseTravailleurMaillage);
    }
    return;
  }
  const resultat = apercuReductionContenu(d.contenu, d.nom, d.options, d.occurrences, d.echelle);
  (self as unknown as Worker).postMessage({ resultat, ms: Math.round(performance.now() - t0) } satisfies ReponseReduction);
};
