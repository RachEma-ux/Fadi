import { useEffect, useState, type ReactNode } from "react";
import { IconeSandbox } from "../pictogrammes/Pictogramme";
import "./section-pliable.css";

/**
 * Section de carte pliable au clavier, pliée par défaut, avec un résumé d'une ligne toujours visible. `resultat` est le
 * calcul montré par la section : chaque nouveau résultat l'ouvre, la personne reste libre de la replier. Il se compare par
 * identité : un objet refait à chaque rendu rouvrirait la section sans cesse. `alerte` : le
 * résumé porte l'icône d'avertissement, donc visible section pliée. La Planche
 * n'importe rien du Studio (independance.test.ts) : ce composant est l'équivalent de `SectionPliee`. Un résumé donné en texte
 * tient sur une ligne et s'abrège. Aucun résumé ne montre une position : « Position définie » ou « Position non définie ».
 */
export function SectionPliable({ nom, titre, resume, resultat, alerte = false, children }: {
  nom: string; titre: ReactNode; resume: ReactNode; resultat?: unknown; alerte?: boolean; children: ReactNode;
}) {
  const [ouverte, setOuverte] = useState(resultat !== undefined);
  useEffect(() => { if (resultat !== undefined) setOuverte(true); }, [resultat]);
  return <details className="planche-section-pliable" data-section-pliable={nom} open={ouverte} onToggle={(e) => setOuverte(e.currentTarget.open)}>
    <summary>
      <svg aria-hidden="true" data-tabler="chevron-right" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 6l6 6l-6 6" /></svg>
      <span className="planche-section-titre">{titre}</span>
      <span className={`planche-section-resume${alerte ? " est-alerte" : ""}`}>{alerte && <IconeSandbox nom="constatAttention" />}{typeof resume === "string" ? <span className="est-abregeable">{resume}</span> : resume}</span>
    </summary>
    <div className="planche-section-corps">{children}</div>
  </details>;
}
