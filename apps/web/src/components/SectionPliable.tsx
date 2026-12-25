import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Icon } from "./Icon";
import "./section-pliable.css";

/** Événement qui ouvre toutes les sections pliables autour d'un élément (saut vers un champ, lien, recherche). */
const OUVRIR = "section-pliable:ouvrir";

/**
 * Ouvre les sections pliables qui contiennent `element` (de la plus proche à la plus large), avant d'y amener le focus :
 * un saut vers un champ ne tombe jamais dans une section pliée.
 */
export function ouvrirSectionsDe(element: Element | null) {
  element?.dispatchEvent(new CustomEvent(OUVRIR, { bubbles: true }));
}

/** Cible de l'adresse (« #champ ») ; une adresse illisible (« #100% ») ne vise rien, elle n'arrête jamais la page. */
function cibleDeLAdresse(): string {
  try {
    return decodeURIComponent(window.location.hash.slice(1));
  } catch {
    return "";
  }
}

/**
 * Section de carte pliable, commune à tous les écrans (sans dépendance à un module) : mêmes propriétés que la section
 * de la Planche (`nom`, `titre`, `resume`, `resultat`, `alerte`), pliée par défaut, avec un résumé d'une ligne toujours
 * visible. L'en-tête est un bouton de 44 px au moins (`aria-expanded`, `aria-controls`) portant le chevron de la
 * bibliothèque d'icônes. Le corps reste monté section pliée (`hidden`) : une saisie n'est jamais perdue au repli, et
 * l'impression ouvre tout. `alerte` : erreur dite dans le résumé (icône et ton), visible section pliée ; `aRemplir` :
 * marque discrète, pas une alerte. `montage="ouverture"` : corps monté à la première ouverture seulement (lecture
 * coûteuse), puis gardé. `invitation` : le résumé invite à ouvrir, il disparaît section ouverte et à l'impression. Textes en français source, traduits par l'interface ; nombres écrits à la française.
 */
export function SectionPliable({ nom, titre, resume, resultat, alerte = false, aRemplir = false, ouverte: ouverteAuDepart = false, sous = false,
  montage = "toujours", invitation = false, classe, children }: {
  nom: string;
  titre: ReactNode;
  resume: ReactNode;
  /** Calcul montré par la section : chaque nouveau résultat l'ouvre ; la personne reste libre de la replier. */
  resultat?: unknown;
  alerte?: boolean;
  aRemplir?: boolean;
  /** Ouverte au premier affichage (le travail de la page). */
  ouverte?: boolean;
  /** Sous-pli d'une section : titre plus petit, sans cadre. */
  sous?: boolean;
  montage?: "toujours" | "ouverture";
  invitation?: boolean;
  classe?: string;
  children: ReactNode;
}) {
  const [ouverte, setOuverte] = useState(ouverteAuDepart || resultat !== undefined);
  const [montee, setMontee] = useState(montage === "toujours" || ouverte);
  const [visee, setVisee] = useState<{ id: string } | null>(null);
  const corps = useId();
  const racine = useRef<HTMLElement>(null);
  const ouvrir = () => { setOuverte(true); setMontee(true); };
  useEffect(() => { if (resultat !== undefined) ouvrir(); }, [resultat]);
  useEffect(() => {
    const r = racine.current;
    if (!r) return;
    r.addEventListener(OUVRIR, ouvrir);
    // Lien d'ancre vers un élément de la section (« #champ ») : la section s'ouvre, puis la page descend jusqu'à lui.
    const ancre = () => {
      const id = cibleDeLAdresse();
      if (id && r.querySelector(`[id="${CSS.escape(id)}"]`)) { ouvrir(); setVisee({ id }); }
    };
    ancre();
    window.addEventListener("hashchange", ancre);
    return () => { r.removeEventListener(OUVRIR, ouvrir); window.removeEventListener("hashchange", ancre); };
  }, []);
  // Après le rendu : section pliée, le champ n'avait pas de place dans la page et le navigateur n'a pas pu y aller.
  useEffect(() => { if (visee) document.getElementById(visee.id)?.scrollIntoView({ block: "center" }); }, [visee]);
  const ton = alerte ? "alerte" : aRemplir ? "a-remplir" : undefined;
  const Titre = sous ? "h3" : "h2";
  return (
    <section ref={racine} className={`section-pliable${sous ? " est-sous" : ""}${classe ? ` ${classe}` : ""}`} data-section-pliable={nom} data-ouverte={ouverte ? "oui" : "non"}>
      <Titre className="section-pliable-tete">
        <button type="button" className="section-pliable-bouton" aria-expanded={ouverte} aria-controls={corps} data-section-pliable-bouton={nom}
          onClick={() => (ouverte ? setOuverte(false) : ouvrir())}>
          <Icon name="chevron-right" size={18} className="section-pliable-chevron" />
          <span className="section-pliable-texte">
            <span className="section-pliable-titre">{titre}</span>
            <span className="section-pliable-resume" data-ton={ton} data-invitation={invitation ? "" : undefined} data-section-pliable-resume={nom}>
              {alerte && <Icon name="circle-x" size={14} className="section-pliable-alerte" />}{!(invitation && ouverte) && resume}
            </span>
          </span>
        </button>
      </Titre>
      <div id={corps} className="section-pliable-corps" hidden={!ouverte}>{montee && children}</div>
    </section>
  );
}
