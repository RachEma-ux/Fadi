import { useCallback, useState, type ComponentProps, type ReactNode } from "react";
import { SommairePliable } from "../SommairePliable";

/** Sections ouvertes par la personne, gardées par l'hôte : un panneau recréé ne les replie pas. */
export interface SectionsOuvertes {
  readonly ouvertes: ReadonlySet<string>;
  basculer(nom: string, ouverte: boolean): void;
}

/** Toutes pliées au départ. */
export function useSections(): SectionsOuvertes {
  const [ouvertes, changer] = useState<ReadonlySet<string>>(() => new Set());
  const basculer = useCallback((nom: string, ouverte: boolean) => changer(avant => {
    if (avant.has(nom) === ouverte) return avant;
    const suite = new Set(avant);
    if (ouverte) suite.add(nom); else suite.delete(nom);
    return suite;
  }), []);
  return { ouvertes, basculer };
}

/** Section du diagramme : flèche commune, titre et résumé d'une ligne. */
export function SectionPliable({ nom, sections, children, ...sommaire }: {
  nom: string; sections: SectionsOuvertes; children: ReactNode;
} & Pick<ComponentProps<typeof SommairePliable>, "titre" | "resume" | "avant">) {
  return <details className="gd-section-diagramme" data-gd-section={nom} open={sections.ouvertes.has(nom)}
    onToggle={e => { if (e.target === e.currentTarget) sections.basculer(nom, e.currentTarget.open); }}>
    <SommairePliable {...sommaire} />
    {children}
  </details>;
}
