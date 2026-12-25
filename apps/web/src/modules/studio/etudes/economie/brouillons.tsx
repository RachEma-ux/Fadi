import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from "react";
import type { ChampErreur } from "./champ-erreur";

/** Où se trouve un formulaire : onglet, section (`data-section`) et sélecteur de son bloc. */
export interface LieuFormulaire { onglet: ChampErreur["onglet"] | "publier"; section: string; bloc: string }

/**
 * Studio 06 · formulaires commencés mais pas encore dans l'étude (poste, étape, territoire, plage ou taux incomplet). Ils
 * ne partent pas avec un enregistrement : la page demande avant de les effacer.
 */
export class Brouillons {
  private readonly actifs = new Set<LieuFormulaire>();
  ajouter(lieu: LieuFormulaire): () => void { const l = { ...lieu }; this.actifs.add(l); return () => { this.actifs.delete(l); }; }
  /** Un formulaire de l'étude est-il commencé ? Un texte de publication est-il écrit ? L'un et l'autre ont leur phrase. */
  enCours(): { formulaire: boolean; publication: boolean } {
    const publier = [...this.actifs].filter((l) => l.onglet === "publier").length;
    return { formulaire: this.actifs.size > publier, publication: publier > 0 };
  }
  aucun(): boolean { return this.actifs.size === 0; }
  /** Formulaire commencé en premier, où « Revenir au formulaire » ramène ; `null` sans formulaire. */
  premier(): LieuFormulaire | null { return this.actifs.values().next().value ?? null; }
}
const Contexte = createContext<Brouillons | null>(null);
export function useBrouillons(): Brouillons { return useMemo(() => new Brouillons(), []); }
export function FournisseurBrouillons({ valeur, children }: { valeur: Brouillons; children: ReactNode }) {
  return <Contexte.Provider value={valeur}>{children}</Contexte.Provider>;
}

/** Déclare un formulaire en cours tant que `actif` est vrai. Hors page (essais d'un composant seul), sans effet. */
export function useBrouillon(actif: boolean, onglet: LieuFormulaire["onglet"], section: string, bloc: string): void {
  const b = useContext(Contexte);
  useEffect(() => (actif && b ? b.ajouter({ onglet, section, bloc }) : undefined), [actif, b, onglet, section, bloc]);
}

/** Vrai si `saisie` a changé depuis l'ouverture du formulaire `cle` (`null` : fermé). */
export function useModifieeDepuis(cle: string | null, saisie: unknown): boolean {
  const contenu = JSON.stringify(saisie ?? null);
  const ouverture = useRef<{ cle: string | null; contenu: string }>({ cle, contenu });
  if (ouverture.current.cle !== cle) ouverture.current = { cle, contenu };
  return cle !== null && ouverture.current.contenu !== contenu;
}
