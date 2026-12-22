import type { ComparaisonEvaluee, IntentionComparaison, RevisionEtude } from "@parcours/domain-model";
import { Icon } from "../../../components/Icon";
import { LOCALE } from "../../../lib/i18n";
import type { EtatLectureComparaison } from "./comparaison-client";
import { MComparaison as M, MESSAGES_PERSISTANCE } from "./messages";
import { SectionPliee } from "./SectionPliee";
import "./comparer-etude.css";

type VarianteEvaluee = ComparaisonEvaluee["variantes"][number];
type ProfilEvalue = ComparaisonEvaluee["profils"][number];
type Critere = IntentionComparaison["criteres"][number];
type Mesure = VarianteEvaluee["criteres"][number];
type Motif = keyof typeof M.motifs;

interface Colonne {
  scenario: RevisionEtude;
  emplacement: string;
  analyse: VarianteEvaluee | undefined;
}

const entier = new Intl.NumberFormat(LOCALE);
const nombre = new Intl.NumberFormat(LOCALE, { maximumSignificantDigits: 17 });
const pourcentage = new Intl.NumberFormat(LOCALE, { style: "percent", maximumFractionDigits: 2 });
const memesReferences = (a: RevisionEtude, b: RevisionEtude) => a.id === b.id && a.revision === b.revision;
const cleReference = (ref: RevisionEtude): string => JSON.stringify([ref.id, ref.revision]);

function texte(message: string, valeur: string): string {
  return message.replace("{0}", valeur);
}

function raison(motif: Motif): string {
  return M.motifs[motif];
}

/** Amène à une section du panneau et la déplie : son résumé seul ne porte pas les preuves. */
function allerA(id: string) {
  const zone = document.getElementById(id);
  const section = zone?.querySelector("details");
  if (section) section.open = true;
  zone?.focus();
}

/** « Libellé : nombre » pour chaque compte non nul, dans l'ordre donné. */
function comptes(lignes: readonly (readonly [message: string, nombre: number])[]): string {
  return lignes.filter(([, n]) => n > 0).map(([message, n]) => texte(message, entier.format(n))).join(" · ");
}

function resumeTotal(total: number | null | undefined): string {
  return total === undefined || total === null ? M.total.absent
    : total === 0 ? M.total.nul : texte(M.total.declare, entier.format(total));
}

/** Ce qui manque ou échoue vient en premier : le résumé se lit sans déplier, sur une ligne à 390 px. */
function resumePreuves(colonnes: Colonne[], criteres: readonly Critere[]): string {
  const mesures = colonnes.flatMap(colonne => criteres.map(critere => retrouverMesure(colonne, critere)));
  if (mesures.length === 0) return criteres.length === 0 ? M.aucunCritere : M.aucunScenario;
  const evaluees = mesures.filter(mesure => mesure?.etat === "evaluee").length;
  return comptes([[M.preuves.nonEvaluees, mesures.length - evaluees], [M.preuves.evaluees, evaluees]]);
}

function resumeContraintes(colonnes: Colonne[]): string {
  const controles = colonnes.flatMap(colonne => colonne.analyse?.contraintes ?? []);
  const compter = (etat: (typeof controles)[number]["etat"]) => controles.filter(controle => controle.etat === etat).length;
  return comptes([
    [M.contraintes.echouees, compter("echouee")], [M.contraintes.nonEvaluees, compter("non_evaluee")],
    [M.contraintes.satisfaites, compter("satisfaite")], [M.contraintes.sansObjet, compter("sans_objet")],
  ]) || M.contraintes.resumeAbsentes;
}

function resumeSensibilite(sensibilite: ComparaisonEvaluee["sensibilite"] | undefined): string {
  if (sensibilite?.etat !== "evaluee") return M.sensibilite.resumeNonEvaluee;
  return [...new Set(sensibilite.paires.map(paire => M.sensibilite.changements[paire.changement]))].join(" · ");
}

/**
 * Le modèle classe une variante sans contrainte déclarée. L'écran n'affirme l'admissibilité que sur une contrainte
 * vérifiée : satisfaite, ou sans objet avec sa preuve d'inapplicabilité.
 */
function admissibilite(analyse: VarianteEvaluee | undefined): string {
  if (analyse?.etat === "ecartee") return M.horsClassement;
  const verifiee = analyse?.contraintes.some(({ etat }) => etat === "satisfaite" || etat === "sans_objet");
  return analyse?.etat === "admissible" && verifiee ? M.admissible : M.admissibiliteNonEvaluee;
}

function NomVariante({ colonne }: { colonne: Colonne }) {
  return colonne.analyse?.titre
    ? <span translate="no">{colonne.analyse.titre}</span>
    : <span>{texte(M.variante, colonne.emplacement)}</span>;
}

function IdentiteReference({ reference }: { reference: RevisionEtude }) {
  return <span translate="no">{reference.id} / {reference.revision}</span>;
}

function retrouverMesure(colonne: Colonne, critere: Critere): Mesure | undefined {
  return colonne.analyse?.criteres.find(c => c.critereId === critere.id && memesReferences(c.definition, critere.definition));
}

function BaseCommune({ colonnes, criteres }: { colonnes: Colonne[]; criteres: readonly Critere[] }) {
  const elements = colonnes.flatMap(colonne => criteres.flatMap((critere, index) => {
    const mesure = retrouverMesure(colonne, critere);
    return mesure && "base" in mesure ? [{ colonne, mesure, index }] : [];
  }));
  return (
    <SectionPliee titre={M.preuves.baseDetail}
      resume={elements.length > 0 ? texte(M.preuves.resultatsQualifies, entier.format(elements.length)) : M.preuves.aucuneReference}>
      {elements.length === 0 && <dl className="as-comparaison-provenance">
        {[M.preuves.geometrie, M.preuves.periode, M.preuves.methode, M.preuves.resolution, M.preuves.provenance]
          .map(libelle => <div key={libelle}><dt>{libelle}</dt><dd>{M.preuves.aucuneReference}</dd></div>)}
      </dl>}
      {elements.map(({ colonne, mesure: { base, preuve }, index }) => (
        <section key={colonne.emplacement + index} className="as-comparaison-provenance">
          <h3><NomVariante colonne={colonne} /> <small>{texte(M.preuves.critereSansTitre, entier.format(index + 1))}</small></h3>
          <dl>
            <dt>{M.preuves.geometrie}</dt>
            <dd><IdentiteReference reference={base.perimetre} /> / <IdentiteReference reference={base.repere} /></dd>
            <dt>{M.preuves.periode}</dt>
            <dd>{base.periode ? <IdentiteReference reference={base.periode} /> : M.preuves.aucuneReference}</dd>
            <dt>{M.preuves.methode}</dt>
            <dd>
              <IdentiteReference reference={base.methode} />
              {Object.entries(base.parametres).map(([cle, valeur]) =>
                <div key={cle} translate="no">{cle} {JSON.stringify(valeur)}</div>)}
            </dd>
            <dt>{M.preuves.resolution}</dt>
            <dd>
              {base.resolution && <span translate="no">{nombre.format(base.resolution.pas)} {base.resolution.unite} </span>}
              <IdentiteReference reference={base.couverture.emprise} /> {pourcentage.format(base.couverture.proportion)}
            </dd>
            <dt>{M.preuves.provenance}</dt>
            <dd>
              {[preuve.resultat, preuve.qualite, ...preuve.sources, ...preuve.droits].map((reference, i) =>
                <div key={i}><IdentiteReference reference={reference} /></div>)}
            </dd>
          </dl>
        </section>
      ))}
    </SectionPliee>
  );
}

function Matrice({ colonnes, criteres }: { colonnes: Colonne[]; criteres: readonly Critere[] }) {
  return (
    <div className="as-comparaison-table-scroll" role="region" aria-label={M.preuves.matrice} tabIndex={0}>
      <table>
        <thead>
          <tr>
            <th scope="col">{M.preuves.critere}</th>
            {colonnes.map(colonne => <th key={colonne.emplacement} scope="col"><NomVariante colonne={colonne} /></th>)}
            <th scope="col">{M.preuves.motif}</th>
          </tr>
        </thead>
        <tbody>
          {criteres.map((critere, index) => {
            const mesures = colonnes.map(colonne => retrouverMesure(colonne, critere));
            return (
              <tr key={critere.id}>
                <th scope="row">{texte(M.preuves.critereSansTitre, entier.format(index + 1))}</th>
                {mesures.map((mesure, i) => <td key={colonnes[i]!.emplacement}>
                  {mesure && "valeur" in mesure && <span translate="no">{nombre.format(mesure.valeur)} {mesure.unite}</span>}
                  <div>{mesure?.etat === "evaluee"
                    ? texte(M.preuves.normalisee, pourcentage.format(mesure.normalisee)) : M.nonEvalue}</div>
                </td>)}
                <td>{mesures.map((mesure, i) => mesure?.etat === "evaluee" ? null : (
                  <div key={colonnes[i]!.emplacement}>
                    <b>{texte(M.variante, colonnes[i]!.emplacement)}</b>{" "}
                    {mesure ? raison(mesure.motif) : M.preuves.aucuneReference}
                  </div>
                ))}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Cartes({ colonnes, profil }: { colonnes: Colonne[]; profil: ProfilEvalue | undefined }) {
  if (!colonnes.length) return <p className="as-comparaison-vide">{M.aucunScenario}</p>;

  return <div className="as-comparaison-cartes" aria-label={M.variantes} role="group" data-testid="studio05-comparer-scores">
    {colonnes.map(colonne => {
      const { analyse, emplacement, scenario } = colonne;
      const score = profil?.scores.find(ligne => memesReferences(ligne.scenario, scenario));
      const position = profil?.classement.find(ligne => ligne.scenarios.some(s => memesReferences(s, scenario)));
      const motif = analyse && analyse.etat !== "admissible" ? analyse.motif : undefined;
      return (
        <article className="as-comparaison-carte" key={cleReference(scenario)}>
          <div className="as-comparaison-figure"><Icon name="cube" size={24} /><span>{M.apercuIndisponible}</span></div>
          <div className="as-comparaison-corps">
            <h2>
              {analyse?.titre && <span className="as-comparaison-lettre" aria-hidden="true">{emplacement}</span>}
              <NomVariante colonne={colonne} />
            </h2>
            <p>{admissibilite(analyse)}</p>
            {motif && <p>{raison(motif)}</p>}
            {score?.etat === "evaluee" && <p>{texte(M.score, pourcentage.format(score.score))}</p>}
            {score?.etat === "non_evaluee" && score.motif !== motif && <p>{raison(score.motif)}</p>}
            {position && <p>{texte(M.rang, entier.format(position.rang))}</p>}
          </div>
        </article>
      );
    })}
  </div>;
}

function Contraintes({ colonnes }: { colonnes: Colonne[] }) {
  const controles = colonnes.filter(colonne => colonne.analyse?.contraintes.length);
  return <SectionPliee titre={M.contraintes.titre} resume={resumeContraintes(colonnes)}>
    <p>{M.contraintes.aide}</p>
    {controles.length === 0 && <p>{M.contraintes.absentes}</p>}
    {controles.map(colonne => (
      <div key={colonne.emplacement}>
        <h3><NomVariante colonne={colonne} /></h3>
        <ul>
          {colonne.analyse?.contraintes.map(controle => (
            <li key={controle.contrainteId}>
              {controle.etat === "non_evaluee" ? <>{M.nonEvalue} {raison(controle.motif)}</>
                : <>{M.controle[controle.etat]} <IdentiteReference reference={controle.preuve.resultat} /></>}
              {"valeur" in controle && <div translate="no">{nombre.format(controle.valeur)} {controle.unite}</div>}
            </li>
          ))}
        </ul>
      </div>
    ))}
  </SectionPliee>;
}

function Poids({ titre, criteres, profil, total }: {
  titre: string;
  criteres: readonly Critere[];
  profil: IntentionComparaison["profils"][number] | undefined;
  total: number | null | undefined;
}) {
  return <>
    <h3>{titre}</h3>
    {profil ? <dl className="as-comparaison-parametres">
      {criteres.map((critere, index) => {
        const poids = profil.poids.find(p => p.critereId === critere.id);
        return <div key={critere.id}>
          <dt>{texte(M.preuves.critereSansTitre, entier.format(index + 1))}</dt>
          <dd>{poids === undefined ? M.poids.absents : entier.format(poids.points)}</dd>
        </div>;
      })}
    </dl> : <p>{M.poids.absents}</p>}
    <p>{resumeTotal(total)}</p>
  </>;
}

function Reperes({ criteres }: { criteres: readonly Critere[] }) {
  const avecRepere = criteres.filter(c => c.repere);
  if (!avecRepere.length) return <p>{M.reperes.absents}</p>;
  return <dl className="as-comparaison-parametres">
    {criteres.map((critere, index) => critere.repere && <div key={critere.id}>
      <dt>{texte(M.preuves.critereSansTitre, entier.format(index + 1))}</dt>
      <dd>
        <div>{M.reperes.bas} <span translate="no">{nombre.format(critere.repere.bas)} {critere.repere.unite}</span></div>
        <div>{M.reperes.haut} <span translate="no">{nombre.format(critere.repere.haut)} {critere.repere.unite}</span></div>
        <div>{M.reperes[critere.repere.sens]}</div>
      </dd>
    </div>)}
  </dl>;
}

function Sensibilite({ sensibilite, colonnes, criteres }: {
  sensibilite: ComparaisonEvaluee["sensibilite"] | undefined;
  colonnes: Colonne[];
  criteres: readonly Critere[];
}) {
  if (!sensibilite) return <p>{M.sensibilite.preuvesAbsentes}</p>;
  if (sensibilite.etat === "non_evaluee") return <p>{raison(sensibilite.motif)}</p>;

  return <ul>
    {sensibilite.paires.map(paire => (
      <li key={JSON.stringify(paire.scenarios)}>
        {paire.scenarios.flatMap(scenario => {
          const colonne = colonnes.find(c => memesReferences(c.scenario, scenario));
          return colonne ? [<div key={cleReference(scenario)}><NomVariante colonne={colonne} /></div>] : [];
        })}
        <strong>{M.sensibilite.changements[paire.changement]}</strong>
        <dl className="as-comparaison-parametres">
          {paire.contributions.flatMap(contribution => {
            const index = criteres.findIndex(c => c.id === contribution.critereId);
            return index < 0 ? [] : [<div key={contribution.critereId}>
              <dt>{texte(M.preuves.critereSansTitre, entier.format(index + 1))}</dt>
              <dd>{texte(M.sensibilite.ecartInitial, pourcentage.format(contribution.ecartInitial))}</dd>
              <dd>{texte(M.sensibilite.ecartVarie, pourcentage.format(contribution.ecartVarie))}</dd>
            </div>];
          })}
        </dl>
      </li>
    ))}
  </ul>;
}

export function ComparerEtude({ lecture, historique = false, revisionLue }: {
  lecture: EtatLectureComparaison;
  historique?: boolean;
  /** Révision relue quand elle diffère de celle du brouillon ouvert. */
  revisionLue?: number;
}) {
  const sceau = lecture.etat === "scellee" ? lecture.sceau : undefined;
  const criteres = sceau?.intention.criteres ?? [];
  const evaluation = sceau?.evaluation;
  const colonnes: Colonne[] = (sceau?.intention.variantes ?? []).map(({ definition, scenario }, index) => ({
    scenario, emplacement: String.fromCharCode("A".charCodeAt(0) + index),
    analyse: evaluation?.variantes.find(v => memesReferences(v.scenario, scenario) && memesReferences(v.definition, definition)),
  }));
  const [profilPrincipal, profilSecondaire] = sceau?.intention.profils ?? [];
  const totalProfil = (id: string | undefined) => evaluation?.profils.find(p => p.id === id)?.total;
  const resultats = evaluation?.variantes.some(v => v.criteres.some(c => "base" in c));
  const reperes = criteres.filter(critere => critere.repere).length;
  const classe = evaluation?.profils.some(profil => profil.classement.length) ?? false;
  const limites = classe ? M.harmonie.limite : M.harmonie.limitesAbsentes;
  const visible = lecture.etat === "absente" || lecture.etat === "scellee";

  return (
    <div className="as-comparer-etude" data-testid="studio05-comparer" aria-busy={lecture.etat === "chargement"}>
      <div className="as-comparaison-entete">
        <div>
          <h1>{M.titre}</h1>
          <p>{M.introduction}</p>
          {visible && revisionLue !== undefined && <p data-testid="studio05-comparer-revision">
            {texte(M.revisionLue, String(revisionLue))}
          </p>}
        </div>
        {visible && <a href="#preuves-comparaison" onClick={() => allerA("preuves-comparaison")}>
          <Icon name="proof" size={16} />{M.lienPreuves}
        </a>}
      </div>
      {historique && <p role="status">{MESSAGES_PERSISTANCE.lectureSeule}</p>}
      {lecture.etat === "occultee" && <p role="status">{M.droitsIndisponibles}</p>}
      {lecture.etat === "chargement" && <p role="status">{M.chargement}</p>}
      {lecture.etat === "erreur" && <p role="alert">{M.erreurLecture}</p>}
      {visible && <>
        <Cartes colonnes={colonnes} profil={evaluation?.profils.find(p => p.id === profilPrincipal?.id)} />
        <div className="as-sections-pliees">
          <SectionPliee titre={M.parametres} resume={profilPrincipal ? resumeTotal(totalProfil(profilPrincipal.id)) : M.poids.absents}>
            <Poids titre={M.poids.jeu1} criteres={criteres} profil={profilPrincipal} total={totalProfil(profilPrincipal?.id)} />
          </SectionPliee>
          <SectionPliee titre={M.reperes.titre} resume={reperes > 0 ? texte(M.reperes.declares, entier.format(reperes)) : M.reperes.absents}>
            <Reperes criteres={criteres} />
          </SectionPliee>
          <section id="preuves-comparaison" tabIndex={-1} className="as-sections-pliees" aria-label={M.preuves.titre}>
            <SectionPliee titre={M.preuves.titre} resume={resultats ? resumePreuves(colonnes, criteres) : M.preuves.resumeBaseAbsente}>
              {!resultats && <p>{M.preuves.baseAbsente}</p>}
              {criteres.length === 0 ? <p>{M.aucunCritere}</p> : <p>{M.preuves.intitulesIndisponibles}</p>}
              {criteres.length > 0 && colonnes.length > 0 && <Matrice colonnes={colonnes} criteres={criteres} />}
            </SectionPliee>
            <BaseCommune colonnes={colonnes} criteres={criteres} />
            <Contraintes colonnes={colonnes} />
          </section>
          <div id="sensibilite-comparaison" tabIndex={-1}>
            <SectionPliee titre={M.sensibilite.titre} resume={resumeSensibilite(evaluation?.sensibilite)}>
              <p>{M.sensibilite.aide}</p>
              <Poids titre={M.poids.jeu2} criteres={criteres} profil={profilSecondaire} total={totalProfil(profilSecondaire?.id)} />
              <Sensibilite sensibilite={evaluation?.sensibilite} colonnes={colonnes} criteres={criteres} />
            </SectionPliee>
          </div>
          <SectionPliee titre={M.harmonie.titre} resume={classe ? M.harmonie.resume : M.harmonie.resumeNonEvalue}>
            <dl className="as-comparaison-harmonie">
              <dt>{M.harmonie.preuvesTitre}</dt>
              <dd>{resultats
                ? <a href="#preuves-comparaison" onClick={() => allerA("preuves-comparaison")}>{M.lienPreuves}</a>
                : M.harmonie.preuvesAbsentes}</dd>
              <dt>{M.harmonie.arbitragesTitre}</dt>
              <dd>{evaluation?.sensibilite.etat === "evaluee"
                ? <a href="#sensibilite-comparaison" onClick={() => allerA("sensibilite-comparaison")}>{M.sensibilite.titre}</a>
                : M.harmonie.arbitragesAbsents}</dd>
              <dt>{M.harmonie.limitesTitre}</dt>
              <dd>{limites}</dd>
            </dl>
          </SectionPliee>
        </div>
      </>}
    </div>
  );
}
