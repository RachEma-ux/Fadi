import { useId, useState, type ReactNode } from "react";
import { useBrouillon } from "./brouillons";
import { useFormulaireEtude } from "./etude-quittee";
import { fluxScenario, type EtudeEconomique, type ScenarioEconomique } from "@parcours/domain-model";
import { LANGUE, LOCALE } from "../../../../lib/i18n";
import { cadreFlux, indicateursFlux, motifsFlux, saisieDeTaux, tauxDeSaisie, type SaisieTaux } from "./flux";
import { LIBELLES_FLUX_STUDIO06, MESSAGES_FLUX as M, TEXTES_CHIFFRES_STUDIO06 } from "./messages";
import { SectionPliee } from "../../analyse-sites/SectionPliee";
import { resumeFlux } from "./resumes-sections";
import { useSection } from "./sections-etude";

const NOMBRE = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 2 });

function Etiquette({ texte }: { texte: ReactNode }) {
  return <span className="studio-economie-etiquette" aria-hidden="true">{texte}</span>;
}

function Montant({ valeur, devise }: { valeur: number | null; devise: string | null }) {
  return valeur === null || devise === null ? <>{M.nonEvaluee}</> : <span translate="no">{NOMBRE.format(valeur)} {devise}</span>;
}

/**
 * ECO-L07 : flux par période du scénario actif, enregistrés avec l'étude. Les postes sont répartis par leur
 * échéancier ; le taux d'actualisation est une hypothèse justifiée du scénario. Remplace le bloc de session
 * « Scénario local et rentabilité » (correspondance : analyses/studio06/eco-l07-correspondance-bloc-session.md).
 */
export function FluxEtude({ document, scenario, changer, date }: {
  /** Document de valorisation : devise, pas et horizon de Cadrer, sources et scénario. */
  document: EtudeEconomique;
  scenario: ScenarioEconomique;
  changer: (f: (s: ScenarioEconomique) => ScenarioEconomique) => void;
  /** Date de référence affichée dans la langue, ou `null` si non déclarée. */
  date: string | null;
}) {
  // Un taux complet est dans l'étude ; incomplet, il n'est que dans ce formulaire.
  const formulaire = useFormulaireEtude<SaisieTaux>("taux", scenario.id);
  const [initiale] = useState(() => saisieDeTaux(scenario.actualisation));
  const saisie = formulaire.saisie ?? initiale;
  const f = fluxScenario(document, scenario.id);
  const devise = document.conventions.devise;
  const lecture = tauxDeSaisie(saisie);
  useBrouillon(lecture.etat === "incomplet", "analyser", "analyser-flux", "[data-studio-flux]");
  const ind = indicateursFlux(f, devise, scenario.actualisation, scenario.postes);
  const motifs = f.ok ? motifsFlux(f, scenario.postes) : [];
  const modifierTaux = (s: SaisieTaux) => {
    const l = tauxDeSaisie(s);
    formulaire.modifier(s, l.etat === "incomplet");
    // Ce qui est montré est ce qui sera enregistré : un taux incomplet n'est pas gardé.
    changer((sc) => {
      const { actualisation: _ancien, ...reste } = sc;
      return l.etat === "saisi" ? { ...reste, actualisation: l.actualisation } : reste;
    });
  };
  const etat = ind.van !== null || ind.tri !== null ? "evalue" : saisie.taux || saisie.justification || scenario.postes.some((p) => p.echeancier) ? "saisi" : "vide";
  const L = LIBELLES_FLUX_STUDIO06[LANGUE];
  const TC = TEXTES_CHIFFRES_STUDIO06[LANGUE];
  // Nom accessible tiré du titre hors traduction : un aria-label serait réécrit par la couche de traduction (« 1,2 »).
  const titreId = useId();
  const section = useSection("analyser-flux");
  const rFlux = resumeFlux(ind.van === null || devise === null ? null : `${NOMBRE.format(ind.van)} ${devise}`,
    ind.tri === null ? null : `${NOMBRE.format(ind.tri)} %`, LANGUE);
  return (
    <section className="studio-economie-bloc studio-economie-pliable" data-studio-flux data-etat={etat}>
      {/* Revue D #881 : le nom saisi n'est jamais traduit ; titre bilingue posé hors traduction. */}
      <SectionPliee titre={<span translate="no" id={titreId}>{TC.titreFlux.replace("{0}", () => scenario.nom)}</span>}
        resume={rFlux.texte} resumeHorsTraduction {...section}>
      {!f.ok ? (
        <p className="studio-economie-message" data-ton="erreur" role="alert" data-studio-flux-motif>{f.motif === "aucun-poste" ? M.aucunPoste : M.sansCadre}</p>
      ) : (
        <>
          <p className="studio-economie-motif" translate="no" data-studio-flux-cadre>{cadreFlux(f.pas, f.horizon, date, LANGUE)}</p>
          <div className="studio-economie-champs">
            <label>
              <span>{M.taux}</span>
              <input inputMode="decimal" value={saisie.taux} onChange={(e) => modifierTaux({ ...saisie, taux: e.target.value })} data-studio-flux-taux />
            </label>
            <label>
              <span>{M.justificationTaux}</span>
              <input value={saisie.justification} onChange={(e) => modifierTaux({ ...saisie, justification: e.target.value })} data-studio-flux-justification />
            </label>
          </div>
          {lecture.etat === "incomplet" && <p className="studio-economie-message" data-ton="erreur" role="alert">{lecture.motif}</p>}
          {motifs.map((m) => <p key={m} className="studio-economie-message" data-ton="erreur" role="alert" data-studio-flux-motif>{m}</p>)}
          <div className="studio-economie-defile" tabIndex={0} role="region" aria-labelledby={titreId}>
            <table className="studio-economie-table">
              <thead>
                <tr>
                  <th scope="col">{M.colPeriode}</th><th scope="col">{M.sorties}</th><th scope="col" translate="no">{L.entrees}</th>
                  <th scope="col">{M.solde}</th><th scope="col">{M.cumul}</th>
                </tr>
              </thead>
              <tbody>
                {f.periodes.map((p) => (
                  <tr key={p.periode} data-studio-flux-periode={p.periode}>
                    <td><Etiquette texte={M.colPeriode} /><strong translate="no">{p.periode}</strong></td>
                    <td><Etiquette texte={M.sorties} /><Montant valeur={p.sorties} devise={devise} /></td>
                    <td><Etiquette texte={<span translate="no">{L.entrees}</span>} /><Montant valeur={p.entrees} devise={devise} /></td>
                    <td data-studio-flux-solde><Etiquette texte={M.solde} /><Montant valeur={p.solde} devise={devise} /></td>
                    <td><Etiquette texte={M.cumul} /><Montant valeur={p.cumul} devise={devise} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <dl className="studio-economie-resultat" aria-live="polite">
        <div>
          <dt>{M.van}</dt>
          <dd>
            {ind.van === null || devise === null ? <strong data-studio-flux-van>{M.nonEvaluee}</strong>
              : <strong data-studio-flux-van translate="no">{NOMBRE.format(ind.van)} {devise}</strong>}
            <small>{ind.motifVan ?? M.calculee}</small>
          </dd>
        </div>
        <div>
          <dt>{M.tri}</dt>
          <dd>
            {ind.tri === null ? <strong data-studio-flux-tri>{M.nonEvaluee}</strong>
              : <strong data-studio-flux-tri translate="no">{NOMBRE.format(ind.tri)} %</strong>}
            <small>{ind.motifTri ?? M.calculee}</small>
          </dd>
        </div>
      </dl>
      </SectionPliee>
    </section>
  );
}
