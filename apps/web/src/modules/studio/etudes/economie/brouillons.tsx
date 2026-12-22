import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from "react";

/**
 * Studio 06 · formulaires commencés mais pas encore dans l'étude (poste, étape, territoire, plage ou taux incomplet). Ils
 * ne partent pas avec un enregistrement : la page demande avant de les effacer.
 */
export class Brouillons {
  private readonly actifs = new Set<object>();
  ajouter(o: object): () => void { this.actifs.add(o); return () => { this.actifs.delete(o); }; }
  aucun(): boolean { return this.actifs.size === 0; }
}
const Contexte = createContext<Brouillons | null>(null);
export function useBrouillons(): Brouillons { return useMemo(() => new Brouillons(), []); }
export function FournisseurBrouillons({ valeur, children }: { valeur: Brouillons; children: ReactNode }) {
  return <Contexte.Provider value={valeur}>{children}</Contexte.Provider>;
}

/** Déclare un formulaire en cours tant que `actif` est vrai. Hors page (essais d'un composant seul), sans effet. */
export function useBrouillon(actif: boolean): void {
  const b = useContext(Contexte);
  useEffect(() => (actif && b ? b.ajouter({}) : undefined), [actif, b]);
}

/** Vrai si `saisie` a changé depuis l'ouverture du formulaire `cle` (`null` : fermé). */
export function useModifieeDepuis(cle: string | null, saisie: unknown): boolean {
  const contenu = JSON.stringify(saisie ?? null);
  const ouverture = useRef<{ cle: string | null; contenu: string }>({ cle, contenu });
  if (ouverture.current.cle !== cle) ouverture.current = { cle, contenu };
  return cle !== null && ouverture.current.contenu !== contenu;
}
