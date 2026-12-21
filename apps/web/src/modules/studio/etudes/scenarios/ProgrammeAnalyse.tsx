import type { ProvenanceProgramme } from "./comparaison-scenarios";
import type { LectureProjet } from "./lectures-projet";
import { MESSAGES_SCENARIOS as M } from "./messages";

interface ProgrammeAnalyseProps {
  lecture: LectureProjet<ProvenanceProgramme>;
  ouvrirEconomie: () => void;
  relire: () => void;
}

export function ProgrammeAnalyse({ lecture, ouvrirEconomie, relire }: ProgrammeAnalyseProps) {
  return (
    <section className="studio-s03-programme" data-studio-programme-analyse>
      <h3>{M.programme}</h3>
      {lecture.type === "chargement" && <p role="status">{M.programmeChargement}</p>}
      {lecture.type === "indisponible" && (
        <p><span role="alert">{M.programmeIndisponible}</span>{" "}
          <button type="button" onClick={relire}>{M.reessayer}</button>
        </p>
      )}
      {lecture.type === "lu" && <SourceProgramme provenance={lecture.valeur} />}
      <button type="button" onClick={ouvrirEconomie}>{M.allerEconomie}</button>
    </section>
  );
}

function SourceProgramme({ provenance }: { provenance: ProvenanceProgramme }) {
  if (provenance.type === "referentiel") {
    return (
      <div data-studio-programme-provenance={provenance.type}>
        <p><strong>{M.nonEvaluee}</strong>{". "}<span>{M.referentiel}</span></p>
      </div>
    );
  }
  const avecCas = provenance.type === "cas" || provenance.type === "exemple";
  return (
    <div data-studio-programme-provenance={provenance.type}>
      <p><span>{M.programmeSource}</span>{" / "}<span>{M[provenance.type]}</span></p>
      <p>
        {avecCas && provenance.titre && <><strong translate="no">{provenance.titre}</strong>{" / "}</>}
        {avecCas && provenance.revision !== null
          ? <><span>{M.revision}</span>{" "}<span translate="no">{provenance.revision}</span></>
          : <span>{M.revisionIndisponible}</span>}
      </p>
      <p>{provenance.type === "cas" && provenance.aReexaminer ? M.decisionAReexaminer : M.approbationNonAttestee}</p>
    </div>
  );
}
