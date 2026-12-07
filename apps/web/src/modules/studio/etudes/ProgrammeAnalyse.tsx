import type { ProvenanceProgramme } from "./comparaison-scenarios";

export type EtatProgrammeAnalyse =
  | { readonly type: "chargement" | "indisponible" }
  | { readonly type: "lu"; readonly provenance: ProvenanceProgramme };

export function ProgrammeAnalyse({ etat, vers, libelle }: { etat: EtatProgrammeAnalyse; vers?: () => void; libelle?: string }) {
  return <section className="studio-s03-programme" data-studio-programme-analyse>
    <h3>Programme du projet</h3>
    {etat.type === "chargement" && <p role="status">Chargement du programme…</p>}
    {etat.type === "indisponible" && <p role="alert">Programme indisponible ou accès refusé.</p>}
    {etat.type === "lu" && <SourceProgramme provenance={etat.provenance} />}
    {vers && <button type="button" onClick={vers}>{libelle}</button>}
  </section>;
}

function SourceProgramme({ provenance }: { provenance: ProvenanceProgramme }) {
  return <div data-studio-programme-provenance={provenance.type}>
    {provenance.type === "referentiel" ? <p><span>Non évaluée</span> · <span>Référentiel non enregistré pour ce projet.</span></p>
      : <>
        <p><span>Source : Programme du projet</span> · <span>{provenance.type === "exemple" ? "Exemple de référence en lecture seule"
          : provenance.type === "cas" ? "Cas de programme enregistré" : "Réglage enregistré, sans cas de programme"}</span></p>
        <p>{(provenance.type === "exemple" || provenance.type === "cas") && provenance.titre &&
          <><strong translate="no">{provenance.titre}</strong> · </>}
          {(provenance.type === "exemple" || provenance.type === "cas") && provenance.revision !== null ?
            <><span>Révision</span> <span translate="no">{provenance.revision}</span></> : <span>Révision non disponible.</span>}</p>
        <p>{provenance.type === "cas" && provenance.aReexaminer ? "Décision à réexaminer." : "Approbation non attestée par cette source."}</p>
      </>}
  </div>;
}
