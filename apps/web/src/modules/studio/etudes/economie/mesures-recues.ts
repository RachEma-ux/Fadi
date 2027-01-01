/**
 * QA-29 (Studio 06) : lecture des mesures reçues de Studio 05 et état de chaque poste lié. Pur, sans React ni DOM. La
 * règle de reprise est celle du modèle (`reprendreMesure`, `situationMesure`) ; rien n'est converti ni repris d'office.
 */
import {
  GRANDEURS_ENVOYEES, FORMAT_RESULTAT_PUBLIE, refusPourPoste, situationMesure, uniteAttendue, type GrandeurEnvoyee, type MesureEnvoyee, type PosteEconomique,
  type PublicationRecue, type ResultatPublie, type ScenarioEconomique, type SituationMesure, type ValeurEconomique,
} from "@parcours/domain-model";
import { uniteAffichee } from "@parcours/domain-model";
import { accorder } from "./gabarit";
import { TEXTES_MESURES_STUDIO06 } from "./messages";

type Langue = keyof typeof TEXTES_MESURES_STUDIO06;
const objet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const texte = (v: unknown): v is string => typeof v === "string" && v !== "";
const numero = (v: unknown): v is string => typeof v === "string" && /^[1-9]\d{0,17}$/.test(v);
const entier = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;

function mesureValide(m: unknown): m is MesureEnvoyee {
  return objet(m) && texte(m.cle) && entier(m.rang) && texte(m.mesureLe) && !Number.isNaN(Date.parse(m.mesureLe))
    && (m.methode === null || (objet(m.methode) && texte(m.methode.id) && texte(m.methode.revision)))
    && (m.valeurs === null || (Array.isArray(m.valeurs) && m.valeurs.every((v: unknown) => objet(v)
      && GRANDEURS_ENVOYEES.includes(v.grandeur as GrandeurEnvoyee) && typeof v.valeur === "number" && Number.isFinite(v.valeur) && texte(v.unite))))
    && Array.isArray(m.limites) && m.limites.every(texte) && entier(m.limitesNonReprises);
}

function resultatValide(r: unknown): r is ResultatPublie {
  return objet(r) && r.format === FORMAT_RESULTAT_PUBLIE && objet(r.publication) && numero(r.publication.id) && numero(r.publication.etude)
    && entier(r.publication.revision) && texte(r.publication.empreinte) && Array.isArray(r.mesures) && r.mesures.every(mesureValide);
}

/** Publications reçues ; `null` si la réponse n'est pas celle attendue : l'écran le dit plutôt que d'en taire une partie. */
export function lireRecues(v: unknown): PublicationRecue[] | null {
  if (!objet(v) || !Array.isArray(v.recues)) return null;
  const recues = v.recues.map((r: unknown): PublicationRecue | null => (objet(r) && objet(r.publication) && numero(r.publication.id) && numero(r.publication.etude)
    && (r.resultat === null || resultatValide(r.resultat))
    ? { publication: { id: r.publication.id, etude: r.publication.etude }, resultat: r.resultat, ...(r.archivee === true ? { archivee: true } : {}) } : null));
  return recues.every((r) => r !== null) ? recues as PublicationRecue[] : null;
}

/** Une publication par étude de site : la plus récente qui se relit. */
export function dernieres(recues: readonly PublicationRecue[]): ResultatPublie[] {
  const par = new Map<string, ResultatPublie>();
  for (const { resultat: r } of recues) {
    const vue = r && par.get(r.publication.etude);
    if (r && (!vue || BigInt(vue.publication.id) < BigInt(r.publication.id))) par.set(r.publication.etude, r);
  }
  return [...par.values()].sort((a, b) => (BigInt(a.publication.id) < BigInt(b.publication.id) ? 1 : -1));
}

export interface PosteLie { readonly scenario: ScenarioEconomique; readonly poste: PosteEconomique; readonly situation: SituationMesure }

export const postesLies = (scenarios: readonly ScenarioEconomique[], recues: readonly PublicationRecue[]): PosteLie[] =>
  scenarios.flatMap((scenario) => scenario.postes.flatMap((poste) => {
    const situation = situationMesure(poste, recues);
    return situation ? [{ scenario, poste, situation }] : [];
  }));

export const aMettreAJour = (l: PosteLie): boolean => l.situation.etat === "a-mettre-a-jour" && l.situation.nature === "modifiee";

/** Une ligne, ce qui demande un geste d'abord. */
export function resumeMesures(recues: readonly PublicationRecue[], lies: readonly PosteLie[], langue: Langue): string {
  const T = TEXTES_MESURES_STUDIO06[langue];
  const courantes = dernieres(recues).flatMap((r) => r.mesures);
  const reprises = new Set(lies.flatMap((l) => (l.situation.etat === "source-retiree" ? [] : [l.poste.mesure!.mesure.cle])));
  const evaluees = courantes.filter((m) => m.valeurs !== null);
  const compte = (n: number, c: { readonly une: string; readonly n: string }) => (n === 0 ? [] : [accorder(c, n, langue)]);
  const retirees = lies.filter((l) => l.situation.etat === "source-retiree").length;
  const aReprendre = evaluees.filter((m) => !reprises.has(m.cle)).length;
  const gestes = [
    ...compte(lies.filter(aMettreAJour).length, T.aMettreAJour),
    ...compte(lies.filter((l) => l.situation.etat === "absente-de-la-revision").length, T.aVerifier),
    ...compte(retirees, T.postesConcernes),
  ];
  if (gestes.length > 0) return gestes.join(", ");
  if (courantes.length === 0) return T.retiree;
  return [...(aReprendre > 0 ? compte(aReprendre, T.aReprendre) : compte(evaluees.length, T.reprises)),
    ...compte(courantes.length - evaluees.length, T.nonEvaluees)].join(", ");
}

/** Quantité affichée : deux décimales au plus, l'unité jamais séparée du nombre. */
export function quantiteAffichee(v: { readonly valeur: number; readonly unite: string }, nombre: (n: number) => string, langue: Langue): string {
  const n = nombre(Math.round(v.valeur * 100) / 100);
  return v.unite === "%" ? `${n}${langue === "fr" ? "\u00a0" : ""}%` : `${n}\u00a0${uniteAffichee(v.unite)}`;
}

export const valeurDuPoste = (p: PosteEconomique): Extract<ValeurEconomique, { valeur: number }> | null =>
  (p.valorisation.mode === "unitaire" && "valeur" in p.valorisation.quantite ? p.valorisation.quantite : null);

/** Postes du scénario qui peuvent recevoir cette unité. */
export const postesPossibles = (s: ScenarioEconomique, unite: string): PosteEconomique[] => s.postes.filter((p) => refusPourPoste(p, unite) === null);

/** Postes du scénario chiffrés dans une autre unité : nommés avec elle, rien n'est converti. */
export const postesAutreUnite = (s: ScenarioEconomique, unite: string): { poste: PosteEconomique; unite: string }[] =>
  s.postes.flatMap((p) => (refusPourPoste(p, unite) === "unite-differente" ? [{ poste: p, unite: uniteAffichee(uniteAttendue(p) ?? "") }] : []));

/** Remet un poste tel qu'il était avant une reprise ; le reste du scénario ne change pas. */
export const remettrePoste = (s: ScenarioEconomique, avant: PosteEconomique): ScenarioEconomique => ({
  ...s, revision: s.revision + 1,
  postes: s.postes.map((p) => {
    if (p.id !== avant.id || p.valorisation.mode !== "unitaire" || avant.valorisation.mode !== "unitaire") return p;
    const { mesure: _m, ...reste } = p;
    return { ...reste, valorisation: { ...p.valorisation, quantite: avant.valorisation.quantite }, ...(avant.mesure ? { mesure: avant.mesure } : {}) };
  }),
});
