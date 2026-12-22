import type { ReactNode } from "react";
import { Icon } from "./Icon";
import "./section-pliee.css";

/** Section pliée par défaut, avec un résumé d'une ligne toujours visible : même forme que celles du Studio 05. */
export function SectionPliee({ titre, resume, onOuverture, children }: {
  titre: ReactNode;
  resume: string;
  /** Pour ne lire le contenu qu'une fois la section ouverte. */
  onOuverture?: (ouverte: boolean) => void;
  children: ReactNode;
}) {
  return (
    <details className="section-pliee" onToggle={(e) => onOuverture?.(e.currentTarget.open)}>
      <summary><Icon name="chevron-right" size={16} /><span className="section-pliee-titre">{titre}</span><span className="section-pliee-resume">{resume}</span></summary>
      {children}
    </details>
  );
}
