import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { brouillonGarde, cleBrouillonGarde, cleReglageGarde, memeContenu, saisiePour, viderBrouillonGarde } from "../../../../lib/saisie-gardee";
import { useBrouillonGarde } from "../../../../lib/use-saisie-gardee";

/**
 * Studio 06 · ce qui revient quand on quitte la page puis qu'on y retourne : le formulaire commencé (poste, étape,
 * territoire, taux ou plage incomplets, texte de publication) et l'étude où il se trouve. Tout passe par la saisie gardée
 * de Fadi : effacé avec elle à la déconnexion et au changement de compte.
 */
const FORMULAIRES = ["poste", "demande", "diagnostic", "taux", "plage"] as const;
type NomFormulaire = (typeof FORMULAIRES)[number];
/** Un seul élément de clé par étude : la clé de l'étude porte elle-même des séparateurs. */
const objet = (etude: string) => `studio06-formulaires/${etude.replaceAll(":", "/")}`;
export const cleFormulaire = (etude: string, nom: NomFormulaire | "publication"): string => cleBrouillonGarde(objet(etude), nom);
export const formulaireCommence = (etude: string): boolean => [...FORMULAIRES, "publication" as const].some((n) => brouillonGarde(cleFormulaire(etude, n)));
/** L'éditeur repart de ce que porte le serveur : ses formulaires aussi. Le texte de publication suit sa propre règle. */
export function oublierFormulaires(etude: string): void {
  for (const n of FORMULAIRES) viderBrouillonGarde(cleFormulaire(etude, n), () => true);
}

/** Étude à laquelle appartiennent les formulaires affichés (clé de sa saisie gardée). */
export const EtudeDesFormulaires = createContext<string | null>(null);

interface Formulaire<T> {
  /** Ce dont dépend le formulaire (scénario affiché) : un autre le ferme. */
  readonly cible: string;
  readonly depart: T;
  readonly saisie: T;
  /** Quelque chose serait perdu en le fermant ; sinon il n'est pas gardé. */
  readonly commence: boolean;
}

/** Formulaire ouvert dans l'étude, gardé quand on quitte la page dès qu'il est commencé. `saisie` : `null`, il est fermé. */
export function useFormulaireEtude<T>(nom: NomFormulaire, cible: string) {
  // Hors page (essais d'un composant seul) : une clé pour cet affichage.
  const [seul] = useState(() => `hors-page-${crypto.randomUUID()}`);
  const [f, poser] = useBrouillonGarde<Formulaire<T> | null>(cleFormulaire(useContext(EtudeDesFormulaires) ?? seul, nom), null, (v) => v?.commence === true);
  const autre = f !== null && f.cible !== cible;
  useEffect(() => { if (autre) poser(null); }, [autre, poser]);
  const actions = useMemo(() => ({
    ouvrir: (depart: T) => poser({ cible, depart, saisie: depart, commence: false }),
    /** `commence` : sans lui, tout écart avec le formulaire tel qu'il s'est ouvert. */
    modifier: (saisie: T, commence?: boolean) => poser((c) => {
      const depart = c?.cible === cible ? c.depart : saisie;
      return { cible, depart, saisie, commence: commence ?? !memeContenu(saisie, depart) };
    }),
    fermer: () => poser(null),
  }), [cible, poser]);
  return { saisie: f === null || autre ? null : f.saisie, commence: f !== null && !autre && f.commence, ...actions };
}

/** Étude ouverte au moment de quitter la page ; aucune si rien n'y restait à enregistrer. */
const CLE_QUITTEE = cleReglageGarde("studio06-etude-quittee");
export function noterEtudeQuittee<T extends { cle: string }>(q: T | null): void { saisiePour<T | null>(CLE_QUITTEE, null, memeContenu).taper(q); }
export function etudeQuittee<T extends { cle: string }>(): T | null {
  const q = saisiePour<T | null>(CLE_QUITTEE, null, memeContenu).etat().saisie;
  return q && (brouillonGarde(q.cle) || formulaireCommence(q.cle)) ? q : null;
}

/** Onglet et scénario affichés en quittant l'étude `etude` : le formulaire commencé se retrouve où il était. */
export interface VueQuittee { readonly onglet: string; readonly scenario: string | null }
const cleVue = (etude: string) => cleReglageGarde(objet(etude), "vue");
export const vueQuittee = (etude: string): VueQuittee | null => saisiePour<VueQuittee | null>(cleVue(etude), null, memeContenu).etat().saisie;
export function noterVueQuittee(etude: string, vue: VueQuittee): void {
  saisiePour<VueQuittee | null>(cleVue(etude), null, memeContenu).taper(brouillonGarde(etude) || formulaireCommence(etude) ? vue : null);
}
