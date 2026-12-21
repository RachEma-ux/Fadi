import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import { Link } from "react-router-dom";
import { adresseAnalyse } from "../../analyse-sites/navigation";
import { IconeAnalyse } from "../IconeAnalyse";
import {
  nouvelleSaisieEconomique, ScenarioEconomique, type SaisieEconomique,
} from "../economie/ScenarioEconomique";
import { ComparaisonScenarios } from "./ComparaisonScenarios";
import { scenarioVide, type SaisieExploratoire } from "./comparaison-scenarios";
import { useLecturesAnalyseProjet, type LectureProjet, type ResumeSite } from "./lectures-projet";
import { MESSAGES_SCENARIOS as M } from "./messages";
import { ProgrammeAnalyse } from "./ProgrammeAnalyse";
import "./scenarios.css";

export interface BrouillonAnalyseProjet {
  readonly projectId: string;
  readonly compteId: string;
  readonly economie: SaisieEconomique;
  readonly scenarioA: SaisieExploratoire;
  readonly scenarioB: SaisieExploratoire;
}

interface OutilsAnalyseProjetProps {
  projectId: string;
  compteId: string;
  reprise?: BrouillonAnalyseProjet;
  memoriserRetour: (brouillon: BrouillonAnalyseProjet) => void;
  consommerRetour: () => void;
}

export function OutilsAnalyseProjet(props: OutilsAnalyseProjetProps) {
  return <OutilsDuProjet key={JSON.stringify([props.compteId, props.projectId])} {...props} />;
}

function OutilsDuProjet({ projectId, compteId, reprise, memoriserRetour, consommerRetour }: OutilsAnalyseProjetProps) {
  const repriseAutorisee = reprise?.projectId === projectId && reprise.compteId === compteId ? reprise : null;
  const [economie, modifierEconomie] = useState(() => repriseAutorisee?.economie ?? nouvelleSaisieEconomique());
  const [scenarioA, modifierA] = useState(() => repriseAutorisee?.scenarioA ?? scenarioVide());
  const [scenarioB, modifierB] = useState(() => repriseAutorisee?.scenarioB ?? scenarioVide());
  const [comparer, afficherComparaison] = useState(false);
  const retirerComparaison = useCallback(() => afficherComparaison(false), []);
  const { site, programme, relire } = useLecturesAnalyseProjet(projectId, retirerComparaison);
  const voletEconomique = useRef<HTMLDetailsElement>(null);
  const titreEconomique = useRef<HTMLElement>(null);
  const ouvrirEconomie = useCallback(() => {
    if (voletEconomique.current) voletEconomique.current.open = true;
    titreEconomique.current?.focus();
  }, []);

  useEffect(() => {
    if (repriseAutorisee) {
      ouvrirEconomie();
      consommerRetour();
    }
  }, [repriseAutorisee, ouvrirEconomie, consommerRetour]);

  function allerVersSite(event: MouseEvent<HTMLAnchorElement>) {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    memoriserRetour({ projectId, compteId, economie, scenarioA, scenarioB });
  }

  return (
    <section className="studio-s03-outils" aria-label={M.outils} data-studio-outils-analyse>
      <h2>{M.outils}</h2>
      <details className="studio-s03-volet" data-studio-analyse-site>
        <summary><IconeAnalyse nom="chevron-down" taille={16} />{M.siteProjet}</summary>
        <div className="studio-s03-corps">
          <SiteAnalyse lecture={site} relire={relire} />
          <dl className="studio-s03-site">
            <div><dt>{M.limite}</dt><dd><strong>{M.nonEvaluee}</strong>{". "}<span>{M.limiteIndisponible}</span></dd></div>
          </dl>
          <ProgrammeAnalyse lecture={programme} ouvrirEconomie={ouvrirEconomie} relire={relire} />
          <Link className="studio-s03-lien-site" to={adresseAnalyse("analyser")} onClick={allerVersSite} data-studio-voir-contraintes>
            {M.voirContraintes}<IconeAnalyse nom="arrow-right" taille={16} />
          </Link>
        </div>
      </details>
      <details ref={voletEconomique} className="studio-s03-volet" data-studio-analyse-economique>
        <summary ref={titreEconomique} data-studio-analyse-economique-titre>
          <IconeAnalyse nom="chevron-down" taille={16} />{M.economie}
        </summary>
        <div className="studio-s03-corps">
          <ScenarioEconomique saisie={economie} modifier={modifierEconomie} />
          <ComparaisonScenarios
            scenarioA={scenarioA}
            scenarioB={scenarioB}
            changerA={saisie => { modifierA(saisie); retirerComparaison(); }}
            changerB={saisie => { modifierB(saisie); retirerComparaison(); }}
            afficher={comparer}
            comparer={() => afficherComparaison(true)}
          />
        </div>
      </details>
    </section>
  );
}

function SiteAnalyse({ lecture, relire }: { lecture: LectureProjet<ResumeSite | null>; relire: () => void }) {
  switch (lecture.type) {
    case "chargement":
      return <p role="status">{M.siteChargement}</p>;
    case "indisponible":
      return (
        <p><span role="alert">{M.siteIndisponible}</span>{" "}
          <button type="button" onClick={relire}>{M.reessayer}</button>
        </p>
      );
    case "lu":
      return lecture.valeur ? (
        <p data-studio-analyse-site-revision={lecture.valeur.revision}>
          <span>{M.siteSource}</span>{" / "}<strong translate="no">{lecture.valeur.nom}</strong>
          {" / "}<span>{M.revision}</span>{" "}<span translate="no">{lecture.valeur.revision}</span>
        </p>
      ) : <p>{M.siteAbsent}</p>;
  }
}
