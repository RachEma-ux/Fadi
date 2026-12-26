import { useEffect, useRef, useState, type ReactNode } from "react";
import { IconeSandbox } from "../pictogrammes/Pictogramme";
import "./section-pliable.css";

/**
 * Section de carte pliable au clavier, pliée par défaut, avec un résumé d'une ligne toujours visible. `resultat` est le
 * calcul montré par la section : chaque nouveau résultat l'ouvre, la personne reste libre de la replier. Il se compare par
 * identité : un objet refait à chaque rendu rouvrirait la section sans cesse. `alerte` : le
 * résumé porte l'icône d'avertissement, donc visible section pliée. `icone` et `raccourci` : ceux de la commande qui
 * ouvre la section, s'il y en a une. `etat` : l'ouverture est tenue par le parent (voir section-info). La Planche
 * n'importe rien du Studio (independance.test.ts) : ce composant est l'équivalent de `SectionPliee`. Un résumé donné en texte
 * tient sur une ligne et s'abrège. Aucun résumé de panneau ne montre une position géographique : « Position définie » ou
 * « Position non définie ».
 */
export function SectionPliable({ nom, titre, resume, resultat, alerte = false, information = false, defiler = false, icone, raccourci, etat, children }: {
  nom: string; titre: ReactNode; resume: ReactNode; resultat?: unknown; alerte?: boolean;
  /** Information à lire (pas un refus) : icône d'information, jamais avec `alerte`. */
  information?: boolean;
  /** Chaque ouverture par `resultat` amène aussi la section en haut du panneau qui la contient. */
  defiler?: boolean;
  icone?: ReactNode; raccourci?: string; etat?: { ouverte: boolean | undefined; poser: (ouverte: boolean) => void }; children: ReactNode;
}) {
  const [interne, setInterne] = useState(resultat !== undefined);
  const ouverte = etat ? etat.ouverte ?? resultat !== undefined : interne;
  const setOuverte = etat ? etat.poser : setInterne;
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (resultat === undefined) return;
    setOuverte(true);
    if (defiler) ref.current?.scrollIntoView({ block: "start" });
  }, [resultat, defiler]); // eslint-disable-line react-hooks/exhaustive-deps
  return <details ref={ref} className="planche-section-pliable" data-section-pliable={nom} open={ouverte} onToggle={(e) => setOuverte(e.currentTarget.open)}>
    <summary>
      <svg aria-hidden="true" data-tabler="chevron-right" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 6l6 6l-6 6" /></svg>
      <span className="planche-section-titre">{icone}{titre}{raccourci && <small>{raccourci}</small>}</span>
      <span className={`planche-section-resume${alerte ? " est-alerte" : information ? " est-information" : ""}`}>{alerte ? <IconeSandbox nom="constatAttention" /> : information ? <IconeSandbox nom="menuInformations" /> : null}{typeof resume === "string" ? <span className="est-abregeable">{resume}</span> : resume}</span>
    </summary>
    <div className="planche-section-corps">{children}</div>
  </details>;
}
