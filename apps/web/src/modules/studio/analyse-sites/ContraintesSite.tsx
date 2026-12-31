import { Fragment, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import type { SelectionContexteStudio05 } from "@parcours/domain-model";
import { Icon } from "../../../components/Icon";
import {
  lireContraintes, lireCouchesDocumentaires, motifRefusContraintes,
  type Constat, type CoucheDocumentaire, type DemandeContraintes, type FamilleContrainte, type LectureContraintes,
} from "./contraintes-client";
import { CalculAnnule, CalculEnCours } from "./EtatCalcul";
import { DemandeCourante } from "./demande-courante";
import { MESSAGES_PERSISTANCE as P } from "./messages";
import { MESSAGES_CONTRAINTES as M } from "./messages-contraintes";
import { NomZone } from "./NomsContexte";
import { SectionPliee } from "./SectionPliee";
import "./contraintes-site.css";

type Catalogue = { etat: "chargement" } | { etat: "erreur" } | { etat: "pret"; couches: CoucheDocumentaire[] };
type Lecture = { cle: string } & (
  { etat: "chargement" } | { etat: "annule" } | { etat: "refus"; motif: string } | { etat: "lue"; valeur: LectureContraintes }
);

function CarteConstat({ constat }: { constat: Constat }) {
  return (
    <li className="as-constat">
      <h4 translate="no">{constat.document} / {constat.repere}</h4>
      <p translate="no">{constat.constat}</p>
      {constat.nonCompensable === true && (
        <p className="as-constat-dur"><Icon name="lock" size={16} /> <strong>{M.nonCompensable}</strong></p>
      )}
      <dl>
        <dt>{M.juridiction}</dt><dd translate="no">{constat.juridiction}</dd>
        <dt>{M.validite}</dt>
        <dd><span translate="no">{constat.debut}</span> / {constat.fin ? <span translate="no">{constat.fin}</span> : <span>{M.sansFin}</span>}</dd>
        {constat.scenario && <><dt>{M.scenario}</dt><dd translate="no">{constat.scenario}</dd></>}
      </dl>
    </li>
  );
}

/** Uniquement les exclusions pour défaut de preuve documentaire, sans déduire un motif du total écarté. */
function nonEvalues(lecture: LectureContraintes) {
  const motifs = [
    { libelle: M.champPerdu, nombre: lecture.champsPerdus },
    { libelle: M.texteTronque, nombre: lecture.textesTronques },
    { libelle: M.integriteNonProuvee, nombre: lecture.integritesNonProuvees },
  ].filter(m => m.nombre > 0);
  if (!motifs.length) return [];
  return [{ libelle: M.nonEvalue, nombre: motifs.reduce((total, m) => total + m.nombre, 0) }, ...motifs];
}

function ResultatContraintes({ lecture }: { lecture: LectureContraintes }) {
  return (
    <>
      {lecture.constats.length === 0
        ? <p role="status"><strong>{M.aucunConstat}</strong> <span>{M.videNonProbant}</span></p>
        : <ul className="as-constats">{lecture.constats.map(c => <CarteConstat key={c.code} constat={c} />)}</ul>}
      <dl>
        {nonEvalues(lecture).map(({ libelle, nombre }) => (
          <Fragment key={libelle}><dt>{libelle}</dt><dd>{nombre}</dd></Fragment>
        ))}
        <dt>{M.ecartes}</dt><dd>{lecture.ecartes}</dd>
        {lecture.finsMasquees > 0 && <><dt>{M.finsMasquees}</dt><dd>{lecture.finsMasquees}</dd></>}
      </dl>
    </>
  );
}

/** Résumé d'une lecture : le vide, les contraintes dures et les références écartées se lisent sans déplier. */
function resumeLecture(lecture: LectureContraintes): string {
  const { constats, ecartes } = lecture;
  const dures = constats.filter(c => c.nonCompensable === true).length;
  return [
    ...(dures > 0 ? [M.duresDeclarees.replace("{0}", String(dures))] : []),
    constats.length === 0 ? M.aucunConstat : M.constatsLus.replace("{0}", String(constats.length)),
    ...nonEvalues(lecture).map(({ libelle, nombre }) => `${libelle} : ${nombre}`),
    ...(ecartes > 0 ? [M.ecartesCompte.replace("{0}", String(ecartes))] : []),
  ].join(" · ");
}

/**
 * Familles Eau et risques (P20) et Règles et contraintes (P21) : une lecture par action explicite, sur la zone d'étude
 * retenue et sa révision. Tout changement de paramètre retire les constats. Aucun score ni verdict de conformité.
 */
export function ContraintesSite({ famille, selection, contexteIndisponible }: {
  famille: FamilleContrainte;
  selection: SelectionContexteStudio05 | null;
  contexteIndisponible: boolean;
}) {
  const [catalogue, definirCatalogue] = useState<Catalogue>({ etat: "chargement" });
  const [essai, relire] = useState(0);
  const [coucheId, choisirCouche] = useState("");
  const [date, dater] = useState("");
  const [lecture, definirLecture] = useState<Lecture | null>(null);
  const course = useRef(new DemandeCourante());

  const zone = contexteIndisponible ? undefined : selection?.zones.find(lien => lien.role === "zone-etude")?.zone;
  const couches = catalogue.etat === "pret" ? catalogue.couches : [];
  const couche = couches.find(c => c.id === coucheId);
  const demande: DemandeContraintes | null = zone && couche && date
    ? { zone: zone.id, revision: zone.revision, couche: couche.id, version: couche.version, famille, date } : null;
  const cle = JSON.stringify(demande);
  const courante = demande && lecture?.cle === cle ? lecture : null;

  const attente = !zone ? M.aucuneZone : !demande ? M.incomplet : M.aLire;
  const resumeParametres = contexteIndisponible ? P.referenceIndisponible
    : !zone ? M.aucuneZone
    : catalogue.etat === "erreur" ? M.catalogueIndisponible
    : catalogue.etat === "chargement" ? M.chargementCatalogue
    : couches.length === 0 ? M.aucuneCouche
    : !couche || !date ? M.incomplet
    : `${couche.titre} · ${date}`;
  const resumeConstats = courante?.etat === "chargement" ? M.chargement
    : courante?.etat === "annule" ? P.calculAnnule
    : courante?.etat === "lue" ? resumeLecture(courante.valeur)
    : `${M.nonEvalue} · ${courante?.etat === "refus" ? courante.motif : attente}`;

  useEffect(() => {
    const controle = new AbortController();
    definirCatalogue({ etat: "chargement" });
    void lireCouchesDocumentaires(controle.signal)
      .then(lues => { if (!controle.signal.aborted) definirCatalogue({ etat: "pret", couches: lues }); })
      .catch(() => { if (!controle.signal.aborted) definirCatalogue({ etat: "erreur" }); });
    return () => controle.abort();
  }, [essai]);

  useLayoutEffect(() => {
    definirLecture(null);
    return () => course.current.oublier();
  }, [cle]);

  async function examiner(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!demande || course.current.enCours) return;
    definirLecture({ cle, etat: "chargement" });
    const issue = await course.current.lancer(signal => lireContraintes(demande, signal));
    if (!issue.retenue) return;
    definirLecture(issue.ok ? { cle, etat: "lue", valeur: issue.valeur } : { cle, etat: "refus", motif: motifRefusContraintes(issue.erreur) });
  }

  function annuler() {
    if (course.current.annuler()) definirLecture({ cle, etat: "annule" });
  }

  return (
    <div className="as-contraintes" data-testid="studio05-contraintes">
      <article>
        <h3>{famille === "regles" ? M.titreRegles : M.titreRisques}</h3>
        <p>{famille === "regles" ? M.aideRegles : M.aideRisques}</p>
        <div className="as-sections-pliees">
          <SectionPliee titre={M.parametres} resume={resumeParametres}>
            {contexteIndisponible ? <p role="status">{P.referenceIndisponible}</p>
              : zone ? <p><span>{M.zone}</span> <NomZone zone={zone} /></p>
              : <p role="status">{M.aucuneZone}</p>}
            <form onSubmit={examiner}>
              {catalogue.etat === "chargement" && <p role="status">{M.chargementCatalogue}</p>}
              {catalogue.etat === "erreur" && (
                <p><span role="alert">{M.catalogueIndisponible}</span>{" "}
                  <button type="button" onClick={() => relire(n => n + 1)}>{P.reessayer}</button>
                </p>
              )}
              {catalogue.etat === "pret" && (couches.length === 0 ? <p role="status">{M.aucuneCouche}</p> : (
                <label>{M.couche}
                  <select name="couche" aria-label={M.couche} value={couche?.id ?? ""} onChange={e => choisirCouche(e.currentTarget.value)}>
                    <option value="">{M.choisirCouche}</option>
                    {couches.map(c => <option key={c.id} value={c.id} translate="no">{c.titre}</option>)}
                  </select>
                </label>
              ))}
              {couche && <p><span>{M.version}</span> <span translate="no">{couche.libelle}</span></p>}
              <label>{M.dateExamen}
                <input name="date" type="date" aria-label={M.dateExamen} value={date} onChange={e => dater(e.currentTarget.value)} />
              </label>
              <button type="submit" className="as-primary" disabled={!demande || courante?.etat === "chargement"}>
                <Icon name="search" size={18} /> {M.examiner}
              </button>
            </form>
          </SectionPliee>
          <div className="as-sections-pliees" data-testid="studio05-contraintes-resultat" aria-live="polite">
            <SectionPliee cle="constats" titre={M.constats} resume={resumeConstats}>
              {courante?.etat === "chargement" && <CalculEnCours texte={M.chargement} annuler={annuler} />}
              {courante?.etat === "annule" && <CalculAnnule />}
              {courante?.etat === "refus" && <p role="alert"><strong>{M.nonEvalue}</strong> <span>{courante.motif}</span></p>}
              {courante?.etat === "lue" && <ResultatContraintes lecture={courante.valeur} />}
              {!courante && <p><strong>{M.nonEvalue}</strong> <span>{attente}</span></p>}
            </SectionPliee>
            <SectionPliee titre={M.provenance}
              resume={courante?.etat === "lue" ? `${couche?.titre} · ${couche?.libelle}` : M.nonEvalue}>
              {courante?.etat === "lue" ? (
                <dl>
                  <dt>{M.source}</dt><dd translate="no">{courante.valeur.source}</dd>
                  <dt>{M.version}</dt><dd translate="no">{courante.valeur.version}</dd>
                  <dt>{M.attribution}</dt><dd translate="no">{courante.valeur.attribution}</dd>
                  <dt>{M.licence}</dt><dd translate="no">{courante.valeur.licence}</dd>
                </dl>
              ) : <p>{M.nonEvalue}</p>}
            </SectionPliee>
          </div>
        </div>
      </article>
    </div>
  );
}
