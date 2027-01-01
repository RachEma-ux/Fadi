import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import { Link } from "react-router-dom";
import { adresseAnalyse } from "../../analyse-sites/navigation";
import { NOMBRES } from "../../../../lib/i18n";
import { IconeAnalyse } from "../IconeAnalyse";
import {
  nouvelleSaisieEconomique, ScenarioEconomique, type SaisieEconomique,
} from "../economie/ScenarioEconomique";
import { ComparaisonScenarios } from "./ComparaisonScenarios";
import { scenarioVide, type SaisieExploratoire } from "./comparaison-scenarios";
import { useLecturesAnalyseProjet, type LectureProjet, type ResumeSite } from "./lectures-projet";
import type { LimiteProjet } from "./limite-projet";
import { MESSAGES_SCENARIOS as M } from "./messages";
import { MotifDeLimite, PrecedenteDeLimite, SourceDeLimite } from "./SourceDeLimite";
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
  const { site, programme, limite, relire } = useLecturesAnalyseProjet(projectId, retirerComparaison);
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
            <div><dt>{M.limite}</dt><dd data-studio-limite-projet><LimiteDuProjet lecture={limite} /></dd></div>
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
            limite={limite}
            afficher={comparer}
            comparer={() => afficherComparaison(true)}
          />
        </div>
      </details>
    </section>
  );
}

function LimiteDuProjet({ lecture }: { lecture: LectureProjet<LimiteProjet> }) {
  if (lecture.type === "chargement") return <span role="status">{M.limiteChargement}</span>;
  if (lecture.type !== "lu" || lecture.valeur.etat !== "attestee") {
    const precedente = lecture.type === "lu" && lecture.valeur.etat !== "attestee" ? lecture.valeur.precedente : null;
    return <><strong>{M.nonEvaluee}</strong>{". "}<MotifDeLimite lecture={lecture} />
      {precedente && <><br /><PrecedenteDeLimite limite={precedente} /></>}</>;
  }
  const { maximum } = lecture.valeur;
  return <><strong>{`${new Intl.NumberFormat(NOMBRES).format(maximum)} m²`}</strong>{" · "}<span>{M.limiteAttestee}</span><br />
    <SourceDeLimite limite={lecture.valeur} /></>;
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
