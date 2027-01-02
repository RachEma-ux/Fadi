import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { modes } from "./choix";
import { MESSAGES_GDE as G, MESSAGES_PRESENTER as M } from "./messages";
import { adresseAnalyse } from "./navigation";
import { Preferences, VuesRepresentation, type DiagrammeVues } from "./PresenterVues";
import { SectionPliee } from "./SectionPliee";
import "./presenter-etude.css";

const onglets = ["modes", "vues", "colorgram", "recit"] as const;
type OngletPresentation = typeof onglets[number];

interface PresenterEtudeProps {
  /** Volet ouvert à l'arrivée (renvoi du cahier des planches) ; Modes sinon. */
  voletInitial?: OngletPresentation;
  mode: string;
  vue: string;
  colorgram: ReactNode;
  recit: ReactNode;
  /** Diagramme GeoData publié de Présenter › Vues (GDE-L12b). */
  diagramme: DiagrammeVues;
}

function CatalogueRepresentation({ choix, mode, vue }: {
  choix: readonly string[];
  mode: string;
  vue: string;
}) {
  return (
    <div className="as-presenter-grille">
      <ul className="as-presenter-carte as-presenter-options">
        {choix.map(valeur => (
          <li key={valeur}>
            <button type="button" disabled>
              <span>{valeur}</span>
              <small>{M.aucunResultat}</small>
            </button>
          </li>
        ))}
      </ul>
      <section className="as-presenter-carte" aria-label={M.representation}>
        <SectionPliee titre={M.representation} entier data-presenter-section="representation" resume={M.aucunResultatEtude}>
        <div className="as-presenter-sans-resultat">
          <p>{M.aucunResultatEtude}</p>
          <p>{G.legendeNonQualifiee}</p>
          <Link to={adresseAnalyse("analyser")}>{M.choisirAnalyse}</Link>
        </div>
        <Preferences mode={mode} vue={vue} />
        </SectionPliee>
      </section>
    </div>
  );
}

export function PresenterEtude({ voletInitial = "modes", mode, vue, colorgram, recit, diagramme }: PresenterEtudeProps) {
  const prefixe = useId();
  const boutons = useRef<Array<HTMLButtonElement | null>>([]);
  const [actif, choisir] = useState<OngletPresentation>(voletInitial);
  const panneaux = {
    modes: <CatalogueRepresentation choix={modes} mode={mode} vue={vue} />,
    vues: <VuesRepresentation mode={mode} vue={vue} diagramme={diagramme} />,
    colorgram,
    recit,
  };

  function naviguer(event: KeyboardEvent<HTMLButtonElement>, position: number) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const destinations = {
      ArrowRight: (position + 1) % onglets.length,
      ArrowLeft: (position + onglets.length - 1) % onglets.length,
      Home: 0,
      End: onglets.length - 1,
    };
    if (!Object.hasOwn(destinations, event.key)) return;
    const destination = destinations[event.key as keyof typeof destinations];
    event.preventDefault();
    choisir(onglets[destination]!);
    boutons.current[destination]?.focus();
  }

  return (
    <div className="as-presenter">
      <h1>{M.titre}</h1>
      <div className="as-presenter-onglets" role="tablist" aria-label={M.presenter}>
        {onglets.map((onglet, position) => (
          <button
            key={onglet}
            ref={bouton => { boutons.current[position] = bouton; }}
            type="button"
            id={prefixe + "-onglet-" + onglet}
            role="tab"
            aria-selected={actif === onglet}
            aria-controls={prefixe + "-panneau-" + onglet}
            tabIndex={actif === onglet ? 0 : -1}
            onClick={() => choisir(onglet)}
            onKeyDown={event => naviguer(event, position)}
          >
            {M[onglet]}
          </button>
        ))}
      </div>
      {onglets.map(onglet => (
        <div
          key={onglet}
          className={"as-presenter-panneau as-presenter-" + onglet}
          id={prefixe + "-panneau-" + onglet}
          role="tabpanel"
          aria-labelledby={prefixe + "-onglet-" + onglet}
          tabIndex={0}
          hidden={actif !== onglet}
        >
          {actif === onglet && panneaux[onglet]}
        </div>
      ))}
    </div>
  );
}
