/**
 * Section pliable de la Planche (`<details>` natif : clavier et lecteurs d'écran sans code). Pliée par défaut, elle garde
 * son résumé d'une ligne et, s'il y en a un, son avertissement.
 */
import type { ReactNode } from "react";
import { IconeSandbox } from "../pictogrammes/Pictogramme";

export function SectionPliable({ titre, resume, alerte = false, className = "", children, ...donnees }: { titre: ReactNode; resume?: ReactNode; alerte?: boolean; className?: string; children: ReactNode } & { readonly [cle: `data-${string}`]: string | number | undefined }) {
  return (
    <details className={`planche-section-pliable ${className}`.trim()} {...donnees}>
      <summary onKeyDown={(e) => e.stopPropagation()}>
        <span className="planche-section-titre">{titre}</span>
        {resume !== undefined && (
          <span className={`planche-section-resume${alerte ? " est-alerte" : ""}`}>
            {alerte && <IconeSandbox nom="constatAttention" />} <span>{resume}</span>
          </span>
        )}
      </summary>
      <div className="planche-section-corps">{children}</div>
    </details>
  );
}
