import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

/**
 * Studio 06 · sections pliables : ouverture de chaque section de la page, tenue au-dessus des onglets. Une section
 * ouverte par la personne le reste quand elle change d'onglet, enregistre ou rouvre le contenu ; rien n'est gardé
 * d'une visite à l'autre. Les clés sont fixes (« cadrer-etude », « donnees-sources »…).
 */
interface Sections {
  ouvertes: ReadonlySet<string>;
  basculer: (cle: string, ouverte: boolean) => void;
}

const SectionsEtude = createContext<Sections | null>(null);

export function useSectionsEtude(initiales: readonly string[] = []) {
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
  const valeur = useMemo<Sections>(() => ({ ouvertes, basculer }), [ouvertes, basculer]);
  return { valeur, basculer, reinitialiser };
}

export function FournisseurSections({ valeur, children }: { valeur: Sections; children: ReactNode }) {
  return <SectionsEtude.Provider value={valeur}>{children}</SectionsEtude.Provider>;
}

/**
 * Propriétés de SectionPliee pour la section `cle` : ouverture tenue par la page. Hors page (essais d'un composant
 * seul), la section garde son ouverture d'elle-même, pliée par défaut.
 */
export function useSection(cle: string): { ouverte: boolean; surBascule?: (ouverte: boolean) => void } {
  const s = useContext(SectionsEtude);
  return useMemo(() => (s ? { ouverte: s.ouvertes.has(cle), surBascule: (o: boolean) => s.basculer(cle, o) } : { ouverte: false }), [s, cle]);
}
