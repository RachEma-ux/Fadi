import { useEffect, useRef, useState, type ReactNode } from "react";
import { IconeSandbox } from "../pictogrammes/Pictogramme";
import "./section-pliable.css";

/**
 * Section de carte pliable au clavier, pliée par défaut, avec un résumé d'une ligne toujours visible. `resultat` est le
 * calcul montré par la section : chaque nouveau résultat l'ouvre, la personne reste libre de la replier. `alerte` : le
 * résumé porte l'icône d'avertissement, donc visible section pliée. La Planche
 * n'importe rien du Studio (independance.test.ts) : ce composant est l'équivalent de `SectionPliee`.
 */
export function SectionPliable({ nom, titre, resume, resultat, alerte = false, information = false, defiler = false, children }: {
  nom: string; titre: string; resume: ReactNode; resultat?: unknown; alerte?: boolean;
  /** Chaque ouverture par `resultat` amène aussi la section en haut du panneau qui la contient. */
  defiler?: boolean;
  /** Information à lire (pas un refus) : icône d'information, jamais avec `alerte`. */
  information?: boolean; children: ReactNode;
}) {
  const [ouverte, setOuverte] = useState(resultat !== undefined);
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (resultat === undefined) return;
    setOuverte(true);
    if (defiler) ref.current?.scrollIntoView({ block: "start" });
  }, [resultat, defiler]);
  return <details ref={ref} className="planche-section-pliable" data-section-pliable={nom} open={ouverte} onToggle={(e) => setOuverte(e.currentTarget.open)}>
    <summary>
      <svg aria-hidden="true" data-tabler="chevron-right" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 6l6 6l-6 6" /></svg>
      <span className="planche-section-titre">{titre}</span>
      <span className={`planche-section-resume${alerte ? " est-alerte" : information ? " est-information" : ""}`}>
        {alerte ? <IconeSandbox nom="constatAttention" /> : information ? <IconeSandbox nom="menuInformations" /> : null}{resume}</span>
    </summary>
    <div className="planche-section-corps">{children}</div>
  </details>;
}
