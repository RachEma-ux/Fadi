import type { ChampErreur } from "./champ-erreur";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

/**
 * Studio 06 · sections pliables : ouverture de chaque section de la page, tenue au-dessus des onglets. Une section
 * ouverte par la personne le reste quand elle change d'onglet, enregistre ou rouvre le contenu ; rien n'est gardé
 * d'une visite à l'autre. Les clés sont fixes (« cadrer-etude », « donnees-sources »…).
 */
interface Sections {
  ouvertes: ReadonlySet<string>;
  basculer: (cle: string, ouverte: boolean) => void;
  /** Sections dont le dernier enregistrement a été refusé : leur résumé dit « Bloquant ». */
  refus: ReadonlySet<string>;
  /** Champ en cause du dernier refus (valeur, scénario), pour que la section l'affiche. */
  champ: ChampErreur | null;
}

const AUCUNE: ReadonlySet<string> = new Set();

const SectionsEtude = createContext<Sections | null>(null);

export function useSectionsEtude(initiales: readonly string[] = [], refus: ReadonlySet<string> = AUCUNE, champ: ChampErreur | null = null) {
  const [ouvertes, setOuvertes] = useState<ReadonlySet<string>>(() => new Set(initiales));
  const basculer = useCallback((cle: string, ouverte: boolean) => {
    setOuvertes((c) => {
      if (c.has(cle) === ouverte) return c;
      const n = new Set(c);
      if (ouverte) n.add(cle); else n.delete(cle);
      return n;
    });
  }, []);
  /** Remet toutes les sections pliées, sauf `cles` ouvertes (nouvelle étude, étude ouverte). */
  const reinitialiser = useCallback((cles: readonly string[] = []) => setOuvertes(new Set(cles)), []);
  const valeur = useMemo<Sections>(() => ({ ouvertes, basculer, refus, champ }), [ouvertes, basculer, refus, champ]);
  return { valeur, basculer, reinitialiser };
}

export function FournisseurSections({ valeur, children }: { valeur: Sections; children: ReactNode }) {
  return <SectionsEtude.Provider value={valeur}>{children}</SectionsEtude.Provider>;
}

/**
 * Propriétés de SectionPliee pour la section `cle` : ouverture tenue par la page. Hors page (essais d'un composant
 * seul), la section garde son ouverture d'elle-même, pliée par défaut.
 */
export function useSection(cle: string): { cle: string; ouverte: boolean; surBascule?: (ouverte: boolean) => void } {
  const s = useContext(SectionsEtude);
  return useMemo(() => (s ? { cle, ouverte: s.ouvertes.has(cle), surBascule: (o: boolean) => s.basculer(cle, o) } : { cle, ouverte: false }), [s, cle]);
}

/** Vrai si le dernier enregistrement a été refusé à cause de la section `cle` (style bloquant jusqu'au suivant). */
export function useRefus(cle: string): boolean {
  return useContext(SectionsEtude)?.refus.has(cle) ?? false;
}

/** Champ en cause du dernier refus s'il est dans la section `cle` (plage d'une autre valeur, poste d'un autre scénario). */
export function useChampRefuse(cle: string): ChampErreur | null {
  const c = useContext(SectionsEtude)?.champ ?? null;
  return c?.section === cle ? c : null;
}
