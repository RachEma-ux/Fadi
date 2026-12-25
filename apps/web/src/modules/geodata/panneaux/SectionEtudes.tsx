import type { ReactNode } from "react";
import type { SectionEtudes as Cle } from "../etat/sections-etudes";
import type { IconeTabler } from "./IconeTabler";
import { SommairePliable } from "./SommairePliable";

/** Pliage commun aux six sections. Le contenu reste monté : une saisie en cours se retrouve en rouvrant. */
export interface Pliage { ouverte(cle: Cle): boolean; basculer(cle: Cle, ouverte: boolean): void }

export function SectionEtudes({ cle, marque, icone, titre, resume, pliage, children }: {
  cle: Cle; /** Repère propre au formulaire de la section. */ marque?: `data-gd-${string}`; icone: Parameters<typeof IconeTabler>[0]["nom"]; titre: string; resume: ReactNode; pliage: Pliage; children: ReactNode;
}) {
  return (
    <details className="gd-section-etudes" data-gd-section-etudes={cle} {...(marque ? { [marque]: "" } : {})} open={pliage.ouverte(cle)}
      onToggle={(e) => { if (e.target === e.currentTarget) pliage.basculer(cle, e.currentTarget.open); }}>
      <SommairePliable icone={icone} titre={titre} resume={resume} />
      <div className="gd-section-corps">{children}</div>
    </details>
  );
}
