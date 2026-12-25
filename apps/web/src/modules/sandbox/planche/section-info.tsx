import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from "react";
import { SectionPliable } from "./section-pliable";

/**
 * Sections d'Info entité : pliées par défaut, un résumé d'une ligne. Une section ouverte le reste quand on choisit un
 * autre objet du même genre (mur, dalle, composant…). Le contenu plié reste monté : une saisie en cours n'est pas perdue.
 */
const Sections = createContext<{ genre: string; ouvertes: Readonly<Record<string, boolean>>; poser: (cle: string, ouverte: boolean) => void } | null>(null);

export function SectionsInfo({ genre, children }: { genre: string; children: ReactNode }) {
  const [ouvertes, setOuvertes] = useState<Readonly<Record<string, boolean>>>({});
  const poser = useCallback((cle: string, ouverte: boolean) => setOuvertes((o) => (o[cle] === ouverte ? o : { ...o, [cle]: ouverte })), []);
  const valeur = useMemo(() => ({ genre, ouvertes, poser }), [genre, ouvertes, poser]);
  return <Sections.Provider value={valeur}>{children}</Sections.Provider>;
}

type Props = { nom: string; titre: string; resume: ReactNode; resultat?: unknown; alerte?: boolean; icone?: ReactNode; raccourci?: string; children: ReactNode };

/** Section pliable qui retient son état par genre d'objet. */
export function PliableInfo(props: Props) {
  const s = useContext(Sections);
  if (!s) return <SectionPliable {...props} />;
  const cle = `${s.genre}:${props.nom}`;
  return <SectionPliable {...props} etat={{ ouverte: s.ouvertes[cle], poser: (o) => s.poser(cle, o) }} />;
}

/** Rubrique de la liste d'Info entité ; `resume` en texte se coupe à la largeur du panneau. */
export function SectionInfo({ resume, children, donnees, ...props }: Props & { donnees?: Record<`data-${string}`, string> }) {
  return (
    <>
      <dt className="sr-only">{props.titre}</dt>
      <dd className="planche-info-large planche-info-section" {...donnees}>
        <PliableInfo {...props} resume={typeof resume === "string" ? <span className="est-abregeable">{resume}</span> : resume}>
          <dl>{children}</dl>
        </PliableInfo>
      </dd>
    </>
  );
}
